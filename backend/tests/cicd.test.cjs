const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-cicd-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { resolveCorsOrigin } = require('../dist/platform/env-config');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('cicd trigger, token scopes, JUnit XML, public SVG badge, fixtures, and execution review work end-to-end', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();

  const projectId = randomUUID();
  const suiteId = randomUUID();
  const tcId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'CICD Project', admin.id);
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteId, projectId, 'Smoke');
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(
    tcId,
    suiteId,
    'Fixture Login Flow',
    JSON.stringify([{ type: 'goto', params: { url: 'http://localhost:4000/api/qa-fixtures/app' } }]),
    admin.id,
  );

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
    const { token: jwtToken } = await loginRes.json();

    // Create full CI token and read-only token
    const ciTokenRes = await fetch(`${baseUrl}/api/me/tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwtToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'github-ci', scopes: ['ci:trigger', 'read:reports'] }),
    });
    assert.equal(ciTokenRes.status, 201);
    const { raw_token: ciToken } = await ciTokenRes.json();

    const roTokenRes = await fetch(`${baseUrl}/api/me/tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${jwtToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'readonly-ci', scopes: ['read:reports'] }),
    });
    assert.equal(roTokenRes.status, 201);
    const { raw_token: roToken } = await roTokenRes.json();

    // Read-only token cannot trigger CI/CD
    const forbiddenRes = await fetch(`${baseUrl}/api/cicd/trigger`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${roToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ project_id: projectId, suite_id: suiteId }),
    });
    assert.equal(forbiddenRes.status, 403);

    // Valid CI token triggers batch (202)
    const triggerRes = await fetch(`${baseUrl}/api/cicd/trigger`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ciToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        project_id: projectId,
        suite_id: suiteId,
        max_parallel: 2,
        ci_provider: 'github',
        ci_branch: 'main',
        ci_commit: 'deadbeef',
      }),
    });
    assert.equal(triggerRes.status, 202);
    const triggered = await triggerRes.json();
    assert.ok(triggered.batchId);
    assert.equal(triggered.totalItems, 1);

    // Batch status + JUnit XML
    const batchStatusRes = await fetch(`${baseUrl}${triggered.statusUrl}`, {
      headers: { Authorization: `Bearer ${roToken}` },
    });
    assert.equal(batchStatusRes.status, 200);
    const batchStatus = await batchStatusRes.json();
    assert.equal(batchStatus.executions.length, 1);

    const execId = batchStatus.executions[0].id;
    db.prepare("UPDATE executions SET status = 'passed', duration_ms = 1250 WHERE id = ?").run(execId);

    const junitRes = await fetch(`${baseUrl}${triggered.junitUrl}`, {
      headers: { Authorization: `Bearer ${roToken}` },
    });
    assert.equal(junitRes.status, 200);
    assert.match(junitRes.headers.get('content-type') || '', /xml/);
    const xml = await junitRes.text();
    assert.match(xml, /<testsuites/);
    assert.match(xml, /Fixture Login Flow/);

    // Public SVG badge (no Authorization header)
    const badgeRes = await fetch(`${baseUrl}/api/cicd/badges/${projectId}.svg`);
    assert.equal(badgeRes.status, 200);
    assert.match(badgeRes.headers.get('content-type') || '', /image\/svg\+xml/);
    const svg = await badgeRes.text();
    assert.match(svg, /<svg/);

    // Public QA fixtures (no Authorization header)
    const fixtureApp = await fetch(`${baseUrl}/api/qa-fixtures/app`);
    assert.equal(fixtureApp.status, 200);
    const fixtureOrders = await fetch(`${baseUrl}/api/qa-fixtures/api/orders`);
    assert.equal(fixtureOrders.status, 200);
    assert.equal((await fixtureOrders.json()).total, 3);

    // Human quality review endpoint
    const reviewRes = await fetch(`${baseUrl}/api/executions/${execId}/review`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${jwtToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ quality_review_status: 'approved_with_remarks', quality_review_note: 'Latência OK' }),
    });
    assert.equal(reviewRes.status, 200);
    const reviewed = await reviewRes.json();
    assert.equal(reviewed.execution.quality_review_status, 'approved_with_remarks');
    assert.equal(reviewed.execution.quality_review_note, 'Latência OK');

    // Admin overview & settings
    const overviewRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${jwtToken}` },
    });
    assert.equal(overviewRes.status, 200);
    const overview = await overviewRes.json();
    assert.ok(overview.settings);
    assert.ok(overview.storage);

    // Multi-origin CORS helper (auto-pairs explicit loopback origins)
    assert.deepEqual(resolveCorsOrigin('http://localhost:5173, http://localhost:4001'), [
      'http://localhost:5173',
      'http://127.0.0.1:5173',
      'http://localhost:4001',
      'http://127.0.0.1:4001',
    ]);
    assert.equal(resolveCorsOrigin('*'), '*');

    // Deleting a project that has executions & batches succeeds without FK error
    const delRes = await fetch(`${baseUrl}/api/projects/${projectId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${jwtToken}` },
    });
    assert.equal(delRes.status, 200);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
