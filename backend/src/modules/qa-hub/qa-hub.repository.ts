import Database from 'better-sqlite3';
import path from 'path';
import { parseJSON } from '../../shared/utils';
import { signArtifactUrl } from '../../shared/artifact-url';
import { ESSENCE_PROJECT_DEFAULT_ID, ESSENCE_PROJECT_DEFAULT_NAME, normalizeRelativePath, signQaMediaToken } from './qa-sync.service';

interface CountRow {
  n: number;
}

interface RunSummaryCountsRow {
  approved: number;
  approved_with_remarks: number;
  rejected: number;
  inconclusive: number;
}

interface SprintSummaryRow {
  name: string;
  total_specs: number;
  passed: number;
  remarks: number;
  failed: number;
  inconclusive: number;
  evidences_count: number;
}

interface SpecListRow {
  id: string;
  project_id: string;
  spec_key: string;
  sprint: string;
  title: string;
  source_path: string;
  test_case_id: string | null;
  latest_execution_id: string | null;
  latest_status: string | null;
  quality_review_status: string | null;
  front_branch: string | null;
  back_branch: string | null;
  duration_ms: number | null;
  steps_json: string | null;
  api_metrics_json: string | null;
  started_at: string | null;
  finished_at: string | null;
  evidences_count: number;
  bug_evidences_count: number;
}

interface SpecRecordRow {
  id: string;
  project_id: string;
  spec_key: string;
  sprint: string;
  title: string;
  source_path: string;
  test_case_id: string | null;
  source_code: string | null;
}

interface QaRunRecordRow {
  id: string;
  execution_id: string | null;
  run_key: string;
  sprint: string;
  title: string;
  status: string;
  quality_review_status: string | null;
  front_branch: string | null;
  back_branch: string | null;
  front_commit: string | null;
  back_commit: string | null;
  started_at: string | null;
  finished_at: string | null;
  duration_ms: number | null;
  steps_json: string | null;
  api_metrics_json: string | null;
  diagnostics_json: string | null;
  extra_json: string | null;
}

interface QaEvidenceRow {
  id: string;
  sprint: string;
  folder: string;
  spec_id: string | null;
  spec_key?: string | null;
  spec_title?: string | null;
  run_id: string | null;
  execution_id?: string | null;
  label: string;
  file_name: string;
  relative_path: string;
  ext: string;
  mime_type: string;
  size_bytes: number;
  is_bug: number;
}

interface LiveArtifactRow {
  id: string;
  execution_id: string;
  type: string;
  filename: string;
  path: string | null;
  url: string | null;
  size_bytes: number | null;
}

interface QaDocRow {
  id: string;
  category: string;
  sprint: string | null;
  relative_path: string;
  title: string;
  content?: string;
  size_bytes: number;
  updated_at: string;
}

interface ComponentRow {
  id: string;
  name: string;
  description: string | null;
  steps: string;
  updated_at: string;
}

export function getEssenceProjectId(db: Database.Database): string | undefined {
  const row = db
    .prepare(
      `
    SELECT id FROM projects
    WHERE name = ? OR id = ? OR name = 'Essence QA'
    ORDER BY CASE WHEN name = ? THEN 0 WHEN id = ? THEN 1 ELSE 2 END
    LIMIT 1
  `,
    )
    .get(
      ESSENCE_PROJECT_DEFAULT_NAME,
      ESSENCE_PROJECT_DEFAULT_ID,
      ESSENCE_PROJECT_DEFAULT_NAME,
      ESSENCE_PROJECT_DEFAULT_ID,
    ) as { id: string } | undefined;
  return row?.id;
}

function buildMediaUrl(relativePath: string): string {
  const norm = normalizeRelativePath(relativePath);
  const encodedPath = norm.split('/').map((s) => encodeURIComponent(s)).join('/');
  const token = signQaMediaToken(norm);
  return `/api/qa-hub/media/${encodedPath}?media_token=${encodeURIComponent(token)}`;
}

export function getQaHubSummary(db: Database.Database, publicSourcePath: string | null) {
  const lastSyncedAt =
    (db.prepare("SELECT value FROM settings WHERE key = 'qa_hub_last_synced_at'").get() as { value?: string } | undefined)?.value ||
    null;
  const projectId = getEssenceProjectId(db) || null;

  const specsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_specs').get() as CountRow | undefined)?.n ?? 0;
  const runsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_runs').get() as CountRow | undefined)?.n ?? 0;
  const staticEvidencesCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_evidences').get() as CountRow | undefined)?.n ?? 0;
  const liveEvidencesCount =
    (
      db
        .prepare(
          `
      SELECT COUNT(*) AS n
      FROM exec_artifacts ea
      JOIN executions e ON e.id = ea.execution_id
      JOIN qa_hub_specs sp ON sp.test_case_id = e.test_case_id
      WHERE ea.type IN ('screenshot', 'video')
        AND ea.url LIKE '/api/artifacts/%'
    `,
        )
        .get() as CountRow | undefined
    )?.n ?? 0;
  const evidencesCount = staticEvidencesCount + liveEvidencesCount;
  const docsCount = (db.prepare('SELECT COUNT(*) AS n FROM qa_hub_docs').get() as CountRow | undefined)?.n ?? 0;
  const componentsCount = projectId
    ? ((db.prepare('SELECT COUNT(*) AS n FROM step_library WHERE project_id = ?').get(projectId) as CountRow | undefined)?.n ?? 0)
    : 0;

  const runCounts = db
    .prepare(
      `
    SELECT
      COALESCE(SUM(CASE WHEN quality_review_status = 'approved' THEN 1 ELSE 0 END), 0) AS approved,
      COALESCE(SUM(CASE WHEN quality_review_status = 'approved_with_remarks' THEN 1 ELSE 0 END), 0) AS approved_with_remarks,
      COALESCE(SUM(CASE WHEN quality_review_status = 'rejected' THEN 1 ELSE 0 END), 0) AS rejected,
      COALESCE(SUM(CASE WHEN quality_review_status = 'pending' OR quality_review_status IS NULL THEN 1 ELSE 0 END), 0) AS inconclusive
    FROM qa_hub_runs
  `,
    )
    .get() as RunSummaryCountsRow | undefined;

  const sprintRows = db
    .prepare(
      `
    SELECT
      sp.sprint AS name,
      COUNT(DISTINCT sp.id) AS total_specs,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'approved' THEN 1 ELSE 0 END), 0) AS passed,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'approved_with_remarks' THEN 1 ELSE 0 END), 0) AS remarks,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'rejected' THEN 1 ELSE 0 END), 0) AS failed,
      COALESCE(SUM(CASE WHEN r.quality_review_status = 'pending' THEN 1 ELSE 0 END), 0) AS inconclusive,
      (
        (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.sprint = sp.sprint)
        +
        (
          SELECT COUNT(*)
          FROM exec_artifacts ea
          JOIN executions e ON e.id = ea.execution_id
          JOIN qa_hub_specs sp2 ON sp2.test_case_id = e.test_case_id
          WHERE sp2.sprint = sp.sprint
            AND ea.type IN ('screenshot', 'video')
            AND ea.url LIKE '/api/artifacts/%'
        )
      ) AS evidences_count
    FROM qa_hub_specs sp
    LEFT JOIN qa_hub_runs r ON r.spec_id = sp.id
    GROUP BY sp.sprint
    ORDER BY sp.sprint ASC
  `,
    )
    .all() as SprintSummaryRow[];

  return {
    synced: specsCount > 0,
    sourceDetected: Boolean(publicSourcePath),
    sourcePath: publicSourcePath,
    lastSyncedAt,
    projectId,
    counts: {
      sprints: sprintRows.length,
      specs: specsCount,
      runs: runsCount,
      evidences: evidencesCount,
      docs: docsCount,
      components: componentsCount,
      approved: runCounts?.approved ?? 0,
      approved_with_remarks: runCounts?.approved_with_remarks ?? 0,
      rejected: runCounts?.rejected ?? 0,
      inconclusive: runCounts?.inconclusive ?? 0,
    },
    sprints: sprintRows.map((s) => ({
      ...s,
      label: s.name.replace(/_/g, ' '),
    })),
  };
}

export function listQaHubSpecs(
  db: Database.Database,
  filters: { sprint?: string; search?: string; status?: string; limit: number; offset: number },
) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.sprint && filters.sprint !== 'all') {
    conditions.push('sp.sprint = ?');
    params.push(filters.sprint);
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push('(sp.title LIKE ? OR sp.spec_key LIKE ? OR sp.source_path LIKE ?)');
    params.push(q, q, q);
  }
  if (filters.status && filters.status !== 'all') {
    const upper = filters.status.trim().toUpperCase();
    if (['APROVADO', 'APROVADO COM RESSALVAS', 'REPROVADO', 'INCONCLUSIVO'].includes(upper)) {
      conditions.push('UPPER(lr.status) = ?');
      params.push(upper);
    } else {
      conditions.push('lr.quality_review_status = ?');
      params.push(filters.status.trim().toLowerCase());
    }
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const latestRunCte = `
    WITH ranked_runs AS (
      SELECT
        r.*,
        ROW_NUMBER() OVER (PARTITION BY r.spec_id ORDER BY COALESCE(r.finished_at, r.started_at, r.updated_at) DESC) AS rn
      FROM qa_hub_runs r
      WHERE r.spec_id IS NOT NULL
    )
  `;

  const total =
    (
      db
        .prepare(
          `
    ${latestRunCte}
    SELECT COUNT(*) AS n
    FROM qa_hub_specs sp
    LEFT JOIN ranked_runs lr ON lr.spec_id = sp.id AND lr.rn = 1
    ${where}
  `,
        )
        .get(...params) as CountRow | undefined
    )?.n ?? 0;

  const rows = db
    .prepare(
      `
    ${latestRunCte}
    SELECT
      sp.id,
      sp.project_id,
      sp.spec_key,
      sp.sprint,
      sp.title,
      sp.source_path,
      sp.test_case_id,
      lr.execution_id AS latest_execution_id,
      lr.status AS latest_status,
      lr.quality_review_status,
      lr.front_branch,
      lr.back_branch,
      lr.duration_ms,
      lr.steps_json,
      lr.api_metrics_json,
      lr.started_at,
      lr.finished_at,
      (
        (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.spec_id = sp.id)
        +
        (
          SELECT COUNT(*)
          FROM exec_artifacts ea
          JOIN executions e ON e.id = ea.execution_id
          WHERE sp.test_case_id IS NOT NULL
            AND e.test_case_id = sp.test_case_id
            AND ea.type IN ('screenshot', 'video')
            AND ea.url LIKE '/api/artifacts/%'
        )
      ) AS evidences_count,
      (
        (SELECT COUNT(*) FROM qa_hub_evidences ev WHERE ev.spec_id = sp.id AND ev.is_bug = 1)
        +
        (
          SELECT COUNT(*)
          FROM exec_artifacts ea
          JOIN executions e ON e.id = ea.execution_id
          WHERE sp.test_case_id IS NOT NULL
            AND e.test_case_id = sp.test_case_id
            AND ea.type IN ('screenshot', 'video')
            AND ea.url LIKE '/api/artifacts/%'
            AND e.status IN ('failed', 'error')
        )
      ) AS bug_evidences_count
    FROM qa_hub_specs sp
    LEFT JOIN ranked_runs lr ON lr.spec_id = sp.id AND lr.rn = 1
    ${where}
    ORDER BY sp.sprint ASC, sp.spec_key ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, filters.limit, filters.offset) as SpecListRow[];

  const specs = rows.map((row) => {
    const steps = parseJSON<unknown[]>(row.steps_json, []);
    const apiMetrics = parseJSON<unknown[]>(row.api_metrics_json, []);
    return {
      id: row.id,
      project_id: row.project_id,
      spec_key: row.spec_key,
      sprint: row.sprint,
      title: row.title,
      source_path: row.source_path,
      test_case_id: row.test_case_id,
      latest_execution_id: row.latest_execution_id,
      latest_status: row.latest_status || 'SEM_EXECUCAO',
      quality_review_status: row.quality_review_status || 'pending',
      front_branch: row.front_branch,
      back_branch: row.back_branch,
      duration_ms: row.duration_ms,
      steps_count: steps.length,
      evidences_count: row.evidences_count ?? 0,
      bug_evidences_count: row.bug_evidences_count ?? 0,
      api_metrics_count: apiMetrics.length,
      started_at: row.started_at,
      finished_at: row.finished_at,
    };
  });

  return { specs, total };
}

export function getQaHubSpecDetail(db: Database.Database, specIdOrKey: string) {
  const spec = db
    .prepare(
      `
    SELECT * FROM qa_hub_specs
    WHERE id = ? OR spec_key = ? OR test_case_id = ?
    LIMIT 1
  `,
    )
    .get(specIdOrKey, specIdOrKey, specIdOrKey) as SpecRecordRow | undefined;

  if (!spec) return null;

  const rawRuns = db
    .prepare(
      `
    SELECT * FROM qa_hub_runs
    WHERE spec_id = ?
    ORDER BY COALESCE(finished_at, started_at, updated_at) DESC
  `,
    )
    .all(spec.id) as QaRunRecordRow[];

  const runs = rawRuns.map((r) => ({
    id: r.id,
    executionId: r.execution_id,
    runKey: r.run_key,
    sprint: r.sprint,
    title: r.title,
    status: r.status,
    qualityReviewStatus: r.quality_review_status,
    frontBranch: r.front_branch,
    backBranch: r.back_branch,
    frontCommit: r.front_commit,
    backCommit: r.back_commit,
    startedAt: r.started_at,
    finishedAt: r.finished_at,
    durationMs: r.duration_ms,
    steps: parseJSON<unknown[]>(r.steps_json, []),
    apiMetrics: parseJSON<unknown[]>(r.api_metrics_json, []),
    diagnostics: parseJSON<Record<string, unknown>>(r.diagnostics_json, {}),
    extra: parseJSON<Record<string, unknown>>(r.extra_json, {}),
  }));

  const latestRun = runs[0] || null;
  const rawEvidences = db
    .prepare(
      `
    SELECT * FROM qa_hub_evidences
    WHERE spec_id = ?
    ORDER BY file_name ASC
  `,
    )
    .all(spec.id) as QaEvidenceRow[];

  const liveArtifacts = latestRun?.executionId
    ? (db
        .prepare('SELECT id, execution_id, type, filename, path, url, size_bytes FROM exec_artifacts WHERE execution_id = ? ORDER BY created_at DESC')
        .all(latestRun.executionId) as LiveArtifactRow[])
    : [];

  const liveEvidenceItems = liveArtifacts.map((art) => {
    const signed = signArtifactUrl({
      execution_id: art.execution_id,
      filename: art.filename,
      url: art.url || `/api/artifacts/${art.execution_id}/${art.filename}`,
    });
    return {
      id: art.id,
      label: `Execução ao vivo — ${art.filename}`,
      fileName: art.filename,
      relativePath: art.path || art.filename,
      sprint: spec.sprint,
      folder: 'live-execution',
      ext: path.extname(art.filename || '').toLowerCase(),
      mimeType: art.type === 'video' ? 'video/webm' : art.type === 'screenshot' ? 'image/png' : 'application/octet-stream',
      sizeBytes: art.size_bytes ?? 0,
      isBug: false,
      type: art.type === 'video' ? 'video' : art.type === 'screenshot' ? 'screenshot' : 'document',
      mediaUrl: signed.url,
    };
  });

  const tcSuiteRow = spec.test_case_id
    ? (db.prepare('SELECT suite_id FROM test_cases WHERE id = ? LIMIT 1').get(spec.test_case_id) as
        | { suite_id?: string | null }
        | undefined)
    : undefined;

  const evidence = [
    ...liveEvidenceItems,
    ...rawEvidences.map((ev) => ({
      id: ev.id,
      label: ev.label,
      fileName: ev.file_name,
      relativePath: ev.relative_path,
      sprint: ev.sprint,
      folder: ev.folder,
      ext: ev.ext,
      mimeType: ev.mime_type,
      sizeBytes: ev.size_bytes,
      isBug: Boolean(ev.is_bug),
      type: ev.is_bug ? 'bug' : ev.mime_type.startsWith('image/') ? 'screenshot' : 'document',
      mediaUrl: buildMediaUrl(ev.relative_path),
    })),
  ];

  const ticketMatch = spec.spec_key.match(/(\d{3,5})(?:_|$)/);
  const ticketNum = ticketMatch ? ticketMatch[1] : null;

  const designDoc =
    (ticketNum
      ? (db
          .prepare("SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'design' AND relative_path LIKE ? LIMIT 1")
          .get(`%${ticketNum}%`) as QaDocRow | undefined)
      : undefined) ||
    (db
      .prepare("SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'design' AND (sprint = ? OR relative_path LIKE ?) LIMIT 1")
      .get(spec.sprint, `%${spec.sprint}%`) as QaDocRow | undefined) ||
    null;

  const sprintDoc =
    (db
      .prepare(
        "SELECT id, title, relative_path, content FROM qa_hub_docs WHERE category = 'doc' AND sprint = ? ORDER BY CASE WHEN relative_path LIKE '%kiwitcms.md' THEN 0 ELSE 1 END LIMIT 1",
      )
      .get(spec.sprint) as QaDocRow | undefined) || null;

  return {
    spec: {
      id: spec.id,
      projectId: spec.project_id,
      specKey: spec.spec_key,
      sprint: spec.sprint,
      title: spec.title,
      sourcePath: spec.source_path,
      testCaseId: spec.test_case_id,
    },
    executionId: latestRun?.executionId || null,
    testCaseId: spec.test_case_id,
    suiteId: tcSuiteRow?.suite_id || null,
    runs,
    steps: latestRun?.steps || [],
    apiMetrics: latestRun?.apiMetrics || [],
    evidence,
    designDoc: designDoc
      ? { id: designDoc.id, title: designDoc.title, relativePath: designDoc.relative_path, content: designDoc.content }
      : null,
    sprintDoc: sprintDoc
      ? { id: sprintDoc.id, title: sprintDoc.title, relativePath: sprintDoc.relative_path, content: sprintDoc.content }
      : null,
    sourceCode: spec.source_code || '',
  };
}

export function listQaHubEvidences(
  db: Database.Database,
  filters: { sprint?: string; spec_id?: string; search?: string; type?: string; limit: number; offset: number },
) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.sprint && filters.sprint !== 'all') {
    conditions.push('u.sprint = ?');
    params.push(filters.sprint);
  }
  if (filters.spec_id) {
    conditions.push('(u.spec_id = ? OR u.test_case_id = ?)');
    params.push(filters.spec_id, filters.spec_id);
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push('(u.label LIKE ? OR u.file_name LIKE ? OR u.folder LIKE ? OR u.spec_title LIKE ?)');
    params.push(q, q, q, q);
  }
  if (filters.type === 'bug') {
    conditions.push('u.is_bug = 1');
  } else if (filters.type === 'screenshot') {
    conditions.push("u.mime_type LIKE 'image/%'");
  } else if (filters.type === 'video') {
    conditions.push("u.mime_type LIKE 'video/%'");
  } else if (filters.type === 'report' || filters.type === 'document') {
    conditions.push("u.mime_type NOT LIKE 'image/%' AND u.mime_type NOT LIKE 'video/%'");
  }

  const unifiedCte = `
    WITH unified_evidences AS (
      SELECT
        ev.id AS id,
        ev.sprint AS sprint,
        ev.folder AS folder,
        ev.spec_id AS spec_id,
        sp.test_case_id AS test_case_id,
        sp.title AS spec_title,
        sp.spec_key AS spec_key,
        ev.run_id AS run_id,
        r.execution_id AS execution_id,
        ev.label AS label,
        ev.file_name AS file_name,
        ev.relative_path AS relative_path,
        ev.ext AS ext,
        ev.mime_type AS mime_type,
        ev.size_bytes AS size_bytes,
        ev.is_bug AS is_bug,
        NULL AS raw_url,
        'qa-archive' AS origin,
        ev.updated_at AS sort_ts
      FROM qa_hub_evidences ev
      LEFT JOIN qa_hub_specs sp ON sp.id = ev.spec_id
      LEFT JOIN qa_hub_runs r ON r.id = ev.run_id

      UNION ALL

      SELECT
        ea.id AS id,
        sp.sprint AS sprint,
        'live-execution' AS folder,
        sp.id AS spec_id,
        sp.test_case_id AS test_case_id,
        sp.title AS spec_title,
        sp.spec_key AS spec_key,
        r.id AS run_id,
        ea.execution_id AS execution_id,
        ('Execução ao vivo — ' || COALESCE(sp.title, ea.filename) || ' (' || ea.filename || ')') AS label,
        ea.filename AS file_name,
        COALESCE(ea.path, ea.filename) AS relative_path,
        '' AS ext,
        CASE
          WHEN ea.type = 'video' THEN 'video/webm'
          WHEN ea.type = 'screenshot' THEN 'image/png'
          ELSE 'application/octet-stream'
        END AS mime_type,
        COALESCE(ea.size_bytes, 0) AS size_bytes,
        CASE WHEN e.status IN ('failed', 'error') THEN 1 ELSE 0 END AS is_bug,
        ea.url AS raw_url,
        'live-execution' AS origin,
        ea.created_at AS sort_ts
      FROM exec_artifacts ea
      JOIN executions e ON e.id = ea.execution_id
      JOIN qa_hub_specs sp ON sp.test_case_id = e.test_case_id
      LEFT JOIN qa_hub_runs r ON r.execution_id = ea.execution_id
      WHERE ea.type IN ('screenshot', 'video')
        AND ea.url LIKE '/api/artifacts/%'
    )
  `;

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const total =
    (
      db
        .prepare(
          `
    ${unifiedCte}
    SELECT COUNT(*) AS n
    FROM unified_evidences u
    ${where}
  `,
        )
        .get(...params) as CountRow | undefined
    )?.n ?? 0;

  type UnifiedEvidenceRow = QaEvidenceRow & { raw_url: string | null; origin: string };
  const rows = db
    .prepare(
      `
    ${unifiedCte}
    SELECT
      u.id, u.sprint, u.folder, u.spec_id, u.spec_key, u.spec_title, u.run_id, u.execution_id,
      u.label, u.file_name, u.relative_path, u.ext, u.mime_type, u.size_bytes, u.is_bug,
      u.raw_url, u.origin
    FROM unified_evidences u
    ${where}
    ORDER BY u.is_bug DESC, u.sort_ts DESC, u.sprint ASC, u.file_name ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, filters.limit, filters.offset) as UnifiedEvidenceRow[];

  const evidence = rows.map((ev) => {
    const ext = ev.ext || path.posix.extname(ev.file_name || '').toLowerCase();
    const mediaUrl =
      ev.origin === 'live-execution' && ev.execution_id
        ? signArtifactUrl({
            execution_id: ev.execution_id,
            filename: ev.file_name,
            url: ev.raw_url || `/api/artifacts/${ev.execution_id}/${ev.file_name}`,
          }).url
        : buildMediaUrl(ev.relative_path);
    const type = ev.is_bug
      ? 'bug'
      : ev.mime_type.startsWith('video/')
        ? 'video'
        : ev.mime_type.startsWith('image/')
          ? 'screenshot'
          : 'report';

    return {
      id: ev.id,
      sprint: ev.sprint,
      folder: ev.folder,
      spec_id: ev.spec_id,
      spec_key: ev.spec_key,
      spec_title: ev.spec_title || ev.folder.replace(/_/g, ' '),
      run_id: ev.run_id,
      execution_id: ev.execution_id,
      label: ev.label,
      fileName: ev.file_name,
      relativePath: ev.relative_path,
      ext,
      mimeType: ev.mime_type,
      sizeBytes: ev.size_bytes,
      isBug: Boolean(ev.is_bug),
      type,
      mediaUrl,
    };
  });

  return { evidence, total };
}

export function listQaHubComponents(db: Database.Database) {
  const projectId = getEssenceProjectId(db);
  if (!projectId) return [];

  const rows = db
    .prepare('SELECT id, name, description, steps, updated_at FROM step_library WHERE project_id = ? ORDER BY name ASC')
    .all(projectId) as ComponentRow[];

  return rows.map((row) => {
    const steps = parseJSON<Array<{ params?: { category?: string; sourcePath?: string; exports?: unknown[] } }>>(row.steps, []);
    const firstParams = steps[0]?.params || {};
    return {
      id: row.id,
      name: row.name,
      category: firstParams.category || 'component',
      filePath: firstParams.sourcePath || '',
      description: row.description || '',
      exports: Array.isArray(firstParams.exports) ? firstParams.exports : [],
      steps,
      updatedAt: row.updated_at,
    };
  });
}

export function listQaHubDocs(
  db: Database.Database,
  filters: { category?: string; sprint?: string; search?: string; withContent: boolean; limit: number; offset: number },
) {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.category && ['design', 'doc'].includes(filters.category)) {
    conditions.push('category = ?');
    params.push(filters.category);
  }
  if (filters.sprint && filters.sprint !== 'all') {
    conditions.push('sprint = ?');
    params.push(filters.sprint);
  }
  if (filters.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    conditions.push('(title LIKE ? OR relative_path LIKE ?)');
    params.push(q, q);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const total = (db.prepare(`SELECT COUNT(*) AS n FROM qa_hub_docs ${where}`).get(...params) as CountRow | undefined)?.n ?? 0;
  const rows = db
    .prepare(
      `
    SELECT id, category, sprint, relative_path, title, ${filters.withContent ? 'content,' : ''} size_bytes, updated_at
    FROM qa_hub_docs
    ${where}
    ORDER BY category ASC, relative_path ASC
    LIMIT ? OFFSET ?
  `,
    )
    .all(...params, filters.limit, filters.offset) as QaDocRow[];

  return {
    docs: rows.map((d) => ({
      id: d.id,
      category: d.category,
      sprint: d.sprint,
      relativePath: d.relative_path,
      title: d.title,
      sizeBytes: d.size_bytes,
      ...(filters.withContent ? { content: d.content } : {}),
      updatedAt: d.updated_at,
    })),
    total,
  };
}

export function getQaHubDocById(db: Database.Database, id: string) {
  const row = db.prepare('SELECT * FROM qa_hub_docs WHERE id = ?').get(id) as QaDocRow | undefined;
  if (!row) return null;
  return {
    id: row.id,
    category: row.category,
    sprint: row.sprint,
    relativePath: row.relative_path,
    title: row.title,
    sizeBytes: row.size_bytes,
    content: row.content,
    updatedAt: row.updated_at,
  };
}
