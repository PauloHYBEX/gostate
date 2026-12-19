import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { parseJSON } from '../../shared/utils';

export interface ExecutionRow {
  id: string;
  test_plan_id: string | null;
  test_case_id: string | null;
  script_id: string | null;
  agent_id: string | null;
  triggered_by: string;
  status: string;
  result: string | null;
  logs: string | null;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  video_enabled: number;
  screenshot_enabled: number;
  browsers: string;
  environment_id: string | null;
  schedule_id: string | null;
  timeout: number;
  script_content: string | null;
  batch_id: string | null;
  trigger_source: string;
  api_metrics: string;
  quality_review_status: string | null;
  quality_review_note: string | null;
  source_meta: string | null;
  automation_base_override: string | null;
  execution_mode: string;
  ephemeral_container_id: string | null;
  created_at: string;
  tc_title?: string | null;
  script_filename?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  agent_name?: string | null;
  ephemeral_name?: string | null;
  triggered_by_name?: string | null;
}

export interface ExecutionListFilters {
  project_id?: string;
  status?: string;
  batch_id?: string;
  trigger_source?: string;
  limit: number;
  offset: number;
  date_from?: string;
  date_to?: string;
  test_case_id?: string;
  test_plan_id?: string;
  userId: string;
  isAdmin: boolean;
}

export interface RecentArtifactRow {
  id: string;
  execution_id: string;
  type: string;
  filename: string;
  url: string | null;
  size_bytes: number | null;
  created_at: string;
  tc_title: string | null;
  script_filename: string | null;
  project_id: string | null;
  project_name: string | null;
  sprint: string | null;
  execution_status: string;
  execution_mode: string;
  ephemeral_name: string | null;
  execution_created_at: string;
}

export interface ExecStepInput {
  step_index: number;
  name: string;
  type?: string | null;
  status: string;
  duration_ms?: number | null;
  error_message?: string | null;
  screenshot_url?: string | null;
  timestamp_ms?: number | null;
}

export function listExecutions(
  db: Database.Database,
  filters: ExecutionListFilters,
): { executions: ExecutionRow[]; total: number } {
  const baseJoin = `
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN suites su ON su.id = tc.suite_id
    LEFT JOIN scripts s ON s.id = e.script_id
    LEFT JOIN test_plans tp ON tp.id = e.test_plan_id
    LEFT JOIN execution_batches eb ON eb.id = e.batch_id
    LEFT JOIN schedules sch ON sch.id = e.schedule_id
    LEFT JOIN projects p ON p.id = COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id)
    LEFT JOIN agents a ON a.id = e.agent_id
    LEFT JOIN users u ON u.id = e.triggered_by
    LEFT JOIN ephemeral_containers ec ON ec.id = e.ephemeral_container_id
  `;

  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.status) {
    conditions.push('e.status = ?');
    params.push(filters.status);
  }
  if (filters.project_id) {
    conditions.push('COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) = ?');
    params.push(filters.project_id);
  }
  if (filters.batch_id) {
    conditions.push('e.batch_id = ?');
    params.push(filters.batch_id);
  }
  if (filters.trigger_source) {
    conditions.push('e.trigger_source = ?');
    params.push(filters.trigger_source);
  }
  if (filters.test_case_id) {
    conditions.push('e.test_case_id = ?');
    params.push(filters.test_case_id);
  }
  if (filters.test_plan_id) {
    conditions.push('e.test_plan_id = ?');
    params.push(filters.test_plan_id);
  }
  if (filters.date_from) {
    conditions.push('date(e.created_at) >= date(?)');
    params.push(filters.date_from);
  }
  if (filters.date_to) {
    conditions.push('date(e.created_at) <= date(?)');
    params.push(filters.date_to);
  }
  if (!filters.isAdmin) {
    conditions.push(
      'EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) AND pm.user_id = ?)',
    );
    params.push(filters.userId);
  }

  const where = conditions.length ? ` WHERE ${conditions.join(' AND ')}` : '';
  const totalRow = db.prepare(`SELECT COUNT(*) as n ${baseJoin}${where}`).get(...params) as { n: number };

  const listQuery = `
    SELECT
      e.id, e.test_plan_id, e.test_case_id, e.script_id, e.agent_id, e.triggered_by,
      e.batch_id, e.trigger_source, e.quality_review_status, e.quality_review_note,
      e.execution_mode, e.ephemeral_container_id, ec.name as ephemeral_name,
      e.status, e.started_at, e.finished_at, e.duration_ms, e.video_enabled,
      e.screenshot_enabled, e.browsers, e.environment_id, e.schedule_id, e.created_at,
      tc.title as tc_title,
      s.filename as script_filename,
      COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) as project_id,
      p.name as project_name,
      a.name as agent_name,
      u.name as triggered_by_name
    ${baseJoin}${where}
    ORDER BY
      CASE e.status WHEN 'running' THEN 0 WHEN 'paused' THEN 0 WHEN 'queued' THEN 1 ELSE 2 END ASC,
      CASE e.status WHEN 'queued' THEN e.created_at END ASC,
      CASE e.status WHEN 'queued' THEN NULL ELSE e.created_at END DESC
    LIMIT ? OFFSET ?
  `;

  const executions = db.prepare(listQuery).all(...params, filters.limit, filters.offset) as ExecutionRow[];
  return { executions, total: totalRow.n };
}

export function listRecentArtifacts(
  db: Database.Database,
  options: { projectId?: string; limit: number; userId: string; isAdmin: boolean },
): RecentArtifactRow[] {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (options.projectId) {
    conditions.push('COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) = ?');
    params.push(options.projectId);
  }
  if (!options.isAdmin) {
    conditions.push(
      'EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) AND pm.user_id = ?)',
    );
    params.push(options.userId);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return db
    .prepare(
      `
    SELECT
      ea.id,
      ea.execution_id,
      ea.type,
      ea.filename,
      ea.url,
      ea.size_bytes,
      ea.created_at,
      tc.title AS tc_title,
      s.filename AS script_filename,
      COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) AS project_id,
      p.name AS project_name,
      sp.sprint AS sprint,
      e.status AS execution_status,
      e.execution_mode,
      ec.name AS ephemeral_name,
      e.created_at AS execution_created_at
    FROM exec_artifacts ea
    JOIN executions e ON e.id = ea.execution_id
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN qa_hub_specs sp ON sp.test_case_id = tc.id
    LEFT JOIN suites su ON su.id = tc.suite_id
    LEFT JOIN scripts s ON s.id = e.script_id
    LEFT JOIN test_plans tp ON tp.id = e.test_plan_id
    LEFT JOIN execution_batches eb ON eb.id = e.batch_id
    LEFT JOIN schedules sch ON sch.id = e.schedule_id
    LEFT JOIN projects p ON p.id = COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id)
    LEFT JOIN ephemeral_containers ec ON ec.id = e.ephemeral_container_id
    ${where}
    ORDER BY ea.created_at DESC
    LIMIT ?
  `,
    )
    .all(...params, options.limit) as RecentArtifactRow[];
}

export function resolveExecutionTargetProject(
  db: Database.Database,
  input: { test_case_id?: string; script_id?: string; test_plan_id?: string; environment_id?: string },
): string | undefined {
  if (input.test_case_id) {
    const tc = db
      .prepare('SELECT su.project_id FROM test_cases tc JOIN suites su ON su.id = tc.suite_id WHERE tc.id = ?')
      .get(input.test_case_id) as { project_id: string } | undefined;
    return tc?.project_id;
  }
  if (input.script_id) {
    const sc = db.prepare('SELECT project_id FROM scripts WHERE id = ?').get(input.script_id) as
      | { project_id: string }
      | undefined;
    return sc?.project_id;
  }
  if (input.test_plan_id) {
    const tp = db.prepare('SELECT project_id FROM test_plans WHERE id = ?').get(input.test_plan_id) as
      | { project_id: string }
      | undefined;
    return tp?.project_id;
  }
  if (input.environment_id) {
    const env = db.prepare('SELECT project_id FROM environments WHERE id = ?').get(input.environment_id) as
      | { project_id: string }
      | undefined;
    return env?.project_id;
  }
  return undefined;
}

export function getExecutionById(db: Database.Database, id: string): ExecutionRow | undefined {
  return db.prepare('SELECT * FROM executions WHERE id = ?').get(id) as ExecutionRow | undefined;
}

export function getExecutionDetails(db: Database.Database, id: string) {
  const execution = db
    .prepare(
      `
    SELECT e.*, a.name as agent_name, ec.name as ephemeral_name
    FROM executions e
    LEFT JOIN agents a ON a.id = e.agent_id
    LEFT JOIN ephemeral_containers ec ON ec.id = e.ephemeral_container_id
    WHERE e.id = ?
  `,
    )
    .get(id) as ExecutionRow | undefined;

  if (!execution) return null;

  const steps = db.prepare('SELECT * FROM exec_steps WHERE execution_id = ? ORDER BY step_index ASC').all(id);
  const artifacts = db.prepare('SELECT * FROM exec_artifacts WHERE execution_id = ?').all(id) as Array<{
    id: string;
    execution_id: string;
    type: string;
    filename: string;
    path: string;
    url: string | null;
    size_bytes: number | null;
    created_at: string;
  }>;
  const comments = db
    .prepare(
      `
    SELECT c.*, u.name as user_name
    FROM execution_comments c
    JOIN users u ON u.id = c.user_id
    WHERE c.execution_id = ?
    ORDER BY c.created_at ASC
  `,
    )
    .all(id);
  const interventions = db
    .prepare(
      `
    SELECT i.*, u.name as user_name
    FROM execution_interventions i
    JOIN users u ON u.id = i.user_id
    WHERE i.execution_id = ?
    ORDER BY i.created_at ASC
  `,
    )
    .all(id);

  return { execution, steps, artifacts, comments, interventions };
}

export function getExecutionWithProjectInfo(db: Database.Database, id: string): ExecutionRow | undefined {
  return db
    .prepare(
      `
    SELECT e.*, tc.title as tc_title,
      COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id) as project_id,
      p.name as project_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN suites su ON su.id = tc.suite_id
    LEFT JOIN scripts s ON s.id = e.script_id
    LEFT JOIN test_plans tp ON tp.id = e.test_plan_id
    LEFT JOIN execution_batches eb ON eb.id = e.batch_id
    LEFT JOIN schedules sch ON sch.id = e.schedule_id
    LEFT JOIN projects p ON p.id = COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id)
    WHERE e.id = ?
  `,
    )
    .get(id) as ExecutionRow | undefined;
}

export function formatExecutionJson(execution: ExecutionRow) {
  return {
    ...execution,
    api_metrics: parseJSON<unknown[]>(execution.api_metrics, []),
    source_meta: execution.source_meta ? parseJSON<Record<string, unknown> | null>(execution.source_meta, null) : null,
    automation_base_override: execution.automation_base_override
      ? parseJSON<Record<string, unknown> | null>(execution.automation_base_override, null)
      : null,
  };
}

export function upsertExecutionSteps(db: Database.Database, executionId: string, steps: ExecStepInput[]): void {
  const stmt = db.prepare(
    'INSERT OR REPLACE INTO exec_steps (id, execution_id, step_index, name, type, status, duration_ms, error_message, screenshot_url, timestamp_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  for (const step of steps) {
    const stepId = `${executionId}_step_${step.step_index}`;
    stmt.run(
      stepId,
      executionId,
      step.step_index,
      step.name,
      step.type || null,
      step.status,
      step.duration_ms || null,
      step.error_message || null,
      step.screenshot_url || null,
      step.timestamp_ms || null,
    );
  }
}

export function insertExecutionComment(
  db: Database.Database,
  input: { executionId: string; userId: string; content: string; stepIndex?: number; timestampMs?: number },
) {
  const id = uuidv4();
  db.prepare(
    `
    INSERT INTO execution_comments (id, execution_id, user_id, content, step_index, timestamp_ms)
    VALUES (?, ?, ?, ?, ?, ?)
  `,
  ).run(id, input.executionId, input.userId, input.content, input.stepIndex ?? null, input.timestampMs ?? null);

  return db
    .prepare(
      `
    SELECT c.*, u.name as user_name
    FROM execution_comments c
    JOIN users u ON u.id = c.user_id
    WHERE c.id = ?
  `,
    )
    .get(id);
}

export function insertExecutionIntervention(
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
  const id = uuidv4();
  db.prepare(
    `
    INSERT INTO execution_interventions (id, execution_id, user_id, type, status, target_step_index, target_timestamp_ms, label, payload)
    VALUES (?, ?, ?, ?, 'pending', ?, ?, ?, ?)
  `,
  ).run(
    id,
    input.executionId,
    input.userId,
    input.type,
    input.targetStepIndex ?? null,
    input.targetTimestampMs ?? null,
    input.label,
    JSON.stringify(input.payload || {}),
  );

  return db
    .prepare(
      `
    SELECT i.*, u.name as user_name
    FROM execution_interventions i
    JOIN users u ON u.id = i.user_id
    WHERE i.id = ?
  `,
    )
    .get(id);
}

export function executionExists(db: Database.Database, executionId: string): boolean {
  return Boolean(db.prepare('SELECT id FROM executions WHERE id = ?').get(executionId));
}

export function getExecutionLogsRecord(
  db: Database.Database,
  executionId: string,
): { id: string; logs: string | null; status: string } | undefined {
  return db
    .prepare('SELECT id, logs, status FROM executions WHERE id = ?')
    .get(executionId) as { id: string; logs: string | null; status: string } | undefined;
}

export function updateExecutionReview(
  db: Database.Database,
  executionId: string,
  status: string,
  note: string | null,
): void {
  db.prepare('UPDATE executions SET quality_review_status = ?, quality_review_note = ? WHERE id = ?').run(
    status,
    note,
    executionId,
  );
}

export function getExecutionInterventionById(
  db: Database.Database,
  interventionId: string,
  executionId: string,
): { id: string } | undefined {
  return db
    .prepare('SELECT id FROM execution_interventions WHERE id = ? AND execution_id = ?')
    .get(interventionId, executionId) as { id: string } | undefined;
}

export function updateExecutionInterventionStatus(
  db: Database.Database,
  interventionId: string,
  status: string,
) {
  db.prepare(
    `
    UPDATE execution_interventions
    SET status = ?, resolved_at = CASE WHEN ? IN ('applied','rejected','cancelled') THEN datetime('now') ELSE resolved_at END
    WHERE id = ?
  `,
  ).run(status, status, interventionId);

  return db
    .prepare(
      `
    SELECT i.*, u.name as user_name
    FROM execution_interventions i
    JOIN users u ON u.id = i.user_id
    WHERE i.id = ?
  `,
    )
    .get(interventionId);
}
