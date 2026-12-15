const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { readFileSync } = require('node:fs');
const { readFile, mkdtemp, readdir, unlink, rmdir, stat } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const { windowsWslAddress } = require('./essence-kiri-relay.cjs');

const exec = promisify(execFile);
const root = join(__dirname, '..');
const api = process.argv.includes('--isolated') ? 'http://localhost:14000' : 'http://localhost:4000';
const loop = process.argv.includes('--watch');
const docker = join(process.env.LOCALAPPDATA, 'Kiri/bin/docker.exe');
const env = Object.fromEntries(readFileSync(process.env.GOSTATE_LOCAL_ENV ?? join(root, '.env'), 'utf8')
  .replace(/^\uFEFF/, '').split(/\r?\n/).filter(line => /^[A-Z_]+=.*/.test(line))
  .map(line => line.split(/=(.*)/s).slice(0, 2)));
const scenarios = ['2127-CT01', '2127-CT02', '2127-CT03'];
let token;

async function request(route, method, body) {
  const video = Buffer.isBuffer(body);
  const response = await fetch(api + route, {
    method, signal: AbortSignal.timeout(10000),
    headers: { 'Content-Type': video ? 'video/webm' : 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    body: body === undefined || video ? body : JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`goState retornou HTTP ${response.status} em ${route}.`);
  return response.status === 204 ? undefined : response.json();
}

function kiri(args, options = {}) {
  return exec(docker, ['--context', 'kiri', ...args], { windowsHide: true, timeout: 15000, maxBuffer: 4000000, ...options });
}

function skipped(state, message, cleanupAt = null) {
  return { state, message, scenarios: scenarios.map(id => ({ id, status: 'skipped' })), cleanupAt, screenshot: null };
}

async function captureRunMedia(id, execute) {
  const directory = await mkdtemp(join(tmpdir(), 'gostate-run-'));
  const route = `/api/ephemeral-worker/${id}`;
  const liveFile = join(directory, 'live.jpg');
  let latest = 0;
  let pending;
  const timer = setInterval(() => {
    if (pending) return;
    pending = (async () => {
      const { mtimeMs } = await stat(liveFile);
      if (mtimeMs <= latest) return;
      const image = await readFile(liveFile);
      await request(route + '/live', 'PUT', { image: 'data:image/jpeg;base64,' + image.toString('base64') });
      latest = mtimeMs;
    })().catch(() => {}).finally(() => { pending = undefined; });
  }, 1100);
  try {
    return await execute(directory);
  } finally {
    clearInterval(timer);
    await pending;
    const video = await readFile(join(directory, 'recording.webm')).catch(() => null);
    if (video) await request(route + '/video', 'PUT', video).catch(error => {
      console.warn(`Gravação ${id}: ${error.message}`);
    });
    for (const file of await readdir(directory, { withFileTypes: true })) {
      if (file.isFile()) await unlink(join(directory, file.name)).catch(() => {});
    }
    await rmdir(directory).catch(() => {});
  }
}

async function waitForFrontend(name) {
  for (let attempt = 0; attempt < 10; attempt++) {
    try {
      await kiri(['exec', name, 'wget', '-q', '-O', '/dev/null', 'http://127.0.0.1/'], { timeout: 2500 });
      return;
    } catch {
      if (attempt === 9) throw new Error('Frontend efêmero indisponível.');
      await delay(700);
    }
  }
}

async function verifyApiFromKiri(name, commit) {
  const check = `fetch('http://127.0.0.1/api/Account/Login', {
    redirect: 'manual', signal: AbortSignal.timeout(8000)
  }).then(response => {
    if (![200, 405].includes(response.status) || response.headers.get('x-gostate-revision') !== process.argv[1]) {
      process.exitCode = 1;
    }
  }).catch(() => { process.exitCode = 1; });`;
  try {
    await kiri(['run', '--rm', '--network', 'container:' + name, 'gostate-agent:local', 'node', '-e', check, commit]);
  } catch {
    const error = new Error('O Kiri não recebeu a resposta da API da revisão esperada pelo Nginx.');
    error.code = 'ESSENCE_PROXY_UNAVAILABLE';
    throw error;
  }
}

async function preflight(profile) {
  const prerequisites = [];
  const frontendImage = `gostate-essence-web:${profile.frontend.commit}`;
  let imageReady = false;
  try {
    await kiri(['image', 'inspect', frontendImage, '--format', '{{.Id}}']);
    imageReady = true;
  }
  catch { prerequisites.push('Imagem Angular do commit selecionado ainda indisponível no Kiri'); }
  try {
    await exec('powershell.exe', [
      '-NoProfile', '-NonInteractive', '-File', join(__dirname, 'start-essence-ephemeral-api.ps1'),
      '-Commit', profile.backend.commit,
    ], { windowsHide: true, timeout: 60000 });
    const probe = await fetch('http://localhost:51515/api/Account/Login', { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (![200, 405].includes(probe.status)) prerequisites.push('API local não passou na verificação de prontidão');
    if (probe.headers.get('x-gostate-revision') !== profile.backend.commit) prerequisites.push('API local não confirmou o SHA esperado');
  } catch {
    prerequisites.push('A API real em localhost:51515 ou a ponte Windows–Kiri não iniciou na revisão esperada');
  }
  return { prerequisites, frontendImage, imageReady };
}

async function runJob(job) {
  const { prerequisites, frontendImage, imageReady } = await preflight(job.profile);
  if (!imageReady) return skipped('blocked', prerequisites.join('. ') + '.');
  if (!/^[0-9a-f-]{36}$/.test(job.id)) return skipped('blocked', 'Identificador de execução inválido.');

  const name = 'gostate-essence-' + job.id;
  const runner = name + '-playwright';
  const spec = join(root, 'qa-adapters/essence/ephemeral/essence-2127.cjs');
  const label = 'com.gostate.ephemeral-run=' + job.id;
  let started = false;
  let cleanupAt = null;
  let result;
  try {
    await kiri(['run', '-d', '--rm', '--init', '--name', name, '--label', label,
      '--add-host', 'essence-windows.internal:' + windowsWslAddress(), frontendImage,
      'sh', '-c', '(sleep 1200; kill -TERM 1) & exec nginx -g "daemon off;"']);
    started = true;
    await waitForFrontend(name);
    if (prerequisites.length) {
      result = skipped('blocked', 'Frontend da branch iniciado no Kiri. ' + prerequisites.join('. ') + '.');
    } else {
      await verifyApiFromKiri(name, job.profile.backend.commit);
      const qaConfig = resolve(process.env.ESSENCE_QA_CONFIG ?? join(root, '../sistema-web/qa-playwright/config/env.config.mjs'));
      const { ENV } = await import(pathToFileURL(qaConfig).href);
      const store = ENV.stores?.basePaulo?.name;
      if (!ENV.credentials?.email || !ENV.credentials?.password || !store) {
        result = skipped('blocked', 'A configuração QA precisa fornecer conta e loja de teste.');
      } else {
        const { stdout } = await captureRunMedia(job.id, directory => kiri(['run', '--rm', '--init', '--name', runner, '--label', label,
          '--network', 'container:' + name, '--shm-size', '1g', '-e', 'QA_EMAIL', '-e', 'QA_PASSWORD', '-e', 'QA_STORE', '-e', 'QA_CUSTOMER',
          '-e', 'GOSTATE_RUN_MEDIA=/qa-media', '--mount', `type=bind,src=${directory},dst=/qa-media`,
          '--mount', `type=bind,src=${spec},dst=/app/essence-2127.cjs,readonly`,
          'gostate-agent:local', 'node', '/app/essence-2127.cjs'], {
          timeout: 180000,
          env: { ...process.env, QA_EMAIL: ENV.credentials.email, QA_PASSWORD: ENV.credentials.password, QA_STORE: store,
            QA_CUSTOMER: process.env.ESSENCE_QA_CUSTOMER || '1 paulo TESTES' },
        }));
        const line = stdout.split(/\r?\n/).find(output => output.startsWith('GOSTATE_RESULT='));
        if (!line) throw new Error('Resultado Playwright não registrado.');
        result = JSON.parse(line.slice('GOSTATE_RESULT='.length));
      }
    }
  } catch (error) {
    result = error.code === 'ESSENCE_PROXY_UNAVAILABLE'
      ? skipped('blocked', error.message)
      : skipped('failed', 'Falha ao iniciar o frontend ou concluir o Playwright no Kiri.');
    await kiri(['stop', runner]).catch(() => {});
  } finally {
    if (started) {
      try {
        await kiri(['exec', '-d', name, 'sh', '-c', 'sleep 300; kill -TERM 1']);
        cleanupAt = new Date(Date.now() + 300000).toISOString();
      } catch {
        await kiri(['stop', name]).catch(() => {});
      }
    }
  }
  return { ...result, cleanupAt };
}

async function tick() {
  if (!token) token = (await request('/api/auth/login', 'POST', { email: env.ADMIN_EMAIL, password: env.ADMIN_PASSWORD })).token;
  let claim;
  try {
    claim = await request('/api/ephemeral-worker/claim', 'POST');
  } catch (error) {
    if (error.message.includes('HTTP 401')) token = undefined;
    throw error;
  }
  const { job } = claim;
  if (!job) return;
  let result;
  try { result = await runJob(job); }
  catch { result = skipped('failed', 'O trabalhador não conseguiu preparar a execução.'); }
  const route = `/api/ephemeral-worker/${job.id}/result`;
  for (let attempt = 0; ; attempt++) {
    try { await request(route, 'PUT', result); break; }
    catch (error) { if (attempt === 2) throw error; await delay(1500); }
  }
  console.info(`${job.id}: ${result.state} — ${result.message}`);
}

async function main() {
  do {
    try { await tick(); }
    catch (error) {
      if (!loop) throw error;
      console.error(error.message);
    }
    if (loop) await delay(5000);
  } while (loop);
}

main().catch(error => { console.error(error.message); process.exitCode = 1; });
