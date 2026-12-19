import cronValidator from 'node-cron';
import { Router, Response } from 'express';
import { z } from 'zod';
import { getDb } from '../../db/schema';
import { authenticate, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject, scheduleProject } from '../../shared/middleware/project-scope';
import { v4 as uuidv4 } from 'uuid';
import { redactSecrets } from '../../shared/utils';

const router = Router();

const scheduleSchema = z.object({
  test_case_id: z.string().uuid().optional(),
  test_plan_id: z.string().uuid().optional(),
  project_id: z.string().uuid().optional(),
  environment_id: z.string().uuid().nullable().optional(),
  cron: z.string().refine((value) => value.trim().split(/\s+/).length === 5 && cronValidator.validate(value), 'Expressão CRON inválida (use cinco campos)'),
  agent_id: z.string().uuid().optional().nullable(),
  browsers: z.array(z.string()).default(['chromium']),
  enabled: z.boolean().default(true),
  label: z.string().min(1).max(120),
});

router.use(authenticate);

function resolveScheduleInputProject(
  db: ReturnType<typeof getDb>,
  input: { project_id?: string; test_plan_id?: string; test_case_id?: string },
): { projectId: string | undefined; mismatch?: boolean } {
  const candidates: string[] = [];
  if (input.project_id) candidates.push(input.project_id);
  if (input.test_plan_id) {
    const tp = db.prepare('SELECT project_id FROM test_plans WHERE id = ?').get(input.test_plan_id) as { project_id: string } | undefined;
    if (tp?.project_id) candidates.push(tp.project_id);
  }
  if (input.test_case_id) {
    const tc = db.prepare('SELECT su.project_id FROM test_cases tc JOIN suites su ON su.id = tc.suite_id WHERE tc.id = ?').get(input.test_case_id) as { project_id: string } | undefined;
    if (tc?.project_id) candidates.push(tc.project_id);
  }
  const unique = Array.from(new Set(candidates));
  if (unique.length > 1) return { projectId: undefined, mismatch: true };
  return { projectId: unique[0] };
}

router.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  try {
    const isAdmin = req.user!.role === 'admin';
    const rows = isAdmin
      ? db.prepare(`
          SELECT s.*, tc.title as tc_title, COALESCE(p.name, tp_p.name, tc_p.name) as project_name,
                 COALESCE(s.project_id, tp.project_id, su.project_id) as resolved_project_id,
                 tp.name as plan_name
          FROM schedules s
          LEFT JOIN test_cases tc ON tc.id = s.test_case_id
          LEFT JOIN suites su ON su.id = tc.suite_id
          LEFT JOIN projects tc_p ON tc_p.id = su.project_id
          LEFT JOIN projects p ON p.id = s.project_id
          LEFT JOIN test_plans tp ON tp.id = s.test_plan_id
          LEFT JOIN projects tp_p ON tp_p.id = tp.project_id
          ORDER BY s.created_at DESC
        `).all()
      : db.prepare(`
          SELECT s.*, tc.title as tc_title, COALESCE(p.name, tp_p.name, tc_p.name) as project_name,
                 COALESCE(s.project_id, tp.project_id, su.project_id) as resolved_project_id,
                 tp.name as plan_name
          FROM schedules s
          LEFT JOIN test_cases tc ON tc.id = s.test_case_id
          LEFT JOIN suites su ON su.id = tc.suite_id
          LEFT JOIN projects tc_p ON tc_p.id = su.project_id
          LEFT JOIN projects p ON p.id = s.project_id
          LEFT JOIN test_plans tp ON tp.id = s.test_plan_id
          LEFT JOIN projects tp_p ON tp_p.id = tp.project_id
          WHERE COALESCE(s.project_id, tp.project_id, su.project_id) IS NOT NULL
            AND EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = COALESCE(s.project_id, tp.project_id, su.project_id)
                AND pm.user_id = ?
            )
          ORDER BY s.created_at DESC
        `).all(req.user!.id);
    res.json({ schedules: rows });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno';
    console.error('[schedules] Erro ao listar agendamentos:', redactSecrets(msg));
    res.status(500).json({ error: 'Erro interno ao listar agendamentos' });
  }
});

router.post('/', (req: AuthRequest, res: Response) => {
  const body = scheduleSchema.safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.flatten() });

  const { test_case_id, test_plan_id, project_id, cron, agent_id, browsers, enabled, label } = body.data;
  if (!test_case_id && !test_plan_id && !project_id) {
    return res.status(400).json({ error: 'Informe test_case_id, test_plan_id ou project_id' });
  }

  const db = getDb();
  const resolved = resolveScheduleInputProject(db, { project_id, test_plan_id, test_case_id });
  if (resolved.mismatch) {
    return res.status(400).json({ error: 'Referências pertencem a projetos distintos' });
  }
  if (!canAccessProject(req.user!, resolved.projectId, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }

  const effectiveProjectId = project_id ?? resolved.projectId ?? null;
  const id = uuidv4();
  const now = new Date().toISOString();
  try {
    db.prepare(`
      INSERT INTO schedules (id, test_case_id, test_plan_id, project_id, cron, agent_id, browsers, enabled, label, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(id, test_case_id ?? null, test_plan_id ?? null, effectiveProjectId, cron, agent_id ?? null, JSON.stringify(browsers), enabled ? 1 : 0, label, req.user!.id, now, now);

    if (body.data.environment_id) db.prepare('UPDATE schedules SET environment_id=? WHERE id=?').run(body.data.environment_id, id);
    const schedule = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
    res.status(201).json({ schedule });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno';
    console.error('[schedules] Erro ao criar agendamento:', redactSecrets(msg));
    res.status(500).json({ error: 'Erro interno ao criar agendamento' });
  }
});

router.patch('/:id', (req: AuthRequest, res: Response) => {
  const { id } = req.params;
  const db = getDb();
  const schedule = db.prepare('SELECT id FROM schedules WHERE id = ?').get(id) as { id: string } | undefined;
  if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });

  const resolvedProjectId = scheduleProject(id);
  if (!canAccessProject(req.user!, resolvedProjectId, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }

  const body = scheduleSchema.partial().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: body.error.flatten() });

  const { cron, agent_id, browsers, enabled, label } = body.data;
  const now = new Date().toISOString();

  try {
    db.prepare(`
      UPDATE schedules SET
        cron = COALESCE(?, cron),
        agent_id = COALESCE(?, agent_id),
        browsers = COALESCE(?, browsers),
        enabled = COALESCE(?, enabled),
        label = COALESCE(?, label),
        updated_at = ?
      WHERE id = ?
    `).run(cron ?? null, agent_id ?? null, browsers ? JSON.stringify(browsers) : null, enabled !== undefined ? (enabled ? 1 : 0) : null, label ?? null, now, id);

    if (body.data.environment_id !== undefined) db.prepare('UPDATE schedules SET environment_id=? WHERE id=?').run(body.data.environment_id, id);
    const updated = db.prepare('SELECT * FROM schedules WHERE id = ?').get(id);
    res.json({ schedule: updated });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Erro interno';
    console.error('[schedules] Erro ao atualizar agendamento:', redactSecrets(msg));
    res.status(500).json({ error: 'Erro interno ao atualizar agendamento' });
  }
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const schedule = db.prepare('SELECT id FROM schedules WHERE id = ?').get(id);
  if (!schedule) return res.status(404).json({ error: 'Agendamento não encontrado' });
  const resolvedProjectId = scheduleProject(id);
  if (!canAccessProject(req.user!, resolvedProjectId, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }
  db.prepare('DELETE FROM schedules WHERE id = ?').run(id);
  res.status(204).end();
});

export default router;
