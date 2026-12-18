import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, requireTokenScope, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject } from '../../shared/middleware/project-scope';
import { createExecutionBatch, ExecutionBatchRow } from '../execution-engine/batch.service';
import { parseJSON } from '../../shared/utils';
import { parsePagination } from '../../platform/pagination';
import { getEnvConfig } from '../../platform/env-config';
import { buildJUnitXml } from './junit-xml';
import { buildPipelineTemplates } from './pipeline-templates';
import { logAudit } from '../../shared/audit';

interface CountRow {
  n: number;
}

interface CicdExecutionRow {
  id: string;
  test_case_id: string | null;
  status: string;
  duration_ms: number | null;
  started_at: string | null;
  finished_at: string | null;
  api_metrics: string;
  quality_review_status: string | null;
  tc_title: string | null;
  agent_name: string | null;
}

interface JUnitExecutionRow {
  id: string;
  status: string;
  duration_ms: number | null;
  logs: string | null;
  tc_title: string | null;
}

const router = Router();

const TriggerCicdSchema = z.object({
  project_id: z.string().uuid(),
  test_plan_id: z.string().uuid().optional(),
  suite_id: z.string().uuid().optional(),
  test_case_ids: z.array(z.string().uuid()).min(1).optional(),
  environment_id: z.string().uuid().nullable().optional(),
  max_parallel: z.number().int().min(1).max(100).default(3),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).default(['chromium']),
  timeout: z.number().int().min(5000).max(300000).default(60000),
  label: z.string().min(1).max(160).optional(),
  ci_provider: z.string().max(60).optional(),
  ci_branch: z.string().max(160).optional(),
  ci_commit: z.string().max(80).optional(),
  ci_pipeline_url: z.string().max(400).optional(),
});

function escapeSvgText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

router.post(
  '/trigger',
  authenticate,
  requireTokenScope('ci:trigger'),
  requireProjectAccess('editor', (req) => req.body?.project_id),
  (req: AuthRequest, res: Response) => {
    const parse = TriggerCicdSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
      return;
    }

    const db = getDb();
    const result = createExecutionBatch(db, req.user!.id, {
      ...parse.data,
      video_enabled: false,
      screenshot_enabled: true,
      trigger_source: 'cicd',
      label: parse.data.label || (parse.data.ci_branch ? `CI (${parse.data.ci_branch})` : undefined),
    });

    if ('error' in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    logAudit({
      user_id: req.user!.id,
      action: 'cicd_trigger',
      entity: 'execution_batch',
      entity_id: result.batch.id,
      detail: `${result.batch.ci_provider || 'api'} ${result.batch.ci_branch || ''}`.trim(),
      ip: req.ip,
    });

    const batchId = result.batch.id;
    res.status(202).json({
      batchId,
      status: result.batch.status,
      totalItems: result.batch.total_items,
      statusUrl: `/api/cicd/batches/${batchId}`,
      junitUrl: `/api/cicd/batches/${batchId}/junit.xml`,
      portalUrl: `/executions?batch_id=${batchId}`,
      batch: result.batch,
    });
  },
);

router.get(
  '/batches',
  authenticate,
  requireTokenScope('read:reports'),
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    const { project_id, status } = req.query as Record<string, string | undefined>;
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
    if (req.user!.role !== 'admin') {
      conditions.push('EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = b.project_id AND pm.user_id = ?)');
      params.push(req.user!.id);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const total = (db.prepare(`SELECT COUNT(*) AS n FROM execution_batches b ${where}`).get(...params) as CountRow | undefined)?.n ?? 0;
    const rows = db
      .prepare(
        `
      SELECT b.*, p.name AS project_name
      FROM execution_batches b
      LEFT JOIN projects p ON p.id = b.project_id
      ${where}
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `,
      )
      .all(...params, limit, offset) as ExecutionBatchRow[];

    res.json({
      batches: rows.map((r) => ({ ...r, browsers: parseJSON<string[]>(r.browsers, ['chromium']) })),
      total,
    });
  },
);

router.get('/batches/:batchId', authenticate, requireTokenScope('read:reports'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const batch = db
    .prepare(
      `
    SELECT b.*, p.name AS project_name
    FROM execution_batches b
    LEFT JOIN projects p ON p.id = b.project_id
    WHERE b.id = ?
  `,
    )
    .get(req.params.batchId) as ExecutionBatchRow | undefined;

  if (!batch) {
    res.status(404).json({ error: 'Lote CI/CD não encontrado' });
    return;
  }

  if (!canAccessProject(req.user!, batch.project_id, false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const executions = db
    .prepare(
      `
    SELECT e.id, e.test_case_id, e.status, e.duration_ms, e.started_at, e.finished_at,
      e.api_metrics, e.quality_review_status, tc.title AS tc_title, a.name AS agent_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `,
    )
    .all(req.params.batchId) as CicdExecutionRow[];

  const total = executions.length;
  const passed = executions.filter((e) => e.status === 'passed').length;
  const failed = executions.filter((e) => e.status === 'failed').length;
  const error = executions.filter((e) => e.status === 'error').length;
  const cancelled = executions.filter((e) => e.status === 'cancelled').length;
  const running = executions.filter((e) => e.status === 'running' || e.status === 'paused').length;
  const queued = executions.filter((e) => e.status === 'queued').length;
  const finished = passed + failed + error;
  const passRate = finished > 0 ? Math.round((passed / finished) * 100) : 0;

  res.json({
    batch: { ...batch, browsers: parseJSON<string[]>(batch.browsers, ['chromium']) },
    executions: executions.map((e) => ({ ...e, api_metrics: parseJSON<unknown[]>(e.api_metrics, []) })),
    summary: { total, passed, failed, error, cancelled, running, queued, passRate },
  });
});

router.get('/batches/:batchId/junit.xml', authenticate, requireTokenScope('read:reports'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const batch = db
    .prepare('SELECT id, project_id, label, created_at FROM execution_batches WHERE id = ?')
    .get(req.params.batchId) as { id: string; project_id: string | null; label: string; created_at: string } | undefined;
  if (!batch) {
    res.status(404).json({ error: 'Lote CI/CD não encontrado' });
    return;
  }
  if (!canAccessProject(req.user!, batch.project_id, false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const executions = db
    .prepare(
      `
    SELECT e.id, e.status, e.duration_ms, e.logs, tc.title AS tc_title
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `,
    )
    .all(req.params.batchId) as JUnitExecutionRow[];

  const xml = buildJUnitXml(batch, executions);
  res.set('Content-Type', 'application/xml; charset=utf-8');
  res.send(xml);
});

router.get('/badges/:projectId.svg', (req: Request, res: Response) => {
  const db = getDb();
  const project = db.prepare('SELECT id, name FROM projects WHERE id = ?').get(req.params.projectId) as
    | { id: string; name: string }
    | undefined;

  let label = 'goState QA';
  let statusText = 'sem execuções';
  let color = '#64748b';

  if (project) {
    label = project.name.slice(0, 24);
    const latestBatch = db
      .prepare(
        `
      SELECT status, total_items, passed_items, failed_items
      FROM execution_batches
      WHERE project_id = ?
      ORDER BY created_at DESC LIMIT 1
    `,
      )
      .get(project.id) as { status: string; total_items: number; passed_items: number; failed_items: number } | undefined;

    if (latestBatch && latestBatch.total_items > 0) {
      if (latestBatch.status === 'running' || latestBatch.status === 'queued') {
        statusText = 'executando';
        color = '#0284c7';
      } else if (latestBatch.failed_items === 0 && latestBatch.passed_items > 0) {
        statusText = `${latestBatch.passed_items}/${latestBatch.total_items} passou`;
        color = '#16a34a';
      } else {
        statusText = `${latestBatch.passed_items}/${latestBatch.total_items} (${latestBatch.failed_items} falha)`;
        color = '#dc2626';
      }
    } else {
      const stats = db
        .prepare(
          `
        SELECT
          COUNT(*) AS total,
          COALESCE(SUM(CASE WHEN e.status = 'passed' THEN 1 ELSE 0 END), 0) AS passed
        FROM executions e
        LEFT JOIN test_cases tc ON tc.id = e.test_case_id
        LEFT JOIN suites s ON s.id = tc.suite_id
        LEFT JOIN scripts sc ON sc.id = e.script_id
        WHERE COALESCE(s.project_id, sc.project_id) = ?
          AND e.status IN ('passed', 'failed', 'error')
      `,
        )
        .get(project.id) as { total: number; passed: number } | undefined;

      if (stats && stats.total > 0) {
        const pct = Math.round((stats.passed / stats.total) * 100);
        statusText = `${pct}% (${stats.passed}/${stats.total})`;
        color = pct >= 90 ? '#16a34a' : pct >= 70 ? '#d97706' : '#dc2626';
      }
    }
  }

  const leftWidth = Math.max(80, label.length * 7 + 16);
  const rightWidth = Math.max(90, statusText.length * 6.8 + 16);
  const totalWidth = leftWidth + rightWidth;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="20" role="img" aria-label="${escapeSvgText(label)}: ${escapeSvgText(statusText)}">
  <linearGradient id="s" x2="0" y2="100%">
    <stop offset="0" stop-color="#bbb" stop-opacity=".1"/>
    <stop offset="1" stop-opacity=".1"/>
  </linearGradient>
  <clipPath id="r"><rect width="${totalWidth}" height="20" rx="3" fill="#fff"/></clipPath>
  <g clip-path="url(#r)">
    <rect width="${leftWidth}" height="20" fill="#334155"/>
    <rect x="${leftWidth}" width="${rightWidth}" height="20" fill="${color}"/>
    <rect width="${totalWidth}" height="20" fill="url(#s)"/>
  </g>
  <g fill="#fff" text-anchor="middle" font-family="Verdana,Geneva,DejaVu Sans,sans-serif" font-size="11">
    <text x="${leftWidth / 2}" y="14">${escapeSvgText(label)}</text>
    <text x="${leftWidth + rightWidth / 2}" y="14">${escapeSvgText(statusText)}</text>
  </g>
</svg>`;

  res.set('Content-Type', 'image/svg+xml; charset=utf-8');
  res.set('Cache-Control', 'no-cache, max-age=60');
  res.send(svg);
});

router.get('/templates', authenticate, (req: AuthRequest, res: Response) => {
  const { backendUrl } = getEnvConfig();
  const projectId = String(req.query.project_id || 'PROJECT_ID');
  const testPlanId = req.query.test_plan_id ? String(req.query.test_plan_id) : undefined;
  const suiteId = req.query.suite_id ? String(req.query.suite_id) : undefined;
  const environmentId = req.query.environment_id ? String(req.query.environment_id) : undefined;
  const maxParallel = Math.min(100, Math.max(1, Number(req.query.max_parallel || 3) || 3));

  const templates = buildPipelineTemplates({
    backendUrl,
    projectId,
    testPlanId,
    suiteId,
    environmentId,
    maxParallel,
  });

  res.json({ templates });
});

export default router;
