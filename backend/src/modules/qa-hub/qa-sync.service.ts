import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { getEnvConfig, getPlatformSettings } from '../../platform/env-config';
import { buildDefaultAutomationBase, buildExecutableStepsFromAutomationBase } from './qa-automation-base';

export const ESSENCE_PROJECT_DEFAULT_ID = 'bceeb440-0aae-4729-a86d-ced5cc1a7ae5';

const BACKEND_ROOT = path.resolve(__dirname, '..', '..', '..');

export function deterministicUuid(seed: string): string {
  const hex = crypto.createHash('sha256').update(seed).digest('hex');
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    '4' + hex.slice(13, 16),
    '8' + hex.slice(17, 20),
    hex.slice(20, 32),
  ].join('-');
}

export function signQaMediaToken(relativePath: string): string {
  const normalized = normalizeRelativePath(relativePath);
  const { jwtSecret } = getEnvConfig();
  return jwt.sign({ scope: 'qa-media', path: normalized }, jwtSecret, { expiresIn: '2h' });
}

export function verifyQaMediaToken(token: unknown, relativePath: string): boolean {
  try {
    if (typeof token !== 'string' || !token) return false;
    const { jwtSecret } = getEnvConfig();
    const payload = jwt.verify(token, jwtSecret) as any;
    return payload?.scope === 'qa-media' && payload?.path === normalizeRelativePath(relativePath);
  } catch {
    return false;
  }
}

export function normalizeRelativePath(input: string): string {
  return input.replace(/\\/g, '/').replace(/^\/+/, '');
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
    if (fs.existsSync(resolved) && (fs.existsSync(path.join(resolved, 'suites')) || fs.existsSync(path.join(resolved, 'resultados')))) {
      return resolved;
    }
  }
  return null;
}

function walkFiles(baseDir: string, subDir: string): string[] {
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

function extractEvidenceSuffix(filePath: string): string | null {
  const norm = filePath.replace(/\\/g, '/');
  const idx = norm.toLowerCase().indexOf('evidencias/');
  if (idx >= 0) return norm.slice(idx);
  return null;
}

function getMimeType(ext: string): string {
  switch (ext.toLowerCase()) {
    case '.png': return 'image/png';
    case '.jpg':
    case '.jpeg': return 'image/jpeg';
    case '.webp': return 'image/webp';
    case '.gif': return 'image/gif';
    case '.mp4': return 'video/mp4';
    case '.webm': return 'video/webm';
    case '.pdf': return 'application/pdf';
    case '.xlsx': return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    case '.html': return 'text/html';
    case '.json': return 'application/json';
    case '.md': return 'text/markdown';
    default: return 'application/octet-stream';
  }
}

function mapResultStatus(rawStatus: string | undefined): {
  execStatus: 'passed' | 'failed' | 'error';
  reviewStatus: 'approved' | 'approved_with_remarks' | 'rejected' | 'pending';
} {
  const normalized = (rawStatus || '').trim().toUpperCase();
  if (normalized === 'APROVADO') {
    return { execStatus: 'passed', reviewStatus: 'approved' };
  }
  if (normalized === 'APROVADO COM RESSALVAS') {
    return { execStatus: 'passed', reviewStatus: 'approved_with_remarks' };
  }
  if (normalized === 'REPROVADO') {
    return { execStatus: 'failed', reviewStatus: 'rejected' };
  }
  return { execStatus: 'error', reviewStatus: 'pending' };
}

function mapStepStatus(raw: string | undefined): 'passed' | 'failed' | 'skipped' {
  const normalized = (raw || '').trim().toUpperCase();
  if (normalized === 'OK' || normalized === 'PASSED' || normalized === 'RESSALVA') return 'passed';
  if (normalized === 'FALHOU' || normalized === 'FAILED' || normalized === 'ERROR') return 'failed';
  return 'skipped';
}

function extractApiMetrics(json: any): Array<{
  method: string;
  endpoint: string;
  url?: string;
  status: number | null;
  durationMs: number | null;
  contractOk: boolean;
  notes?: string;
}> {
  if (Array.isArray(json?.apiMetrics) && json.apiMetrics.length > 0) {
    return json.apiMetrics.map((m: any) => ({
      method: String(m.method || 'GET').toUpperCase(),
      endpoint: String(m.endpoint || m.url || ''),
      url: m.url ? String(m.url) : undefined,
      status: typeof m.status === 'number' ? m.status : null,
      durationMs: typeof m.durationMs === 'number' ? m.durationMs : (typeof m.duration_ms === 'number' ? m.duration_ms : null),
      contractOk: m.contractOk !== undefined ? Boolean(m.contractOk) : (typeof m.status === 'number' ? m.status < 400 : true),
      notes: m.notes ? String(m.notes) : undefined,
    }));
  }

  if (Array.isArray(json?.diagnostics?.apiCalls) && json.diagnostics.apiCalls.length > 0) {
    return json.diagnostics.apiCalls.map((c: any) => {
      let endpoint = String(c.url || '');
      try {
        const parsed = new URL(endpoint);
        endpoint = parsed.pathname + (parsed.search ? '' : '');
      } catch {
        // keep original string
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

function extractMjsExports(content: string): string[] {
  const names = new Set<string>();
  const regex = /export\s+(?:async\s+)?(?:function|class|const|let)\s+([A-Za-z0-9_]+)/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(content))) {
    names.add(match[1]);
  }
  return Array.from(names);
}

function extractMarkdownTitle(content: string, fallback: string): string {
  const match = content.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : fallback;
}

export interface SyncQaResult {
  ok: true;
  projectId: string;
  sourcePath: string;
  sprints: number;
  specs: number;
  runs: number;
  evidences: number;
  docs: number;
  components: number;
  syncedAt: string;
}

export function ensureEssenceProject(db: Database.Database, userId?: string): { projectId: string; ownerId: string } {
  const admin = (userId
    ? db.prepare('SELECT id FROM users WHERE id = ?').get(userId)
    : null) as { id: string } | undefined
    || (db.prepare("SELECT id FROM users WHERE role = 'admin' ORDER BY created_at ASC LIMIT 1").get() as { id: string } | undefined);

  if (!admin) {
    throw new Error('Nenhum usuário administrador encontrado para associar ao projeto Essence QA');
  }

  const existing = db.prepare(
    "SELECT id FROM projects WHERE id = ? OR name = 'Essence QA' ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END LIMIT 1"
  ).get(ESSENCE_PROJECT_DEFAULT_ID, ESSENCE_PROJECT_DEFAULT_ID) as { id: string } | undefined;

  const projectId = existing?.id || ESSENCE_PROJECT_DEFAULT_ID;
  if (!existing) {
    db.prepare(`
      INSERT INTO projects (id, name, description, created_by)
      VALUES (?, 'Essence QA', 'Catálogo de automação, histórico de execuções e evidências do Essence.', ?)
    `).run(projectId, admin.id);
  }

  db.prepare(`
    INSERT OR IGNORE INTO project_members (id, project_id, user_id, role, created_at)
    VALUES (?, ?, ?, 'admin', datetime('now'))
  `).run(deterministicUuid(`pm:${projectId}:${admin.id}`), projectId, admin.id);

  return { projectId, ownerId: admin.id };
}

export function syncQaWorkspace(
  db: Database.Database,
  options: { workspacePath?: string; triggeredByUserId?: string } = {},
): SyncQaResult {
  const sourcePath = resolveQaWorkspacePath(db, options.workspacePath);
  if (!sourcePath) {
    throw new Error('Diretório qa-playwright não encontrado. Configure QA_WORKSPACE_PATH ou qa_workspace_path nas configurações.');
  }

  const now = new Date().toISOString();
  const { projectId, ownerId } = ensureEssenceProject(db, options.triggeredByUserId);

  const specFiles = walkFiles(sourcePath, 'suites').filter((f) => /\.spec\.(?:mjs|cjs|js|ts)$/i.test(f));
  const resultFiles = walkFiles(sourcePath, 'resultados').filter((f) => f.endsWith('.result.json'));
  const evidenceFiles = walkFiles(sourcePath, 'evidencias');
  const designFiles = walkFiles(sourcePath, 'design-de-teste').filter((f) => /\.md$/i.test(f));
  const docFiles = walkFiles(sourcePath, 'docs').filter((f) => /\.md$/i.test(f));
  const componentFiles = [
    ...walkFiles(sourcePath, 'pages'),
    ...walkFiles(sourcePath, 'helpers'),
    ...walkFiles(sourcePath, 'core'),
  ].filter((f) => /\.(?:[cm]?js|ts)$/i.test(f));

  const parsedResults = resultFiles.map((rel) => {
    const raw = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
    const json = JSON.parse(raw);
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

  db.transaction(() => {
    // 1. Ensure suites per sprint
    const suiteBySprint = new Map<string, string>();
    const existingSuites = db.prepare('SELECT id, name FROM suites WHERE project_id = ?').all(projectId) as Array<{ id: string; name: string }>;
    for (const row of existingSuites) {
      suiteBySprint.set(row.name.replace(/\s+/g, '_'), row.id);
      suiteBySprint.set(row.name, row.id);
    }

    const sprintOrder = ['chamados_dez_2026', 'sprint_03_11', 'sprint_19_10', 'sprint_21_09', 'sprint_08_09', 'sprint_24_08', 'sprint_10_08'];
    const sortedSprints = Array.from(sprintSet).sort((a, b) => {
      const ia = sprintOrder.indexOf(a);
      const ib = sprintOrder.indexOf(b);
      if (ia >= 0 && ib >= 0) return ia - ib;
      if (ia >= 0) return -1;
      if (ib >= 0) return 1;
      return a.localeCompare(b);
    });

    sortedSprints.forEach((sprint, idx) => {
      const existingId = suiteBySprint.get(sprint) || suiteBySprint.get(sprint.replace(/_/g, ' '));
      if (existingId) {
        suiteBySprint.set(sprint, existingId);
      } else {
        const suiteId = deterministicUuid(`qa-suite:${projectId}:${sprint}`);
        db.prepare(`
          INSERT OR IGNORE INTO suites (id, project_id, name, description, order_index)
          VALUES (?, ?, ?, ?, ?)
        `).run(suiteId, projectId, sprint.replace(/_/g, ' '), `Suite importada do sprint ${sprint}`, idx);
        const inserted = db.prepare('SELECT id FROM suites WHERE project_id = ? AND name = ?').get(projectId, sprint.replace(/_/g, ' ')) as { id: string } | undefined;
        suiteBySprint.set(sprint, inserted?.id || suiteId);
      }
    });

    // 2. Upsert specs & test_cases
    const specIdByKey = new Map<string, string>();
    const tcIdBySpecKey = new Map<string, string>();

    for (const rel of specFiles) {
      const parts = rel.split('/');
      const sprint = parts[1] || 'geral';
      const baseName = path.posix.basename(rel).replace(/\.spec\.(?:mjs|cjs|js|ts)$/i, '');
      const specKey = `${sprint}/${baseName}`;
      const suiteId = suiteBySprint.get(sprint)!;
      const sourceCode = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');

      const matchedResult = parsedResults.find((r) => r.sprint === sprint && (r.baseName === baseName || r.json.id === baseName));
      const title = String(matchedResult?.json?.title || baseName.replace(/^\d+_/, '').replace(/_/g, ' '));
      const defaultAutoBase = buildDefaultAutomationBase({
        specKey,
        sprint,
        title,
        originalStatus: matchedResult?.json?.status,
        steps: Array.isArray(matchedResult?.json?.steps) ? matchedResult.json.steps : [],
      });
      const executableSteps = buildExecutableStepsFromAutomationBase(defaultAutoBase, title);

      const existingTc = db.prepare(
        'SELECT tc.id, tc.steps, tc.automation_base FROM test_cases tc JOIN suites s ON s.id = tc.suite_id WHERE s.project_id = ? AND (tc.source_key = ? OR (tc.suite_id = ? AND tc.title = ?)) LIMIT 1'
      ).get(projectId, specKey, suiteId, title) as { id: string; steps?: string; automation_base?: string } | undefined;

      const tcId = existingTc?.id || deterministicUuid(`qa-tc:${specKey}`);
      const description = `Spec original: ${rel}\nSprint: ${sprint}`;
      const tags = JSON.stringify(['essence', sprint]);

      if (existingTc) {
        const hasLegacyOrEmptySteps = !existingTc.steps || existingTc.steps === '[]' || existingTc.steps.includes('"type":"reference"') || existingTc.steps.includes('"type": "reference"');
        const hasEmptyAutoBase = !existingTc.automation_base || existingTc.automation_base === '{}';
        db.prepare(`
          UPDATE test_cases
          SET title = ?,
              source_key = ?,
              tags = ?,
              status = 'active',
              steps = CASE WHEN ? = 1 THEN ? ELSE steps END,
              automation_base = CASE WHEN ? = 1 THEN ? ELSE automation_base END,
              updated_at = ?
          WHERE id = ?
        `).run(
          title,
          specKey,
          tags,
          hasLegacyOrEmptySteps ? 1 : 0,
          JSON.stringify(executableSteps),
          hasEmptyAutoBase ? 1 : 0,
          JSON.stringify(defaultAutoBase),
          now,
          tcId,
        );
      } else {
        db.prepare(`
          INSERT INTO test_cases (id, suite_id, title, description, steps, tags, priority, status, type, source_key, automation_base, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, 'medium', 'active', 'web', ?, ?, ?, ?, ?)
        `).run(tcId, suiteId, title, description, JSON.stringify(executableSteps), tags, specKey, JSON.stringify(defaultAutoBase), ownerId, now, now);
      }

      const specId = deterministicUuid(`qa-spec:${specKey}`);
      db.prepare(`
        INSERT INTO qa_hub_specs (id, project_id, spec_key, sprint, title, source_path, test_case_id, source_code, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(spec_key) DO UPDATE SET
          sprint = excluded.sprint,
          title = excluded.title,
          source_path = excluded.source_path,
          test_case_id = excluded.test_case_id,
          source_code = excluded.source_code,
          updated_at = excluded.updated_at
      `).run(specId, projectId, specKey, sprint, title, rel, tcId, sourceCode, now);

      specIdByKey.set(specKey, specId);
      tcIdBySpecKey.set(specKey, tcId);
    }

    // 3. Upsert runs & executions + exec_steps
    const evidenceLabelByRelPath = new Map<string, { label: string; runId: string; specId: string | null }>();
    const runIdByKey = new Map<string, string>();
    const execIdByRunKey = new Map<string, string>();

    for (const item of parsedResults) {
      const { sprint, baseName, runKey, json } = item;
      const baseVariantKey = `${sprint}/${baseName.replace(/_(mobile|simulado|desktop)$/i, '')}`;
      const idKey = json.id ? `${sprint}/${String(json.id)}` : '';
      const matchedSpecKey = specIdByKey.has(runKey)
        ? runKey
        : (idKey && specIdByKey.has(idKey) ? idKey : (specIdByKey.has(baseVariantKey) ? baseVariantKey : null));

      const specId = matchedSpecKey ? specIdByKey.get(matchedSpecKey)! : null;
      const testCaseId = matchedSpecKey ? tcIdBySpecKey.get(matchedSpecKey)! : null;
      const runId = deterministicUuid(`qa-run:${runKey}`);
      const execId = deterministicUuid(`qa-exec:${runKey}`);

      runIdByKey.set(runKey, runId);
      execIdByRunKey.set(runKey, execId);

      const { execStatus, reviewStatus } = mapResultStatus(json.status);
      const apiMetrics = extractApiMetrics(json);
      const steps = Array.isArray(json.steps) ? json.steps : [];
      const startedAt = json.startedAt || json.finishedAt || now;
      const finishedAt = json.finishedAt || json.startedAt || now;
      const durationMs = typeof json.durationMs === 'number'
        ? Math.round(json.durationMs)
        : (startedAt && finishedAt ? Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime()) : null);

      const frontBranch = json.frontBranch || json.branch || null;
      const backBranch = json.backBranch || null;
      const sourceMeta = {
        sprint,
        testId: json.id || json.testId || baseName,
        title: json.title || baseName,
        originalStatus: json.status || 'APROVADO',
        frontBranch,
        backBranch,
        frontCommit: json.frontCommit || null,
        backCommit: json.backCommit || null,
        diagnostics: json.diagnostics || null,
        browser: json.browser || null,
        viewports: json.viewports || null,
      };

      const existingExec = db.prepare('SELECT id FROM executions WHERE id = ?').get(execId) as { id: string } | undefined;
      if (existingExec) {
        db.prepare(`
          UPDATE executions
          SET test_case_id = ?, status = ?, trigger_source = 'qa_replay',
              started_at = ?, finished_at = ?, duration_ms = ?,
              api_metrics = ?, quality_review_status = COALESCE(quality_review_status, ?),
              source_meta = ?
          WHERE id = ?
        `).run(
          testCaseId,
          execStatus,
          startedAt,
          finishedAt,
          durationMs,
          JSON.stringify(apiMetrics),
          reviewStatus,
          JSON.stringify(sourceMeta),
          execId,
        );
      } else {
        db.prepare(`
          INSERT INTO executions (
            id, test_case_id, triggered_by, status, trigger_source,
            started_at, finished_at, duration_ms, video_enabled, screenshot_enabled,
            browsers, api_metrics, quality_review_status, source_meta, created_at
          ) VALUES (?, ?, ?, ?, 'qa_replay', ?, ?, ?, 0, 1, '["chromium"]', ?, ?, ?, ?)
        `).run(
          execId,
          testCaseId,
          ownerId,
          execStatus,
          startedAt,
          finishedAt,
          durationMs,
          JSON.stringify(apiMetrics),
          reviewStatus,
          JSON.stringify(sourceMeta),
          startedAt,
        );
      }

      db.prepare('DELETE FROM exec_steps WHERE execution_id = ?').run(execId);
      const insertStep = db.prepare(`
        INSERT INTO exec_steps (id, execution_id, step_index, name, type, status, error_message)
        VALUES (?, ?, ?, ?, 'action', ?, ?)
      `);
      steps.forEach((s: any, idx: number) => {
        const mappedStatus = mapStepStatus(s.status);
        const prefix = String(s.status || '').toUpperCase() === 'RESSALVA' ? '[RESSALVA] ' : '';
        insertStep.run(
          `${execId}_step_${idx}`,
          execId,
          idx,
          String(s.name || `Passo ${idx + 1}`),
          mappedStatus,
          s.details ? `${prefix}${String(s.details)}` : (prefix ? prefix.trim() : null),
        );
      });

      const knownKeys = new Set([
        'id', 'testId', 'title', 'sprint', 'frontBranch', 'backBranch', 'frontCommit', 'backCommit',
        'status', 'startedAt', 'finishedAt', 'durationMs', 'steps', 'evidences', 'diagnostics', 'apiMetrics',
      ]);
      const extra: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(json)) {
        if (!knownKeys.has(k)) extra[k] = v;
      }

      db.prepare(`
        INSERT INTO qa_hub_runs (
          id, spec_id, run_key, sprint, title, execution_id, status, quality_review_status,
          front_branch, back_branch, front_commit, back_commit, started_at, finished_at,
          duration_ms, steps_json, api_metrics_json, diagnostics_json, extra_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(run_key) DO UPDATE SET
          spec_id = excluded.spec_id,
          sprint = excluded.sprint,
          title = excluded.title,
          execution_id = excluded.execution_id,
          status = excluded.status,
          quality_review_status = excluded.quality_review_status,
          front_branch = excluded.front_branch,
          back_branch = excluded.back_branch,
          front_commit = excluded.front_commit,
          back_commit = excluded.back_commit,
          started_at = excluded.started_at,
          finished_at = excluded.finished_at,
          duration_ms = excluded.duration_ms,
          steps_json = excluded.steps_json,
          api_metrics_json = excluded.api_metrics_json,
          diagnostics_json = excluded.diagnostics_json,
          extra_json = excluded.extra_json,
          updated_at = excluded.updated_at
      `).run(
        runId,
        specId,
        runKey,
        sprint,
        String(json.title || baseName),
        execId,
        String(json.status || 'APROVADO'),
        reviewStatus,
        frontBranch,
        backBranch,
        json.frontCommit || null,
        json.backCommit || null,
        startedAt,
        finishedAt,
        durationMs,
        JSON.stringify(steps),
        JSON.stringify(apiMetrics),
        JSON.stringify(json.diagnostics || {}),
        JSON.stringify(extra),
        now,
      );

      if (Array.isArray(json.evidences)) {
        for (const ev of json.evidences) {
          if (typeof ev?.filePath !== 'string') continue;
          const suffix = extractEvidenceSuffix(ev.filePath);
          if (suffix) {
            evidenceLabelByRelPath.set(suffix.toLowerCase(), {
              label: String(ev.label || path.posix.basename(suffix)),
              runId,
              specId,
            });
          }
        }
      }
    }

    // 4. Upsert all evidence files on disk (504+)
    const existingEvidencePaths = new Set(evidenceFiles);
    for (const rel of evidenceFiles) {
      const parts = rel.split('/');
      const sprint = parts[1] || 'geral';
      const folder = parts[2] || 'geral';
      const fileName = parts[parts.length - 1];
      const ext = path.posix.extname(fileName).toLowerCase();
      const mimeType = getMimeType(ext);
      const stat = fs.statSync(path.join(sourcePath, rel));

      const matchedFromJson = evidenceLabelByRelPath.get(rel.toLowerCase());
      const folderBase = folder.replace(/_(mobile|simulado|desktop)(_desktop)?$/i, '');
      const inferredRunKey = runIdByKey.has(`${sprint}/${folder}`)
        ? `${sprint}/${folder}`
        : (runIdByKey.has(`${sprint}/${folderBase}`) ? `${sprint}/${folderBase}` : null);
      const inferredSpecKey = specIdByKey.has(`${sprint}/${folder}`)
        ? `${sprint}/${folder}`
        : (specIdByKey.has(`${sprint}/${folderBase}`) ? `${sprint}/${folderBase}` : null);

      const specId = matchedFromJson?.specId || (inferredSpecKey ? specIdByKey.get(inferredSpecKey)! : null);
      const runId = matchedFromJson?.runId || (inferredRunKey ? runIdByKey.get(inferredRunKey)! : null);
      const label = matchedFromJson?.label || fileName.replace(ext, '').replace(/[_-]+/g, ' ');
      const isBug = /\(bug\)|_bug|bug_|erro_inesperado|falha/i.test(`${fileName} ${label}`) ? 1 : 0;
      const evId = deterministicUuid(`qa-ev:${rel}`);

      db.prepare(`
        INSERT INTO qa_hub_evidences (
          id, spec_id, run_id, sprint, folder, label, file_name, relative_path,
          ext, mime_type, size_bytes, is_bug, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(relative_path) DO UPDATE SET
          spec_id = excluded.spec_id,
          run_id = excluded.run_id,
          sprint = excluded.sprint,
          folder = excluded.folder,
          label = excluded.label,
          file_name = excluded.file_name,
          ext = excluded.ext,
          mime_type = excluded.mime_type,
          size_bytes = excluded.size_bytes,
          is_bug = excluded.is_bug,
          updated_at = excluded.updated_at
      `).run(evId, specId, runId, sprint, folder, label, fileName, rel, ext, mimeType, stat.size, isBug, now);

      const execId = matchedFromJson?.runId
        ? (db.prepare('SELECT execution_id FROM qa_hub_runs WHERE id = ?').get(matchedFromJson.runId) as any)?.execution_id
        : (inferredRunKey ? execIdByRunKey.get(inferredRunKey) : null);

      const artifactType = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)
        ? 'screenshot'
        : (['.mp4', '.webm'].includes(ext) ? 'video' : (ext === '.html' ? 'html_report' : (ext === '.json' ? 'json_report' : null)));

      if (execId && artifactType) {
        const mediaUrl = `/api/qa-hub/media/${rel.split('/').map(encodeURIComponent).join('/')}`;
        db.prepare(`
          INSERT OR IGNORE INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `).run(evId, execId, artifactType, fileName, rel, mediaUrl, stat.size);
      }
    }

    // Remove stale evidence rows if files were deleted from source
    const storedEvidences = db.prepare('SELECT id, relative_path FROM qa_hub_evidences').all() as Array<{ id: string; relative_path: string }>;
    for (const row of storedEvidences) {
      if (!existingEvidencePaths.has(row.relative_path)) {
        db.prepare('DELETE FROM qa_hub_evidences WHERE id = ?').run(row.id);
      }
    }

    // 5. Upsert design-de-teste/*.md & docs/**/*.md
    const upsertDoc = db.prepare(`
      INSERT INTO qa_hub_docs (id, category, sprint, relative_path, title, content, size_bytes, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(relative_path) DO UPDATE SET
        category = excluded.category,
        sprint = excluded.sprint,
        title = excluded.title,
        content = excluded.content,
        size_bytes = excluded.size_bytes,
        updated_at = excluded.updated_at
    `);

    for (const rel of designFiles) {
      const content = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
      const base = path.posix.basename(rel, '.md');
      const sprint = Array.from(sprintSet).find((s) => rel.includes(s)) || null;
      upsertDoc.run(
        deterministicUuid(`qa-doc:${rel}`),
        'design',
        sprint,
        rel,
        extractMarkdownTitle(content, base),
        content,
        Buffer.byteLength(content, 'utf8'),
        now,
      );
    }

    for (const rel of docFiles) {
      const content = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
      const parts = rel.split('/');
      const base = path.posix.basename(rel, '.md');
      const sprint = sprintSet.has(parts[1]) ? parts[1] : null;
      upsertDoc.run(
        deterministicUuid(`qa-doc:${rel}`),
        'doc',
        sprint,
        rel,
        extractMarkdownTitle(content, base),
        content,
        Buffer.byteLength(content, 'utf8'),
        now,
      );
    }

    // 6. Upsert pages, helpers, core into step_library
    for (const rel of componentFiles) {
      const category = rel.split('/')[0];
      const fileName = path.posix.basename(rel);
      const content = fs.readFileSync(path.join(sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
      const exportsList = extractMjsExports(content);
      const libName = `[${category}] ${fileName}`;
      const description = exportsList.length
        ? `Módulo QA (${rel}) — exports: ${exportsList.join(', ')}`
        : `Módulo QA (${rel})`;
      const stepsPayload = JSON.stringify([
        {
          type: 'reference',
          label: `${category}/${fileName}`,
          params: {
            sourcePath: rel,
            category,
            exports: exportsList,
          },
        },
      ]);

      const existingLib = db.prepare('SELECT id FROM step_library WHERE project_id = ? AND name = ?').get(projectId, libName) as { id: string } | undefined;
      if (existingLib) {
        db.prepare('UPDATE step_library SET description = ?, steps = ?, updated_at = ? WHERE id = ?')
          .run(description, stepsPayload, now, existingLib.id);
      } else {
        db.prepare(`
          INSERT INTO step_library (id, project_id, name, description, steps, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(deterministicUuid(`qa-comp:${rel}`), projectId, libName, description, stepsPayload, ownerId, now, now);
      }
    }

    // Save sync metadata in settings
    const upsertSetting = db.prepare(`
      INSERT INTO settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
      ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `);
    upsertSetting.run('qa_hub_last_synced_at', now);
    upsertSetting.run('qa_hub_last_source_path', sourcePath);
  })();

  return {
    ok: true,
    projectId,
    sourcePath,
    sprints: sprintSet.size,
    specs: specFiles.length,
    runs: parsedResults.length,
    evidences: evidenceFiles.length,
    docs: designFiles.length + docFiles.length,
    components: componentFiles.length,
    syncedAt: now,
  };
}
