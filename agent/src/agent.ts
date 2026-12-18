import 'dotenv/config';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { io, Socket } from 'socket.io-client';
import { InspectUrlRequest, inspectUrlWithPlaywright } from './inspector';
import {
  detectInstalledBrowsers,
  ensureWorkDirNodeModules,
  formatSafeError,
  isSafeExecId,
  killRunningExecution,
  patchExecutionScript,
  pauseExecution,
  resolveAgentNodeModules,
  resolveAgentWorkDir,
  resumeExecution,
  runExecution,
} from './runner';
import { ExecConfig, ExecutionSemaphore, SemaphoreStats } from './semaphore';

const BACKEND_URL = process.env.BACKEND_URL || 'http://localhost:4000';
const AGENT_TOKEN = process.env.AGENT_TOKEN || '';
const WORK_DIR = resolveAgentWorkDir();
const EPHEMERAL_ONCE = /^(?:1|true|yes)$/i.test(process.env.AGENT_EPHEMERAL_ONCE || '');
const TARGET_EXEC_ID = (process.env.AGENT_TARGET_EXEC_ID || '').trim();
const INITIAL_MAX_CONCURRENT = EPHEMERAL_ONCE
  ? 1
  : Math.max(1, parseInt(process.env.AGENT_MAX_CONCURRENT || '2', 10) || 2);
const HOST_TYPE =
  process.env.AGENT_HOST_TYPE ||
  (EPHEMERAL_ONCE ? 'ephemeral' : fs.existsSync('/.dockerenv') ? 'docker' : 'local');

export function buildHeartbeatPayload(
  stats: SemaphoreStats,
  browsers: string[],
  opts?: { hostType?: string; ephemeral?: boolean; targetExecId?: string }
) {
  const cpuCount = Math.max(1, os.cpus()?.length || 1);
  const load1m = os.loadavg()[0] || 0;
  const cpuLoad = Number((load1m / cpuCount).toFixed(3));
  const ephemeral = opts?.ephemeral ?? false;
  const targetExecId = opts?.targetExecId || '';

  return {
    activeSlots: stats.activeSlots,
    maxConcurrent: stats.maxConcurrent,
    queuedCount: stats.queuedCount,
    memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
    cpuLoad,
    platform: `${os.platform()}/${os.arch()}`,
    hostType: opts?.hostType || HOST_TYPE,
    browsers,
    ephemeral,
    ...(ephemeral && targetExecId ? { targetExecId } : {}),
  };
}

function startAgent(): void {
  if (!AGENT_TOKEN) {
    console.error('[Agent] AGENT_TOKEN não configurado. Defina a variável de ambiente AGENT_TOKEN.');
    process.exit(1);
  }

  if (!fs.existsSync(WORK_DIR)) {
    fs.mkdirSync(WORK_DIR, { recursive: true });
  }

  const AGENT_NODE_MODULES = resolveAgentNodeModules();
  ensureWorkDirNodeModules(WORK_DIR, AGENT_NODE_MODULES);

  const { browsers: detectedBrowsers } = detectInstalledBrowsers(AGENT_NODE_MODULES);
  if (detectedBrowsers.length === 0) {
    console.warn('[Agent] AVISO: Nenhum browser Playwright detectado.');
  }

  let socket: Socket | null = null;
  let heartbeatInterval: ReturnType<typeof setInterval> | null = null;
  let ephemeralClaimed = false;
  let shuttingDown = false;

  const stopHeartbeat = () => {
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = null;
    }
  };

  const semaphore = new ExecutionSemaphore(INITIAL_MAX_CONCURRENT, async (config) => {
    const outcome = await runExecution(config, {
      backendUrl: BACKEND_URL,
      agentToken: AGENT_TOKEN,
      workDir: WORK_DIR,
      agentNodeModules: AGENT_NODE_MODULES,
      ephemeralOnce: EPHEMERAL_ONCE,
      getSocket: () => socket,
    });

    if (EPHEMERAL_ONCE && !shuttingDown) {
      shuttingDown = true;
      stopHeartbeat();
      try {
        if (socket?.connected) {
          socket.emit('agent:ephemeral_done', {
            execId: outcome.execId,
            status: outcome.status,
          });
        }
      } catch (err: unknown) {
        console.warn(`[Agent] Falha ao notificar conclusão efêmera: ${formatSafeError(err)}`);
      }
      console.log(
        `[Agent] Modo efêmero concluído (${outcome.execId} → ${outcome.status}). Encerrando processo...`
      );
      setTimeout(() => {
        try {
          socket?.disconnect();
        } catch (err: unknown) {
          console.warn(`[Agent] Falha ao desconectar socket efêmero: ${formatSafeError(err)}`);
        }
        process.exit(0);
      }, 350);
    }
  });

  function emitHeartbeat(): void {
    try {
      fs.writeFileSync(path.join(WORK_DIR, '.heartbeat'), String(Date.now()));
    } catch (err: unknown) {
      console.warn(`[Agent] Falha ao atualizar .heartbeat: ${formatSafeError(err)}`);
    }

    if (!socket?.connected) return;
    const stats = semaphore.getStats();
    const { browsers } = detectInstalledBrowsers(AGENT_NODE_MODULES);
    socket.emit(
      'agent:heartbeat',
      buildHeartbeatPayload(stats, browsers, {
        hostType: HOST_TYPE,
        ephemeral: EPHEMERAL_ONCE,
        targetExecId: TARGET_EXEC_ID,
      })
    );
  }

  function startHeartbeat(): void {
    stopHeartbeat();
    emitHeartbeat();
    heartbeatInterval = setInterval(() => {
      if (socket?.connected) {
        emitHeartbeat();
      } else {
        stopHeartbeat();
      }
    }, 15000);
  }

  console.log(
    `[Agent] Conectando em ${BACKEND_URL}... (paralelo máx: ${semaphore.getMaxConcurrent()}, hostType: ${HOST_TYPE}${
      EPHEMERAL_ONCE ? `, ephemeral=true, targetExecId=${TARGET_EXEC_ID || 'any'}` : ''
    })`
  );

  socket = io(BACKEND_URL, {
    auth: {
      agentToken: AGENT_TOKEN,
      ...(EPHEMERAL_ONCE
        ? {
            ephemeral: true,
            ...(TARGET_EXEC_ID ? { targetExecId: TARGET_EXEC_ID } : {}),
          }
        : {}),
    },
    transports: ['websocket'],
    reconnection: true,
    reconnectionDelay: 3000,
    reconnectionAttempts: Infinity,
  });

  socket.on('connect', () => {
    console.log(`[Agent] Conectado ao backend (id=${socket?.id})`);
    startHeartbeat();
  });

  socket.on('disconnect', (reason) => {
    console.log(`[Agent] Desconectado: ${reason}`);
    stopHeartbeat();
  });

  socket.on('connect_error', (err) => {
    console.error(`[Agent] Erro de conexão: ${err.message}`);
  });

  socket.on('exec:dispatch', (config: ExecConfig) => {
    if (!isSafeExecId(config?.execId)) {
      console.error(`[Agent] exec:dispatch rejeitado — execId inválido: ${String(config?.execId)}`);
      return;
    }
    if (EPHEMERAL_ONCE) {
      if (TARGET_EXEC_ID && config.execId !== TARGET_EXEC_ID) {
        console.log(
          `[Agent] Modo efêmero ignorou execução ${config.execId} (esperado: ${TARGET_EXEC_ID})`
        );
        return;
      }
      if (ephemeralClaimed) {
        console.log(`[Agent] Modo efêmero já alocado — ignorando ${config.execId}`);
        return;
      }
      ephemeralClaimed = true;
    }

    console.log(`[Agent] Recebida execução: ${config.execId}`);
    semaphore.dispatch(config);
    emitHeartbeat();
  });

  socket.on('exec:cancel', (data: { execId: string }) => {
    if (!isSafeExecId(data?.execId)) return;
    semaphore.cancelQueued(data.execId);
    killRunningExecution(data.execId);
    emitHeartbeat();
  });

  socket.on('exec:pause', (data: { execId: string }) => {
    if (!isSafeExecId(data?.execId)) return;
    pauseExecution(data.execId, socket);
  });

  socket.on('exec:resume', (data: { execId: string }) => {
    if (!isSafeExecId(data?.execId)) return;
    resumeExecution(data.execId, socket);
  });

  socket.on('exec:code_patch', (data: { execId: string; content: string }) => {
    try {
      if (!isSafeExecId(data?.execId) || typeof data?.content !== 'string') {
        socket?.emit('exec:code_patched', {
          execId: typeof data?.execId === 'string' ? data.execId : '',
          ok: false,
          error: 'Payload de code_patch inválido',
        });
        return;
      }
      const patched = patchExecutionScript(WORK_DIR, data.execId, data.content);
      if (patched) {
        console.log(`[Agent] Script atualizado via code_patch: ${data.execId}`);
        socket?.emit('exec:code_patched', { execId: data.execId, ok: true });
      } else {
        socket?.emit('exec:code_patched', {
          execId: data.execId,
          ok: false,
          error: 'Arquivo de script da execução não encontrado',
        });
      }
    } catch (err: unknown) {
      const msg = formatSafeError(err);
      console.error(`[Agent] Erro ao aplicar code_patch: ${msg}`);
      socket?.emit('exec:code_patched', { execId: data?.execId, ok: false, error: msg });
    }
  });

  socket.on('agent:config_update', (data: { maxConcurrent?: number; max_concurrent?: number }) => {
    if (EPHEMERAL_ONCE) return;
    const requested = data?.maxConcurrent ?? data?.max_concurrent;
    if (requested === undefined) return;
    const result = semaphore.setMaxConcurrent(requested);
    if (result.changed) {
      emitHeartbeat();
    }
  });

  socket.on('agent:inspect_url', async (payload: InspectUrlRequest) => {
    if (!payload?.requestId) return;
    const result = await inspectUrlWithPlaywright(payload, AGENT_NODE_MODULES);
    socket?.emit('agent:inspect_url:result', result);
  });

  console.log('[Agent] goState Agent iniciado. Aguardando execuções...');
}

if (require.main === module) {
  startAgent();
}
