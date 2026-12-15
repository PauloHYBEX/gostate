const assert = require('node:assert/strict');
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { randomUUID } = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { resolve } = require('node:path');
const { chromium, expect } = require('../agent/node_modules/@playwright/test');
const exec = promisify(execFile);

const output = 'docs/validation/essence-ephemeral';
const api = 'http://localhost:14000';
const web = 'http://localhost:15173';
const profile = {
  recipe: 'essence-windows-kiri-v1',
  frontend: { ref: 'refs/remotes/origin/Dez26/fix-lancamento-ticket-go-2127', commit: '5a61b4421eaa8b4c0fdf2969ba911b8481ef8db4' },
  backend: { ref: 'refs/remotes/origin/master', commit: 'ed7133a9051706fea61e16052080c3dc94734c04' },
  seedAlias: null,
};
const env = Object.fromEntries(readFileSync(process.env.GOSTATE_ISOLATED_ENV ?? '.verification/.env', 'utf8')
  .replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => /^[A-Z_]+=/.test(line))
  .map(line => line.split(/=(.*)/s).slice(0, 2)));
const timings = [];
let token;

async function request(method, route, body, status = 200, auth = token) {
  const startedAt = performance.now();
  const response = await fetch(api + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(auth ? { Authorization: 'Bearer ' + auth } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  if (/\/(ephemeral-profile|ephemeral-runs)$/.test(route)) timings.push({ route: route.split('/').at(-1), method, status: response.status, ms: Math.round(performance.now() - startedAt) });
  assert.equal(response.status, status, `${method} ${route}`);
  return response.json();
}

async function main() {
  token = (await request('POST', '/api/auth/login', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })).token;
  const { project } = await request('POST', '/api/projects', { name: 'Validação do perfil 2127 ' + randomUUID().slice(0, 6) }, 201);
  const route = `/api/projects/${project.id}/ephemeral-profile`;
  const runsRoute = `/api/projects/${project.id}/ephemeral-runs`;
  assert.equal((await request('GET', route)).state, 'unconfigured');
  assert.ok((await request('GET', route, undefined, 401, '')).error);
  for (const invalid of [
    { ...profile, frontend: { ...profile.frontend, commit: 'main' } },
    { ...profile, seedAlias: 'Server=shared;Database=production' },
    { ...profile, command: 'start custom' },
  ]) {
    const failure = await request('PUT', route, invalid, 422);
    assert.ok(failure.error);
  }

  const browser = await chromium.launch({ channel: 'msedge' });
  mkdirSync(output, { recursive: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });
    page.setDefaultTimeout(8000);
    await page.addInitScript(value => localStorage.setItem('gostate:token', value), token);
    await page.goto(web + '/app/environments?projectId=' + project.id);
    for (const [label, value] of [
      ['Referência do frontend', profile.frontend.ref], ['Commit do frontend', profile.frontend.commit],
      ['Referência da API', profile.backend.ref], ['Commit da API', profile.backend.commit],
    ]) await page.getByLabel(label, { exact: true }).fill(value);
    const saved = page.waitForResponse(response => response.url().endsWith(route) && response.request().method() === 'PUT');
    await page.getByRole('button', { name: 'Salvar perfil efêmero' }).click();
    const saveResponse = await saved;
    assert.equal(saveResponse.status(), 200);
    assert.deepEqual((await saveResponse.json()).profile, profile);
    await expect(page.getByText('Perfil configurado', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Executar 3 cenários reais' }).click();
    await expect(page.getByText('Aguardando trabalhador local', { exact: true })).toBeVisible();
    assert.ok((await request('POST', runsRoute, undefined, 409)).error);
    await exec(process.execPath, ['scripts/essence-ephemeral-worker.cjs', '--isolated'], {
      timeout: 30000, windowsHide: true,
      env: { ...process.env, GOSTATE_LOCAL_ENV: resolve(process.env.GOSTATE_ISOLATED_ENV ?? '.verification/.env') },
    });
    await expect(page.getByText('Execução bloqueada na preparação', { exact: true })).toBeVisible();
    await expect(page.getByText(/API real do Essence indisponível/)).toBeVisible();
    const run = (await request('GET', runsRoute)).run;
    assert.equal(run.state, 'blocked');
    assert.equal(run.result.scenarios.length, 3);
    assert.ok(run.result.scenarios.every(scenario => scenario.status === 'skipped'));
    if (run.result.cleanupAt) {
      assert.match(run.result.message, /Frontend da branch iniciado/);
      const remaining = Date.parse(run.result.cleanupAt) - Date.now();
      assert.ok(remaining > 285000 && remaining <= 300000, 'Descarte deve ocorrer em cinco minutos');
    }
    await page.getByText('Execução bloqueada na preparação', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/pipe-desktop.png' });
    await page.setViewportSize({ width: 360, height: 900 });
    await page.reload();
    await expect(page.getByLabel('Commit do frontend')).toHaveValue(profile.frontend.commit);
    assert.equal(await page.locator('main').evaluate(main => main.scrollWidth <= main.clientWidth + 1), true);
    await page.getByText('Execução bloqueada na preparação', { exact: true }).scrollIntoViewIfNeeded();
    await page.screenshot({ path: output + '/pipe-mobile.png' });
  } finally { await browser.close(); }

  const saved = await request('GET', route);
  assert.deepEqual(saved.profile, profile);
  assert.equal(saved.state, 'configured');
  const viewer = { name: 'Leitura QA', email: randomUUID() + '@gostate.test', password: randomUUID(), role: 'viewer' };
  await request('POST', '/api/users', viewer, 201);
  const viewerToken = (await request('POST', '/api/auth/login', { email: viewer.email, password: viewer.password })).token;
  assert.ok((await request('GET', route, undefined, 403, viewerToken)).error);
  await request('POST', `/api/projects/${project.id}/members`, { email: viewer.email, role: 'viewer' }, 201);
  assert.deepEqual((await request('GET', route, undefined, 200, viewerToken)).profile, profile);
  assert.ok((await request('PUT', route, profile, 403, viewerToken)).error);
  assert.ok((await request('POST', runsRoute, undefined, 403, viewerToken)).error);
  assert.ok((await request('POST', '/api/ephemeral-worker/claim', undefined, 403, viewerToken)).error);
  const run = (await request('GET', runsRoute)).run;
  writeFileSync(output + '/resultado-pipe-isolado.json', JSON.stringify({ profile, timings, viewportWidths: [1366, 360], state: run.state, result: run.result }, null, 2) + '\n');
  console.info('Perfil, envio pelo painel, retorno do trabalhador, execução duplicada, escopo e 360 px verificados. Cenários bloqueados pela API real indisponível.');
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
