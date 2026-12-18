const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-wave2-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { syncQaWorkspace } = require('../dist/modules/qa-hub/qa-sync.service');
const {
  DockerEngineClient,
  buildTarBuffer,
} = require('../dist/modules/container-runtime/docker-engine.client');
const {
  spawnEphemeralExecution,
  destroyEphemeralForExecution,
  reapExpiredEphemeralContainers,
} = require('../dist/modules/container-runtime/ephemeral-orchestrator');
const {
  validateCustomImageInput,
  buildSafeDockerfile,
  isManagedDockerContainer,
} = require('../dist/modules/container-runtime/containers.routes');
const {
  selectAgentForExecution,
  recordAgentOutcome,
  isAgentCircuitOpen,
  resetLoadBalancerState,
} = require('../dist/modules/execution-engine/load-balancer');
const { QueryCache } = require('../dist/platform/query-cache');
const { createSocketRateLimiter } = require('../dist/platform/rate-limits');

const realQaPath = path.resolve(__dirname, '..', '..', '..', 'essence-qa-automation', 'qa-playwright');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Wave 2: automation base, safe fixtures (no innerHTML), rerun, pulse, search, and rate-limit headers', async () => {
  const db = getDb();
  const syncRes = syncQaWorkspace(db, { workspacePath: realQaPath });
  assert.ok(syncRes.specs >= 68, `Expected >= 68 specs, got ${syncRes.specs}`);

  // All synced Essence QA test cases should now be active with executable steps and automation_base
  const draftCount = db.prepare("SELECT COUNT(*) AS n FROM test_cases WHERE source_key IS NOT NULL AND status != 'active'").get().n;
  assert.equal(draftCount, 0);

  const refCount = db.prepare("SELECT COUNT(*) AS n FROM test_cases WHERE source_key IS NOT NULL AND steps LIKE '%\"reference\"%'").get().n;
  assert.equal(refCount, 0);

  const sampleRun = db.prepare(`
    SELECT e.id, e.test_case_id, tc.source_key
    FROM executions e
    JOIN test_cases tc ON tc.id = e.test_case_id
    WHERE e.trigger_source = 'qa_replay' AND e.status = 'failed'
    LIMIT 1
  `).get();
  assert.ok(sampleRun, 'Expected at least one failed qa_replay run for rerun test');

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // 1. Verify /api/qa-fixtures/app has zero innerHTML and scenario endpoints switch between original & alternative outcomes
    const appHtml = await (await fetch(`${baseUrl}/api/qa-fixtures/app`)).text();
    assert.equal(appHtml.includes('innerHTML'), false);

    const encodedKey = encodeURIComponent(sampleRun.source_key);
    const origApi = await fetch(`${baseUrl}/api/qa-fixtures/qa-scenario/${encodedKey}/api?expected=REPROVADO`);
    assert.equal(origApi.status, 500);
    assert.equal((await origApi.json()).outcome, 'REPROVADO');

    const fixedApi = await fetch(`${baseUrl}/api/qa-fixtures/qa-scenario/${encodedKey}/api?expected=REPROVADO&simulateFix=true`);
    assert.equal(fixedApi.status, 200);
    assert.equal((await fixedApi.json()).outcome, 'APROVADO');

    const regressedHtml = await (await fetch(`${baseUrl}/api/qa-fixtures/qa-scenario/${encodedKey}?expected=APROVADO&simulateRegression=true`)).text();
    assert.match(regressedHtml, /REPROVADO/);

    // 2. Auth & rate-limit headers
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: process.env.ADMIN_EMAIL || 'admin@gostate.dev', password: process.env.ADMIN_PASSWORD || 'admin123' }),
    });
    assert.equal(loginRes.status, 200);
    const { token } = await loginRes.json();

    // 3. Automation base GET/PUT on execution & test case + rerun
    const getBaseRes = await fetch(`${baseUrl}/api/executions/${sampleRun.id}/automation-base`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(getBaseRes.status, 200);
    const baseData = await getBaseRes.json();
    assert.ok(baseData.resolved_base.baseUrl.includes('/api/qa-fixtures/qa-scenario/'));
    assert.ok(baseData.script_content.includes('@playwright/test'));

    const putTcBaseRes = await fetch(`${baseUrl}/api/testcases/${sampleRun.test_case_id}/automation-base`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ automation_base: { maxApiLatencyMs: 2500 } }),
    });
    assert.equal(putTcBaseRes.status, 200);
    assert.equal((await putTcBaseRes.json()).automation_base.maxApiLatencyMs, 2500);

    const rerunRes = await fetch(`${baseUrl}/api/executions/${sampleRun.id}/rerun`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        automation_base_override: { simulateFix: true, expectedHttpStatus: 200 },
        persist_to_case: true,
        execution_mode: 'standard',
      }),
    });
    assert.equal(rerunRes.status, 201);
    const rerunBody = await rerunRes.json();
    assert.equal(rerunBody.rerun_from, sampleRun.id);
    assert.equal(rerunBody.execution.automation_base_override.simulateFix, true);

    // 4. Pulse & Search endpoints + RateLimit headers
    const pulseRes = await fetch(`${baseUrl}/api/pulse`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(pulseRes.status, 200);
    assert.ok(pulseRes.headers.get('ratelimit-limit'));
    const pulse = await pulseRes.json();
    assert.ok('agents' in pulse && 'executions' in pulse && 'batches' in pulse);

    const searchRes = await fetch(`${baseUrl}/api/search?q=2100&limit=10`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(searchRes.status, 200);
    const searchBody = await searchRes.json();
    assert.ok(searchBody.results.some((r) => r.type === 'qa_spec'));
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Wave 2: container validation prevents injection & ephemeral orchestrator enforces security + auto-destroy', async () => {
  // 1. Anti-injection & allowlist checks
  assert.equal(validateCustomImageInput({ base_image: 'ubuntu:latest', tag: 'v1' }).valid, false);
  assert.equal(validateCustomImageInput({ base_image: 'node:20-slim', tag: 'v1', npm_packages: ['axios; rm -rf /'] }).valid, false);
  assert.equal(validateCustomImageInput({ base_image: 'node:20-slim', tag: 'v1', env: { 'BAD-KEY': '1' } }).valid, false);
  assert.equal(validateCustomImageInput({ base_image: 'node:20-slim', tag: 'v1', env: { OK_KEY: "bad\nline" } }).valid, false);

  const validImg = validateCustomImageInput({ base_image: 'node:20-slim', tag: 'qa-custom:1.0', npm_packages: ['axios@1.6.8'], env: { NODE_ENV: 'production' } });
  assert.equal(validImg.valid, true);
  const dockerfile = buildSafeDockerfile({ base_image: 'node:20-slim', npm_packages: ['axios@1.6.8'], env: { NODE_ENV: 'production' } });
  assert.match(dockerfile, /^FROM node:20-slim/m);
  assert.match(dockerfile, /LABEL gostate\.managed="true"/);

  const tar = buildTarBuffer([{ name: 'Dockerfile', content: dockerfile }]);
  assert.equal(tar.slice(257, 262).toString('ascii'), 'ustar');

  assert.equal(isManagedDockerContainer({ Names: ['/gostate-eph-123'] }), true);
  assert.equal(isManagedDockerContainer({ Names: ['/postgres'], Labels: {} }), false);

  // 2. Mock Docker Engine API server to test pure-HTTP DockerEngineClient + ephemeral lifecycle
  const dockerCalls = [];
  const mockDocker = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      const bodyStr = Buffer.concat(chunks).toString('utf8');
      let bodyJson = null;
      try { bodyJson = bodyStr ? JSON.parse(bodyStr) : null; } catch {}
      dockerCalls.push({ method: req.method, url: req.url, body: bodyJson });

      if (req.url === '/version') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Version: '26.1.0-mock' }));
        return;
      }
      if (req.url.startsWith('/containers/create')) {
        res.writeHead(201, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ Id: 'mock-docker-container-999' }));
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
      res.writeHead(404, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'not found' }));
    });
  });

  await new Promise((resolve) => mockDocker.listen(0, '127.0.0.1', resolve));
  const dockerPort = mockDocker.address().port;
  const mockClient = new DockerEngineClient({ host: '127.0.0.1', port: dockerPort, display: `tcp://127.0.0.1:${dockerPort}` });

  try {
    const db = getDb();
    const admin = db.prepare("SELECT id FROM users WHERE role = 'admin' LIMIT 1").get();
    const execId = randomUUID();
    db.prepare(`
      INSERT INTO executions (id, triggered_by, status, browsers, execution_mode)
      VALUES (?, ?, 'queued', '["chromium"]', 'ephemeral')
    `).run(execId, admin.id);

    const spawned = await spawnEphemeralExecution(db, null, execId, { memory_mb: 512, ttl_seconds: 120 }, mockClient);
    assert.equal(spawned.ok, true);
    assert.equal(spawned.ephemeral.status, 'running');

    const createCall = dockerCalls.find((c) => c.url.startsWith('/containers/create'));
    assert.ok(createCall);
    assert.deepEqual(createCall.body.HostConfig.SecurityOpt, ['no-new-privileges:true']);
    assert.equal(createCall.body.HostConfig.PidsLimit, 256);
    assert.equal(createCall.body.HostConfig.Memory, 512 * 1024 * 1024);
    assert.notEqual(createCall.body.HostConfig.Privileged, true);
    assert.ok(createCall.body.Env.includes('AGENT_EPHEMERAL_ONCE=true'));
    assert.ok(createCall.body.Env.includes(`AGENT_TARGET_EXEC_ID=${execId}`));

    await destroyEphemeralForExecution(db, null, execId, 'exec_passed', mockClient);
    const destroyedRow = db.prepare('SELECT status, destroy_reason FROM ephemeral_containers WHERE execution_id = ?').get(execId);
    assert.equal(destroyedRow.status, 'destroyed');
    assert.equal(destroyedRow.destroy_reason, 'exec_passed');
    assert.ok(dockerCalls.some((c) => c.method === 'DELETE' && c.url.includes('force=1&v=1')));

    // Test TTL reaper on an expired running ephemeral container
    const expiredExecId = randomUUID();
    db.prepare(`
      INSERT INTO executions (id, triggered_by, status, browsers, execution_mode)
      VALUES (?, ?, 'running', '["chromium"]', 'ephemeral')
    `).run(expiredExecId, admin.id);
    db.prepare(`
      INSERT INTO ephemeral_containers (id, container_docker_id, name, execution_id, image_tag, status, started_at, ttl_expires_at)
      VALUES (?, 'expired-docker-1', 'gostate-eph-exp', ?, 'gostate-agent:local', 'running', datetime('now', '-10 minutes'), datetime('now', '-1 minute'))
    `).run(randomUUID(), expiredExecId);

    const reaped = await reapExpiredEphemeralContainers(db, null, mockClient);
    assert.equal(reaped, 1);
    assert.equal(db.prepare('SELECT status FROM executions WHERE id = ?').get(expiredExecId).status, 'error');
  } finally {
    await new Promise((resolve) => mockDocker.close(resolve));
  }
});

test('Wave 2: load balancer strategies, circuit breaker, query cache, and socket token bucket', () => {
  resetLoadBalancerState();
  const agents = [
    { id: 'a1', name: 'A1', activeSlots: 1, maxConcurrent: 4, browsers: ['chromium'], lastHeartbeat: '2026-12-15T10:00:00Z', memoryMb: 3200, cpuLoad: 0.9 },
    { id: 'a2', name: 'A2', activeSlots: 1, maxConcurrent: 4, browsers: ['chromium'], lastHeartbeat: '2026-12-15T10:00:00Z', memoryMb: 512, cpuLoad: 0.1 },
  ];

  // Resource-aware prefers lower CPU/RAM (a2)
  assert.equal(selectAgentForExecution(agents, 'resource_aware').id, 'a2');

  // Round-robin alternates a1 -> a2 -> a1
  const rr1 = selectAgentForExecution(agents, 'round_robin').id;
  const rr2 = selectAgentForExecution(agents, 'round_robin').id;
  assert.notEqual(rr1, rr2);

  // Circuit breaker opens after 3 consecutive 'error' outcomes
  recordAgentOutcome('a2', 'error');
  recordAgentOutcome('a2', 'error');
  assert.equal(isAgentCircuitOpen('a2'), false);
  recordAgentOutcome('a2', 'error');
  assert.equal(isAgentCircuitOpen('a2'), true);
  assert.equal(selectAgentForExecution(agents, 'resource_aware').id, 'a1');

  // Query cache hit/invalidation
  const cache = new QueryCache();
  let calls = 0;
  assert.equal(cache.getOrSet('pulse:1', 5000, () => ++calls), 1);
  assert.equal(cache.getOrSet('pulse:1', 5000, () => ++calls), 1);
  cache.invalidatePrefix('pulse:');
  assert.equal(cache.getOrSet('pulse:1', 5000, () => ++calls), 2);

  // Socket rate limiter burst enforcement
  const allow = createSocketRateLimiter(1, 2);
  assert.equal(allow(), true);
  assert.equal(allow(), true);
  assert.equal(allow(), false);
});
