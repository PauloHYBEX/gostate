import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

export const ESSENCE_CATALOG_ROOT = path.resolve(__dirname, '../../../../data/essence-catalog');
const MANIFEST_PATH = path.join(ESSENCE_CATALOG_ROOT, 'catalog.json');

export interface EssenceCatalogManifest {
  projectId: string;
  catalog: Array<{ id: string } & Record<string, unknown>>;
  reports: unknown[];
  files: string[];
}

export function readCatalog(projectId: string): EssenceCatalogManifest | undefined {
  if (!existsSync(MANIFEST_PATH)) return undefined;
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8')) as EssenceCatalogManifest;
  return manifest.projectId === projectId ? manifest : undefined;
}
