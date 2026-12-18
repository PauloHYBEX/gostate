import Database from 'better-sqlite3';
import { Router, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { compileGraphToPlaywright, compileStepsToPlaywright } from '../../shared/test-compiler';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { parseJSON } from '../../shared/utils';
import {
  AutomationBaseSchema,
  buildExecutableStepsFromAutomationBase,
  buildScenarioPlaywrightScript,
  mergeAutomationBase,
} from '../qa-hub/qa-automation-base';
import { suggestStepsForUrl } from '../qa-authoring/application/html-step-suggester.service';
import { validateScriptContent } from '../scripts/script-security';

interface TestCaseRow {
  id: string;
  suite_id: string;
  title: string;
  description: string | null;
  steps: string;
  tags: string;
  priority: string;
  status: string;
  type: string;
  automation_base?: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

interface TcVersionRow {
  id: string;
  tc_id: string;
  version: number;
  steps: string;
  comment: string | null;
  author: string;
  author_name?: string;
  created_at: string;
}

const router = Router({ mergeParams: true });
router.use(authenticate);
router.use(
  requireProjectAccess('viewer', (req) => {
    const db = getDb();
    const suite = db.prepare('SELECT project_id FROM suites WHERE id = ?').get(req.params.suiteId) as
      | { project_id: string }
      | undefined;
    return suite?.project_id;
  }),
);

const StepSchema = z.object({
  id: z.string().optional(),
  type: z.enum([
    'goto',
    'click',
    'fill',
    'assert',
    'wait',
    'screenshot',
    'api_call',
    'group',
    'library_ref',
    'expect_visible',
    'expect_text',
    'wait_for',
    'wait_ms',
    'expect_hidden',
    'expect_value',
    'assert_url',
    'assert_title',
    'wait_for_url',
    'hover',
    'double_click',
    'select_option',
    'clear',
    'keyboard',
    'scroll',
    'reference',
  ]),
  label: z.string().optional(),
  params: z.record(z.unknown()).default({}),
  order: z.number().optional(),
  group: z.string().optional(),
  is_secret: z.boolean().optional(),
});

const CanvasSchema = z
  .object({
    editorMode: z.literal('canvas'),
    nodes: z
      .array(z.object({ id: z.string(), type: z.string(), data: z.record(z.unknown()).default({}) }).passthrough()),
    edges: z
      .array(z.object({ source: z.string(), target: z.string(), sourceHandle: z.string().nullable().optional() }).passthrough()),
  })
  .superRefine((graph, ctx) => {
    if (!graph.nodes.length) return;
    try {
      compileGraphToPlaywright(graph);
    } catch (error) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  });

const TestCaseSchema = z.object({
  title: z.string().min(1).max(200),
  description: z.string().optional(),
  steps: z.union([z.array(StepSchema), CanvasSchema]).default([]),
  tags: z.array(z.string()).default([]),
  priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  status: z.enum(['active', 'draft', 'archived']).default('active'),
  type: z.enum(['web', 'api', 'mobile', 'mixed']).default('web'),
  version_comment: z.string().optional(),
});

const SuggestStepsSchema = z.object({
  url: z.string().url(),
  goal: z.string().max(300).optional(),
});

function saveVersion(
  db: Database.Database,
  tcId: string,
  version: number,
  steps: unknown,
  comment: string,
  author: string,
): void {
  db.prepare('INSERT INTO tc_versions (id, tc_id, version, steps, comment, author) VALUES (?, ?, ?, ?, ?, ?)').run(
    uuidv4(),
    tcId,
    version,
    JSON.stringify(steps),
    comment,
    author,
  );
}

function parseTC(tc: TestCaseRow | undefined | null) {
  if (!tc) return null;
  return {
    ...tc,
    steps: typeof tc.steps === 'string' ? parseJSON<unknown>(tc.steps, []) : tc.steps,
    tags: typeof tc.tags === 'string' ? parseJSON<string[]>(tc.tags, []) : tc.tags,
  };
}

router.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const suite = db.prepare('SELECT id FROM suites WHERE id = ?').get(req.params.suiteId) as { id: string } | undefined;
  if (!suite) {
    res.status(404).json({ error: 'Suite não encontrada' });
    return;
  }
  const tcs = db
    .prepare(
      `
    WITH last_execs AS (
      SELECT
        test_case_id,
        id as last_exec_id,
        status as last_exec_status,
        created_at as last_exec_at,
        ROW_NUMBER() OVER (PARTITION BY test_case_id ORDER BY created_at DESC) as rn
      FROM executions
    ),
    exec_counts AS (
      SELECT test_case_id, COUNT(*) as exec_count
      FROM executions
      GROUP BY test_case_id
    )
    SELECT tc.*, u.name as created_by_name,
      COALESCE(ec.exec_count, 0) as exec_count,
      le.last_exec_status,
      le.last_exec_at,
      le.last_exec_id
    FROM test_cases tc
    JOIN users u ON u.id = tc.created_by
    LEFT JOIN exec_counts ec ON ec.test_case_id = tc.id
    LEFT JOIN last_execs le ON le.test_case_id = tc.id AND le.rn = 1
    WHERE tc.suite_id = ? ORDER BY tc.created_at DESC
  `,
    )
    .all(req.params.suiteId) as TestCaseRow[];
  res.json({ test_cases: tcs.map(parseTC) });
});

router.post('/', (req: AuthRequest, res: Response) => {
  const parse = TestCaseSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const db = getDb();
  const suite = db.prepare('SELECT id FROM suites WHERE id = ?').get(req.params.suiteId) as { id: string } | undefined;
  if (!suite) {
    res.status(404).json({ error: 'Suite não encontrada' });
    return;
  }
  const { title, description, steps, tags, priority, status, type, version_comment } = parse.data;
  const id = uuidv4();
  db.prepare(
    `
    INSERT INTO test_cases (id, suite_id, title, description, steps, tags, priority, status, type, created_by)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    id,
    req.params.suiteId,
    title,
    description || null,
    JSON.stringify(steps),
    JSON.stringify(tags),
    priority,
    status,
    type,
    req.user!.id,
  );
  saveVersion(db, id, 1, steps, version_comment || 'Versão inicial', req.user!.id);
  const tc = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(id) as TestCaseRow | undefined;
  res.status(201).json({ test_case: parseTC(tc) });
});

router.get('/:tcId', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT * FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as TestCaseRow | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }
  const suite = db.prepare('SELECT project_id FROM suites WHERE id = ?').get(req.params.suiteId) as
    | { project_id: string }
    | undefined;
  res.json({ test_case: { ...parseTC(tc), project_id: suite?.project_id } });
});

router.post('/:tcId/suggest-steps', async (req: AuthRequest, res: Response) => {
  const parse = SuggestStepsSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  const tc = db
    .prepare('SELECT id FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as { id: string } | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }

  const result = await suggestStepsForUrl(req.user!.id, parse.data.url, parse.data.goal);
  if (!result.ok) {
    res.status(result.statusCode).json({
      error: result.error,
      ...(result.details ? { details: result.details } : {}),
    });
    return;
  }

  res.json({ ...result.payload, cached: result.cached });
});

router.put('/:tcId', (req: AuthRequest, res: Response) => {
  const parse = TestCaseSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  const db = getDb();
  const tc = db
    .prepare('SELECT * FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as TestCaseRow | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }
  const { title, description, steps, tags, priority, status, type, version_comment } = parse.data;
  db.prepare(
    `
    UPDATE test_cases SET title=?, description=?, steps=?, tags=?, priority=?, status=?, type=?, updated_at=datetime('now') WHERE id=?
  `,
  ).run(title, description || null, JSON.stringify(steps), JSON.stringify(tags), priority, status, type, req.params.tcId);
  const lastVersion = db.prepare('SELECT MAX(version) as v FROM tc_versions WHERE tc_id = ?').get(req.params.tcId) as
    | { v: number | null }
    | undefined;
  const nextVer = (lastVersion?.v || 0) + 1;
  saveVersion(db, req.params.tcId, nextVer, steps, version_comment || `Versão ${nextVer}`, req.user!.id);
  const updated = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(req.params.tcId) as TestCaseRow | undefined;
  res.json({ test_case: parseTC(updated) });
});

router.delete('/:tcId', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT id FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as { id: string } | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }
  db.prepare('DELETE FROM test_cases WHERE id = ?').run(req.params.tcId);
  res.json({ message: 'Caso de teste excluído com sucesso' });
});

router.post('/:tcId/duplicate', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT * FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as TestCaseRow | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }
  const newId = uuidv4();
  const now = new Date().toISOString();
  const { target_suite_id } = req.body as { target_suite_id?: string };
  const destSuiteId = target_suite_id || req.params.suiteId;
  if (target_suite_id) {
    const dest = db.prepare('SELECT id FROM suites WHERE id = ?').get(target_suite_id) as { id: string } | undefined;
    if (!dest) {
      res.status(404).json({ error: 'Suite de destino não encontrada' });
      return;
    }
  }
  db.prepare(
    `
    INSERT INTO test_cases (id, suite_id, title, description, steps, tags, priority, status, type, created_by, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    newId,
    destSuiteId,
    `${tc.title} (cópia)`,
    tc.description,
    tc.steps,
    tc.tags,
    tc.priority,
    tc.status,
    tc.type,
    req.user!.id,
    now,
    now,
  );
  saveVersion(db, newId, 1, parseJSON<unknown[]>(tc.steps, []), `Duplicado de ${tc.title}`, req.user!.id);
  const created = db.prepare('SELECT * FROM test_cases WHERE id = ?').get(newId) as TestCaseRow | undefined;
  res.status(201).json({ test_case: parseTC(created) });
});

router.patch('/:tcId/move', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT id FROM test_cases WHERE id = ? AND suite_id = ?')
    .get(req.params.tcId, req.params.suiteId) as { id: string } | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }
  const { target_suite_id } = req.body as { target_suite_id?: string };
  if (!target_suite_id) {
    res.status(400).json({ error: 'target_suite_id é obrigatório' });
    return;
  }
  const targetSuite = db.prepare('SELECT project_id FROM suites WHERE id = ?').get(target_suite_id) as
    | { project_id: string }
    | undefined;
  if (!targetSuite) {
    res.status(404).json({ error: 'Suite de destino não encontrada' });
    return;
  }
  const srcSuite = db.prepare('SELECT project_id FROM suites WHERE id = ?').get(req.params.suiteId) as
    | { project_id: string }
    | undefined;
  if (!srcSuite || srcSuite.project_id !== targetSuite.project_id) {
    res.status(400).json({ error: 'Suites pertencem a projetos diferentes' });
    return;
  }
  db.prepare("UPDATE test_cases SET suite_id = ?, updated_at = datetime('now') WHERE id = ?").run(
    target_suite_id,
    req.params.tcId,
  );
  res.json({ message: 'Caso de teste movido com sucesso' });
});

router.get('/:tcId/versions', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const versions = db
    .prepare(
      `
    SELECT v.*, u.name as author_name FROM tc_versions v JOIN users u ON u.id = v.author
    WHERE v.tc_id = ? ORDER BY v.version DESC
  `,
    )
    .all(req.params.tcId) as TcVersionRow[];
  res.json({ versions: versions.map((v) => ({ ...v, steps: parseJSON<unknown[]>(v.steps, []) })) });
});

export const directTestCaseRoutes = Router();
directTestCaseRoutes.use(authenticate);

directTestCaseRoutes.get('/:id/automation-base', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT id, title, status, steps, automation_base FROM test_cases WHERE id = ?')
    .get(req.params.id) as TestCaseRow | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }

  const rawBase = parseJSON<Record<string, unknown>>(tc.automation_base, {});
  const resolvedBase = mergeAutomationBase(rawBase, null);
  const steps = parseJSON<Array<Record<string, unknown>>>(tc.steps, []);
  let generatedScript = resolvedBase.customScript || '';
  if (!generatedScript) {
    try {
      generatedScript =
        Array.isArray(steps) && steps.length > 0
          ? compileStepsToPlaywright(steps as Parameters<typeof compileStepsToPlaywright>[0])
          : buildScenarioPlaywrightScript(resolvedBase, tc.title);
    } catch {
      generatedScript = buildScenarioPlaywrightScript(resolvedBase, tc.title);
    }
  }

  res.json({
    test_case_id: tc.id,
    title: tc.title,
    status: tc.status,
    automation_base: resolvedBase,
    steps,
    generated_script: generatedScript,
  });
});

directTestCaseRoutes.put('/:id/automation-base', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const tc = db
    .prepare('SELECT id, title, steps, status, automation_base FROM test_cases WHERE id = ?')
    .get(req.params.id) as TestCaseRow | undefined;
  if (!tc) {
    res.status(404).json({ error: 'Caso de teste não encontrado' });
    return;
  }

  const BodySchema = z.object({
    automation_base: AutomationBaseSchema.partial(),
    steps: z.array(StepSchema).optional(),
    status: z.enum(['active', 'draft', 'archived']).optional(),
  });
  const parse = BodySchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  if (parse.data.automation_base?.customScript) {
    const scriptCheck = validateScriptContent(parse.data.automation_base.customScript);
    if (!scriptCheck.valid) {
      res.status(400).json({ error: `Script bloqueado: ${scriptCheck.message}` });
      return;
    }
  }

  const prevBase = parseJSON<Record<string, unknown>>(tc.automation_base, {});
  const nextBase = mergeAutomationBase(prevBase, parse.data.automation_base);
  const nextSteps = parse.data.steps || buildExecutableStepsFromAutomationBase(nextBase, tc.title);
  const nextStatus = parse.data.status || 'active';

  db.prepare(
    `
    UPDATE test_cases
    SET automation_base = ?, steps = ?, status = ?, updated_at = datetime('now')
    WHERE id = ?
  `,
  ).run(JSON.stringify(nextBase), JSON.stringify(nextSteps), nextStatus, req.params.id);

  const lastVer =
    (db.prepare('SELECT MAX(version) AS v FROM tc_versions WHERE tc_id = ?').get(req.params.id) as { v: number | null } | undefined)
      ?.v ?? 0;
  saveVersion(db, req.params.id, lastVer + 1, nextSteps, 'Atualização de base de automação', req.user!.id);

  res.json({
    test_case_id: tc.id,
    automation_base: nextBase,
    steps: nextSteps,
    status: nextStatus,
  });
});

export default router;
