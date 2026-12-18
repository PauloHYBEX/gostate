import fs from 'fs';
import os from 'os';
import path from 'path';

export const EXEC_ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
export const ALLOWED_PLAYWRIGHT_BROWSERS = new Set(['chromium', 'firefox', 'webkit']);
export const MIN_EXECUTION_TIMEOUT_MS = 5000;
export const MAX_EXECUTION_TIMEOUT_MS = 600000;

/**
 * Formats an unknown error into a log-safe message without leaking credentials,
 * Bearer tokens, or secret query/key-value parameters.
 */
export function formatSafeError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  return raw
    .replace(/(https?:\/\/)([^/\s:@]+):([^@\s/]+)@/gi, '$1***:***@')
    .replace(/\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi, '$1***')
    .replace(/((?:token|secret|password|apikey|api_key)[=:]\s*)[^\s&;,"']+/gi, '$1***');
}

export function isSafeExecId(execId: unknown): execId is string {
  if (typeof execId !== 'string') return false;
  if (!EXEC_ID_REGEX.test(execId)) return false;
  if (execId.includes('..') || execId.includes('/') || execId.includes('\\')) return false;
  return true;
}

export function assertSafeExecId(execId: unknown): string {
  if (!isSafeExecId(execId)) {
    throw new Error(`execId inválido: ${String(execId)}`);
  }
  return execId;
}

export function resolveSafeExecWorkDir(workDir: string, execId: string): string {
  const safeId = assertSafeExecId(execId);
  const baseResolved = path.resolve(workDir);
  const targetResolved = path.resolve(baseResolved, safeId);
  if (!targetResolved.startsWith(baseResolved + path.sep)) {
    throw new Error(`Caminho de execução inválido fora do workDir: ${safeId}`);
  }
  return targetResolved;
}

export function validateBrowsers(browsers: unknown): string[] {
  if (!Array.isArray(browsers) || browsers.length === 0) {
    throw new Error('Lista de navegadores inválida: informe ao menos um navegador suportado.');
  }
  const normalized: string[] = [];
  for (const entry of browsers) {
    if (typeof entry !== 'string' || !ALLOWED_PLAYWRIGHT_BROWSERS.has(entry)) {
      throw new Error(`Navegador não permitido: ${String(entry)}. Permitidos: chromium, firefox, webkit.`);
    }
    if (!normalized.includes(entry)) normalized.push(entry);
  }
  return normalized;
}

export function validateExecutionTimeout(timeout: unknown): number {
  const num = Number(timeout);
  if (!Number.isFinite(num) || num < MIN_EXECUTION_TIMEOUT_MS || num > MAX_EXECUTION_TIMEOUT_MS) {
    throw new Error(
      `Timeout inválido (${String(timeout)}ms): deve estar entre ${MIN_EXECUTION_TIMEOUT_MS} e ${MAX_EXECUTION_TIMEOUT_MS}ms.`
    );
  }
  return Math.floor(num);
}

export function resolveAgentWorkDir(env: NodeJS.ProcessEnv = process.env): string {
  const custom = typeof env.AGENT_WORK_DIR === 'string' ? env.AGENT_WORK_DIR.trim() : '';
  return custom ? path.resolve(custom) : path.join(os.tmpdir(), 'gostate-agent');
}

export const BASE_BLOCKED_EXACT_KEYS = new Set([
  'AGENT_TOKEN',
  'DEFAULT_AGENT_TOKEN',
  'JWT_SECRET',
  'ADMIN_PASSWORD',
  'INTERNAL_BACKEND_URL',
  'DOCKER_HOST',
  'AGENT_SECRET',
  'SOCKET_AUTH_TOKEN',
  'GOSTATE_AGENT_TOKEN',
  'GOSTATE_AUTOMATION_BASE',
  'NODE_OPTIONS',
  'LD_PRELOAD',
  'LD_LIBRARY_PATH',
  'DYLD_INSERT_LIBRARIES',
]);

export const BASE_BLOCKED_PATTERNS: RegExp[] = [
  /^AWS_/i,
  /^SMTP_/i,
  /^DATABASE_/i,
  /_(?:SECRET|PASSWORD|TOKEN)$/i,
  /^(?:AGENT|GOSTATE)_(?:TOKEN|SECRET|PASSWORD)/i,
];

export const BASE_PRESERVED_KEYS = new Set([
  'PATH',
  'HOME',
  'PLAYWRIGHT_BROWSERS_PATH',
  'TMPDIR',
  'TEMP',
  'TMP',
  'SYSTEMROOT',
  'COMSPEC',
]);

export const EXEC_BLOCKED_EXACT_KEYS = new Set([
  ...BASE_BLOCKED_EXACT_KEYS,
  'PATH',
  'HOME',
  'PLAYWRIGHT_BROWSERS_PATH',
  'NODE_PATH',
  'TMPDIR',
  'TEMP',
  'TMP',
  'SYSTEMROOT',
  'COMSPEC',
  'GOSTATE_BACKEND_ORIGIN',
  'GOSTATE_EVENTS_FILE',
  'GOSTATE_LIVE_FILE',
  'GOSTATE_STEP_SCREENSHOTS',
  'GOSTATE_OUTPUT_DIR',
]);

function isBlockedBaseEnvKey(key: string): boolean {
  const upper = key.toUpperCase();
  if (BASE_PRESERVED_KEYS.has(upper)) return false;
  if (BASE_BLOCKED_EXACT_KEYS.has(upper)) return true;
  return BASE_BLOCKED_PATTERNS.some((re) => re.test(key));
}

function isBlockedExecEnvKey(key: string): boolean {
  const upper = key.toUpperCase();
  if (EXEC_BLOCKED_EXACT_KEYS.has(upper)) return true;
  return BASE_BLOCKED_PATTERNS.some((re) => re.test(key));
}

/**
 * Strips AGENT_TOKEN and other agent/backend/infra secrets from baseEnv (while preserving
 * runtime paths like PATH, HOME, PLAYWRIGHT_BROWSERS_PATH, TMPDIR/TEMP/TMP, SystemRoot/ComSpec),
 * and strictly blocks execEnv from overriding runtime/linker/secret variables.
 * Also injects GOSTATE_AUTOMATION_BASE JSON when provided for the current execution.
 */
export function sanitizeChildEnv(
  baseEnv: NodeJS.ProcessEnv,
  execEnv?: Record<string, string>,
  automationBase?: Record<string, unknown> | string,
  backendUrl?: string
): Record<string, string> {
  const clean: Record<string, string> = {};
  for (const [key, val] of Object.entries(baseEnv)) {
    if (val === undefined) continue;
    if (isBlockedBaseEnvKey(key)) continue;
    clean[key] = val;
  }
  if (execEnv && typeof execEnv === 'object') {
    for (const [key, val] of Object.entries(execEnv)) {
      if (val === undefined || val === null) continue;
      if (isBlockedExecEnvKey(key)) continue;
      clean[key] = String(val);
    }
  }
  if (automationBase !== undefined && automationBase !== null) {
    clean.GOSTATE_AUTOMATION_BASE =
      typeof automationBase === 'string' ? automationBase : JSON.stringify(automationBase);
  }
  if (backendUrl) {
    try {
      clean.GOSTATE_BACKEND_ORIGIN = new URL(backendUrl).origin;
    } catch {
      // Fallback when backendUrl is a relative/unparsed origin string
      clean.GOSTATE_BACKEND_ORIGIN = backendUrl.replace(/\/+$/, '');
    }
  }
  return clean;
}

export function buildChildProcessEnv(params: {
  baseEnv: NodeJS.ProcessEnv;
  execEnv?: Record<string, string>;
  automationBase?: Record<string, unknown> | string;
  backendUrl: string;
  agentNodeModules: string;
  browsersInstallPath: string;
  eventsFile: string;
  liveFile: string;
  workDir: string;
  screenshotEnabled: boolean;
}): NodeJS.ProcessEnv {
  return {
    ...sanitizeChildEnv(params.baseEnv, params.execEnv, params.automationBase, params.backendUrl),
    NODE_PATH: params.agentNodeModules,
    ...(params.browsersInstallPath ? { PLAYWRIGHT_BROWSERS_PATH: params.browsersInstallPath } : {}),
    GOSTATE_EVENTS_FILE: params.eventsFile,
    GOSTATE_LIVE_FILE: params.liveFile,
    GOSTATE_STEP_SCREENSHOTS: params.screenshotEnabled ? '1' : '0',
    GOSTATE_OUTPUT_DIR: path.join(params.workDir, 'test-results'),
    NO_COLOR: '1',
    FORCE_COLOR: '0',
    TERM: 'dumb',
  };
}

export function resolveAgentNodeModules(): string {
  try {
    const pwMain = require.resolve('@playwright/test/package.json');
    return path.join(path.dirname(pwMain), '..', '..');
  } catch {
    // Fallback to known repository/container node_modules paths when require.resolve fails
    const candidates = [
      path.join(__dirname, '..', 'node_modules'),
      path.join(__dirname, '..', '..', 'agent', 'node_modules'),
      path.join(process.cwd(), 'agent', 'node_modules'),
    ];
    return candidates.find((p) => fs.existsSync(path.join(p, '@playwright', 'test'))) || candidates[0];
  }
}

export function ensureWorkDirNodeModules(workDir: string, agentNodeModules: string): void {
  const linkPath = path.join(workDir, 'node_modules');
  if (fs.existsSync(linkPath) || !fs.existsSync(agentNodeModules)) return;
  try {
    fs.symlinkSync(agentNodeModules, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    if (code !== 'EEXIST') {
      console.warn(`[Agent] Não foi possível criar symlink node_modules (CJS usará NODE_PATH): ${formatSafeError(err)}`);
    }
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

  const browsersInstallPath = candidates.find((p) => fs.existsSync(p)) || '';
  if (!browsersInstallPath) {
    return { browsersInstallPath: '', browsers: ['chromium'] };
  }

  try {
    const entries = fs.readdirSync(browsersInstallPath);
    const detected = ['chromium', 'firefox', 'webkit'].filter((browser) =>
      entries.some((dir) => dir.startsWith(browser))
    );
    return {
      browsersInstallPath,
      browsers: detected.length > 0 ? detected : ['chromium'],
    };
  } catch (err: unknown) {
    console.warn(`[Agent] Falha ao inspecionar browsers instalados: ${formatSafeError(err)}`);
    return { browsersInstallPath, browsers: ['chromium'] };
  }
}
