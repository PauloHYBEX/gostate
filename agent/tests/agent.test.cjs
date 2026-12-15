const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { ExecutionSemaphore } = require('../dist/semaphore.js');
const {
  sanitizeChildEnv,
  isEsmScript,
  instrumentScriptContent,
  generatePlaywrightConfig,
  extractPlaywrightFailureSummary,
  LIVE_FRAME_CAPTURE_MS,
  LIVE_FRAME_QUALITY,
  ARTIFACT_WATCH_MS,
} = require('../dist/runner.js');
const { collectApiMetrics, isAllowedArtifact } = require('../dist/artifacts.js');
const { buildHeartbeatPayload } = require('../dist/agent.js');
const {
  validateInspectUrl,
  computeRankedCandidates,
  inspectUrlWithPlaywright,
} = require('../dist/inspector.js');

test('ExecutionSemaphore handles dynamic maxConcurrent scaling and drains queue', async () => {
  const started = [];
  const resolvers = new Map();

  const sem = new ExecutionSemaphore(1, (cfg) => {
    started.push(cfg.execId);
    return new Promise((resolve) => {
      resolvers.set(cfg.execId, resolve);
    });
  });

  const makeCfg = (execId) => ({
    execId,
    framework: 'playwright',
    language: 'js',
    browsers: ['chromium'],
    videoEnabled: false,
    timeout: 30000,
    backendUrl: 'http://localhost:4000',
  });

  sem.dispatch(makeCfg('e1'));
  sem.dispatch(makeCfg('e1')); // duplicate ignored
  sem.dispatch(makeCfg('e2'));
  sem.dispatch(makeCfg('e3'));

  assert.deepEqual(started, ['e1']);
  assert.deepEqual(sem.getStats(), { activeSlots: 1, maxConcurrent: 1, queuedCount: 2 });

  // Live increase from 1 to 3 should immediately drain e2 and e3
  const update = sem.setMaxConcurrent(3);
  assert.equal(update.previous, 1);
  assert.equal(update.current, 3);
  assert.equal(update.changed, true);
  assert.deepEqual(started, ['e1', 'e2', 'e3']);
  assert.deepEqual(sem.getStats(), { activeSlots: 3, maxConcurrent: 3, queuedCount: 0 });

  for (const r of resolvers.values()) r();
  await new Promise((r) => setTimeout(r, 20));
  assert.deepEqual(sem.getStats(), { activeSlots: 0, maxConcurrent: 3, queuedCount: 0 });
});

test('sanitizeChildEnv strips AGENT_TOKEN and transport secrets', () => {
  const baseEnv = {
    PATH: '/usr/bin',
    AGENT_TOKEN: 'secret-agent-token',
    DEFAULT_AGENT_TOKEN: 'secret-default-token',
    JWT_SECRET: 'secret-jwt',
    ADMIN_PASSWORD: 'secret-admin-password',
    INTERNAL_BACKEND_URL: 'http://backend:4000',
    GOSTATE_SECRET: 'secret-gostate',
    GOSTATE_AUTOMATION_BASE: '{"stale":true}',
    PUBLIC_APP_URL: 'https://example.test',
  };
  const execEnv = {
    BASE_URL: 'https://staging.example.test',
    AGENT_TOKEN: 'override-attempt',
  };
  const automationBase = {
    targetMode: 'sandbox',
    baseUrl: 'http://backend:4000/api/qa-fixtures/qa-scenario/demo',
    expectedHttpStatus: 200,
  };

  const childEnv = sanitizeChildEnv(baseEnv, execEnv, automationBase);
  assert.equal(childEnv.AGENT_TOKEN, undefined);
  assert.equal(childEnv.DEFAULT_AGENT_TOKEN, undefined);
  assert.equal(childEnv.JWT_SECRET, undefined);
  assert.equal(childEnv.ADMIN_PASSWORD, undefined);
  assert.equal(childEnv.INTERNAL_BACKEND_URL, undefined);
  assert.equal(childEnv.GOSTATE_SECRET, undefined);
  assert.equal(childEnv.PUBLIC_APP_URL, 'https://example.test');
  assert.equal(childEnv.BASE_URL, 'https://staging.example.test');
  assert.deepEqual(JSON.parse(childEnv.GOSTATE_AUTOMATION_BASE), automationBase);

  const withoutBase = sanitizeChildEnv(baseEnv, execEnv);
  assert.equal(withoutBase.GOSTATE_AUTOMATION_BASE, undefined);
});

test('buildHeartbeatPayload reports cpuLoad, memoryMb, and ephemeral metadata', () => {
  const hb = buildHeartbeatPayload(
    { activeSlots: 1, maxConcurrent: 1, queuedCount: 0 },
    ['chromium'],
    { hostType: 'ephemeral', ephemeral: true, targetExecId: 'exec-123' }
  );
  assert.equal(hb.activeSlots, 1);
  assert.equal(hb.maxConcurrent, 1);
  assert.equal(hb.queuedCount, 0);
  assert.equal(typeof hb.memoryMb, 'number');
  assert.equal(typeof hb.cpuLoad, 'number');
  assert.equal(hb.hostType, 'ephemeral');
  assert.equal(hb.ephemeral, true);
  assert.equal(hb.targetExecId, 'exec-123');
  assert.deepEqual(hb.browsers, ['chromium']);
});

test('isEsmScript and instrumentScriptContent support CJS and ESM .mjs specs', () => {
  const cjsCode = "const { test, expect } = require('@playwright/test');\ntest('ok', async () => {});";
  const esmPwCode = "import { test, expect } from '@playwright/test';\ntest('ok', async () => {});";
  const esmStandalone = "import { chromium } from 'playwright';\nconsole.log('run');";

  assert.equal(isEsmScript(cjsCode, 'js'), false);
  assert.equal(isEsmScript(esmPwCode, 'js'), true);
  assert.equal(isEsmScript(esmStandalone, 'mjs', '01_test.spec.mjs'), true);

  const instrumentedCjs = instrumentScriptContent(cjsCode, true, false);
  assert.match(instrumentedCjs, /require\('@playwright\/test'\)/);

  const instrumentedEsm = instrumentScriptContent(esmPwCode, true, true);
  assert.match(instrumentedEsm, /import \{ test as __gostateTest \} from '@playwright\/test'/);
  assert.doesNotMatch(instrumentedEsm, /require\('@playwright\/test'\)/);

  const instrumentedStandalone = instrumentScriptContent(esmStandalone, true, true);
  assert.equal(instrumentedStandalone, esmStandalone);

  const pwConfig = generatePlaywrightConfig('/tmp/work', {
    execId: 'e1',
    framework: 'playwright',
    language: 'mjs',
    browsers: ['chromium'],
    videoEnabled: false,
    timeout: 30000,
    backendUrl: 'http://localhost:4000',
  });
  assert.match(pwConfig, /\*\*\/\*\.spec\.mjs/);
  assert.match(pwConfig, /\['list'\]/);

  const summary = extractPlaywrightFailureSummary({
    suites: [
      {
        specs: [
          {
            title: 'Login flow',
            tests: [{ results: [{ error: { message: 'Timeout 5000ms exceeded' } }] }],
          },
        ],
      },
    ],
  });
  assert.match(summary, /Login flow/);
  assert.match(summary, /Timeout 5000ms exceeded/);
});

test('collectApiMetrics gathers api-metrics.json from disk and Playwright attachments', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gostate-metrics-'));
  try {
    const testResults = path.join(tmpDir, 'test-results', 'run-1');
    fs.mkdirSync(testResults, { recursive: true });
    const metricsFile = path.join(testResults, 'api-metrics.json');
    fs.writeFileSync(
      metricsFile,
      JSON.stringify([
        { method: 'GET', endpoint: 'http://localhost:4000/api/health', status: 200, durationMs: 14, contractOk: true },
      ]),
      'utf-8'
    );

    const attachmentMetric = Buffer.from(
      JSON.stringify([
        { method: 'POST', endpoint: 'http://localhost:4000/api/login', status: 200, durationMs: 42, contractOk: true },
      ])
    ).toString('base64');

    const resultsJson = {
      suites: [
        {
          specs: [
            {
              tests: [
                {
                  results: [
                    {
                      attachments: [
                        { name: 'api-metrics', contentType: 'application/json', path: metricsFile },
                        { name: 'api-metrics', contentType: 'application/json', body: attachmentMetric },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    };

    const collected = collectApiMetrics(tmpDir, resultsJson);
    assert.equal(collected.length, 2);
    assert.equal(collected[0].method, 'GET');
    assert.equal(collected[0].durationMs, 14);
    assert.equal(collected[1].method, 'POST');
    assert.equal(collected[1].durationMs, 42);
    assert.equal(isAllowedArtifact(metricsFile), true);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('runner live frame stream uses 350ms capture interval, quality 52, and 250ms watch cadence', () => {
  assert.equal(LIVE_FRAME_CAPTURE_MS, 350);
  assert.equal(LIVE_FRAME_QUALITY, 52);
  assert.equal(ARTIFACT_WATCH_MS, 250);

  const instrumented = instrumentScriptContent(
    "const { test } = require('@playwright/test'); test('demo', async () => {});",
    true,
    false
  );
  assert.match(instrumented, /quality:\s*52/);
  assert.match(instrumented, /},\s*350\);/);
});

test('inspector validates URLs safely, ranks resilient selectors, and rejects metadata endpoints', async () => {
  assert.equal(validateInspectUrl('http://localhost:4000/api/qa-fixtures/app').ok, true);
  assert.equal(validateInspectUrl('http://backend:4000/api/qa-fixtures/app').ok, true);
  assert.equal(validateInspectUrl('http://169.254.169.254/latest/meta-data/').ok, false);
  assert.equal(validateInspectUrl('http://metadata.google.internal/computeMetadata/v1/').ok, false);
  assert.equal(validateInspectUrl('file:///etc/passwd').ok, false);

  const ranked = computeRankedCandidates(
    [
      { tag: 'div', classes: ['btn-generic'], text: 'Generic' },
      { tag: 'input', id: 'user_email', typeAttr: 'email' },
      { tag: 'input', placeholder: 'Buscar pedido', typeAttr: 'text' },
      { tag: 'input', ariaLabel: 'Nome do cliente', typeAttr: 'text' },
      { tag: 'button', text: 'Salvar Pedido' },
      { tag: 'button', testIdAttr: 'data-testid', testIdValue: 'save-order-btn', text: 'Salvar' },
    ],
    'save-order'
  );

  assert.equal(ranked[0].strategy, 'data-testid');
  assert.equal(ranked[0].selector, '[data-testid="save-order-btn"]');
  assert.equal(ranked[1].strategy, 'role');
  assert.equal(ranked[2].strategy, 'label');
  assert.equal(ranked[3].strategy, 'placeholder');
  assert.equal(ranked[4].strategy, 'id');
  assert.equal(ranked[5].strategy, 'css');
  assert.ok(ranked[0].score > ranked[1].score);
  assert.ok(ranked[1].score > ranked[2].score);
  assert.ok(ranked[2].score > ranked[3].score);
  assert.ok(ranked[3].score > ranked[4].score);
  assert.ok(ranked[4].score > ranked[5].score);
  assert.ok(ranked[0].label.length > 0);

  const blockedRes = await inspectUrlWithPlaywright(
    { requestId: 'req-1', url: 'http://169.254.169.254/latest/meta-data/' },
    path.join(__dirname, '..', 'node_modules')
  );
  assert.equal(blockedRes.ok, false);
  assert.equal(blockedRes.requestId, 'req-1');
  assert.deepEqual(blockedRes.selectors, []);
  assert.match(blockedRes.error || '', /metadata/i);
});
