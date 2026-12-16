const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');
const jwt = require('jsonwebtoken');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-wave4-socket-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { JWT_SECRET } = require('../dist/shared/middleware/auth');
const { initSocket } = require('../dist/realtime/gateway');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function parseEioPackets(raw) {
  return raw.split('\x1e').filter(Boolean);
}

async function openEioSession(baseUrl, token) {
  const hsRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`);
  assert.equal(hsRes.status, 200);
  const hsText = await hsRes.text();
  const hsJson = JSON.parse(hsText.slice(1));
  const sid = hsJson.sid;

  const connRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
    body: `40${JSON.stringify({ token })}`,
  });
  assert.equal(connRes.status, 200);

  const ackRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`);
  assert.equal(ackRes.status, 200);
  const ackText = await ackRes.text();
  assert.match(ackText, /^40\{/);

  return {
    sid,
    async emit(event, payload) {
      const res = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: `42${JSON.stringify([event, payload])}`,
      });
      assert.equal(res.status, 200);
    },
    async flushAndDrain(io, userId) {
      const marker = randomUUID();
      const getPromise = fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`);
      // Wait briefly for any in-flight handlers, then send a flush marker to the user's room so GET resolves cleanly
      await new Promise((r) => setTimeout(r, 40));
      io.to(`user:${userId}`).emit('test:flush', marker);
      const res = await getPromise;
      assert.equal(res.status, 200);
      const text = await res.text();
      const events = [];
      for (const pkt of parseEioPackets(text)) {
        if (pkt.startsWith('42')) {
          const parsed = JSON.parse(pkt.slice(2));
          if (parsed[0] !== 'test:flush') events.push(parsed);
        }
      }
      return events;
    },
  };
}

test('Wave 4: exec:watch respects includeScript, exec:unwatch stops delivery, and 5th room evicts 1st FIFO (max 4)', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id, email, name, role FROM users WHERE role = 'admin' LIMIT 1").get();
  const projectId = randomUUID();
  const suiteId = randomUUID();
  const tcId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'Wave4 Socket Project', admin.id);
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteId, projectId, 'Suite W4');
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(
    tcId,
    suiteId,
    'Live Watch Case',
    JSON.stringify([{ type: 'goto', params: { url: 'http://backend:4000/api/qa-fixtures/app' } }]),
    admin.id,
  );

  const execIds = [];
  for (let i = 0; i < 5; i++) {
    const id = randomUUID();
    execIds.push(id);
    db.prepare(`
      INSERT INTO executions (id, test_case_id, triggered_by, status, browsers)
      VALUES (?, ?, ?, 'running', '["chromium"]')
    `).run(id, tcId, admin.id);
  }

  const server = http.createServer();
  const io = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const token = jwt.sign({ id: admin.id, email: admin.email, name: admin.name, role: admin.role }, JWT_SECRET);

  try {
    const client = await openEioSession(baseUrl, token);

    // 1. exec:watch with includeScript: false joins room WITHOUT emitting exec:script
    await client.emit('exec:watch', { execId: execIds[0], includeScript: false });
    const eventsAfterNoScript = await client.flushAndDrain(io, admin.id);
    assert.equal(eventsAfterNoScript.some(([ev]) => ev === 'exec:script'), false);
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[0]}`)?.size, 1);

    // 2. exec:watch with default includeScript (legacy string payload) DOES emit exec:script
    await client.emit('exec:watch', execIds[1]);
    const eventsAfterScript = await client.flushAndDrain(io, admin.id);
    const scriptEv = eventsAfterScript.find(([ev]) => ev === 'exec:script');
    assert.ok(scriptEv, 'Expected exec:script when includeScript is omitted');
    assert.equal(scriptEv[1].execId, execIds[1]);

    // 3. Join rooms 3, 4, and 5 -> room 1 (execIds[0]) must be evicted FIFO (max 4 rooms)
    await client.emit('exec:watch', { execId: execIds[2], includeScript: false });
    await client.emit('exec:watch', { execId: execIds[3], includeScript: false });
    await client.emit('exec:watch', { execId: execIds[4], includeScript: false });
    await new Promise((r) => setTimeout(r, 40));

    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[0]}`)?.size ?? 0, 0, '1st room should be evicted on 5th watch');
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[1]}`)?.size, 1);
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[2]}`)?.size, 1);
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[3]}`)?.size, 1);
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[4]}`)?.size, 1);

    // 4. Live frame delivered to watched room, then stopped after exec:unwatch
    io.to(`exec:${execIds[4]}`).emit('exec:live', { execId: execIds[4], image: 'frame-1' });
    const liveBeforeUnwatch = await client.flushAndDrain(io, admin.id);
    assert.ok(liveBeforeUnwatch.some(([ev, d]) => ev === 'exec:live' && d.image === 'frame-1'));

    await client.emit('exec:unwatch', { execId: execIds[4] });
    await new Promise((r) => setTimeout(r, 40));
    assert.equal(io.sockets.adapter.rooms.get(`exec:${execIds[4]}`)?.size ?? 0, 0);

    io.to(`exec:${execIds[4]}`).emit('exec:live', { execId: execIds[4], image: 'frame-2-should-not-arrive' });
    const liveAfterUnwatch = await client.flushAndDrain(io, admin.id);
    assert.equal(liveAfterUnwatch.some(([ev, d]) => ev === 'exec:live' && d.image === 'frame-2-should-not-arrive'), false);
  } finally {
    try { io.close(); } catch {}
    await new Promise((resolve) => server.close(resolve));
  }
});
