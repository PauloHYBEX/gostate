import { Response, NextFunction } from 'express';
import { getDb } from '../../db/schema';
import { AuthRequest } from './auth';

interface ProjectIdRow {
  project_id?: string | null;
  suite_id?: string | null;
}

export function scheduleProject(id: string): string | undefined {
  return (
    (
      getDb()
        .prepare(
          `
    SELECT COALESCE(sch.project_id, tp.project_id, su.project_id) AS project_id
    FROM schedules sch
    LEFT JOIN test_plans tp ON tp.id = sch.test_plan_id
    LEFT JOIN test_cases tc ON tc.id = sch.test_case_id
    LEFT JOIN suites su ON su.id = tc.suite_id
    WHERE sch.id = ?
  `,
        )
        .get(id) as ProjectIdRow | undefined
    )?.project_id ?? undefined
  );
}

export function executionProject(id: string): string | undefined {
  return (
    (
      getDb()
        .prepare(
          `
    SELECT COALESCE(s.project_id, su.project_id, tp.project_id, eb.project_id, sch.project_id, sch_tp.project_id, sch_su.project_id) AS project_id
    FROM executions e
    LEFT JOIN scripts s ON s.id = e.script_id
    LEFT JOIN test_cases tc ON tc.id = e.test_case_id
    LEFT JOIN suites su ON su.id = tc.suite_id
    LEFT JOIN test_plans tp ON tp.id = e.test_plan_id
    LEFT JOIN execution_batches eb ON eb.id = e.batch_id
    LEFT JOIN schedules sch ON sch.id = e.schedule_id
    LEFT JOIN test_plans sch_tp ON sch_tp.id = sch.test_plan_id
    LEFT JOIN test_cases sch_tc ON sch_tc.id = sch.test_case_id
    LEFT JOIN suites sch_su ON sch_su.id = sch_tc.suite_id
    WHERE e.id = ?
  `,
        )
        .get(id) as ProjectIdRow | undefined
    )?.project_id ?? undefined
  );
}

export function canAccessProject(
  user: { id: string; role: string },
  projectId: string | undefined | null,
  write = false,
): boolean {
  if (user.role === 'admin') return true;
  if (!projectId || (write && user.role === 'viewer')) return false;
  const member = getDb()
    .prepare('SELECT role FROM project_members WHERE user_id=? AND project_id=?')
    .get(user.id, projectId) as { role: string } | undefined;
  return !!member && (!write || ['editor', 'admin'].includes(member.role));
}

// Applied after authentication, before domain handlers. Protects indirect IDs too.
export function projectScope(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role === 'admin') {
    next();
    return;
  }
  const parts = req.path.split('/').filter(Boolean);
  if (parts[0] === 'auth' || (parts[0] === 'me' && parts[1] === 'tokens')) {
    next();
    return;
  }

  const db = getDb();
  const write = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
  if (write && req.user.role === 'viewer') {
    res.status(403).json({ error: 'Usuário somente leitura' });
    return;
  }

  const projects = new Set(
    (db.prepare('SELECT project_id FROM project_members WHERE user_id=?').all(req.user.id) as Array<{ project_id: string }>).map(
      (r) => r.project_id,
    ),
  );
  const byId = (table: string, id: unknown): ProjectIdRow | undefined =>
    typeof id === 'string' && id ? (db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) as ProjectIdRow | undefined) : undefined;
  const tcProject = (id: unknown): string | undefined => {
    const tc = byId('test_cases', id);
    return (tc ? byId('suites', tc.suite_id)?.project_id : undefined) ?? undefined;
  };

  const resources: Record<string, string> = {
    scripts: 'scripts',
    suites: 'suites',
    'test-plans': 'test_plans',
    schedules: 'schedules',
    batches: 'execution_batches',
    integrations: 'integrations',
  };

  const candidates: Array<string | undefined> = [];
  if (parts[0] === 'projects' && parts[1]) candidates.push(parts[1]);
  if (resources[parts[0]] && parts[1]) {
    if (parts[0] === 'schedules') {
      candidates.push(scheduleProject(parts[1]));
    } else {
      const row = byId(resources[parts[0]], parts[1]);
      if (row) candidates.push(row.project_id ?? undefined);
    }
  }
  if (parts[0] === 'cicd' && parts[1] === 'batches' && parts[2]) {
    const batchRow = byId('execution_batches', parts[2]);
    if (batchRow) candidates.push(batchRow.project_id ?? undefined);
  }
  if (parts[0] === 'artifacts' && parts[1]) candidates.push(executionProject(parts[1]));
  if (parts[0] === 'executions' && parts[1] && parts[1] !== 'artifacts') {
    const execRow = byId('executions', parts[1]);
    if (execRow) candidates.push(executionProject(parts[1]));
  }

  for (const name of ['project_id', 'target_project_id', 'projectId', 'targetProjectId']) {
    const v = req.body?.[name] || req.query?.[name];
    if (v) candidates.push(String(v));
  }
  const tcIndex = parts.indexOf('testcases');
  if (tcIndex >= 0 && parts[tcIndex + 1]) candidates.push(tcProject(parts[tcIndex + 1]));
  if (parts[0] === 'testcases' && parts[1] && !candidates.length) candidates.push(tcProject(parts[1]));

  for (const name of ['test_case_id', 'testCaseId']) {
    if (req.body?.[name]) candidates.push(tcProject(req.body[name]));
  }
  for (const name of ['script_id', 'scriptId']) {
    if (req.body?.[name]) candidates.push(byId('scripts', req.body[name])?.project_id ?? undefined);
  }
  for (const name of ['test_plan_id', 'testPlanId']) {
    if (req.body?.[name]) candidates.push(byId('test_plans', req.body[name])?.project_id ?? undefined);
  }
  for (const name of ['environment_id', 'environmentId']) {
    if (req.body?.[name]) candidates.push(byId('environments', req.body[name])?.project_id ?? undefined);
  }
  for (const name of ['suite_id', 'target_suite_id', 'suiteId', 'targetSuiteId']) {
    if (req.body?.[name]) candidates.push(byId('suites', req.body[name])?.project_id ?? undefined);
  }
  for (const name of ['batch_id', 'batchId']) {
    if (req.body?.[name]) candidates.push(byId('execution_batches', req.body[name])?.project_id ?? undefined);
  }
  if (Array.isArray(req.body?.test_case_ids)) {
    for (const id of req.body.test_case_ids) candidates.push(tcProject(id));
  }

  if (candidates.some((id) => !canAccessProject(req.user!, id, write))) {
    res.status(403).json({ error: 'Acesso negado ao projeto' });
    return;
  }
  if (write && parts[0] === 'projects' && parts.length <= 2) {
    res.status(403).json({ error: 'Somente administrador gerencia projetos' });
    return;
  }
  if (parts[0] === 'stats') {
    res.status(403).json({ error: 'Estatísticas globais disponíveis apenas para administradores' });
    return;
  }

  const original = res.json.bind(res);
  res.json = ((body: unknown) => {
    if (body && typeof body === 'object') {
      const bodyRecord = body as Record<string, unknown>;
      const visible = (row: unknown): boolean => {
        if (!row || typeof row !== 'object') return false;
        const item = row as { id?: string; project_id?: string | null };
        if (item.project_id) return projects.has(item.project_id);
        if (parts[0] === 'projects' && item.id) return projects.has(item.id);
        if (parts[0] === 'executions' && item.id) {
          const proj = executionProject(item.id);
          return Boolean(proj && projects.has(proj));
        }
        if (parts[0] === 'schedules' && item.id) {
          const proj = scheduleProject(item.id);
          return Boolean(proj && projects.has(proj));
        }
        if (parts[0] === 'batches' || (parts[0] === 'cicd' && parts[1] === 'batches') || parts[0] === 'integrations') {
          return false;
        }
        return true;
      };
      for (const key of ['projects', 'scripts', 'executions', 'plans', 'schedules', 'items', 'batches', 'integrations']) {
        const list = bodyRecord[key];
        if (Array.isArray(list) && !candidates.length) {
          const filtered = list.filter(visible);
          bodyRecord[key] = filtered;
          if ('total' in bodyRecord) bodyRecord.total = filtered.length;
        }
      }
    }
    return original(body);
  }) as typeof res.json;
  next();
}
