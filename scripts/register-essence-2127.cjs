const assert = require('node:assert/strict');
const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { Script } = require('node:vm');
const { setTimeout: delay } = require('node:timers/promises');

const root = join(__dirname, '..');
const source = join(root, 'qa-adapters', 'essence', '2127');
const projectName = 'Essence QA — Piloto 2127 simulado';
const filename = 'essence-2127-campos-obrigatorios-simulacao.spec.js';
const caseIds = ['2127-CT01', '2127-CT02', '2127-CT03', '2127-CT04'];
const flags = new Set(process.argv.slice(2));
const isolated = flags.has('--isolated');
const api = isolated ? 'http://localhost:14000' : 'http://localhost:4000';
const web = isolated ? 'http://localhost:15173' : 'http://localhost:5173';
let token;

function readEnvironment(file) {
  return Object.fromEntries(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    .split(/\r?\n/).filter(line => /^[A-Z_][A-Z0-9_]*=/.test(line))
    .map(line => {
      const separator = line.indexOf('=');
      return [line.slice(0, separator), line.slice(separator + 1)];
    }));
}

function buildScript() {
  const fixture = readFileSync(join(source, 'formulario-simulado.html'), 'utf8');
  const suite = readFileSync(join(source, 'validacao-pedidos.spec.cjs'), 'utf8').replace(/^\uFEFF/, '');
  const content = `const gostate2127Fixture = ${JSON.stringify(fixture)};\n${suite}`;
  new Script(content, { filename });
  for (const id of caseIds) assert.ok(suite.includes(`qa('${id}`), `Cenário ausente: ${id}`);
  return content;
}

async function request(route, { method = 'GET', body, status = 200 } = {}) {
  const response = await fetch(api + route, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.equal(response.status, status, `${method} ${route} respondeu ${response.status}; esperado ${status}`);
  return response.json();
}

async function waitFor(load, accept, timeout, description) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const value = await load();
    if (accept(value)) return value;
    await delay(600);
  }
  throw new Error(description);
}

async function install(content) {
  const { projects } = await request('/api/projects');
  const matches = projects.filter(project => project.name === projectName);
  assert.ok(matches.length < 2, 'Há mais de um projeto piloto com o mesmo nome.');
  const project = matches[0] ?? (await request('/api/projects', {
    method: 'POST', status: 201,
    body: { name: projectName, description: 'Suíte do chamado 2127 adaptada para um formulário fictício, sem acesso ao Essence.' },
  })).project;
  const { scripts } = await request(`/api/scripts?project_id=${encodeURIComponent(project.id)}`);
  const existing = scripts.find(item => item.filename === filename);
  if (existing) {
    assert.equal(existing.content === content, true, 'O script instalado diverge da versão do repositório. A versão local foi preservada.');
    return existing;
  }
  const { script } = await request('/api/scripts', {
    method: 'POST', status: 201,
    body: { project_id: project.id, filename, content, framework: 'playwright', language: 'js' },
  });
  assert.equal(script.project_id, project.id);
  return script;
}

async function run(script) {
  await waitFor(() => request('/api/agents'), data => data.agents.some(agent => agent.status === 'online'), 30000, 'Nenhum agente disponível para rodar a suíte.');
  const { execution } = await request('/api/executions', {
    method: 'POST', status: 201,
    body: { script_id: script.id, browsers: ['chromium'], timeout: 30000, screenshot_enabled: true },
  });
  console.info(`Execução iniciada: ${web}/executions/${execution.id}`);
  const detail = await waitFor(
    () => request(`/api/executions/${execution.id}`),
    data => ['passed', 'failed', 'error', 'cancelled'].includes(data.execution.status),
    120000, 'A execução não atingiu um estado final dentro do prazo de verificação.',
  );
  const scenarioResults = caseIds.map(id => {
    const steps = detail.steps.filter(step => step.name.startsWith(id + ' ·'));
    return { id, status: steps.length === 0 ? 'missing' : steps.every(step => step.status === 'passed') ? 'passed' : 'failed' };
  });
  const port = isolated ? '14000' : '4000';
  const modal = detail.artifacts.find(artifact => artifact.filename.includes('2127-ct02-modal'));
  const report = { mode: 'simulação', executionId: execution.id, status: detail.execution.status, scenarios: scenarioResults, artifactCount: detail.artifacts.length };

  const output = join(root, 'docs', 'validation', 'essence-2127');
  mkdirSync(output, { recursive: true });
  writeFileSync(join(output, isolated ? 'resultado-isolado.json' : 'resultado-local.json'), JSON.stringify(report, null, 2) + '\n');
  console.info(JSON.stringify(report));
  assert.equal(detail.execution.status, 'passed');
  assert.ok(scenarioResults.every(result => result.status === 'passed'), 'Nem todos os quatro cenários foram registrados como aprovados pelo agente.');
  assert.ok(modal, 'A captura do modal CT02 não foi registrada.');
  const artifactUrl = new URL(`/api/artifacts/${execution.id}/${encodeURIComponent(modal.filename)}`, api);
  assert.equal(artifactUrl.port, port);
  const capture = await fetch(artifactUrl, { headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(10000) });
  assert.equal(capture.status, 200);
  assert.match(capture.headers.get('content-type') ?? '', /^image\/png/);
  writeFileSync(join(output, 'ct02-modal.png'), Buffer.from(await capture.arrayBuffer()));
}

async function main() {
  assert.ok([...flags].every(flag => ['--isolated', '--install', '--run'].includes(flag)), 'Opções disponíveis: --install, --run e --isolated.');
  assert.ok(!flags.has('--run') || flags.has('--install'), 'Use --install --run para registrar e executar via goState.');
  const content = buildScript();
  if (!flags.has('--install')) {
    console.info(`Suíte pronta para revisão: ${filename} (${caseIds.join(', ')}). Nenhum projeto foi alterado.`);
    return;
  }

  const envFile = process.env.GOSTATE_LOCAL_ENV || join(root, isolated ? '.verification/.env' : '.env');
  const env = readEnvironment(envFile);
  assert.ok(env.ADMIN_EMAIL && env.ADMIN_PASSWORD, 'O arquivo indicado precisa conter as credenciais do goState local.');
  token = (await request('/api/auth/login', {
    method: 'POST', body: { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD },
  })).token;
  assert.ok(token, 'Login local não retornou uma sessão.');
  const script = await install(content);
  console.info(`Disponível em ${web}/scripts no projeto “${projectName}”: ${script.filename}`);
  if (flags.has('--run')) await run(script);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
