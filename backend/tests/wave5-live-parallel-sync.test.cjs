const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-wave5-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const qaSync = require('../dist/modules/qa-hub/qa-sync.service');
const { buildScenarioPlaywrightScript } = require('../dist/modules/qa-hub/qa-automation-base');
const { validateScriptContent } = require('../dist/modules/scripts/script-security');
const { CreateBatchSchema } = require('../dist/modules/execution-engine/batches.routes');
const { queryCache } = require('../dist/platform/query-cache');

const realQaPath = path.resolve(__dirname, '..', '..', '..', 'essence-qa-automation', 'qa-playwright');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Wave 5 RED/GREEN: syncQaWorkspace importResults=false skips static runs & evidences, creates scripts/plans for Essence, and cleans synthetic qa_replay runs', () => {
  const db = getDb();

  // Arrange: first run legacy sync with results so synthetic runs & static evidences exist
  const legacySync = qaSync.syncQaWorkspace(db, { workspacePath: realQaPath, importResults: true });
  assert.equal(legacySync.ok, true);
  assert.ok(legacySync.runs > 0, 'Precondition: legacy sync imported static runs');
  assert.ok(legacySync.evidences > 0, 'Precondition: legacy sync imported static evidences');

  // Act: run specs-only sync with importResults=false & resetImportedRuns=true
  const specsOnly = qaSync.syncQaWorkspace(db, {
    workspacePath: realQaPath,
    projectName: 'Essence',
    importResults: false,
    importEvidences: false,
    resetImportedRuns: true,
    refreshAutomationBase: true,
    syncScriptsAndPlans: true,
  });

  // Assert
  assert.equal(specsOnly.ok, true);
  assert.equal(specsOnly.runs, 0, 'importResults=false must not import static result.json runs');
  assert.equal(specsOnly.evidences, 0, 'importEvidences=false must not import static evidence files');
  assert.ok(specsOnly.specs >= 109, `Expected synced specs >= 109, got ${specsOnly.specs}`);

  const remainingRuns = db.prepare('SELECT COUNT(*) AS n FROM qa_hub_runs').get().n;
  assert.equal(remainingRuns, 0, 'resetImportedRuns=true must clear previous static qa_hub_runs');

  const remainingStaticEvidences = db.prepare('SELECT COUNT(*) AS n FROM qa_hub_evidences').get().n;
  assert.equal(remainingStaticEvidences, 0, 'importEvidences=false must clear static qa_hub_evidences');

  const remainingSyntheticExecs = db.prepare("SELECT COUNT(*) AS n FROM executions WHERE trigger_source = 'qa_replay' AND agent_id IS NULL").get().n;
  assert.equal(remainingSyntheticExecs, 0, 'resetImportedRuns=true must clear synthetic executions without real agent_id');

  const scriptsCount = db.prepare('SELECT COUNT(*) AS n FROM scripts WHERE project_id = ?').get(specsOnly.projectId).n;
  assert.equal(scriptsCount, specsOnly.specs, 'syncScriptsAndPlans=true must create one executable script per spec');

  const plansCount = db.prepare('SELECT COUNT(*) AS n FROM test_plans WHERE project_id = ?').get(specsOnly.projectId).n;
  assert.ok(plansCount >= specsOnly.sprints + 1, 'syncScriptsAndPlans=true must create sprint plans + full regression plan');

  // Check extracted metadata from .spec.mjs for one newly pulled spec
  const specRow = db.prepare("SELECT title, test_case_id FROM qa_hub_specs WHERE spec_key = 'chamados_dez_2026/33_go_dashboard_unificado_v1_1866'").get();
  assert.ok(specRow, 'Spec 33_go_dashboard_unificado_v1_1866 should be synced');
  assert.match(specRow.title, /Dashboard Unificado/i, 'Title should be extracted from .spec.mjs without .result.json');

  const tcRow = db.prepare('SELECT automation_base FROM test_cases WHERE id = ?').get(specRow.test_case_id);
  const autoBase = JSON.parse(tcRow.automation_base);
  assert.ok(Array.isArray(autoBase.checkpoints) && autoBase.checkpoints.length >= 2, 'Checkpoints must be extracted from .spec.mjs');
  const scriptSecurityCheck = validateScriptContent(autoBase.customScript || '');
  assert.equal(scriptSecurityCheck.valid, true, `Generated script must pass validateScriptContent: ${scriptSecurityCheck.message || ''}`);
});

test('Wave 5 RED/GREEN: resetProjectRuns=true removes previous live executions and batches of Essence project', () => {
  const db = getDb();
  const project = db.prepare("SELECT id FROM projects WHERE name IN ('Essence', 'Essence QA') LIMIT 1").get();
  assert.ok(project);
  const tc = db.prepare(`
    SELECT tc.id FROM test_cases tc
    JOIN suites s ON s.id = tc.suite_id
    WHERE s.project_id = ? LIMIT 1
  `).get(project.id);
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const oldExecId = randomUUID();
  db.prepare(`
    INSERT INTO executions (id, test_case_id, triggered_by, status, trigger_source, video_enabled, screenshot_enabled, browsers)
    VALUES (?, ?, ?, 'failed', 'manual', 0, 0, '["chromium"]')
  `).run(oldExecId, tc.id, admin.id);

  qaSync.syncQaWorkspace(db, {
    workspacePath: realQaPath,
    importResults: false,
    importEvidences: false,
    resetImportedRuns: true,
    resetProjectRuns: true,
  });

  const remaining = db.prepare('SELECT id FROM executions WHERE id = ?').get(oldExecId);
  assert.equal(remaining, undefined, 'resetProjectRuns=true must delete previous executions of Essence project');
});

test('Wave 5 RED/GREEN: PATCH /api/executions/:id/status and live exec_artifacts propagate into qa_hub_runs, summary, and qa-hub/evidence', async () => {
  const db = getDb();
  assert.equal(typeof qaSync.syncLiveExecutionToQaHub, 'function', 'syncLiveExecutionToQaHub must be exported');

  // Pick a synced Essence spec & test_case
  const specRow = db.prepare("SELECT id, spec_key, test_case_id FROM qa_hub_specs WHERE spec_key = 'chamados_dez_2026/33_go_dashboard_unificado_v1_1866'").get();
  assert.ok(specRow);

  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const agentId = randomUUID();
  db.prepare("INSERT INTO agents (id, name, token, token_hash, status, max_concurrent, active_slots, host_type) VALUES (?, 'bot-test-01', ?, ?, 'online', 4, 1, 'node')")
    .run(agentId, `tok-${agentId}`, `hash-${agentId}`);

  const execId = randomUUID();
  db.prepare(`
    INSERT INTO executions (id, test_case_id, agent_id, triggered_by, status, trigger_source, video_enabled, screenshot_enabled, browsers, started_at)
    VALUES (?, ?, ?, ?, 'running', 'manual', 1, 1, '["chromium"]', datetime('now'))
  `).run(execId, specRow.test_case_id, agentId, admin.id);

  db.prepare(`
    INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes)
    VALUES (?, ?, 'video', 'video_0_video.webm', ?, ?, 24576),
           (?, ?, 'screenshot', 'screenshot_1_step-1.png', ?, ?, 12288)
  `).run(
    randomUUID(), execId, `artifacts/exec_${execId}/video_0_video.webm`, `/api/artifacts/${execId}/video_0_video.webm`,
    randomUUID(), execId, `artifacts/exec_${execId}/screenshot_1_step-1.png`, `/api/artifacts/${execId}/screenshot_1_step-1.png`,
  );

  // Warm qa-hub cache to ensure terminal PATCH invalidates it
  queryCache.set('qa-hub:summary:test', { stale: true }, 60000);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.ADMIN_EMAIL || 'admin@gostate.dev', password: process.env.ADMIN_PASSWORD || 'admin123' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    const patchRes = await fetch(`${baseUrl}/api/executions/${execId}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: 'passed',
        duration_ms: 1420,
        logs: 'Live parallel run passed cleanly',
        steps: [
          { step_index: 0, name: 'CT01 — Carregar cenário QA', status: 'passed', duration_ms: 400 },
          { step_index: 1, name: 'CT02 — Validar API', status: 'passed', duration_ms: 210 },
        ],
        api_metrics: [
          { method: 'GET', endpoint: '/api/qa-fixtures/qa-scenario/demo/api', status: 200, durationMs: 42, contractOk: true },
        ],
      }),
    });
    assert.equal(patchRes.status, 200);

    // Cache should have been invalidated
    assert.equal(queryCache.get('qa-hub:summary:test'), undefined, 'qa-hub cache prefix should be invalidated on real finish');

    // qa_hub_runs should contain the real live execution
    const hubRun = db.prepare('SELECT * FROM qa_hub_runs WHERE execution_id = ?').get(execId);
    assert.ok(hubRun, 'Real finished execution must be recorded in qa_hub_runs');
    assert.equal(hubRun.spec_id, specRow.id);
    assert.equal(hubRun.status, 'APROVADO');
    assert.equal(hubRun.duration_ms, 1420);
    const diag = JSON.parse(hubRun.diagnostics_json);
    assert.equal(diag.liveParallel, true);
    assert.equal(diag.agentName, 'bot-test-01');

    // Summary and qa-hub/evidence API should expose live execution stats & artifacts
    const summaryRes = await fetch(`${baseUrl}/api/qa-hub/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(summaryRes.status, 200);
    const summary = await summaryRes.json();
    assert.equal(summary.counts.approved, 1);
    assert.equal(summary.counts.evidences, 2, 'Live video + screenshot should be counted in QA Hub summary');

    const evRes = await fetch(`${baseUrl}/api/qa-hub/evidence?type=video`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(evRes.status, 200);
    const evData = await evRes.json();
    assert.equal(evData.total, 1);
    assert.equal(evData.evidence[0].type, 'video');
    assert.match(evData.evidence[0].mediaUrl, /artifact_token=/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Wave 5 RED/GREEN: buildScenarioPlaywrightScript respects GOSTATE_BACKEND_ORIGIN for host vs container bots', () => {
  const script = buildScenarioPlaywrightScript({
    specKey: 'chamados_dez_2026/demo',
    sprint: 'chamados_dez_2026',
    targetMode: 'auto',
    baseUrl: 'http://backend:4000/api/qa-fixtures/qa-scenario/chamados_dez_2026%2Fdemo',
    liveUrl: 'http://host.docker.internal:4200',
    expectedOriginalStatus: 'APROVADO',
    expectedHttpStatus: 200,
    simulateRegression: false,
    simulateFix: false,
    maxApiLatencyMs: 3000,
    checkpoints: [{ name: 'CT01', expectedStatus: 'OK' }],
    variables: {},
  }, 'Demo Origin Script');

  assert.match(script, /GOSTATE_BACKEND_ORIGIN/, 'Generated script should dynamically resolve GOSTATE_BACKEND_ORIGIN for host bots');
  const vm = require('node:vm');
  new vm.Script(script);
});

test('Wave 5 RED/GREEN: CreateBatchSchema supports high parallel concurrency up to 100', () => {
  const parsed = CreateBatchSchema.safeParse({
    project_id: randomUUID(),
    label: 'Stress 32x',
    max_parallel: 32,
  });
  assert.equal(parsed.success, true, 'CreateBatchSchema must accept max_parallel=32');
  assert.equal(parsed.data.max_parallel, 32);

  const tooHigh = CreateBatchSchema.safeParse({
    project_id: randomUUID(),
    label: 'Too high',
    max_parallel: 101,
  });
  assert.equal(tooHigh.success, false);
});
