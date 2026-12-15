import { Router, Response } from 'express';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { getIo } from '../../realtime/gateway';
import { drainExecutionQueue, recomputeAgentCapacity, syncBatchStatus } from './queue-dispatcher';
import { parseJSON } from '../../shared/utils';
import { parsePagination } from '../../platform/pagination';
import { logAudit } from '../../shared/audit';

const router = Router();
router.use(authenticate);

export const CreateBatchSchema = z.object({
  project_id: z.string().uuid(),
  test_plan_id: z.string().uuid().optional(),
  suite_id: z.string().uuid().optional(),
  test_case_ids: z.array(z.string().uuid()).min(1).optional(),
  label: z.string().min(1).max(160).optional(),
  trigger_source: z.enum(['manual', 'plan', 'suite', 'schedule', 'cicd', 'qa_replay']).optional(),
  max_parallel: z.number().int().min(1).max(10).default(3),
  environment_id: z.string().uuid().nullable().optional(),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).default(['chromium']),
  video_enabled: z.boolean().default(false),
  screenshot_enabled: z.boolean().default(true),
  timeout: z.number().int().min(5000).max(300000).default(60000),
  ci_provider: z.string().max(60).optional(),
  ci_branch: z.string().max(160).optional(),
  ci_commit: z.string().max(80).optional(),
  ci_pipeline_url: z.string().max(400).optional(),
});

export type CreateBatchInput = z.infer<typeof CreateBatchSchema>;

export interface ExecutionBatchRecord {
  id: string;
  project_id: string | null;
  test_plan_id: string | null;
  suite_id: string | null;
  label: string;
  status: string;
  trigger_source: string;
  max_parallel: number;
  environment_id: string | null;
  browsers: string[];
  ci_provider: string | null;
  ci_branch: string | null;
  ci_commit: string | null;
  ci_pipeline_url: string | null;
  total_items: number;
  passed_items: number;
  failed_items: number;
  created_by: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
}

export function createExecutionBatch(
  db: Database.Database,
  userId: string,
  input: CreateBatchInput,
) {
  const project = db.prepare('SELECT id, name FROM projects WHERE id = ?').get(input.project_id) as any;
  if (!project) {
    return { error: 'Projeto não encontrado', status: 404 as const };
  }

  let resolvedTcIds: string[] = [];
  let resolvedLabel = input.label?.trim();
  let triggerSource = input.trigger_source || 'manual';

  if (input.test_plan_id) {
    const plan = db.prepare('SELECT id, name, project_id, test_case_ids, max_parallel FROM test_plans WHERE id = ?').get(input.test_plan_id) as any;
    if (!plan || plan.project_id !== input.project_id) {
      return { error: 'Plano de teste não encontrado neste projeto', status: 404 as const };
    }
    resolvedTcIds = parseJSON<string[]>(plan.test_case_ids, []);
    if (!resolvedLabel) resolvedLabel = `Plano: ${plan.name}`;
    if (!input.trigger_source) triggerSource = 'plan';
  } else if (input.suite_id) {
    const suite = db.prepare('SELECT id, name, project_id FROM suites WHERE id = ?').get(input.suite_id) as any;
    if (!suite || suite.project_id !== input.project_id) {
      return { error: 'Suite não encontrada neste projeto', status: 404 as const };
    }
    const rows = db.prepare('SELECT id FROM test_cases WHERE suite_id = ? ORDER BY created_at ASC').all(input.suite_id) as Array<{ id: string }>;
    resolvedTcIds = rows.map((r) => r.id);
    if (!resolvedLabel) resolvedLabel = `Suite: ${suite.name}`;
    if (!input.trigger_source) triggerSource = 'suite';
  } else if (input.test_case_ids && input.test_case_ids.length > 0) {
    resolvedTcIds = input.test_case_ids;
    if (!resolvedLabel) resolvedLabel = `Lote (${resolvedTcIds.length} caso(s))`;
  } else {
    const rows = db.prepare(`
      SELECT tc.id
      FROM test_cases tc
      JOIN suites s ON s.id = tc.suite_id
      WHERE s.project_id = ? AND tc.status = 'active'
      ORDER BY tc.created_at ASC
    `).all(input.project_id) as Array<{ id: string }>;
    resolvedTcIds = rows.map((r) => r.id);
    if (!resolvedLabel) resolvedLabel = `Regressão ${project.name}`;
  }

  const validTcs = resolvedTcIds.length > 0
    ? (db.prepare(`
        SELECT tc.id, tc.title
        FROM test_cases tc
        JOIN suites s ON s.id = tc.suite_id
        WHERE s.project_id = ? AND tc.id IN (${resolvedTcIds.map(() => '?').join(',')})
      `).all(input.project_id, ...resolvedTcIds) as Array<{ id: string; title: string }>)
    : [];

  if (validTcs.length === 0) {
    return { error: 'Nenhum caso de teste encontrado para o lote', status: 400 as const };
  }

  const batchId = uuidv4();
  const now = new Date().toISOString();
  const browsersJson = JSON.stringify(input.browsers);
  const executionIds: string[] = [];

  db.transaction(() => {
    db.prepare(`
      INSERT INTO execution_batches (
        id, project_id, test_plan_id, suite_id, label, status, trigger_source,
        max_parallel, environment_id, browsers, ci_provider, ci_branch, ci_commit,
        ci_pipeline_url, total_items, passed_items, failed_items, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
    `).run(
      batchId,
      input.project_id,
      input.test_plan_id || null,
      input.suite_id || null,
      resolvedLabel!,
      triggerSource,
      input.max_parallel,
      input.environment_id || null,
      browsersJson,
      input.ci_provider || null,
      input.ci_branch || null,
      input.ci_commit || null,
      input.ci_pipeline_url || null,
      validTcs.length,
      userId,
      now,
    );

    const insertExec = db.prepare(`
      INSERT INTO executions (
        id, test_plan_id, test_case_id, batch_id, trigger_source, environment_id,
        agent_id, triggered_by, status, video_enabled, screenshot_enabled, browsers, timeout, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'queued', ?, ?, ?, ?, ?)
    `);

    for (const tc of validTcs) {
      const execId = uuidv4();
      executionIds.push(execId);
      insertExec.run(
        execId,
        input.test_plan_id || null,
        tc.id,
        batchId,
        triggerSource,
        input.environment_id || null,
        userId,
        input.video_enabled ? 1 : 0,
        input.screenshot_enabled ? 1 : 0,
        browsersJson,
        input.timeout,
        now,
      );
    }
  })();

  let io: ReturnType<typeof getIo> | null = null;
  try { io = getIo(); } catch { io = null; }

  const createdExecs = db.prepare('SELECT * FROM executions WHERE batch_id = ? ORDER BY created_at ASC, rowid ASC').all(batchId) as any[];
  for (const execRow of createdExecs) {
    io?.emit('exec:created', execRow);
  }

  drainExecutionQueue(db, io);
  const rawBatch = (syncBatchStatus(db, io, batchId) || db.prepare('SELECT * FROM execution_batches WHERE id = ?').get(batchId)) as any;
  const batch: ExecutionBatchRecord = {
    ...rawBatch,
    browsers: parseJSON<string[]>(typeof rawBatch.browsers === 'string' ? rawBatch.browsers : JSON.stringify(rawBatch.browsers || ['chromium']), ['chromium']),
  };
  const executions = db.prepare(`
    SELECT e.*, tc.title AS tc_title, a.name AS agent_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `).all(batchId);

  return {
    status: 201 as const,
    batch,
    executions,
    executionIds,
  };
}

router.get('/', requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { project_id, status, trigger_source } = req.query as Record<string, string | undefined>;
  const { limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 30, maxLimit: 100 });

  const conditions: string[] = [];
  const params: any[] = [];
  if (project_id) { conditions.push('b.project_id = ?'); params.push(project_id); }
  if (status) { conditions.push('b.status = ?'); params.push(status); }
  if (trigger_source) { conditions.push('b.trigger_source = ?'); params.push(trigger_source); }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const total = (db.prepare(`SELECT COUNT(*) AS n FROM execution_batches b ${where}`).get(...params) as any)?.n ?? 0;
  const rows = db.prepare(`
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
  `).all(...params, limit, offset) as any[];

  res.json({
    batches: rows.map((r) => ({ ...r, browsers: parseJSON(r.browsers, ['chromium']) })),
    total,
    limit,
    offset,
  });
});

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
  const batch = db.prepare(`
    SELECT b.*, p.name AS project_name, u.name AS created_by_name
    FROM execution_batches b
    LEFT JOIN projects p ON p.id = b.project_id
    LEFT JOIN users u ON u.id = b.created_by
    WHERE b.id = ?
  `).get(req.params.id) as any;

  if (!batch) {
    res.status(404).json({ error: 'Lote não encontrado' });
    return;
  }

  const executions = db.prepare(`
    SELECT e.*, tc.title AS tc_title, a.name AS agent_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `).all(req.params.id) as any[];

  res.json({
    batch: { ...batch, browsers: parseJSON(batch.browsers, ['chromium']) },
    executions: executions.map((e) => ({
      ...e,
      browsers: parseJSON(e.browsers, ['chromium']),
      api_metrics: parseJSON(e.api_metrics, []),
    })),
  });
});

router.post('/:id/cancel', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const batch = db.prepare('SELECT * FROM execution_batches WHERE id = ?').get(req.params.id) as any;
  if (!batch) {
    res.status(404).json({ error: 'Lote não encontrado' });
    return;
  }

  const activeExecs = db.prepare(`
    SELECT id, agent_id FROM executions
    WHERE batch_id = ? AND status IN ('queued', 'running', 'paused')
  `).all(req.params.id) as Array<{ id: string; agent_id: string | null }>;

  db.transaction(() => {
    db.prepare(`
      UPDATE executions
      SET status = 'cancelled', finished_at = COALESCE(finished_at, datetime('now'))
      WHERE batch_id = ? AND status IN ('queued', 'running', 'paused')
    `).run(req.params.id);
    db.prepare(`
      UPDATE execution_batches
      SET status = 'cancelled', finished_at = COALESCE(finished_at, datetime('now'))
      WHERE id = ?
    `).run(req.params.id);
  })();

  let io: ReturnType<typeof getIo> | null = null;
  try { io = getIo(); } catch { io = null; }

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
