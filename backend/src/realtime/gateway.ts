import { executionProject, canAccessProject } from '../shared/middleware/project-scope';
import { resolveAndDispatch } from '../shared/dispatch';
import { drainExecutionQueue, recomputeAgentCapacity, syncBatchStatus } from '../modules/execution-engine/queue-dispatcher';
import { recordAgentOutcome } from '../modules/execution-engine/load-balancer';
import { scheduleEphemeralDestroyWithVideoFlush } from '../modules/container-runtime/ephemeral-orchestrator';
import { resolveInspectUrlResult } from '../modules/qa-authoring/application/selector-inspector.service';
import { emitPulseUpdate } from '../modules/stats/pulse.routes';
import { createSocketRateLimiter } from '../platform/rate-limits';
import { Server as HttpServer } from 'http';
import { Server as SocketServer, Socket } from 'socket.io';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { JWT_SECRET } from '../shared/middleware/auth';
import { getDb } from '../db/schema';
import { fireWebhooksFromGateway } from '../modules/executions/executions.routes';
import { parseJSON } from '../shared/utils';
import { appendExecLog } from '../shared/exec-logs';
import { resolveCorsOrigin } from '../platform/env-config';

let io: SocketServer;

export function initSocket(server: HttpServer): SocketServer {
  const socketCorsOrigin = resolveCorsOrigin(process.env.CORS_ORIGIN);
  io = new SocketServer(server, {
    cors: { origin: socketCorsOrigin, methods: ['GET', 'POST'] },
    transports: ['polling', 'websocket'],
  });

  const broadcast = io.emit.bind(io);
  (io as any).emit = (event: string, ...args: any[]) => {
    if (event.startsWith('exec:') || event.startsWith('plan:') || event.startsWith('batch:')) {
      const data = args[0] || {};
      const id = data.execId || data.id;
      let projectId = data.project_id || (id && !event.startsWith('batch:') ? executionProject(id) : undefined);
      if (data.planId) projectId = (getDb().prepare('SELECT project_id FROM test_plans WHERE id=?').get(data.planId) as any)?.project_id;
      const target = io.to(['role:admin', ...(projectId ? [`project:${projectId}`] : [])]);
      return target.emit(event, ...args);
    }
    return broadcast(event, ...args);
  };

  io.use((socket: Socket, next) => {
    const token = socket.handshake.auth?.token || socket.handshake.headers?.authorization?.replace('Bearer ', '');
    const agentToken = socket.handshake.auth?.agentToken;

    if (agentToken) {
      const db = getDb();
      const hash = crypto.createHash('sha256').update(agentToken).digest('hex');
      const agent = db.prepare('SELECT id, name, host_type FROM agents WHERE token_hash = ?').get(hash) as any;
      if (!agent) { next(new Error('Token de agente inválido')); return; }
      (socket as any).agentId = agent.id;
      (socket as any).agentName = agent.name;
      (socket as any).isAgent = true;
      (socket as any).isEphemeral = Boolean(socket.handshake.auth?.ephemeral) || agent.host_type === 'ephemeral';
      (socket as any).targetExecId = typeof socket.handshake.auth?.targetExecId === 'string' ? socket.handshake.auth.targetExecId : null;
      next();
      return;
    }

    if (!token) { next(new Error('Token não fornecido')); return; }
    try {
      const payload = jwt.verify(token, JWT_SECRET) as any;
      const current = getDb().prepare('SELECT id,email,name,role FROM users WHERE id=? AND active=1').get(payload.id) as any;
      if (!current) { next(new Error('Usuário inativo ou removido')); return; }
      (socket as any).user = current;
      next();
    } catch {
      next(new Error('Token inválido'));
    }
  });

  io.on('connection', (socket: Socket) => {
    const isAgent = (socket as any).isAgent;

    if (isAgent) {
      const agentId = (socket as any).agentId;
      const agentName = (socket as any).agentName;
      const isEphemeral = Boolean((socket as any).isEphemeral);
      const targetExecId = (socket as any).targetExecId as string | null;
      const allowAgentEvent = createSocketRateLimiter(60, 120);
      console.log(`[Socket] Agente conectado: ${agentName} (${agentId})${isEphemeral ? ' [ephemeral]' : ''}`);

      socket.join(`agent:${agentId}`);
      const ownsExecution = (execId: string) => (getDb().prepare('SELECT agent_id FROM executions WHERE id=?').get(execId) as any)?.agent_id === agentId;

      const db = getDb();

      // On reconnect: reset running/paused executions (truly interrupted), then drain queue
      const stuckRunning = db.prepare(
        "SELECT id, batch_id FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')"
      ).all(agentId) as Array<{ id: string; batch_id: string | null }>;
      if (stuckRunning.length > 0) {
        console.log(`[Socket] Agente ${agentName} reconectado — resetando ${stuckRunning.length} execuções running presas`);
        db.prepare("UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs,'') || '\n[AGENTE RECONECTOU — EXECUÇÃO INTERROMPIDA]' WHERE agent_id = ? AND status IN ('running', 'paused')").run(agentId);
        io.emit('exec:update', { agentId });
        const batches = new Set(stuckRunning.map((r) => r.batch_id).filter(Boolean) as string[]);
        for (const batchId of batches) syncBatchStatus(db, io, batchId);
      }

      // Re-dispatch queued executions already assigned to this agent (or ephemeral targetExecId)
      const queuedExecs = targetExecId
        ? (db.prepare("SELECT * FROM executions WHERE id = ? AND status = 'queued'").all(targetExecId) as any[])
        : (db.prepare(`
            SELECT * FROM executions
            WHERE agent_id = ? AND status = 'queued'
              AND (julianday('now') - julianday(created_at)) * 1440 <= 30
            ORDER BY created_at ASC
          `).all(agentId) as any[]);

      if (queuedExecs.length > 0) {
        console.log(`[Socket] Agente ${agentName} conectado — despachando ${queuedExecs.length} execução(ões)`);
        for (const exec of queuedExecs) {
          db.prepare("UPDATE executions SET agent_id = ?, status = 'running', started_at = COALESCE(started_at, datetime('now')) WHERE id = ? AND status = 'queued'").run(agentId, exec.id);
          resolveAndDispatch(db, io, { ...exec, agent_id: agentId });
          console.log(`[Socket] Dispatch: ${exec.id} → agente ${agentName}`);
        }
      }

      db.prepare("UPDATE agents SET status = 'online', last_heartbeat = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(agentId);
      const cap = recomputeAgentCapacity(db, io, agentId);
      const agentInfo = db.prepare('SELECT host_type, max_concurrent, active_slots FROM agents WHERE id = ?').get(agentId) as any;
      if (!isEphemeral) {
        io.emit('agent:online', {
          agentId,
          agentName,
          host_type: agentInfo?.host_type || 'docker',
          max_concurrent: cap?.maxConcurrent ?? agentInfo?.max_concurrent ?? 3,
          active_slots: cap?.activeSlots ?? agentInfo?.active_slots ?? 0,
        });
        drainExecutionQueue(db, io);
      }

      // Heartbeat timeout: mark offline if no heartbeat for 45s (handles Docker stop without clean TCP close)
      let heartbeatTimer = setTimeout(() => markOffline(), 45000);

      function markOffline() {
        const current = db.prepare('SELECT status FROM agents WHERE id = ?').get(agentId) as any;
        if (current && current.status !== 'offline') {
          console.log(`[Socket] Agente ${agentName} sem heartbeat — marcando offline`);
          const affectedBatches = db.prepare(
            "SELECT DISTINCT batch_id FROM executions WHERE agent_id = ? AND batch_id IS NOT NULL AND status IN ('running','paused','queued')"
          ).all(agentId) as Array<{ batch_id: string }>;
          db.prepare("UPDATE agents SET status = 'offline', active_slots = 0 WHERE id = ?").run(agentId);
          db.prepare("UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs, '') || '\n[AGENTE TIMEOUT]' WHERE agent_id = ? AND status IN ('running','paused')").run(agentId);
          db.prepare("UPDATE executions SET agent_id = NULL WHERE agent_id = ? AND status = 'queued'").run(agentId);
          for (const b of affectedBatches) syncBatchStatus(db, io, b.batch_id);
          io.emit('agent:offline', { agentId, agentName });
          io.emit('exec:update', { agentId });
          emitPulseUpdate(db, io);
          drainExecutionQueue(db, io);
        }
      }

      socket.on('agent:heartbeat', (payload?: {
        activeSlots?: number;
        maxConcurrent?: number;
        queuedCount?: number;
        memoryMb?: number;
        cpuLoad?: number;
        ephemeral?: boolean;
        targetExecId?: string;
        platform?: string;
        hostType?: string;
        browsers?: string[];
      }) => {
        const currentAgent = db.prepare('SELECT id, name, max_concurrent, capabilities, system_metrics, host_type, draining FROM agents WHERE id = ?').get(agentId) as any;
        const dbActive = (db.prepare("SELECT COUNT(*) as n FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')").get(agentId) as any)?.n ?? 0;
        const reportedSlots = typeof payload?.activeSlots === 'number' && Number.isFinite(payload.activeSlots)
          ? Math.max(dbActive, Math.floor(payload.activeSlots))
          : dbActive;
        const maxConcurrent = Math.max(1, Number(currentAgent?.max_concurrent || payload?.maxConcurrent || 3));
        const nextStatus = reportedSlots >= maxConcurrent ? 'busy' : 'online';

        const prevMetrics = parseJSON<Record<string, any>>(currentAgent?.system_metrics, {});
        const nextMetrics = {
          ...prevMetrics,
          ...(typeof payload?.queuedCount === 'number' ? { queuedCount: payload.queuedCount } : {}),
          ...(typeof payload?.memoryMb === 'number' ? { memoryMb: payload.memoryMb } : {}),
          ...(typeof payload?.cpuLoad === 'number' ? { cpuLoad: payload.cpuLoad } : {}),
          ...(typeof payload?.ephemeral === 'boolean' ? { ephemeral: payload.ephemeral } : {}),
          ...(typeof payload?.platform === 'string' ? { platform: payload.platform } : {}),
        };

        const caps = parseJSON<Record<string, any>>(currentAgent?.capabilities, {});
        if (Array.isArray(payload?.browsers) && payload.browsers.length > 0) {
          caps.browsers = payload.browsers;
        }
        if (typeof payload?.platform === 'string') {
          caps.os = payload.platform;
        }

        db.prepare(`
          UPDATE agents
          SET last_heartbeat = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
              active_slots = ?,
              status = ?,
              host_type = COALESCE(?, host_type),
              system_metrics = ?,
              capabilities = ?
          WHERE id = ?
        `).run(
          reportedSlots,
          nextStatus,
          typeof payload?.hostType === 'string' ? payload.hostType : null,
          JSON.stringify(nextMetrics),
          JSON.stringify(caps),
          agentId,
        );

        io.emit('agent:capacity', {
          agentId,
          agentName,
          status: nextStatus,
          activeSlots: reportedSlots,
          maxConcurrent,
          draining: Boolean(currentAgent?.draining),
          systemMetrics: nextMetrics,
        });
        emitPulseUpdate(db, io);

        clearTimeout(heartbeatTimer);
        heartbeatTimer = setTimeout(() => markOffline(), 45000);
      });

      socket.on('agent:ephemeral_done', (data: { execId?: string; status?: string } | null) => {
        if (!data?.execId || !ownsExecution(data.execId)) return;
        void scheduleEphemeralDestroyWithVideoFlush(db, io, data.execId, `ephemeral_done_${data.status || 'completed'}`);
      });

      socket.on('agent:inspect_url:result', (payload: any) => {
        if (payload && typeof payload === 'object') {
          resolveInspectUrlResult(payload);
        }
      });

      socket.on('exec:live', (data: { execId?: string; image?: string } | null) => {
        if (!allowAgentEvent()) return;
        if (typeof data?.execId !== 'string' || typeof data.image !== 'string' ||
            data.image.length > 400000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.image) ||
            !ownsExecution(data.execId)) return;
        io.to(`exec:${data.execId}`).volatile.emit('exec:live', { execId: data.execId, image: data.image });
      });

      socket.on('exec:log', (data: { execId: string; line: string }) => {
        if (!allowAgentEvent() || !ownsExecution(data.execId)) return;
        // Strip ANSI escape codes before storing
        const cleanLine = data.line.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJn]|\x1B\([A-Z]|\x1B=/g, '');
        appendExecLog(data.execId, cleanLine);
        io.emit('exec:log', { ...data, line: cleanLine });
      });

      // Live step events from agent — relay to frontend and save to DB
      socket.on('exec:step', (data: { execId: string; event: string; stepIndex?: number; name?: string; status?: string; duration?: number; error?: string; timestamp?: number }) => {
        if (!allowAgentEvent() || !ownsExecution(data.execId)) return;
        // Relay to all frontend clients
        io.emit('exec:step', data);

        // Save live step state to DB (deterministic ID to avoid duplicates)
        if ((data.event === 'stepBegin' || data.event === 'stepEnd') && data.execId && data.stepIndex !== undefined) {
          try {
            const stepId = `${data.execId}_step_${data.stepIndex}`;
            db.prepare(`
              INSERT OR REPLACE INTO exec_steps (id, execution_id, step_index, name, type, status, duration_ms, error_message, timestamp_ms)
              VALUES (?, ?, ?, ?, 'action', ?, ?, ?, ?)
            `).run(
              stepId,
              data.execId,
              data.stepIndex,
              data.name || '',
              data.event === 'stepBegin' ? 'running' : (data.status || 'passed'),
              data.event === 'stepBegin' ? null : (data.duration || 0),
              data.event === 'stepBegin' ? null : (data.error || null),
              data.timestamp || null,
            );
          } catch {}
        }
      });

      // Pause/resume confirmations from agent — relay to frontend
      socket.on('exec:paused', (data: { execId: string }) => {
        if (!ownsExecution(data.execId)) return;
        io.emit('exec:paused', data);
      });
      socket.on('exec:resumed', (data: { execId: string }) => {
        if (!ownsExecution(data.execId)) return;
        io.emit('exec:resumed', data);
      });

      // Fallback: agent emits status via socket when HTTP PATCH /status fails
      // (e.g. backendUrl resolved to localhost inside Docker)
      socket.on('exec:status', (data: { execId: string; status: string; logs?: string; duration_ms?: number; steps?: any[]; api_metrics?: any[] }) => {
        try {
          const { execId, status, logs = '', duration_ms = 0, steps = [], api_metrics } = data;
          const validStatuses = ['running', 'paused', 'passed', 'failed', 'error', 'cancelled'];
          if (!execId || !validStatuses.includes(status)) return;

          const execution = db.prepare('SELECT id, agent_id, batch_id, status, execution_mode, ephemeral_container_id FROM executions WHERE id = ?').get(execId) as any;
          if (!execution || execution.agent_id !== agentId || ['passed','failed','error','cancelled'].includes(execution.status)) return;

          console.log(`[Socket] exec:status fallback — ${execId}: ${execution.status} → ${status} (agente: ${agentName})`);

          const isTerminal = ['passed', 'failed', 'error', 'cancelled'].includes(status);
          const now = new Date().toISOString();

          if (status === 'running') {
            db.prepare(`UPDATE executions SET status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?`).run(now, execId);
          } else if (isTerminal) {
            const serializedApiMetrics = Array.isArray(api_metrics) ? JSON.stringify(api_metrics) : null;
            db.prepare(`
              UPDATE executions
              SET status = ?, logs = COALESCE(?, logs), duration_ms = COALESCE(?, duration_ms),
                  api_metrics = COALESCE(?, api_metrics),
                  finished_at = COALESCE(finished_at, ?),
                  started_at = COALESCE(started_at, ?)
              WHERE id = ?
            `).run(status, logs || null, duration_ms || null, serializedApiMetrics, now, now, execId);

            // Save step results if provided
            if (steps && steps.length > 0) {
              const insertStep = db.prepare(`
                INSERT OR IGNORE INTO exec_steps
                  (id, execution_id, step_index, name, type, status, duration_ms, error_message, timestamp_ms)
                VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?)
              `);
              for (const step of steps) {
                insertStep.run(execId, step.step_index ?? 0, step.name ?? '', step.type ?? 'action',
                  step.status ?? 'passed', step.duration_ms ?? 0, step.error_message ?? null, step.timestamp_ms ?? null);
              }
            }

            if (execution.agent_id) {
              recordAgentOutcome(execution.agent_id, status as 'passed' | 'failed' | 'error' | 'cancelled');
              recomputeAgentCapacity(db, io, execution.agent_id);
            }
            if (execution.batch_id) {
              syncBatchStatus(db, io, execution.batch_id);
            }
            if (execution.execution_mode === 'ephemeral' || execution.ephemeral_container_id) {
              void scheduleEphemeralDestroyWithVideoFlush(db, io, execId, `exec_${status}`);
            }
            drainExecutionQueue(db, io);

            io.emit('exec:finished', { id: execId, status });
          }

          // Fire webhooks on every status transition (running, passed, failed, error, etc.)
          const updatedExec = db.prepare(`
            SELECT e.*, tc.title as tc_title,
              COALESCE(s.project_id, su.project_id) as project_id,
              p.name as project_name
            FROM executions e
            LEFT JOIN test_cases tc ON tc.id = e.test_case_id
            LEFT JOIN suites su ON su.id = tc.suite_id
            LEFT JOIN scripts s ON s.id = e.script_id
            LEFT JOIN projects p ON p.id = COALESCE(s.project_id, su.project_id)
            WHERE e.id = ?
          `).get(execId) as any;
          if (updatedExec) {
            fireWebhooksFromGateway(db, status, updatedExec, !!updatedExec.schedule_id).catch((e: any) => {
              console.error('[Socket] fireWebhooks error:', e?.message || e);
            });
          }

          io.emit('exec:update', { id: execId, status });
        } catch (err: any) {
          console.error(`[Socket] Erro ao processar exec:status: ${err.message}`);
        }
      });

      socket.on('disconnect', () => {
        clearTimeout(heartbeatTimer);
        console.log(`[Socket] Agente desconectado: ${agentName}`);
        const affectedBatches = db.prepare(
          "SELECT DISTINCT batch_id FROM executions WHERE agent_id = ? AND batch_id IS NOT NULL AND status IN ('running','paused','queued')"
        ).all(agentId) as Array<{ batch_id: string }>;
        db.prepare("UPDATE agents SET status = 'offline', active_slots = 0 WHERE id = ?").run(agentId);
        db.prepare("UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs, '') || '\n[AGENTE DESCONECTADO]' WHERE agent_id = ? AND status IN ('running','paused')").run(agentId);
        db.prepare("UPDATE executions SET agent_id = NULL WHERE agent_id = ? AND status = 'queued'").run(agentId);
        for (const b of affectedBatches) syncBatchStatus(db, io, b.batch_id);
        io.emit('agent:offline', { agentId, agentName });
        io.emit('exec:update', { agentId });
        drainExecutionQueue(db, io);
      });
    } else {
      const user = (socket as any).user;
      socket.join(`user:${user.id}`);
      if (user.role === 'admin') socket.join('role:admin');
      else {
        const memberships = getDb().prepare('SELECT project_id FROM project_members WHERE user_id=?').all(user.id) as any[];
        for (const m of memberships) socket.join(`project:${m.project_id}`);
      }
      const allowed = (id:string, write=false) => { const current = getDb().prepare('SELECT id,role FROM users WHERE id=? AND active=1').get(user.id) as any; return !!current && canAccessProject(current, executionProject(id), write); };
      console.log(`[Socket] Cliente conectado: ${user?.email}`);

      const MAX_WATCHED_EXECS = 4;
      const watchedExecs: string[] = [];

      socket.on('exec:watch', (payload: string | { execId?: string; includeScript?: boolean }) => {
        const execId = typeof payload === 'string' ? payload : payload?.execId;
        const includeScript = typeof payload === 'string' ? true : payload?.includeScript !== false;
        if (typeof execId !== 'string' || !execId || !allowed(execId)) return;

        if (!watchedExecs.includes(execId)) {
          while (watchedExecs.length >= MAX_WATCHED_EXECS) {
            const evicted = watchedExecs.shift();
            if (evicted) socket.leave(`exec:${evicted}`);
          }
          watchedExecs.push(execId);
        }
        socket.join(`exec:${execId}`);

        if (!includeScript) return;
        // Send current script content back to the watcher
        const db2 = getDb();
        const execution = db2.prepare('SELECT script_id, test_case_id FROM executions WHERE id = ?').get(execId) as any;
        if (execution?.script_id) {
          const script = db2.prepare('SELECT content, filename FROM scripts WHERE id = ?').get(execution.script_id) as any;
          if (script) socket.emit('exec:script', { execId, content: script.content || '', filename: script.filename || '', type: 'script' });
        } else if (execution?.test_case_id) {
          const tc = db2.prepare('SELECT steps, title FROM test_cases WHERE id = ?').get(execution.test_case_id) as any;
          if (tc) socket.emit('exec:script', { execId, content: tc.steps || '[]', filename: tc.title || '', type: 'test_case' });
        }
      });

      socket.on('exec:unwatch', (payload: string | { execId?: string }) => {
        const execId = typeof payload === 'string' ? payload : payload?.execId;
        if (typeof execId !== 'string' || !execId) return;
        const idx = watchedExecs.indexOf(execId);
        if (idx >= 0) watchedExecs.splice(idx, 1);
        socket.leave(`exec:${execId}`);
      });

      // Relay code patch from frontend to the agent
      socket.on('exec:code_patch', (data: { execId: string; content: string }) => {
        if (!allowed(data.execId, true)) return;
        const db2 = getDb();
        const execution = db2.prepare('SELECT agent_id FROM executions WHERE id = ?').get(data.execId) as any;
        if (execution?.agent_id) {
          io.to(`agent:${execution.agent_id}`).emit('exec:code_patch', data);
        }
      });

      // Forward pause/resume commands from frontend to the agent running the execution
      socket.on('exec:pause', (data: { execId: string }) => {
        if (!allowed(data.execId, true)) return;
        const db2 = getDb();
        const execution = db2.prepare('SELECT agent_id FROM executions WHERE id = ?').get(data.execId) as any;
        if (execution?.agent_id) {
          io.to(`agent:${execution.agent_id}`).emit('exec:pause', { execId: data.execId });
          db2.prepare("UPDATE executions SET status = 'paused' WHERE id = ?").run(data.execId);
          io.emit('exec:update', { id: data.execId, status: 'paused' });
        }
      });
      socket.on('exec:resume', (data: { execId: string }) => {
        if (!allowed(data.execId, true)) return;
        const db2 = getDb();
        const execution = db2.prepare('SELECT agent_id FROM executions WHERE id = ?').get(data.execId) as any;
        if (execution?.agent_id) {
          io.to(`agent:${execution.agent_id}`).emit('exec:resume', { execId: data.execId });
          db2.prepare("UPDATE executions SET status = 'running' WHERE id = ?").run(data.execId);
          io.emit('exec:update', { id: data.execId, status: 'running' });
        }
      });

      socket.on('disconnect', () => {
        watchedExecs.length = 0;
        console.log(`[Socket] Cliente desconectado: ${user?.email}`);
      });
    }
  });

  return io;
}

export function getIo(): SocketServer {
  if (!io) throw new Error('Socket.IO não inicializado');
  return io;
}
