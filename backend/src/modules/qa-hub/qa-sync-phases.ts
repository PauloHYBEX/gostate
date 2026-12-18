import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import { buildDefaultAutomationBase, buildExecutableStepsFromAutomationBase } from './qa-automation-base';
import {
  extractApiMetrics,
  extractEvidenceSuffix,
  extractMarkdownTitle,
  extractMjsExports,
  extractSpecMetadataFromSource,
  getMimeType,
  ParsedResultFile,
} from './qa-workspace-scanner';

export function mapResultStatus(rawStatus: string | undefined): {
  execStatus: 'passed' | 'failed' | 'error';
  reviewStatus: 'approved' | 'approved_with_remarks' | 'rejected' | 'pending';
} {
  const normalized = (rawStatus || '').trim().toUpperCase();
  if (normalized === 'APROVADO') return { execStatus: 'passed', reviewStatus: 'approved' };
  if (normalized === 'APROVADO COM RESSALVAS') return { execStatus: 'passed', reviewStatus: 'approved_with_remarks' };
  if (normalized === 'REPROVADO') return { execStatus: 'failed', reviewStatus: 'rejected' };
  return { execStatus: 'error', reviewStatus: 'pending' };
}

export function mapStepStatus(raw: string | undefined): 'passed' | 'failed' | 'skipped' {
  const normalized = (raw || '').trim().toUpperCase();
  if (normalized === 'OK' || normalized === 'PASSED' || normalized === 'RESSALVA') return 'passed';
  if (normalized === 'FALHOU' || normalized === 'FAILED' || normalized === 'ERROR') return 'failed';
  return 'skipped';
}

export function resetQaRunsPhase(
  db: Database.Database,
  projectId: string,
  options: { resetImportedRuns: boolean; resetProjectRuns: boolean },
): void {
  if (options.resetImportedRuns) {
    db.prepare(
      `
      DELETE FROM qa_hub_runs
      WHERE spec_id IS NULL
         OR spec_id IN (SELECT id FROM qa_hub_specs WHERE project_id = ?)
    `,
    ).run(projectId);

    const syntheticRows = db
      .prepare(
        `
      SELECT e.id
      FROM executions e
      LEFT JOIN test_cases tc ON tc.id = e.test_case_id
      LEFT JOIN suites s ON s.id = tc.suite_id
      WHERE (s.project_id = ? OR e.test_case_id IS NULL)
        AND e.trigger_source = 'qa_replay'
        AND e.agent_id IS NULL
    `,
      )
      .all(projectId) as Array<{ id: string }>;

    for (const row of syntheticRows) {
      db.prepare('DELETE FROM exec_artifacts WHERE execution_id = ?').run(row.id);
      db.prepare('DELETE FROM exec_steps WHERE execution_id = ?').run(row.id);
      db.prepare('DELETE FROM executions WHERE id = ?').run(row.id);
    }
  }

  if (options.resetProjectRuns) {
    const projectExecs = db
      .prepare(
        `
      SELECT e.id
      FROM executions e
      LEFT JOIN test_cases tc ON tc.id = e.test_case_id
      LEFT JOIN suites s ON s.id = tc.suite_id
      LEFT JOIN execution_batches b ON b.id = e.batch_id
      WHERE s.project_id = ? OR b.project_id = ?
    `,
      )
      .all(projectId, projectId) as Array<{ id: string }>;

    for (const row of projectExecs) {
      db.prepare('DELETE FROM exec_artifacts WHERE execution_id = ?').run(row.id);
      db.prepare('DELETE FROM exec_steps WHERE execution_id = ?').run(row.id);
      db.prepare('DELETE FROM executions WHERE id = ?').run(row.id);
    }
    db.prepare('DELETE FROM execution_batches WHERE project_id = ?').run(projectId);
  }
}

export function ensureSprintSuites(
  db: Database.Database,
  projectId: string,
  sprintSet: Set<string>,
  deterministicUuid: (seed: string) => string,
): Map<string, string> {
  const suiteBySprint = new Map<string, string>();
  const existingSuites = db
    .prepare('SELECT id, name FROM suites WHERE project_id = ?')
    .all(projectId) as Array<{ id: string; name: string }>;
  for (const row of existingSuites) {
    suiteBySprint.set(row.name.replace(/\s+/g, '_'), row.id);
    suiteBySprint.set(row.name, row.id);
  }

  const sprintOrder = [
    'auditoria_prod_kanban',
    'merge_v1_20_0',
    'chamados_dez_2026',
    'sprint_03_11',
    'sprint_19_10',
    'sprint_21_09',
    'sprint_08_09',
    'sprint_24_08',
    'sprint_10_08',
  ];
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
      db.prepare(
        `
        INSERT OR IGNORE INTO suites (id, project_id, name, description, order_index)
        VALUES (?, ?, ?, ?, ?)
      `,
      ).run(suiteId, projectId, sprint.replace(/_/g, ' '), `Suite importada do sprint ${sprint}`, idx);
      const inserted = db
        .prepare('SELECT id FROM suites WHERE project_id = ? AND name = ?')
        .get(projectId, sprint.replace(/_/g, ' ')) as { id: string } | undefined;
      suiteBySprint.set(sprint, inserted?.id || suiteId);
    }
  });

  return suiteBySprint;
}

export function syncSpecsPhase(
  db: Database.Database,
  ctx: {
    sourcePath: string;
    projectId: string;
    ownerId: string;
    now: string;
    specFiles: string[];
    parsedResults: ParsedResultFile[];
    importResults: boolean;
    refreshAutomationBase: boolean;
    syncScriptsAndPlans?: boolean;
    suiteBySprint: Map<string, string>;
    deterministicUuid: (seed: string) => string;
  },
): {
  specIdByKey: Map<string, string>;
  tcIdBySpecKey: Map<string, string>;
  tcIdsBySprint: Map<string, string[]>;
} {
  const specIdByKey = new Map<string, string>();
  const tcIdBySpecKey = new Map<string, string>();
  const tcIdsBySprint = new Map<string, string[]>();

  for (const rel of ctx.specFiles) {
    const parts = rel.split('/');
    const sprint = parts[1] || 'geral';
    const baseName = path.posix.basename(rel).replace(/\.spec\.(?:mjs|cjs|js|ts)$/i, '');
    const specKey = `${sprint}/${baseName}`;
    const suiteId = ctx.suiteBySprint.get(sprint)!;
    const sourceCode = fs.readFileSync(path.join(ctx.sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');

    const matchedResult = ctx.importResults
      ? ctx.parsedResults.find((r) => r.sprint === sprint && (r.baseName === baseName || r.json.id === baseName))
      : undefined;
    const sourceMeta = extractSpecMetadataFromSource(sourceCode, baseName);
    const title = String(matchedResult?.json?.title || sourceMeta.title);
    const rawExtractedSteps =
      Array.isArray(matchedResult?.json?.steps) && matchedResult.json.steps.length > 0
        ? matchedResult.json.steps
        : sourceMeta.steps;
    const extractedSteps = rawExtractedSteps.map((st) => ({
      name: String((st as { name?: unknown }).name || ''),
      status: typeof (st as { status?: unknown }).status === 'string' ? (st as { status: string }).status : undefined,
      details: typeof (st as { details?: unknown }).details === 'string' ? (st as { details: string }).details : undefined,
    }));
    const defaultAutoBase = buildDefaultAutomationBase({
      specKey,
      sprint,
      title,
      originalStatus: matchedResult?.json?.status,
      steps: extractedSteps,
    });
    const executableSteps = buildExecutableStepsFromAutomationBase(defaultAutoBase, title);

    const existingTc = db
      .prepare(
        'SELECT tc.id, tc.steps, tc.automation_base FROM test_cases tc JOIN suites s ON s.id = tc.suite_id WHERE s.project_id = ? AND (tc.source_key = ? OR (tc.suite_id = ? AND tc.title = ?)) LIMIT 1',
      )
      .get(ctx.projectId, specKey, suiteId, title) as { id: string; steps?: string; automation_base?: string } | undefined;

    const tcId = existingTc?.id || ctx.deterministicUuid(`qa-tc:${specKey}`);
    const description = `Spec original: ${rel}\nSprint: ${sprint}`;
    const tags = JSON.stringify(['essence', sprint]);

    if (existingTc) {
      const hasLegacyOrEmptySteps =
        ctx.refreshAutomationBase ||
        !existingTc.steps ||
        existingTc.steps === '[]' ||
        existingTc.steps.includes('"type":"reference"') ||
        existingTc.steps.includes('"type": "reference"');
      const hasEmptyAutoBase =
        ctx.refreshAutomationBase || !existingTc.automation_base || existingTc.automation_base === '{}';
      db.prepare(
        `
        UPDATE test_cases
        SET title = ?,
            source_key = ?,
            tags = ?,
            status = 'active',
            steps = CASE WHEN ? = 1 THEN ? ELSE steps END,
            automation_base = CASE WHEN ? = 1 THEN ? ELSE automation_base END,
            updated_at = ?
        WHERE id = ?
      `,
      ).run(
        title,
        specKey,
        tags,
        hasLegacyOrEmptySteps ? 1 : 0,
        JSON.stringify(executableSteps),
        hasEmptyAutoBase ? 1 : 0,
        JSON.stringify(defaultAutoBase),
        ctx.now,
        tcId,
      );
    } else {
      db.prepare(
        `
        INSERT INTO test_cases (id, suite_id, title, description, steps, tags, priority, status, type, source_key, automation_base, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'medium', 'active', 'web', ?, ?, ?, ?, ?)
      `,
      ).run(
        tcId,
        suiteId,
        title,
        description,
        JSON.stringify(executableSteps),
        tags,
        specKey,
        JSON.stringify(defaultAutoBase),
        ctx.ownerId,
        ctx.now,
        ctx.now,
      );
    }

    const specId = ctx.deterministicUuid(`qa-spec:${specKey}`);
    db.prepare(
      `
      INSERT INTO qa_hub_specs (id, project_id, spec_key, sprint, title, source_path, test_case_id, source_code, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(spec_key) DO UPDATE SET
        project_id = excluded.project_id,
        sprint = excluded.sprint,
        title = excluded.title,
        source_path = excluded.source_path,
        test_case_id = excluded.test_case_id,
        source_code = excluded.source_code,
        updated_at = excluded.updated_at
    `,
    ).run(specId, ctx.projectId, specKey, sprint, title, rel, tcId, sourceCode, ctx.now);

    if (ctx.syncScriptsAndPlans) {
      const scriptId = ctx.deterministicUuid(`qa-script:${ctx.projectId}:${specKey}`);
      const scriptFilename = `${sprint}__${baseName}.spec.js`;
      const executableScript = `// Projeto: Essence | Origem: ${rel} | Sprint: ${sprint}\n${defaultAutoBase.customScript || ''}`;
      const existingScript = db
        .prepare('SELECT id FROM scripts WHERE id = ? OR (project_id = ? AND filename = ?) LIMIT 1')
        .get(scriptId, ctx.projectId, scriptFilename) as { id: string } | undefined;
      if (existingScript) {
        db.prepare('UPDATE scripts SET filename = ?, content = ?, updated_at = ? WHERE id = ?').run(
          scriptFilename,
          executableScript,
          ctx.now,
          existingScript.id,
        );
      } else {
        db.prepare(
          `
          INSERT INTO scripts (id, project_id, filename, content, framework, language, created_by, created_at, updated_at)
          VALUES (?, ?, ?, ?, 'playwright', 'js', ?, ?, ?)
        `,
        ).run(scriptId, ctx.projectId, scriptFilename, executableScript, ctx.ownerId, ctx.now, ctx.now);
      }
    }

    specIdByKey.set(specKey, specId);
    tcIdBySpecKey.set(specKey, tcId);
    const list = tcIdsBySprint.get(sprint) || [];
    list.push(tcId);
    tcIdsBySprint.set(sprint, list);
  }

  return { specIdByKey, tcIdBySpecKey, tcIdsBySprint };
}

export function syncEssencePlansAndEnvPhase(
  db: Database.Database,
  ctx: {
    projectId: string;
    ownerId: string;
    now: string;
    tcIdsBySprint: Map<string, string[]>;
    deterministicUuid: (seed: string) => string;
  },
): void {
  const defaultEnvName = 'Essence — Execução Integrada';
  const existingEnv = db
    .prepare('SELECT id FROM environments WHERE project_id = ? AND name = ? LIMIT 1')
    .get(ctx.projectId, defaultEnvName) as { id: string } | undefined;
  const envVariables = JSON.stringify([
    { key: 'BASE_URL', value: 'http://backend:4000/api/qa-fixtures/app', secret: false },
    { key: 'QA_WORKSPACE_REPO', value: 'essence-qa-automation', secret: false },
  ]);
  if (!existingEnv) {
    db.prepare(
      `
      INSERT INTO environments (id, project_id, name, variables, created_by, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `,
    ).run(
      ctx.deterministicUuid(`qa-env:${ctx.projectId}:default`),
      ctx.projectId,
      defaultEnvName,
      envVariables,
      ctx.ownerId,
      ctx.now,
      ctx.now,
    );
  }

  const upsertPlan = (planSeed: string, name: string, description: string, tcIds: string[], maxParallel: number) => {
    if (tcIds.length === 0) return;
    const planId = ctx.deterministicUuid(planSeed);
    const existing = db
      .prepare('SELECT id FROM test_plans WHERE id = ? OR (project_id = ? AND name = ?) LIMIT 1')
      .get(planId, ctx.projectId, name) as { id: string } | undefined;
    if (existing) {
      db.prepare(
        'UPDATE test_plans SET description = ?, test_case_ids = ?, max_parallel = ?, updated_at = ? WHERE id = ?',
      ).run(description, JSON.stringify(tcIds), maxParallel, ctx.now, existing.id);
    } else {
      db.prepare(
        `
        INSERT INTO test_plans (id, project_id, name, description, test_case_ids, max_parallel, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(planId, ctx.projectId, name, description, JSON.stringify(tcIds), maxParallel, ctx.ownerId, ctx.now, ctx.now);
    }
  };

  const allTcIds: string[] = [];
  for (const [sprint, tcIds] of ctx.tcIdsBySprint.entries()) {
    allTcIds.push(...tcIds);
    upsertPlan(
      `qa-plan:${ctx.projectId}:${sprint}`,
      `Sprint · ${sprint.replace(/_/g, ' ')}`,
      `Plano completo da suíte ${sprint} (${tcIds.length} cenários)`,
      tcIds,
      Math.min(6, Math.max(1, tcIds.length)),
    );
  }

  upsertPlan(
    `qa-plan:${ctx.projectId}:all`,
    'Essence — Regressão Completa',
    `Regressão completa com todos os ${allTcIds.length} cenários importados de essence-qa-automation`,
    allTcIds,
    6,
  );
}

export function syncRunsPhase(
  db: Database.Database,
  ctx: {
    ownerId: string;
    now: string;
    parsedResults: ParsedResultFile[];
    specIdByKey: Map<string, string>;
    tcIdBySpecKey: Map<string, string>;
    deterministicUuid: (seed: string) => string;
  },
) {
  const evidenceLabelByRelPath = new Map<
    string,
    { label: string; runId: string; specId: string | null; execId: string }
  >();
  const runIdByKey = new Map<string, string>();
  const execIdByRunKey = new Map<string, string>();
  const execIdByRunId = new Map<string, string>();

  for (const item of ctx.parsedResults) {
    const { sprint, baseName, runKey, json } = item;
    const baseVariantKey = `${sprint}/${baseName.replace(/_(mobile|simulado|desktop)$/i, '')}`;
    const idKey = json.id ? `${sprint}/${String(json.id)}` : '';
    const matchedSpecKey = ctx.specIdByKey.has(runKey)
      ? runKey
      : idKey && ctx.specIdByKey.has(idKey)
        ? idKey
        : ctx.specIdByKey.has(baseVariantKey)
          ? baseVariantKey
          : null;

    const specId = matchedSpecKey ? ctx.specIdByKey.get(matchedSpecKey)! : null;
    const testCaseId = matchedSpecKey ? ctx.tcIdBySpecKey.get(matchedSpecKey)! : null;
    const runId = ctx.deterministicUuid(`qa-run:${runKey}`);
    const execId = ctx.deterministicUuid(`qa-exec:${runKey}`);

    runIdByKey.set(runKey, runId);
    execIdByRunKey.set(runKey, execId);
    execIdByRunId.set(runId, execId);

    const { execStatus, reviewStatus } = mapResultStatus(json.status);
    const apiMetrics = extractApiMetrics(json);
    const steps = Array.isArray(json.steps) ? json.steps : [];
    const startedAt = json.startedAt || json.finishedAt || ctx.now;
    const finishedAt = json.finishedAt || json.startedAt || ctx.now;
    const durationMs =
      typeof json.durationMs === 'number'
        ? Math.round(json.durationMs)
        : startedAt && finishedAt
          ? Math.max(0, new Date(finishedAt).getTime() - new Date(startedAt).getTime())
          : null;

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
      db.prepare(
        `
        UPDATE executions
        SET test_case_id = ?, status = ?, trigger_source = 'qa_replay',
            started_at = ?, finished_at = ?, duration_ms = ?,
            api_metrics = ?, quality_review_status = COALESCE(quality_review_status, ?),
            source_meta = ?
        WHERE id = ?
      `,
      ).run(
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
      db.prepare(
        `
        INSERT INTO executions (
          id, test_case_id, triggered_by, status, trigger_source,
          started_at, finished_at, duration_ms, video_enabled, screenshot_enabled,
          browsers, api_metrics, quality_review_status, source_meta, created_at
        ) VALUES (?, ?, ?, ?, 'qa_replay', ?, ?, ?, 0, 1, '["chromium"]', ?, ?, ?, ?)
      `,
      ).run(
        execId,
        testCaseId,
        ctx.ownerId,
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
    const insertStep = db.prepare(
      `
      INSERT INTO exec_steps (id, execution_id, step_index, name, type, status, error_message)
      VALUES (?, ?, ?, ?, 'action', ?, ?)
    `,
    );
    steps.forEach((rawStep, idx) => {
      const s = (rawStep || {}) as { status?: string; name?: string; details?: string };
      const mappedStatus = mapStepStatus(s.status);
      const prefix = String(s.status || '').toUpperCase() === 'RESSALVA' ? '[RESSALVA] ' : '';
      insertStep.run(
        `${execId}_step_${idx}`,
        execId,
        idx,
        String(s.name || `Passo ${idx + 1}`),
        mappedStatus,
        s.details ? `${prefix}${String(s.details)}` : prefix ? prefix.trim() : null,
      );
    });

    const knownKeys = new Set([
      'id',
      'testId',
      'title',
      'sprint',
      'frontBranch',
      'backBranch',
      'frontCommit',
      'backCommit',
      'status',
      'startedAt',
      'finishedAt',
      'durationMs',
      'steps',
      'evidences',
      'diagnostics',
      'apiMetrics',
    ]);
    const extra: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(json)) {
      if (!knownKeys.has(k)) extra[k] = v;
    }

    db.prepare(
      `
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
    `,
    ).run(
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
      ctx.now,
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
            execId,
          });
        }
      }
    }
  }

  return { evidenceLabelByRelPath, runIdByKey, execIdByRunKey, execIdByRunId };
}

export function syncEvidencesAndDocsPhase(
  db: Database.Database,
  ctx: {
    sourcePath: string;
    projectId: string;
    ownerId: string;
    now: string;
    importEvidences: boolean;
    evidenceFiles: string[];
    designFiles: string[];
    docFiles: string[];
    componentFiles: string[];
    sprintSet: Set<string>;
    specIdByKey: Map<string, string>;
    evidenceLabelByRelPath: Map<string, { label: string; runId: string; specId: string | null; execId: string }>;
    runIdByKey: Map<string, string>;
    execIdByRunKey: Map<string, string>;
    execIdByRunId: Map<string, string>;
    deterministicUuid: (seed: string) => string;
  },
): void {
  if (!ctx.importEvidences) {
    db.prepare('DELETE FROM qa_hub_evidences').run();
    db.prepare("DELETE FROM exec_artifacts WHERE url LIKE '/api/qa-hub/media/%'").run();
  } else {
    const existingEvidencePaths = new Set(ctx.evidenceFiles);
    for (const rel of ctx.evidenceFiles) {
      const parts = rel.split('/');
      const sprint = parts[1] || 'geral';
      const folder = parts[2] || 'geral';
      const fileName = parts[parts.length - 1];
      const ext = path.posix.extname(fileName).toLowerCase();
      const mimeType = getMimeType(ext);
      const stat = fs.statSync(path.join(ctx.sourcePath, rel));

      const matchedFromJson = ctx.evidenceLabelByRelPath.get(rel.toLowerCase());
      const folderBase = folder.replace(/_(mobile|simulado|desktop)(_desktop)?$/i, '');
      const inferredRunKey = ctx.runIdByKey.has(`${sprint}/${folder}`)
        ? `${sprint}/${folder}`
        : ctx.runIdByKey.has(`${sprint}/${folderBase}`)
          ? `${sprint}/${folderBase}`
          : null;
      const inferredSpecKey = ctx.specIdByKey.has(`${sprint}/${folder}`)
        ? `${sprint}/${folder}`
        : ctx.specIdByKey.has(`${sprint}/${folderBase}`)
          ? `${sprint}/${folderBase}`
          : null;

      const specId = matchedFromJson?.specId || (inferredSpecKey ? ctx.specIdByKey.get(inferredSpecKey)! : null);
      const runId = matchedFromJson?.runId || (inferredRunKey ? ctx.runIdByKey.get(inferredRunKey)! : null);
      const label = matchedFromJson?.label || fileName.replace(ext, '').replace(/[_-]+/g, ' ');
      const isBug = /\(bug\)|_bug|bug_|erro_inesperado|falha/i.test(`${fileName} ${label}`) ? 1 : 0;
      const evId = ctx.deterministicUuid(`qa-ev:${rel}`);

      db.prepare(
        `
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
      `,
      ).run(evId, specId, runId, sprint, folder, label, fileName, rel, ext, mimeType, stat.size, isBug, ctx.now);

      const execId =
        matchedFromJson?.execId ||
        (matchedFromJson?.runId ? ctx.execIdByRunId.get(matchedFromJson.runId) : null) ||
        (inferredRunKey ? ctx.execIdByRunKey.get(inferredRunKey) : null);

      const artifactType = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext)
        ? 'screenshot'
        : ['.mp4', '.webm'].includes(ext)
          ? 'video'
          : ext === '.html'
            ? 'html_report'
            : ext === '.json'
              ? 'json_report'
              : null;

      if (execId && artifactType) {
        const mediaUrl = `/api/qa-hub/media/${rel.split('/').map(encodeURIComponent).join('/')}`;
        db.prepare(
          `
          INSERT OR IGNORE INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes)
          VALUES (?, ?, ?, ?, ?, ?, ?)
        `,
        ).run(evId, execId, artifactType, fileName, rel, mediaUrl, stat.size);
      }
    }

    const storedEvidences = db
      .prepare('SELECT id, relative_path FROM qa_hub_evidences')
      .all() as Array<{ id: string; relative_path: string }>;
    for (const row of storedEvidences) {
      if (!existingEvidencePaths.has(row.relative_path)) {
        db.prepare('DELETE FROM qa_hub_evidences WHERE id = ?').run(row.id);
      }
    }
  }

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

  for (const rel of ctx.designFiles) {
    const content = fs.readFileSync(path.join(ctx.sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
    const base = path.posix.basename(rel, '.md');
    const sprint = Array.from(ctx.sprintSet).find((s) => rel.includes(s)) || null;
    upsertDoc.run(
      ctx.deterministicUuid(`qa-doc:${rel}`),
      'design',
      sprint,
      rel,
      extractMarkdownTitle(content, base),
      content,
      Buffer.byteLength(content, 'utf8'),
      ctx.now,
    );
  }

  for (const rel of ctx.docFiles) {
    const content = fs.readFileSync(path.join(ctx.sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
    const parts = rel.split('/');
    const base = path.posix.basename(rel, '.md');
    const sprint = ctx.sprintSet.has(parts[1]) ? parts[1] : null;
    upsertDoc.run(
      ctx.deterministicUuid(`qa-doc:${rel}`),
      'doc',
      sprint,
      rel,
      extractMarkdownTitle(content, base),
      content,
      Buffer.byteLength(content, 'utf8'),
      ctx.now,
    );
  }

  for (const rel of ctx.componentFiles) {
    const category = rel.split('/')[0];
    const fileName = path.posix.basename(rel);
    const content = fs.readFileSync(path.join(ctx.sourcePath, rel), 'utf8').replace(/^\uFEFF/, '');
    const exportsList = extractMjsExports(content);
    const libName = `[${category}] ${fileName}`;
    const description = exportsList.length ? `Módulo QA (${rel}) — exports: ${exportsList.join(', ')}` : `Módulo QA (${rel})`;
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

    const existingLib = db
      .prepare('SELECT id FROM step_library WHERE project_id = ? AND name = ?')
      .get(ctx.projectId, libName) as { id: string } | undefined;
    if (existingLib) {
      db.prepare('UPDATE step_library SET description = ?, steps = ?, updated_at = ? WHERE id = ?').run(
        description,
        stepsPayload,
        ctx.now,
        existingLib.id,
      );
    } else {
      db.prepare(
        `
        INSERT INTO step_library (id, project_id, name, description, steps, created_by, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `,
      ).run(ctx.deterministicUuid(`qa-comp:${rel}`), ctx.projectId, libName, description, stepsPayload, ctx.ownerId, ctx.now, ctx.now);
    }
  }
}
