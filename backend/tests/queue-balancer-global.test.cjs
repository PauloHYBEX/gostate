const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-balancer-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { getEnvConfig, getPlatformSettings, updatePlatformSettings } = require('../dist/platform/env-config');
const { selectAgentForExecution, resetLoadBalancerState } = require('../dist/modules/execution-engine/load-balancer');
const { countGlobalActiveExecutions, drainExecutionQueue } = require('../dist/modules/execution-engine/queue-dispatcher');
const { spawnEphemeralExecution } = require('../dist/modules/container-runtime/ephemeral-orchestrator');
const { DockerEngineClient } = require('../dist/modules/container-runtime/docker-engine.client');
const { runDueSchedules } = require('../dist/scheduler/cron-runner');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Migration v27 schema, default max_global_parallel=6, deterministic round-robin tie-break & global cap', async () => {
  const db = getDb();

  // 1. Verify v27 column & 5 new indices
  const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
  assert.ok(userCols.includes('token_version'));

  const indexNames = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all().map((r) => r.name);
  for (const idx of [
    'idx_executions_agent_status',
    'idx_executions_batch_status',
    'idx_ephemeral_containers_status_ttl',
    'idx_ephemeral_runs_state_created',
    'idx_qa_hub_runs_spec_updated',
  ]) {
    assert.ok(indexNames.includes(idx), `Missing index ${idx}`);
  }

  // 2. Default max_global_parallel is 6
  assert.equal(getEnvConfig().maxGlobalParallel, 6);
  assert.equal(getPlatformSettings(db).max_global_parallel, 6);

  // 3. Deterministic tie-break + round-robin across 3 tied Kiri bots
  resetLoadBalancerState();
  const bots = [
    { id: 'bot-3', name: 'gostate-bot-03', activeSlots: 0, maxConcurrent: 2, browsers: ['chromium'], lastHeartbeat: '2026-12-17T03:00:00Z' },
    { id: 'bot-1', name: 'gostate-agent-1', activeSlots: 0, maxConcurrent: 2, browsers: ['chromium'], lastHeartbeat: '2026-12-17T03:05:00Z' },
    { id: 'bot-2', name: 'gostate-bot-02', activeSlots: 0, maxConcurrent: 2, browsers: ['chromium'], lastHeartbeat: '2026-12-17T03:01:00Z' },
  ];
  // Sequential single executions when all bots are tied at 0/2 should rotate deterministically across all 3
  const picks = [
    selectAgentForExecution(bots, 'weighted_least_loaded').id,
    selectAgentForExecution(bots, 'weighted_least_loaded').id,
    selectAgentForExecution(bots, 'weighted_least_loaded').id,
  ];
  assert.deepEqual(picks, ['bot-1', 'bot-2', 'bot-3']);

  // 4. Seed 3 Kiri bots (max_concurrent=2 each => 6 total slots) and 8 queued executions
  db.prepare('DELETE FROM agents').run();
  for (const b of bots) {
    db.prepare(`
      INSERT INTO agents (id, name, token, token_hash, token_prefix, status, host_type, max_concurrent, active_slots, draining, capabilities, last_heartbeat)
      VALUES (?, ?, ?, ?, 'pref', 'online', 'kiri', 2, 0, 0, ?, ?)
    `).run(b.id, b.name, `sha256:${b.id}`, `hash-${b.id}`, JSON.stringify({ browsers: ['chromium'], max_concurrent: 2 }), b.lastHeartbeat);
  }

  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const projectId = randomUUID();
  const suiteId = randomUUID();
  const tcId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'Kiri Balancer Project', admin.id);
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteId, projectId, 'Kiri Suite');
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(
    tcId, suiteId, 'Kiri Case', JSON.stringify([{ type: 'goto', params: { url: 'http://backend:4000/api/qa-fixtures/app' } }]), admin.id,
  );

  resetLoadBalancerState();
  for (let i = 0; i < 8; i++) {
    db.prepare("INSERT INTO executions (id, test_case_id, triggered_by, status, browsers) VALUES (?, ?, ?, 'queued', '[\"chromium\"]')")
      .run(randomUUID(), tcId, admin.id);
  }

  const drain1 = drainExecutionQueue(db, null);
  assert.equal(drain1.dispatched, 6, 'Must dispatch exactly max_global_parallel=6 executions');
  assert.equal(countGlobalActiveExecutions(db), 6);

  const countsByBot = db.prepare(`
    SELECT agent_id, COUNT(*) AS n
    FROM executions
    WHERE status = 'running'
    GROUP BY agent_id
    ORDER BY agent_id ASC
  `).all();
  assert.deepEqual(countsByBot, [
    { agent_id: 'bot-1', n: 2 },
    { agent_id: 'bot-2', n: 2 },
    { agent_id: 'bot-3', n: 2 },
  ]);

  // 5. Ephemeral spawn respects global cap 6 and counts creating/running without double counting
  const queuedExecForEph = randomUUID();
  db.prepare("INSERT INTO executions (id, test_case_id, triggered_by, status, browsers, execution_mode) VALUES (?, ?, ?, 'queued', '[\"chromium\"]', 'ephemeral')")
    .run(queuedExecForEph, tcId, admin.id);
  const blockedEph = await spawnEphemeralExecution(db, null, queuedExecForEph, {});
  assert.equal(blockedEph.ok, false);
  assert.equal(blockedEph.capacityExceeded, true);

  // Free 1 standard slot -> globalActive = 5, then create 1 ephemeral in 'creating' -> globalActive = 6
  const oneRunning = db.prepare("SELECT id FROM executions WHERE status = 'running' LIMIT 1").get();
  db.prepare("UPDATE executions SET status = 'passed', finished_at = datetime('now') WHERE id = ?").run(oneRunning.id);
  assert.equal(countGlobalActiveExecutions(db), 5);

  const mockDocker = http.createServer((req, res) => {
    if (req.url === '/version') { res.writeHead(200); res.end(JSON.stringify({ Version: '26.1.0' })); return; }
    if (req.url.startsWith('/containers/create')) { res.writeHead(201); res.end(JSON.stringify({ Id: 'eph-cap-1' })); return; }
    if (req.method === 'POST' && req.url.endsWith('/start')) { res.writeHead(204); res.end(); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((resolve) => mockDocker.listen(0, '127.0.0.1', resolve));
  const dockerPort = mockDocker.address().port;
  const mockClient = new DockerEngineClient({ host: '127.0.0.1', port: dockerPort, display: `tcp://127.0.0.1:${dockerPort}` });

  try {
    const allowedEph = await spawnEphemeralExecution(db, null, queuedExecForEph, {}, mockClient);
    assert.equal(allowedEph.ok, true);
    assert.equal(countGlobalActiveExecutions(db), 6, '5 running + 1 ephemeral running = 6');

    // Also verify no double-count when ephemeral's execution transitions to 'running'
    db.prepare("UPDATE executions SET status = 'running' WHERE id = ?").run(queuedExecForEph);
    assert.equal(countGlobalActiveExecutions(db), 6, 'Must not double-count ephemeral execution that is already running');

    // Standard drain must dispatch 0 when globalActive === 6
    const drainBlocked = drainExecutionQueue(db, null);
    assert.equal(drainBlocked.dispatched, 0);

    // Rerun ephemeral endpoint returns 429 when global cap 6 is reached
    const app = createApp();
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
      const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: process.env.ADMIN_EMAIL || 'admin@gostate.dev', password: process.env.ADMIN_PASSWORD || 'admin123' }),
      });
      const { token } = await loginRes.json();

      const rerun429 = await fetch(`${baseUrl}/api/executions/${oneRunning.id}/rerun`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ execution_mode: 'ephemeral' }),
      });
      assert.equal(rerun429.status, 429);

      // 6. Verify cron-runner & test-plans retry do NOT bypass global cap 6
      db.prepare("UPDATE executions SET status = 'passed' WHERE status IN ('running', 'queued')").run();
      db.prepare("UPDATE ephemeral_containers SET status = 'destroyed'").run();
      // Mark 5 active slots manually and increase bot max_concurrent so raw bots have > 6 capacity
      db.prepare('UPDATE agents SET max_concurrent = 4').run();
      updatePlatformSettings(db, { max_global_parallel: 6 });

      for (let i = 0; i < 5; i++) {
        db.prepare("INSERT INTO executions (id, test_case_id, agent_id, triggered_by, status, browsers) VALUES (?, ?, 'bot-1', ?, 'running', '[\"chromium\"]')")
          .run(randomUUID(), tcId, admin.id);
      }
      assert.equal(countGlobalActiveExecutions(db), 5);

      // Cron schedule with 3 TCs should only dispatch 1 (5 + 1 = 6) and leave 2 queued!
      const planId = randomUUID();
      const tc2 = randomUUID();
      const tc3 = randomUUID();
      const validSteps = JSON.stringify([{ type: 'goto', params: { url: 'http://backend:4000/api/qa-fixtures/app' } }]);
      db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(tc2, suiteId, 'C2', validSteps, admin.id);
      db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(tc3, suiteId, 'C3', validSteps, admin.id);
      db.prepare('INSERT INTO test_plans (id, project_id, name, test_case_ids, max_parallel, created_by) VALUES (?, ?, ?, ?, 4, ?)').run(
        planId, projectId, 'Cron Plan', JSON.stringify([tcId, tc2, tc3]), admin.id,
      );
      db.prepare("INSERT INTO schedules (id, project_id, test_plan_id, cron, label, enabled, created_by) VALUES (?, ?, ?, '* * * * *', 'Every Min', 1, ?)").run(
        randomUUID(), projectId, planId, admin.id,
      );

      runDueSchedules(new Date());
      assert.equal(countGlobalActiveExecutions(db), 6, 'cron-runner must NOT bypass max_global_parallel=6');
      const queuedAfterCron = db.prepare("SELECT COUNT(*) AS n FROM executions WHERE test_plan_id = ? AND status = 'queued'").get(planId).n;
      assert.equal(queuedAfterCron, 2);

      // Mark 2 failed executions on the plan and verify test-plans/:id/runs/retry also respects max_global_parallel=6
      db.prepare("UPDATE executions SET status = 'failed' WHERE test_plan_id = ?").run(planId);
      assert.equal(countGlobalActiveExecutions(db), 5);

      const retryRes = await fetch(`${baseUrl}/api/test-plans/${planId}/runs/retry`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ browsers: ['chromium'] }),
      });
      assert.equal(retryRes.status, 201);
      assert.equal(countGlobalActiveExecutions(db), 6, 'test-plans retry must NOT bypass max_global_parallel=6');
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  } finally {
    await new Promise((resolve) => mockDocker.close(resolve));
  }
});
