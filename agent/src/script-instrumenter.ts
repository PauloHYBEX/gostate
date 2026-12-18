import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { Socket } from 'socket.io-client';
import {
  formatSafeError,
  resolveSafeExecWorkDir,
  validateBrowsers,
  validateExecutionTimeout,
} from './env-sanitizer';
import { ExecConfig } from './semaphore';

export const LIVE_FRAME_CAPTURE_MS = 350;
export const LIVE_FRAME_QUALITY = 52;

export const PATCH_DANGEROUS_PATTERNS: Array<{ pattern: RegExp; message: string }> = [
  {
    pattern: /import\s+(?:[\s\S]*?\s+from\s+)?['"](?:node:)?(?:child_process|fs|fs\/promises|net|http|https|dns|os|vm|worker_threads|module)['"]/i,
    message: 'Importação ESM de módulo de sistema/rede não é permitida',
  },
  {
    pattern: /import\s*\(\s*['"](?:node:)?(?:child_process|fs|fs\/promises|net|http|https|dns|os|vm|worker_threads|module)['"]\s*\)/i,
    message: 'Importação dinâmica de módulo de sistema/rede não é permitida',
  },
  {
    pattern: /require\s*\(\s*['"]node:[^'"]+['"]\s*\)/i,
    message: 'Uso de módulos node:* não é permitido',
  },
  { pattern: /require\s*\(\s*['"]child_process['"]\s*\)/i, message: 'Uso de child_process não é permitido' },
  { pattern: /require\s*\(\s*['"](?:fs|fs\/promises)['"]\s*\)/i, message: 'Uso do módulo fs não é permitido' },
  { pattern: /require\s*\(\s*['"]net['"]\s*\)/i, message: 'Uso do módulo net não é permitido' },
  { pattern: /require\s*\(\s*['"]https?['"]\s*\)/i, message: 'Uso do módulo http/https não é permitido' },
  { pattern: /require\s*\(\s*['"]dns['"]\s*\)/i, message: 'Uso do módulo dns não é permitido' },
  { pattern: /require\s*\(\s*['"](?:os|vm|worker_threads|module)['"]\s*\)/i, message: 'Uso de módulo privilegiado não é permitido' },
  { pattern: /\bFunction\s*\(/, message: 'Function() dinâmico não é permitido' },
  { pattern: /\bglobalThis\.process\b/, message: 'Acesso a globalThis.process não é permitido' },
  { pattern: /\bprocess\.mainModule\b/, message: 'Acesso a process.mainModule não é permitido' },
  { pattern: /\beval\s*\(/, message: 'eval() não é permitido — risco de code injection' },
  { pattern: /\bexec\s*\(/, message: 'exec() não é permitido — risco de code injection' },
  { pattern: /\bspawn\s*\(/, message: 'spawn() não é permitido' },
  { pattern: /\bexecSync\s*\(/, message: 'execSync() não é permitido' },
  { pattern: /\bspawnSync\s*\(/, message: 'spawnSync() não é permitido' },
  { pattern: /\bexecFile\s*\(/, message: 'execFile() não é permitido' },
  { pattern: /process\.exit\s*\(/, message: 'process.exit() não é permitido' },
  { pattern: /process\.env\s*\[/, message: 'Acesso direto a process.env não é permitido' },
  { pattern: /__proto__/, message: 'Manipulação de __proto__ não é permitida' },
  { pattern: /constructor\s*\[/, message: 'Acesso via constructor não é permitido' },
];

export type PatchValidationResult = { valid: true } | { valid: false; message: string };

export function validatePatchScriptContent(content: string): PatchValidationResult {
  if (typeof content !== 'string' || !content.trim()) {
    return { valid: false, message: 'Conteúdo do script inválido ou vazio' };
  }
  for (const { pattern, message } of PATCH_DANGEROUS_PATTERNS) {
    if (pattern.test(content)) {
      return { valid: false, message };
    }
  }
  return { valid: true };
}

export class LiveFrameDeduplicator {
  private lastMtimeMs = 0;
  private lastSize = -1;
  private lastHash = '';

  shouldRead(mtimeMs: number, size: number): boolean {
    if (size <= 0 || size >= 280000) return false;
    return mtimeMs > this.lastMtimeMs || size !== this.lastSize;
  }

  acceptFrame(buf: Buffer, mtimeMs: number): boolean {
    if (!buf || buf.length === 0) return false;
    const hash = crypto.createHash('sha256').update(buf).digest('hex');
    this.lastMtimeMs = Math.max(this.lastMtimeMs, mtimeMs);
    this.lastSize = buf.length;
    if (hash === this.lastHash) {
      return false;
    }
    this.lastHash = hash;
    return true;
  }
}

export function pollAndEmitLiveFrame(
  liveFile: string,
  execId: string,
  dedup: LiveFrameDeduplicator,
  getSocket: () => Socket | null
): void {
  let stat: fs.Stats | null = null;
  try {
    stat = fs.statSync(liveFile);
  } catch {
    return; // Expected: live.jpg may not exist yet or may be mid-rename
  }
  if (!dedup.shouldRead(stat.mtimeMs, stat.size)) return;
  try {
    const buf = fs.readFileSync(liveFile);
    if (dedup.acceptFrame(buf, stat.mtimeMs)) {
      getSocket()?.volatile.emit('exec:live', {
        execId,
        image: `data:image/jpeg;base64,${buf.toString('base64')}`,
      });
    }
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ENOENT') {
      console.warn(`[Agent] Falha ao ler frame live: ${formatSafeError(err)}`);
    }
  }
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
      .then(() => __gostateFs.rename(file + '.tmp', file))
      .catch(() => { /* best-effort live frame write during active navigation */ })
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
  } catch {
    /* ignore screenshot failure if page was already closed during teardown */
  }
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
  const effectiveBrowsers = validateBrowsers(
    browsers && browsers.length > 0
      ? browsers
      : Array.isArray(config.browsers) && config.browsers.length > 0
      ? config.browsers
      : ['chromium']
  );
  const timeout = validateExecutionTimeout(config.timeout);
  const customChromiumExec = (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH || '').trim();
  const projects = effectiveBrowsers
    .map((b) => {
      if (b === 'chromium' && customChromiumExec) {
        return `{ name: 'chromium', use: { browserName: 'chromium', launchOptions: { executablePath: ${JSON.stringify(customChromiumExec)} } } }`;
      }
      return `{ name: '${b}', use: { browserName: '${b}' } }`;
    })
    .join(', ');
  const video = config.videoEnabled ? `'on'` : `'off'`;
  const screenshot = config.screenshotEnabled !== false ? `'only-on-failure'` : `'off'`;
  const wdFwd = workDir.replace(/\\/g, '/');
  const reporterPath = path.join(__dirname, 'gostate-reporter.js').replace(/\\/g, '/');
  const eventsFile = path.join(workDir, 'events.jsonl').replace(/\\/g, '/');

  return `
module.exports = {
  testMatch: ['**/*.spec.js', '**/*.spec.mjs'],
  timeout: ${timeout},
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

export function patchExecutionScript(workDir: string, execId: string, content: string): string | null {
  const execWorkDir = resolveSafeExecWorkDir(workDir, execId);
  const check = validatePatchScriptContent(content);
  if (check.valid === false) {
    throw new Error(`Patch bloqueado por segurança: ${check.message}`);
  }
  const candidates = [
    path.join(execWorkDir, 'test.spec.mjs'),
    path.join(execWorkDir, 'test.spec.js'),
  ];
  const existing = candidates.find((p) => fs.existsSync(p));
  if (!existing) return null;
  fs.writeFileSync(existing, content, 'utf-8');
  return existing;
}
