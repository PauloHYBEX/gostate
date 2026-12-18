import { spawn } from 'child_process';
import fs from 'fs';
import path from 'path';
import { Socket } from 'socket.io-client';
import { ApiMetric, scanAndUploadArtifacts } from './artifacts';
import {
  assertSafeExecId,
  buildChildProcessEnv,
  detectInstalledBrowsers,
  ensureWorkDirNodeModules,
  formatSafeError,
  resolveSafeExecWorkDir,
  validateBrowsers,
  validateExecutionTimeout,
} from './env-sanitizer';
import {
  generatePlaywrightConfig,
  instrumentScriptContent,
  isEsmScript,
  LiveFrameDeduplicator,
  pollAndEmitLiveFrame,
} from './script-instrumenter';
import { ExecConfig } from './semaphore';
import {
  createEventsFlusher,
  patchStatus,
  PlaywrightStepResult,
  readExecutionSummary,
  stripAnsi,
} from './status-reporter';

export * from './env-sanitizer';
export * from './script-instrumenter';
export * from './status-reporter';

export const ARTIFACT_WATCH_MS = 250;

const pausedExecs = new Map<string, number>();
const pausedFlags = new Map<string, boolean>();

export interface RunnerContext {
  backendUrl: string;
  agentToken: string;
  workDir: string;
  agentNodeModules: string;
  ephemeralOnce?: boolean;
  getSocket: () => Socket | null;
}

export interface ExecutionOutcome {
  execId: string;
  status: string;
}

function sendSignalToProcessOrGroup(pid: number, signal: NodeJS.Signals): void {
  try {
    process.kill(process.platform === 'win32' ? pid : -pid, signal);
  } catch (groupErr: unknown) {
    try {
      process.kill(pid, signal);
    } catch (pidErr: unknown) {
      const code = (pidErr as NodeJS.ErrnoException)?.code ?? (groupErr as NodeJS.ErrnoException)?.code;
      if (code !== 'ESRCH') {
        console.warn(`[Agent] Falha ao enviar sinal ${signal} para PID ${pid}: ${formatSafeError(pidErr)}`);
      }
    }
  }
}

function toggleExecutionPause(execId: string, socket: Socket | null, pause: boolean): void {
  const pid = pausedExecs.get(execId);
  if (!pid) {
    console.log(`[Agent] ${pause ? 'Pause' : 'Resume'} ignorado — execId ${execId} não encontrada`);
    return;
  }
  pausedFlags.set(execId, pause);
  if (process.platform !== 'win32') sendSignalToProcessOrGroup(pid, pause ? 'SIGSTOP' : 'SIGCONT');
  console.log(`[Agent] Execução ${pause ? 'pausada' : 'retomada'}: ${execId} (PID ${pid})`);
  socket?.emit(pause ? 'exec:paused' : 'exec:resumed', { execId });
}

export function pauseExecution(execId: string, socket: Socket | null): void {
  toggleExecutionPause(execId, socket, true);
}

export function resumeExecution(execId: string, socket: Socket | null): void {
  toggleExecutionPause(execId, socket, false);
}

export function killRunningExecution(execId: string): void {
  const pid = pausedExecs.get(execId);
  if (!pid) return;
  sendSignalToProcessOrGroup(pid, 'SIGKILL');
}

function resolveApiBase(envBackendUrl: string, payloadBackendUrl?: string): string {
  const fromPayload = payloadBackendUrl || '';
  const isLocalhost = (u: string) => u.includes('localhost') || u.includes('127.0.0.1');
  if (!isLocalhost(envBackendUrl)) return envBackendUrl;
  if (fromPayload && !isLocalhost(fromPayload)) return fromPayload;
  return envBackendUrl;
}

function scheduleWorkDirCleanup(execWorkDir: string, ephemeralOnce?: boolean): void {
  const removeDir = () => {
    try {
      fs.rmSync(execWorkDir, { recursive: true, force: true });
    } catch (err: unknown) {
      console.warn(`[Agent] Falha ao remover diretório temporário: ${formatSafeError(err)}`);
    }
  };
  if (ephemeralOnce) {
    removeDir();
    return;
  }
  const cleanupTimer = setTimeout(removeDir, 60000);
  cleanupTimer.unref();
}

export async function runExecution(config: ExecConfig, ctx: RunnerContext): Promise<ExecutionOutcome> {
  const execId = assertSafeExecId(config?.execId);
  const execWorkDir = resolveSafeExecWorkDir(ctx.workDir, execId);
  fs.mkdirSync(execWorkDir, { recursive: true });
  ensureWorkDirNodeModules(ctx.workDir, ctx.agentNodeModules);

  const apiBase = resolveApiBase(ctx.backendUrl, config.backendUrl);
  const emitLog = (line: string) => {
    const clean = stripAnsi(typeof line === 'string' ? line : String(line));
    ctx.getSocket()?.emit('exec:log', { execId, line: clean });
    process.stdout.write(clean);
  };

  let finalOutcomeStatus = 'error';
  try {
    await patchStatus(apiBase, ctx.agentToken, ctx.getSocket(), execId, 'running');
    if (!config.scriptContent || !config.scriptContent.trim()) {
      throw new Error('Caso de teste vazio ou não compilado: configure passos e execute pelo backend atualizado');
    }

    const validatedTimeout = validateExecutionTimeout(config.timeout);
    const { browsersInstallPath, browsers: installedBrowsers } = detectInstalledBrowsers(ctx.agentNodeModules);
    const requestedBrowsers = validateBrowsers(
      Array.isArray(config.browsers) && config.browsers.length > 0 ? config.browsers : ['chromium']
    );
    const unavailable = requestedBrowsers.filter((b) => !installedBrowsers.includes(b));
    if (unavailable.length > 0) {
      throw new Error(`Navegador solicitado não instalado no agente: ${unavailable.join(', ')}`);
    }

    const isEsm = isEsmScript(config.scriptContent, config.language, config.scriptFilename);
    const scriptPath = path.join(execWorkDir, isEsm ? 'test.spec.mjs' : 'test.spec.js');
    fs.writeFileSync(
      scriptPath,
      instrumentScriptContent(config.scriptContent, config.screenshotEnabled !== false, isEsm),
      'utf-8'
    );

    const sanitizedConfig: ExecConfig = { ...config, execId, browsers: requestedBrowsers, timeout: validatedTimeout };
    const configPath = path.join(execWorkDir, 'playwright.config.js');
    fs.writeFileSync(configPath, generatePlaywrightConfig(execWorkDir, sanitizedConfig, requestedBrowsers), 'utf-8');

    const standaloneMjs =
      isEsm &&
      !/@playwright\/test/.test(config.scriptContent) &&
      !/\btest(?:\.describe|\.step|\.beforeEach)?\s*\(/.test(config.scriptContent);

    emitLog(`[goState Agent] Iniciando execução ${execId}\n`);
    emitLog(`[goState Agent] Framework: ${config.framework} (${isEsm ? 'ESM .mjs' : 'CJS .js'}) | Browsers: ${requestedBrowsers.join(', ')}\n`);
    emitLog(`[goState Agent] Timeout: ${validatedTimeout}ms\n\n`);

    const startTime = Date.now();
    const { exitCode, logs, stepResults, apiMetrics } = await executeChildProcess({
      workDir: execWorkDir,
      configPath,
      scriptPath,
      standaloneMjs,
      browsersInstallPath,
      config: sanitizedConfig,
      apiBase,
      ctx,
      emitLog,
    });
    const duration = Date.now() - startTime;
    const finalStatus = exitCode === 0 ? 'passed' : 'failed';
    finalOutcomeStatus = finalStatus;

    emitLog(`\n[goState Agent] Execução finalizada: ${finalStatus.toUpperCase()} (${duration}ms)\n`);
    if (apiMetrics.length > 0) {
      emitLog(`[goState Agent] Métricas de API coletadas: ${apiMetrics.length} chamada(s)\n`);
    }

    const uploaded = await scanAndUploadArtifacts({
      apiBase,
      agentToken: ctx.agentToken,
      execId,
      workDir: execWorkDir,
      includeVideos: true,
      emitLog,
    });
    if (uploaded === 0) emitLog('[goState Agent] Nenhum novo artefato encontrado para enviar\n');

    await patchStatus(apiBase, ctx.agentToken, ctx.getSocket(), execId, finalStatus, stripAnsi(logs), duration, stepResults, apiMetrics);
  } catch (err: unknown) {
    const msg = formatSafeError(err);
    emitLog(`\n[goState Agent] ERRO: ${msg}\n`);
    finalOutcomeStatus = 'error';
    await patchStatus(apiBase, ctx.agentToken, ctx.getSocket(), execId, 'error', msg, 0, [], []);
  } finally {
    scheduleWorkDirCleanup(execWorkDir, ctx.ephemeralOnce);
  }
  return { execId, status: finalOutcomeStatus };
}

interface ExecuteProcessParams {
  workDir: string;
  configPath: string;
  scriptPath: string;
  standaloneMjs: boolean;
  browsersInstallPath: string;
  config: ExecConfig;
  apiBase: string;
  ctx: RunnerContext;
  emitLog: (line: string) => void;
}

function executeChildProcess(params: ExecuteProcessParams): Promise<{
  exitCode: number;
  logs: string;
  stepResults: PlaywrightStepResult[];
  apiMetrics: ApiMetric[];
}> {
  const { workDir, configPath, scriptPath, standaloneMjs, browsersInstallPath, config, apiBase, ctx, emitLog } = params;

  return new Promise((resolve) => {
    let logs = '';
    let resolved = false;
    const eventsFile = path.join(workDir, 'events.jsonl');
    const liveFile = path.join(workDir, 'live.jpg');
    const frameDeduplicator = new LiveFrameDeduplicator();
    const flushEvents = createEventsFlusher(eventsFile, config.execId, ctx.getSocket);
    const eventsWatcher = setInterval(flushEvents, 200);

    let activeScan: Promise<number> | null = null;
    const triggerArtifactScan = (includeVideos: boolean) => {
      if (activeScan) return activeScan;
      activeScan = scanAndUploadArtifacts({
        apiBase,
        agentToken: ctx.agentToken,
        execId: config.execId,
        workDir,
        includeVideos,
        emitLog,
      }).finally(() => {
        activeScan = null;
      });
      return activeScan;
    };

    const artifactWatcher = setInterval(() => {
      if (pausedFlags.get(config.execId)) return;
      pollAndEmitLiveFrame(liveFile, config.execId, frameDeduplicator, ctx.getSocket);
      if (!activeScan) void triggerArtifactScan(resolved);
    }, ARTIFACT_WATCH_MS);

    const doResolve = async (exitCode: number) => {
      if (resolved) return;
      resolved = true;
      clearInterval(eventsWatcher);
      flushEvents();
      clearInterval(artifactWatcher);
      if (activeScan) {
        await activeScan.catch((err: unknown) => {
          console.warn(`[Agent] Falha no scan pendente de artefatos: ${formatSafeError(err)}`);
          return 0;
        });
      }
      await scanAndUploadArtifacts({
        apiBase,
        agentToken: ctx.agentToken,
        execId: config.execId,
        workDir,
        includeVideos: true,
        emitLog,
      });
      pausedExecs.delete(config.execId);
      pausedFlags.delete(config.execId);
      resolve({ exitCode, ...readExecutionSummary(workDir, exitCode, logs) });
    };

    const binExt = process.platform === 'win32' ? '.cmd' : '';
    const command = standaloneMjs ? process.execPath : path.join(ctx.agentNodeModules, '.bin', `playwright${binExt}`);
    const args = standaloneMjs ? [path.basename(scriptPath)] : ['test', path.basename(scriptPath), `--config=${configPath}`];
    emitLog(`[goState Agent] $ ${command} ${args.join(' ')}\n`);

    const childEnv = buildChildProcessEnv({
      baseEnv: process.env,
      execEnv: config.env,
      automationBase: config.automationBase ?? config.automation_base,
      backendUrl: ctx.backendUrl,
      agentNodeModules: ctx.agentNodeModules,
      browsersInstallPath,
      eventsFile,
      liveFile,
      workDir,
      screenshotEnabled: config.screenshotEnabled !== false,
    });

    const hardTimeout = (config.timeout || 60000) + 60000;
    const child = spawn(command, args, {
      cwd: workDir,
      detached: process.platform !== 'win32',
      shell: process.platform === 'win32' && command.endsWith('.cmd'),
      env: childEnv,
    });

    const killTimer = setTimeout(() => {
      if (resolved) return;
      emitLog(`\n[goState Agent] TIMEOUT: processo encerrado após ${hardTimeout}ms\n`);
      try {
        child.kill('SIGKILL');
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code !== 'ESRCH') {
          console.warn(`[Agent] Falha ao encerrar processo após timeout: ${formatSafeError(err)}`);
        }
      }
      void doResolve(1);
    }, hardTimeout);

    if (child.pid) pausedExecs.set(config.execId, child.pid);

    const appendOutput = (d: Buffer | string) => {
      const s = d.toString('utf8');
      logs += s;
      emitLog(s);
    };
    child.stdout?.on('data', appendOutput);
    child.stderr?.on('data', appendOutput);
    child.on('error', (err) => {
      emitLog(`\n[goState Agent] Erro ao executar Playwright: ${err.message}\n`);
      clearTimeout(killTimer);
      void doResolve(1);
    });
    child.on('close', (code) => {
      clearTimeout(killTimer);
      void doResolve(code ?? 1);
    });
  });
}
