import { Router, Response } from 'express';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject } from '../../shared/middleware/project-scope';
import { getIo } from '../../realtime/gateway';
import { drainExecutionQueue, recomputeAgentCapacity, syncBatchStatus } from './queue-dispatcher';
import { parseJSON } from '../../shared/utils';
import { parsePagination } from '../../platform/pagination';
import { logAudit } from '../../shared/audit';
import {
  CreateBatchInput,
  CreateBatchSchema,
  createExecutionBatch,
  ExecutionBatchRecord,
  ExecutionBatchRow,
} from './batch.service';

export { CreateBatchSchema, createExecutionBatch, CreateBatchInput, ExecutionBatchRecord };

interface CountRow {
  n: number;
}

interface BatchExecutionRow {
  id: string;
  test_case_id: string | null;
  status: string;
  browsers: string;
  api_metrics: string;
  tc_title: string | null;
  agent_name: string | null;
}

const router = Router();
router.use(authenticate);

router.get(
  '/',
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    const { project_id, status, trigger_source } = req.query as Record<string, string | undefined>;
    const { limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 30, maxLimit: 100 });

    const conditions: string[] = [];
    const params: unknown[] = [];
    if (project_id) {
      conditions.push('b.project_id = ?');
      params.push(project_id);
    }
    if (status) {
      conditions.push('b.status = ?');
      params.push(status);
    }
    if (trigger_source) {
      conditions.push('b.trigger_source = ?');
      params.push(trigger_source);
    }
    if (req.user!.role !== 'admin') {
      conditions.push('EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = b.project_id AND pm.user_id = ?)');
      params.push(req.user!.id);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = (db.prepare(`SELECT COUNT(*) AS n FROM execution_batches b ${where}`).get(...params) as CountRow | undefined)?.n ?? 0;
    const rows = db
      .prepare(
        `
      SELECT b.*, p.name AS project_name, u.name AS created_by_name,
        tp.name AS test_plan_name, s.name AS suite_name
      FROM execution_batches b
      LEFT JOIN projects p ON p.id = b.project_id
      LEFT JOIN users u ON u.id = b.created_by
      LEFT JOIN test_plans tp ON tp.id = b.test_plan_id
      LEFT JOIN suites s ON s.id = b.suite_id
      ${where}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...params, limit, offset) as ExecutionBatchRow[];

    res.json({
      batches: rows.map((r) => ({ ...r, browsers: parseJSON<string[]>(r.browsers, ['chromium']) })),
      total,
      limit,
      offset,
    });
  },
);

router.post('/', requireProjectAccess('editor', (req) => req.body?.project_id), (req: AuthRequest, res: Response) => {
  const parse = CreateBatchSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  const result = createExecutionBatch(db, req.user!.id, parse.data);
  if ('error' in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }

  logAudit({
    user_id: req.user!.id,
    action: 'create',
    entity: 'execution_batch',
    entity_id: result.batch.id,
    detail: `${result.batch.label} (${result.executions.length} itens, ${parse.data.max_parallel}x)`,
    ip: req.ip,
  });

  res.status(201).json({ batch: result.batch, executions: result.executions });
});

router.get('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const batch = db
    .prepare(
      `
    SELECT b.*, p.name AS project_name, u.name AS created_by_name
    FROM execution_batches b
    LEFT JOIN projects p ON p.id = b.project_id
    LEFT JOIN users u ON u.id = b.created_by
    WHERE b.id = ?
  `,
    )
    .get(req.params.id) as ExecutionBatchRow | undefined;

  if (!batch) {
    res.status(404).json({ error: 'Lote não encontrado' });
    return;
  }

  if (!canAccessProject(req.user!, batch.project_id, false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const executions = db
    .prepare(
      `
    SELECT e.*, tc.title AS tc_title, a.name AS agent_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `,
    )
    .all(req.params.id) as BatchExecutionRow[];

  res.json({
    batch: { ...batch, browsers: parseJSON<string[]>(batch.browsers, ['chromium']) },
    executions: executions.map((e) => ({
      ...e,
      browsers: parseJSON<string[]>(e.browsers, ['chromium']),
      api_metrics: parseJSON<unknown[]>(e.api_metrics, []),
    })),
  });
});

router.post('/:id/cancel', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const batch = db.prepare('SELECT id, project_id FROM execution_batches WHERE id = ?').get(req.params.id) as
    | { id: string; project_id: string | null }
    | undefined;
  if (!batch) {
    res.status(404).json({ error: 'Lote não encontrado' });
    return;
  }

  if (!canAccessProject(req.user!, batch.project_id, true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const activeExecs = db
    .prepare(
      `
    SELECT id, agent_id FROM executions
    WHERE batch_id = ? AND status IN ('queued', 'running', 'paused')
  `,
    )
    .all(req.params.id) as Array<{ id: string; agent_id: string | null }>;

  db.transaction(() => {
    db.prepare(
      `
      UPDATE executions
      SET status = 'cancelled', finished_at = COALESCE(finished_at, datetime('now'))
      WHERE batch_id = ? AND status IN ('queued', 'running', 'paused')
    `,
    ).run(req.params.id);
    db.prepare(
      `
      UPDATE execution_batches
      SET status = 'cancelled', finished_at = COALESCE(finished_at, datetime('now'))
      WHERE id = ?
    `,
    ).run(req.params.id);
  })();

  let io: ReturnType<typeof getIo> | null = null;
  try {
    io = getIo();
  } catch {
    io = null;
  }

  const touchedAgents = new Set<string>();
  for (const ex of activeExecs) {
    if (ex.agent_id) {
      touchedAgents.add(ex.agent_id);
      io?.to(`agent:${ex.agent_id}`).emit('exec:cancel', { execId: ex.id });
    }
    io?.emit('exec:cancelled', { id: ex.id, batch_id: req.params.id });
  }

  for (const agentId of touchedAgents) {
    recomputeAgentCapacity(db, io, agentId);
  }
  const updatedBatch = syncBatchStatus(db, io, req.params.id);
  drainExecutionQueue(db, io);

  logAudit({ user_id: req.user!.id, action: 'cancel', entity: 'execution_batch', entity_id: req.params.id, ip: req.ip });
  res.json({ batch: updatedBatch });
});

export default router;
