// Controlled local verification; no Essence endpoints, data or integrations.
const { readFileSync, writeFileSync, mkdirSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../agent/node_modules/@playwright/test');
const env = Object.fromEntries(readFileSync('.verification/.env', 'utf8').trim().split(/\r?\n/).map(line => { const i = line.indexOf('='); return [line.slice(0, i).replace(/^\uFEFF/, ''), line.slice(i + 1)]; }));
const base = 'http://localhost:14000';
const web = 'http://localhost:15173';
const measurements = [];
let token = '';
async function request(method, route, body, status = 200, auth = token) {
  const started = performance.now();
  const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + auth } : {}) }, body: body === undefined ? undefined : JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const data = await response.json();
  if (route === '/api/qa-authoring/preview') measurements.push({ method, endpoint: route, status: response.status, durationMs: Math.round(performance.now() - started) });
  assert.equal(response.status, status, `${method} ${route}: status inesperado`);
  return data;
}
async function until(load, matches, timeout = 90000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { const result = await load(); if (matches(result)) return result; await new Promise(resolve => setTimeout(resolve, 300)); }
  throw new Error('Estado esperado não observado no prazo');
}
class GuidedAuthoringPage {
  constructor(page) { this.page = page; }
  async open(suite, tc) {
    await this.page.goto(`${web}/suites/${suite}/testcases/${tc}/editor`);
    await this.page.getByRole('button', { name: 'Criação guiada QA', exact: true }).click();
  }
  async fillDesign() {
    await this.page.getByLabel('Objetivo do teste', { exact: true }).fill('Conferir entrada local');
    await this.page.getByLabel('Regra de negócio', { exact: true }).fill('A entrada apresenta uma orientação clara');
    await this.page.getByLabel('Pré-condições e dados necessários').fill('Instância local isolada sem dados reais');
    await this.page.getByLabel('Endereço no ambiente de teste').fill('{{WEB_URL}}/login');
    await this.page.getByLabel('Texto que deve estar visível').fill('Entrar na plataforma');
  }
}
async function main() {
  await until(() => request('GET', '/api/health'), data => data.db === 'ok');
  token = (await request('POST', '/api/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })).token;
  const design = { objective: 'Consultar saúde local', businessRule: 'O banco está disponível', preconditions: 'Instância isolada', template: 'api-contract', url: '{{API_URL}}/api/health', expectedStatus: 200, expectedBody: '{"status":"ok","db":"ok"}' };
  const unauthorized = await request('POST', '/api/qa-authoring/preview', design, 401, '');
  assert.ok(unauthorized.error);
  const preview = await request('POST', '/api/qa-authoring/preview', design);
  assert.equal(preview.source.version, 1); assert.equal(preview.steps[0].params.expectedStatus, '200');
  const invalid = await request('POST', '/api/qa-authoring/preview', { ...design, expectedBody: '{}' }, 422);
  assert.ok(invalid.error);
  const suffix = randomUUID().slice(0, 8);
  const password = randomUUID();
  const viewer = (await request('POST', '/api/users', { name: 'QA leitura temporário', email: `qa-${suffix}@gostate.test`, password, role: 'viewer' }, 201)).user;
  try {
    const viewerToken = (await request('POST', '/api/auth/login', { email: viewer.email, password })).token;
    const denied = await request('POST', '/api/qa-authoring/preview', design, 403, viewerToken);
    assert.ok(denied.error);
  } finally { await request('DELETE', `/api/users/${viewer.id}`); }
  const project = (await request('POST', '/api/projects', { name: `Autoria QA local ${suffix}` }, 201)).project;
  const suite = (await request('POST', `/api/projects/${project.id}/suites`, { name: 'Criação guiada' }, 201)).suite;
  const environment = (await request('POST', `/api/projects/${project.id}/environments`, { name: 'Isolado', variables: [{ key: 'API_URL', value: 'http://backend:4000', secret: false }, { key: 'WEB_URL', value: 'http://frontend', secret: false }] }, 201)).data;
  const apiCase = (await request('POST', `/api/suites/${suite.id}/testcases`, { title: 'Contrato gerado', ...preview }, 201)).test_case;
  const uiCase = (await request('POST', `/api/suites/${suite.id}/testcases`, { title: 'Página criada pelo formulário', steps: [] }, 201)).test_case;
  const results = [];
  const browser = await chromium.launch({ executablePath: 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.addInitScript(({ token }) => localStorage.setItem('gostate:token', token), { token });
    const form = new GuidedAuthoringPage(page);
    for (const width of [1366, 360]) {
      await page.setViewportSize({ width, height: 900 });
      await form.open(suite.id, uiCase.id); await form.fillDesign();
      if (width === 1366) {
        let release;
        let received;
        const held = new Promise(resolve => { release = resolve; });
        const intercepted = new Promise(resolve => { received = resolve; });
        await page.route('**/api/qa-authoring/preview', async route => { received(); await held; await route.continue(); });
        await page.getByRole('button', { name: 'Conferir passos gerados' }).click();
        await intercepted;
        try {
          await expect(page.getByLabel('Objetivo do teste', { exact: true })).toBeDisabled();
          await expect(page.getByLabel('O que deseja verificar?')).toBeDisabled();
        } catch (error) {
          await page.screenshot({ path: 'docs/validation/qa-authoring/race-diagnostic.png', fullPage: true });
          process.stderr.write((await page.locator('body').innerText()).slice(0, 1800) + '\n');
          throw error;
        } finally { release(); }
      } else await page.getByRole('button', { name: 'Conferir passos gerados' }).click();
      await expect(page.getByRole('heading', { name: 'Confira antes de usar' })).toBeVisible();
      await page.unroute('**/api/qa-authoring/preview');
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      const before = await request('GET', `/api/suites/${suite.id}/testcases/${uiCase.id}`);
      assert.equal(before.test_case.steps.length, 0, 'Prévia não pode persistir caso');
      mkdirSync('docs/validation/qa-authoring', { recursive: true });
      await page.screenshot({ path: `docs/validation/qa-authoring/form-${width}.png`, fullPage: true });
      if (width === 360) {
        const replace = page.getByLabel('Substituir os passos e o design guiado atuais deste rascunho pelos da prévia');
        if (await replace.count()) await replace.check();
        await page.getByRole('button', { name: 'Usar passos no rascunho' }).click();
        const saved = page.waitForResponse(response => response.request().method() === 'PUT' && response.url().includes(`/testcases/${uiCase.id}`));
        await page.getByRole('button', { name: 'Salvar', exact: true }).click();
        assert.equal((await saved).status(), 200);
        await page.reload();
        await expect(page.getByRole('heading', { name: uiCase.title, exact: true })).toBeVisible();
      }
    }
  } finally { await browser.close(); }
  const persisted = (await request('GET', `/api/suites/${suite.id}/testcases/${uiCase.id}`)).test_case;
  assert.equal(persisted.steps.length, 3); assert.match(persisted.description, /qa-authoring\/1/);
  for (const tc of [apiCase, uiCase]) {
    await until(() => request('GET', '/api/agents'), data => data.agents.some(agent => agent.status === 'online'));
    const execution = (await request('POST', '/api/executions', { test_case_id: tc.id, environment_id: environment.id, timeout: 30000, screenshot_enabled: true }, 201)).execution;
    const detail = await until(() => request('GET', `/api/executions/${execution.id}`), data => ['passed', 'failed', 'error'].includes(data.execution.status));
    assert.equal(detail.execution.status, 'passed', 'Execução do caso gerado deve passar');
    if (tc === apiCase) assert.ok(detail.artifacts.some(item => item.filename.includes('api-metrics')));
    results.push({ case: tc.title, status: detail.execution.status, executionId: execution.id });
  }
  writeFileSync('docs/validation/qa-authoring/results.json', JSON.stringify({ results, measurements, viewports: [1366, 360], authentication: 'anonymous denied; viewer denied', persistence: 'preview unchanged; applied case saved and reopened', isolated: true }, null, 2));
  process.stdout.write(JSON.stringify({ results, measurements, viewports: [1366, 360] }, null, 2) + '\n');
}
main().catch(error => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
