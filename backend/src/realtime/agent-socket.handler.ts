import Database from 'better-sqlite3';
import { Server as SocketServer } from 'socket.io';
import { z } from 'zod';
import { resolveAndDispatch } from '../shared/dispatch';
import { drainExecutionQueue, recomputeAgentCapacity, syncBatchStatus } from '../modules/execution-engine/queue-dispatcher';
import { recordAgentOutcome } from '../modules/execution-engine/load-balancer';
import { scheduleEphemeralDestroyWithVideoFlush } from '../modules/container-runtime/ephemeral-orchestrator';
import { resolveInspectUrlResult } from '../modules/qa-authoring/application/selector-inspector.service';
import { emitPulseUpdate } from '../modules/stats/pulse.service';
import { fireWebhooks } from '../modules/integrations/notification.service';
import { syncLiveExecutionToQaHub } from '../modules/qa-hub/qa-sync.service';
import { createSocketRateLimiter } from '../platform/rate-limits';
import { appendExecLog } from '../shared/exec-logs';
import { parseJSON, redactSecrets } from '../shared/utils';
import { AuthenticatedSocket } from './socket-auth';

const AgentHeartbeatSchema = z
  .object({
    activeSlots: z.number().finite().optional(),
    maxConcurrent: z.number().finite().optional(),
    queuedCount: z.number().finite().optional(),
    memoryMb: z.number().finite().optional(),
    cpuLoad: z.number().finite().optional(),
    ephemeral: z.boolean().optional(),
    targetExecId: z.string().max(64).optional(),
    platform: z.string().max(40).optional(),
    hostType: z.enum(['kiri', 'docker', 'vps', 'node', 'ephemeral']).optional(),
    browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).max(5).optional(),
  })
  .passthrough();

const ExecLogSchema = z.object({
  execId: z.string().min(1).max(64),
  line: z.string().max(16384),
});

const ExecStepSchema = z.object({
  execId: z.string().min(1).max(64),
  event: z.string().min(1).max(40),
  stepIndex: z.number().int().min(0).max(10000).optional(),
  name: z.string().max(500).optional(),
  status: z.string().max(40).optional(),
  duration: z.number().finite().min(0).max(86400000).optional(),
  error: z.string().max(4000).optional(),
  timestamp: z.number().finite().optional(),
});

const ExecStatusStepSchema = z.object({
  step_index: z.number().int().optional(),
  name: z.string().optional(),
  type: z.string().optional(),
  status: z.string().optional(),
  duration_ms: z.number().optional(),
  error_message: z.string().nullable().optional(),
  timestamp_ms: z.number().nullable().optional(),
});

const ExecStatusSchema = z.object({
  execId: z.string().min(1).max(64),
  status: z.enum(['running', 'paused', 'passed', 'failed', 'error', 'cancelled']),
  logs: z.string().max(2_000_000).optional(),
  duration_ms: z.number().finite().min(0).max(86400000).optional(),
  steps: z.array(ExecStatusStepSchema).max(2000).optional(),
  api_metrics: z.array(z.unknown()).max(1000).optional(),
  apiMetrics: z.array(z.unknown()).max(1000).optional(),
});

export function registerAgentSocketHandlers(
  io: SocketServer,
  socket: AuthenticatedSocket,
  db: Database.Database,
): void {
  const agentId = socket.agentId!;
  const agentName = socket.agentName || 'agente';
  const isEphemeral = Boolean(socket.isEphemeral);
  const targetExecId = socket.targetExecId || null;
  const allowAgentEvent = createSocketRateLimiter(60, 120);

  console.log(`[Socket] Agente conectado: ${agentName} (${agentId})${isEphemeral ? ' [ephemeral]' : ''}`);
  socket.join(`agent:${agentId}`);

  const ownsExecution = (execId: string): boolean => {
    const row = db.prepare('SELECT agent_id FROM executions WHERE id = ?').get(execId) as
      | { agent_id: string | null }
      | undefined;
    return row?.agent_id === agentId;
  };

  const stuckRunning = db
    .prepare("SELECT id, batch_id FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')")
    .all(agentId) as Array<{ id: string; batch_id: string | null }>;

  if (stuckRunning.length > 0) {
    console.log(`[Socket] Agente ${agentName} reconectado — resetando ${stuckRunning.length} execuções running presas`);
    db.prepare(
      "UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs,'') || '\n[AGENTE RECONECTOU — EXECUÇÃO INTERROMPIDA]' WHERE agent_id = ? AND status IN ('running', 'paused')",
    ).run(agentId);
    io.emit('exec:update', { agentId });
    const batches = new Set(stuckRunning.map((r) => r.batch_id).filter(Boolean) as string[]);
    for (const batchId of batches) syncBatchStatus(db, io, batchId);
  }

  if (isEphemeral && targetExecId) {
    const ephExec = db
      .prepare("SELECT * FROM executions WHERE id = ? AND status = 'queued' AND agent_id = ? AND execution_mode = 'ephemeral'")
      .get(targetExecId, agentId) as Parameters<typeof resolveAndDispatch>[2] | undefined;

    if (ephExec) {
      const claimed = db
        .prepare("UPDATE executions SET status = 'running', started_at = COALESCE(started_at, datetime('now')) WHERE id = ? AND status = 'queued' AND agent_id = ?")
        .run(ephExec.id, agentId);
      if (claimed.changes > 0) {
        console.log(`[Socket] Agente efêmero ${agentName} conectado — despachando ${ephExec.id}`);
        resolveAndDispatch(db, io, { ...ephExec, agent_id: agentId });
      }
    }
  }

  db.prepare("UPDATE agents SET status = 'online', last_heartbeat = strftime('%Y-%m-%dT%H:%M:%SZ', 'now') WHERE id = ?").run(agentId);
  const cap = recomputeAgentCapacity(db, io, agentId);
  const agentInfo = db
    .prepare('SELECT host_type, max_concurrent, active_slots FROM agents WHERE id = ?')
    .get(agentId) as { host_type?: string; max_concurrent?: number; active_slots?: number } | undefined;

  if (!isEphemeral) {
    io.to('role:admin').emit('agent:online', {
      agentId,
      agentName,
      host_type: agentInfo?.host_type || 'docker',
      max_concurrent: cap?.maxConcurrent ?? agentInfo?.max_concurrent ?? 3,
      active_slots: cap?.activeSlots ?? agentInfo?.active_slots ?? 0,
    });
    drainExecutionQueue(db, io);
  }

  const markOffline = () => {
    const current = db.prepare('SELECT status FROM agents WHERE id = ?').get(agentId) as { status: string } | undefined;
    if (!current || current.status === 'offline') return;

    console.log(`[Socket] Agente ${agentName} sem heartbeat — marcando offline`);
    const affectedBatches = db
      .prepare("SELECT DISTINCT batch_id FROM executions WHERE agent_id = ? AND batch_id IS NOT NULL AND status IN ('running','paused','queued')")
      .all(agentId) as Array<{ batch_id: string }>;

    db.prepare("UPDATE agents SET status = 'offline', active_slots = 0 WHERE id = ?").run(agentId);
    db.prepare(
      "UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs, '') || '\n[AGENTE TIMEOUT]' WHERE agent_id = ? AND status IN ('running','paused')",
    ).run(agentId);
    db.prepare("UPDATE executions SET agent_id = NULL WHERE agent_id = ? AND status = 'queued'").run(agentId);

    for (const b of affectedBatches) syncBatchStatus(db, io, b.batch_id);
    io.to('role:admin').emit('agent:offline', { agentId, agentName });
    io.emit('exec:update', { agentId });
    emitPulseUpdate(db, io);
    drainExecutionQueue(db, io);
  };

  let heartbeatTimer = setTimeout(markOffline, 45000);

  socket.on('agent:heartbeat', (rawPayload?: unknown) => {
    if (!allowAgentEvent()) return;
    const parsedHb = AgentHeartbeatSchema.safeParse(rawPayload || {});
    if (!parsedHb.success) return;
    const payload = parsedHb.data;

    const currentAgent = db
      .prepare('SELECT id, name, max_concurrent, capabilities, system_metrics, host_type, draining FROM agents WHERE id = ?')
      .get(agentId) as
      | {
          id: string;
          name: string;
          max_concurrent: number | null;
          capabilities: string | null;
          system_metrics: string | null;
          host_type: string | null;
          draining: number | null;
        }
      | undefined;

    const dbActive =
      (
        db
          .prepare("SELECT COUNT(*) as n FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')")
          .get(agentId) as { n: number } | undefined
      )?.n ?? 0;

    const maxConcurrent = Math.max(1, Number(currentAgent?.max_concurrent || payload?.maxConcurrent || 3));
    const reportedSlots =
      typeof payload?.activeSlots === 'number'
        ? Math.min(maxConcurrent * 2, Math.max(dbActive, Math.floor(payload.activeSlots)))
        : dbActive;
    const nextStatus = reportedSlots >= maxConcurrent ? 'busy' : 'online';

    const prevMetrics = parseJSON<Record<string, unknown>>(currentAgent?.system_metrics, {});
    const nextMetrics = {
      ...prevMetrics,
      ...(typeof payload?.queuedCount === 'number'
        ? { queuedCount: Math.min(10000, Math.max(0, Math.floor(payload.queuedCount))) }
        : {}),
      ...(typeof payload?.memoryMb === 'number' ? { memoryMb: Math.min(262144, Math.max(0, payload.memoryMb)) } : {}),
      ...(typeof payload?.cpuLoad === 'number' ? { cpuLoad: Math.min(100, Math.max(0, payload.cpuLoad)) } : {}),
      ...(typeof payload?.ephemeral === 'boolean' ? { ephemeral: payload.ephemeral } : {}),
      ...(typeof payload?.platform === 'string' ? { platform: payload.platform } : {}),
    };

    const caps = parseJSON<Record<string, unknown>>(currentAgent?.capabilities, {});
    if (Array.isArray(payload?.browsers) && payload.browsers.length > 0) {
      caps.browsers = payload.browsers;
    }
    if (typeof payload?.platform === 'string') {
      caps.os = payload.platform;
    }

    db.prepare(
      `
      UPDATE agents
      SET last_heartbeat = strftime('%Y-%m-%dT%H:%M:%SZ', 'now'),
          active_slots = ?,
          status = ?,
          host_type = COALESCE(?, host_type),
          system_metrics = ?,
          capabilities = ?
      WHERE id = ?
    `,
    ).run(
      reportedSlots,
      nextStatus,
      typeof payload?.hostType === 'string' ? payload.hostType : null,
      JSON.stringify(nextMetrics),
      JSON.stringify(caps),
      agentId,
    );

    io.to('role:admin').emit('agent:capacity', {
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
    heartbeatTimer = setTimeout(markOffline, 45000);
  });

  socket.on('agent:ephemeral_done', (data: { execId?: string; status?: string } | null) => {
    if (!allowAgentEvent()) return;
    if (!data?.execId || !ownsExecution(data.execId)) return;
    void scheduleEphemeralDestroyWithVideoFlush(db, io, data.execId, `ephemeral_done_${data.status || 'completed'}`);
  });

  socket.on('agent:inspect_url:result', (payload: unknown) => {
    if (!allowAgentEvent()) return;
    if (payload && typeof payload === 'object') {
      resolveInspectUrlResult(payload as { requestId?: string }, agentId);
    }
  });

  socket.on('exec:live', (data: { execId?: string; image?: string } | null) => {
    if (!allowAgentEvent()) return;
    if (
      typeof data?.execId !== 'string' ||
      typeof data.image !== 'string' ||
      data.image.length > 400000 ||
      !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.image) ||
      !ownsExecution(data.execId)
    ) {
      return;
    }
    io.to(`exec:${data.execId}`).volatile.emit('exec:live', { execId: data.execId, image: data.image });
  });

  socket.on('exec:log', (rawData: unknown) => {
    if (!allowAgentEvent()) return;
    const parsed = ExecLogSchema.safeParse(rawData);
    if (!parsed.success || !ownsExecution(parsed.data.execId)) return;
    const data = parsed.data;
    const cleanLine = data.line.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJn]|\x1B\([A-Z]|\x1B=/g, '');
    appendExecLog(data.execId, cleanLine);
    io.to(['role:admin', `exec:${data.execId}`]).emit('exec:log', { ...data, line: cleanLine });
  });

  socket.on('exec:step', (rawData: unknown) => {
    if (!allowAgentEvent()) return;
    const parsed = ExecStepSchema.safeParse(rawData);
    if (!parsed.success || !ownsExecution(parsed.data.execId)) return;
    const data = parsed.data;
    io.emit('exec:step', data);

    if ((data.event === 'stepBegin' || data.event === 'stepEnd') && data.execId && data.stepIndex !== undefined) {
      try {
        const stepId = `${data.execId}_step_${data.stepIndex}`;
        db.prepare(
          `
          INSERT OR REPLACE INTO exec_steps (id, execution_id, step_index, name, type, status, duration_ms, error_message, timestamp_ms)
          VALUES (?, ?, ?, ?, 'action', ?, ?, ?, ?)
        `,
        ).run(
          stepId,
          data.execId,
          data.stepIndex,
          data.name || '',
          data.event === 'stepBegin' ? 'running' : data.status || 'passed',
          data.event === 'stepBegin' ? null : data.duration || 0,
          data.event === 'stepBegin' ? null : data.error || null,
          data.timestamp || null,
        );
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        console.warn(`[Socket] Falha ao persistir exec_step (${data.execId}):`, redactSecrets(msg));
      }
    }
  });

  socket.on('exec:paused', (data: { execId: string }) => {
    if (!allowAgentEvent()) return;
    if (!data?.execId || !ownsExecution(data.execId)) return;
    io.emit('exec:paused', data);
  });

  socket.on('exec:resumed', (data: { execId: string }) => {
    if (!allowAgentEvent()) return;
    if (!data?.execId || !ownsExecution(data.execId)) return;
    io.emit('exec:resumed', data);
  });

  socket.on('exec:status', (rawData: unknown) => {
    if (!allowAgentEvent()) return;
    const parsed = ExecStatusSchema.safeParse(rawData);
    if (!parsed.success) return;

    try {
      const { execId, status, logs = '', duration_ms = 0, steps = [] } = parsed.data;
      const api_metrics = parsed.data.api_metrics ?? parsed.data.apiMetrics;

      const execution = db
        .prepare('SELECT id, agent_id, batch_id, status, execution_mode, ephemeral_container_id FROM executions WHERE id = ?')
        .get(execId) as
        | {
            id: string;
            agent_id: string | null;
            batch_id: string | null;
            status: string;
            execution_mode: string | null;
            ephemeral_container_id: string | null;
          }
        | undefined;

      if (!execution || execution.agent_id !== agentId || ['passed', 'failed', 'error', 'cancelled'].includes(execution.status)) {
        return;
      }

      console.log(`[Socket] exec:status fallback — ${execId}: ${execution.status} → ${status} (agente: ${agentName})`);

      const isTerminal = ['passed', 'failed', 'error', 'cancelled'].includes(status);
      const now = new Date().toISOString();

      if (status === 'running') {
        db.prepare(`UPDATE executions SET status = 'running', started_at = COALESCE(started_at, ?) WHERE id = ?`).run(now, execId);
      } else if (isTerminal) {
        const serializedApiMetrics = Array.isArray(api_metrics) ? JSON.stringify(api_metrics) : null;
        db.prepare(
          `
          UPDATE executions
          SET status = ?, logs = COALESCE(?, logs), duration_ms = COALESCE(?, duration_ms),
              api_metrics = COALESCE(?, api_metrics),
              finished_at = COALESCE(finished_at, ?),
              started_at = COALESCE(started_at, ?)
          WHERE id = ?
        `,
        ).run(
          status,
          logs ? redactSecrets(logs) : null,
          duration_ms || null,
          serializedApiMetrics,
          now,
          now,
          execId,
        );

        if (steps.length > 0) {
          const insertStep = db.prepare(
            `
            INSERT OR IGNORE INTO exec_steps
              (id, execution_id, step_index, name, type, status, duration_ms, error_message, timestamp_ms)
            VALUES (lower(hex(randomblob(16))), ?, ?, ?, ?, ?, ?, ?, ?)
          `,
          );
          for (const step of steps) {
            insertStep.run(
              execId,
              step.step_index ?? 0,
              step.name ?? '',
              step.type ?? 'action',
              step.status ?? 'passed',
              step.duration_ms ?? 0,
              step.error_message ?? null,
              step.timestamp_ms ?? null,
            );
          }
        }

        if (execution.agent_id) {
          recordAgentOutcome(execution.agent_id, status as 'passed' | 'failed' | 'error' | 'cancelled');
          recomputeAgentCapacity(db, io, execution.agent_id);
        }
        if (execution.batch_id) {
          syncBatchStatus(db, io, execution.batch_id);
        }
        syncLiveExecutionToQaHub(db, execId);
        if (execution.execution_mode === 'ephemeral' || execution.ephemeral_container_id) {
          void scheduleEphemeralDestroyWithVideoFlush(db, io, execId, `exec_${status}`);
        }
        drainExecutionQueue(db, io);
        io.emit('exec:finished', { id: execId, status });
      }

      const updatedExec = db
        .prepare(
          `
        SELECT e.*, tc.title as tc_title,
          COALESCE(s.project_id, su.project_id) as project_id,
          p.name as project_name
        FROM executions e
        LEFT JOIN test_cases tc ON tc.id = e.test_case_id
        LEFT JOIN suites su ON su.id = tc.suite_id
        LEFT JOIN scripts s ON s.id = e.script_id
        LEFT JOIN projects p ON p.id = COALESCE(s.project_id, su.project_id)
        WHERE e.id = ?
      `,
        )
        .get(execId) as (Record<string, unknown> & { id: string; schedule_id?: string | null }) | undefined;

      if (updatedExec) {
        fireWebhooks(db, status, updatedExec, !!updatedExec.schedule_id).catch((e: unknown) => {
          const msg = e instanceof Error ? e.message : String(e);
          console.error('[Socket] fireWebhooks error:', redactSecrets(msg));
        });
      }

      io.emit('exec:update', { id: execId, status });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`[Socket] Erro ao processar exec:status: ${redactSecrets(msg)}`);
    }
  });

  socket.on('disconnect', () => {
    clearTimeout(heartbeatTimer);
    console.log(`[Socket] Agente desconectado: ${agentName}`);
    const affectedBatches = db
      .prepare("SELECT DISTINCT batch_id FROM executions WHERE agent_id = ? AND batch_id IS NOT NULL AND status IN ('running','paused','queued')")
      .all(agentId) as Array<{ batch_id: string }>;
    db.prepare("UPDATE agents SET status = 'offline', active_slots = 0 WHERE id = ?").run(agentId);
    db.prepare(
      "UPDATE executions SET status = 'error', finished_at = COALESCE(finished_at, datetime('now')), logs = COALESCE(logs, '') || '\n[AGENTE DESCONECTADO]' WHERE agent_id = ? AND status IN ('running','paused')",
    ).run(agentId);
    db.prepare("UPDATE executions SET agent_id = NULL WHERE agent_id = ? AND status = 'queued'").run(agentId);
    for (const b of affectedBatches) syncBatchStatus(db, io, b.batch_id);
    io.to('role:admin').emit('agent:offline', { agentId, agentName });
    io.emit('exec:update', { agentId });
    drainExecutionQueue(db, io);
  });
}
