import { Router, Response } from 'express';
import { getDb } from '../../db/schema';
import { authenticate, AuthRequest } from '../../shared/middleware/auth';
import { computePulseSnapshot, emitPulseUpdate, PulseSnapshot } from './pulse.service';

export { computePulseSnapshot, emitPulseUpdate, PulseSnapshot };

export const pulseRoutes = Router();
pulseRoutes.use(authenticate);
pulseRoutes.get('/', (_req: AuthRequest, res: Response) => {
  res.json(computePulseSnapshot(getDb()));
});

export const searchRoutes = Router();
searchRoutes.use(authenticate);
searchRoutes.get('/', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const q = String(req.query.q || '').trim();
  const projectId = req.query.project_id ? String(req.query.project_id) : null;
  const limit = Math.min(50, Math.max(1, parseInt(String(req.query.limit || '20'), 10) || 20));

  const like = `%${q}%`;
  const isAdmin = req.user!.role === 'admin';
  const userId = req.user!.id;

  const rows = db
    .prepare(
      `
    SELECT * FROM (
      SELECT
        'project' AS type,
        p.id AS id,
        p.name AS title,
        COALESCE(p.description, 'Projeto') AS subtitle,
        p.id AS project_id,
        NULL AS suite_id,
        '/projects/' || p.id AS url,
        1 AS rank
      FROM projects p
      WHERE (? = '' OR p.name LIKE ? OR p.description LIKE ?)
        AND (? IS NULL OR p.id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = p.id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'suite' AS type,
        s.id AS id,
        s.name AS title,
        p.name AS subtitle,
        s.project_id AS project_id,
        s.id AS suite_id,
        '/projects/' || s.project_id || '?suiteId=' || s.id AS url,
        2 AS rank
      FROM suites s
      JOIN projects p ON p.id = s.project_id
      WHERE (? = '' OR s.name LIKE ?)
        AND (? IS NULL OR s.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'test_case' AS type,
        tc.id AS id,
        tc.title AS title,
        s.name || ' • ' || p.name AS subtitle,
        s.project_id AS project_id,
        tc.suite_id AS suite_id,
        '/suites/' || tc.suite_id || '/testcases/' || tc.id AS url,
        3 AS rank
      FROM test_cases tc
      JOIN suites s ON s.id = tc.suite_id
      JOIN projects p ON p.id = s.project_id
      WHERE (? = '' OR tc.title LIKE ? OR tc.source_key LIKE ?)
        AND (? IS NULL OR s.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?))

      UNION ALL

      SELECT
        'qa_spec' AS type,
        sp.id AS id,
        sp.title AS title,
        sp.sprint || ' • ' || sp.spec_key AS subtitle,
        sp.project_id AS project_id,
        NULL AS suite_id,
        '/app/qa-hub?spec=' || sp.id AS url,
        4 AS rank
      FROM qa_hub_specs sp
      WHERE (? = '' OR sp.title LIKE ? OR sp.spec_key LIKE ? OR sp.sprint LIKE ?)
        AND (? IS NULL OR sp.project_id = ?)
        AND (? = 1 OR EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = sp.project_id AND pm.user_id = ?))
    )
    ORDER BY rank ASC, title ASC
    LIMIT ?
  `,
    )
    .all(
      q,
      like,
      like,
      projectId,
      projectId,
      isAdmin ? 1 : 0,
      userId,
      q,
      like,
      projectId,
      projectId,
      isAdmin ? 1 : 0,
      userId,
      q,
      like,
      like,
      projectId,
      projectId,
      isAdmin ? 1 : 0,
      userId,
      q,
      like,
      like,
      like,
      projectId,
      projectId,
      isAdmin ? 1 : 0,
      userId,
      limit,
    );

  res.json({ results: rows });
});
