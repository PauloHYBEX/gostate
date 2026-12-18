import axios from 'axios';
import FormData from 'form-data';
import fs from 'fs';
import path from 'path';
import { formatSafeError, isSafeExecId } from './env-sanitizer';
import type { PlaywrightResultsJson } from './status-reporter';

export interface ApiMetric {
  method?: string;
  endpoint?: string;
  url?: string;
  status?: number | null;
  durationMs?: number;
  duration_ms?: number;
  contractOk?: boolean;
  [key: string]: unknown;
}

export function safeStat(file: string): fs.Stats | null {
  try {
    return fs.statSync(file);
  } catch {
    // Expected: file may not exist yet or may be rotated/removed concurrently
    return null;
  }
}

export function findArtifactFiles(dir: string, exts: string[]): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  const walk = (currentDir: string) => {
    try {
      for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
        const full = path.join(currentDir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (exts.some((e) => entry.name.toLowerCase().endsWith(e))) {
          results.push(full);
        }
      }
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code !== 'ENOENT') {
        console.warn(`[goState Agent] Falha ao listar diretório de artefatos (${path.basename(currentDir)}): ${formatSafeError(err)}`);
      }
    }
  };
  walk(dir);
  return results;
}

export function artifactType(file: string): string {
  const lower = file.toLowerCase();
  if (lower.endsWith('.webm') || lower.endsWith('.mp4')) return 'video';
  if (lower.endsWith('.zip')) return 'trace';
  if (lower.endsWith('.html')) return 'html_report';
  if (lower.endsWith('.json')) return 'json_report';
  return 'screenshot';
}

/**
 * Whitelist filter — only injected step-N.png screenshots, failure screenshots,
 * videos, and api-metrics.json are uploaded to the backend.
 */
export function isAllowedArtifact(file: string): boolean {
  const lower = file.toLowerCase();
  const base = path.basename(lower);
  if (base === 'api-metrics.json' || base.endsWith('-api-metrics.json')) return true;
  if (lower.endsWith('.webm') || lower.endsWith('.mp4')) return true;
  if (lower.endsWith('.png')) {
    return /^step-\d+\.png$/.test(base) || base.startsWith('manual-screenshot') || base.startsWith('test-failed-');
  }
  return false;
}

export function readUploadedArtifactManifest(manifestPath: string): Set<string> {
  try {
    if (!fs.existsSync(manifestPath)) return new Set<string>();
    const parsed: unknown = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));
    if (!Array.isArray(parsed)) return new Set<string>();
    return new Set<string>(parsed.filter((item): item is string => typeof item === 'string'));
  } catch (err: unknown) {
    console.warn(`[goState Agent] Manifesto de artefatos inválido, reiniciando: ${formatSafeError(err)}`);
    return new Set<string>();
  }
}

export function writeUploadedArtifactManifest(manifestPath: string, uploadedArtifacts: Set<string>): void {
  try {
    fs.writeFileSync(manifestPath, JSON.stringify(Array.from(uploadedArtifacts)), 'utf-8');
  } catch (err: unknown) {
    console.warn(`[goState Agent] Falha ao gravar manifesto de artefatos: ${formatSafeError(err)}`);
  }
}

export function buildArtifactKey(file: string, size: number, mtimeMs: number): string {
  return `${artifactType(file)}:${path.basename(file)}:${size}:${mtimeMs}`;
}

function assertValidArtifactExecId(execId: string): string {
  if (!isSafeExecId(execId)) {
    throw new Error(`execId inválido para upload de artefato: ${String(execId)}`);
  }
  return execId;
}

export async function uploadArtifactFile(
  apiBase: string,
  agentToken: string,
  execId: string,
  file: string,
  sequence: number,
  emitLog: (line: string) => void
): Promise<void> {
  const safeExecId = assertValidArtifactExecId(execId);
  const type = artifactType(file);
  const filename = `${type}_${sequence}_${path.basename(file)}`;
  const stat = safeStat(file);
  const form = new FormData();
  form.append('file', fs.createReadStream(file), { filename });
  form.append('type', type);
  form.append('timestamp_ms', String(Math.round(stat?.mtimeMs || Date.now())));
  await axios.post(`${apiBase}/api/executions/${safeExecId}/artifacts`, form, {
    headers: { ...form.getHeaders(), 'X-Agent-Token': agentToken },
    maxBodyLength: Infinity,
  });
  emitLog(`[goState Agent] Artefato enviado: ${filename} (${type})\n`);
}

export interface ScanArtifactsOptions {
  apiBase: string;
  agentToken: string;
  execId: string;
  workDir: string;
  includeVideos: boolean;
  emitLog: (line: string) => void;
}

/**
 * Scans test-results for new artifacts matching the whitelist and uploads each once.
 * Returns the number of artifacts uploaded during this scan.
 */
export async function scanAndUploadArtifacts(opts: ScanArtifactsOptions): Promise<number> {
  const { apiBase, agentToken, execId, workDir, includeVideos, emitLog } = opts;
  const safeExecId = assertValidArtifactExecId(execId);
  const testResultsDir = path.join(workDir, 'test-results');
  const uploadedManifestPath = path.join(workDir, '.uploaded-artifacts.json');
  const uploadedArtifacts = readUploadedArtifactManifest(uploadedManifestPath);

  const candidates = findArtifactFiles(testResultsDir, ['.webm', '.mp4', '.png', '.json']);
  const allowed = candidates.filter(
    (f) => isAllowedArtifact(f) && (includeVideos || !/\.(?:mp4|webm)$/i.test(f))
  );

  let uploadedNow = 0;
  for (const file of allowed) {
    const stat = safeStat(file);
    if (!stat || !stat.isFile()) continue;
    const artifactKey = buildArtifactKey(file, stat.size, stat.mtimeMs);
    if (uploadedArtifacts.has(artifactKey)) continue;
    try {
      await uploadArtifactFile(apiBase, agentToken, safeExecId, file, uploadedArtifacts.size, emitLog);
      uploadedArtifacts.add(artifactKey);
      writeUploadedArtifactManifest(uploadedManifestPath, uploadedArtifacts);
      uploadedNow++;
    } catch (err: unknown) {
      emitLog(`[goState Agent] Falha ao enviar artefato ${path.basename(file)}: ${formatSafeError(err)}\n`);
    }
  }
  return uploadedNow;
}

function isApiMetricRecord(item: unknown): item is ApiMetric {
  return typeof item === 'object' && item !== null && !Array.isArray(item);
}

function normalizeMetricsPayload(parsed: unknown): ApiMetric[] {
  if (!parsed) return [];
  if (Array.isArray(parsed)) return parsed.filter(isApiMetricRecord);
  if (typeof parsed === 'object') {
    const obj = parsed as Record<string, unknown>;
    if (Array.isArray(obj.apiMetrics)) return obj.apiMetrics.filter(isApiMetricRecord);
    if (Array.isArray(obj.apiCalls)) return obj.apiCalls.filter(isApiMetricRecord);
    return [obj as ApiMetric];
  }
  return [];
}

function appendUniqueMetrics(target: ApiMetric[], seen: Set<string>, items: ApiMetric[]): void {
  for (const item of items) {
    const sig = JSON.stringify(item);
    if (!seen.has(sig)) {
      seen.add(sig);
      target.push(item);
    }
  }
}

/**
 * Collects api-metrics.json produced on disk (in test-results or workDir)
 * and/or attached via Playwright testInfo.attach('api-metrics', ...) in results.json.
 */
export function collectApiMetrics(workDir: string, resultsJson?: PlaywrightResultsJson | null): ApiMetric[] {
  const collected: ApiMetric[] = [];
  const seen = new Set<string>();
  const readFiles = new Set<string>();

  const tryReadMetricFile = (filePath: string) => {
    const resolved = path.resolve(filePath);
    if (readFiles.has(resolved) || !fs.existsSync(resolved)) return;
    readFiles.add(resolved);
    try {
      const raw = fs.readFileSync(resolved, 'utf-8').trim();
      if (!raw) return;
      appendUniqueMetrics(collected, seen, normalizeMetricsPayload(JSON.parse(raw)));
    } catch (err: unknown) {
      console.warn(`[goState Agent] Arquivo de métricas inválido (${path.basename(resolved)}): ${formatSafeError(err)}`);
    }
  };

  for (const suite of resultsJson?.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        for (const result of test.results || []) {
          for (const att of result.attachments || []) {
            const name = String(att?.name || '').toLowerCase();
            const attPath = typeof att?.path === 'string' ? att.path : '';
            const isMetricsAttachment =
              name === 'api-metrics' ||
              name === 'api-metrics.json' ||
              path.basename(attPath).toLowerCase() === 'api-metrics.json' ||
              path.basename(attPath).toLowerCase().endsWith('-api-metrics.json');
            if (!isMetricsAttachment) continue;

            if (attPath) {
              const baseWorkDir = path.resolve(workDir);
              const absPath = path.isAbsolute(attPath) ? path.resolve(attPath) : path.resolve(baseWorkDir, attPath);
              if (path.isAbsolute(attPath) || absPath.startsWith(baseWorkDir + path.sep)) {
                tryReadMetricFile(absPath);
              }
            } else if (typeof att?.body === 'string' && att.body.trim()) {
              try {
                const decoded = Buffer.from(att.body, 'base64').toString('utf-8');
                appendUniqueMetrics(collected, seen, normalizeMetricsPayload(JSON.parse(decoded)));
              } catch {
                // Expected fallback when attachment body is plain JSON rather than base64
                try {
                  appendUniqueMetrics(collected, seen, normalizeMetricsPayload(JSON.parse(att.body)));
                } catch (innerErr: unknown) {
                  console.warn(`[goState Agent] Anexo api-metrics com JSON inválido: ${formatSafeError(innerErr)}`);
                }
              }
            }
          }
        }
      }
    }
  }

  const jsonFiles = [
    ...findArtifactFiles(path.join(workDir, 'test-results'), ['.json']),
    ...findArtifactFiles(workDir, ['.json']),
  ];
  for (const file of jsonFiles) {
    const base = path.basename(file).toLowerCase();
    if (base === 'api-metrics.json' || base.endsWith('-api-metrics.json')) {
      tryReadMetricFile(file);
    }
  }

  return collected;
}
