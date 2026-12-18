const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const http = require('node:http');
const bcrypt = require('bcryptjs');
const axios = require('axios');
const { randomUUID } = require('node:crypto');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-zero-leak-test-'));
process.env.GOSTATE_DB_PATH = path.join(tmpDir, 'test.db');

const { getDb } = require('../dist/db/schema');
const { createApp } = require('../dist/app');
const { dockerClient } = require('../dist/modules/container-runtime/docker-engine.client');
const { testAiConfiguration } = require('../dist/modules/qa-authoring/application/ai-validator.service');
const { errorHandler } = require('../dist/shared/middleware/error');

after(() => {
  try { getDb().close(); } catch {}
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function login(baseUrl, email, password, extraHeaders = {}) {
  const res = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify({ email, password }),
  });
  const setCookie = res.headers.get('set-cookie') || '';
  const body = await res.json();
  return { status: res.status, body, cookie: setCookie.split(';')[0], setCookie };
}

test('Zero-Leak P0: environments masking, secret preservation on PUT, and project RBAC', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT id, email FROM users WHERE role = 'admin' LIMIT 1").get();

  const editorId = randomUUID();
  const viewerId = randomUUID();
  const outsiderId = randomUUID();
  const pwHash = bcrypt.hashSync('Secret123!', 10);

  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'zl-editor@gostate.dev', ?, 'ZL Editor', 'tester')").run(editorId, pwHash);
  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'zl-viewer@gostate.dev', ?, 'ZL Viewer', 'viewer')").run(viewerId, pwHash);
  db.prepare("INSERT INTO users (id, email, password_hash, name, role) VALUES (?, 'zl-outsider@gostate.dev', ?, 'ZL Outsider', 'tester')").run(outsiderId, pwHash);

  const projectId = randomUUID();
  db.prepare('INSERT INTO projects (id, name, created_by) VALUES (?, ?, ?)').run(projectId, 'ZeroLeak Project', admin.id);
  db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'editor')").run(randomUUID(), projectId, editorId);
  db.prepare("INSERT INTO project_members (id, project_id, user_id, role) VALUES (?, ?, ?, 'viewer')").run(randomUUID(), projectId, viewerId);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const editorAuth = await login(baseUrl, 'zl-editor@gostate.dev', 'Secret123!');
    const viewerAuth = await login(baseUrl, 'zl-viewer@gostate.dev', 'Secret123!');
    const outsiderAuth = await login(baseUrl, 'zl-outsider@gostate.dev', 'Secret123!');

    // Editor creates environment with secret + non-secret variables
    const createRes = await fetch(`${baseUrl}/api/projects/${projectId}/environments`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${editorAuth.body.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Staging',
        variables: [
          { key: 'API_SECRET', value: 'super-secret-value-999', secret: true },
          { key: 'PUBLIC_URL', value: 'https://staging.example.com', secret: false },
        ],
      }),
    });
    assert.equal(createRes.status, 201);
    const createdEnv = (await createRes.json()).data;

    // Viewer can GET list and detail, and secret value must be masked
    const listRes = await fetch(`${baseUrl}/api/projects/${projectId}/environments`, {
      headers: { Authorization: `Bearer ${viewerAuth.body.token}` },
    });
    assert.equal(listRes.status, 200);
    const listBody = await listRes.json();
    const listSecretVar = listBody.items[0].variables.find((v) => v.key === 'API_SECRET');
    const listPublicVar = listBody.items[0].variables.find((v) => v.key === 'PUBLIC_URL');
    assert.equal(listSecretVar.value, '********');
    assert.equal(listSecretVar.has_value, true);
    assert.equal(listPublicVar.value, 'https://staging.example.com');

    const getRes = await fetch(`${baseUrl}/api/projects/${projectId}/environments/${createdEnv.id}`, {
      headers: { Authorization: `Bearer ${viewerAuth.body.token}` },
    });
    assert.equal(getRes.status, 200);
    const getBody = await getRes.json();
    const detailSecretVar = getBody.data.variables.find((v) => v.key === 'API_SECRET');
    assert.equal(detailSecretVar.value, '********');
    assert.equal(detailSecretVar.has_value, true);

    // Viewer cannot POST, PUT or DELETE
    const viewerPut = await fetch(`${baseUrl}/api/projects/${projectId}/environments/${createdEnv.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${viewerAuth.body.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Hacked', variables: [] }),
    });
    assert.equal(viewerPut.status, 403);

    // Outsider cannot GET
    const outsiderGet = await fetch(`${baseUrl}/api/projects/${projectId}/environments`, {
      headers: { Authorization: `Bearer ${outsiderAuth.body.token}` },
    });
    assert.equal(outsiderGet.status, 403);

    // Editor PUT sending '********' preserves existing secret in DB
    const putRes = await fetch(`${baseUrl}/api/projects/${projectId}/environments/${createdEnv.id}`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${editorAuth.body.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Staging Updated',
        variables: [
          { key: 'API_SECRET', value: '********', secret: true },
          { key: 'PUBLIC_URL', value: 'https://new.example.com', secret: false },
        ],
      }),
    });
    assert.equal(putRes.status, 200);

    const rowAfterPut = db.prepare('SELECT variables FROM environments WHERE id = ?').get(createdEnv.id);
    const storedVars = JSON.parse(rowAfterPut.variables);
    assert.equal(storedVars.find((v) => v.key === 'API_SECRET').value, 'super-secret-value-999');
    assert.equal(storedVars.find((v) => v.key === 'PUBLIC_URL').value, 'https://new.example.com');
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Zero-Leak P0: GET /api/containers filters labels to gostate.* only and hides host paths', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT email FROM users WHERE role = 'admin' LIMIT 1").get();

  const origPing = dockerClient.ping.bind(dockerClient);
  const origList = dockerClient.listContainers.bind(dockerClient);
  dockerClient.ping = async () => ({ available: true, socketPath: 'npipe:////./pipe/docker_engine', engineVersion: '26.1.0' });
  dockerClient.listContainers = async () => ([
    {
      Id: 'abcdef1234567890',
      Names: ['/gostate-backend-1'],
      Image: 'gostate-backend:local',
      State: 'running',
      Status: 'Up 5 minutes',
      Created: 1700000000,
      Ports: [],
      Labels: {
        'gostate.managed': 'true',
        'gostate.exec_id': 'exec-001',
        'com.docker.compose.project.config_files': 'C:\\Users\\paulo\\Documents\\GitHub\\Hybex\\gostate\\docker-compose.yml',
        'com.docker.compose.project.working_dir': 'C:\\Users\\paulo\\Documents\\GitHub\\Hybex\\gostate',
        'desktop.docker.io/binds/0/Source': 'C:\\Users\\paulo\\secret',
      },
    },
  ]);

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminAuth = await login(baseUrl, admin.email, process.env.ADMIN_PASSWORD || 'admin123');
    const res = await fetch(`${baseUrl}/api/containers`, {
      headers: { Authorization: `Bearer ${adminAuth.body.token}` },
    });
    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.containers.length, 1);
    const labels = body.containers[0].labels;
    assert.deepEqual(Object.keys(labels).sort(), ['gostate.exec_id', 'gostate.managed']);
    assert.equal(JSON.stringify(body).includes('C:\\Users\\'), false);
    assert.equal(JSON.stringify(body).includes('com.docker.compose'), false);

    // Compatibility re-exports from containers.routes.ts & container-security.ts
    const routesMod = require('../dist/modules/container-runtime/containers.routes');
    const secMod = require('../dist/modules/container-runtime/container-security');
    assert.equal(typeof secMod.isAllowedContainerImage, 'function');
    assert.equal(typeof secMod.validateCustomImageInput, 'function');
    assert.equal(typeof secMod.buildSafeDockerfile, 'function');
    assert.equal(typeof secMod.isManagedDockerContainer, 'function');
    assert.equal(routesMod.isAllowedContainerImage, secMod.isAllowedContainerImage);
  } finally {
    dockerClient.ping = origPing;
    dockerClient.listContainers = origList;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Zero-Leak P0: HTTP Cache-Control no-store, no ETag, restrictive CSP, and X-Auth-Mode cookie login', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT email FROM users WHERE role = 'admin' LIMIT 1").get();

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    // Login with X-Auth-Mode: cookie -> omits token from JSON, sets HttpOnly cookie
    const cookieLogin = await login(baseUrl, admin.email, process.env.ADMIN_PASSWORD || 'admin123', {
      'X-Auth-Mode': 'cookie',
    });
    assert.equal(cookieLogin.status, 200);
    assert.equal('token' in cookieLogin.body, false, 'Cookie login must omit token from JSON body');
    assert.ok(cookieLogin.body.user && cookieLogin.body.user.email === admin.email);
    assert.match(cookieLogin.setCookie, /gostate_session=/);
    assert.match(cookieLogin.setCookie, /HttpOnly/i);
    assert.match(cookieLogin.setCookie, /SameSite=Lax/i);

    // Cookie authentication works and returns Cache-Control: no-store, no ETag, and restrictive CSP
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: cookieLogin.cookie },
    });
    assert.equal(meRes.status, 200);
    assert.match(meRes.headers.get('cache-control') || '', /no-store/);
    assert.equal(meRes.headers.get('pragma'), 'no-cache');
    assert.equal(meRes.headers.get('etag'), null);
    const csp = meRes.headers.get('content-security-policy') || '';
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);

    // Login without X-Auth-Mode still returns { token, user } for CLI/tests
    const cliLogin = await login(baseUrl, admin.email, process.env.ADMIN_PASSWORD || 'admin123');
    assert.equal(cliLogin.status, 200);
    assert.ok(cliLogin.body.token);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Zero-Leak P0: admin.routes.ts & schedules.routes.ts hide host paths and raw err.message on 500', async () => {
  const db = getDb();
  const admin = db.prepare("SELECT email FROM users WHERE role = 'admin' LIMIT 1").get();

  const origPing = dockerClient.ping.bind(dockerClient);
  dockerClient.ping = async () => ({ available: true, socketPath: '/var/run/docker.sock', engineVersion: '26.1.0' });

  const app = createApp();
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  try {
    const adminAuth = await login(baseUrl, admin.email, process.env.ADMIN_PASSWORD || 'admin123');

    // Configure a full host path in qa_workspace_path
    await fetch(`${baseUrl}/api/admin/settings`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${adminAuth.body.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ qa_workspace_path: 'C:\\Users\\paulo\\Documents\\secret-qa-dir' }),
    });

    const ovRes = await fetch(`${baseUrl}/api/admin/overview`, {
      headers: { Authorization: `Bearer ${adminAuth.body.token}` },
    });
    assert.equal(ovRes.status, 200);
    const ov = await ovRes.json();
    assert.equal(ov.qa_hub.source_configured, Boolean(ov.qa_hub.source_detected));
    assert.equal(JSON.stringify(ov).includes('C:\\Users\\'), false);
    assert.equal(JSON.stringify(ov).includes('/var/run/docker.sock'), false);
    if (ov.qa_hub.source_path !== null) {
      assert.equal(ov.qa_hub.source_path.includes('/') || ov.qa_hub.source_path.includes('\\'), false);
    }
    if (ov.runtime.socket_path !== null) {
      assert.equal(ov.runtime.socket_path.includes('/') || ov.runtime.socket_path.includes('\\'), false);
    }

    // Simulate internal DB error on GET /api/schedules and DELETE /api/admin/artifacts -> must NOT return raw err.message
    const origPrepare = db.prepare.bind(db);
    db.prepare = (sql) => {
      if (String(sql).includes('FROM schedules s') || String(sql).includes('FROM exec_artifacts')) {
        throw new Error('SQLITE_INTERNAL_SECRET_PATH: C:\\Users\\paulo\\secret.db');
      }
      return origPrepare(sql);
    };

    try {
      const schedErrRes = await fetch(`${baseUrl}/api/schedules`, {
        headers: { Authorization: `Bearer ${adminAuth.body.token}` },
      });
      assert.equal(schedErrRes.status, 500);
      const schedErrBody = await schedErrRes.json();
      assert.equal(JSON.stringify(schedErrBody).includes('SQLITE_INTERNAL_SECRET_PATH'), false);
      assert.equal(JSON.stringify(schedErrBody).includes('C:\\Users\\'), false);

      const adminErrRes = await fetch(`${baseUrl}/api/admin/artifacts`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminAuth.body.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(adminErrRes.status, 500);
      const adminErrBody = await adminErrRes.json();
      assert.equal(JSON.stringify(adminErrBody).includes('SQLITE_INTERNAL_SECRET_PATH'), false);
      assert.equal(JSON.stringify(adminErrBody).includes('C:\\Users\\'), false);
    } finally {
      db.prepare = origPrepare;
    }
  } finally {
    dockerClient.ping = origPing;
    await new Promise((resolve) => server.close(resolve));
  }
});

test('Zero-Leak P0: Gemini key uses x-goog-api-key header, errorHandler redacts secrets, and static hygiene', async () => {
  const db = getDb();

  // 1. Gemini API key must be sent in header x-goog-api-key, never ?key=
  const origPost = axios.post;
  let capturedUrl = '';
  let capturedConfig = null;
  axios.post = async (url, _data, config) => {
    capturedUrl = String(url);
    capturedConfig = config;
    return {
      data: {
        candidates: [{ content: { parts: [{ text: '{"summary":"ok","recommendations":["ping"]}' }] } }],
      },
    };
  };
  try {
    const res = await testAiConfiguration(db, {
      provider: 'gemini',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      apiKey: 'AIzaSyFakeTestKey123456',
    });
    assert.equal(res.ok, true);
    assert.equal(capturedUrl.includes('?key='), false, 'Gemini URL must NOT include ?key= querystring');
    assert.equal(capturedConfig?.headers?.['x-goog-api-key'], 'AIzaSyFakeTestKey123456');
  } finally {
    axios.post = origPost;
  }

  // 2. errorHandler logs redacted message without raw secret tokens
  const origConsoleError = console.error;
  const loggedArgs = [];
  console.error = (...args) => { loggedArgs.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' ')); };
  const prevNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    let statusSent = 0;
    let jsonSent = null;
    const fakeRes = {
      status(code) { statusSent = code; return this; },
      json(payload) { jsonSent = payload; return this; },
    };
    errorHandler(
      new Error('Upstream failed with Bearer super_secret_bearer_token_987654'),
      { method: 'GET', path: '/api/test' },
      fakeRes,
      () => {},
    );
    assert.equal(statusSent, 500);
    assert.equal(loggedArgs.join(' ').includes('super_secret_bearer_token_987654'), false);
    assert.equal('stack' in jsonSent, false);
  } finally {
    process.env.NODE_ENV = prevNodeEnv;
    console.error = origConsoleError;
  }

  // 3. Static checks: tsconfig/Dockerfile maps, .gitignore, and scripts without hardcoded admin123
  const rootDir = path.resolve(__dirname, '..', '..');
  const tsconfig = JSON.parse(fs.readFileSync(path.join(rootDir, 'backend', 'tsconfig.json'), 'utf8'));
  assert.equal(tsconfig.compilerOptions.sourceMap, false);
  assert.equal(tsconfig.compilerOptions.declarationMap, false);

  const gitignore = fs.readFileSync(path.join(rootDir, '.gitignore'), 'utf8');
  assert.match(gitignore, /\.env\.\*/);
  assert.match(gitignore, /!\.env\.example/);
  assert.match(gitignore, /\*\.pem/);
  assert.match(gitignore, /\*\.key/);

  for (const scriptName of ['run-essence-parallel-kiri.mjs', 'stress-agents-and-parallel-capacity.mjs']) {
    const content = fs.readFileSync(path.join(rootDir, 'scripts', scriptName), 'utf8');
    assert.equal(content.includes('admin123'), false, `${scriptName} must not contain hardcoded admin123`);
  }
});
