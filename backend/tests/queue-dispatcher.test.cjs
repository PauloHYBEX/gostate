const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-queue-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { drainExecutionQueue, recomputeAgentCapacity, syncBatchStatus } = require('../dist/modules/execution-engine/queue-dispatcher');
const { updatePlatformSettings } = require('../dist/platform/env-config');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createMockIo() {
  const events = [];
  return {
    events,
    emit(event, payload) {
      events.push({ room: null, event, payload });
    },
    to(room) {
      return {
        emit(event, payload) {
          events.push({ room, event, payload });
        },
      };
    },
  };
}

function seedFixtureData(db) {
  const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
  const projectId = randomUUID();
  const suiteId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'Queue Test Project', admin.id);
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteId, projectId, 'Queue Suite');

  const steps = JSON.stringify([
    { type: 'goto', params: { url: 'http://localhost:4000/api/qa-fixtures/app' } },
    { type: 'expect_visible', params: { selector: 'h1' } },
  ]);

  const tcId = randomUUID();
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(
    tcId, suiteId, 'Sample Fixture TC', steps, admin.id,
  );

  // Clear default local agent and insert deterministic test agents
  db.prepare('DELETE FROM agents').run();
  const agentA = randomUUID();
  const agentB = randomUUID();
  db.prepare(`
    INSERT INTO agents (id, name, token, token_hash, token_prefix, status, host_type, max_concurrent, active_slots, draining, capabilities, last_heartbeat)
    VALUES (?, ?, ?, ?, ?, 'online', 'docker', 3, 0, 0, ?, datetime('now'))
  `).run(agentA, 'agent-a', 'sha256:a', 'hash-a', 'pref-a', JSON.stringify({ browsers: ['chromium', 'firefox'], max_concurrent: 3 }));

  db.prepare(`
    INSERT INTO agents (id, name, token, token_hash, token_prefix, status, host_type, max_concurrent, active_slots, draining, capabilities, last_heartbeat)
    VALUES (?, ?, ?, ?, ?, 'online', 'docker', 3, 0, 0, ?, datetime('now', '-5 seconds'))
  `).run(agentB, 'agent-b', 'sha256:b', 'hash-b', 'pref-b', JSON.stringify({ browsers: ['chromium'], max_concurrent: 3 }));

  return { adminId: admin.id, projectId, suiteId, tcId, agentA, agentB };
}

test('multi-slot queue distributes by lowest load, respects max_parallel, draining, capabilities, and busy threshold', () => {
  const db = getDb();
  const io = createMockIo();
  const { adminId, projectId, suiteId, tcId, agentA, agentB } = seedFixtureData(db);
  updatePlatformSettings(db, { max_global_parallel: 10 });

  const batchId = randomUUID();
  db.prepare(`
    INSERT INTO execution_batches (id, project_id, suite_id, label, status, trigger_source, max_parallel, total_items, created_by)
    VALUES (?, ?, ?, 'Parallel Batch', 'queued', 'suite', 4, 5, ?)
  `).run(batchId, projectId, suiteId, adminId);

  const execIds = [];
  for (let i = 0; i < 5; i++) {
    const id = randomUUID();
    execIds.push(id);
    const browsers = i === 0 ? ['firefox'] : ['chromium'];
    db.prepare(`
      INSERT INTO executions (id, test_case_id, batch_id, trigger_source, triggered_by, status, browsers)
      VALUES (?, ?, ?, 'suite', ?, 'queued', ?)
    `).run(id, tcId, batchId, adminId, JSON.stringify(browsers));
  }

  const res = drainExecutionQueue(db, io);
  assert.equal(res.dispatched, 4, 'Should dispatch 4 items matching batch.max_parallel=4');

  const runningRows = db.prepare('SELECT id, agent_id, status FROM executions WHERE batch_id = ? ORDER BY rowid ASC').all(batchId);
  assert.equal(runningRows[0].status, 'running');
  assert.equal(runningRows[0].agent_id, agentA, 'Firefox execution must route to agentA');
  assert.equal(runningRows[4].status, 'queued', '5th item must wait in queue because batch.max_parallel=4');

  const stateA = db.prepare('SELECT status, active_slots FROM agents WHERE id = ?').get(agentA);
  const stateB = db.prepare('SELECT status, active_slots FROM agents WHERE id = ?').get(agentB);
  assert.equal(stateA.active_slots, 2);
  assert.equal(stateB.active_slots, 2);
  assert.equal(stateA.status, 'online', 'Agent with 2/3 slots must stay online');
  assert.equal(stateB.status, 'online', 'Agent with 2/3 slots must stay online');

  // Set agentB draining=1 and fill agentA to 3/3 by increasing batch max_parallel to 6
  db.prepare('UPDATE agents SET draining = 1 WHERE id = ?').run(agentB);
  db.prepare('UPDATE execution_batches SET max_parallel = 6 WHERE id = ?').run(batchId);
  const res2 = drainExecutionQueue(db, io);
  assert.equal(res2.dispatched, 1, '5th item should dispatch to non-draining agentA');

  const stateAAfter = db.prepare('SELECT status, active_slots FROM agents WHERE id = ?').get(agentA);
  assert.equal(stateAAfter.active_slots, 3);
  assert.equal(stateAAfter.status, 'busy', 'Agent at 3/3 slots must transition to busy');

  // Complete all executions and verify batch completion + capacity release
  db.prepare("UPDATE executions SET status = 'passed', finished_at = datetime('now') WHERE batch_id = ?").run(batchId);
  recomputeAgentCapacity(db, io, agentA);
  recomputeAgentCapacity(db, io, agentB);
  const batchAfter = syncBatchStatus(db, io, batchId);

  assert.equal(batchAfter.status, 'completed');
  assert.equal(batchAfter.passed_items, 5);
  assert.equal(batchAfter.failed_items, 0);
  assert.equal(db.prepare('SELECT status, active_slots FROM agents WHERE id = ?').get(agentA).status, 'online');
  assert.ok(io.events.some((e) => e.event === 'agent:capacity'));
  assert.ok(io.events.some((e) => e.event === 'batch:update'));
});
