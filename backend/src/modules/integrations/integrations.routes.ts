import { Router, Response } from 'express';
import { z } from 'zod';
import rateLimit from 'express-rate-limit';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject } from '../../shared/middleware/project-scope';
import { parseJSON, redactSecrets } from '../../shared/utils';
import { asyncValidateWebhookUrl, isSafeUrl } from '../../shared/ssrf';
import { maskWebhookUrl } from './webhook-mask';
import {
  buildPayload,
  IntegrationRow,
  sendSmtpEmail,
  SmtpConfig,
  WebhookData,
} from './notification.service';

export { buildPayload, sendSmtpEmail, WebhookData };

function maskIntegrationRow(row: IntegrationRow) {
  const rawSmtp = parseJSON<Record<string, unknown>>(row.smtp_config, {});
  const maskedSmtp: Record<string, unknown> = { ...rawSmtp };
  if (typeof maskedSmtp.pass === 'string' && maskedSmtp.pass.length > 0) {
    maskedSmtp.has_pass = true;
    maskedSmtp.pass = '********';
  }
  return {
    ...row,
    webhook_url: row.webhook_url ? maskWebhookUrl(String(row.webhook_url), row.type) : '',
    events: parseJSON<string[]>(row.events, []),
    include_flags: parseJSON<Record<string, boolean>>(row.include_flags, {}),
    smtp_config: maskedSmtp,
  };
}

const testIntegrationLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  message: { error: 'Muitas tentativas de teste de integração. Aguarde 1 minuto.' },
});

const router = Router();
router.use(authenticate);

const includeFlagsSchema = z.object({
  detailed_report: z.boolean().default(false),
  steps: z.boolean().default(false),
  artifacts: z.boolean().default(false),
  environment_info: z.boolean().default(false),
  browser_info: z.boolean().default(false),
  error_summary: z.boolean().default(false),
  retry_info: z.boolean().default(false),
  flaky_detection: z.boolean().default(false),
});

const smtpConfigSchema = z
  .object({
    host: z.string().optional(),
    port: z.number().int().min(1).max(65535).default(587),
    secure: z.boolean().default(false),
    user: z.string().optional(),
    pass: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    subject_prefix: z.string().default('[goState]'),
  })
  .optional();

const integrationBaseSchema = z.object({
  type: z.enum([
    'discord',
    'slack',
    'teams',
    'webhook',
    'telegram',
    'pagerduty',
    'smtp',
    'jira',
    'github',
    'mattermost',
    'opsgenie',
    'grafana',
    'linear',
    'datadog',
  ]),
  jira_config: z
    .object({
      base_url: z.string().optional(),
      email: z.string().optional(),
      api_token: z.string().optional(),
      project_key: z.string().optional(),
      issue_type: z.string().default('Bug'),
    })
    .optional(),
  github_config: z
    .object({
      repo: z.string().optional(),
      token: z.string().optional(),
      labels: z.array(z.string()).default(['gostate', 'automated-test']),
    })
    .optional(),
  label: z.string().min(1).max(120),
  webhook_url: z.string().default('').optional(),
  events: z
    .array(
      z.enum([
        'execution.passed',
        'execution.failed',
        'execution.error',
        'execution.started',
        'execution.queued',
        'execution.retried',
        'execution.flaky',
        'plan.finished',
        'plan.started',
        'schedule.triggered',
      ]),
    )
    .default(['execution.failed']),
  enabled: z.boolean().default(true),
  project_id: z.string().uuid().nullable().optional(),
  include_flags: includeFlagsSchema.default({}),
  smtp_config: smtpConfigSchema.optional(),
});

const integrationSchema = integrationBaseSchema.superRefine((data, ctx) => {
  if (!['smtp', 'jira', 'github', 'linear', 'opsgenie', 'datadog'].includes(data.type) && !data.webhook_url) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'webhook_url é obrigatório para este tipo', path: ['webhook_url'] });
  }
  if (data.type === 'smtp') {
    const cfg = (data.smtp_config || {}) as Record<string, unknown>;
    if (!cfg['host']) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'SMTP host obrigatório', path: ['smtp_config', 'host'] });
    if (!cfg['user']) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'SMTP usuário obrigatório', path: ['smtp_config', 'user'] });
    if (!cfg['pass']) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'SMTP senha obrigatória', path: ['smtp_config', 'pass'] });
    if (!cfg['from']) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'SMTP remetente obrigatório', path: ['smtp_config', 'from'] });
    if (!cfg['to']) ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'SMTP destinatário obrigatório', path: ['smtp_config', 'to'] });
  }
});

router.get(
  '/',
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    try {
      const { project_id } = req.query as { project_id?: string };
      const isAdmin = req.user!.role === 'admin';
      let rows: IntegrationRow[];
      if (project_id) {
        rows = isAdmin
          ? (db
              .prepare('SELECT * FROM integrations WHERE project_id = ? OR project_id IS NULL ORDER BY created_at DESC')
              .all(project_id) as IntegrationRow[])
          : (db
              .prepare('SELECT * FROM integrations WHERE project_id = ? ORDER BY created_at DESC')
              .all(project_id) as IntegrationRow[]);
      } else if (isAdmin) {
        rows = db.prepare('SELECT * FROM integrations ORDER BY created_at DESC').all() as IntegrationRow[];
      } else {
        rows = db
          .prepare(
            `
        SELECT i.* FROM integrations i
        WHERE i.project_id IS NOT NULL
          AND EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = i.project_id AND pm.user_id = ?)
        ORDER BY i.created_at DESC
      `,
          )
          .all(req.user!.id) as IntegrationRow[];
      }
      res.json({ integrations: rows.map(maskIntegrationRow) });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Integrations] GET / error:', redactSecrets(msg));
      res.status(500).json({ error: 'Erro ao listar integrações' });
    }
  },
);

router.post(
  '/',
  requireProjectAccess('editor', (req) => req.body?.project_id),
  async (req: AuthRequest, res: Response) => {
    const body = integrationSchema.safeParse(req.body);
    if (!body.success) return res.status(400).json({ error: 'Dados inválidos', details: body.error.flatten() });

    if (!body.data.project_id && req.user!.role !== 'admin') {
      return res
        .status(403)
        .json({ error: 'Somente administradores podem criar integrações globais', code: 'PROJECT_ACCESS_DENIED' });
    }

    if (body.data.webhook_url && body.data.type !== 'smtp') {
      const urlCheck = await asyncValidateWebhookUrl(body.data.webhook_url);
      if (!urlCheck.valid || !(await isSafeUrl(body.data.webhook_url))) {
        return res.status(400).json({
          error: `URL de webhook bloqueada (SSRF): ${!urlCheck.valid ? urlCheck.reason : 'host privado/reservado'}`,
        });
      }
    }

    const { type, label, webhook_url, events, enabled, project_id, include_flags, smtp_config } = body.data;
    const db = getDb();
    const id = uuidv4();
    const now = new Date().toISOString();

    try {
      db.prepare(
        `
      INSERT INTO integrations (id, type, label, webhook_url, events, enabled, project_id, include_flags, smtp_config, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `,
      ).run(
        id,
        type,
        label,
        webhook_url || '',
        JSON.stringify(events),
        enabled ? 1 : 0,
        project_id || null,
        JSON.stringify(include_flags),
        JSON.stringify(smtp_config || {}),
        now,
        now,
      );

      const integration = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as IntegrationRow;
      res.status(201).json({ integration: maskIntegrationRow(integration) });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error('[Integrations] POST / error:', redactSecrets(msg));
      res.status(500).json({ error: 'Erro ao criar integração' });
    }
  },
);

router.patch('/:id', async (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const integration = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as IntegrationRow | undefined;
  if (!integration) return res.status(404).json({ error: 'Integração não encontrada' });

  if (!canAccessProject(req.user!, integration.project_id, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }

  const body = integrationBaseSchema.partial().safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Dados inválidos', details: body.error.flatten() });

  if (body.data.project_id !== undefined && body.data.project_id !== integration.project_id) {
    if (!canAccessProject(req.user!, body.data.project_id, true)) {
      return res.status(403).json({ error: 'Acesso negado ao projeto de destino', code: 'PROJECT_ACCESS_DENIED' });
    }
  }

  let nextWebhookUrl = body.data.webhook_url;
  if (
    nextWebhookUrl &&
    integration.webhook_url &&
    nextWebhookUrl === maskWebhookUrl(String(integration.webhook_url), integration.type)
  ) {
    nextWebhookUrl = undefined;
  } else if (nextWebhookUrl) {
    const urlCheck = await asyncValidateWebhookUrl(nextWebhookUrl);
    if (!urlCheck.valid || !(await isSafeUrl(nextWebhookUrl))) {
      return res.status(400).json({
        error: `URL de webhook bloqueada (SSRF): ${!urlCheck.valid ? urlCheck.reason : 'host privado/reservado'}`,
      });
    }
  }

  let nextSmtpConfig = body.data.smtp_config;
  if (nextSmtpConfig) {
    const existingSmtp = parseJSON<SmtpConfig>(integration.smtp_config, {});
    const { has_pass: _ignoreHasPass, ...cleanSmtp } = nextSmtpConfig as SmtpConfig & { has_pass?: boolean };
    const hostChanged = Boolean(cleanSmtp.host && existingSmtp.host && cleanSmtp.host !== existingSmtp.host);
    if (!cleanSmtp.pass || cleanSmtp.pass === '********') {
      if (hostChanged) {
        return res.status(400).json({ error: 'Informe uma nova senha SMTP ao alterar o host' });
      }
      if (existingSmtp.pass) {
        cleanSmtp.pass = existingSmtp.pass;
      }
    }
    nextSmtpConfig = cleanSmtp as z.infer<typeof smtpConfigSchema>;
  }

  const { label, events, enabled, project_id, include_flags } = body.data;
  const now = new Date().toISOString();

  db.prepare(
    `
    UPDATE integrations SET
      label = COALESCE(?, label),
      webhook_url = COALESCE(?, webhook_url),
      events = COALESCE(?, events),
      enabled = COALESCE(?, enabled),
      project_id = COALESCE(?, project_id),
      include_flags = COALESCE(?, include_flags),
      smtp_config = COALESCE(?, smtp_config),
      updated_at = ?
    WHERE id = ?
  `,
  ).run(
    label ?? null,
    nextWebhookUrl ?? null,
    events ? JSON.stringify(events) : null,
    enabled !== undefined ? (enabled ? 1 : 0) : null,
    project_id !== undefined ? project_id || null : null,
    include_flags ? JSON.stringify(include_flags) : null,
    nextSmtpConfig ? JSON.stringify(nextSmtpConfig) : null,
    now,
    id,
  );

  const updated = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as IntegrationRow;
  res.json({ integration: maskIntegrationRow(updated) });
});

router.get('/:id/deliveries', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const integration = db
    .prepare('SELECT id, project_id FROM integrations WHERE id = ?')
    .get(req.params.id) as { id: string; project_id: string | null } | undefined;
  if (!integration) return res.status(404).json({ error: 'Integração não encontrada' });
  if (!canAccessProject(req.user!, integration.project_id, false)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }
  const rows = db
    .prepare(
      `
    SELECT id, event, status, status_code, error, created_at
    FROM integration_deliveries
    WHERE integration_id = ?
    ORDER BY created_at DESC
    LIMIT 50
  `,
    )
    .all(req.params.id);
  res.json({ deliveries: rows });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const integration = db
    .prepare('SELECT id, project_id FROM integrations WHERE id = ?')
    .get(id) as { id: string; project_id: string | null } | undefined;
  if (!integration) return res.status(404).json({ error: 'Integração não encontrada' });
  if (!canAccessProject(req.user!, integration.project_id, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }
  db.prepare('DELETE FROM integrations WHERE id = ?').run(id);
  res.status(204).end();
});

router.post('/:id/test', testIntegrationLimiter, async (req: AuthRequest, res: Response) => {
  const db = getDb();
  const { id } = req.params;
  const integration = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as IntegrationRow | undefined;
  if (!integration) return res.status(404).json({ error: 'Integração não encontrada' });
  if (!canAccessProject(req.user!, integration.project_id, true)) {
    return res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
  }

  const flags = parseJSON<Record<string, boolean>>(integration.include_flags, {});
  const events = parseJSON<string[]>(integration.events, ['execution.failed']);
  const simulatedEvent = events[0] || 'execution.failed';

  const eventStatusMap: Record<string, string> = {
    'execution.passed': 'passed',
    'execution.failed': 'failed',
    'execution.error': 'error',
    'execution.started': 'running',
    'execution.queued': 'queued',
    'execution.retried': 'failed',
    'execution.flaky': 'failed',
    'plan.finished': 'failed',
    'plan.started': 'running',
    'schedule.triggered': 'running',
  };
  const simulatedStatus = eventStatusMap[simulatedEvent] || 'failed';

  const sampleSteps = [
    { name: 'Abrir página de login', status: 'passed', duration_ms: 312 },
    { name: 'Preencher credenciais', status: 'passed', duration_ms: 83 },
    { name: 'Submeter formulário', status: 'passed', duration_ms: 890 },
    { name: 'Aguardar redirecionamento', status: 'passed', duration_ms: 210 },
    { name: 'Verificar URL /dashboard', status: 'passed', duration_ms: 44 },
    {
      name: 'Verificar título da página',
      status: simulatedStatus === 'passed' ? 'passed' : 'failed',
      duration_ms: 55,
      error_message: simulatedStatus !== 'passed' ? 'Expected "Dashboard" but got "Painel"' : undefined,
    },
  ];

  const projectName = integration.project_id
    ? ((db.prepare('SELECT name FROM projects WHERE id = ?').get(integration.project_id) as { name?: string } | undefined)?.name || 'Demo')
    : 'Demo';

  const data: WebhookData = {
    event: simulatedEvent,
    execution_id: 'test-exec-00000000',
    status: simulatedStatus,
    title: '[TESTE] Login com credenciais válidas',
    project: projectName,
    duration_ms: 1550,
    from_schedule: simulatedEvent === 'schedule.triggered',
  };

  if (flags.detailed_report) {
    const passed = sampleSteps.filter((s) => s.status === 'passed').length;
    const failed = sampleSteps.filter((s) => s.status === 'failed').length;
    const total = sampleSteps.length;
    data.detailed_report = {
      total_steps: total,
      passed_steps: passed,
      failed_steps: failed,
      skipped_steps: 0,
      pass_rate: parseFloat(((passed / total) * 100).toFixed(1)),
    };
  }

  if (flags.steps) {
    data.steps = sampleSteps.map((s) => ({
      name: s.name,
      status: s.status,
      duration_ms: s.duration_ms,
      error_message: s.error_message,
    }));
  }

  if (flags.error_summary && simulatedStatus !== 'passed') {
    const failedStep = sampleSteps.find((s) => s.status === 'failed');
    data.error_summary = failedStep?.error_message || 'Timeout ao aguardar elemento #submit-btn (5000ms)';
  }

  if (flags.environment_info) data.environment = 'Staging — QA';
  if (flags.browser_info) data.browsers = ['chromium', 'firefox'];
  if (flags.retry_info) data.retry_count = 1;
  if (flags.flaky_detection) {
    data.flaky = simulatedEvent === 'execution.flaky' || simulatedEvent === 'execution.retried';
  }

  if (flags.artifacts) {
    data.artifact_urls = [
      { filename: 'video-login-test.mp4', url: 'https://gostate.example/artifacts/video-login-test.mp4' },
      { filename: 'screenshot-step-6-fail.png', url: 'https://gostate.example/artifacts/screenshot-step-6-fail.png' },
    ];
    data.artifacts = data.artifact_urls.map((a) => a.filename);
  }

  try {
    if (integration.type === 'smtp') {
      const smtpCfg = parseJSON<SmtpConfig>(integration.smtp_config, {});
      await sendSmtpEmail(smtpCfg, data, true);
      res.json({ ok: true, status: 200 });
    } else {
      if (!(await isSafeUrl(integration.webhook_url))) {
        return res.status(400).json({ error: 'URL de webhook bloqueada (SSRF)' });
      }
      const payload = buildPayload(integration.type, data);
      const resp = await fetch(integration.webhook_url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        redirect: 'error',
      });
      res.json({ ok: resp.ok, status: resp.status });
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[Integrations] POST /:id/test error:', redactSecrets(msg));
    res.status(500).json({ error: 'Falha ao testar integração' });
  }
});

export default router;
