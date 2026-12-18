const test = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');

const runner = require('../dist/runner.js');

test('resolveAgentWorkDir isolates per-bot directories via AGENT_WORK_DIR', () => {
  assert.equal(typeof runner.resolveAgentWorkDir, 'function', 'resolveAgentWorkDir must be exported from runner.ts');

  const customDir = path.join(os.tmpdir(), 'gostate-bot-07');
  assert.equal(runner.resolveAgentWorkDir({ AGENT_WORK_DIR: customDir }), path.resolve(customDir));
  assert.equal(runner.resolveAgentWorkDir({}), path.join(os.tmpdir(), 'gostate-agent'));
});

test('sanitizeChildEnv injects GOSTATE_BACKEND_ORIGIN safely without leaking AGENT_TOKEN', () => {
  const clean = runner.sanitizeChildEnv(
    { PATH: '/usr/bin', AGENT_TOKEN: 'secret-tok', JWT_SECRET: 'jwt-secret' },
    { BASE_URL: 'https://app.example.test' },
    { baseUrl: 'http://backend:4000/api/qa-fixtures/app' },
    'http://127.0.0.1:4000/api/something',
  );

  assert.equal(clean.AGENT_TOKEN, undefined);
  assert.equal(clean.JWT_SECRET, undefined);
  assert.equal(clean.GOSTATE_BACKEND_ORIGIN, 'http://127.0.0.1:4000');
});

test('generatePlaywrightConfig honors PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH for host bots', () => {
  const prev = process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
  const fakeChromePath = 'C:\\ms-playwright\\chromium-1194\\chrome-win\\chrome.exe';
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = fakeChromePath;
  try {
    const cfgContent = runner.generatePlaywrightConfig(
      path.join(os.tmpdir(), 'gostate-cfg-test'),
      {
        execId: 'exec-cfg-1',
        framework: 'playwright',
        language: 'js',
        browsers: ['chromium'],
        videoEnabled: false,
        screenshotEnabled: false,
        timeout: 30000,
      },
      ['chromium'],
    );
    assert.match(cfgContent, /launchOptions:\s*\{\s*executablePath:\s*"C:\\\\ms-playwright\\\\chromium-1194\\\\chrome-win\\\\chrome\.exe"/);
  } finally {
    if (prev === undefined) delete process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH;
    else process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH = prev;
  }
});
