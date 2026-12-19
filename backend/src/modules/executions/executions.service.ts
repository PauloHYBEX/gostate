import Database from 'better-sqlite3';
import { Request, Response, NextFunction } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject, executionProject } from '../../shared/middleware/project-scope';
import { verifyAgentTokenTimingSafe } from '../../shared/agent-auth';
import { logAudit } from '../../shared/audit';
import { getIo } from '../../realtime/gateway';
import {
  countGlobalActiveExecutions,
  drainExecutionQueue,
  recomputeAgentCapacity,
  syncBatchStatus,
} from '../execution-engine/queue-dispatcher';
import { recordAgentOutcome } from '../execution-engine/load-balancer';
import {
  scheduleEphemeralDestroyWithVideoFlush,
  spawnEphemeralExecution,
} from '../container-runtime/ephemeral-orchestrator';
import { isAllowedContainerImage } from '../container-runtime/container-security';
import { getPlatformSettings } from '../../platform/env-config';
import { emitPulseUpdate } from '../stats/pulse.service';
import {
  AutomationBaseSchema,
  buildExecutableStepsFromAutomationBase,
  buildScenarioPlaywrightScript,
  mergeAutomationBase,
} from '../qa-hub/qa-automation-base';
import { syncLiveExecutionToQaHub } from '../qa-hub/qa-sync.service';
import { fireWebhooks } from '../integrations/notification.service';
import { checkPlanCompletion } from '../test-plans/test-plan-completion.service';
import { parseJSON, redactSecrets } from '../../shared/utils';
import {
  ExecStepInput,
  executionExists,
  formatExecutionJson,
  getExecutionById,
  getExecutionDetails,
  getExecutionInterventionById,
  getExecutionLogsRecord,
  getExecutionWithProjectInfo,
  insertExecutionComment,
  insertExecutionIntervention,
  listExecutions,
  resolveExecutionTargetProject,
  updateExecutionInterventionStatus,
  updateExecutionReview,
  upsertExecutionSteps,
} from './executions.repository';
import { signArtifactUrl } from '../../shared/artifact-url';
import { readExecLog } from '../../shared/exec-logs';

export {
  formatExecutionJson,
  getExecutionById,
  getExecutionDetails,
  listExecutions,
  resolveExecutionTargetProject,
};
import { z } from 'zod';

export const SAFE_EXEC_ID_REGEX = /^[a-zA-Z0-9-]{8,64}$/;

export function getIoOptional(): ReturnType<typeof getIo> | null {
  try {
    return getIo();
  } catch {
    return null;
  }
}

export function validateExecIdParam(req: Request, res: Response, next: NextFunction): void {
  if (!SAFE_EXEC_ID_REGEX.test(req.params.id || '')) {
    res.status(400).json({ error: 'ID de execução inválido' });
    return;
  }
  next();
}

export function authenticateAgentOrUser(req: Request, res: Response, next: NextFunction): void {
  const db = getDb();
  const agentToken = req.headers['x-agent-token'] as string | undefined;
  if (agentToken) {
    const agent = verifyAgentTokenTimingSafe(agentToken, db);
    if (!agent) {
      res.status(401).json({ error: 'Token de agente inválido' });
      return;
    }
    const assigned = db
      .prepare('SELECT id, agent_id FROM executions WHERE id = ?')
      .get(req.params.id) as { id: string; agent_id: string | null } | undefined;
    if (!assigned) {
      res.status(404).json({ error: 'Execução não encontrada' });
      return;
    }
    if (assigned.agent_id !== agent.id) {
      res.status(403).json({ error: 'Execução não pertence ao agente' });
      return;
    }
    (req as Request & { agentId?: string; isAgent?: boolean }).agentId = agent.id;
    (req as Request & { isAgent?: boolean }).isAgent = true;
    next();
    return;
  }

  authenticate(req as AuthRequest, res, () => {
    const authReq = req as AuthRequest;
    const exists = db.prepare('SELECT id FROM executions WHERE id = ?').get(req.params.id) as { id: string } | undefined;
    if (!exists) {
      res.status(404).json({ error: 'Execução não encontrada' });
      return;
    }
    const projectId = executionProject(req.params.id);
    if (!canAccessProject(authReq.user!, projectId, true)) {
      res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }
    next();
  });
}

export interface CreateExecutionInput {
  test_case_id?: string;
  script_id?: string;
  test_plan_id?: string;
  environment_id?: string;
  scriptContent?: string;
  video_enabled: boolean;
  screenshot_enabled: boolean;
  browsers: Array<'chromium' | 'firefox' | 'webkit'>;
  timeout: number;
}

export function createExecution(
  db: Database.Database,
  input: CreateExecutionInput,
  userId: string,
  ip?: string,
) {
  const id = uuidv4();
  const browsersJson = JSON.stringify(input.browsers);

  db.prepare(
    `
    INSERT INTO executions (id, test_plan_id, test_case_id, script_id, environment_id, agent_id, triggered_by, status, video_enabled, screenshot_enabled, browsers)
    VALUES (?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?)
  `,
  ).run(
    id,
    input.test_plan_id || null,
    input.test_case_id || null,
    input.script_id || null,
    input.environment_id || null,
    userId,
    'queued',
    input.video_enabled ? 1 : 0,
    input.screenshot_enabled ? 1 : 0,
    browsersJson,
  );

  db.prepare('UPDATE executions SET timeout = ?, script_content = ? WHERE id = ?').run(
    input.timeout,
    input.scriptContent || null,
    id,
  );

  const io = getIoOptional();
  const queuedInitial = getExecutionById(db, id);
  if (queuedInitial) {
    io?.emit('exec:created', queuedInitial);
  }

  const queuedExec = getExecutionWithProjectInfo(db, id);
  if (queuedExec) {
    fireWebhooks(db, 'queued', queuedExec, false).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[Webhook] queued path error:', redactSecrets(msg));
    });
  }

  drainExecutionQueue(db, io);
  const execution = getExecutionById(db, id)!;

  const tcForAudit = input.test_case_id
    ? (db.prepare('SELECT title FROM test_cases WHERE id = ?').get(input.test_case_id) as { title?: string } | undefined)
    : null;
  const auditDetail = tcForAudit?.title
    ? `TC: ${tcForAudit.title}`
    : input.test_case_id
      ? `TC: ${input.test_case_id.slice(0, 8)}`
      : 'Script avulso';
  logAudit({ user_id: userId, action: 'create', entity: 'execution', entity_id: execution.id, detail: auditDetail, ip });

  return execution;
}

export function resolveAutomationBaseResponse(db: Database.Database, executionId: string) {
  const execution = db
    .prepare(
      `
    SELECT e.id, e.test_case_id, e.script_id, e.execution_mode, e.ephemeral_container_id,
           e.automation_base_override, e.script_content,
           tc.title AS tc_title, tc.automation_base AS tc_automation_base
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    WHERE e.id = ?
  `,
    )
    .get(executionId) as
    | {
        id: string;
        test_case_id: string | null;
        script_id: string | null;
        execution_mode: string;
        ephemeral_container_id: string | null;
        automation_base_override: string | null;
        script_content: string | null;
        tc_title: string | null;
        tc_automation_base: string | null;
      }
    | undefined;

  if (!execution) return null;

  const tcBase = parseJSON<Record<string, unknown>>(execution.tc_automation_base, {});
  const execOverride = parseJSON<Record<string, unknown>>(execution.automation_base_override, {});
  const resolvedBase = mergeAutomationBase(tcBase, execOverride);
  const scriptContent =
    execution.script_content ||
    resolvedBase.customScript ||
    buildScenarioPlaywrightScript(resolvedBase, execution.tc_title || 'goState Scenario');

  return {
    execution_id: execution.id,
    test_case_id: execution.test_case_id,
    execution_mode: execution.execution_mode || 'standard',
    ephemeral_container_id: execution.ephemeral_container_id || null,
    automation_base: tcBase,
    automation_base_override: execution.automation_base_override ? execOverride : null,
    resolved_base: resolvedBase,
    script_content: scriptContent,
  };
}

export interface RerunInput {
  automation_base_override?: Partial<z.infer<typeof AutomationBaseSchema>>;
  scriptContent?: string;
  persist_to_case: boolean;
  execution_mode: 'standard' | 'ephemeral';
  ephemeral_config?: {
    template_id?: string;
    base_image?: string;
    memory_mb?: number;
    ttl_seconds?: number;
  };
  environment_id?: string | null;
  browsers?: Array<'chromium' | 'firefox' | 'webkit'>;
  video_enabled?: boolean;
  screenshot_enabled?: boolean;
  timeout?: number;
}

export type RerunResult =
  | { ok: true; statusCode: 201; execution: ReturnType<typeof formatExecutionJson>; rerun_from: string }
  | { ok: false; statusCode: number; error: string; code?: string };

export async function rerunExecution(
  db: Database.Database,
  origId: string,
  input: RerunInput,
  userId: string,
  ip?: string,
): Promise<RerunResult> {
  const orig = getExecutionById(db, origId);
  if (!orig) {
    return { ok: false, statusCode: 404, error: 'Execução original não encontrada' };
  }

  const executionMode = input.execution_mode || 'standard';
  if (executionMode === 'ephemeral') {
    if (input.ephemeral_config?.base_image && !isAllowedContainerImage(input.ephemeral_config.base_image)) {
      return { ok: false, statusCode: 400, error: 'Imagem efêmera não permitida' };
    }
    if (input.ephemeral_config?.template_id) {
      const tpl = db
        .prepare('SELECT base_image FROM ephemeral_templates WHERE id = ?')
        .get(input.ephemeral_config.template_id) as { base_image?: string } | undefined;
      if (tpl?.base_image && !isAllowedContainerImage(tpl.base_image)) {
        return { ok: false, statusCode: 400, error: 'Imagem do template efêmero não permitida' };
      }
    }
    const maxGlobal = Math.max(1, getPlatformSettings(db).max_global_parallel);
    if (countGlobalActiveExecutions(db) >= maxGlobal) {
      return {
        ok: false,
        statusCode: 429,
        error: `Limite global de ${maxGlobal} execuções simultâneas atingido. Aguarde a liberação de um slot.`,
        code: 'GLOBAL_CAPACITY_REACHED',
      };
    }
  }

  const tc = orig.test_case_id
    ? (db.prepare('SELECT id, title, steps, automation_base FROM test_cases WHERE id = ?').get(orig.test_case_id) as
        | { id: string; title: string; steps: string; automation_base: string | null }
        | undefined)
    : null;

  const tcBase = parseJSON<Record<string, unknown>>(tc?.automation_base, {});
  const prevOverride = parseJSON<Record<string, unknown>>(orig.automation_base_override, {});
  const nextOverride = input.automation_base_override
    ? { ...prevOverride, ...input.automation_base_override }
    : orig.automation_base_override
      ? prevOverride
      : null;

  const resolvedBase = mergeAutomationBase(tcBase, nextOverride);
  const effectiveScript =
    input.scriptContent ||
    resolvedBase.customScript ||
    orig.script_content ||
    (tc ? buildScenarioPlaywrightScript(resolvedBase, tc.title) : null);

  if (input.persist_to_case && tc) {
    const nextSteps = buildExecutableStepsFromAutomationBase(resolvedBase, tc.title);
    const baseToSave = { ...resolvedBase, ...(input.scriptContent ? { customScript: input.scriptContent } : {}) };
    db.prepare(
      `
      UPDATE test_cases
      SET automation_base = ?, steps = ?, status = 'active', updated_at = datetime('now')
      WHERE id = ?
    `,
    ).run(JSON.stringify(baseToSave), JSON.stringify(nextSteps), tc.id);
    const lastVer =
      (db.prepare('SELECT MAX(version) AS v FROM tc_versions WHERE tc_id = ?').get(tc.id) as { v: number | null } | undefined)
        ?.v ?? 0;
    db.prepare('INSERT INTO tc_versions (id, tc_id, version, steps, comment, author) VALUES (?, ?, ?, ?, ?, ?)').run(
      uuidv4(),
      tc.id,
      lastVer + 1,
      JSON.stringify(nextSteps),
      'Base de automação atualizada via re-execução',
      userId,
    );
  }

  const newExecId = uuidv4();
  const browsersJson = JSON.stringify(input.browsers || parseJSON<string[]>(orig.browsers, ['chromium']));
  const environmentId = input.environment_id !== undefined ? input.environment_id : orig.environment_id;
  const videoEnabled = input.video_enabled !== undefined ? (input.video_enabled ? 1 : 0) : orig.video_enabled ?? 0;
  const screenshotEnabled =
    input.screenshot_enabled !== undefined ? (input.screenshot_enabled ? 1 : 0) : orig.screenshot_enabled ?? 1;
  const timeout = input.timeout || orig.timeout || 60000;

  db.prepare(
    `
    INSERT INTO executions (
      id, test_plan_id, test_case_id, script_id, environment_id, agent_id,
      triggered_by, status, trigger_source, video_enabled, screenshot_enabled,
      browsers, timeout, script_content, automation_base_override, execution_mode
    ) VALUES (?, ?, ?, ?, ?, NULL, ?, 'queued', 'qa_replay', ?, ?, ?, ?, ?, ?, ?)
  `,
  ).run(
    newExecId,
    orig.test_plan_id || null,
    orig.test_case_id || null,
    orig.script_id || null,
    environmentId || null,
    userId,
    videoEnabled,
    screenshotEnabled,
    browsersJson,
    timeout,
    effectiveScript || null,
    nextOverride ? JSON.stringify(nextOverride) : null,
    executionMode,
  );

  const io = getIoOptional();
  const initialRow = getExecutionById(db, newExecId);
  if (initialRow) {
    io?.emit('exec:created', initialRow);
  }

  if (executionMode === 'ephemeral') {
    const ephRes = await spawnEphemeralExecution(db, io, newExecId, input.ephemeral_config || {});
    if (!ephRes.ok && (ephRes as { capacityExceeded?: boolean }).capacityExceeded) {
      db.prepare('DELETE FROM executions WHERE id = ?').run(newExecId);
      return { ok: false, statusCode: 429, error: ephRes.error || 'Capacidade excedida', code: 'GLOBAL_CAPACITY_REACHED' };
    }
  } else {
    drainExecutionQueue(db, io);
  }
  emitPulseUpdate(db, io);

  const created = getExecutionById(db, newExecId)!;
  logAudit({
    user_id: userId,
    action: 'rerun',
    entity: 'execution',
    entity_id: newExecId,
    detail: `from=${origId} mode=${executionMode}`,
    ip,
  });

  return {
    ok: true,
    statusCode: 201,
    execution: formatExecutionJson(created),
    rerun_from: origId,
  };
}

export function cancelExecution(db: Database.Database, executionId: string, userId: string, ip?: string) {
  const execution = getExecutionById(db, executionId);
  if (!execution) return { ok: false as const, statusCode: 404, error: 'Execução não encontrada' };

  if (!['queued', 'running', 'paused'].includes(execution.status)) {
    return {
      ok: false as const,
      statusCode: 400,
      error: 'Só é possível cancelar execuções com status queued, running ou paused',
    };
  }

  db.prepare("UPDATE executions SET status = ?, finished_at = datetime('now') WHERE id = ?").run('cancelled', executionId);
  const io = getIoOptional();
  if (execution.agent_id) {
    recomputeAgentCapacity(db, io, execution.agent_id);
    io?.to(`agent:${execution.agent_id}`).emit('exec:cancel', { execId: executionId });
  }
  if (execution.batch_id) {
    syncBatchStatus(db, io, execution.batch_id);
  }
  drainExecutionQueue(db, io);
  io?.emit('exec:cancelled', { id: executionId });
  logAudit({ user_id: userId, action: 'cancel', entity: 'execution', entity_id: executionId, ip });
  return { ok: true as const };
}

export function transitionExecutionStatus(
  db: Database.Database,
  executionId: string,
  body: {
    status: string;
    logs?: string;
    result?: string;
    duration_ms?: number;
    steps?: ExecStepInput[];
    api_metrics?: unknown;
    apiMetrics?: unknown;
  },
) {
  const execution = getExecutionById(db, executionId);
  if (!execution) return { statusCode: 404 as const, error: 'Execução não encontrada' };

  const { status, logs, result, duration_ms, steps } = body;
  const api_metrics = body.api_metrics ?? body.apiMetrics;

  if (!['running', 'paused', 'passed', 'failed', 'error', 'cancelled'].includes(status)) {
    return { statusCode: 400 as const, error: 'Status inválido' };
  }
  if (['cancelled', 'passed', 'failed', 'error'].includes(execution.status)) {
    return { statusCode: 200 as const, execution };
  }

  const finished = ['passed', 'failed', 'error', 'cancelled'].includes(status);
  const redactedResult = result ? redactSecrets(result) : null;
  const redactedLogs = logs ? redactSecrets(logs) : execution.logs || null;
  const serializedApiMetrics =
    api_metrics !== undefined
      ? JSON.stringify(
          typeof api_metrics === 'string'
            ? parseJSON<unknown[]>(api_metrics, [])
            : Array.isArray(api_metrics)
              ? api_metrics
              : [],
        )
      : null;

  const setParts = [
    'status = ?',
    'logs = ?',
    'result = ?',
    'duration_ms = ?',
    ...(serializedApiMetrics !== null ? ['api_metrics = ?'] : []),
    ...(finished ? ["finished_at = datetime('now')"] : []),
    ...(status === 'running' ? ["started_at = COALESCE(started_at, datetime('now'))"] : []),
  ];
  const updateParams = [
    status,
    redactedLogs,
    redactedResult,
    duration_ms || null,
    ...(serializedApiMetrics !== null ? [serializedApiMetrics] : []),
    executionId,
  ];
  db.prepare(`UPDATE executions SET ${setParts.join(', ')} WHERE id = ?`).run(...updateParams);

  if (steps && Array.isArray(steps)) {
    upsertExecutionSteps(db, executionId, steps);
  }

  const io = getIoOptional();

  if (finished && execution.agent_id) {
    recordAgentOutcome(execution.agent_id, status as 'passed' | 'failed' | 'error' | 'cancelled');
  }
  if (execution.agent_id) {
    recomputeAgentCapacity(db, io, execution.agent_id);
  }
  if (execution.batch_id) {
    syncBatchStatus(db, io, execution.batch_id);
  }
  if (finished) {
    syncLiveExecutionToQaHub(db, executionId);
    if (execution.execution_mode === 'ephemeral' || execution.ephemeral_container_id) {
      void scheduleEphemeralDestroyWithVideoFlush(db, io, executionId, `exec_${status}`);
    }
    drainExecutionQueue(db, io);
  }
  emitPulseUpdate(db, io);

  const updatedExec = getExecutionWithProjectInfo(db, executionId)!;
  if (status === 'running') io?.emit('exec:started', updatedExec);
  else if (finished) io?.emit('exec:finished', updatedExec);
  else io?.emit('exec:update', updatedExec);

  fireWebhooks(db, status, updatedExec, !!updatedExec.schedule_id).catch((e: unknown) => {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[Webhook] PATCH path error:', redactSecrets(msg));
  });

  if (finished && updatedExec.test_plan_id) {
    checkPlanCompletion(db, updatedExec.test_plan_id).catch((e: unknown) => {
      const msg = e instanceof Error ? e.message : String(e);
      console.error('[Plan] checkPlanCompletion error:', redactSecrets(msg));
    });
  }

  return { statusCode: 200 as const, execution: formatExecutionJson(updatedExec) };
}

export function getExecutionDetailPayload(db: Database.Database, executionId: string) {
  const details = getExecutionDetails(db, executionId);
  if (!details) return null;
  return {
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
  };
}

export function reviewExecution(
  db: Database.Database,
  executionId: string,
  status: string,
  note: string | undefined,
  userId: string,
  ip: string | undefined,
) {
  updateExecutionReview(db, executionId, status, note ?? null);
  const updated = getExecutionById(db, executionId)!;
  getIoOptional()?.emit('exec:update', {
    id: executionId,
    quality_review_status: updated.quality_review_status,
    quality_review_note: updated.quality_review_note,
  });
  logAudit({
    user_id: userId,
    action: 'review',
    entity: 'execution',
    entity_id: executionId,
    detail: status,
    ip,
  });
  return formatExecutionJson(updated);
}

export function hasExecution(db: Database.Database, executionId: string): boolean {
  return executionExists(db, executionId);
}

export function getExecutionLogsPayload(
  db: Database.Database,
  executionId: string,
): { logs: string; status: string } | null {
  const record = getExecutionLogsRecord(db, executionId);
  if (!record) return null;
  const fileLogs = readExecLog(executionId);
  return { logs: fileLogs || record.logs || '', status: record.status };
}

export function addExecutionComment(
  db: Database.Database,
  input: { executionId: string; userId: string; content: string; stepIndex?: number; timestampMs?: number },
) {
  const comment = insertExecutionComment(db, input);
  getIoOptional()?.emit('exec:comment', { execId: input.executionId, comment });
  return comment;
}

export function addExecutionIntervention(
  db: Database.Database,
  input: {
    executionId: string;
    userId: string;
    type: string;
    label: string;
    payload: Record<string, unknown>;
    targetStepIndex?: number;
    targetTimestampMs?: number;
  },
) {
  const intervention = insertExecutionIntervention(db, input);
  getIoOptional()?.emit('exec:intervention', { execId: input.executionId, intervention });
  return intervention;
}

export function hasExecutionIntervention(
  db: Database.Database,
  interventionId: string,
  executionId: string,
): boolean {
  return Boolean(getExecutionInterventionById(db, interventionId, executionId));
}

export function changeExecutionInterventionStatus(
  db: Database.Database,
  executionId: string,
  interventionId: string,
  status: string,
) {
  const updated = updateExecutionInterventionStatus(db, interventionId, status);
  getIoOptional()?.emit('exec:intervention', { execId: executionId, intervention: updated });
  return updated;
}
