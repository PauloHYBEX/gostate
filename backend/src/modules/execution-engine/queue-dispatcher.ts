import Database from 'better-sqlite3';
import { Server as SocketServer } from 'socket.io';
import { getPlatformSettings } from '../../platform/env-config';
import { resolveAndDispatch } from '../../shared/dispatch';
import { parseJSON } from '../../shared/utils';
import { LoadBalancerCandidate, selectAgentForExecution } from './load-balancer';
import { emitPulseUpdate } from '../stats/pulse.routes';

export type SocketEmitter = Pick<SocketServer, 'emit' | 'to'> | null | undefined;

export function recomputeAgentCapacity(
  db: Database.Database,
  io: SocketEmitter,
  agentId: string,
): { activeSlots: number; maxConcurrent: number; status: string } | null {
  const agent = db.prepare(
    'SELECT id, name, status, max_concurrent, draining, capabilities, system_metrics FROM agents WHERE id = ?'
  ).get(agentId) as any;
  if (!agent) return null;

  const activeSlots = (db.prepare(
    "SELECT COUNT(*) as n FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')"
  ).get(agentId) as any)?.n ?? 0;

  const caps = parseJSON<{ max_concurrent?: number }>(agent.capabilities, {});
  const maxConcurrent = Math.max(1, Number(agent.max_concurrent || caps.max_concurrent || 3));
  const nextStatus = agent.status === 'offline'
    ? 'offline'
    : (activeSlots >= maxConcurrent ? 'busy' : 'online');

  db.prepare('UPDATE agents SET active_slots = ?, status = ? WHERE id = ?')
    .run(activeSlots, nextStatus, agentId);

  io?.emit('agent:capacity', {
    agentId: agent.id,
    agentName: agent.name,
    status: nextStatus,
    activeSlots,
    maxConcurrent,
    draining: Boolean(agent.draining),
    systemMetrics: parseJSON(agent.system_metrics, {}),
  });

  emitPulseUpdate(db, io);

  return { activeSlots, maxConcurrent, status: nextStatus };
}

export function syncBatchStatus(
  db: Database.Database,
  io: SocketEmitter,
  batchId: string,
): Record<string, any> | null {
  const batch = db.prepare('SELECT * FROM execution_batches WHERE id = ?').get(batchId) as any;
  if (!batch) return null;

  const agg = db.prepare(`
    SELECT
      COUNT(*) AS total_items,
      COALESCE(SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END), 0) AS passed_items,
      COALESCE(SUM(CASE WHEN status IN ('failed', 'error') THEN 1 ELSE 0 END), 0) AS failed_items,
      COALESCE(SUM(CASE WHEN status = 'cancelled' THEN 1 ELSE 0 END), 0) AS cancelled_items,
      COALESCE(SUM(CASE WHEN status IN ('running', 'paused') THEN 1 ELSE 0 END), 0) AS running_items,
      COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS queued_items
    FROM executions
    WHERE batch_id = ?
  `).get(batchId) as any;

  const totalItems = agg?.total_items ?? 0;
  const passedItems = agg?.passed_items ?? 0;
  const failedItems = agg?.failed_items ?? 0;
  const runningItems = agg?.running_items ?? 0;
  const queuedItems = agg?.queued_items ?? 0;

  let nextStatus = batch.status;
  if (batch.status === 'cancelled' && runningItems === 0 && queuedItems === 0) {
    nextStatus = 'cancelled';
  } else if (totalItems > 0 && runningItems === 0 && queuedItems === 0) {
    nextStatus = batch.status === 'cancelled' ? 'cancelled' : 'completed';
  } else if (runningItems > 0) {
    nextStatus = 'running';
  } else {
    nextStatus = 'queued';
  }

  db.prepare(`
    UPDATE execution_batches
    SET
      status = ?,
      total_items = ?,
      passed_items = ?,
      failed_items = ?,
      started_at = CASE
        WHEN ? IN ('running', 'completed') THEN COALESCE(started_at, datetime('now'))
        ELSE started_at
      END,
      finished_at = CASE
        WHEN ? IN ('completed', 'cancelled') THEN COALESCE(finished_at, datetime('now'))
        ELSE NULL
      END
    WHERE id = ?
  `).run(nextStatus, totalItems, passedItems, failedItems, nextStatus, nextStatus, batchId);

  const updated = db.prepare('SELECT * FROM execution_batches WHERE id = ?').get(batchId) as any;
  if (updated) {
    io?.emit('batch:update', {
      ...updated,
      browsers: parseJSON(updated.browsers, ['chromium']),
    });
  }
  emitPulseUpdate(db, io);
  return updated;
}

export function drainExecutionQueue(
  db: Database.Database,
  io?: SocketEmitter,
): { dispatched: number; executionIds: string[] } {
  const settings = getPlatformSettings(db);
  const maxGlobalParallel = Math.max(1, settings.max_global_parallel);

  let globalActive = (db.prepare(
    "SELECT COUNT(*) as n FROM executions WHERE status IN ('running', 'paused')"
  ).get() as any)?.n ?? 0;

  const onlineAgents = db.prepare(`
    SELECT id, name, status, max_concurrent, draining, capabilities, system_metrics, last_heartbeat
    FROM agents
    WHERE status IN ('online', 'busy')
      AND COALESCE(draining, 0) = 0
      AND COALESCE(host_type, 'docker') != 'ephemeral'
    ORDER BY last_heartbeat DESC
  `).all() as any[];

  const agentStates: LoadBalancerCandidate[] = onlineAgents.map((a) => {
    const caps = parseJSON<{ browsers?: string[]; max_concurrent?: number }>(a.capabilities, {});
    const metrics = parseJSON<{ memoryMb?: number; cpuLoad?: number }>(a.system_metrics, {});
    const maxConcurrent = Math.max(1, Number(a.max_concurrent || caps.max_concurrent || 3));
    const activeSlots = (db.prepare(
      "SELECT COUNT(*) as n FROM executions WHERE agent_id = ? AND status IN ('running', 'paused')"
    ).get(a.id) as any)?.n ?? 0;

    return {
      id: a.id,
      name: a.name,
      activeSlots,
      maxConcurrent,
      browsers: Array.isArray(caps.browsers) ? caps.browsers : ['chromium'],
      lastHeartbeat: a.last_heartbeat || '',
      memoryMb: typeof metrics.memoryMb === 'number' ? metrics.memoryMb : undefined,
      cpuLoad: typeof metrics.cpuLoad === 'number' ? metrics.cpuLoad : undefined,
    };
  });

  if (globalActive >= maxGlobalParallel || agentStates.length === 0) {
    for (const a of agentStates) {
      recomputeAgentCapacity(db, io, a.id);
    }
    return { dispatched: 0, executionIds: [] };
  }

  const queuedExecs = db.prepare(`
    SELECT * FROM executions
    WHERE status = 'queued' AND COALESCE(execution_mode, 'standard') != 'ephemeral'
    ORDER BY created_at ASC, rowid ASC
  `).all() as any[];

  const batchLimits = new Map<string, { maxParallel: number; activeCount: number }>();
  const getBatchState = (batchId: string) => {
    let cached = batchLimits.get(batchId);
    if (!cached) {
      const batch = db.prepare('SELECT max_parallel, status FROM execution_batches WHERE id = ?').get(batchId) as any;
      const activeCount = (db.prepare(
        "SELECT COUNT(*) as n FROM executions WHERE batch_id = ? AND status IN ('running', 'paused')"
      ).get(batchId) as any)?.n ?? 0;
      cached = {
        maxParallel: batch?.status === 'cancelled' ? 0 : Math.max(1, Number(batch?.max_parallel || 1)),
        activeCount,
      };
      batchLimits.set(batchId, cached);
    }
    return cached;
  };

  const touchedAgents = new Set<string>();
  const touchedBatches = new Set<string>();
  const dispatchedIds: string[] = [];

  for (const exec of queuedExecs) {
    if (globalActive >= maxGlobalParallel) break;

    let batchState: { maxParallel: number; activeCount: number } | null = null;
    if (exec.batch_id) {
      batchState = getBatchState(exec.batch_id);
      if (batchState.activeCount >= batchState.maxParallel) {
        continue;
      }
    }

    const requestedBrowsers = parseJSON<string[]>(exec.browsers, ['chromium']);
    const eligible = agentStates.filter((a) => {
      if (a.activeSlots >= a.maxConcurrent) return false;
      if (exec.agent_id && exec.agent_id !== a.id) return false;
      if (a.browsers.length > 0 && requestedBrowsers.length > 0) {
        return requestedBrowsers.every((b) => a.browsers.includes(b));
      }
      return true;
    });

    const chosen = selectAgentForExecution(eligible, settings.load_balancing_strategy);
    if (!chosen) continue;

    const claimed = db.prepare(`
      UPDATE executions
      SET agent_id = ?, status = 'running', started_at = COALESCE(started_at, datetime('now'))
      WHERE id = ? AND status = 'queued'
    `).run(chosen.id, exec.id);

    if (claimed.changes === 0) continue;

    chosen.activeSlots += 1;
    globalActive += 1;
    if (batchState) batchState.activeCount += 1;
    touchedAgents.add(chosen.id);
    if (exec.batch_id) touchedBatches.add(exec.batch_id);

    const ok = resolveAndDispatch(db, io, { ...exec, agent_id: chosen.id });
    if (!ok) {
      chosen.activeSlots = Math.max(0, chosen.activeSlots - 1);
      globalActive = Math.max(0, globalActive - 1);
      if (batchState) batchState.activeCount = Math.max(0, batchState.activeCount - 1);
    } else {
      dispatchedIds.push(exec.id);
      io?.emit('exec:started', { id: exec.id, agent_id: chosen.id, batch_id: exec.batch_id || null, status: 'running' });
    }
  }

  for (const agentId of touchedAgents) {
    recomputeAgentCapacity(db, io, agentId);
  }
  for (const batchId of touchedBatches) {
    syncBatchStatus(db, io, batchId);
  }

  return { dispatched: dispatchedIds.length, executionIds: dispatchedIds };
}
