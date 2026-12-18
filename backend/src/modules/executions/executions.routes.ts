import { Router, Request, Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject, executionProject } from '../../shared/middleware/project-scope';
import { signArtifactUrl } from '../../shared/artifact-url';
import { logAudit } from '../../shared/audit';
import { readExecLog } from '../../shared/exec-logs';
import { AutomationBaseSchema } from '../qa-hub/qa-automation-base';
import { validateScriptContent } from '../scripts/script-security';
import executionArtifactsRoutes from './execution-artifacts.routes';
import {
  formatExecutionJson,
  getExecutionById,
  getExecutionDetails,
  insertExecutionComment,
  insertExecutionIntervention,
  listExecutions,
  resolveExecutionTargetProject,
} from './executions.repository';
import {
  authenticateAgentOrUser,
  cancelExecution,
  createExecution,
  getIoOptional,
  rerunExecution,
  resolveAutomationBaseResponse,
  transitionExecutionStatus,
} from './executions.service';

const createExecLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 30,
  message: { error: 'Muitas execuções iniciadas. Aguarde 1 minuto.' },
  skip: (req) => !!(req as Request & { isAgent?: boolean }).isAgent,
});

const CreateExecSchema = z.object({
  test_case_id: z.string().uuid().optional(),
  script_id: z.string().uuid().optional(),
  test_plan_id: z.string().uuid().optional(),
  environment_id: z.string().uuid().optional(),
  scriptContent: z.string().optional(),
  video_enabled: z.boolean().default(true),
  screenshot_enabled: z.boolean().default(true),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).default(['chromium']),
  timeout: z.number().int().min(5000).max(300000).default(60000),
});

const CreateExecutionCommentSchema = z.object({
  content: z.string().min(1).max(2000),
  step_index: z.number().int().min(0).optional(),
  timestamp_ms: z.number().int().min(0).optional(),
});

const CreateExecutionInterventionSchema = z.object({
  type: z.enum(['add_step', 'update_selector', 'insert_wait', 'add_assertion', 'note']),
  label: z.string().min(1).max(200),
  payload: z.record(z.unknown()).default({}),
  target_step_index: z.number().int().min(0).optional(),
  target_timestamp_ms: z.number().int().min(0).optional(),
});

const UpdateExecutionInterventionSchema = z.object({
  status: z.enum(['pending', 'approved', 'applied', 'rejected', 'cancelled']),
});

const ReviewExecutionSchema = z.object({
  quality_review_status: z.enum(['pending', 'approved', 'approved_with_remarks', 'rejected']),
  quality_review_note: z.string().max(4000).optional(),
});

const RerunExecutionSchema = z.object({
  automation_base_override: AutomationBaseSchema.partial().optional(),
  scriptContent: z.string().max(100000).optional(),
  persist_to_case: z.boolean().default(false),
  execution_mode: z.enum(['standard', 'ephemeral']).default('standard'),
  ephemeral_config: z
    .object({
      template_id: z.string().optional(),
      base_image: z.string().optional(),
      memory_mb: z.number().int().min(128).max(8192).optional(),
      ttl_seconds: z.number().int().min(30).max(3600).optional(),
    })
    .optional(),
  environment_id: z.string().uuid().nullable().optional(),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).optional(),
  video_enabled: z.boolean().optional(),
  screenshot_enabled: z.boolean().optional(),
  timeout: z.number().int().min(5000).max(300000).optional(),
});

const router = Router();

router.use(executionArtifactsRoutes);

router.get(
  '/',
  authenticate,
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    const {
      project_id,
      status,
      batch_id,
      trigger_source,
      limit = '50',
      offset = '0',
      date_from,
      date_to,
      test_case_id,
      test_plan_id,
    } = req.query as Record<string, string | undefined>;

    const parsedLimit = parseInt(limit, 10) || 50;
    const parsedOffset = parseInt(offset, 10) || 0;

    const { executions, total } = listExecutions(db, {
      project_id,
      status,
      batch_id,
      trigger_source,
      limit: parsedLimit,
      offset: parsedOffset,
      date_from,
      date_to,
      test_case_id,
      test_plan_id,
      userId: req.user!.id,
      isAdmin: req.user!.role === 'admin',
    });

    res.json({ executions, total, limit: parsedLimit, offset: parsedOffset });
  },
);

router.post(
  '/',
  authenticate,
  createExecLimiter,
  requireProjectAccess('editor', (req) => resolveExecutionTargetProject(getDb(), req.body || {})),
  (req: AuthRequest, res: Response) => {
    const parse = CreateExecSchema.safeParse(req.body);
    if (!parse.success) {
      res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
      return;
    }
    if (parse.data.scriptContent) {
      const contentCheck = validateScriptContent(parse.data.scriptContent);
      if (!contentCheck.valid) {
        res.status(400).json({ error: `Script bloqueado: ${contentCheck.message}` });
        return;
      }
    }

    const execution = createExecution(getDb(), parse.data, req.user!.id, req.ip);
    res.status(201).json({ execution });
  },
);

router.get('/:id', authenticate, (req: AuthRequest, res: Response) => {
  const details = getExecutionDetails(getDb(), req.params.id);
  if (!details) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  res.json({
    execution: formatExecutionJson(details.execution),
    steps: details.steps,
    artifacts: details.artifacts.map((art) =>
      signArtifactUrl({
        ...art,
        url: art.url || `/api/artifacts/${art.execution_id}/${art.filename}`,
      }),
    ),
    comments: details.comments,
    interventions: details.interventions,
  });
});

router.get('/:id/automation-base', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const payload = resolveAutomationBaseResponse(db, req.params.id);
  if (!payload) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }
  res.json(payload);
});

router.post('/:id/rerun', authenticate, createExecLimiter, async (req: AuthRequest, res: Response) => {
  const parse = RerunExecutionSchema.safeParse(req.body || {});
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }
  if (parse.data.scriptContent) {
    const contentCheck = validateScriptContent(parse.data.scriptContent);
    if (!contentCheck.valid) {
      res.status(400).json({ error: `Script bloqueado: ${contentCheck.message}` });
      return;
    }
  }
  if (parse.data.automation_base_override?.customScript) {
    const customCheck = validateScriptContent(parse.data.automation_base_override.customScript);
    if (!customCheck.valid) {
      res.status(400).json({ error: `Script bloqueado: ${customCheck.message}` });
      return;
    }
  }

  const db = getDb();
  const existing = getExecutionById(db, req.params.id);
  if (!existing) {
    res.status(404).json({ error: 'Execução original não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const result = await rerunExecution(db, req.params.id, parse.data, req.user!.id, req.ip);
  if (!result.ok) {
    res.status(result.statusCode).json({ error: result.error, ...(result.code ? { code: result.code } : {}) });
    return;
  }
  res.status(201).json({ execution: result.execution, rerun_from: result.rerun_from });
});

router.patch('/:id/review', authenticate, (req: AuthRequest, res: Response) => {
  const parse = ReviewExecutionSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const db = getDb();
  const execution = db.prepare('SELECT id FROM executions WHERE id = ?').get(req.params.id) as { id: string } | undefined;
  if (!execution) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  db.prepare('UPDATE executions SET quality_review_status = ?, quality_review_note = ? WHERE id = ?').run(
    parse.data.quality_review_status,
    parse.data.quality_review_note ?? null,
    req.params.id,
  );

  const updated = getExecutionById(db, req.params.id)!;
  getIoOptional()?.emit('exec:update', {
    id: req.params.id,
    quality_review_status: updated.quality_review_status,
    quality_review_note: updated.quality_review_note,
  });

  logAudit({
    user_id: req.user!.id,
    action: 'review',
    entity: 'execution',
    entity_id: req.params.id,
    detail: parse.data.quality_review_status,
    ip: req.ip,
  });

  res.json({ execution: formatExecutionJson(updated) });
});

router.get('/:id/logs', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const execution = db
    .prepare('SELECT id, logs, status FROM executions WHERE id = ?')
    .get(req.params.id) as { id: string; logs: string | null; status: string } | undefined;
  if (!execution) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }
  const fileLogs = readExecLog(req.params.id);
  res.json({ logs: fileLogs || execution.logs || '', status: execution.status });
});

router.post('/:id/cancel', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const execution = getExecutionById(db, req.params.id);
  if (!execution) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const result = cancelExecution(db, req.params.id, req.user!.id, req.ip);
  if (!result.ok) {
    res.status(result.statusCode).json({ error: result.error });
    return;
  }
  res.json({ message: 'Execução cancelada' });
});

router.post('/:id/comments', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const execution = db.prepare('SELECT id FROM executions WHERE id = ?').get(req.params.id) as { id: string } | undefined;
  if (!execution) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const parse = CreateExecutionCommentSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const comment = insertExecutionComment(db, {
    executionId: req.params.id,
    userId: req.user!.id,
    content: parse.data.content,
    stepIndex: parse.data.step_index,
    timestampMs: parse.data.timestamp_ms,
  });

  getIoOptional()?.emit('exec:comment', { execId: req.params.id, comment });
  res.status(201).json({ comment });
});

router.post('/:id/interventions', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const execution = db.prepare('SELECT id, status FROM executions WHERE id = ?').get(req.params.id) as
    | { id: string; status: string }
    | undefined;
  if (!execution) {
    res.status(404).json({ error: 'Execução não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const parse = CreateExecutionInterventionSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const intervention = insertExecutionIntervention(db, {
    executionId: req.params.id,
    userId: req.user!.id,
    type: parse.data.type,
    label: parse.data.label,
    payload: parse.data.payload,
    targetStepIndex: parse.data.target_step_index,
    targetTimestampMs: parse.data.target_timestamp_ms,
  });

  getIoOptional()?.emit('exec:intervention', { execId: req.params.id, intervention });
  res.status(201).json({ intervention });
});

router.patch('/:id/interventions/:interventionId', authenticate, (req: AuthRequest, res: Response) => {
  const db = getDb();
  const intervention = db
    .prepare('SELECT id FROM execution_interventions WHERE id = ? AND execution_id = ?')
    .get(req.params.interventionId, req.params.id) as { id: string } | undefined;
  if (!intervention) {
    res.status(404).json({ error: 'Intervenção não encontrada' });
    return;
  }
  if (!canAccessProject(req.user!, executionProject(req.params.id), true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const parse = UpdateExecutionInterventionSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  db.prepare(
    `
    UPDATE execution_interventions
    SET status = ?, resolved_at = CASE WHEN ? IN ('applied','rejected','cancelled') THEN datetime('now') ELSE resolved_at END
    WHERE id = ?
  `,
  ).run(parse.data.status, parse.data.status, req.params.interventionId);

  const updated = db
    .prepare(
      `
    SELECT i.*, u.name as user_name
    FROM execution_interventions i
    JOIN users u ON u.id = i.user_id
    WHERE i.id = ?
  `,
    )
    .get(req.params.interventionId);

  getIoOptional()?.emit('exec:intervention', { execId: req.params.id, intervention: updated });
  res.json({ intervention: updated });
});

router.patch('/:id/status', authenticateAgentOrUser, (req: Request, res: Response) => {
  const result = transitionExecutionStatus(getDb(), req.params.id, req.body || {});
  if ('error' in result) {
    res.status(result.statusCode).json({ error: result.error });
    return;
  }
  res.status(result.statusCode).json({ execution: result.execution });
});

export default router;
