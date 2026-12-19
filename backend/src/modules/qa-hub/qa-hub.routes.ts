import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import fs from 'fs';
import path from 'path';
import { getDb } from '../../db/schema';
import { authenticate, AuthRequest } from '../../shared/middleware/auth';
import { canAccessProject } from '../../shared/middleware/project-scope';
import { parsePagination } from '../../platform/pagination';
import { normalizeRelativePath, verifyQaMediaToken } from './qa-media';
import { resolveQaWorkspacePath, syncQaWorkspace } from './qa-sync.service';
import {
  getEssenceProjectId,
  getQaHubDocById,
  getQaHubSpecDetail,
  getQaHubSummary,
  listQaHubComponents,
  listQaHubDocs,
  listQaHubEvidences,
  listQaHubSpecs,
} from './qa-hub.repository';
import { logAudit } from '../../shared/audit';
import { queryCache } from '../../platform/query-cache';

const router = Router();

function requireEssenceProjectAccess(minRole: 'viewer' | 'editor' = 'viewer') {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Não autenticado' });
      return;
    }
    if (req.user.role === 'admin') {
      next();
      return;
    }
    const projectId = getEssenceProjectId(getDb());
    if (!canAccessProject(req.user, projectId, minRole === 'editor')) {
      res.status(403).json({ error: 'Acesso negado ao projeto Essence QA', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }
    next();
  };
}

const SyncBodySchema = z
  .object({
    workspace_path: z.string().max(500).optional(),
    project_id: z.string().uuid().optional(),
    project_name: z.string().min(1).max(120).optional(),
    import_results: z.boolean().optional(),
    import_evidences: z.boolean().optional(),
    reset_imported_runs: z.boolean().optional(),
    reset_project_runs: z.boolean().optional(),
    refresh_automation_base: z.boolean().optional(),
    sync_scripts_and_plans: z.boolean().optional(),
  })
  .optional();

router.post('/sync', authenticate, requireEssenceProjectAccess('editor'), (req: AuthRequest, res: Response) => {
  const parse = SyncBodySchema.safeParse(req.body);
  if (!parse.success) {
    res.status(400).json({ error: 'Dados inválidos', details: parse.error.flatten() });
    return;
  }

  if (parse.data?.workspace_path && req.user!.role !== 'admin') {
    res
      .status(403)
      .json({ error: 'Somente administradores podem especificar workspace_path customizado', code: 'FORBIDDEN_WORKSPACE_PATH' });
    return;
  }

  const db = getDb();
  try {
    const result = syncQaWorkspace(db, {
      workspacePath: req.user!.role === 'admin' ? parse.data?.workspace_path : undefined,
      triggeredByUserId: req.user!.id,
      projectId: parse.data?.project_id,
      projectName: parse.data?.project_name,
      importResults: parse.data?.import_results,
      importEvidences: parse.data?.import_evidences,
      resetImportedRuns: parse.data?.reset_imported_runs,
      resetProjectRuns: parse.data?.reset_project_runs,
      refreshAutomationBase: parse.data?.refresh_automation_base,
      syncScriptsAndPlans: parse.data?.sync_scripts_and_plans,
    });
    logAudit({
      user_id: req.user!.id,
      action: 'sync',
      entity: 'qa_hub',
      entity_id: result.projectId,
      detail: `${result.specs} specs, ${result.runs} runs, ${result.evidences} evidences`,
      ip: req.ip,
    });
    queryCache.invalidatePrefix('qa-hub:');
    queryCache.invalidatePrefix('dashboard:');
    queryCache.invalidatePrefix('admin:overview');
    res.json(req.user!.role === 'admin' ? result : { ...result, sourcePath: result.sourcePath ? 'qa-playwright' : '' });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Falha ao sincronizar workspace QA';
    res.status(400).json({ error: msg });
  }
});

router.get('/summary', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const db = getDb();
  const sourcePath = resolveQaWorkspacePath(db);
  const publicSourcePath = req.user?.role === 'admin' ? sourcePath : sourcePath ? 'qa-playwright' : null;
  res.json(getQaHubSummary(db, publicSourcePath));
});

router.get('/specs', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const { sprint, search, status } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 100, maxLimit: 200 });
  const { specs, total } = listQaHubSpecs(getDb(), { sprint, search, status, limit, offset });
  res.json({ specs, total, page, limit });
});

router.get('/specs/:id', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const detail = getQaHubSpecDetail(getDb(), req.params.id);
  if (!detail) {
    res.status(404).json({ error: 'Spec QA não encontrado' });
    return;
  }
  res.json(detail);
});

router.get('/evidence', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const { sprint, spec_id, search, type } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 60, maxLimit: 200 });
  const { evidence, total } = listQaHubEvidences(getDb(), { sprint, spec_id, search, type, limit, offset });
  res.json({ evidence, total, page, limit });
});

router.get('/components', authenticate, requireEssenceProjectAccess('viewer'), (_req: AuthRequest, res: Response) => {
  res.json({ components: listQaHubComponents(getDb()) });
});

router.get('/docs', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const { category, sprint, search, include_content } = req.query as Record<string, string | undefined>;
  const { page, limit, offset } = parsePagination(req.query as Record<string, unknown>, { limit: 50, maxLimit: 200 });
  const { docs, total } = listQaHubDocs(getDb(), {
    category,
    sprint,
    search,
    withContent: include_content === 'true',
    limit,
    offset,
  });
  res.json({ docs, total, page, limit });
});

router.get('/docs/:id', authenticate, requireEssenceProjectAccess('viewer'), (req: AuthRequest, res: Response) => {
  const doc = getQaHubDocById(getDb(), req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Documento não encontrado' });
    return;
  }
  res.json({ doc });
});

router.get('/media/*', (req: AuthRequest, res: Response) => {
  const db = getDb();
  const rawPath = (req.params as Record<string, string | undefined>)[0] || '';
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(String(rawPath));
  } catch {
    res.status(400).json({ error: 'URI de mídia malformada' });
    return;
  }
  const relativePath = normalizeRelativePath(decodedPath);

  const mediaToken = req.query.media_token;
  if (!verifyQaMediaToken(mediaToken, relativePath)) {
    if (!req.user) {
      res.status(401).json({ error: 'Token de mídia inválido ou ausente' });
      return;
    }
    if (!canAccessProject(req.user, getEssenceProjectId(db), false)) {
      res.status(403).json({ error: 'Acesso negado ao projeto Essence QA', code: 'PROJECT_ACCESS_DENIED' });
      return;
    }
  }

  if (!relativePath || relativePath.includes('..') || path.isAbsolute(relativePath)) {
    res.status(400).json({ error: 'Caminho de mídia inválido' });
    return;
  }

  const sourcePath = resolveQaWorkspacePath(db);
  if (!sourcePath) {
    res.status(404).json({ error: 'Diretório QA não configurado' });
    return;
  }

  const resolved = path.resolve(sourcePath, relativePath);
  const rootWithSep = sourcePath.endsWith(path.sep) ? sourcePath : sourcePath + path.sep;
  if (!resolved.startsWith(rootWithSep) || !fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    res.status(404).json({ error: 'Arquivo não encontrado' });
    return;
  }

  res.set('Cache-Control', 'private, max-age=300');
  res.set('X-Content-Type-Options', 'nosniff');
  res.sendFile(resolved);
});

export default router;
