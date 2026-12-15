// Use the isolated Compose instance started by start-qa-authoring-verification.ps1.
const { readFileSync, mkdirSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const assert = require('node:assert/strict');
const { chromium, expect } = require('../agent/node_modules/@playwright/test');

const site = 'http://localhost:15173';
const api = 'http://localhost:14000';
const output = 'docs/validation/e3-navegacao';
const credentials = Object.fromEntries(readFileSync(process.env.GOSTATE_ISOLATED_ENV ?? '.verification/.env', 'utf8')
  .replace(/^\uFEFF/, '').trim().split(/\r?\n/).map(line => line.split(/=(.*)/s).slice(0, 2)));

async function post(route, body, token, status = 201) {
  const response = await fetch(api + route, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, route);
  return response.json();
}

async function newPage(browser, token, width = 1280) {
  const page = await browser.newPage({ viewport: { width, height: 760 } });
  page.setDefaultTimeout(8000);
  await page.addInitScript(value => localStorage.setItem('gostate:token', value), token);
  return page;
}

async function main() {
  const { token } = await post('/api/auth/login', { email: credentials.ADMIN_EMAIL, password: credentials.ADMIN_PASSWORD }, null, 200);
  const { project } = await post('/api/projects', { name: 'Portal de demonstração' }, token);
  const { project: another } = await post('/api/projects', { name: 'Outro projeto de demonstração' }, token);
  const suitesRoute = `/api/projects/${project.id}/suites`;
  const { suite } = await post(suitesRoute, { name: 'Regressão web', description: 'Coleção de demonstração', order_index: 3 }, token);
  const { test_case: testCase } = await post(`/api/suites/${suite.id}/testcases`, { title: 'Consultar pedidos' }, token);
  const { test_case: draftApiCase } = await post(`/api/suites/${suite.id}/testcases`, {
    title: 'Consultar situação da API', type: 'api', status: 'draft',
  }, token);
  await post(`/api/suites/${suite.id}/testcases`, {
    title: 'Consultar situação antiga', type: 'api', status: 'archived',
  }, token);
  await post('/api/test-plans', { project_id: project.id, name: 'Regressão de pedidos', test_case_ids: [testCase.id] }, token);
  await post(`/api/projects/${project.id}/environments`, { name: 'Homologação QA', variables: [] }, token);
  const email = `leitura-${randomUUID().slice(0, 8)}@gostate.test`;
  const password = randomUUID();
  await post('/api/users', { name: 'Analista QA', email, password, role: 'viewer' }, token);
  await post(`/api/projects/${project.id}/members`, { email, role: 'viewer' }, token);
  const { token: viewerToken } = await post('/api/auth/login', { email, password }, null, 200);
  const modules = [
    { name: 'Planos de teste', path: '/app/test-plans', legacy: 'plans', content: 'Regressão de pedidos', file: 'planos' },
    { name: 'Ambientes', path: '/app/environments', legacy: 'environments', content: 'Homologação QA', file: 'ambientes' },
    { name: 'Equipe do projeto', path: '/app/team', legacy: 'members', content: 'Analista QA', file: 'equipe' },
  ];
  mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ channel: 'msedge' });
  try {
    const page = await newPage(browser, token);
    await page.goto(site + '/app/test-plans');
    await expect(page.getByText('Selecione um projeto para continuar.')).toBeVisible();
    await page.getByLabel('Projeto', { exact: true }).selectOption(project.id);
    for (const module of modules) {
      const destination = site + module.path + '?projectId=' + project.id;
      const link = page.getByRole('link', { name: module.name, exact: true });
      if (module.legacy === 'members' && !(await link.isVisible())) {
        await page.getByRole('button', { name: 'Administrativo', exact: true }).click();
      }
      await link.click();
      await expect(page).toHaveURL(destination);
      await expect(page.getByText(module.content, { exact: true })).toBeVisible();
      await page.screenshot({ path: `${output}/${module.file}.png` });
      await page.goto(`${site}/projects/${project.id}/${module.legacy}`);
      await expect(page).toHaveURL(destination);
      await expect(page.getByText(module.content, { exact: true })).toBeVisible();
    }
    await page.getByLabel('Projeto', { exact: true }).selectOption(another.id);
    await expect(page.getByText('Nenhum membro adicionado')).toBeVisible();
    await page.goBack();
    await expect(page.getByText('Analista QA', { exact: true })).toBeVisible();

    const collectionPath = '/app/test-collections?projectId=' + project.id;
    await page.goto(site + '/projects/' + project.id);
    await expect(page.getByRole('heading', { name: 'Portal de demonstração' })).toBeVisible();
    await page.getByRole('link', { name: 'Ver coleções deste projeto' }).click();
    await expect(page).toHaveURL(site + collectionPath);
    await page.getByRole('button', { name: 'Nova coleção', exact: true }).click();
    await page.getByLabel('Nome da coleção', { exact: true }).fill('Verificação de cadastro');
    await page.getByRole('button', { name: 'Criar coleção', exact: true }).click();
    await expect(page.getByText('Verificação de cadastro', { exact: true })).toBeVisible();

    const regressionCard = page.locator('.card').filter({ has: page.getByRole('button', { name: 'Casos de Regressão web', exact: true }) });
    await regressionCard.getByRole('button', { name: 'Renomear coleção' }).click();
    await regressionCard.getByLabel('Novo nome da coleção').fill('Regressão de compras');
    await regressionCard.getByLabel('Novo nome da coleção').press('Enter');
    await expect(page.getByText('Regressão de compras', { exact: true })).toBeVisible();
    const suitesResponse = await page.request.get(api + suitesRoute, { headers: { Authorization: 'Bearer ' + token } });
    assert.equal(suitesResponse.status(), 200);
    const stored = (await suitesResponse.json()).suites.find(collection => collection.id === suite.id);
    assert.equal(stored.description, 'Coleção de demonstração');
    assert.equal(stored.order_index, 3);

    await page.getByRole('button', { name: 'Casos de Regressão de compras', exact: true }).click();
    await expect(page.getByText('Consultar pedidos', { exact: true })).toBeVisible();
    await page.getByLabel('Buscar casos de teste').fill('inexistente');
    await expect(page.getByText('Nenhum resultado para este filtro')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('Buscar casos de teste')).toHaveValue('inexistente');
    await page.getByRole('button', { name: 'Limpar busca' }).click();
    await page.getByRole('button', { name: 'Casos de Regressão de compras', exact: true }).click();
    await expect(page.getByText('Consultar pedidos', { exact: true })).toBeVisible();
    await page.screenshot({ path: output + '/colecoes.png' });
    await page.getByRole('link', { name: 'Abrir catálogo de casos de Regressão de compras' }).click();
    await expect(page).toHaveURL(site + '/app/test-cases?projectId=' + project.id + '&suiteId=' + suite.id);
    await expect(page.getByRole('link', { name: 'Consultar pedidos' })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole('link', { name: 'Coleções', exact: true })).toHaveAttribute('aria-current', 'page');

    const catalog = site + '/app/test-cases?projectId=' + project.id + '&suiteId=' + suite.id;
    await page.goto(catalog);
    await page.getByRole('searchbox', { name: 'Buscar por título' }).fill('situacao');
    await page.getByRole('combobox', { name: 'Tipo', exact: true }).selectOption('api');
    await page.getByRole('combobox', { name: 'Situação', exact: true }).selectOption('draft');
    const filteredCatalog = catalog + '&q=situacao&type=api&status=draft';
    await expect(page).toHaveURL(filteredCatalog);
    await expect(page.getByRole('status', { name: 'Contagem de casos' })).toHaveText('1 de 3 casos');
    await expect(page.getByRole('link', { name: 'Consultar situação antiga' })).toHaveCount(0);
    await page.screenshot({ path: output + '/catalogo-filtrado.png' });
    await page.getByRole('link', { name: draftApiCase.title }).click();
    await expect(page.getByRole('heading', { name: draftApiCase.title })).toBeVisible();
    await page.getByRole('button', { name: 'Voltar', exact: true }).click();
    await expect(page).toHaveURL(filteredCatalog);
    await page.reload();
    await expect(page.getByRole('status', { name: 'Contagem de casos' })).toHaveText('1 de 3 casos');
    await page.getByRole('combobox', { name: 'Tipo', exact: true }).selectOption('web');
    await expect(page.getByText('Nenhum caso corresponde aos filtros.')).toBeVisible();
    await page.getByRole('button', { name: 'Limpar filtros' }).click();
    await expect(page).toHaveURL(catalog);
    await expect(page.getByRole('status', { name: 'Contagem de casos' })).toHaveText('3 de 3 casos');

    await page.goto(site + '/audit?entity=project&action=create');
    await expect(page).toHaveURL(site + '/app/audit?entity=project&action=create');
    await expect(page.getByRole('heading', { name: 'Auditoria', exact: true })).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Entidade' })).toHaveValue('project');
    await expect(page.getByRole('table')).toBeVisible();
    await page.screenshot({ path: output + '/auditoria.png' });
    await page.goto(site + '/app/audit?entity=project&page=99999');
    await expect(page.getByText('Esta página não está disponível para os filtros atuais.')).toBeVisible();
    await page.getByRole('button', { name: 'Voltar à primeira página' }).click();
    await expect(page).toHaveURL(site + '/app/audit?entity=project');

    const mobile = await newPage(browser, token, 360);
    for (const module of modules) {
      await mobile.goto(site + module.path + '?projectId=' + project.id);
      await expect(mobile.getByText(module.content, { exact: true })).toBeVisible();
      const fits = await mobile.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1);
      assert.equal(fits, true, `Overflow horizontal em ${module.name}`);
    }
    await mobile.screenshot({ path: `${output}/equipe-360.png` });
    await mobile.goto(site + collectionPath);
    await mobile.getByRole('button', { name: 'Casos de Regressão de compras', exact: true }).click();
    await expect(mobile.getByText('Consultar pedidos', { exact: true })).toBeVisible();
    assert.equal(await mobile.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true);
    await mobile.screenshot({ path: output + '/colecoes-360.png' });
    await mobile.goto(filteredCatalog);
    await expect(mobile.getByRole('link', { name: draftApiCase.title })).toBeVisible();
    assert.equal(await mobile.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true);
    await mobile.getByRole('searchbox', { name: 'Buscar por título' }).scrollIntoViewIfNeeded();
    await mobile.screenshot({ path: output + '/catalogo-filtrado-360.png' });
    await mobile.goto(site + '/app/audit?entity=project');
    await expect(mobile.getByRole('table')).toBeVisible();
    assert.equal(await mobile.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true);

    const viewer = await newPage(browser, viewerToken);
    await viewer.goto(site + '/app/team?projectId=' + project.id);
    await expect(viewer.getByText('Analista QA', { exact: true })).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Convidar' })).toHaveCount(0);
    await viewer.goto(site + '/app/team?projectId=' + another.id);
    await expect(viewer.getByText('Projeto indisponível.', { exact: true })).toBeVisible();
    await viewer.goto(site + collectionPath);
    await expect(viewer.getByText('Regressão de compras', { exact: true })).toBeVisible();
    await expect(viewer.getByRole('button', { name: 'Nova coleção' })).toHaveCount(0);
    await post(suitesRoute, { name: 'Criação negada' }, viewerToken, 403);
    await viewer.goto(site + '/app/audit');
    await expect(viewer.getByRole('alert')).toHaveText('Acesso à auditoria restrito a administradores.');
    const deniedAudit = await viewer.request.get(api + '/api/audit', { headers: { Authorization: 'Bearer ' + viewerToken } });
    assert.equal(deniedAudit.status(), 403);
    console.info('E3: filtros combinados, contagem, retorno do editor, recarga, auditoria, acesso de leitura e 360 px verificados. Planos, Ambientes, Equipe e Coleções passaram na regressão.');
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
