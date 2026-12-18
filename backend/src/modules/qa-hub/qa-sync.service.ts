import Database from 'better-sqlite3';
import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { getEnvConfig } from '../../platform/env-config';
import { queryCache } from '../../platform/query-cache';
import { parseJSON } from '../../shared/utils';
import { resolveQaWorkspacePath, scanQaWorkspace } from './qa-workspace-scanner';
import {
  ensureSprintSuites,
  resetQaRunsPhase,
  syncEssencePlansAndEnvPhase,
  syncEvidencesAndDocsPhase,
  syncRunsPhase,
  syncSpecsPhase,
} from './qa-sync-phases';

export { resolveQaWorkspacePath };

export const ESSENCE_PROJECT_DEFAULT_ID = 'bceeb440-0aae-4729-a86d-ced5cc1a7ae5';
export const ESSENCE_PROJECT_DEFAULT_NAME = 'Essence';

export function deterministicUuid(seed: string): string {
  const hex = crypto.createHash('sha256').update(seed).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `8${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-');
}

export function normalizeRelativePath(input: string): string {
  return input.replace(/\\/g, '/').replace(/^\/+/, '');
}

export function signQaMediaToken(relativePath: string): string {
  const normalized = normalizeRelativePath(relativePath);
  const { jwtSecret } = getEnvConfig();
  return jwt.sign({ scope: 'qa-media', path: normalized }, jwtSecret, { expiresIn: '2h' });
}

export function verifyQaMediaToken(token: unknown, relativePath: string): boolean {
  try {
    if (typeof token !== 'string' || !token) return false;
    const { jwtSecret } = getEnvConfig();
    const payload = jwt.verify(token, jwtSecret) as { scope?: string; path?: string };
    return payload?.scope === 'qa-media' && payload?.path === normalizeRelativePath(relativePath);
  } catch {
    return false;
  }
}

export interface SyncQaResult {
  ok: true;
  projectId: string;
  sourcePath: string;
  sprints: number;
  specs: number;
  runs: number;
  evidences: number;
  docs: number;
  components: number;
  syncedAt: string;
}

export interface SyncQaOptions {
  workspacePath?: string;
  triggeredByUserId?: string;
  projectId?: string;
  projectName?: string;
  importResults?: boolean;
  importEvidences?: boolean;
  resetImportedRuns?: boolean;
  resetProjectRuns?: boolean;
  refreshAutomationBase?: boolean;
  syncScriptsAndPlans?: boolean;
}

export function ensureEssenceProject(
  db: Database.Database,
  userId?: string,
  options?: { projectId?: string; projectName?: string },
): { projectId: string; ownerId: string } {
  const admin =
    ((userId ? db.prepare('SELECT id FROM users WHERE id = ?').get(userId) : null) as { id: string } | undefined) ||
    (db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1").get() as
      | { id: string }
      | undefined);

  if (!admin) {
    throw new Error('Nenhum usuário administrador encontrado para associar ao projeto Essence');
  }

  const targetName = (options?.projectName || ESSENCE_PROJECT_DEFAULT_NAME).trim() || ESSENCE_PROJECT_DEFAULT_NAME;
  const byExplicitId = options?.projectId
    ? (db.prepare('SELECT id FROM projects WHERE id = ? LIMIT 1').get(options.projectId) as { id: string } | undefined)
    : undefined;

  const existing =
    byExplicitId ||
    (db
      .prepare(
        `
      SELECT id FROM projects
      WHERE name = ? OR id = ? OR name IN ('Essence', 'Essence QA')
      ORDER BY CASE
        WHEN name = ? THEN 0
        WHEN name = 'Essence' THEN 1
        WHEN id = ? THEN 2
        ELSE 3
      END
      LIMIT 1
    `,
      )
      .get(targetName, ESSENCE_PROJECT_DEFAULT_ID, targetName, ESSENCE_PROJECT_DEFAULT_ID) as
      | { id: string }
      | undefined);

  const projectId = existing?.id || options?.projectId || deterministicUuid(`project:${targetName}`);
  if (!existing) {
    db.prepare(
      `
      INSERT INTO projects (id, name, description, created_by)
      VALUES (?, ?, 'Suítes, cenários, scripts Playwright e execuções ao vivo do Essence.', ?)
    `,
    ).run(projectId, targetName, admin.id);
  }

  db.prepare(
    `
    INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, created_at)
    VALUES (?, ?, ?, 'admin', datetime('now'))
  `,
  ).run(deterministicUuid(`pm:${projectId}:${admin.id}`), projectId, admin.id);

  return { projectId, ownerId: admin.id };
}

export function syncQaWorkspace(db: Database.Database, options: SyncQaOptions = {}): SyncQaResult {
  const sourcePath = resolveQaWorkspacePath(db, options.workspacePath);
  if (!sourcePath) {
    throw new Error(
      'Diretório qa-playwright não encontrado. Configure QA_WORKSPACE_PATH ou qa_workspace_path nas configurações.',
    );
  }

  const importResults = options.importResults !== false;
  const importEvidences = options.importEvidences !== undefined ? options.importEvidences : importResults;
  const resetImportedRuns = options.resetImportedRuns === true || options.resetProjectRuns === true;
  const resetProjectRuns = options.resetProjectRuns === true;
  const refreshAutomationBase = options.refreshAutomationBase === true || !importResults;
  const syncScriptsAndPlans = options.syncScriptsAndPlans !== false;

  const now = new Date().toISOString();
  const { projectId, ownerId } = ensureEssenceProject(db, options.triggeredByUserId, {
    projectId: options.projectId,
    projectName: options.projectName,
  });
  const { specFiles, parsedResults, evidenceFiles, designFiles, docFiles, componentFiles, sprintSet } =
    scanQaWorkspace(sourcePath, importResults, importEvidences);

  db.transaction(() => {
    resetQaRunsPhase(db, projectId, { resetImportedRuns, resetProjectRuns });
    const suiteBySprint = ensureSprintSuites(db, projectId, sprintSet, deterministicUuid);

    const { specIdByKey, tcIdBySpecKey, tcIdsBySprint } = syncSpecsPhase(db, {
      sourcePath,
      projectId,
      ownerId,
      now,
      specFiles,
      parsedResults,
      importResults,
      refreshAutomationBase,
      syncScriptsAndPlans,
      suiteBySprint,
      deterministicUuid,
    });

    if (syncScriptsAndPlans) {
      syncEssencePlansAndEnvPhase(db, {
        projectId,
        ownerId,
        now,
        tcIdsBySprint,
        deterministicUuid,
      });
    }

    const { evidenceLabelByRelPath, runIdByKey, execIdByRunKey, execIdByRunId } = syncRunsPhase(db, {
      ownerId,
      now,
      parsedResults,
      specIdByKey,
      tcIdBySpecKey,
      deterministicUuid,
    });

    syncEvidencesAndDocsPhase(db, {
      sourcePath,
      projectId,
      ownerId,
      now,
      importEvidences,
      evidenceFiles,
      designFiles,
      docFiles,
      componentFiles,
      sprintSet,
      specIdByKey,
      evidenceLabelByRelPath,
      runIdByKey,
      execIdByRunKey,
      execIdByRunId,
      deterministicUuid,
    });

    const upsertSetting = db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    upsertSetting.run('qa_hub_last_synced_at', now);
    upsertSetting.run('qa_hub_last_source_path', sourcePath);
  })();

  return {
    ok: true,
    projectId,
    sourcePath,
    sprints: sprintSet.size,
    specs: specFiles.length,
    runs: parsedResults.length,
    evidences: evidenceFiles.length,
    docs: designFiles.length + docFiles.length,
    components: componentFiles.length,
    syncedAt: now,
  };
}

export function syncLiveExecutionToQaHub(db: Database.Database, executionId: string): void {
  const row = db
    .prepare(
      `
    SELECT e.*, a.name AS agent_name, sp.id AS spec_id, sp.spec_key, sp.sprint AS spec_sprint, sp.title AS spec_title
    FROM executions e
    JOIN qa_hub_specs sp ON sp.test_case_id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.id = ?
    LIMIT 1
  `,
    )
    .get(executionId) as
    | {
        status: string;
        api_metrics: string;
        quality_review_status: string | null;
        agent_id: string | null;
        agent_name: string | null;
        batch_id: string | null;
        execution_mode: string | null;
        trigger_source: string | null;
        started_at: string | null;
        finished_at: string | null;
        created_at: string | null;
        duration_ms: number | null;
        spec_id: string;
        spec_sprint: string;
        spec_title: string;
      }
    | undefined;

  if (!row || !['passed', 'failed', 'error', 'cancelled'].includes(row.status)) {
    return;
  }

  const rawSteps = db
    .prepare('SELECT step_index, name, status, duration_ms, error_message FROM exec_steps WHERE execution_id = ? ORDER BY step_index ASC')
    .all(executionId) as Array<{
    step_index: number;
    name: string;
    status: string;
    duration_ms: number | null;
    error_message: string | null;
  }>;

  const mappedSteps = rawSteps.map((s) => ({
    name: s.name || `Passo ${s.step_index + 1}`,
    status:
      s.status === 'passed'
        ? 'OK'
        : s.status === 'failed' || s.status === 'error'
          ? 'FALHOU'
          : String(s.status || 'OK').toUpperCase(),
    durationMs: s.duration_ms ?? null,
    details: s.error_message || undefined,
  }));

  const apiMetrics = parseJSON<unknown[]>(row.api_metrics, []);
  const hubStatus = row.status === 'passed' ? 'APROVADO' : 'REPROVADO';
  const reviewStatus = row.quality_review_status || (row.status === 'passed' ? 'approved' : 'rejected');
  const now = new Date().toISOString();
  const runId = deterministicUuid(`qa-live-run:${executionId}`);
  const runKey = `live:${executionId}`;

  db.prepare(
    `
    INSERT INTO qa_hub_runs (
      id, spec_id, run_key, sprint, title, execution_id, status, quality_review_status,
      front_branch, back_branch, front_commit, back_commit, started_at, finished_at,
      duration_ms, steps_json, api_metrics_json, diagnostics_json, extra_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(run_key) DO UPDATE SET
      spec_id = excluded.spec_id,
      status = excluded.status,
      quality_review_status = excluded.quality_review_status,
      started_at = excluded.started_at,
      finished_at = excluded.finished_at,
      duration_ms = excluded.duration_ms,
      steps_json = excluded.steps_json,
      api_metrics_json = excluded.api_metrics_json,
      diagnostics_json = excluded.diagnostics_json,
      extra_json = excluded.extra_json,
      updated_at = excluded.updated_at
  `,
  ).run(
    runId,
    row.spec_id,
    runKey,
    row.spec_sprint,
    row.spec_title,
    executionId,
    hubStatus,
    reviewStatus,
    null,
    null,
    null,
    null,
    row.started_at || row.created_at || now,
    row.finished_at || now,
    row.duration_ms ?? null,
    JSON.stringify(mappedSteps),
    JSON.stringify(apiMetrics),
    JSON.stringify({
      liveParallel: true,
      agentId: row.agent_id || null,
      agentName: row.agent_name || null,
      batchId: row.batch_id || null,
      executionMode: row.execution_mode || 'standard',
      triggerSource: row.trigger_source || 'manual',
    }),
    JSON.stringify({ liveExecution: true }),
    now,
  );

  queryCache.invalidatePrefix('qa-hub:');
  queryCache.invalidatePrefix('dashboard:');
  queryCache.invalidatePrefix('admin:overview');
}
