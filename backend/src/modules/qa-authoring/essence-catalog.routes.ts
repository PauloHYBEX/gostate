import { Router } from 'express';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { AuthRequest, requireProjectAccess } from '../../shared/middleware/auth';
import { getDb } from '../../db/schema';

const root = path.resolve(__dirname, '../../../data/essence-catalog');
const manifestPath = path.join(root, 'catalog.json');
type Manifest = { projectId: string; catalog: { id: string }[]; reports: unknown[]; files: string[] };

export function readCatalog(projectId: string): Manifest | undefined {
  if (!existsSync(manifestPath)) return;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Manifest;
  return manifest.projectId === projectId ? manifest : undefined;
}

export const essenceCatalogRoutes = Router({ mergeParams: true });
essenceCatalogRoutes.use(requireProjectAccess('viewer'));

essenceCatalogRoutes.get('/', (req: AuthRequest, res) => {
  const archive = readCatalog(req.params.projectId);
  if (!archive) { res.status(404).json({ error: 'Acervo indisponível.' }); return; }
  if (req.method === 'HEAD') { res.sendStatus(200); return; }
  const cases = getDb().prepare('SELECT tc.id, tc.suite_id FROM test_cases tc JOIN suites s ON s.id = tc.suite_id WHERE s.project_id = ?')
    .all(archive.projectId) as { id: string; suite_id: string }[];
  const byId = new Map(cases.map(item => [item.id, item.suite_id]));
  const catalog = archive.catalog.map(spec => ({ ...spec, suiteId: byId.get(spec.id) ?? null }));
  res.json({ catalog, reports: archive.reports, files: archive.files });
});

essenceCatalogRoutes.get('/file', (req: AuthRequest, res) => {
  const archive = readCatalog(req.params.projectId);
  const name = req.query.path;
  if (!archive || typeof name !== 'string' || !archive.files.includes(name)) {
    res.status(404).json({ error: 'Arquivo indisponível.' }); return;
  }
  const file = path.resolve(root, name);
  if (!file.startsWith(root + path.sep) || !existsSync(file)) {
    res.status(404).json({ error: 'Arquivo indisponível.' }); return;
  }
  res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').download(file);
});
