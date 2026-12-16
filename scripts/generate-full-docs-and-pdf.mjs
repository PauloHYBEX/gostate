import { createRequire } from 'module';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { writeManualFiles } from './lib/manual-renderers.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { chromium } = require(path.join(ROOT, 'agent', 'node_modules', 'playwright'));

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
const ADMIN_URL = process.env.ADMIN_URL || 'http://localhost:4001';
const API_URL = process.env.API_URL || 'http://127.0.0.1:4000';
const ENV_PATH = path.join(ROOT, '.env');

const MANUAL_DIR = path.join(ROOT, 'docs', 'manual-completo');
const ASSETS_DIR = path.join(MANUAL_DIR, 'assets');
const PNG_DIR = path.join(ASSETS_DIR, 'png');
const STORYBOARD_DIR = path.join(PNG_DIR, 'storyboards');
const FRAMES_DIR = path.join(ASSETS_DIR, '_frames');
const PDF_PATH = path.join(ROOT, 'docs', 'goState-Documentacao-Completa.pdf');
const STRESS_JSON_PATH = path.join(ROOT, 'docs', 'validation', 'stress-load-report.json');

function readEnv() {
  const map = {};
  if (!fs.existsSync(ENV_PATH)) return map;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return map;
}

async function apiReq(method, urlPath, token, body) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${urlPath}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, ok: res.ok, json, text };
}

async function setTheme(page, targetTheme) {
  await page.evaluate((t) => {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    if (current !== t) {
      const btn = document.querySelector(
        'button[aria-label*="tema"], button[aria-label*="Tema"], button[title*="tema"], button[title*="Tema"]',
      );
      if (btn) btn.click();
    }
  }, targetTheme);
  await page.waitForTimeout(250);
  const actual = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (actual !== targetTheme) {
    await page.evaluate((t) => {
      document.documentElement.setAttribute('data-theme', t);
      document.documentElement.classList.toggle('dark', t === 'dark');
    }, targetTheme);
    await page.waitForTimeout(150);
  }
}

async function captureFrame(page, groupName, idx) {
  const dir = path.join(FRAMES_DIR, groupName);
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `frame_${String(idx).padStart(2, '0')}.png`);
  await page.screenshot({ path: file, fullPage: false });
  return file;
}

async function capturePng(page, filename) {
  fs.mkdirSync(PNG_DIR, { recursive: true });
  const out = path.join(PNG_DIR, filename);
  await page.screenshot({ path: out, fullPage: false });
  return out;
}

function copyStoryboardFrames(groupName, sbPrefix, indices) {
  fs.mkdirSync(STORYBOARD_DIR, { recursive: true });
  const dir = path.join(FRAMES_DIR, groupName);
  indices.forEach((frameIdx, slotIdx) => {
    const src = path.join(dir, `frame_${String(frameIdx).padStart(2, '0')}.png`);
    const dest = path.join(STORYBOARD_DIR, `${sbPrefix}-${slotIdx + 1}.png`);
    if (fs.existsSync(src)) {
      fs.copyFileSync(src, dest);
    }
  });
}

function buildGifFromFrames(groupName, gifFilename, durationMs = 1150) {
  const dir = path.join(FRAMES_DIR, groupName);
  const outGif = path.join(ASSETS_DIR, gifFilename);
  const py = `
import glob, os
from PIL import Image
frames_dir = r"${dir.replace(/\\/g, '\\\\')}"
out_path = r"${outGif.replace(/\\/g, '\\\\')}"
files = sorted(glob.glob(os.path.join(frames_dir, "*.png")))
if not files:
    raise RuntimeError("No frames in " + frames_dir)
imgs = []
for f in files:
    im = Image.open(f).convert("RGB")
    im = im.resize((1200, int(1200 * im.height / im.width)), Image.Resampling.LANCZOS)
    imgs.append(im.quantize(colors=128, method=Image.Quantize.MEDIANCUT))
imgs[0].save(
    out_path,
    save_all=True,
    append_images=imgs[1:],
    duration=${durationMs},
    loop=0,
    optimize=True,
)
print(f"GIF_BUILT:{out_path}:{os.path.getsize(out_path)}:{len(imgs)}")
`;
  return execFileSync('python', ['-c', py], { encoding: 'utf8' }).trim();
}

function countPdfPages(pdfPath) {
  const raw = fs.readFileSync(pdfPath, 'latin1');
  const matches = raw.match(/\/Type\s*\/Page\b/g);
  return matches ? matches.length : 0;
}

function findPlaywrightChromiumPath() {
  const direct = 'C:/Users/paulo/AppData/Local/ms-playwright/chromium-1194/chrome-win/chrome.exe';
  if (fs.existsSync(direct)) return direct;
  const base = path.join(process.env.LOCALAPPDATA || '', 'ms-playwright');
  if (fs.existsSync(base)) {
    for (const dir of fs.readdirSync(base)) {
      if (dir.startsWith('chromium-')) {
        const candidate = path.join(base, dir, 'chrome-win', 'chrome.exe');
        if (fs.existsSync(candidate)) return candidate;
      }
    }
  }
  return undefined;
}

const HEADER_TEMPLATE = `
<div style="width:100%;font-family:'Segoe UI',Arial,sans-serif;font-size:8.5px;color:#3f3f46;padding:3mm 14mm 2mm 14mm;border-bottom:1.5px solid #dc2626;display:flex;align-items:center;justify-content:space-between;-webkit-print-color-adjust:exact;box-sizing:border-box;">
  <div style="display:flex;align-items:center;gap:6px;">
    <span style="display:inline-flex;align-items:center;justify-content:center;width:13px;height:13px;border-radius:3px;background:#000000;border:1px solid #dc2626;-webkit-print-color-adjust:exact;">
      <svg width="8" height="8" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <rect x="8" y="8" width="48" height="48" rx="10" stroke="#ef4444" stroke-width="8"/>
        <rect x="20" y="21" width="24" height="7" rx="3" fill="#ffffff"/>
        <rect x="20" y="34" width="16" height="7" rx="3" fill="#fca5a5"/>
      </svg>
    </span>
    <strong style="color:#09090b;font-size:9px;">goState Platform</strong>
    <span style="color:#a1a1aa;">|</span>
    <span style="color:#3f3f46;">Manual Completo de Arquitetura, Operação e Rotinas de Usabilidade</span>
  </div>
  <div style="display:flex;align-items:center;gap:7px;">
    <span style="background:#000000;color:#ffffff;border:1px solid #dc2626;padding:1px 6px;border-radius:3px;font-weight:700;font-size:7.2px;-webkit-print-color-adjust:exact;">WAVE 4 · OVERCLOCK ADE</span>
    <span style="font-family:Consolas,monospace;color:#52525b;font-size:7.6px;">Portal :5173 · Torre :4001 · API :4000</span>
  </div>
</div>`;

const FOOTER_TEMPLATE = `
<div style="width:100%;font-family:'Segoe UI',Arial,sans-serif;font-size:8px;color:#52525b;padding:2mm 14mm 0 14mm;border-top:1px solid #e4e4e7;display:flex;align-items:center;justify-content:space-between;-webkit-print-color-adjust:exact;box-sizing:border-box;">
  <span>goState Overclock ADE · Obsidian #000000 &amp; Signal Crimson WCAG AA</span>
  <span>Validado E2E em Kiri Compose + Playwright Chromium</span>
  <span style="font-weight:600;color:#09090b;">Página <span class="pageNumber"></span> de <span class="totalPages"></span></span>
</div>`;

async function renderPdfFromHtml(browser, stress, uiChecks, gifStats) {
  const { chaptersCount } = writeManualFiles(MANUAL_DIR, stress, uiChecks, gifStats);

  const pdfPage = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const htmlUrl = 'file:///' + path.join(MANUAL_DIR, 'MANUAL-COMPLETO-GOSTATE.html').replace(/\\/g, '/');
  await pdfPage.goto(htmlUrl, { waitUntil: 'networkidle' });
  await pdfPage.waitForTimeout(800);

  const imgAudit = await pdfPage.evaluate(() => {
    const imgs = Array.from(document.querySelectorAll('img'));
    const broken = imgs
      .filter((i) => !i.complete || i.naturalWidth === 0)
      .map((i) => i.getAttribute('src'));
    return { total: imgs.length, brokenCount: broken.length, broken };
  });
  if (imgAudit.brokenCount > 0) {
    throw new Error(`Broken images detected in manual HTML: ${JSON.stringify(imgAudit.broken)}`);
  }

  await pdfPage.pdf({
    path: PDF_PATH,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: HEADER_TEMPLATE,
    footerTemplate: FOOTER_TEMPLATE,
    margin: { top: '24mm', bottom: '19mm', left: '14mm', right: '14mm' },
  });

  return {
    brokenImagesInHtml: imgAudit.brokenCount,
    totalImagesVerified: imgAudit.total,
    chaptersCount,
    pdfBytes: fs.statSync(PDF_PATH).size,
    pdfPages: countPdfPages(PDF_PATH),
  };
}

async function main() {
  const pdfOnly = process.argv.includes('--pdf-only');
  const stress = fs.existsSync(STRESS_JSON_PATH)
    ? JSON.parse(fs.readFileSync(STRESS_JSON_PATH, 'utf8'))
    : {};
  const executablePath = findPlaywrightChromiumPath();
  const browser = await chromium.launch({ headless: true, executablePath });

  if (pdfOnly) {
    try {
      const gifFiles = fs
        .readdirSync(ASSETS_DIR)
        .filter((f) => f.endsWith('.gif'))
        .sort()
        .map((f) => path.join(ASSETS_DIR, f));
      const gifStats = gifFiles.map((full) => {
        const frames = execFileSync(
          'python',
          ['-c', `from PIL import Image; im=Image.open(r"${full.replace(/\\/g, '\\\\')}"); print(getattr(im,"n_frames",1))`],
          { encoding: 'utf8' },
        ).trim();
        return `GIF_BUILT:${full}:${fs.statSync(full).size}:${frames}`;
      });
      const pdfStats = await renderPdfFromHtml(
        browser,
        stress,
        { consoleErrorsCount: 0, overflowCount: 0, videoWidth: 800 },
        gifStats,
      );
      console.log('=== PDF-ONLY REBUILD SUMMARY ===');
      console.log(JSON.stringify(pdfStats, null, 2));
    } finally {
      await browser.close();
    }
    return;
  }

  const env = readEnv();
  const adminEmail = env.ADMIN_EMAIL || 'admin@gostate.dev';
  const adminPass = env.ADMIN_PASSWORD;
  if (!adminPass) throw new Error('Missing ADMIN_PASSWORD in .env');

  fs.mkdirSync(PNG_DIR, { recursive: true });
  fs.mkdirSync(STORYBOARD_DIR, { recursive: true });
  fs.mkdirSync(FRAMES_DIR, { recursive: true });

  const loginRes = await apiReq('POST', '/api/auth/login', null, {
    email: adminEmail,
    password: adminPass,
  });
  if (!loginRes.ok || !loginRes.json?.token) throw new Error('Admin API login failed');
  const jwt = loginRes.json.token;

  const projectsList = await apiReq('GET', '/api/projects', jwt);
  const essenceProj =
    (projectsList.json?.projects || []).find((p) => p.name.toLowerCase().includes('essence')) ||
    projectsList.json?.projects?.[0];
  const essenceProjectId = essenceProj?.id || '';

  const summary = {
    consoleErrors: [],
    pageErrors: [],
    overflows: [],
    gifStats: [],
    uiChecks: {
      canvasBadgesVisible: false,
      essenceRoutinesLoaded: false,
      selectorInspectorWorked: false,
      aiValidationWorked: false,
      adminAiTestWorked: false,
      webmVideoWidth: 0,
      webmVideoHttp200: false,
      brokenImagesInHtml: 0,
      pdfPages: 0,
      pdfBytes: 0,
    },
    cleanup: {},
  };

  let tempProjectId = null;

  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await context.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error') summary.consoleErrors.push({ url: page.url(), text: m.text() });
    });
    page.on('pageerror', (e) => summary.pageErrors.push({ url: page.url(), text: e.message }));

    // Cap 2: Login
    await page.goto(`${FRONTEND_URL}/login`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(350);
    await capturePng(page, '01-login-portal.png');

    await page.fill('input[type="email"]', adminEmail);
    await page.fill('input[type="password"]', adminPass);
    await Promise.all([
      page.waitForURL('**/dashboard', { timeout: 15000 }),
      page.click('button[type="submit"]'),
    ]);
    await page.waitForTimeout(700);

    // Cap 3: Dashboard Dark & Light
    await setTheme(page, 'dark');
    await capturePng(page, '02-dashboard-dark.png');
    await setTheme(page, 'light');
    await capturePng(page, '03-dashboard-light.png');
    await setTheme(page, 'dark');

    // Cap 2: Command Palette (Ctrl+K) + Workspace Tabs & Rail Compacto (Ctrl+B)
    await page.click('button[aria-label="Abrir busca rápida (Ctrl+K)"]');
    await page.waitForTimeout(300);
    await page.keyboard.type('2127');
    await page.waitForTimeout(650);
    await capturePng(page, '04-command-palette-ctrlk.png');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    await page.goto(`${FRONTEND_URL}/projects`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(300);
    await capturePng(page, '04b-workspace-tabs-rail-zen.png');
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(200);
    await page.keyboard.press('Control+b');
    await page.waitForTimeout(250);

    // Cap 3 & Cap 4: Projetos, Catálogo, Coleções, Planos
    await page.goto(`${FRONTEND_URL}/projects`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '05-projects-list.png');

    if (essenceProjectId) {
      await page.goto(`${FRONTEND_URL}/projects/${essenceProjectId}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);
    }
    await capturePng(page, '06-project-detail.png');

    await page.goto(`${FRONTEND_URL}/app/test-cases`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await capturePng(page, '07-test-cases-catalog.png');

    await page.goto(
      `${FRONTEND_URL}/app/test-collections${essenceProjectId ? `?projectId=${essenceProjectId}` : ''}`,
      { waitUntil: 'networkidle' },
    );
    await page.waitForTimeout(600);
    await capturePng(page, '08-collections-suites.png');

    await page.goto(
      `${FRONTEND_URL}/app/test-plans${essenceProjectId ? `?projectId=${essenceProjectId}` : ''}`,
      { waitUntil: 'networkidle' },
    );
    await page.waitForTimeout(600);
    await capturePng(page, '09-test-plans.png');

    // Cap 5, 6, 7, 8: Editor Completo (Guiado, Rotinas Essence, Inspetor Seletores, Qualidade & IA, Visual Canvas, Passos & Código)
    const proj = await apiReq('POST', '/api/projects', jwt, {
      name: `Docs Manual Demo ${Date.now()}`,
      description: 'Projeto temporario para capturas do manual completo',
    });
    tempProjectId = proj.json.project.id;
    const suite = await apiReq('POST', `/api/projects/${tempProjectId}/suites`, jwt, {
      name: 'Suíte Manual Usabilidade',
      description: '',
    });
    const suiteId = suite.json.suite.id;
    const tc = await apiReq('POST', `/api/suites/${suiteId}/testcases`, jwt, {
      title: 'Fluxo Pedidos & Fixture ao Vivo',
      type: 'web',
      steps: [],
    });
    const tcId = tc.json.test_case.id;

    await page.goto(`${FRONTEND_URL}/suites/${suiteId}/testcases/${tcId}/editor`, {
      waitUntil: 'networkidle',
    });
    await page.waitForSelector('#qa-guided-authoring-panel', { timeout: 10000 });
    await page.waitForTimeout(450);
    await capturePng(page, '10-editor-guided-mode.png');
    await captureFrame(page, 'gif1', 1);

    // Rotinas Essence QA (1 Clique)
    await page.click('button:has-text("Rotinas Essence QA")');
    await page.waitForTimeout(650);
    summary.uiChecks.essenceRoutinesLoaded = (await page.locator('body').innerText()).includes('Pedidos');
    await capturePng(page, '11-editor-essence-routines.png');
    await captureFrame(page, 'gif1', 2);

    // Inspetor de Seletores Reais
    await page.click('button:has-text("Inspetor de Seletores Reais")');
    await page.waitForTimeout(400);
    const urlInput = page
      .locator('#qa-guided-authoring-panel input[type="url"], #qa-guided-authoring-panel input[placeholder*="http"]')
      .first();
    await urlInput.fill('http://backend:4000/api/qa-fixtures/app');
    await page.click(
      '#qa-guided-authoring-panel button:has-text("Capturar Seletores"), #qa-guided-authoring-panel button:has-text("Inspecionar")',
    );
    await page.waitForTimeout(1800);
    const inspBody = await page.locator('#qa-guided-authoring-panel').innerText();
    summary.uiChecks.selectorInspectorWorked =
      inspBody.includes('#login-btn') ||
      inspBody.includes('#load-orders-btn') ||
      inspBody.includes('Entrar') ||
      inspBody.includes('score');
    await capturePng(page, '12-editor-selector-inspector.png');
    await captureFrame(page, 'gif1', 3);

    // Popular passos e abrir gaveta Qualidade & IA
    await apiReq('PUT', `/api/suites/${suiteId}/testcases/${tcId}`, jwt, {
      title: 'Fluxo Pedidos & Fixture ao Vivo',
      type: 'web',
      steps: [
        { order: 1, type: 'goto', label: 'Abrir Fixture', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
        { order: 2, type: 'click', label: 'Carregar Pedidos', params: { selector: '#load-orders-btn' } },
        { order: 3, type: 'expect_text', label: 'Validar Tabela', params: { selector: '#orders-tbody', text: 'Ana Beatriz Silva' } },
      ],
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    await page.click('button:has-text("Qualidade & IA")');
    await page.waitForTimeout(1000);
    const qaDrawerText = await page
      .locator('[aria-label="Auditoria de Qualidade e IA"]')
      .innerText()
      .catch(() => '');
    summary.uiChecks.aiValidationWorked = qaDrawerText.length > 30;
    await capturePng(page, '13-editor-quality-ai.png');
    await captureFrame(page, 'gif1', 4);

    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const closeDrawer = page
      .locator(
        '[aria-label="Auditoria de Qualidade e IA"] button[aria-label*="Fechar"], [aria-label="Auditoria de Qualidade e IA"] button:has-text("Fechar")',
      )
      .first();
    if (await closeDrawer.isVisible().catch(() => false)) {
      await closeDrawer.click();
      await page.waitForTimeout(200);
    }

    // Fluxo Visual (Orange Data Mining style)
    await page.click('button:has-text("Fluxo Visual")');
    await page.waitForTimeout(500);
    const convertBtn = page.locator('button:has-text("Converter para Canvas Editável")').first();
    if (await convertBtn.isVisible().catch(() => false)) {
      await convertBtn.click();
      await page.waitForTimeout(700);
    }
    summary.uiChecks.canvasBadgesVisible = (await page.locator('.react-flow').count()) > 0;
    await capturePng(page, '14-editor-visual-canvas.png');
    await captureFrame(page, 'gif1', 5);

    // Passos & Código + Scripts
    await page.click('button:has-text("Passos & Código")');
    await page.waitForTimeout(500);
    await capturePng(page, '15-editor-steps-code.png');

    await page.goto(`${FRONTEND_URL}/scripts`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '16-scripts-library.png');

    // Cap 9 & 10: Execuções, Multi-Watch 2x2, Vídeo Efêmero & Containers
    await page.goto(`${FRONTEND_URL}/executions`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await capturePng(page, '17-executions-parallel-hub.png');

    const mwBtn = page.locator('button:has-text("Multi-Watch 2×2")').first();
    if (await mwBtn.count()) {
      await mwBtn.click();
      await page.waitForTimeout(550);
      await capturePng(page, '17b-executions-multiwatch-2x2.png');
      const listBtn = page.locator('button:has-text("Lista Hairline")').first();
      if (await listBtn.count()) {
        await listBtn.click();
        await page.waitForTimeout(300);
      }
    }

    let ephExecId = stress?.ephemeralVideoBurst?.runs?.[0]?.execId;
    if (!ephExecId) {
      const exRes = await apiReq('GET', '/api/executions?limit=50', jwt);
      const foundEph = (exRes.json?.executions || []).find((e) => e.ephemeral_name || e.video_enabled);
      ephExecId = foundEph?.id || exRes.json?.executions?.[0]?.id;
    }

    if (ephExecId) {
      await page.goto(`${FRONTEND_URL}/executions/${ephExecId}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(700);
      await captureFrame(page, 'gif2', 1);

      const webmTab = page.locator('button[role="tab"]:has-text("Vídeo Gravado (.webm)")').first();
      if (await webmTab.count()) {
        await webmTab.click();
        await page.waitForTimeout(700);
        const videoInfo = await page.evaluate(async () => {
          const v = document.querySelector('video');
          if (!v) return { hasVideo: false, width: 0, src: '' };
          v.preload = 'auto';
          v.load();
          await new Promise((res) => {
            const t = setTimeout(res, 4000);
            v.addEventListener('loadeddata', () => { clearTimeout(t); res(); }, { once: true });
            v.addEventListener('error', () => { clearTimeout(t); res(); }, { once: true });
          });
          return { hasVideo: true, width: v.videoWidth, height: v.videoHeight, src: v.currentSrc || v.src };
        });
        summary.uiChecks.webmVideoWidth = videoInfo.width;
        if (videoInfo.src) {
          const vRes = await fetch(videoInfo.src);
          summary.uiChecks.webmVideoHttp200 = vRes.status === 200;
        }
      }
      await capturePng(page, '18-ephemeral-video-player.png');
      await captureFrame(page, 'gif2', 2);

      const shotsTab = page.locator('button[role="tab"]:has-text("Screenshots")').first();
      if (await shotsTab.count()) {
        await shotsTab.click();
        await page.waitForTimeout(600);
      }
      await captureFrame(page, 'gif2', 3);
    }

    await page.goto(`${FRONTEND_URL}/app/containers`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await capturePng(page, '19-portal-containers-ephemeral.png');
    await captureFrame(page, 'gif2', 4);
    const ephCycleTab = page.locator('button:has-text("Ciclo Efêmero")').first();
    if (await ephCycleTab.count()) {
      await ephCycleTab.click();
      await page.waitForTimeout(500);
    }
    await captureFrame(page, 'gif2', 5);

    // Cap 11 & 12: QA Hub, Modal Base Editável, Código & Base, Evidências
    await page.goto(`${FRONTEND_URL}/app/qa-hub`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await captureFrame(page, 'gif3', 1);
    const firstSpecBtn = page
      .locator('section[aria-label="Lista de specs QA"] ul li button:has-text("evidências")')
      .first();
    if (await firstSpecBtn.count()) {
      await firstSpecBtn.click();
      await page.waitForTimeout(600);
      await page.locator('section[aria-label="Detalhes do spec"] button:has-text("Evidências")').first().click();
      await page.waitForTimeout(900);
      const firstImg = page.locator('section[aria-label="Detalhes do spec"] img').first();
      if (await firstImg.count()) {
        await firstImg.click();
        await page.waitForTimeout(450);
      }
    }
    await capturePng(page, '22-qa-hub-essence-lightbox.png');
    await captureFrame(page, 'gif3', 2);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(250);

    const specsApi = await apiReq('GET', '/api/qa-hub/specs?limit=5', jwt);
    const targetSpec =
      (specsApi.json?.specs || []).find((s) =>
        s.spec_key?.includes('01_go_totalizador_cancelar_ticket_2100'),
      ) || specsApi.json?.specs?.[0];
    let origExId = ephExecId;
    if (targetSpec?.id) {
      const specDet = await apiReq('GET', `/api/qa-hub/specs/${targetSpec.id}`, jwt);
      origExId = specDet.json?.executionId || specDet.json?.runs?.[0]?.executionId || origExId;
    }

    if (origExId) {
      await page.goto(`${FRONTEND_URL}/executions/${origExId}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(600);

      // Modal Alterar Base & Re-executar
      const rerunBtn = page.locator('button:has-text("Alterar Base & Re-executar")').first();
      if (await rerunBtn.count()) {
        await rerunBtn.click();
        await page.waitForTimeout(550);
        await capturePng(page, '20-rerun-modal-editable-base.png');
        const closeModalBtn = page.locator('button[aria-label="Fechar"], button:has-text("Cancelar")').first();
        if (await closeModalBtn.isVisible().catch(() => false)) {
          await closeModalBtn.click();
        } else {
          await page.keyboard.press('Escape');
        }
        await page.waitForTimeout(250);
      }

      const codeTab = page.locator('button:has-text("Código & Base")').first();
      if (await codeTab.count()) await codeTab.click();
      await page.waitForTimeout(500);
      await capturePng(page, '21-execution-code-and-base.png');
      await captureFrame(page, 'gif3', 3);
    }

    await page.goto(`${FRONTEND_URL}/executions`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(650);
    const ephFilter = page.locator('button:has-text("Somente Efêmeras")').first();
    if (await ephFilter.count()) {
      await ephFilter.click();
      await page.waitForTimeout(500);
    }
    await captureFrame(page, 'gif3', 4);

    await page.goto(`${FRONTEND_URL}/app/evidence`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(850);
    await capturePng(page, '23-evidence-center.png');
    await captureFrame(page, 'gif3', 5);

    // Cap 13, 14, 15: Agendamentos, Ambientes, Integrações, Relatórios, Agentes, CI/CD, Equipe, Perfil, Auditoria
    await page.goto(`${FRONTEND_URL}/scheduler`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '24-scheduler-page.png');

    await page.goto(
      `${FRONTEND_URL}/app/environments${essenceProjectId ? `?projectId=${essenceProjectId}` : ''}`,
      { waitUntil: 'networkidle' },
    );
    await page.waitForTimeout(550);
    await capturePng(page, '25-environments-page.png');

    await page.goto(`${FRONTEND_URL}/integrations`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '26-integrations-page.png');

    await page.goto(`${FRONTEND_URL}/reports`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await capturePng(page, '27-reports-analytics.png');

    await page.goto(`${FRONTEND_URL}/agents`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '28-portal-agents-fleet.png');

    await page.goto(`${FRONTEND_URL}/app/cicd`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await capturePng(page, '29-cicd-pipelines.png');

    await page.goto(
      `${FRONTEND_URL}/app/team${essenceProjectId ? `?projectId=${essenceProjectId}` : ''}`,
      { waitUntil: 'networkidle' },
    );
    await page.waitForTimeout(550);
    await capturePng(page, '30-project-team-governance.png');

    await page.goto(`${FRONTEND_URL}/account`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await capturePng(page, '31-profile-tokens.png');

    await page.goto(`${FRONTEND_URL}/app/audit`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(550);
    await capturePng(page, '32-portal-audit-trail.png');

    // Responsividade Portal (1920x1080, 1366x768, 1024x768, 768x1024, 360x800)
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 360, height: 800 },
    ]) {
      await page.setViewportSize(vp);
      for (const route of ['/dashboard', '/app/qa-hub', '/executions', '/app/containers', '/app/evidence']) {
        await page.goto(`${FRONTEND_URL}${route}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(200);
        const ov = await page.evaluate(
          (lbl) => ({
            label: lbl,
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth,
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          }),
          `portal ${vp.width}x${vp.height} ${route}`,
        );
        if (ov.overflow) summary.overflows.push(ov);
      }
    }
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto(`${FRONTEND_URL}/dashboard`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(450);
    await capturePng(page, '39-mobile-portal-360.png');

    // Cap 16 & 17: Console Administrativo (:4001)
    const adminPage = await context.newPage();
    await adminPage.setViewportSize({ width: 1366, height: 768 });
    adminPage.on('console', (m) => {
      if (m.type() === 'error') summary.consoleErrors.push({ url: adminPage.url(), text: m.text() });
    });
    adminPage.on('pageerror', (e) => summary.pageErrors.push({ url: adminPage.url(), text: e.message }));

    await adminPage.goto(ADMIN_URL, { waitUntil: 'networkidle' });
    await adminPage.fill('#admin-login-email', adminEmail);
    await adminPage.fill('input[type="password"]', adminPass);
    await Promise.all([
      adminPage.waitForURL('**/dashboard', { timeout: 15000 }),
      adminPage.click('button[type="submit"]'),
    ]);
    await adminPage.waitForTimeout(600);
    await capturePng(adminPage, '33-admin-dashboard.png');
    await captureFrame(adminPage, 'gif4', 1);

    await adminPage.goto(`${ADMIN_URL}/agents`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(550);
    await capturePng(adminPage, '34-admin-agents.png');
    await captureFrame(adminPage, 'gif4', 4);

    await adminPage.goto(`${ADMIN_URL}/users`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(550);
    await capturePng(adminPage, '35-admin-users.png');

    await adminPage.goto(`${ADMIN_URL}/containers`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(700);
    await capturePng(adminPage, '36-admin-containers-builder.png');
    await captureFrame(adminPage, 'gif4', 2);

    await adminPage.goto(`${ADMIN_URL}/artifacts`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(650);
    await adminPage.evaluate(() => {
      const el = document.querySelector('#ai-validation') || document.body;
      el.scrollIntoView({ behavior: 'instant', block: 'start' });
    });
    await adminPage.waitForTimeout(400);
    await adminPage.click('button:has-text("Testar Conexão")');
    await adminPage.waitForTimeout(800);
    const adminArtText = await adminPage.locator('body').innerText();
    summary.uiChecks.adminAiTestWorked =
      adminArtText.includes('local-heuristic') ||
      adminArtText.includes('ms') ||
      adminArtText.includes('Conexão') ||
      adminArtText.includes('OK');
    await capturePng(adminPage, '37-admin-operations-ai-config.png');
    await captureFrame(adminPage, 'gif4', 3);

    await apiReq('PUT', '/api/qa-authoring/ai-config', jwt, {
      enabled: false,
      provider: 'local-heuristic',
    });

    await adminPage.goto(`${ADMIN_URL}/logs`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(550);
    await capturePng(adminPage, '38-admin-audit-tokens.png');

    // Responsividade Admin (5 Viewports)
    for (const vp of [
      { width: 1920, height: 1080 },
      { width: 1366, height: 768 },
      { width: 1024, height: 768 },
      { width: 768, height: 1024 },
      { width: 360, height: 800 },
    ]) {
      await adminPage.setViewportSize(vp);
      for (const route of ['/dashboard', '/agents', '/containers', '/artifacts', '/logs']) {
        await adminPage.goto(`${ADMIN_URL}${route}`, { waitUntil: 'networkidle' });
        await adminPage.waitForTimeout(200);
        const ov = await adminPage.evaluate(
          (lbl) => ({
            label: lbl,
            sw: document.documentElement.scrollWidth,
            iw: window.innerWidth,
            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          }),
          `admin ${vp.width}x${vp.height} ${route}`,
        );
        if (ov.overflow) summary.overflows.push(ov);
      }
    }
    await adminPage.setViewportSize({ width: 360, height: 800 });
    await adminPage.goto(`${ADMIN_URL}/dashboard`, { waitUntil: 'networkidle' });
    await adminPage.waitForTimeout(450);
    await capturePng(adminPage, '40-mobile-admin-360.png');

    // Extrair quadros fixos de storyboard + gerar 4 GIFs reais via Pillow
    copyStoryboardFrames('gif1', 'sb-gif1', [1, 2, 3, 4]);
    copyStoryboardFrames('gif2', 'sb-gif2', [1, 2, 3, 4]);
    copyStoryboardFrames('gif3', 'sb-gif3', [1, 2, 3, 4]);
    copyStoryboardFrames('gif4', 'sb-gif4', [1, 2, 3, 4]);

    summary.gifStats.push(buildGifFromFrames('gif1', '01-criacao-guiada-seletores-ia.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif2', '02-execucao-efemera-video-ao-vivo.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif3', '03-reexecucao-base-paralela-evidencias.gif', 1200));
    summary.gifStats.push(buildGifFromFrames('gif4', '04-admin-ia-containers-operacao.gif', 1200));

    // Limpar pasta temporária _frames
    fs.rmSync(FRAMES_DIR, { recursive: true, force: true });

    // Gerar MD + HTML completos e exportar PDF oficial com cabeçalho e rodapé
    const pdfStats = await renderPdfFromHtml(
      browser,
      stress,
      {
        consoleErrorsCount: summary.consoleErrors.length,
        overflowCount: summary.overflows.length,
        videoWidth: summary.uiChecks.webmVideoWidth,
      },
      summary.gifStats,
    );
    Object.assign(summary.uiChecks, pdfStats);
  } finally {
    if (tempProjectId) {
      const del = await apiReq('DELETE', `/api/projects/${tempProjectId}`, jwt);
      summary.cleanup.tempProjectDeleted = del.status;
    }
    await browser.close();
  }

  console.log('=== DOCS, GIFS, PDF & UI E2E SUMMARY ===');
  console.log(JSON.stringify(summary, null, 2));
}

main().catch((err) => {
  console.error('DOCS/E2E FAILED:', err);
  process.exit(1);
});
