import { Response, NextFunction } from 'express';
import { getDb } from '../../db/schema';
import { AuthRequest } from './auth';

export function executionProject(id: string): string | undefined {
  return (getDb().prepare(`SELECT COALESCE(s.project_id, su.project_id, tp.project_id) AS project_id
    FROM executions e LEFT JOIN scripts s ON s.id=e.script_id
    LEFT JOIN test_cases tc ON tc.id=e.test_case_id LEFT JOIN suites su ON su.id=tc.suite_id
    LEFT JOIN test_plans tp ON tp.id=e.test_plan_id WHERE e.id=?`).get(id) as any)?.project_id;
}

export function canAccessProject(user: {id:string;role:string}, projectId: string | undefined, write = false): boolean {
  if (user.role === 'admin') return true;
  if (!projectId || (write && user.role === 'viewer')) return false;
  const member = getDb().prepare('SELECT role FROM project_members WHERE user_id=? AND project_id=?').get(user.id,projectId) as any;
  return !!member && (!write || ['editor','admin'].includes(member.role));
}

// Applied after authentication, before domain handlers. Protects indirect IDs too.
export function projectScope(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.user || req.user.role === 'admin') { next(); return; }
  const db = getDb();
  const write = !['GET','HEAD','OPTIONS'].includes(req.method);
  if (write && req.user.role === 'viewer') { res.status(403).json({error:'Usuário somente leitura'}); return; }
  const projects = new Set((db.prepare('SELECT project_id FROM project_members WHERE user_id=?').all(req.user.id) as any[]).map(r=>r.project_id));
  const byId = (table:string,id:unknown) => typeof id === 'string' ? db.prepare(`SELECT * FROM ${table} WHERE id=?`).get(id) as any : undefined;
  const tcProject = (id:unknown) => { const tc=byId('test_cases',id); return tc && byId('suites',tc.suite_id)?.project_id; };
  const parts = req.path.split('/').filter(Boolean);
  const resources: Record<string,string> = {scripts:'scripts',suites:'suites','test-plans':'test_plans',schedules:'schedules'};
  const candidates: Array<string|undefined> = [];
  if (parts[0] === 'projects' && parts[1]) candidates.push(parts[1]);
  if (resources[parts[0]] && parts[1]) candidates.push(byId(resources[parts[0]],parts[1])?.project_id);
  if (parts[0] === 'artifacts' && parts[1]) candidates.push(executionProject(parts[1]));
  if (parts[0] === 'executions' && parts[1]) candidates.push(executionProject(parts[1]));
  for (const name of ['project_id','target_project_id']) if (req.body?.[name] || req.query[name]) candidates.push(String(req.body?.[name] || req.query[name]));
  const tcIndex = parts.indexOf('testcases');
  if (tcIndex >= 0 && parts[tcIndex+1]) candidates.push(tcProject(parts[tcIndex+1]));
  if (parts[0] === 'testcases' && parts[1] && !candidates.length) candidates.push(tcProject(parts[1]));
  if (req.body?.test_case_id) candidates.push(tcProject(req.body.test_case_id));
  if (req.body?.script_id) candidates.push(byId('scripts',req.body.script_id)?.project_id);
  if (req.body?.test_plan_id) candidates.push(byId('test_plans',req.body.test_plan_id)?.project_id);
  if (req.body?.environment_id) candidates.push(byId('environments',req.body.environment_id)?.project_id);
  if (req.body?.target_suite_id) candidates.push(byId('suites',req.body.target_suite_id)?.project_id);
  if (Array.isArray(req.body?.test_case_ids)) for (const id of req.body.test_case_ids) candidates.push(tcProject(id));
  if (candidates.some(id => !canAccessProject(req.user!,id,write))) { res.status(403).json({error:'Acesso negado ao projeto'}); return; }
  if (write && parts[0] === 'projects' && !parts[1]) { res.status(403).json({error:'Somente administrador cria projetos'}); return; }
  if (parts[0] === 'stats') { res.status(403).json({error:'Estatísticas globais disponíveis apenas para administradores'}); return; }
  const original = res.json.bind(res);
  res.json = ((body:any) => {
    if (body && typeof body === 'object') {
      const visible = (row:any) => {
        if (row.project_id) return projects.has(row.project_id);
        if (parts[0] === 'projects') return projects.has(row.id);
        if (parts[0] === 'artifacts' && parts[1]) candidates.push(executionProject(parts[1]));
  if (parts[0] === 'executions') return projects.has(executionProject(row.id));
        return true;
      };
      for (const key of ['projects','scripts','executions','plans','schedules','items']) if (Array.isArray(body[key]) && !candidates.length) {
        body[key]=body[key].filter(visible);
        if ('total' in body) body.total=body[key].length;
      }
    }
    return original(body);
  }) as typeof res.json;
  next();
}
