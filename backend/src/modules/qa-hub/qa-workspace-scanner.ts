import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { getPlatformSettings } from '../../platform/env-config';

const BACKEND_ROOT = path.resolve(__dirname, '..', '..', '..');

export interface ParsedResultFile {
  rel: string;
  sprint: string;
  baseName: string;
  runKey: string;
  json: Record<string, unknown> & {
    id?: string;
    testId?: string;
    title?: string;
    sprint?: string;
    status?: string;
    frontBranch?: string;
    branch?: string;
    backBranch?: string;
    frontCommit?: string;
    backCommit?: string;
    startedAt?: string;
    finishedAt?: string;
    durationMs?: number;
    steps?: Array<Record<string, unknown>>;
    evidences?: Array<{ filePath?: string; label?: string }>;
    diagnostics?: Record<string, unknown>;
    browser?: string;
    viewports?: unknown;
    apiMetrics?: unknown[];
  };
}

export interface QaWorkspaceScan {
  specFiles: string[];
  parsedResults: ParsedResultFile[];
  evidenceFiles: string[];
  designFiles: string[];
  docFiles: string[];
  componentFiles: string[];
  sprintSet: Set<string>;
}

export function resolveQaWorkspacePath(db: Database.Database, explicitPath?: string): string | null {
  const settings = getPlatformSettings(db);
  const rawCandidates = [
    explicitPath,
    settings.qa_workspace_path,
    process.env.QA_WORKSPACE_PATH,
    '/qa-source',
    path.resolve(__dirname, '../../../../../essence-qa-automation/qa-playwright'),
    path.resolve(BACKEND_ROOT, '..', '..', 'essence-qa-automation', 'qa-playwright'),
    path.resolve(process.cwd(), '../essence-qa-automation/qa-playwright'),
    path.resolve(process.cwd(), '../../essence-qa-automation/qa-playwright'),
  ].filter((c): c is string => typeof c === 'string' && c.trim().length > 0);

  for (const candidate of rawCandidates) {
    const resolved = path.isAbsolute(candidate)
      ? path.normalize(candidate)
      : path.resolve(BACKEND_ROOT, candidate);
    if (
      fs.existsSync(resolved) &&
      (fs.existsSync(path.join(resolved, 'suites')) || fs.existsSync(path.join(resolved, 'resultados')))
    ) {
      return resolved;
    }
  }
  return null;
}

export function walkFiles(baseDir: string, subDir: string): string[] {
  const root = path.join(baseDir, subDir);
  if (!fs.existsSync(root)) return [];
  const results: string[] = [];

  const visit = (currentDir: string, relPrefix: string) => {
    const entries = fs.readdirSync(currentDir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      if (entry.name.startsWith('.') || ['node_modules', 'storage-state', 'auth-state'].includes(entry.name)) {
        continue;
      }
      const rel = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;
      const full = path.join(currentDir, entry.name);
      if (entry.isDirectory()) {
        visit(full, rel);
      } else if (entry.isFile()) {
        if (/(?:^|[_.-])(secret|credentials|storageState|cookies|\.env)(?:[_.-]|$)/i.test(entry.name)) continue;
        results.push(rel);
      }
    }
  };

  visit(root, subDir);
  return results;
}

export function extractEvidenceSuffix(filePath: string): string | null {
  const norm = filePath.replace(/\\/g, '/');
  const idx = norm.toLowerCase().indexOf('evidencias/');
  if (idx >= 0) return norm.slice(idx);
  return null;
}

export function getMimeType(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.mp4':
      return 'video/mp4';
    case '.webm':
      return 'video/webm';
    case '.pdf':
      return 'application/pdf';
    case '.xlsx':
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.html':
      return 'text/html';
    case '.json':
      return 'application/json';
    case '.md':
      return 'text/markdown';
    default:
      return 'application/octet-stream';
  }
}

export function extractApiMetrics(json: Record<string, unknown>): Array<{
  method: string;
  endpoint: string;
  url?: string;
  status: number | null;
  durationMs: number | null;
  contractOk: boolean;
  notes?: string;
}> {
  const rawMetrics = json?.apiMetrics;
  if (Array.isArray(rawMetrics) && rawMetrics.length > 0) {
    return rawMetrics.map((rawItem) => {
      const m = (rawItem || {}) as Record<string, unknown>;
      return {
        method: String(m.method || 'GET').toUpperCase(),
        endpoint: String(m.endpoint || m.url || ''),
        url: m.url ? String(m.url) : undefined,
        status: typeof m.status === 'number' ? m.status : null,
        durationMs:
          typeof m.durationMs === 'number'
            ? m.durationMs
            : typeof m.duration_ms === 'number'
              ? m.duration_ms
              : null,
        contractOk:
          m.contractOk !== undefined ? Boolean(m.contractOk) : typeof m.status === 'number' ? m.status < 400 : true,
        notes: m.notes ? String(m.notes) : undefined,
      };
    });
  }

  const diagnostics = json?.diagnostics as { apiCalls?: unknown[] } | undefined;
  if (Array.isArray(diagnostics?.apiCalls) && diagnostics.apiCalls.length > 0) {
    return diagnostics.apiCalls.map((rawCall) => {
      const c = (rawCall || {}) as Record<string, unknown>;
      let endpoint = String(c.url || '');
      try {
        const parsed = new URL(endpoint);
        endpoint = parsed.pathname;
      } catch {
        // Relative or malformed URL keeps its original string representation
      }
      const status = typeof c.status === 'number' ? c.status : null;
      return {
        method: String(c.method || 'GET').toUpperCase(),
        endpoint,
        url: String(c.url || ''),
        status,
        durationMs: typeof c.durationMs === 'number' ? c.durationMs : null,
        contractOk: status !== null ? status >= 200 && status < 400 : true,
      };
    });
  }

  return [];
}

export function extractMjsExports(content: string): string[] {
  const names = new Set<string>();
  const regex = /export\s+(?:async\s+)?(?:function|class|const|let)\s+([A-Za-z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content))) {
    names.add(match[1]);
  }
  return Array.from(names);
}

export function extractMarkdownTitle(content: string, fallback: string): string {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

export function extractSpecMetadataFromSource(
  sourceCode: string,
  fallbackBaseName: string,
): { title: string; steps: Array<{ name: string; status?: string; details?: string }> } {
  const titleMatch =
    sourceCode.match(/new\s+TestCollector\s*\([\s\S]*?title\s*:\s*['"`]([^'"`\r\n]+)['"`]/i) ||
    sourceCode.match(/test\.describe\(\s*['"`]([^'"`\r\n]+)['"`]/) ||
    sourceCode.match(/test\(\s*['"`]([^'"`\r\n]+)['"`]/);
  const title = (titleMatch?.[1] || fallbackBaseName.replace(/^\d+_/, '').replace(/_/g, ' ')).trim();

  const seen = new Set<string>();
  const steps: Array<{ name: string; status?: string; details?: string }> = [];
  const addStep = (raw: string) => {
    const clean = raw.replace(/\s+/g, ' ').trim();
    if (!clean || seen.has(clean)) return;
    seen.add(clean);
    steps.push({ name: clean.slice(0, 200), status: 'OK' });
  };

  for (const m of sourceCode.matchAll(/\/\/\s*(CT\d{1,3}\s*[—–-][^\r\n]+)/gi)) {
    addStep(m[1]);
  }
  for (const m of sourceCode.matchAll(/test\.step\(\s*['"`]([^'"`\r\n]+)['"`]/g)) {
    addStep(m[1]);
  }
  for (const m of sourceCode.matchAll(/collector\.(?:pass|fail|addEvidence)\(\s*['"`]([^'"`\r\n]+)['"`]/g)) {
    addStep(m[1]);
  }

  return { title, steps: steps.slice(0, 20) };
}

export function scanQaWorkspace(
  sourcePath: string,
  importResults: boolean,
  importEvidences = importResults,
): QaWorkspaceScan {
  const specFiles = walkFiles(sourcePath, 'suites').filter((f) => /\.spec\.(?:mjs|cjs|js|ts)$/i.test(f));
  const resultFiles = importResults
    ? walkFiles(sourcePath, 'resultados').filter((f) => f.endsWith('.result.json'))
    : [];
  const evidenceFiles = importEvidences ? walkFiles(sourcePath, 'evidencias') : [];
  const designFiles = walkFiles(sourcePath, 'design-de-teste').filter((f) => /\.md$/i.test(f));
  const docFiles = walkFiles(sourcePath, 'docs').filter((f) => /\.md$/i.test(f));
  const componentFiles = [
    ...walkFiles(sourcePath, 'pages'),
    ...walkFiles(sourcePath, 'helpers'),
    ...walkFiles(sourcePath, 'core'),
  ].filter((f) => /\.(?:[cm]?js|ts)$/i.test(f));

  const parsedResults: ParsedResultFile[] = resultFiles.map((rel) => {
    const raw = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
    const json = JSON.parse(raw) as ParsedResultFile['json'];
    const parts = rel.split('/');
    const sprint = String(json.sprint || parts[1] || 'geral');
    const baseName = path.posix.basename(rel).replace(/\.result\.json$/i, '');
    const runKey = `${sprint}/${baseName}`;
    return { rel, sprint, baseName, runKey, json };
  });

  const sprintSet = new Set<string>();
  for (const s of specFiles) {
    const sp = s.split('/')[1];
    if (sp) sprintSet.add(sp);
  }
  for (const r of parsedResults) sprintSet.add(r.sprint);

  return {
    specFiles,
    parsedResults,
    evidenceFiles,
    designFiles,
    docFiles,
    componentFiles,
    sprintSet,
  };
}
