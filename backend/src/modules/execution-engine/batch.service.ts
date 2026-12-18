import Database from 'better-sqlite3';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getIo } from '../../realtime/gateway';
import { drainExecutionQueue, syncBatchStatus } from './queue-dispatcher';
import { parseJSON } from '../../shared/utils';

export const CreateBatchSchema = z.object({
  project_id: z.string().uuid(),
  test_plan_id: z.string().uuid().optional(),
  suite_id: z.string().uuid().optional(),
  test_case_ids: z.array(z.string().uuid()).min(1).optional(),
  label: z.string().min(1).max(160).optional(),
  trigger_source: z.enum(['manual', 'plan', 'suite', 'schedule', 'cicd', 'qa_replay']).optional(),
  max_parallel: z.number().int().min(1).max(100).default(3),
  environment_id: z.string().uuid().nullable().optional(),
  browsers: z.array(z.enum(['chromium', 'firefox', 'webkit'])).min(1).default(['chromium']),
  video_enabled: z.boolean().default(false),
  screenshot_enabled: z.boolean().default(true),
  timeout: z.number().int().min(5000).max(300000).default(60000),
  ci_provider: z.string().max(60).optional(),
  ci_branch: z.string().max(160).optional(),
  ci_commit: z.string().max(80).optional(),
  ci_pipeline_url: z.string().max(400).optional(),
});

export type CreateBatchInput = z.infer<typeof CreateBatchSchema>;

export interface ExecutionBatchRow {
  id: string;
  project_id: string | null;
  test_plan_id: string | null;
  suite_id: string | null;
  label: string;
  status: string;
  trigger_source: string;
  max_parallel: number;
  environment_id: string | null;
  browsers: string;
  ci_provider: string | null;
  ci_branch: string | null;
  ci_commit: string | null;
  ci_pipeline_url: string | null;
  total_items: number;
  passed_items: number;
  failed_items: number;
  created_by: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
  project_name?: string | null;
  created_by_name?: string | null;
  test_plan_name?: string | null;
  suite_name?: string | null;
}

export interface ExecutionBatchRecord extends Omit<ExecutionBatchRow, 'browsers'> {
  browsers: string[];
}

function getIoOptional(): ReturnType<typeof getIo> | null {
  try {
    return getIo();
  } catch {
    return null;
  }
}

export function createExecutionBatch(
  db: Database.Database,
  userId: string,
  input: CreateBatchInput,
) {
  const project = db.prepare('SELECT id, name FROM projects WHERE id = ?').get(input.project_id) as
    | { id: string; name: string }
    | undefined;
  if (!project) {
    return { error: 'Projeto não encontrado', status: 404 as const };
  }

  let resolvedTcIds: string[] = [];
  let resolvedLabel = input.label?.trim();
  let triggerSource = input.trigger_source || 'manual';

  if (input.test_plan_id) {
    const plan = db
      .prepare('SELECT id, name, project_id, test_case_ids, max_parallel FROM test_plans WHERE id = ?')
      .get(input.test_plan_id) as
      | { id: string; name: string; project_id: string; test_case_ids: string; max_parallel: number }
      | undefined;
    if (!plan || plan.project_id !== input.project_id) {
      return { error: 'Plano de teste não encontrado neste projeto', status: 404 as const };
    }
    resolvedTcIds = parseJSON<string[]>(plan.test_case_ids, []);
    if (!resolvedLabel) resolvedLabel = `Plano: ${plan.name}`;
    if (!input.trigger_source) triggerSource = 'plan';
  } else if (input.suite_id) {
    const suite = db.prepare('SELECT id, name, project_id FROM suites WHERE id = ?').get(input.suite_id) as
      | { id: string; name: string; project_id: string }
      | undefined;
    if (!suite || suite.project_id !== input.project_id) {
      return { error: 'Suite não encontrada neste projeto', status: 404 as const };
    }
    const rows = db
      .prepare('SELECT id FROM test_cases WHERE suite_id = ? ORDER BY created_at ASC')
      .all(input.suite_id) as Array<{ id: string }>;
    resolvedTcIds = rows.map((r) => r.id);
    if (!resolvedLabel) resolvedLabel = `Suite: ${suite.name}`;
    if (!input.trigger_source) triggerSource = 'suite';
  } else if (input.test_case_ids && input.test_case_ids.length > 0) {
    resolvedTcIds = input.test_case_ids;
    if (!resolvedLabel) resolvedLabel = `Lote (${resolvedTcIds.length} caso(s))`;
  } else {
    const rows = db
      .prepare(
        `
      SELECT tc.id
      FROM test_cases tc
      JOIN suites s ON s.id = tc.suite_id
      WHERE s.project_id = ? AND tc.status = 'active'
      ORDER BY tc.created_at ASC
    `,
      )
      .all(input.project_id) as Array<{ id: string }>;
    resolvedTcIds = rows.map((r) => r.id);
    if (!resolvedLabel) resolvedLabel = `Regressão ${project.name}`;
  }

  const validTcs =
    resolvedTcIds.length > 0
      ? (db
          .prepare(
            `
        SELECT tc.id, tc.title
        FROM test_cases tc
        JOIN suites s ON s.id = tc.suite_id
        WHERE s.project_id = ? AND tc.id IN (${resolvedTcIds.map(() => '?').join(',')})
      `,
          )
          .all(input.project_id, ...resolvedTcIds) as Array<{ id: string; title: string }>)
      : [];

  if (validTcs.length === 0) {
    return { error: 'Nenhum caso de teste encontrado para o lote', status: 400 as const };
  }

  const batchId = uuidv4();
  const now = new Date().toISOString();
  const browsersJson = JSON.stringify(input.browsers);
  const executionIds: string[] = [];

  db.transaction(() => {
    db.prepare(
      `
      INSERT INTO execution_batches (
        id, project_id, test_plan_id, suite_id, label, status, trigger_source,
        max_parallel, environment_id, browsers, ci_provider, ci_branch, ci_commit,
        ci_pipeline_url, total_items, passed_items, failed_items, created_by, created_at
      ) VALUES (?, ?, ?, ?, ?, 'queued', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?)
    `,
    ).run(
      batchId,
      input.project_id,
      input.test_plan_id || null,
      input.suite_id || null,
      resolvedLabel!,
      triggerSource,
      input.max_parallel,
      input.environment_id || null,
      browsersJson,
      input.ci_provider || null,
      input.ci_branch || null,
      input.ci_commit || null,
      input.ci_pipeline_url || null,
      validTcs.length,
      userId,
      now,
    );

    const insertExec = db.prepare(
      `
      INSERT INTO executions (
        id, test_plan_id, test_case_id, batch_id, trigger_source, environment_id,
        agent_id, triggered_by, status, video_enabled, screenshot_enabled, browsers, timeout, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, 'queued', ?, ?, ?, ?, ?)
    `,
    );

    for (const tc of validTcs) {
      const execId = uuidv4();
      executionIds.push(execId);
      insertExec.run(
        execId,
        input.test_plan_id || null,
        tc.id,
        batchId,
        triggerSource,
        input.environment_id || null,
        userId,
        input.video_enabled ? 1 : 0,
        input.screenshot_enabled ? 1 : 0,
        browsersJson,
        input.timeout,
        now,
      );
    }
  })();

  const io = getIoOptional();
  const createdExecs = db
    .prepare('SELECT * FROM executions WHERE batch_id = ? ORDER BY created_at ASC, rowid ASC')
    .all(batchId) as Array<Record<string, unknown>>;
  for (const execRow of createdExecs) {
    io?.emit('exec:created', execRow);
  }

  drainExecutionQueue(db, io);
  const rawBatch = (syncBatchStatus(db, io, batchId) ||
    db.prepare('SELECT * FROM execution_batches WHERE id = ?').get(batchId)) as ExecutionBatchRow;
  const batch: ExecutionBatchRecord = {
    ...rawBatch,
    browsers: parseJSON<string[]>(
      typeof rawBatch.browsers === 'string' ? rawBatch.browsers : JSON.stringify(rawBatch.browsers || ['chromium']),
      ['chromium'],
    ),
  };

  const executions = db
    .prepare(
      `
    SELECT e.*, tc.title AS tc_title, a.name AS agent_name
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN agents a ON a.id = e.agent_id
    WHERE e.batch_id = ?
    ORDER BY e.created_at ASC, e.rowid ASC
  `,
    )
    .all(batchId);

  return {
    status: 201 as const,
    batch,
    executions,
    executionIds,
  };
}
