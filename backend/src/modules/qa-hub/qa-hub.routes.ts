import { Router, Response } from 'express';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { getDb } from '../../db/schema';
import { authenticate, requireRole, AuthRequest } from '../../shared/middleware/auth';
import { parseJSON } from '../../shared/utils';
import { parsePagination } from '../../platform/pagination';
import {
  normalizeRelativePath,
  resolveQaWorkspacePath,
  signQaMediaToken,
  syncQaWorkspace,
  verifyQaMediaToken,
} from './qa-sync.service';
import { logAudit } from '../../shared/audit';
import { queryCache } from '../../platform/query-cache';

const router = Router();

const SyncBodySchema = z.object({
  workspace_path: z.string().max(500).optional(),
}).optional();

function buildMediaUrl(relativePath: string): string {
  const norm = normalizeRelativePath(relativePath);
  const encodedPath = norm.split('/').map((s) => encodeURIComponent(s)).join('/');
  const token = signQaMediaToken(norm);
  return `/api/qa-hub/media/${encodedPath}?media_token=${encodeURIComponent(token)}`;
}

router.post('/sync', authenticate, requireRole('admin', 'tester'), (req: AuthRequest, res: Response) => {
  const parse = SyncBodySchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  try {
    const result = syncQaWorkspace(db, {
      workspacePath: parse.data?.workspace_path,
      triggeredByUserId: req.user!.id,
    });
    logAudit({
      user_id: req.user!.id,
      action: 'sync',
      entity: 'qa_hub',
      entity_id: result.projectId,
      detail: `${result.specs} specs, ${result.runs} runs, ${result.evidences} evidences`,
      ip: req.ip,
    });
    queryCache.invalidatePrefix('qa-hub:');
    queryCache.invalidatePrefix('admin:overview');
    res.json(result);
  } catch (err: any) {
    res.status(400).json({ error: err?.message || 'Falha ao sincronizar workspace QA' });
  }
});

router.get('/summary', authenticate, (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const sourcePath = resolveQaWorkspacePath(db);
  const lastSyncedAt = (db.prepare("SELECT value FROM settings WHERE key = 'qa_hub_last_synced_at'").get() as any)?.value || null;
  const project = db.prepare("SELECT id FROM projects WHERE name = 'Essence QA' LIMIT 1").get() as any;

  const specsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_specs').get() as any)?.n ?? 0;
  const runsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_runs').get() as any)?.n ?? 0;
  const evidencesCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_evidences').get() as any)?.n ?? 0;
  const docsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_docs').get() as any)?.n ?? 0;
  const componentsCount = project
    ? ((db.prepare('SELECT COUNT(*) AS n FROM step_library WHERE project_id = ?').get(project.id) as any)?.n ?? 0)
    : 0;

  const runCounts = db.prepare(`
    SELECT
      COALESCE(SUM(CASE WHEN quality_review_status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
      COALESCE(SUM(CASE WHEN quality_review_status = 'approved_with_remarks' THEN 1 ELSE 0 END), 0) AS approved_with_remarks,
      COALESCE(SUM(CASE WHEN quality_review_status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected,
      COALESCE(SUM(CASE WHEN quality_review_status = 'pending' OR quality_review_status IS NULL THEN 1 ELSE 0 END), 0) AS inconclusive
    FROM qa_hub_runs
  `).get() as any;

  const sprintRows = db.prepare(`
    SELECT
      sp.sprint AS name,
      COUNT(DISTINCT sp.id) AS total_specs,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'approved' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'approved_with_remarks' THEN 1 ELSE 0 END), 0) AS remarks,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'rejected' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'pending' THEN 1 ELSE 0 END), 0) AS inconclusive,
      (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.sprint = sp.sprint) AS evidences_count
    FROM qa_hub_specs sp
    LEFT JOIN qa_hub_runs r ON r.spec_id = sp.id
    GROUP BY sp.sprint
    ORDER BY sp.sprint ASC
  `).all() as any[];

  res.json({
    synced: specsCount > 0,
    sourceDetected: Boolean(sourcePath),
    sourcePath,
    lastSyncedAt,
    projectId: project?.id || null,
    counts: {
      sprints: sprintRows.length,
      specs: specsCount,
      runs: runsCount,
      evidences: evidencesCount,
      docs: docsCount,
      components: componentsCount,
      approved: runCounts?.approved ?? 0,
      approved_with_remarks: runCounts?.approved_with_remarks ?? 0,
      rejected: runCounts?.rejected ?? 0,
      inconclusive: runCounts?.inconclusive ?? 0,
    },
    sprints: sprintRows.map((s) => ({
      ...s,
      label: s.name.replace(/_/g, ' '),
    })),
  });
});

router.get('/specs', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { sprint, search, status } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 100, maxLimit: 200 });

  const conditions: string[] = [];
  const params: any[] = [];

  if (sprint && sprint !== 'all') {
    conditions.push('sp.sprint = ?');
    params.push(sprint);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(sp.title LIKE ? OR sp.spec_key LIKE ? OR sp.source_path LIKE ?)');
    params.push(q, q, q);
  }
  if (status && status !== 'all') {
    const upper = status.trim().toUpperCase();
    if (['APROVADO', 'APROVADO COM RESSALVAS', 'REPROVADO', 'INCONCLUSIVO'].includes(upper)) {
      conditions.push('UPPER(lr.status) = ?');
      params.push(upper);
    } else {
      conditions.push('lr.quality_review_status = ?');
      params.push(status.trim().toLowerCase());
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const latestRunCte = `
    WITH ranked_runs AS (
      SELECT
        r.*,
        ROW_NUMBER() OVER (PARTITION BY r.spec_id ORDER BY COALESCE(r.finished_at, r.started_at, r.updated_at) DESC) AS rn
      FROM qa_hub_runs r
      WHERE r.spec_id IS NOT NULL
    )
  `;

  const total = (db.prepare(`
    ${latestRunCte}
    SELECT COUNT(*) AS n
    FROM qa_hub_specs sp
    LEFT JOIN ranked_runs lr ON lr.spec_id = sp.id AND lr.rn = 1
    ${where}
  `).get(...params) as any)?.n ?? 0;

  const rows = db.prepare(`
    ${latestRunCte}
    SELECT
      sp.id,
      sp.project_id,
      sp.spec_key,
      sp.sprint,
      sp.title,
      sp.source_path,
      sp.test_case_id,
      lr.execution_id AS latest_execution_id,
      lr.status AS latest_status,
      lr.quality_review_status,
      lr.front_branch,
      lr.back_branch,
      lr.duration_ms,
      lr.steps_json,
      lr.api_metrics_json,
      lr.started_at,
      lr.finished_at,
      (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.spec_id = sp.id) AS evidences_count,
      (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.spec_id = sp.id AND ev.is_bug = 1) AS bug_evidences_count
    FROM qa_hub_specs sp
    LEFT JOIN ranked_runs lr ON lr.spec_id = sp.id AND lr.rn = 1
    ${where}
    ORDER BY sp.sprint ASC, sp.spec_key ASC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as any[];

  const specs = rows.map((row) => {
    const steps = parseJSON<any[]>(row.steps_json, []);
    const apiMetrics = parseJSON<any[]>(row.api_metrics_json, []);
    return {
      id: row.id,
      project_id: row.project_id,
      spec_key: row.spec_key,
      sprint: row.sprint,
      title: row.title,
      source_path: row.source_path,
      test_case_id: row.test_case_id,
      latest_execution_id: row.latest_execution_id,
      latest_status: row.latest_status || 'SEM_EXECUCAO',
      quality_review_status: row.quality_review_status || 'pending',
      front_branch: row.front_branch,
      back_branch: row.back_branch,
      duration_ms: row.duration_ms,
      steps_count: steps.length,
      evidences_count: row.evidences_count ?? 0,
      bug_evidences_count: row.bug_evidences_count ?? 0,
      api_metrics_count: apiMetrics.length,
      started_at: row.started_at,
      finished_at: row.finished_at,
    };
  });

  res.json({ specs, total, page, limit });
});

router.get('/specs/:id', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const spec = db.prepare(`
    SELECT * FROM qa_hub_specs
    WHERE id = ? OR spec_key = ? OR test_case_id = ?
    LIMIT 1
  `).get(req.params.id, req.params.id, req.params.id) as any;

  if (!spec) {
    res.status(404).json({ error: 'Spec QA não encontrado' });
    return;
  }

  const rawRuns = db.prepare(`
    SELECT * FROM qa_hub_runs
    WHERE spec_id = ?
    ORDER BY COALESCE(finished_at, started_at, updated_at) DESC
  `).all(spec.id) as any[];

  const runs = rawRuns.map((r) => ({
    id: r.id,
    executionId: r.execution_id,
    runKey: r.run_key,
    sprint: r.sprint,
    title: r.title,
    status: r.status,
    qualityReviewStatus: r.quality_review_status,
    frontBranch: r.front_branch,
    backBranch: r.back_branch,
    frontCommit: r.front_commit,
    backCommit: r.back_commit,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: r.duration_ms,
    steps: parseJSON<any[]>(r.steps_json, []),
    apiMetrics: parseJSON<any[]>(r.api_metrics_json, []),
    diagnostics: parseJSON<Record<string, any>>(r.diagnostics_json, {}),
    extra: parseJSON<Record<string, any>>(r.extra_json, {}),
  }));

  const latestRun = runs[0] || null;
  const rawEvidences = db.prepare(`
    SELECT * FROM qa_hub_evidences
    WHERE spec_id = ?
    ORDER BY file_name ASC
  `).all(spec.id) as any[];

  const evidence = rawEvidences.map((ev) => ({
    id: ev.id,
    label: ev.label,
    fileName: ev.file_name,
    relativePath: ev.relative_path,
    sprint: ev.sprint,
    folder: ev.folder,
    ext: ev.ext,
    mimeType: ev.mime_type,
    sizeBytes: ev.size_bytes,
    isBug: Boolean(ev.is_bug),
    type: ev.is_bug ? 'bug' : (ev.mime_type.startsWith('image/') ? 'screenshot' : 'document'),
    mediaUrl: buildMediaUrl(ev.relative_path),
  }));

  const ticketMatch = spec.spec_key.match(/(\d{3,5})(?:_|$)/);
  const ticketNum = ticketMatch ? ticketMatch[1] : null;

  const designDoc = (ticketNum
    ? db.prepare("SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'design' AND relative_path LIKE ? LIMIT 1").get(`%${ticketNum}%`)
    : null) as any
    || (db.prepare("SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'design' AND (sprint = ? OR relative_path LIKE ?) LIMIT 1").get(spec.sprint, `%${spec.sprint}%`) as any)
    || null;

  const sprintDoc = db.prepare(
    "SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'doc' AND sprint = ? ORDER BY CASE WHEN relative_path LIKE '%kiwitcms.md' THEN 0 ELSE 1 END LIMIT 1"
  ).get(spec.sprint) as any || null;

  res.json({
    spec: {
      id: spec.id,
      projectId: spec.project_id,
      specKey: spec.spec_key,
      sprint: spec.sprint,
      title: spec.title,
      sourcePath: spec.source_path,
      testCaseId: spec.test_case_id,
    },
    executionId: latestRun?.executionId || null,
    testCaseId: spec.test_case_id,
    runs,
    steps: latestRun?.steps || [],
    apiMetrics: latestRun?.apiMetrics || [],
    evidence,
    designDoc: designDoc ? { id: designDoc.id, title: designDoc.title, relativePath: designDoc.relative_path, content: designDoc.content } : null,
    sprintDoc: sprintDoc ? { id: sprintDoc.id, title: sprintDoc.title, relativePath: sprintDoc.relative_path, content: sprintDoc.content } : null,
    sourceCode: spec.source_code || '',
  });
});

router.get('/evidence', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { sprint, spec_id, search, type } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 60, maxLimit: 200 });

  const conditions: string[] = [];
  const params: any[] = [];

  if (sprint && sprint !== 'all') {
    conditions.push('ev.sprint = ?');
    params.push(sprint);
  }
  if (spec_id) {
    conditions.push('(ev.spec_id = ? OR sp.test_case_id = ?)');
    params.push(spec_id, spec_id);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(ev.label LIKE ? OR ev.file_name LIKE ? OR ev.folder LIKE ? OR sp.title LIKE ?)');
    params.push(q, q, q, q);
  }
  if (type === 'bug') {
    conditions.push('ev.is_bug = 1');
  } else if (type === 'screenshot') {
    conditions.push("ev.mime_type LIKE 'image/%'");
  } else if (type === 'report' || type === 'document') {
    conditions.push("ev.mime_type NOT LIKE 'image/%'");
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const total = (db.prepare(`
    SELECT COUNT(*) AS n
    FROM qa_hub_evidences ev
    LEFT JOIN qa_hub_specs sp ON sp.id = ev.spec_id
    ${where}
  `).get(...params) as any)?.n ?? 0;

  const rows = db.prepare(`
    SELECT ev.*, sp.title AS spec_title, sp.spec_key, r.execution_id
    FROM qa_hub_evidences ev
    LEFT JOIN qa_hub_specs sp ON sp.id = ev.spec_id
    LEFT JOIN qa_hub_runs r ON r.id = ev.run_id
    ${where}
    ORDER BY ev.is_bug DESC, ev.sprint ASC, ev.folder ASC, ev.file_name ASC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as any[];

  const evidence = rows.map((ev) => ({
    id: ev.id,
    sprint: ev.sprint,
    folder: ev.folder,
    spec_id: ev.spec_id,
    spec_key: ev.spec_key,
    spec_title: ev.spec_title || ev.folder.replace(/_/g, ' '),
    run_id: ev.run_id,
    execution_id: ev.execution_id,
    label: ev.label,
    fileName: ev.file_name,
    relativePath: ev.relative_path,
    ext: ev.ext,
    mimeType: ev.mime_type,
    sizeBytes: ev.size_bytes,
    isBug: Boolean(ev.is_bug),
    type: ev.is_bug ? 'bug' : (ev.mime_type.startsWith('image/') ? 'screenshot' : 'report'),
    mediaUrl: buildMediaUrl(ev.relative_path),
  }));

  res.json({ evidence, total, page, limit });
});

router.get('/components', authenticate, (_req: AuthRequest, res: Response) => {
  const db = getDb();
  const project = db.prepare("SELECT id FROM projects WHERE name = 'Essence QA' LIMIT 1").get() as any;
  if (!project) {
    res.json({ components: [] });
    return;
  }

  const rows = db.prepare(`
    SELECT id, name, description, steps, updated_at
    FROM step_library
    WHERE project_id = ?
    ORDER BY name ASC
  `).all(project.id) as any[];

  const components = rows.map((row) => {
    const steps = parseJSON<any[]>(row.steps, []);
    const firstParams = steps[0]?.params || {};
    return {
      id: row.id,
      name: row.name,
      category: firstParams.category || 'component',
      filePath: firstParams.sourcePath || '',
      description: row.description || '',
      exports: Array.isArray(firstParams.exports) ? firstParams.exports : [],
      steps,
      updatedAt: row.updated_at,
    };
  });

  res.json({ components });
});

router.get('/docs', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { category, sprint, search, include_content } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 50, maxLimit: 200 });
  const conditions: string[] = [];
  const params: any[] = [];

  if (category && ['design', 'doc'].includes(category)) {
    conditions.push('category = ?');
    params.push(category);
  }
  if (sprint && sprint !== 'all') {
    conditions.push('sprint = ?');
    params.push(sprint);
  }
  if (search && search.trim()) {
    const q = `%${search.trim()}%`;
    conditions.push('(title LIKE ? OR relative_path LIKE ?)');
    params.push(q, q);
  }

  const withContent = include_content === 'true';
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM qa_hub_docs ${where}`).get(...params) as any)?.n ?? 0;
  const rows = db.prepare(`
    SELECT id, category, sprint, relative_path, title, ${withContent ? 'content,' : ''} size_bytes, updated_at
    FROM qa_hub_docs
    ${where}
    ORDER BY category ASC, relative_path ASC
    LIMIT ? OFFSET ?
  `).all(...params, limit, offset) as any[];

  res.json({
    docs: rows.map((d) => ({
      id: d.id,
      category: d.category,
      sprint: d.sprint,
      relativePath: d.relative_path,
      title: d.title,
      sizeBytes: d.size_bytes,
      ...(withContent ? { content: d.content } : {}),
      updatedAt: d.updated_at,
    })),
    total,
    page,
    limit,
  });
});

router.get('/docs/:id', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM qa_hub_docs WHERE id = ?').get(req.params.id) as any;
  if (!row) {
    res.status(404).json({ error: 'Documento não encontrado' });
    return;
  }
  res.json({
    doc: {
      id: row.id,
      category: row.category,
      sprint: row.sprint,
      relativePath: row.relative_path,
      title: row.title,
      sizeBytes: row.size_bytes,
      content: row.content,
      updatedAt: row.updated_at,
    },
  });
});

router.get('/media/*', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const rawPath = (req.params as any)[0] || '';
  const relativePath = normalizeRelativePath(decodeURIComponent(String(rawPath)));

  const mediaToken = req.query.media_token;
  if (!req.user && !verifyQaMediaToken(mediaToken, relativePath)) {
    res.status(401).json({ error: 'Token de mídia inválido ou ausente' });
    return;
  }

  if (!relativePath || relativePath.includes('..') || path.isAbsolute(relativePath)) {
    res.status(400).json({ error: 'Caminho de mídia inválido' });
    return;
  }

  const sourcePath = resolveQaWorkspacePath(db);
  if (!sourcePath) {
    res.status(404).json({ error: 'Diretório QA não configurado' });
    return;
  }

  const resolved = path.resolve(sourcePath, relativePath);
  const rootWithSep = sourcePath.endsWith(path.sep) ? sourcePath : sourcePath + path.sep;
  if (!resolved.startsWith(rootWithSep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    res.status(404).json({ error: 'Arquivo não encontrado' });
    return;
  }

  res.set('Cache-Control', 'private, max-age=300');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

export default router;
