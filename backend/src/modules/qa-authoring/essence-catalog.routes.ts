import { Router } from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { AuthRequest, requireProjectAccess } from '../../shared/middleware/auth';
import { getDb } from '../../db/schema';
import { ESSENCE_CATALOG_ROOT, readCatalog } from './application/essence-catalog.service';

export { readCatalog };

export const essenceCatalogRoutes = Router({ mergeParams: true });
essenceCatalogRoutes.use(requireProjectAccess('viewer'));

essenceCatalogRoutes.get('/availability', (req: AuthRequest, res) => {
  res.json({ available: Boolean(readCatalog(req.params.projectId)) });
});

essenceCatalogRoutes.get('/', (req: AuthRequest, res) => {
  const archive = readCatalog(req.params.projectId);
  if (!archive) {
    res.status(404).json({ error: 'Acervo indisponível.' });
    return;
  }
  if (req.method === 'HEAD') {
    res.sendStatus(200);
    return;
  }
  const cases = getDb()
    .prepare('SELECT tc.id, tc.suite_id FROM test_cases tc JOIN suites s ON s.id = tc.suite_id WHERE s.project_id = ?')
    .all(archive.projectId) as { id: string; suite_id: string }[];
  const byId = new Map(cases.map((item) => [item.id, item.suite_id]));
  const catalog = archive.catalog.map((spec) => ({ ...spec, suiteId: byId.get(spec.id) ?? null }));
  res.json({ catalog, reports: archive.reports, files: archive.files });
});

essenceCatalogRoutes.get('/file', (req: AuthRequest, res) => {
  const archive = readCatalog(req.params.projectId);
  const name = req.query.path;
  if (!archive || typeof name !== 'string' || !archive.files.includes(name)) {
    res.status(404).json({ error: 'Arquivo indisponível.' });
    return;
  }
  const file = path.resolve(ESSENCE_CATALOG_ROOT, name);
  if (!file.startsWith(ESSENCE_CATALOG_ROOT + path.sep) || !existsSync(file)) {
    res.status(404).json({ error: 'Arquivo indisponível.' });
    return;
  }
  res.set('Cache-Control', 'private, no-store').set('X-Content-Type-Options', 'nosniff').download(file);
});
