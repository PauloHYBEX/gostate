const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-sec-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { initSocket } = require('../dist/realtime/gateway');
const { validateInspectionTargetUrl, resolveInspectUrlResult } = require('../dist/modules/qa-authoring/application/selector-inspector.service');
const { testAiConfiguration } = require('../dist/modules/qa-authoring/application/ai-validator.service');
const { validateTargetUrl } = require('../dist/shared/ssrf');
const { buildSafeDockerfile } = require('../dist/modules/container-runtime/containers.routes');
const { DockerEngineClient } = require('../dist/modules/container-runtime/docker-engine.client');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function loginAs(baseUrl, email, password) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200, `Login failed for ${email}`);
  const setCookie = res.headers.get('set-cookie') || '';
  const body = await res.json();
  return { token: body.token, user: body.user, cookie: setCookie.split(';')[0] };
}

test('Security Hardening: RBAC, IDOR isolation, dual-auth pre-multer, CSRF, session revocation, SSRF, XSS & sandbox', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id, email FROM users WHERE role = 'admin' LIMIT 1").get();

  // Create testerA (member of projectA), testerB (member of projectB), viewerA (viewer on projectA)
  const testerAId = randomUUID();
  const testerBId = randomUUID();
  const viewerAId = randomUUID();
  const pwHash = bcrypt.hashSync('Secret123!', 10);

  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'testera@gostate.dev', ?, 'Tester A', 'tester')").run(testerAId, pwHash);
  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'testerb@gostate.dev', ?, 'Tester B', 'tester')").run(testerBId, pwHash);
  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'viewera@gostate.dev', ?, 'Viewer A', 'viewer')").run(viewerAId, pwHash);

  const projectA = randomUUID();
  const projectB = randomUUID();
  const essenceProj = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectA, 'Project A', admin.id);
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectB, 'Project B', admin.id);
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(essenceProj, 'Essence QA', admin.id);

  db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'editor')").run(randomUUID(), projectA, testerAId);
  db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'viewer')").run(randomUUID(), projectA, viewerAId);
  db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'editor')").run(randomUUID(), projectB, testerBId);

  const suiteA = randomUUID();
  const suiteB = randomUUID();
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteA, projectA, 'Suite A');
  db.prepare('INSERT INTO suites (id, project_id, name) VALUES (?, ?, ?)').run(suiteB, projectB, 'Suite B');

  const tcA = randomUUID();
  const tcB = randomUUID();
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(tcA, suiteA, 'TC A', '[]', admin.id);
  db.prepare('INSERT INTO test_cases (id, suite_id, title, steps, created_by) VALUES (?, ?, ?, ?, ?)').run(tcB, suiteB, 'TC B', '[]', admin.id);

  const batchA = randomUUID();
  const batchB = randomUUID();
  db.prepare("INSERT INTO execution_batches (id, project_id, suite_id, label, status, total_items, created_by) VALUES (?, ?, ?, 'Batch A', 'running', 1, ?)").run(batchA, projectA, suiteA, admin.id);
  db.prepare("INSERT INTO execution_batches (id, project_id, suite_id, label, status, total_items, created_by) VALUES (?, ?, ?, 'Batch B', 'running', 1, ?)").run(batchB, projectB, suiteB, admin.id);

  const agent1Id = randomUUID();
  const agent1Token = 'raw-agent-1-secret-token';
  const agent1Hash = crypto.createHash('sha256').update(agent1Token).digest('hex');
  db.prepare("INSERT INTO agents (id, name, token, token_hash, token_prefix, status, deploy_config) VALUES (?, 'agent-1', ?, ?, 'raw-agen', 'online', ?)").run(
    agent1Id, 'sha256:' + agent1Hash, agent1Hash, JSON.stringify({ backend_url: 'http://backend:4000', secret_note: 'internal-only' }),
  );

  const agent2Id = randomUUID();
  const agent2Token = 'raw-agent-2-secret-token';
  const agent2Hash = crypto.createHash('sha256').update(agent2Token).digest('hex');
  db.prepare("INSERT INTO agents (id, name, token, token_hash, token_prefix, status) VALUES (?, 'agent-2', ?, ?, 'raw-age2', 'online')").run(
    agent2Id, 'sha256:' + agent2Hash, agent2Hash,
  );

  const execA = randomUUID();
  const execB = randomUUID();
  db.prepare("INSERT INTO executions (id, test_case_id, batch_id, agent_id, triggered_by, status) VALUES (?, ?, ?, ?, ?, 'running')").run(execA, tcA, batchA, agent1Id, admin.id);
  db.prepare("INSERT INTO executions (id, test_case_id, batch_id, agent_id, triggered_by, status) VALUES (?, ?, ?, ?, ?, 'running')").run(execB, tcB, batchB, agent2Id, admin.id);

  const schedA = randomUUID();
  const schedB = randomUUID();
  const schedGlobal = randomUUID();
  db.prepare("INSERT INTO schedules (id, project_id, test_case_id, cron, label, created_by) VALUES (?, ?, ?, '0 * * * *', 'Sched A', ?)").run(schedA, projectA, tcA, admin.id);
  db.prepare("INSERT INTO schedules (id, project_id, test_case_id, cron, label, created_by) VALUES (?, ?, ?, '0 * * * *', 'Sched B', ?)").run(schedB, projectB, tcB, admin.id);
  db.prepare("INSERT INTO schedules (id, project_id, cron, label, created_by) VALUES (?, NULL, '0 * * * *', 'Sched Global', ?)").run(schedGlobal, admin.id);

  const intA = randomUUID();
  const intB = randomUUID();
  db.prepare("INSERT INTO integrations (id, project_id, type, label, webhook_url, smtp_config) VALUES (?, ?, 'smtp', 'SMTP A', '', ?)").run(
    intA, projectA, JSON.stringify({ host: 'smtp.example.com', port: 587, user: 'qa', pass: 'SuperSecretSmtpPass!', from: 'a@x.com', to: 'b@x.com' }),
  );
  db.prepare("INSERT INTO integrations (id, project_id, type, label, webhook_url, smtp_config) VALUES (?, ?, 'discord', 'Discord B', 'https://discord.com/api/webhooks/12345/secretWebhookToken', '{}')").run(
    intB, projectB,
  );

  // Seed artifact in execA and execB
  const artDirA = path.join(__dirname, '..', 'data', 'artifacts', `exec_${execA}`);
  fs.mkdirSync(artDirA, { recursive: true });
  fs.writeFileSync(path.join(artDirA, 'xss.html'), '<script>alert(1)</script>');
  fs.writeFileSync(path.join(artDirA, 'shot.png'), Buffer.from('89504e470d0a1a0a', 'hex'));
  const artAId = randomUUID();
  const artPngId = randomUUID();
  const artBId = randomUUID();
  db.prepare("INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes) VALUES (?, ?, 'html_report', 'xss.html', 'a/xss.html', ?, 25)").run(
    artAId, execA, `/api/artifacts/${execA}/xss.html`,
  );
  db.prepare("INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes) VALUES (?, ?, 'screenshot', 'shot.png', 'a/shot.png', ?, 8)").run(
    artPngId, execA, `/api/artifacts/${execA}/shot.png`,
  );
  db.prepare("INSERT INTO exec_artifacts (id, execution_id, type, filename, path, url, size_bytes) VALUES (?, ?, 'screenshot', 'b.png', 'b/b.png', ?, 100)").run(
    artBId, execB, `/api/artifacts/${execB}/b.png`,
  );

  const app = createApp();
  const server = http.createServer(app);
  const io = initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const tempArtifactExecId = randomUUID();
  const tempArtifactDir = path.join(__dirname, '..', 'data', 'artifacts', `exec_${tempArtifactExecId}`);

  try {
    const adminAuth = await loginAs(baseUrl, admin.email, process.env.ADMIN_PASSWORD || 'admin123');
    const testerAAuth = await loginAs(baseUrl, 'testera@gostate.dev', 'Secret123!');
    const testerBAuth = await loginAs(baseUrl, 'testerb@gostate.dev', 'Secret123!');
    const viewerAAuth = await loginAs(baseUrl, 'viewera@gostate.dev', 'Secret123!');

    // 1. Containers RBAC & allowlist / env blocklist
    for (const tok of [testerAAuth.token, viewerAAuth.token]) {
      const r1 = await fetch(`${baseUrl}/api/containers/spawn`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ image: 'gostate-agent:local' }),
      });
      assert.equal(r1.status, 403);

      const r2 = await fetch(`${baseUrl}/api/containers/images/build-custom`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ base_image: 'node:20-slim', tag: 'v1' }),
      });
      assert.equal(r2.status, 403);

      const r3 = await fetch(`${baseUrl}/api/containers/some-id`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${tok}` },
      });
      assert.equal(r3.status, 403);
    }

    // Admin cannot spawn non-allowlisted image or NODE_OPTIONS
    const badImgSpawn = await fetch(`${baseUrl}/api/containers/spawn`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: 'evil/image:latest' }),
    });
    assert.equal(badImgSpawn.status, 400);

    const badEnvSpawn = await fetch(`${baseUrl}/api/containers/spawn`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: 'gostate-agent:local', env: { NODE_OPTIONS: '--require /tmp/pwn.js' } }),
    });
    assert.equal(badEnvSpawn.status, 400);

    const badEphemeralRerun = await fetch(`${baseUrl}/api/executions/${execA}/rerun`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ execution_mode: 'ephemeral', ephemeral_config: { base_image: 'ubuntu:latest' } }),
    });
    assert.equal(badEphemeralRerun.status, 400);

    assert.match(buildSafeDockerfile({ base_image: 'node:20-slim', npm_packages: ['zod'] }), /--ignore-scripts/);

    // 2. QA Hub project isolation & workspace_path block
    const qaSummaryDenied = await fetch(`${baseUrl}/api/qa-hub/summary`, {
      headers: { Authorization: `Bearer ${testerAAuth.token}` },
    });
    assert.equal(qaSummaryDenied.status, 403);

    db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'editor')").run(randomUUID(), essenceProj, testerAId);
    const qaSyncCustomPath = await fetch(`${baseUrl}/api/qa-hub/sync`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ workspace_path: '/etc' }),
    });
    assert.equal(qaSyncCustomPath.status, 403);

    // 3. Cross-project IDOR & list isolation
    assert.equal((await fetch(`${baseUrl}/api/batches/${batchB}`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/batches/${batchB}/cancel`, { method: 'POST', headers: { Authorization: `Bearer ${testerAAuth.token}` } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/cicd/batches/${batchB}`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/cicd/batches/${batchB}/junit.xml`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).status, 403);

    const batchesA = await (await fetch(`${baseUrl}/api/batches`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.deepEqual(batchesA.batches.map((b) => b.id), [batchA]);

    const cicdBatchesA = await (await fetch(`${baseUrl}/api/cicd/batches`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.deepEqual(cicdBatchesA.batches.map((b) => b.id), [batchA]);

    const schedsA = await (await fetch(`${baseUrl}/api/schedules`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.deepEqual(schedsA.schedules.map((s) => s.id), [schedA]);

    const intsA = await (await fetch(`${baseUrl}/api/integrations`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.deepEqual(intsA.integrations.map((i) => i.id), [intA]);
    assert.equal(intsA.integrations[0].smtp_config.pass, '********');

    const recentArtsA = await (await fetch(`${baseUrl}/api/executions/artifacts/recent`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.deepEqual(recentArtsA.artifacts.map((a) => a.id).sort(), [artAId, artPngId].sort());
    assert.match(recentArtsA.artifacts[0].url, /artifact_token=/);

    // 3b. tester cannot PUT/DELETE projects
    assert.equal((await fetch(`${baseUrl}/api/projects/${projectA}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hijacked Project' }),
    })).status, 403);
    assert.equal((await fetch(`${baseUrl}/api/projects/${projectA}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${testerAAuth.token}` },
    })).status, 403);

    // 4. qa-authoring camelCase suiteId cross-project blocked
    const crossRoutine = await fetch(`${baseUrl}/api/qa-authoring/from-essence-routine`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ routineId: 'essence-auth-login', suiteId: suiteB, save: true }),
    });
    assert.equal(crossRoutine.status, 403);

    // 5. Token scopes & agents deploy_config hiding
    const forbiddenScope = await fetch(`${baseUrl}/api/me/tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad', scopes: ['admin:fleet'] }),
    });
    assert.equal(forbiddenScope.status, 403);

    const viewerCiScope = await fetch(`${baseUrl}/api/me/tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'bad-viewer', scopes: ['ci:trigger'] }),
    });
    assert.equal(viewerCiScope.status, 403);

    const viewerRoScope = await fetch(`${baseUrl}/api/me/tokens`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${viewerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'ok-viewer', scopes: ['read:reports'] }),
    });
    assert.equal(viewerRoScope.status, 201);

    const agentsNonAdmin = await (await fetch(`${baseUrl}/api/agents`, { headers: { Authorization: `Bearer ${testerAAuth.token}` } })).json();
    assert.equal('deploy_config' in agentsNonAdmin.agents[0], false);
    const agentsAdmin = await (await fetch(`${baseUrl}/api/agents`, { headers: { Authorization: `Bearer ${adminAuth.token}` } })).json();
    assert.equal('deploy_config' in agentsAdmin.agents[0], true);

    // 6. Dual auth on PATCH /status + pre-multer validation on POST /artifacts
    assert.equal((await fetch(`${baseUrl}/api/executions/${execA}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${testerBAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'running' }),
    })).status, 403);

    assert.equal((await fetch(`${baseUrl}/api/executions/${execA}/status`, {
      method: 'PATCH',
      headers: { 'X-Agent-Token': agent2Token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'running' }),
    })).status, 403);

    assert.equal((await fetch(`${baseUrl}/api/executions/${execA}/status`, {
      method: 'PATCH',
      headers: { 'X-Agent-Token': agent1Token, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'running' }),
    })).status, 200);

    assert.equal((await fetch(`${baseUrl}/api/executions/${execA}/status`, {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'running' }),
    })).status, 200);

    // Pre-multer: upload to non-existent execution ID must NOT create directory on disk
    const form = new FormData();
    form.append('file', new Blob(['hello'], { type: 'text/plain' }), 'test.txt');
    const missingUpload = await fetch(`${baseUrl}/api/executions/${tempArtifactExecId}/artifacts`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${adminAuth.token}` },
      body: form,
    });
    assert.equal(missingUpload.status, 404);
    assert.equal(fs.existsSync(tempArtifactDir), false, 'Multer must NOT write to disk for non-existent execution');

    // 7. Artifact headers (CSP sandbox, nosniff, attachment for html, inline for png) + traversal + malformed URI
    const htmlArt = recentArtsA.artifacts.find((a) => a.filename === 'xss.html');
    const pngArt = recentArtsA.artifacts.find((a) => a.filename === 'shot.png');
    const htmlRes = await fetch(`${baseUrl}${htmlArt.url}`);
    assert.equal(htmlRes.status, 200);
    assert.match(htmlRes.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(htmlRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(htmlRes.headers.get('content-disposition') || '', /^attachment;/);

    const pngRes = await fetch(`${baseUrl}${pngArt.url}`);
    assert.equal(pngRes.status, 200);
    assert.match(pngRes.headers.get('content-security-policy') || '', /sandbox/);
    assert.equal(pngRes.headers.get('x-content-type-options'), 'nosniff');
    assert.match(pngRes.headers.get('content-disposition') || '', /^inline;/);

    const artTraversal = await fetch(`${baseUrl}/api/artifacts/..%2f..%2fetc/passwd`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(artTraversal.status, 400);

    const badUriRes = await fetch(`${baseUrl}/api/qa-hub/media/%E0%A4%A`, {
      headers: { Authorization: `Bearer ${adminAuth.token}` },
    });
    assert.equal(badUriRes.status, 400);

    // 8. Script sandbox patterns (scripts, rerun automation_base_override.customScript, testcases automation-base)
    for (const malicious of [
      "import { execSync } from 'node:child_process';",
      "const fs = require('node:fs');",
      "const fn = Function('return process');",
      "console.log(globalThis.process.env);",
      "console.log(process.mainModule);",
    ]) {
      const badScript = await fetch(`${baseUrl}/api/scripts`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ project_id: projectA, filename: `evil-${randomUUID().slice(0, 6)}.spec.js`, content: malicious }),
      });
      assert.equal(badScript.status, 400, `Should block script: ${malicious}`);
    }

    const badOverrideRerun = await fetch(`${baseUrl}/api/executions/${execA}/rerun`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        automation_base_override: { customScript: "import { execSync } from 'node:child_process';" },
      }),
    });
    assert.equal(badOverrideRerun.status, 400);

    const badTcBase = await fetch(`${baseUrl}/api/testcases/${tcA}/automation-base`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${testerAAuth.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        automation_base: { customScript: "const fn = Function('return process');" },
      }),
    });
    assert.equal(badTcBase.status, 400);

    // 9. SSRF checks + exceptions
    for (const badUrl of [
      'http://10.0.0.1/admin',
      'http://172.16.0.1/admin',
      'http://192.168.1.1/admin',
      'http://127.0.0.2/admin',
      'http://[::1]/admin',
      'http://127.0.0.1:4000/api/users',
      'http://host.docker.internal:4000/api/users',
    ]) {
      assert.equal((await validateInspectionTargetUrl(badUrl)).valid, false, `Must block SSRF URL: ${badUrl}`);
      assert.equal((await validateTargetUrl(badUrl)).valid, false, `validateTargetUrl must block: ${badUrl}`);
    }
    assert.equal((await validateInspectionTargetUrl(`${baseUrl}/api/qa-fixtures/app`)).valid, true);

    // Ollama allows localhost, OpenAI blocks localhost
    const openaiLocal = await testAiConfiguration(db, { provider: 'openai', baseUrl: 'http://localhost:11434', apiKey: 'sk-test-1234' });
    assert.equal(openaiLocal.ok, false);
    assert.match(openaiLocal.message, /bloqueado|interno/i);

    const mockOllama = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ response: '{"summary":"ok","recommendations":["ping"]}' }));
    });
    await new Promise((resolve) => mockOllama.listen(0, '127.0.0.1', resolve));
    try {
      const ollamaRes = await testAiConfiguration(db, { provider: 'ollama', baseUrl: `http://localhost:${mockOllama.address().port}` });
      assert.equal(ollamaRes.ok, true);
    } finally {
      await new Promise((resolve) => mockOllama.close(resolve));
    }

    // 10. agent:inspect_url:result spoof guard & non-ephemeral targetExecId hijack prevention
    assert.equal(resolveInspectUrlResult({ requestId: 'nonexistent' }, agent1Id), false);

    // Create a queued execution belonging to offline agent1Id (execution_mode=standard) while agent2Id tries to hijack via targetExecId
    db.prepare("UPDATE agents SET status = 'offline' WHERE id = ?").run(agent1Id);
    const victimExecId = randomUUID();
    db.prepare("INSERT INTO executions (id, test_case_id, agent_id, triggered_by, status, execution_mode) VALUES (?, ?, ?, ?, 'queued', 'standard')")
      .run(victimExecId, tcA, agent1Id, admin.id);

    const hsRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling`);
    assert.equal(hsRes.status, 200);
    const sid = JSON.parse((await hsRes.text()).slice(1)).sid;
    const connRes = await fetch(`${baseUrl}/socket.io/?EIO=4&transport=polling&sid=${encodeURIComponent(sid)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
      body: `40${JSON.stringify({ agentToken: agent2Token, targetExecId: victimExecId })}`,
    });
    assert.equal(connRes.status, 200);
    await new Promise((r) => setTimeout(r, 60));
    const victimRow = db.prepare('SELECT agent_id, status FROM executions WHERE id = ?').get(victimExecId);
    assert.equal(victimRow.agent_id, agent1Id, 'Non-ephemeral agent must NOT hijack victimExecId');
    assert.equal(victimRow.status, 'queued', 'victimExecId must NOT be dispatched to hijacking agent');

    // 11. Cookie CSRF protection + loopback Origin pairing + JWT logout revocation
    const prevCorsOrigin = process.env.CORS_ORIGIN;
    process.env.CORS_ORIGIN = 'http://localhost:5173';
    try {
      const csrfLoopbackAllowed = await fetch(`${baseUrl}/api/executions/${execA}/cancel`, {
        method: 'POST',
        headers: { Cookie: testerAAuth.cookie, Origin: 'http://127.0.0.1:5173' },
      });
      assert.notEqual(csrfLoopbackAllowed.status, 403, 'Loopback peer Origin 127.0.0.1:5173 must be allowed when CORS_ORIGIN=http://localhost:5173');

      const csrfBlocked = await fetch(`${baseUrl}/api/executions/${execA}/cancel`, {
        method: 'POST',
        headers: { Cookie: testerAAuth.cookie, Origin: 'https://evil.example' },
      });
      assert.equal(csrfBlocked.status, 403);
      assert.equal((await csrfBlocked.json()).code, 'CSRF_FORBIDDEN');

      const csrfMissingOrigin = await fetch(`${baseUrl}/api/executions/${execA}/cancel`, {
        method: 'POST',
        headers: { Cookie: testerAAuth.cookie },
      });
      assert.equal(csrfMissingOrigin.status, 403);
      assert.equal((await csrfMissingOrigin.json()).code, 'CSRF_FORBIDDEN');
    } finally {
      if (prevCorsOrigin === undefined) delete process.env.CORS_ORIGIN;
      else process.env.CORS_ORIGIN = prevCorsOrigin;
    }

    const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${testerAAuth.token}` },
    });
    assert.equal(logoutRes.status, 200);

    const afterLogout = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${testerAAuth.token}` },
    });
    assert.equal(afterLogout.status, 401, 'Old JWT must be rejected after logout');
  } finally {
    fs.rmSync(artDirA, { recursive: true, force: true });
    try { io.close(); } catch {}
    await new Promise((resolve) => server.close(resolve));
  }
});
