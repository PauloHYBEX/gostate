import { Router, Response } from 'express';
import Database from 'better-sqlite3';
import { Server as SocketServer } from 'socket.io';
import { getDb } from '../../db/schema';
import { authenticate, AuthRequest } from '../../shared/middleware/auth';
import { queryCache } from '../../platform/query-cache';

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

export function computePulseSnapshot(db: Database.Database): PulseSnapshot {
  return queryCache.getOrSet('pulse:snapshot', 4000, () => {
    const agentAgg = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'online' THEN 1 ELSE 0 END), 0) AS online,
        COALESCE(SUM(CASE WHEN status = 'busy' THEN 1 ELSE 0 END), 0) AS busy,
        COALESCE(SUM(CASE WHEN status = 'offline' THEN 1 ELSE 0 END), 0) AS offline,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') THEN COALESCE(active_slots, 0) ELSE 0 END), 0) AS active_slots,
        COALESCE(SUM(CASE WHEN status IN ('online','busy') AND COALESCE(draining, 0) = 0 THEN COALESCE(max_concurrent, 3) ELSE 0 END), 0) AS max_concurrent
      FROM agents
      WHERE COALESCE(host_type, 'docker') != 'ephemeral'
    `).get() as any;

    const execAgg = db.prepare(`
      SELECT
        COALESCE(SUM(CASE WHEN status = 'queued' THEN 1 ELSE 0 END), 0) AS queued,
        COALESCE(SUM(CASE WHEN status IN ('running', 'paused') THEN 1 ELSE 0 END), 0) AS running
      FROM executions
    `).get() as any;

    const batchAgg = db.prepare(`
      SELECT COUNT(*) AS active
      FROM execution_batches
      WHERE status IN ('queued', 'running')
    `).get() as any;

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
  } catch {}
}

export const pulseRoutes = Router();
pulseRoutes.use(authenticate);
pulseRoutes.get('/', (_req: AuthRequest, res: Response) => {
  res.json(computePulseSnapshot(getDb()));
});

export const searchRoutes = Router();
searchRoutes.use(authenticate);
searchRoutes.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

  const like = `%${q}%`;
  const isAdmin = req.user!.role === 'admin';
  const userId = req.user!.id;

  const rows = db.prepare(`
    SELECT * FROM (
      SELECT
        'project' AS type,
        p.id AS id,
        p.name AS title,
        COALESCE(p.description, 'Projeto') AS subtitle,
        p.id AS project_id,
        NULL AS suite_id,
        '/projects/' || p.id AS url,
        1 AS rank
      FROM projects p
      WHERE (? = '' OR p.name LIKE ? OR p.description LIKE ?)
        AND (? IS NULL OR p.id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'suite' AS type,
        s.id AS id,
        s.name AS title,
        p.name AS subtitle,
        s.project_id AS project_id,
        s.id AS suite_id,
        '/projects/' || s.project_id || '?suiteId=' || s.id AS url,
        2 AS rank
      FROM suites s
      JOIN projects p ON p.id = s.project_id
      WHERE (? = '' OR s.name LIKE ?)
        AND (? IS NULL OR s.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'test_case' AS type,
        tc.id AS id,
        tc.title AS title,
        s.name || ' • ' || p.name AS subtitle,
        s.project_id AS project_id,
        tc.suite_id AS suite_id,
        '/suites/' || tc.suite_id || '/testcases/' || tc.id AS url,
        3 AS rank
      FROM test_cases tc
      JOIN suites s ON s.id = tc.suite_id
      JOIN projects p ON p.id = s.project_id
      WHERE (? = '' OR tc.title LIKE ? OR tc.source_key LIKE ?)
        AND (? IS NULL OR s.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'qa_spec' AS type,
        sp.id AS id,
        sp.title AS title,
        sp.sprint || ' • ' || sp.spec_key AS subtitle,
        sp.project_id AS project_id,
        NULL AS suite_id,
        '/app/qa-hub?spec=' || sp.id AS url,
        4 AS rank
      FROM qa_hub_specs sp
      WHERE (? = '' OR sp.title LIKE ? OR sp.spec_key LIKE ? OR sp.sprint LIKE ?)
        AND (? IS NULL OR sp.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = sp.project_id AND pm.user_id = ?))
    )
    ORDER BY rank ASC, title ASC
    LIMIT ?
  `).all(
    q, like, like, projectId, projectId, isAdmin ? 1 : 0, userId,
    q, like, projectId, projectId, isAdmin ? 1 : 0, userId,
    q, like, like, projectId, projectId, isAdmin ? 1 : 0, userId,
    q, like, like, like, projectId, projectId, isAdmin ? 1 : 0, userId,
    limit,
  );

  res.json({ results: rows });
});
