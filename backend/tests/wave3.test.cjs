const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-wave3-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { validateTestCaseQuality } = require('../dist/modules/qa-authoring/application/case-validator.service');
const { extractSelectorsFromHtml, validateInspectionTargetUrl } = require('../dist/modules/qa-authoring/application/selector-inspector.service');
const { DockerEngineClient } = require('../dist/modules/container-runtime/docker-engine.client');
const {
  spawnEphemeralExecution,
  scheduleEphemeralDestroyWithVideoFlush,
  notifyVideoUploadedForExecution,
} = require('../dist/modules/container-runtime/ephemeral-orchestrator');
const { getRateLimitTelemetry } = require('../dist/platform/rate-limits');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Wave 3: selector inspector, case validator, AI config/validate, essence routines, and rate limits', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const projectId = randomUUID();
  const suiteId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'Wave3 Project', admin.id);
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteId, projectId, 'Wave3 Suite');

  // Unit check: SSRF metadata block + HTML selector scoring
  const metaCheck = await validateInspectionTargetUrl('http://169.254.169.254/latest/meta-data');
  assert.equal(metaCheck.valid, false);
  const localCheck = await validateInspectionTargetUrl('http://127.0.0.1:4000/api/qa-fixtures/app');
  assert.equal(localCheck.valid, true);

  const htmlSample = `<title>Demo</title><button data-testid="save-btn">Salvar</button><input id="email" placeholder="E-mail" />`;
  const parsed = extractSelectorsFromHtml(htmlSample, '#email');
  assert.equal(parsed.title, 'Demo');
  assert.equal(parsed.selectors[0].strategy, 'data-testid');
  assert.equal(parsed.selectors[0].score, 98);
  assert.equal(parsed.customMatchCount, 1);

  // Unit check: deterministic case validator
  const weak = validateTestCaseQuality({
    title: 'X',
    steps: [
      { type: 'click', params: { selector: 'div > div > div > button:nth-child(2)' } },
      { type: 'wait_ms', params: { ms: '500' } },
    ],
  });
  assert.equal(weak.valid, false);
  assert.ok(weak.issues.some((i) => i.id.startsWith('weak_selector')));
  assert.ok(weak.issues.some((i) => i.id === 'hardcoded_sleep'));
  assert.ok(weak.issues.some((i) => i.id === 'missing_assertions'));
  assert.ok(weak.autoFixes.length >= 2);

  const strong = validateTestCaseQuality({
    title: 'Validar login no portal',
    steps: [
      { type: 'goto', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
      { type: 'click', params: { selector: '[data-testid="login-btn"]' } },
      { type: 'expect_visible', params: { selector: '#status-message' } },
    ],
  });
  assert.equal(strong.valid, true);
  assert.equal(strong.grade, 'A');

  // Rate limit defaults
  const rl = getRateLimitTelemetry();
  assert.equal(rl.read_max_1m, 600);
  assert.equal(rl.heavy_mutation_max_1m, 120);
  assert.equal(rl.auth_max_15m, 10);

  // HTTP API verification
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

    // 1. Inspect selectors against live /api/qa-fixtures/app
    const inspectRes = await fetch(`${baseUrl}/api/qa-authoring/inspect-selectors`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: `${baseUrl}/api/qa-fixtures/app`, customSelector: '#login-btn' }),
    });
    assert.equal(inspectRes.status, 200);
    const inspectBody = await inspectRes.json();
    assert.equal(inspectBody.source, 'http_fallback');
    assert.ok(inspectBody.selectors.length >= 3);
    assert.equal(inspectBody.customMatchCount, 1);

    // 2. Validate case endpoint
    const valRes = await fetch(`${baseUrl}/api/qa-authoring/validate-case`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Teste syntax error', script: 'const x = (' }),
    });
    assert.equal(valRes.status, 200);
    const valBody = await valRes.json();
    assert.equal(valBody.valid, false);
    assert.ok(valBody.issues.some((i) => i.id === 'script_syntax_error'));

    // 3. AI config GET/PUT/test + masking + ai-validate fallback
    const putAiRes = await fetch(`${baseUrl}/api/qa-authoring/ai-config`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        enabled: true,
        provider: 'openai',
        model: 'gpt-4o-mini',
        baseUrl: 'http://127.0.0.1:1',
        ai_api_key: 'sk-test-secret-123456',
      }),
    });
    assert.equal(putAiRes.status, 200);
    const putAi = await putAiRes.json();
    assert.equal(putAi.config.hasApiKey, true);
    assert.equal(putAi.config.maskedApiKey, 'sk-t****3456');
    assert.equal('apiKey' in putAi.config, false);

    const testAiRes = await fetch(`${baseUrl}/api/qa-authoring/ai-config/test`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider: 'local-heuristic' }),
    });
    assert.equal(testAiRes.status, 200);
    assert.equal((await testAiRes.json()).ok, true);

    const aiValidateRes = await fetch(`${baseUrl}/api/qa-authoring/ai-validate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Fluxo de Pedidos',
        steps: strong.checks.length ? [
          { type: 'goto', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
          { type: 'expect_visible', params: { selector: '#orders-table' } },
        ] : [],
      }),
    });
    assert.equal(aiValidateRes.status, 200);
    const aiValBody = await aiValidateRes.json();
    assert.equal(aiValBody.fallbackUsed, true);
    assert.equal(aiValBody.providerUsed, 'local-heuristic');
    assert.equal(aiValBody.valid, true);

    // Overview surfaces masked ai_config
    const ovRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.ai_config.hasApiKey, true);
    assert.equal(ov.ai_config.maskedApiKey, 'sk-t****3456');

    // 4. Essence routines catalog + generation + save
    const routinesRes = await fetch(`${baseUrl}/api/qa-authoring/essence-routines`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(routinesRes.status, 200);
    const { routines } = await routinesRes.json();
    assert.equal(routines.length, 6);

    const genRes = await fetch(`${baseUrl}/api/qa-authoring/from-essence-routine`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ routineId: 'essence-pedidos-2127', suiteId, save: true }),
    });
    assert.equal(genRes.status, 201);
    const genBody = await genRes.json();
    assert.ok(genBody.test_case.id);
    assert.match(genBody.gherkin, /Funcionalidade:/);
    assert.match(genBody.script, /@playwright\/test/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Wave 3: ephemeral container persists ephemeral_name and flushes video before destroy', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const dockerCalls = [];
  const mockDocker = http.createServer((req, res) => {
    dockerCalls.push({ method: req.method, url: req.url });
    if (req.url === '/version') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ Version: '26.1.0-mock' }));
      return;
    }
    if (req.url.startsWith('/containers/create')) {
      res.writeHead(201, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ Id: 'mock-eph-video-1' }));
      return;
    }
    if (req.method === 'POST' && req.url.endsWith('/start')) {
      res.writeHead(204);
      res.end();
      return;
    }
    if (req.method === 'DELETE' && req.url.startsWith('/containers/')) {
      res.writeHead(204);
      res.end();
      return;
    }
    res.writeHead(404);
    res.end();
  });

  await new Promise((resolve) => mockDocker.listen(0, '127.0.0.1', resolve));
  const dockerPort = mockDocker.address().port;
  const mockClient = new DockerEngineClient({ host: '127.0.0.1', port: dockerPort, display: `tcp://127.0.0.1:${dockerPort}` });

  try {
    const execId = randomUUID();
    db.prepare(`
      INSERT INTO executions (id, triggered_by, status, browsers, video_enabled, execution_mode)
      VALUES (?, ?, 'queued', '["chromium"]', 1, 'ephemeral')
    `).run(execId, admin.id);

    const spawned = await spawnEphemeralExecution(db, null, execId, { memory_mb: 512, ttl_seconds: 120 }, mockClient);
    assert.equal(spawned.ok, true);

    const execRow = db.prepare('SELECT source_meta FROM executions WHERE id = ?').get(execId);
    const meta = JSON.parse(execRow.source_meta);
    assert.ok(meta.ephemeral_name.startsWith('gostate-eph-'));

    // Start video-flush destroy and signal upload completion right after
    const destroyPromise = scheduleEphemeralDestroyWithVideoFlush(db, null, execId, 'exec_passed', 3000, mockClient);
    setTimeout(() => {
      db.prepare("INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes) VALUES (?, ?, 'video', 'video.webm', 'a/b', '/api/artifacts/x/video.webm', 1234)")
        .run(randomUUID(), execId);
      notifyVideoUploadedForExecution(execId);
    }, 50);

    const destroyed = await destroyPromise;
    assert.equal(destroyed.status, 'destroyed');
    assert.ok(dockerCalls.some((c) => c.method === 'DELETE' && c.url.includes('mock-eph-video-1')));
  } finally {
    await new Promise((resolve) => mockDocker.close(resolve));
  }
});
