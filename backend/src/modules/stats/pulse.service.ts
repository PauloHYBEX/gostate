import Database from 'better-sqlite3';
import { Server as SocketServer } from 'socket.io';
import { queryCache } from '../../platform/query-cache';
import { redactSecrets } from '../../shared/utils';

export interface PulseSnapshot {
  agents: {
    online: number;
    busy: number;
    offline: number;
    active_slots: number;
    max_concurrent: number;
  };
  executions: {
    queued: number;
    running: number;
  };
  batches: {
    active: number;
  };
  updated_at: string;
}

interface AgentAggRow {
  online: number;
  busy: number;
  offline: number;
  active_slots: number;
  max_concurrent: number;
}

interface ExecAggRow {
  queued: number;
  running: number;
}

interface BatchAggRow {
  active: number;
}

export function computePulseSnapshot(db: Database.Database): PulseSnapshot {
  return queryCache.getOrSet('pulse:snapshot', 4000, () => {
    const agentAgg = db
      .prepare(
        `
      SELECT
        COALESCE(SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END), 0) AS online,
        COALESCE(SUM(CASE WHEN status = 'busy' THEN 1 ELSE 0 END), 0) AS busy,
        COALESCE(SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END), 0) AS offline,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') THEN COALESCE(active_slots, 0) ELSE 0 END), 0) AS active_slots,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') AND COALESCE(draining, 0) = 0 THEN COALESCE(max_concurrent, 3) ELSE 0 END), 0) AS max_concurrent
      FROM agents
      WHERE COALESCE(host_type, 'docker') != 'ephemeral'
    `,
      )
      .get() as AgentAggRow | undefined;

    const execAgg = db
      .prepare(
        `
      SELECT
        COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS queued,
        COALESCE(SUM(CASE WHEN status IN ('running', 'paused') THEN 1 ELSE 0 END), 0) AS running
      FROM executions
    `,
      )
      .get() as ExecAggRow | undefined;

    const batchAgg = db
      .prepare(
        `
      SELECT COUNT(*) AS active
      FROM execution_batches
      WHERE status IN ('queued', 'running')
    `,
      )
      .get() as BatchAggRow | undefined;

    return {
      agents: {
        online: agentAgg?.online ?? 0,
        busy: agentAgg?.busy ?? 0,
        offline: agentAgg?.offline ?? 0,
        active_slots: agentAgg?.active_slots ?? 0,
        max_concurrent: agentAgg?.max_concurrent ?? 0,
      },
      executions: {
        queued: execAgg?.queued ?? 0,
        running: execAgg?.running ?? 0,
      },
      batches: {
        active: batchAgg?.active ?? 0,
      },
      updated_at: new Date().toISOString(),
    };
  });
}

export function emitPulseUpdate(db: Database.Database, io?: Pick<SocketServer, 'emit'> | null): void {
  queryCache.invalidate('pulse:snapshot');
  queryCache.invalidate('admin:overview');
  if (!io) return;
  try {
    io.emit('pulse:update', computePulseSnapshot(db));
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn('[Pulse] Falha ao emitir pulse:update:', redactSecrets(msg));
  }
}
