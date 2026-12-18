import { Router } from 'express';
import { AuthRequest } from '../../shared/middleware/auth';
import { getDb } from '../../db/schema';
import { readCatalog } from '../qa-authoring/application/essence-catalog.service';

export const dashboardRoutes = Router();

const visible = `WITH visible_projects AS (
  SELECT id, name FROM projects
  WHERE @admin = 1 OR EXISTS (
    SELECT 1 FROM project_members pm WHERE pm.project_id = projects.id AND pm.user_id = @user
  )
)`;

dashboardRoutes.get('/', (req: AuthRequest, res) => {
  const db = getDb();
  const scope = { admin: req.user!.role === 'admin' ? 1 : 0, user: req.user!.id };
  const projects = db.prepare(`${visible}
    SELECT p.id, p.name, count(DISTINCT s.id) AS suites, count(tc.id) AS cases,
      sum(CASE WHEN tc.status = 'draft' THEN 1 ELSE 0 END) AS drafts
    FROM visible_projects p LEFT JOIN suites s ON s.project_id = p.id
    LEFT JOIN test_cases tc ON tc.suite_id = s.id GROUP BY p.id ORDER BY p.name`)
    .all(scope) as { id: string; name: string; suites: number; cases: number; drafts: number }[];

  const runs = `${visible}, activity AS (
    SELECT e.id, p.id AS projectId, p.name AS projectName, e.status,
      coalesce(tc.title, sc.filename, tp.name, 'Execução') AS title, e.created_at AS createdAt,
      'standard' AS kind
    FROM executions e
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN suites s ON s.id = tc.suite_id
    LEFT JOIN scripts sc ON sc.id = e.script_id
    LEFT JOIN test_plans tp ON tp.id = e.test_plan_id
    JOIN visible_projects p ON p.id = coalesce(s.project_id, sc.project_id, tp.project_id)
    UNION ALL
    SELECT e.id, p.id, p.name, e.state, 'Lançamento de pedidos 2127', e.created_at, 'ephemeral'
    FROM ephemeral_runs e JOIN visible_projects p ON p.id = e.project_id
  )`;
  const activity = db.prepare(`${runs} SELECT * FROM activity
    ORDER BY datetime(createdAt) DESC, id DESC LIMIT 8`).all(scope);
  const counts = db.prepare(`${runs} SELECT status, count(*) AS count FROM activity GROUP BY status`)
    .all(scope) as { status: string; count: number }[];
  const count = (...statuses: string[]) => counts.reduce((sum, item) => sum + (statuses.includes(item.status) ? item.count : 0), 0);
  const archived = projects.flatMap(project => {
    const catalog = readCatalog(project.id);
    return catalog ? [{
      projectId: project.id,
      reports: catalog.reports.length,
      evidence: catalog.files.filter(file => file.startsWith('evidencias/')).length,
    }] : [];
  });
  res.json({
    projects, activity, archived,
    executions: {
      total: counts.reduce((sum, item) => sum + item.count, 0),
      active: count('queued', 'preparing', 'running', 'paused'),
      passed: count('passed'),
      failed: count('failed', 'error'),
      blocked: count('blocked'),
      cancelled: count('cancelled'),
    },
  });
});
