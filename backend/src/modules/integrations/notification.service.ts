import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import nodemailer from 'nodemailer';
import { v4 as uuidv4 } from 'uuid';
import { isSafeUrl } from '../../shared/ssrf';
import { parseJSON, redactSecrets } from '../../shared/utils';
import { maskWebhookUrl } from './webhook-mask';

export interface SmtpConfig {
  host?: string;
  port?: number;
  secure?: boolean;
  user?: string;
  pass?: string;
  from?: string;
  to?: string;
  subject_prefix?: string;
}

export type WebhookData = {
  status: string;
  title: string;
  project: string;
  duration_ms: number;
  from_schedule?: boolean;
  event?: string;
  execution_id?: string;
  environment?: string;
  browsers?: string[];
  agent?: string;
  retry_count?: number;
  flaky?: boolean;
  steps?: Array<{ name: string; status: string; duration_ms?: number; error_message?: string }>;
  detailed_report?: {
    total_steps: number;
    passed_steps: number;
    failed_steps: number;
    skipped_steps: number;
    pass_rate?: number;
    logs?: string;
  };
  error_summary?: string;
  artifacts?: string[];
  artifact_urls?: Array<{ filename: string; url: string }>;
};

export interface IntegrationRow {
  id: string;
  type: string;
  label: string;
  webhook_url: string;
  events: string;
  enabled: number;
  project_id: string | null;
  include_flags: string;
  smtp_config: string;
}

export interface ExecutionNotificationInput {
  id: string;
  project_id?: string | null;
  project_name?: string | null;
  tc_title?: string | null;
  duration_ms?: number | null;
  environment_id?: string | null;
  browsers?: string | null;
  agent_id?: string | null;
  error_message?: string | null;
  retry_count?: number | null;
  flaky?: number | boolean | null;
  schedule_id?: string | null;
}

interface ArtifactFileRef {
  filename: string;
  path: string;
  size_bytes: number;
  url: string;
}

interface StepRow {
  name: string;
  type: string | null;
  status: string;
  duration_ms: number | null;
  error_message: string | null;
}

const DISCORD_MAX_FILE_BYTES = 8 * 1024 * 1024;

function statusBadge(status: string): string {
  switch (status) {
    case 'passed':
      return '[PASSED]';
    case 'failed':
      return '[FAILED]';
    case 'running':
      return '[RUNNING]';
    case 'queued':
      return '[QUEUED]';
    default:
      return '[WARN]';
  }
}

function stepBadge(status: string): string {
  if (status === 'passed') return '[OK]';
  if (status === 'failed') return '[FALHOU]';
  return '[PULADO]';
}

function parseIntegrationEvents(rawEvents: string | null | undefined): string[] {
  if (!rawEvents) return [];
  const parsed = parseJSON<unknown>(rawEvents, null);
  if (Array.isArray(parsed)) {
    return parsed.map((item) => String(item));
  }
  return rawEvents.trim().split(/\s+/).filter(Boolean);
}

export async function sendSmtpEmail(cfg: SmtpConfig, data: WebhookData, isTest = false): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port || 587,
    secure: cfg.secure || false,
    auth: { user: cfg.user, pass: cfg.pass },
  });

  const badge = statusBadge(data.status);
  const prefix = cfg.subject_prefix || '[goState]';
  const testTag = isTest ? ' [TESTE]' : '';
  const subject = `${prefix} ${badge} ${data.title}${testTag}`;

  let reportHtml = '';
  if (data.detailed_report) {
    const r = data.detailed_report;
    reportHtml = `<p><strong>Relatório:</strong> ${r.total_steps} steps — ${r.passed_steps} passou · ${r.failed_steps} falhou · ${r.skipped_steps} pulado</p>`;
  }

  let stepsHtml = '';
  if (data.steps && data.steps.length > 0) {
    const rows = data.steps
      .map((s, i) => {
        const ic = stepBadge(s.status);
        const dur = s.duration_ms ? ` <span style="color:#64748b">(${s.duration_ms}ms)</span>` : '';
        const err = s.error_message ? `<br><span style="color:#ef4444;font-size:12px">${s.error_message}</span>` : '';
        return `<tr><td style="padding:4px 8px;color:#94a3b8">${i + 1}</td><td style="padding:4px 8px">${ic} ${s.name}${dur}${err}</td></tr>`;
      })
      .join('');
    stepsHtml = `<table style="width:100%;border-collapse:collapse;margin-top:12px;background:#1a2035;border-radius:6px">${rows}</table>`;
  }

  const statusColor = data.status === 'passed' ? '#10b981' : data.status === 'failed' ? '#ef4444' : '#f59e0b';
  const html = `
    <div style="font-family:Inter,system-ui,sans-serif;background:#0a0d14;color:#e2e8f0;padding:24px;border-radius:10px;max-width:600px;margin:0 auto">
      <div style="border-left:4px solid ${statusColor};padding-left:16px;margin-bottom:20px">
        <h2 style="margin:0;font-size:18px">${badge} ${data.title}</h2>
        <p style="margin:4px 0 0;color:#94a3b8;font-size:13px">${data.from_schedule ? 'Agendamento' : 'Execução manual'}</p>
      </div>
      <table style="width:100%;border-collapse:collapse;margin-bottom:16px">
        <tr><td style="padding:4px 0;color:#64748b;font-size:13px">Projeto</td><td style="padding:4px 0;font-size:13px">${data.project}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;font-size:13px">Status</td><td style="padding:4px 0;font-size:13px;color:${statusColor};font-weight:600">${data.status.toUpperCase()}</td></tr>
        <tr><td style="padding:4px 0;color:#64748b;font-size:13px">Duração</td><td style="padding:4px 0;font-size:13px">${(data.duration_ms / 1000).toFixed(1)}s</td></tr>
      </table>
      ${reportHtml}
      ${stepsHtml}
      <p style="margin-top:24px;color:#475569;font-size:11px;border-top:1px solid #1e293b;padding-top:12px">goState Test Automation${isTest ? ' — E-mail de teste' : ''}</p>
    </div>
  `;

  await transporter.sendMail({
    from: cfg.from,
    to: cfg.to,
    subject,
    html,
  });
}

export function buildPayload(type: string, data: WebhookData): Record<string, unknown> {
  const badge = statusBadge(data.status);
  const color = data.status === 'passed' ? 3066993 : data.status === 'failed' ? 15158332 : data.status === 'running' ? 3447003 : 15844367;
  const scheduleTag = data.from_schedule ? ' [Agendamento]' : '';
  const scheduleSuffix = data.from_schedule ? '\n**Origem:** Agendamento' : '';
  const flakyTag = data.flaky ? ' [Flaky]' : '';
  const retryTag = data.retry_count && data.retry_count > 0 ? `\n**Tentativa:** #${data.retry_count + 1}` : '';

  let reportText = '';
  if (data.detailed_report) {
    const r = data.detailed_report;
    const rate = r.pass_rate != null ? ` (${r.pass_rate.toFixed(0)}%)` : '';
    reportText = `\n**Relatório:** ${r.total_steps} steps — ${r.passed_steps} passou${rate} · ${r.failed_steps} falhou · ${r.skipped_steps} pulado`;
  }

  let envText = '';
  if (data.environment) envText += `\n**Ambiente:** ${data.environment}`;
  if (data.browsers && data.browsers.length > 0) envText += `\n**Browser(s):** ${data.browsers.join(', ')}`;
  if (data.agent) envText += `\n**Agente:** ${data.agent}`;

  let errorText = '';
  if (data.error_summary) errorText = `\n**Erro:** \`${data.error_summary.slice(0, 200)}\``;

  let stepsText = '';
  if (data.steps && data.steps.length > 0) {
    const lines = data.steps
      .map((s, i) => {
        const icon = stepBadge(s.status);
        const dur = s.duration_ms ? ` (${s.duration_ms}ms)` : '';
        const err = s.error_message ? ` — ${s.error_message}` : '';
        return `${i + 1}. ${icon} ${s.name}${dur}${err}`;
      })
      .join('\n');
    stepsText = `\n\`\`\`\n${lines}\n\`\`\``;
  }

  let artifactsText = '';
  if (data.artifact_urls && data.artifact_urls.length > 0) {
    artifactsText = `\n**Artefatos:** ${data.artifact_urls.map((a) => `[${a.filename}](${a.url})`).join(', ')}`;
  } else if (data.artifacts && data.artifacts.length > 0) {
    artifactsText = `\n**Artefatos:** ${data.artifacts.join(', ')}`;
  }

  if (type === 'discord' || type === 'mattermost') {
    const firstImage = data.artifact_urls?.find(
      (a) => a.filename.endsWith('.png') || a.filename.endsWith('.jpg') || a.filename.endsWith('.jpeg'),
    );
    const embed: Record<string, unknown> = {
      title: `${badge} ${data.title}${scheduleTag}`,
      description: [
        `**Projeto:** ${data.project}`,
        `**Status:** ${data.status.toUpperCase()}${flakyTag}`,
        `**Duração:** ${(data.duration_ms / 1000).toFixed(1)}s`,
        scheduleSuffix.trim(),
        retryTag.trim(),
        envText.trim(),
        reportText.trim(),
        errorText.trim(),
        artifactsText.trim(),
        stepsText.trim(),
      ]
        .filter(Boolean)
        .join('\n'),
      color,
      footer: { text: `goState · ${data.event || 'execution'} · ${new Date().toLocaleString('pt-BR')}` },
      timestamp: new Date().toISOString(),
    };
    if (firstImage) embed.image = { url: firstImage.url };
    return type === 'mattermost'
      ? { text: `${badge} **${data.title}** — ${data.status}`, attachments: [embed] }
      : { embeds: [embed] };
  }

  if (type === 'slack') {
    const schedFlag = data.from_schedule ? ' | _agendamento_' : '';
    const reportSlack = data.detailed_report
      ? `\n*Relatório:* ${data.detailed_report.total_steps} steps — ${data.detailed_report.passed_steps} ok · ${data.detailed_report.failed_steps} falha · ${data.detailed_report.skipped_steps} pulado`
      : '';
    const envSlack = data.environment ? `\n*Ambiente:* ${data.environment}` : '';
    const browserSlack = data.browsers?.length ? `\n*Browser:* ${data.browsers.join(', ')}` : '';
    const errorSlack = data.error_summary ? `\n*Erro:* \`${data.error_summary.slice(0, 150)}\`` : '';
    const flakySlack = data.flaky ? ' _flaky_' : '';
    const retrySlack = data.retry_count && data.retry_count > 0 ? `\n*Tentativa:* #${data.retry_count + 1}` : '';
    const artsSlack = data.artifact_urls?.length
      ? `\n*Artefatos:* ${data.artifact_urls.map((a) => `<${a.url}|${a.filename}>`).join(', ')}`
      : data.artifacts?.length
        ? `\n*Artefatos:* ${data.artifacts.join(', ')}`
        : '';
    return {
      text: `${badge} *${data.title}* — ${data.status}${flakySlack}${data.from_schedule ? ' _(agendamento)_' : ''}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `${badge} *${data.title}*\n*Projeto:* ${data.project} | *Status:* ${data.status}${flakySlack} | *Duração:* ${(data.duration_ms / 1000).toFixed(1)}s${schedFlag}${retrySlack}${envSlack}${browserSlack}${reportSlack}${errorSlack}${artsSlack}`,
          },
        },
      ],
    };
  }

  if (type === 'opsgenie') {
    const priority = data.status === 'failed' || data.status === 'error' ? 'P2' : 'P5';
    return {
      message: `[goState] ${data.title} — ${data.status.toUpperCase()}`,
      description: `Projeto: ${data.project}\nDuração: ${(data.duration_ms / 1000).toFixed(1)}s${data.environment ? `\nAmbiente: ${data.environment}` : ''}${data.error_summary ? `\nErro: ${data.error_summary}` : ''}`,
      priority,
      tags: ['gostate', `status:${data.status}`, `project:${data.project.toLowerCase().replace(/\s/g, '-')}`],
      details: { project: data.project, status: data.status, duration_ms: String(data.duration_ms) },
    };
  }

  if (type === 'datadog') {
    return {
      title: `[goState] ${data.title}`,
      text: `%%% \n**Status:** ${data.status}\n**Projeto:** ${data.project}\n**Duração:** ${(data.duration_ms / 1000).toFixed(1)}s${data.environment ? `\n**Ambiente:** ${data.environment}` : ''}${data.error_summary ? `\n**Erro:** ${data.error_summary}` : ''} \n%%%`,
      alert_type: data.status === 'passed' ? 'success' : data.status === 'failed' ? 'error' : 'warning',
      tags: [`project:${data.project}`, `status:${data.status}`, 'source:gostate'],
      source_type_name: 'goState',
    };
  }

  if (type === 'grafana') {
    return {
      state: data.status === 'passed' ? 'ok' : data.status === 'failed' ? 'alerting' : 'pending',
      message: `[goState] ${data.title} — ${data.status}`,
      ruleName: data.title,
      ruleUrl: '',
      evalMatches: [{ value: data.duration_ms, metric: 'duration_ms', tags: { project: data.project, status: data.status } }],
    };
  }

  if (type === 'linear') {
    return {
      title: `[goState] ${data.title} falhou`,
      description: `**Projeto:** ${data.project}\n**Status:** ${data.status}\n**Duração:** ${(data.duration_ms / 1000).toFixed(1)}s${data.error_summary ? `\n**Erro:** ${data.error_summary}` : ''}`,
      priority: 1,
      labelIds: [],
    };
  }

  return {
    event: data.event || 'execution.finished',
    status: data.status,
    title: data.title,
    project: data.project,
    duration_ms: data.duration_ms,
    duration_s: parseFloat((data.duration_ms / 1000).toFixed(1)),
    from_schedule: data.from_schedule || false,
    timestamp: new Date().toISOString(),
    ...(data.execution_id ? { execution_id: data.execution_id } : {}),
    ...(data.environment ? { environment: data.environment } : {}),
    ...(data.browsers?.length ? { browsers: data.browsers } : {}),
    ...(data.agent ? { agent: data.agent } : {}),
    ...(data.flaky !== undefined ? { flaky: data.flaky } : {}),
    ...(data.retry_count !== undefined ? { retry_count: data.retry_count } : {}),
    ...(data.error_summary ? { error_summary: data.error_summary } : {}),
    ...(data.detailed_report ? { report: data.detailed_report } : {}),
    ...(data.steps ? { steps: data.steps } : {}),
    ...(data.artifact_urls ? { artifacts: data.artifact_urls } : data.artifacts ? { artifacts: data.artifacts } : {}),
  };
}

export async function sendDiscordWithFiles(
  webhookUrl: string,
  payload: Record<string, unknown>,
  artifactFiles: ArtifactFileRef[],
): Promise<void> {
  const artifactsBase = path.join(__dirname, '..', '..', '..', 'data');
  const sendable = artifactFiles
    .filter((a) => {
      const fullPath = path.join(artifactsBase, a.path);
      return fs.existsSync(fullPath) && a.size_bytes <= DISCORD_MAX_FILE_BYTES;
    })
    .slice(0, 10);

  if (sendable.length === 0) {
    const r = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
    });
    if (!r.ok) {
      const body = await r.text().catch(() => '');
      console.error(`[Webhook/Discord] fallback HTTP ${r.status}: ${redactSecrets(body.slice(0, 300))}`);
    } else {
      console.log(`[Webhook/Discord] fallback enviado OK (HTTP ${r.status})`);
    }
    return;
  }

  const form = new FormData();
  form.append('payload_json', JSON.stringify(payload));

  for (let i = 0; i < sendable.length; i++) {
    const a = sendable[i];
    const fullPath = path.join(artifactsBase, a.path);
    const buffer = fs.readFileSync(fullPath);
    const mimeType = a.filename.endsWith('.webm')
      ? 'video/webm'
      : a.filename.endsWith('.mp4')
        ? 'video/mp4'
        : a.filename.endsWith('.png')
          ? 'image/png'
          : a.filename.endsWith('.jpg') || a.filename.endsWith('.jpeg')
            ? 'image/jpeg'
            : 'application/octet-stream';
    form.append(`files[${i}]`, new Blob([buffer], { type: mimeType }), a.filename);
  }

  const dr = await fetch(webhookUrl, { method: 'POST', body: form, redirect: 'error' });
  if (!dr.ok) {
    const body = await dr.text().catch(() => '');
    console.error(`[Webhook/Discord] multipart HTTP ${dr.status}: ${redactSecrets(body.slice(0, 300))}`);
  } else {
    console.log(`[Webhook/Discord] multipart enviado OK (HTTP ${dr.status}) — ${sendable.length} arquivo(s)`);
  }
}

export async function fireWebhooks(
  db: Database.Database,
  status: string,
  exec: ExecutionNotificationInput,
  fromSchedule = false,
): Promise<void> {
  const eventMap: Record<string, string> = {
    passed: 'execution.passed',
    failed: 'execution.failed',
    error: 'execution.error',
    running: 'execution.started',
    queued: 'execution.queued',
    cancelled: 'execution.error',
  };
  const event = eventMap[status];
  console.log(`[Webhook] fireWebhooks called — status=${status} event=${event} exec_id=${exec?.id} project_id=${exec?.project_id}`);
  if (!event) return;

  const integrations = exec.project_id
    ? (db.prepare('SELECT * FROM integrations WHERE enabled = 1 AND (project_id IS NULL OR project_id = ?)').all(
        exec.project_id,
      ) as IntegrationRow[])
    : (db.prepare('SELECT * FROM integrations WHERE enabled = 1 AND project_id IS NULL').all() as IntegrationRow[]);

  console.log(`[Webhook] integrations found: ${integrations.length}`);

  for (const intg of integrations) {
    const events = parseIntegrationEvents(intg.events);
    console.log(`[Webhook] intg=${intg.label} type=${intg.type} events=${JSON.stringify(events)} — match=${events.includes(event)}`);
    if (!events.includes(event)) continue;

    const flags = parseJSON<Record<string, boolean>>(intg.include_flags, {});

    let stepsData: WebhookData['steps'];
    let detailedReport: WebhookData['detailed_report'];
    let artifacts: string[] | undefined;
    let artifactFiles: ArtifactFileRef[] | undefined;

    if (flags.steps || flags.detailed_report) {
      const rawSteps = db
        .prepare('SELECT name, type, status, duration_ms, error_message FROM exec_steps WHERE execution_id = ? ORDER BY step_index ASC')
        .all(exec.id) as StepRow[];

      if (flags.steps && rawSteps.length > 0) {
        stepsData = rawSteps.map((s) => ({
          name: s.name,
          status: s.status,
          duration_ms: s.duration_ms ?? undefined,
          error_message: s.error_message || undefined,
        }));
      }

      if (flags.detailed_report && rawSteps.length > 0) {
        const passed = rawSteps.filter((s) => s.status === 'passed').length;
        detailedReport = {
          total_steps: rawSteps.length,
          passed_steps: passed,
          failed_steps: rawSteps.filter((s) => s.status === 'failed').length,
          skipped_steps: rawSteps.filter((s) => s.status === 'skipped').length,
          pass_rate: (passed / rawSteps.length) * 100,
        };
      }
    }

    if (flags.artifacts) {
      const arts = db
        .prepare('SELECT filename, path, size_bytes, url FROM exec_artifacts WHERE execution_id = ? ORDER BY created_at ASC')
        .all(exec.id) as ArtifactFileRef[];
      if (arts.length > 0) {
        artifacts = arts.map((a) => a.filename);
        artifactFiles = arts;
      }
    }

    let environment: string | undefined;
    if (flags.environment_info && exec.environment_id) {
      const env = db.prepare('SELECT name FROM environments WHERE id = ?').get(exec.environment_id) as { name: string } | undefined;
      if (env) environment = env.name;
    }

    let browsers: string[] | undefined;
    if (flags.browser_info && exec.browsers) {
      browsers = parseJSON<string[]>(exec.browsers, [exec.browsers]);
    }

    let agentName: string | undefined;
    if (exec.agent_id) {
      const ag = db.prepare('SELECT name FROM agents WHERE id = ?').get(exec.agent_id) as { name: string } | undefined;
      if (ag) agentName = ag.name;
    }

    let errorSummary: string | undefined;
    if (flags.error_summary && (status === 'failed' || status === 'error')) {
      const failedStep = db
        .prepare(
          "SELECT error_message FROM exec_steps WHERE execution_id = ? AND status IN ('failed','error') AND error_message IS NOT NULL ORDER BY step_index ASC LIMIT 1",
        )
        .get(exec.id) as { error_message: string } | undefined;
      if (failedStep?.error_message) errorSummary = failedStep.error_message;
      else if (exec.error_message) errorSummary = exec.error_message;
    }

    const retryCount = flags.retry_info ? (exec.retry_count ?? undefined) : undefined;
    const isFlaky = flags.flaky_detection ? (exec.flaky === 1 || exec.flaky === true ? true : undefined) : undefined;

    const webhookData: WebhookData = {
      event,
      execution_id: exec.id,
      status,
      title: exec.tc_title || `Execução #${exec.id.slice(0, 8)}`,
      project: exec.project_name || '—',
      duration_ms: exec.duration_ms || 0,
      from_schedule: fromSchedule,
      environment,
      browsers,
      agent: agentName,
      retry_count: retryCount,
      flaky: isFlaky,
      error_summary: errorSummary,
      steps: stepsData,
      detailed_report: detailedReport,
      artifacts,
      artifact_urls: artifactFiles?.map((a) => ({ filename: a.filename, url: a.url })),
    };

    await deliverIntegrationNotification(db, intg, event, webhookData, {
      artifactFiles,
      timeoutMs: 10000,
      logSuccess: true,
    });
  }
}

export type IntegrationEvent =
  | 'execution.started'
  | 'execution.passed'
  | 'execution.failed'
  | 'execution.error'
  | 'plan.finished';

export interface DispatchIntegrationsOptions {
  db: Database.Database;
  event: IntegrationEvent;
  project_id: string | null;
  data: WebhookData;
}

async function deliverIntegrationNotification(
  db: Database.Database,
  intg: IntegrationRow,
  event: string,
  webhookData: WebhookData,
  options?: {
    artifactFiles?: ArtifactFileRef[];
    timeoutMs?: number;
    errorPrefix?: string;
    logSuccess?: boolean;
  },
): Promise<void> {
  const deliveryId = uuidv4();
  const payloadForLog = intg.type === 'smtp' ? { event, ...webhookData } : buildPayload(intg.type, webhookData);
  db.prepare('INSERT INTO integration_deliveries (id, integration_id, event, payload, status) VALUES (?, ?, ?, ?, ?)')
    .run(deliveryId, intg.id, event, JSON.stringify(payloadForLog), 'pending');

  try {
    if (intg.type === 'smtp') {
      const smtpCfg = parseJSON<SmtpConfig>(intg.smtp_config, {});
      await sendSmtpEmail(smtpCfg, webhookData, false);
      db.prepare("UPDATE integration_deliveries SET status='delivered', status_code=200 WHERE id=?").run(deliveryId);
      if (options?.logSuccess) {
        console.log(`[Webhook] ${intg.label} e-mail SMTP enviado com sucesso`);
      }
      return;
    }

    if (!(await isSafeUrl(intg.webhook_url))) {
      const maskedUrl = maskWebhookUrl(intg.webhook_url, intg.type);
      console.warn(`[Webhook] Blocked unsafe/private webhook URL (SSRF prevention): ${maskedUrl}`);
      db.prepare("UPDATE integration_deliveries SET status='failed', error='Blocked unsafe URL (SSRF prevention)' WHERE id=?")
        .run(deliveryId);
      return;
    }

    const payload = buildPayload(intg.type, webhookData);
    const artifactFiles = options?.artifactFiles;
    if (intg.type === 'discord' && artifactFiles && artifactFiles.length > 0) {
      await sendDiscordWithFiles(intg.webhook_url, payload, artifactFiles);
      db.prepare("UPDATE integration_deliveries SET status='delivered', status_code=200 WHERE id=?").run(deliveryId);
      return;
    }

    const resp = await fetch(intg.webhook_url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      redirect: 'error',
      ...(options?.timeoutMs ? { signal: AbortSignal.timeout(options.timeoutMs) } : {}),
    });
    db.prepare('UPDATE integration_deliveries SET status=?, status_code=? WHERE id=?')
      .run(resp.ok ? 'delivered' : 'failed', resp.status, deliveryId);
    if (!resp.ok) {
      const body = await resp.text().catch(() => '');
      console.error(`[Webhook] ${intg.label} respondeu HTTP ${resp.status}: ${redactSecrets(body.slice(0, 300))}`);
    } else if (options?.logSuccess) {
      console.log(`[Webhook] ${intg.label} disparado com sucesso (HTTP ${resp.status})`);
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    const safeMsg = redactSecrets(msg);
    db.prepare("UPDATE integration_deliveries SET status='failed', error=? WHERE id=?").run(safeMsg, deliveryId);
    console.error(`[Webhook] ${options?.errorPrefix || 'ERRO ao disparar'} ${intg.label}:`, safeMsg);
  }
}

export async function dispatchIntegrations(opts: DispatchIntegrationsOptions): Promise<void> {
  const { db, event, project_id, data } = opts;

  const integrations = db
    .prepare(
      `
    SELECT * FROM integrations
    WHERE enabled = 1
      AND (project_id IS NULL OR project_id = ?)
  `,
    )
    .all(project_id ?? null) as IntegrationRow[];

  for (const integration of integrations) {
    const events = parseJSON<string[]>(integration.events, []);
    if (!events.includes(event)) continue;

    const flags = parseJSON<Record<string, boolean>>(integration.include_flags, {});
    const enriched: WebhookData = { ...data, event };
    if (!flags.steps) delete enriched.steps;
    if (!flags.detailed_report) delete enriched.detailed_report;
    if (!flags.artifacts) delete enriched.artifacts;

    await deliverIntegrationNotification(db, integration, event, enriched, { timeoutMs: 10000 });
  }
}
