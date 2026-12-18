import Database from 'better-sqlite3';
import { dispatchIntegrations } from '../../shared/integrations-dispatcher';

interface PlanStatsRow {
  total: number;
  running: number;
}

interface PlanInfoRow {
  id: string;
  name: string;
  project_id: string;
  project_name: string | null;
}

interface BatchResultRow {
  passed: number | null;
  failed: number | null;
  total: number;
}

export async function checkPlanCompletion(db: Database.Database, planId: string): Promise<void> {
  const stats = db
    .prepare(
      `
    SELECT
      COUNT(*) AS total,
      SUM(CASE WHEN status IN ('running','queued') THEN 1 ELSE 0 END) AS running
    FROM executions
    WHERE test_plan_id = ?
      AND substr(created_at, 1, 16) >= (
        SELECT substr(created_at, 1, 16) FROM executions
        WHERE test_plan_id = ? ORDER BY created_at DESC LIMIT 1
      )
  `,
    )
    .get(planId, planId) as PlanStatsRow | undefined;

  if (!stats || stats.running > 0 || stats.total === 0) return;

  const plan = db
    .prepare(
      'SELECT tp.id, tp.name, tp.project_id, p.name AS project_name FROM test_plans tp LEFT JOIN projects p ON p.id = tp.project_id WHERE tp.id = ?',
    )
    .get(planId) as PlanInfoRow | undefined;
  if (!plan) return;

  const batchStats = db
    .prepare(
      `
    SELECT
      SUM(CASE WHEN status = 'passed' THEN 1 ELSE 0 END) AS passed,
      SUM(CASE WHEN status IN ('failed','error') THEN 1 ELSE 0 END) AS failed,
      COUNT(*) AS total
    FROM executions
    WHERE test_plan_id = ?
      AND substr(created_at, 1, 16) >= (
        SELECT substr(created_at, 1, 16) FROM executions
        WHERE test_plan_id = ? ORDER BY created_at DESC LIMIT 1
      )
  `,
    )
    .get(planId, planId) as BatchResultRow | undefined;

  const overallStatus = (batchStats?.failed ?? 0) > 0 ? 'failed' : 'passed';

  await dispatchIntegrations({
    db,
    event: 'plan.finished',
    project_id: plan.project_id,
    data: {
      status: overallStatus,
      title: `Plano: ${plan.name}`,
      project: plan.project_name || '—',
      duration_ms: 0,
      from_schedule: false,
      detailed_report: {
        total_steps: batchStats?.total ?? 0,
        passed_steps: batchStats?.passed ?? 0,
        failed_steps: batchStats?.failed ?? 0,
        skipped_steps: 0,
      },
    },
  });
}
