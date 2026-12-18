const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  isSafeExecId,
  assertSafeExecId,
  resolveSafeExecWorkDir,
  validateBrowsers,
  validateExecutionTimeout,
  validatePatchScriptContent,
  LiveFrameDeduplicator,
  sanitizeChildEnv,
  generatePlaywrightConfig,
  patchExecutionScript,
  runExecution,
} = require('../dist/runner.js');
const { uploadArtifactFile, scanAndUploadArtifacts } = require('../dist/artifacts.js');
const { validateInspectUrl, validateInspectUrlDns, isPrivateOrReservedIp } = require('../dist/inspector.js');

test('execId validation rejects path traversal and malformed IDs in runner and artifacts', async () => {
  const badIds = ['../etc', '..\\evil', 'a/b', 'a\\b', 'abc', '', 'exec id', 'exec$1', 'a'.repeat(65)];
  for (const bad of badIds) {
    assert.equal(isSafeExecId(bad), false, `Expected isSafeExecId(${JSON.stringify(bad)}) to be false`);
    assert.throws(() => assertSafeExecId(bad), /execId inválido/);
    assert.throws(() => resolveSafeExecWorkDir(os.tmpdir(), bad), /execId inválido/);
    assert.throws(
      () => patchExecutionScript(os.tmpdir(), bad, "const { test } = require('@playwright/test');"),
      /execId inválido/
    );
    await assert.rejects(
      () =>
        runExecution(
          {
            execId: bad,
            framework: 'playwright',
            language: 'js',
            browsers: ['chromium'],
            videoEnabled: false,
            timeout: 30000,
            backendUrl: 'http://localhost:4000',
            scriptContent: "const { test } = require('@playwright/test');",
          },
          {
            backendUrl: 'http://localhost:4000',
            agentToken: 'tok',
            workDir: os.tmpdir(),
            agentNodeModules: path.join(__dirname, '..', 'node_modules'),
            getSocket: () => null,
          }
        ),
      /execId inválido/
    );
    await assert.rejects(
      () => uploadArtifactFile('http://localhost:4000', 'tok', bad, __filename, 0, () => {}),
      /execId inválido/
    );
    await assert.rejects(
      () =>
        scanAndUploadArtifacts({
          apiBase: 'http://localhost:4000',
          agentToken: 'tok',
          execId: bad,
          workDir: os.tmpdir(),
          includeVideos: false,
          emitLog: () => {},
        }),
      /execId inválido/
    );
  }

  assert.equal(isSafeExecId('exec-1234_ABCD'), true);
  assert.equal(assertSafeExecId('exec-1234_ABCD'), 'exec-1234_ABCD');
});

test('validateBrowsers and validateExecutionTimeout enforce strict bounds in generatePlaywrightConfig and runExecution', async () => {
  assert.deepEqual(validateBrowsers(['chromium']), ['chromium']);
  assert.deepEqual(validateBrowsers(['chromium', 'firefox', 'webkit']), ['chromium', 'firefox', 'webkit']);

  for (const invalidBrowsers of [['edge'], ['chromium', 'msedge'], ['chromium;rm -rf /'], []]) {
    assert.throws(() => validateBrowsers(invalidBrowsers));
  }

  assert.throws(
    () =>
      generatePlaywrightConfig(os.tmpdir(), {
        execId: 'exec-1234',
        framework: 'playwright',
        language: 'js',
        browsers: ['edge'],
        videoEnabled: false,
        timeout: 30000,
        backendUrl: 'http://localhost:4000',
      }),
    /Navegador não permitido/
  );

  for (const badTimeout of [0, 4999, -100, 600001, NaN, Infinity]) {
    assert.throws(() => validateExecutionTimeout(badTimeout), /Timeout inválido/);
    assert.throws(
      () =>
        generatePlaywrightConfig(os.tmpdir(), {
          execId: 'exec-1234',
          framework: 'playwright',
          language: 'js',
          browsers: ['chromium'],
          videoEnabled: false,
          timeout: badTimeout,
          backendUrl: 'http://localhost:4000',
        }),
      /Timeout inválido/
    );
  }

  assert.equal(validateExecutionTimeout(5000), 5000);
  assert.equal(validateExecutionTimeout(600000), 600000);
});

test('sanitizeChildEnv strictly separates baseEnv preservation from execEnv override blocking', () => {
  const baseEnv = {
    PATH: '/usr/local/bin:/usr/bin',
    HOME: '/home/runner',
    PLAYWRIGHT_BROWSERS_PATH: '/root/.cache/ms-playwright',
    TMPDIR: '/tmp',
    TEMP: '/tmp',
    TMP: '/tmp',
    SystemRoot: 'C:\\Windows',
    ComSpec: 'C:\\Windows\\System32\\cmd.exe',
    AGENT_TOKEN: 'secret-agent',
    DEFAULT_AGENT_TOKEN: 'secret-default',
    JWT_SECRET: 'secret-jwt',
    ADMIN_PASSWORD: 'secret-admin',
    INTERNAL_BACKEND_URL: 'http://backend:4000',
    DOCKER_HOST: 'unix:///var/run/docker.sock',
    AWS_ACCESS_KEY_ID: 'AKIAEXAMPLE',
    AWS_SECRET_ACCESS_KEY: 'aws-secret',
    SMTP_PASS: 'smtp-secret',
    DATABASE_URL: 'sqlite:///app/data/gostate.db',
    CUSTOM_SECRET: 'custom-secret',
    SERVICE_PASSWORD: 'service-password',
    API_TOKEN: 'api-token',
    NODE_OPTIONS: '--require /evil.js',
    LD_PRELOAD: '/evil.so',
    LD_LIBRARY_PATH: '/evil/lib',
    DYLD_INSERT_LIBRARIES: '/evil.dylib',
    SAFE_PUBLIC_VAR: 'visible',
  };

  const execEnv = {
    BASE_URL: 'https://staging.example.com',
    PATH: '/evil/bin',
    HOME: '/evil/home',
    PLAYWRIGHT_BROWSERS_PATH: '/evil/browsers',
    NODE_PATH: '/evil/node_modules',
    NODE_OPTIONS: '--inspect=0.0.0.0:9229',
    LD_PRELOAD: '/tmp/hook.so',
    LD_LIBRARY_PATH: '/tmp/lib',
    DYLD_INSERT_LIBRARIES: '/tmp/hook.dylib',
    DOCKER_HOST: 'tcp://127.0.0.1:2375',
    AWS_SECRET_ACCESS_KEY: 'injected-aws-secret',
    AGENT_TOKEN: 'injected-agent-token',
    JWT_SECRET: 'injected-jwt-secret',
    MY_TOKEN: 'injected-token',
    GOSTATE_BACKEND_ORIGIN: 'http://evil.example.com',
  };

  const clean = sanitizeChildEnv(baseEnv, execEnv, { baseUrl: 'https://app.test' }, 'http://backend:4000');

  // Preserved from baseEnv
  assert.equal(clean.PATH, '/usr/local/bin:/usr/bin');
  assert.equal(clean.HOME, '/home/runner');
  assert.equal(clean.PLAYWRIGHT_BROWSERS_PATH, '/root/.cache/ms-playwright');
  assert.equal(clean.TMPDIR, '/tmp');
  assert.equal(clean.TEMP, '/tmp');
  assert.equal(clean.TMP, '/tmp');
  assert.equal(clean.SystemRoot, 'C:\\Windows');
  assert.equal(clean.ComSpec, 'C:\\Windows\\System32\\cmd.exe');
  assert.equal(clean.SAFE_PUBLIC_VAR, 'visible');

  // Stripped from baseEnv & blocked from execEnv
  for (const forbidden of [
    'AGENT_TOKEN',
    'DEFAULT_AGENT_TOKEN',
    'JWT_SECRET',
    'ADMIN_PASSWORD',
    'INTERNAL_BACKEND_URL',
    'DOCKER_HOST',
    'AWS_ACCESS_KEY_ID',
    'AWS_SECRET_ACCESS_KEY',
    'SMTP_PASS',
    'DATABASE_URL',
    'CUSTOM_SECRET',
    'SERVICE_PASSWORD',
    'API_TOKEN',
    'NODE_OPTIONS',
    'LD_PRELOAD',
    'LD_LIBRARY_PATH',
    'DYLD_INSERT_LIBRARIES',
    'NODE_PATH',
    'MY_TOKEN',
  ]) {
    assert.equal(clean[forbidden], undefined, `Expected ${forbidden} to be stripped/blocked`);
  }

  // Allowed user env & injected origin
  assert.equal(clean.BASE_URL, 'https://staging.example.com');
  assert.equal(clean.GOSTATE_BACKEND_ORIGIN, 'http://backend:4000');
});

test('validateInspectUrl blocks private/reserved/metadata SSRF targets and restricts local targets to /api/qa-fixtures/*', () => {
  const blockedTargets = [
    'http://0.0.0.0:4000/api/health',
    'http://127.0.0.2:4000/api/users',
    'http://127.0.0.1:4000/api/users',
    'http://localhost:4000/api/admin',
    'http://backend:4000/api/users',
    'http://10.0.0.1/admin',
    'http://172.16.0.1/',
    'http://172.31.255.254/',
    'http://192.168.1.1/',
    'http://169.254.169.254/latest/meta-data/',
    'http://[::1]:4000/api/users',
    'http://[fe80::1]/',
    'http://[fc00::1]/',
    'http://[fd00::1]/',
    'http://[::ffff:127.0.0.1]/api/users',
    'http://[::ffff:169.254.169.254]/latest/meta-data/',
    'http://host.docker.internal:4000/api/health',
  ];

  for (const target of blockedTargets) {
    const res = validateInspectUrl(target);
    assert.equal(res.ok, false, `Expected SSRF block for ${target}`);
  }

  // Allowed /api/qa-fixtures/* on local hosts (any port) & public URLs
  assert.equal(validateInspectUrl('http://localhost:4000/api/qa-fixtures/app').ok, true);
  assert.equal(validateInspectUrl('http://127.0.0.1:54321/api/qa-fixtures/demo').ok, true);
  assert.equal(validateInspectUrl('http://backend:4000/api/qa-fixtures/app').ok, true);
  assert.equal(validateInspectUrl('https://example.com/login').ok, true);

  // Verify IP helper directly for IPv4-mapped hex
  assert.equal(isPrivateOrReservedIp('::ffff:7f00:1').blocked, true);
  assert.equal(isPrivateOrReservedIp('::ffff:a9fe:a9fe').isMetadata, true);
  assert.equal(isPrivateOrReservedIp('93.184.216.34').blocked, false);

  // ALLOW_LOCAL_INSPECTION=true permits local non-metadata routes while still blocking cloud metadata
  const prev = process.env.ALLOW_LOCAL_INSPECTION;
  process.env.ALLOW_LOCAL_INSPECTION = 'true';
  try {
    assert.equal(validateInspectUrl('http://localhost:5173/dashboard').ok, true);
    assert.equal(validateInspectUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  } finally {
    if (prev === undefined) delete process.env.ALLOW_LOCAL_INSPECTION;
    else process.env.ALLOW_LOCAL_INSPECTION = prev;
  }
});

test('validateInspectUrlDns blocks DNS resolution to loopback/private/metadata IPs while preserving /api/qa-fixtures/*', async () => {
  // Loopback & private IPs directly
  assert.equal((await validateInspectUrlDns('http://127.0.0.1:4000/api/users')).ok, false);
  assert.equal((await validateInspectUrlDns('http://10.0.0.5/secret')).ok, false);
  assert.equal((await validateInspectUrlDns('http://192.168.1.10/')).ok, false);
  assert.equal((await validateInspectUrlDns('http://169.254.169.254/latest/meta-data/')).ok, false);

  // /api/qa-fixtures/* preserved ONLY for localhost / 127.0.0.1 / backend
  assert.equal((await validateInspectUrlDns('http://localhost:4000/api/qa-fixtures/app')).ok, true);
  assert.equal((await validateInspectUrlDns('http://127.0.0.1:54321/api/qa-fixtures/demo')).ok, true);
  assert.equal((await validateInspectUrlDns('http://backend:4000/api/qa-fixtures/app')).ok, true);

  // Arbitrary domain resolving to loopback/private/metadata via DNS rebinding is rejected even on /api/qa-fixtures/*
  const fakeLoopbackLookup = async () => [{ address: '127.0.0.1' }];
  const fakePrivateLookup = async () => [{ address: '10.10.0.42' }];
  const fakeMetadataLookup = async () => [{ address: '169.254.169.254' }];
  const fakeIpv6LoopbackLookup = async () => [{ address: '::1' }];
  const fakePublicLookup = async () => [{ address: '93.184.216.34' }];

  const rebindLoopback = await validateInspectUrlDns('https://evil.example/api/qa-fixtures/app', fakeLoopbackLookup);
  assert.equal(rebindLoopback.ok, false);
  const rebindPrivate = await validateInspectUrlDns('https://internal.example/login', fakePrivateLookup);
  assert.equal(rebindPrivate.ok, false);
  const rebindMetadata = await validateInspectUrlDns('https://meta.example/latest', fakeMetadataLookup);
  assert.equal(rebindMetadata.ok, false);
  const rebindIpv6 = await validateInspectUrlDns('https://ipv6.example/', fakeIpv6LoopbackLookup);
  assert.equal(rebindIpv6.ok, false);
  const publicOk = await validateInspectUrlDns('https://example.com/login', fakePublicLookup);
  assert.equal(publicOk.ok, true);
});

test('patchExecutionScript validates payload against ESM/CJS/dynamic sandbox escapes and updates valid scripts', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-patch-'));
  try {
    const execId = 'exec-safe-01';
    const execDir = path.join(tmpDir, execId);
    fs.mkdirSync(execDir, { recursive: true });
    const specFile = path.join(execDir, 'test.spec.mjs');
    fs.writeFileSync(specFile, "// initial\n", 'utf-8');

    const maliciousPayloads = [
      "import { execSync } from 'child_process'; execSync('id');",
      "import fs from 'node:fs'; fs.readFileSync('/etc/passwd');",
      "import net from 'net'; net.connect(4000);",
      "const cp = require('node:child_process');",
      "const fn = Function('return process');",
      "console.log(globalThis.process.env);",
      "console.log(process.mainModule);",
      "eval('1+1');",
    ];

    for (const payload of maliciousPayloads) {
      const check = validatePatchScriptContent(payload);
      assert.equal(check.valid, false, `Expected payload to be blocked: ${payload}`);
      assert.throws(() => patchExecutionScript(tmpDir, execId, payload), /bloqueado/i);
    }

    const validPatch = "import { test, expect } from '@playwright/test';\ntest('ok', async ({ page }) => { await expect(page).toHaveTitle(/Demo/); });\n";
    const patchedPath = patchExecutionScript(tmpDir, execId, validPatch);
    assert.equal(patchedPath, specFile);
    assert.equal(fs.readFileSync(specFile, 'utf-8'), validPatch);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('LiveFrameDeduplicator skips identical JPEG frames and emits when frame content changes', () => {
  const dedup = new LiveFrameDeduplicator();
  const frameA = Buffer.from('fake-jpeg-frame-A');
  const frameB = Buffer.from('fake-jpeg-frame-B');

  assert.equal(dedup.shouldRead(1000, frameA.length), true);
  assert.equal(dedup.acceptFrame(frameA, 1000), true);

  // Same mtime and size -> shouldRead skips disk read
  assert.equal(dedup.shouldRead(1000, frameA.length), false);

  // New mtime, identical content -> acceptFrame deduplicates
  assert.equal(dedup.shouldRead(1350, frameA.length), true);
  assert.equal(dedup.acceptFrame(Buffer.from('fake-jpeg-frame-A'), 1350), false);

  // New mtime, different content -> emits
  assert.equal(dedup.shouldRead(1700, frameB.length), true);
  assert.equal(dedup.acceptFrame(frameB, 1700), true);

  // Oversized frame (>= 280000 bytes) -> skipped
  assert.equal(dedup.shouldRead(2000, 280000), false);
});
