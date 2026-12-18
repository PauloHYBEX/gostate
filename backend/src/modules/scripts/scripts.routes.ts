import { Router, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../../db/schema';
import { authenticate, requireProjectAccess, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject } from '../../shared/middleware/project-scope';
import { validateScriptContent } from './script-security';

export { validateScriptContent };

interface ScriptRow {
  id: string;
  project_id: string;
  filename: string;
  content?: string;
  framework: string;
  language: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

const router = Router();
router.use(authenticate);

const ScriptSchema = z.object({
  project_id: z.string().uuid(),
  filename: z
    .string()
    .min(1)
    .refine(
      (f) => f.endsWith('.spec.js') || f.endsWith('.spec.ts') || f.endsWith('.test.js') || f.endsWith('.test.ts'),
      { message: 'Arquivo deve terminar com .spec.js, .spec.ts, .test.js ou .test.ts' },
    ),
  content: z.string(),
  framework: z.string().default('playwright'),
  language: z.enum(['js', 'ts']).default('js'),
});

const UpdateScriptSchema = z.object({
  content: z.string(),
  filename: z.string().optional(),
});

router.get(
  '/',
  requireProjectAccess('viewer', (req) => req.query.project_id as string | undefined, { allowMissing: true }),
  (req: AuthRequest, res: Response) => {
    const db = getDb();
    const { project_id, include_content, limit = '100', offset = '0' } = req.query;
    const withContent = include_content === 'true';
    const cols = `s.id, s.project_id, s.filename, s.framework, s.language, s.created_by, s.created_at, s.updated_at, length(s.content) as size_bytes, ${withContent ? 's.content,' : ''} u.name as created_by_name`;
    const lim = Math.min(300, Math.max(1, parseInt(String(limit), 10) || 100));
    const off = Math.max(0, parseInt(String(offset), 10) || 0);

    const conditions: string[] = [];
    const params: unknown[] = [];
    if (project_id) {
      conditions.push('s.project_id = ?');
      params.push(String(project_id));
    }
    if (req.user!.role !== 'admin') {
      conditions.push('EXISTS (SELECT 1 FROM project_members pm WHERE pm.project_id = s.project_id AND pm.user_id = ?)');
      params.push(req.user!.id);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    const query = `SELECT ${cols} FROM scripts s JOIN users u ON u.id = s.created_by ${where} ORDER BY s.created_at DESC LIMIT ? OFFSET ?`;
    const scripts = db.prepare(query).all(...params, lim, off);
    res.json({ scripts });
  },
);

router.post('/', requireProjectAccess('editor', (req) => req.body?.project_id), (req: AuthRequest, res: Response) => {
  const parse = ScriptSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  const contentCheck = validateScriptContent(parse.data.content);
  if (!contentCheck.valid) {
    res.status(400).json({ error: `Script bloqueado: ${contentCheck.message}` });
    return;
  }

  const db = getDb();
  const project = db.prepare('SELECT id FROM projects WHERE id = ?').get(parse.data.project_id) as
    | { id: string }
    | undefined;
  if (!project) {
    res.status(404).json({ error: 'Projeto não encontrado' });
    return;
  }
  const existing = db
    .prepare('SELECT id FROM scripts WHERE project_id = ? AND filename = ?')
    .get(parse.data.project_id, parse.data.filename) as { id: string } | undefined;
  if (existing) {
    res.status(409).json({ error: 'Já existe um script com esse nome neste projeto' });
    return;
  }

  const id = uuidv4();
  const { project_id, filename, content, framework, language } = parse.data;
  db.prepare(
    'INSERT INTO scripts (id, project_id, filename, content, framework, language, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(id, project_id, filename, content, framework, language, req.user!.id);
  const script = db.prepare('SELECT * FROM scripts WHERE id = ?').get(id);
  res.status(201).json({ script });
});

router.get('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const script = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id) as ScriptRow | undefined;
  if (!script) {
    res.status(404).json({ error: 'Script não encontrado' });
    return;
  }
  if (!canAccessProject(req.user!, script.project_id, false)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }
  res.json({ script });
});

router.put('/:id', (req: AuthRequest, res: Response) => {
  const parse = UpdateScriptSchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  if (parse.data.content) {
    const contentCheck = validateScriptContent(parse.data.content);
    if (!contentCheck.valid) {
      res.status(400).json({ error: `Script bloqueado: ${contentCheck.message}` });
      return;
    }
  }

  const db = getDb();
  const script = db.prepare('SELECT * FROM scripts WHERE id = ?').get(req.params.id) as ScriptRow | undefined;
  if (!script) {
    res.status(404).json({ error: 'Script não encontrado' });
    return;
  }
  if (!canAccessProject(req.user!, script.project_id, true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }
  const { content, filename } = parse.data;
  const newFilename = filename || script.filename;
  db.prepare("UPDATE scripts SET content = ?, filename = ?, updated_at = datetime('now') WHERE id = ?").run(
    content,
    newFilename,
    req.params.id,
  );
  res.json({ script: { ...script, content, filename: newFilename } });
});

router.delete('/:id', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const script = db.prepare('SELECT id, project_id FROM scripts WHERE id = ?').get(req.params.id) as
    | { id: string; project_id: string }
    | undefined;
  if (!script) {
    res.status(404).json({ error: 'Script não encontrado' });
    return;
  }
  if (!canAccessProject(req.user!, script.project_id, true)) {
    res.status(403).json({ error: 'Acesso negado ao projeto', code: 'PROJECT_ACCESS_DENIED' });
    return;
  }

  const removeScript = db.transaction((scriptId: string) => {
    db.prepare('UPDATE executions SET script_id = NULL WHERE script_id = ?').run(scriptId);
    db.prepare('DELETE FROM scripts WHERE id = ?').run(scriptId);
  });

  removeScript(req.params.id);
  res.json({ message: 'Script excluído com sucesso' });
});

export default router;
