import axios from 'axios';
import { spawn } from 'child_process';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { Socket } from 'socket.io-client';
import { ApiMetric, collectApiMetrics, safeStat, scanAndUploadArtifacts } from './artifacts';
import { ExecConfig } from './semaphore';

const SECRET_ENV_KEYS = new Set([
  'AGENT_TOKEN',
  'DEFAULT_AGENT_TOKEN',
  'JWT_SECRET',
  'ADMIN_PASSWORD',
  'INTERNAL_BACKEND_URL',
  'AGENT_SECRET',
  'SOCKET_AUTH_TOKEN',
  'GOSTATE_AGENT_TOKEN',
]);

const SECRET_ENV_PATTERN = /^(?:AGENT|GOSTATE)_(?:TOKEN|SECRET|PASSWORD)/i;

export const LIVE_FRAME_CAPTURE_MS = 350;
export const LIVE_FRAME_QUALITY = 52;
export const ARTIFACT_WATCH_MS = 250;

const pausedExecs = new Map<string, number>();
const pausedFlags = new Map<string, boolean>();

export interface RunnerContext {
  backendUrl: string;
  agentToken: string;
  workDir: string;
  agentNodeModules: string;
  ephemeralOnce?: boolean;
  getSocket: () => Socket | null;
}

export interface ExecutionOutcome {
  execId: string;
  status: string;
}

export function stripAnsi(input: string): string {
  return input.replace(/\x1B\[[0-9;]*[mGKHFABCDsuJnhliM]|\x1B\([A-Z]|\x1B=/g, '');
}

export function resolveAgentNodeModules(): string {
  try {
    const pwMain = require.resolve('@playwright/test/package.json');
    return path.join(path.dirname(pwMain), '..', '..');
  } catch {
    const candidates = [
      path.join(__dirname, '..', 'node_modules'),
      path.join(__dirname, '..', '..', 'agent', 'node_modules'),
      path.join(process.cwd(), 'agent', 'node_modules'),
    ];
    return candidates.find(p => fs.existsSync(path.join(p, '@playwright', 'test'))) || candidates[0];
  }
}

export function ensureWorkDirNodeModules(workDir: string, agentNodeModules: string): void {
  const linkPath = path.join(workDir, 'node_modules');
  if (fs.existsSync(linkPath) || !fs.existsSync(agentNodeModules)) return;
  try {
    fs.symlinkSync(agentNodeModules, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  } catch {
    // Non-fatal: CJS still resolves via NODE_PATH; ESM may require local node_modules
  }
}

export function detectInstalledBrowsers(agentNodeModules: string): {
  browsersInstallPath: string;
  browsers: string[];
} {
  const candidates = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'ms-playwright') : '',
    path.join(os.homedir(), '.cache', 'ms-playwright'),
    '/root/.cache/ms-playwright',
    '/home/.cache/ms-playwright',
    path.join(agentNodeModules, 'playwright-core', '.local-browsers'),
  ].filter(Boolean) as string[];

  const browsersInstallPath = candidates.find(p => fs.existsSync(p)) || '';
  if (!browsersInstallPath) {
    return { browsersInstallPath: '', browsers: ['chromium'] };
  }

  try {
    const entries = fs.readdirSync(browsersInstallPath);
    const detected = ['chromium', 'firefox', 'webkit'].filter(browser =>
      entries.some(dir => dir.startsWith(browser))
    );
    return {
      browsersInstallPath,
      browsers: detected.length > 0 ? detected : ['chromium'],
    };
  } catch {
    return { browsersInstallPath, browsers: ['chromium'] };
  }
}

/**
 * Strips AGENT_TOKEN and other agent/backend transport secrets before spawning
 * untrusted or user-authored Playwright test processes.
 * Also injects GOSTATE_AUTOMATION_BASE JSON when provided for the current execution.
 */
export function sanitizeChildEnv(
  baseEnv: NodeJS.ProcessEnv,
  execEnv?: Record<string, string>,
  automationBase?: Record<string, any> | string
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(baseEnv)) {
    if (val === undefined) continue;
    if (key === 'GOSTATE_AUTOMATION_BASE') continue;
    if (SECRET_ENV_KEYS.has(key) || SECRET_ENV_PATTERN.test(key)) continue;
    clean[key] = val;
  }
  if (execEnv && typeof execEnv === 'object') {
    for (const [key, val] of Object.entries(execEnv)) {
      if (val === undefined || val === null) continue;
      if (SECRET_ENV_KEYS.has(key) || SECRET_ENV_PATTERN.test(key)) continue;
      clean[key] = String(val);
    }
  }
  if (automationBase !== undefined && automationBase !== null) {
    clean.GOSTATE_AUTOMATION_BASE =
      typeof automationBase === 'string' ? automationBase : JSON.stringify(automationBase);
  }
  return clean;
}

export function isEsmScript(scriptContent: string, language?: string, scriptFilename?: string): boolean {
  const lang = (language || '').toLowerCase();
  if (lang === 'mjs' || lang === 'esm') return true;
  if (scriptFilename && scriptFilename.toLowerCase().endsWith('.mjs')) return true;
  return (
    /(?:^|\n)\s*import\s+(?:[\w*{}\s,]+\s+from\s+)?['"]/.test(scriptContent) ||
    /(?:^|\n)\s*export\s+(?:default|const|let|var|function|async)\b/.test(scriptContent)
  );
}

export function instrumentScriptContent(
  scriptContent: string,
  screenshotEnabled: boolean,
  isEsm: boolean
): string {
  const hooksBody = `let __gostateTimer, __gostateFrame;
__gostateTest.beforeEach(async ({ context }) => {
  const file = process.env.GOSTATE_LIVE_FILE;
  if (!file) return;
  __gostateTimer = setInterval(() => {
    const page = context.pages().at(-1);
    if (!page || __gostateFrame) return;
    __gostateFrame = page.screenshot({
      type: 'jpeg', quality: ${LIVE_FRAME_QUALITY}, timeout: 1000,
      mask: [page.locator('input[type=password], input[type=email]')],
    }).then(image => __gostateFs.writeFile(file + '.tmp', image))
      .then(() => __gostateFs.rename(file + '.tmp', file)).catch(() => {})
      .finally(() => { __gostateFrame = undefined; });
  }, ${LIVE_FRAME_CAPTURE_MS});
});
let __gostateStepScreenshotIdx = 0;
__gostateTest.afterEach(async ({ context }) => {
  clearInterval(__gostateTimer);
  await __gostateFrame;
  if (!${screenshotEnabled}) return;
  const page = context.pages().at(-1);
  if (!page) return;
  try {
    await page.screenshot({ path: __gostatePath.join('test-results', 'step-' + (__gostateStepScreenshotIdx++) + '.png') });
  } catch {}
});
`;

  if (isEsm) {
    const usesPlaywrightTest =
      /@playwright\/test/.test(scriptContent) ||
      /\btest(?:\.describe|\.step|\.beforeEach)?\s*\(/.test(scriptContent);
    if (!usesPlaywrightTest) {
      return scriptContent;
    }
    const esmPrelude = `import { test as __gostateTest } from '@playwright/test';
import __gostatePath from 'path';
import __gostateFs from 'fs/promises';
${hooksBody}
`;
    return esmPrelude + scriptContent;
  }

  const cjsPrelude = `const { test: __gostateTest } = require('@playwright/test');
const __gostatePath = require('path');
const __gostateFs = require('fs/promises');
${hooksBody}
`;
  return cjsPrelude + scriptContent;
}

export function generatePlaywrightConfig(
  workDir: string,
  config: ExecConfig,
  browsers?: string[]
): string {
  const effectiveBrowsers =
    browsers && browsers.length > 0
      ? browsers
      : Array.isArray(config.browsers) && config.browsers.length > 0
      ? config.browsers
      : ['chromium'];
  const projects = effectiveBrowsers
    .map(b => `{ name: '${b}', use: { browserName: '${b}' } }`)
    .join(', ');
  const video = config.videoEnabled ? `'on'` : `'off'`;
  const screenshot = config.screenshotEnabled !== false ? `'only-on-failure'` : `'off'`;
  const wdFwd = workDir.replace(/\\/g, '/');
  const reporterPath = path.join(__dirname, 'gostate-reporter.js').replace(/\\/g, '/');
  const eventsFile = path.join(workDir, 'events.jsonl').replace(/\\/g, '/');

  return `
module.exports = {
  testMatch: ['**/*.spec.js', '**/*.spec.mjs'],
  timeout: ${config.timeout},
  retries: 0,
  reporter: [
    ['list'],
    ['json', { outputFile: '${wdFwd}/results.json' }],
    ['html', { outputFolder: '${wdFwd}/html-report', open: 'never' }],
    ['${reporterPath}', { eventsFile: '${eventsFile}' }],
  ],
  use: {
    headless: true,
    video: ${video},
    screenshot: ${screenshot},
    trace: 'off',
  },
  outputDir: '${wdFwd}/test-results',
  projects: [${projects}],
};
`;
}

export function pauseExecution(execId: string, socket: Socket | null): void {
  const pid = pausedExecs.get(execId);
  if (!pid) {
    console.log(`[Agent] Pause ignorado — execId ${execId} não encontrada`);
    return;
  }
  try {
    pausedFlags.set(execId, true);
    if (process.platform !== 'win32') {
      try {
        process.kill(-pid, 'SIGSTOP');
      } catch {
        try {
          process.kill(pid, 'SIGSTOP');
        } catch {}
      }
    }
    console.log(`[Agent] Execução pausada: ${execId} (PID ${pid})`);
    socket?.emit('exec:paused', { execId });
  } catch (e: any) {
    console.error(`[Agent] Erro ao pausar ${execId}: ${e.message}`);
    pausedFlags.set(execId, true);
    socket?.emit('exec:paused', { execId });
  }
}

export function resumeExecution(execId: string, socket: Socket | null): void {
  const pid = pausedExecs.get(execId);
  if (!pid) {
    console.log(`[Agent] Resume ignorado — execId ${execId} não encontrada`);
    return;
  }
  try {
    pausedFlags.set(execId, false);
    if (process.platform !== 'win32') {
      try {
        process.kill(-pid, 'SIGCONT');
      } catch {
        try {
          process.kill(pid, 'SIGCONT');
        } catch {}
      }
    }
    console.log(`[Agent] Execução retomada: ${execId} (PID ${pid})`);
    socket?.emit('exec:resumed', { execId });
  } catch (e: any) {
    console.error(`[Agent] Erro ao retomar ${execId}: ${e.message}`);
    pausedFlags.set(execId, false);
    socket?.emit('exec:resumed', { execId });
  }
}

export function killRunningExecution(execId: string): void {
  const pid = pausedExecs.get(execId);
  if (!pid) return;
  try {
    process.kill(process.platform === 'win32' ? pid : -pid, 'SIGKILL');
  } catch {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {}
  }
}

export function patchExecutionScript(workDir: string, execId: string, content: string): string | null {
  const candidates = [
    path.join(workDir, execId, 'test.spec.mjs'),
    path.join(workDir, execId, 'test.spec.js'),
  ];
  const existing = candidates.find(p => fs.existsSync(p));
  if (!existing) return null;
  fs.writeFileSync(existing, content, 'utf-8');
  return existing;
}

export async function runExecution(config: ExecConfig, ctx: RunnerContext): Promise<ExecutionOutcome> {
  const { execId, backendUrl } = config;
  const execWorkDir = path.join(ctx.workDir, execId);
  fs.mkdirSync(execWorkDir, { recursive: true });
  ensureWorkDirNodeModules(ctx.workDir, ctx.agentNodeModules);

  const apiBase = resolveApiBase(ctx.backendUrl, backendUrl);
  const emitLog = (line: string) => {
    const clean = stripAnsi(typeof line === 'string' ? line : String(line));
    ctx.getSocket()?.emit('exec:log', { execId, line: clean });
    process.stdout.write(clean);
  };

  let finalOutcomeStatus = 'error';
  try {
    await patchStatus(apiBase, ctx.agentToken, ctx.getSocket(), execId, 'running');

    if (!config.scriptContent || !config.scriptContent.trim()) {
      throw new Error('Caso de teste vazio ou não compilado: configure passos e execute pelo backend atualizado');
    }

    const isEsm = isEsmScript(config.scriptContent, config.language, config.scriptFilename);
    const scriptFilename = isEsm ? 'test.spec.mjs' : 'test.spec.js';
    const scriptPath = path.join(execWorkDir, scriptFilename);
    const instrumented = instrumentScriptContent(
      config.scriptContent,
      config.screenshotEnabled !== false,
      isEsm
    );
    fs.writeFileSync(scriptPath, instrumented, 'utf-8');

    const { browsersInstallPath, browsers: installedBrowsers } = detectInstalledBrowsers(ctx.agentNodeModules);
    const requestedBrowsers =
      Array.isArray(config.browsers) && config.browsers.length > 0 ? config.browsers : ['chromium'];
    const unavailable = requestedBrowsers.filter(b => !installedBrowsers.includes(b));
    if (unavailable.length > 0) {
      throw new Error(`Navegador solicitado não instalado no agente: ${unavailable.join(', ')}`);
    }

    const configPath = path.join(execWorkDir, 'playwright.config.js');
    fs.writeFileSync(configPath, generatePlaywrightConfig(execWorkDir, config, requestedBrowsers), 'utf-8');

    const standaloneMjs =
      isEsm &&
      !/@playwright\/test/.test(config.scriptContent) &&
      !/\btest(?:\.describe|\.step|\.beforeEach)?\s*\(/.test(config.scriptContent);

    emitLog(`[goState Agent] Iniciando execução ${execId}\n`);
    emitLog(
      `[goState Agent] Framework: ${config.framework} (${isEsm ? 'ESM .mjs' : 'CJS .js'}) | Browsers: ${requestedBrowsers.join(', ')}\n`
    );
    emitLog(`[goState Agent] Timeout: ${config.timeout}ms\n\n`);

    const startTime = Date.now();
    const { exitCode, logs, stepResults, apiMetrics } = await executeChildProcess({
      workDir: execWorkDir,
      configPath,
      scriptPath,
      standaloneMjs,
      browsersInstallPath,
      config,
      apiBase,
      ctx,
      emitLog,
    });
    const duration = Date.now() - startTime;

    const finalStatus = exitCode === 0 ? 'passed' : 'failed';
    finalOutcomeStatus = finalStatus;
    emitLog(`\n[goState Agent] Execução finalizada: ${finalStatus.toUpperCase()} (${duration}ms)\n`);
    if (apiMetrics.length > 0) {
      emitLog(`[goState Agent] Métricas de API coletadas: ${apiMetrics.length} chamada(s)\n`);
    }

    const uploaded = await scanAndUploadArtifacts({
      apiBase,
      agentToken: ctx.agentToken,
      execId,
      workDir: execWorkDir,
      includeVideos: true,
      emitLog,
    });
    if (uploaded === 0) {
      emitLog('[goState Agent] Nenhum novo artefato encontrado para enviar\n');
    }

    await patchStatus(
      apiBase,
      ctx.agentToken,
      ctx.getSocket(),
      execId,
      finalStatus,
      stripAnsi(logs),
      duration,
      stepResults,
      apiMetrics
    );
  } catch (err: any) {
    const msg = err?.message || String(err);
    emitLog(`\n[goState Agent] ERRO: ${msg}\n`);
    finalOutcomeStatus = 'error';
    await patchStatus(apiBase, ctx.agentToken, ctx.getSocket(), execId, 'error', msg, 0, [], []);
  } finally {
    if (ctx.ephemeralOnce) {
      try {
        fs.rmSync(execWorkDir, { recursive: true, force: true });
      } catch {}
    } else {
      const cleanupTimer = setTimeout(() => {
        fs.rmSync(execWorkDir, { recursive: true, force: true });
      }, 60000);
      cleanupTimer.unref();
    }
  }
  return { execId, status: finalOutcomeStatus };
}

function resolveApiBase(envBackendUrl: string, payloadBackendUrl?: string): string {
  const fromPayload = payloadBackendUrl || '';
  const isLocalhost = (u: string) => u.includes('localhost') || u.includes('127.0.0.1');
  if (!isLocalhost(envBackendUrl)) return envBackendUrl;
  if (fromPayload && !isLocalhost(fromPayload)) return fromPayload;
  return envBackendUrl;
}

interface ExecuteProcessParams {
  workDir: string;
  configPath: string;
  scriptPath: string;
  standaloneMjs: boolean;
  browsersInstallPath: string;
  config: ExecConfig;
  apiBase: string;
  ctx: RunnerContext;
  emitLog: (line: string) => void;
}

function executeChildProcess(params: ExecuteProcessParams): Promise<{
  exitCode: number;
  logs: string;
  stepResults: any[];
  apiMetrics: ApiMetric[];
}> {
  const { workDir, configPath, scriptPath, standaloneMjs, browsersInstallPath, config, apiBase, ctx, emitLog } = params;

  return new Promise((resolve) => {
    let logs = '';
    let resolved = false;
    const eventsFile = path.join(workDir, 'events.jsonl');
    const liveFile = path.join(workDir, 'live.jpg');
    let eventsOffset = 0;
    let lastFrame = 0;

    const flushEvents = () => {
      try {
        if (!fs.existsSync(eventsFile)) return;
        const content = fs.readFileSync(eventsFile, 'utf-8');
        if (content.length <= eventsOffset) return;
        const lines = content.slice(eventsOffset).split('\n').filter(Boolean);
        eventsOffset = content.length;
        for (const line of lines) {
          try {
            const evt = JSON.parse(line);
            ctx.getSocket()?.emit('exec:step', { execId: config.execId, ...evt });
          } catch {}
        }
      } catch {}
    };

    const eventsWatcher = setInterval(flushEvents, 200);
    let activeScan: Promise<number> | null = null;
    const triggerArtifactScan = (includeVideos: boolean) => {
      if (activeScan) return activeScan;
      activeScan = scanAndUploadArtifacts({
        apiBase,
        agentToken: ctx.agentToken,
        execId: config.execId,
        workDir,
        includeVideos,
        emitLog,
      }).finally(() => {
        activeScan = null;
      });
      return activeScan;
    };

    const artifactWatcher = setInterval(() => {
      if (pausedFlags.get(config.execId)) return;
      const frame = safeStat(liveFile);
      if (frame && frame.mtimeMs > lastFrame && frame.size < 280000) {
        try {
          const image = 'data:image/jpeg;base64,' + fs.readFileSync(liveFile).toString('base64');
          ctx.getSocket()?.volatile.emit('exec:live', { execId: config.execId, image });
          lastFrame = frame.mtimeMs;
        } catch {}
      }
      if (!activeScan) {
        void triggerArtifactScan(resolved);
      }
    }, ARTIFACT_WATCH_MS);

    const doResolve = async (exitCode: number) => {
      if (resolved) return;
      resolved = true;
      clearInterval(eventsWatcher);
      flushEvents();
      clearInterval(artifactWatcher);
      if (activeScan) {
        await activeScan.catch(() => 0);
      }
      await scanAndUploadArtifacts({
        apiBase,
        agentToken: ctx.agentToken,
        execId: config.execId,
        workDir,
        includeVideos: true,
        emitLog,
      });
      pausedExecs.delete(config.execId);
      pausedFlags.delete(config.execId);

      let stepResults: any[] = [];
      let resultsJson: any = null;
      const resultsFile = path.join(workDir, 'results.json');
      if (fs.existsSync(resultsFile)) {
        try {
          resultsJson = JSON.parse(fs.readFileSync(resultsFile, 'utf-8'));
          stepResults = parsePlaywrightResults(resultsJson);
        } catch {}
      }
      if (exitCode !== 0) {
        const failureSummary = extractPlaywrightFailureSummary(resultsJson);
        if (failureSummary && !logs.includes(failureSummary)) {
          logs = logs ? `${logs.trimEnd()}\n\n${failureSummary}\n` : `${failureSummary}\n`;
        } else if (!logs.trim()) {
          logs = `[goState Agent] Processo Playwright encerrou com código ${exitCode} sem saída de console.\n`;
        }
      }
      const apiMetrics = collectApiMetrics(workDir, resultsJson);
      resolve({ exitCode, logs, stepResults, apiMetrics });
    };

    const binExt = process.platform === 'win32' ? '.cmd' : '';
    const command = standaloneMjs
      ? process.execPath
      : path.join(ctx.agentNodeModules, '.bin', `playwright${binExt}`);
    const args = standaloneMjs
      ? [path.basename(scriptPath)]
      : ['test', path.basename(scriptPath), `--config=${configPath}`];

    emitLog(`[goState Agent] $ ${command} ${args.join(' ')}\n`);

    const automationBase = config.automationBase ?? config.automation_base;
    const childEnv = {
      ...sanitizeChildEnv(process.env, config.env, automationBase),
      NODE_PATH: ctx.agentNodeModules,
      ...(browsersInstallPath ? { PLAYWRIGHT_BROWSERS_PATH: browsersInstallPath } : {}),
      GOSTATE_EVENTS_FILE: eventsFile,
      GOSTATE_LIVE_FILE: liveFile,
      GOSTATE_STEP_SCREENSHOTS: config.screenshotEnabled !== false ? '1' : '0',
      GOSTATE_OUTPUT_DIR: path.join(workDir, 'test-results'),
      NO_COLOR: '1',
      FORCE_COLOR: '0',
      TERM: 'dumb',
    };

    const hardTimeout = (config.timeout || 60000) + 60000;
    const child = spawn(command, args, {
      cwd: workDir,
      detached: process.platform !== 'win32',
      shell: process.platform === 'win32' && command.endsWith('.cmd'),
      env: childEnv,
    });

    const killTimer = setTimeout(() => {
      if (!resolved) {
        emitLog(`\n[goState Agent] TIMEOUT: processo encerrado após ${hardTimeout}ms\n`);
        try {
          child.kill('SIGKILL');
        } catch {}
        void doResolve(1);
      }
    }, hardTimeout);

    if (child.pid) {
      pausedExecs.set(config.execId, child.pid);
    }

    child.stdout?.on('data', (d: Buffer | string) => {
      const s = d.toString('utf8');
      logs += s;
      emitLog(s);
    });
    child.stderr?.on('data', (d: Buffer | string) => {
      const s = d.toString('utf8');
      logs += s;
      emitLog(s);
    });

    child.on('error', (err) => {
      emitLog(`\n[goState Agent] Erro ao executar Playwright: ${err.message}\n`);
      clearTimeout(killTimer);
      void doResolve(1);
    });

    child.on('close', (code) => {
      clearTimeout(killTimer);
      void doResolve(code ?? 1);
    });
  });
}

function isUserStep(step: any): boolean {
  if (!step || !step.title) return false;
  const cat = step.category || '';
  const title: string = step.title || '';
  if (cat === 'test.step' || cat === 'expect') return true;
  if (title.startsWith('page.') || title.startsWith('locator.') || title.startsWith('expect(')) return true;
  const skipPrefixes = [
    'Before Hooks',
    'After Hooks',
    'fixture:',
    'Worker Cleanup',
    'browserType.',
    'browser.',
    'context.',
    'tracing.',
  ];
  if (skipPrefixes.some(p => title.startsWith(p))) return false;
  return cat === 'action' || cat === 'navigation';
}

export function parsePlaywrightResults(json: any): any[] {
  const steps: any[] = [];
  let idx = 0;

  const visitStep = (step: any) => {
    if (!step) return;
    const nested = Array.isArray(step.steps) ? step.steps : [];
    if (isUserStep(step)) {
      steps.push({
        step_index: idx++,
        name: step.title,
        type: step.category || 'action',
        status: step.error ? 'failed' : 'passed',
        duration_ms: typeof step.duration === 'number' ? step.duration : null,
        error_message: step.error?.message || null,
        timestamp_ms: step.startTime ? new Date(step.startTime).getTime() : null,
      });
      nested.forEach(visitStep);
    } else {
      nested.forEach(visitStep);
    }
  };

  for (const suite of json?.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        for (const result of test.results || []) {
          for (const step of result.steps || []) visitStep(step);
        }
      }
    }
  }
  return steps;
}

export function extractPlaywrightFailureSummary(json: any): string {
  if (!json || typeof json !== 'object') return '';
  const lines: string[] = [];

  for (const err of json.errors || []) {
    const msg = stripAnsi(String(err?.message || err?.value || '')).trim();
    if (msg) lines.push(msg);
  }

  for (const suite of json.suites || []) {
    for (const spec of suite.specs || []) {
      for (const test of spec.tests || []) {
        for (const result of test.results || []) {
          for (const err of result.errors || []) {
            const msg = stripAnsi(String(err?.message || '')).trim();
            if (msg) lines.push(`[${spec.title || 'Test'}] ${msg}`);
          }
          if (result.error?.message) {
            const msg = stripAnsi(String(result.error.message)).trim();
            if (msg) lines.push(`[${spec.title || 'Test'}] ${msg}`);
          }
        }
      }
    }
  }

  return Array.from(new Set(lines)).join('\n');
}

export async function patchStatus(
  apiBase: string,
  agentToken: string,
  socket: Socket | null,
  execId: string,
  status: string,
  logs = '',
  duration_ms = 0,
  steps: any[] = [],
  apiMetrics: ApiMetric[] = []
): Promise<void> {
  const payload = { status, logs, duration_ms, steps, apiMetrics };
  try {
    await axios.patch(`${apiBase}/api/executions/${execId}/status`, payload, {
      headers: { 'X-Agent-Token': agentToken },
      timeout: 10000,
    });
  } catch (e: any) {
    console.error(`[Agent] Falha ao atualizar status via HTTP: ${e.message}`);
    try {
      if (socket?.connected) {
        socket.emit('exec:status', { execId, ...payload });
        console.log(`[Agent] Status emitido via socket como fallback: ${execId} → ${status}`);
      }
    } catch (se: any) {
      console.error(`[Agent] Fallback socket também falhou: ${se.message}`);
    }
  }
}
