const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-qahub-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { syncQaWorkspace, resolveQaWorkspacePath } = require('../dist/modules/qa-hub/qa-sync.service');
const { createApp } = require('../dist/app');

const realQaPath = path.resolve(__dirname, '..', '..', '..', 'essence-qa-automation', 'qa-playwright');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('qa-hub sync is idempotent and indexes all 7 sprints, 68 specs, 70 runs, 504 evidences, docs, and components', async () => {
  assert.equal(fs.existsSync(realQaPath), true, `Expected read-only QA path at ${realQaPath}`);

  const db = getDb();
  const detected = resolveQaWorkspacePath(db, realQaPath);
  assert.equal(detected, path.normalize(realQaPath));

  const first = syncQaWorkspace(db, { workspacePath: realQaPath });
  assert.equal(first.ok, true);
  assert.equal(first.sprints, 7);
  assert.equal(first.specs, 68);
  assert.equal(first.runs, 70);
  assert.equal(first.evidences, 504);
  assert.ok(first.docs >= 20);
  assert.ok(first.components >= 10);

  // Verify status mappings & api_metrics preservation
  const approvedRun = db.prepare("SELECT status, quality_review_status FROM executions WHERE trigger_source = 'qa_replay' AND quality_review_status = 'approved' LIMIT 1").get();
  assert.equal(approvedRun.status, 'passed');

  const remarksRun = db.prepare("SELECT status, quality_review_status FROM executions WHERE trigger_source = 'qa_replay' AND quality_review_status = 'approved_with_remarks' LIMIT 1").get();
  assert.equal(remarksRun.status, 'passed');

  const rejectedRun = db.prepare("SELECT status, quality_review_status FROM executions WHERE trigger_source = 'qa_replay' AND quality_review_status = 'rejected' LIMIT 1").get();
  assert.equal(rejectedRun.status, 'failed');

  const withMetrics = db.prepare("SELECT api_metrics FROM executions WHERE trigger_source = 'qa_replay' AND api_metrics != '[]' LIMIT 1").get();
  assert.ok(withMetrics);
  assert.ok(JSON.parse(withMetrics.api_metrics).length > 0);

  // Re-run sync to verify idempotency
  const second = syncQaWorkspace(db, { workspacePath: realQaPath });
  assert.equal(second.specs, 68);
  assert.equal(second.runs, 70);
  assert.equal(second.evidences, 504);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_hub_specs').get().n, 68);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_hub_runs').get().n, 70);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM qa_hub_evidences').get().n, 504);

  // Verify HTTP endpoints + signed media + traversal guard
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

    const summaryRes = await fetch(`${baseUrl}/api/qa-hub/summary`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(summaryRes.status, 200);
    const summary = await summaryRes.json();
    assert.equal(summary.counts.specs, 68);
    assert.equal(summary.counts.evidences, 504);

    const specsRes = await fetch(`${baseUrl}/api/qa-hub/specs?sprint=chamados_dez_2026`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(specsRes.status, 200);
    const specsData = await specsRes.json();
    assert.equal(specsData.specs.length, 11);

    const detailRes = await fetch(`${baseUrl}/api/qa-hub/specs/${specsData.specs[0].id}`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(detailRes.status, 200);
    const detail = await detailRes.json();
    assert.ok(detail.evidence.length > 0);
    assert.ok(detail.evidence[0].mediaUrl.includes('media_token='));

    // Signed media works WITHOUT Authorization header
    const mediaRes = await fetch(`${baseUrl}${detail.evidence[0].mediaUrl}`);
    assert.equal(mediaRes.status, 200);

    // Path traversal blocked
    const traversalRes = await fetch(`${baseUrl}/api/qa-hub/media/..%2F..%2Fpackage.json`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.ok([400, 404].includes(traversalRes.status));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
