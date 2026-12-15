// The fixture lives only in the isolated Compose frontend. See docs/validation/e4-campo-obrigatorio.
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../agent/node_modules/@playwright/test');

const api = 'http://localhost:14000';
const web = 'http://localhost:15173';
const output = 'docs/validation/e4-campo-obrigatorio';
const env = Object.fromEntries(readFileSync(process.env.GOSTATE_ISOLATED_ENV ?? '.verification/.env', 'utf8')
  .replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => line.split(/=(.*)/s).slice(0, 2)));
const measurements = [];
let token;

async function request(method, route, body, status = 200) {
  const started = performance.now();
  const response = await fetch(api + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const result = await response.json();
  if (route === '/api/qa-authoring/preview') measurements.push({ status: response.status, ms: Math.round(performance.now() - started) });
  assert.equal(response.status, status, route);
  return result;
}

async function main() {
  token = (await request('POST', '/api/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })).token;
  const design = {
    template: 'web-required-field',
    objective: 'Verificar aviso no cadastro fictício',
    businessRule: 'Ao salvar sem nome, a tela deve exibir a mensagem prevista.',
    preconditions: 'Formulário local com massa fictícia.',
    url: '{{WEB_URL}}/fixture-required-field.html',
    fieldLabel: 'Nome completo',
    submitLabel: 'Salvar cadastro',
    expectedText: 'Informe o nome completo.',
  };
  const invalid = await request('POST', '/api/qa-authoring/preview', { ...design, submitLabel: '' }, 422);
  assert.match(invalid.error, /botão/);
  const preview = await request('POST', '/api/qa-authoring/preview', design);
  assert.equal(preview.source.template, design.template);
  assert.equal(preview.steps.length, 6);

  const { project } = await request('POST', '/api/projects', { name: 'Formulários QA ' + randomUUID().slice(0, 8) }, 201);
  const { suite } = await request('POST', `/api/projects/${project.id}/suites`, { name: 'Validação de cadastro' }, 201);
  const { data: environment } = await request('POST', `/api/projects/${project.id}/environments`, {
    name: 'Teste isolado', variables: [{ key: 'WEB_URL', value: 'http://frontend', secret: false }],
  }, 201);
  const casesRoute = `/api/suites/${suite.id}/testcases`;
  const { test_case: good } = await request('POST', casesRoute, { title: 'Campo obrigatório no cadastro', status: 'draft' }, 201);
  mkdirSync(output, { recursive: true });

  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(10000);
    await page.addInitScript(value => localStorage.setItem('gostate:token', value), token);
    await page.goto(`${web}/suites/${suite.id}/testcases/${good.id}/editor`);
    await page.getByRole('button', { name: 'Criação guiada QA', exact: true }).click();
    await page.getByLabel('O que deseja verificar?').selectOption(design.template);
    for (const [label, value] of [
      ['Objetivo do teste', design.objective], ['Regra de negócio', design.businessRule],
      ['Pré-condições e dados necessários', design.preconditions], ['Endereço no ambiente de teste', design.url],
      ['Nome do campo obrigatório', design.fieldLabel], ['Nome do botão de envio', design.submitLabel],
      ['Texto que deve estar visível', design.expectedText],
    ]) await page.getByLabel(label, { exact: true }).fill(value);

    const pendingPreview = page.waitForResponse(response => response.url().endsWith('/api/qa-authoring/preview') && response.request().method() === 'POST');
    await page.getByRole('button', { name: 'Conferir passos gerados' }).click();
    const shownPreview = await pendingPreview;
    assert.equal(shownPreview.status(), 200);
    assert.deepEqual((await shownPreview.json()).steps, preview.steps);
    const heading = page.getByRole('heading', { name: 'Confira antes de usar' });
    await expect(heading).toBeVisible();
    await expect(page.getByText('Conferir que o aviso ainda não aparece', { exact: true })).toBeVisible();
    assert.deepEqual((await request('GET', casesRoute + '/' + good.id)).test_case.steps, []);
    await heading.scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/preview-desktop.png' });

    await page.setViewportSize({ width: 360, height: 850 });
    await heading.scrollIntoViewIfNeeded();
    assert.equal(await page.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true);
    await page.screenshot({ path: output + '/preview-mobile.png' });
    const apply = page.getByRole('button', { name: 'Usar passos no rascunho' });
    await expect(apply).toBeEnabled();
    await apply.click();
    const save = page.waitForResponse(response => response.url().endsWith('/testcases/' + good.id) && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Salvar', exact: true }).click();
    assert.equal((await save).status(), 200);
  } finally {
    await browser.close();
  }

  const saved = (await request('GET', casesRoute + '/' + good.id)).test_case;
  assert.deepEqual(saved.steps.map(step => step.type), preview.steps.map(step => step.type));
  assert.match(saved.description, /web-required-field/);
  const badPreview = await request('POST', '/api/qa-authoring/preview', { ...design, url: design.url + '?sem-aviso=1' });
  const { test_case: bad } = await request('POST', casesRoute, { title: 'Controle sem aviso', ...badPreview }, 201);
  await expect.poll(async () => (await request('GET', '/api/agents')).agents.some(agent => agent.status === 'online'), { timeout: 30000 }).toBe(true);
  const results = [];
  for (const [tc, status] of [[saved, 'passed'], [bad, 'failed']]) {
    const { execution } = await request('POST', '/api/executions', {
      test_case_id: tc.id, environment_id: environment.id, timeout: 20000, screenshot_enabled: true,
    }, 201);
    let final;
    await expect.poll(async () => {
      final = await request('GET', '/api/executions/' + execution.id);
      return final.execution.status;
    }, { timeout: 50000 }).toBe(status);
    if (status === 'failed') {
      const errors = final.steps.filter(step => step.status === 'failed').map(step => step.error_message).join('\n');
      assert.match(errors, /toBeVisible/);
      assert.match(errors, /Informe o nome completo/);
    }
    results.push({ case: tc.title, status: final.execution.status });
  }
  writeFileSync(output + '/results.json', JSON.stringify({ results, measurements, viewportWidths: [1366, 360] }, null, 2));
  console.info(JSON.stringify({ results, measurements }));
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
