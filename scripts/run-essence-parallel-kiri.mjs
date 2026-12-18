import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BASE_URL = (process.env.GOSTATE_BASE_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const OUTPUT_JSON = path.join(ROOT_DIR, 'docs', 'validation', 'essence-parallel-run-result.json');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const map = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const eq = t.indexOf('=');
    if (eq <= 0) continue;
    const k = t.slice(0, eq).trim();
    let v = t.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    map[k] = v;
  }
  return map;
}

const envMap = loadDotEnv(path.join(ROOT_DIR, '.env'));
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || envMap.ADMIN_EMAIL || 'admin@gostate.dev';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || envMap.ADMIN_PASSWORD || '';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function apiJson(method, pathname, token, body) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {}
  return { ok: res.ok, status: res.status, data, raw: text };
}

function runKiri(args) {
  return execFileSync('kiri', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function tryRemoveKiriContainer(name) {
  try {
    runKiri(['rm', '-f', name]);
  } catch {}
}

function startKiriBotContainer(name, agentToken, maxConcurrent = 2) {
  tryRemoveKiriContainer(name);
  const baseArgs = [
    'run', '-d',
    '--name', name,
    '--restart', 'unless-stopped',
    '--network', 'gostate_default',
    '--shm-size=512m',
    '--add-host=host.docker.internal:host-gateway',
    '-e', `AGENT_TOKEN=${agentToken}`,
    '-e', 'BACKEND_URL=http://backend:4000',
    '-e', 'NODE_ENV=production',
    '-e', `AGENT_MAX_CONCURRENT=${maxConcurrent}`,
    '-e', 'AGENT_HOST_TYPE=kiri',
    '-e', 'PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright',
    '-e', 'TZ=America/Sao_Paulo',
    '-e', 'LANG=C.UTF-8',
  ];

  try {
    return runKiri([...baseArgs, '--memory=768m', '--memory-swap=1g', 'gostate-agent:local']);
  } catch (err) {
    console.warn(`[Kiri] --memory/--memory-swap não aceito para ${name}, iniciando com --memory=768m:`, err.message);
    tryRemoveKiriContainer(name);
    try {
      return runKiri([...baseArgs, '--memory=768m', 'gostate-agent:local']);
    } catch (err2) {
      console.warn(`[Kiri] --memory não aceito para ${name}, iniciando padrão:`, err2.message);
      tryRemoveKiriContainer(name);
      return runKiri([...baseArgs, 'gostate-agent:local']);
    }
  }
}

async function main() {
  if (!ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD obrigatório: defina ADMIN_PASSWORD no ambiente ou no arquivo .env na raiz do projeto.');
  }
  const login = await apiJson('POST', '/api/auth/login', null, { email: ADMIN_EMAIL, password: ADMIN_PASSWORD });
  if (!login.ok || !login.data?.token) {
    throw new Error(`Falha login: ${login.status} ${login.raw}`);
  }
  const token = login.data.token;

  // 1. Reconcile agents cleanly: keep primary Kiri agent (max_concurrent=2) + clean previous stress/offline bots
  const existingAgentsRes = await apiJson('GET', '/api/agents', token);
  const existingAgents = existingAgentsRes.data?.agents || [];

  const botSpecs = [
    { name: 'gostate-bot-02', maxConcurrent: 2 },
    { name: 'gostate-bot-03', maxConcurrent: 2 },
  ];
  const keepNames = new Set(botSpecs.map((b) => b.name));

  const primaryAgent =
    existingAgents.find((a) => a.name === 'agente-local') ||
    existingAgents.find((a) => !keepNames.has(a.name) && (a.status === 'online' || a.status === 'busy')) ||
    existingAgents.find((a) => !keepNames.has(a.name));
  if (!primaryAgent) {
    throw new Error('Nenhum agente Kiri base encontrado no backend');
  }

  // Adjust primary Kiri agent to max_concurrent=2 so 3 bots x 2 slots = 6 parallel safe inside Kiri
  await apiJson('PATCH', `/api/agents/${primaryAgent.id}`, token, {
    max_concurrent: 2,
    host_type: 'kiri',
  });

  // Reuse already-online Kiri bots (gostate-bot-02, gostate-bot-03) and clean only stale/stress ones

  for (const ag of existingAgents) {
    if (ag.id === primaryAgent.id) continue;
    if (keepNames.has(ag.name) && (ag.status === 'online' || ag.status === 'busy')) continue;
    if (/^(gostate-bot-|stress-bot-|diag-|cdp-smoke)/.test(ag.name)) {
      if (ag.name.startsWith('gostate-bot-')) tryRemoveKiriContainer(ag.name);
      await apiJson('DELETE', `/api/agents/${ag.id}`, token);
    }
  }

  const provisionedBots = [{ id: primaryAgent.id, name: primaryAgent.name, maxConcurrent: 2 }];
  for (const spec of botSpecs) {
    const existingOnline = existingAgents.find((a) => a.name === spec.name && (a.status === 'online' || a.status === 'busy'));
    if (existingOnline) {
      await apiJson('PATCH', `/api/agents/${existingOnline.id}`, token, {
        max_concurrent: spec.maxConcurrent,
        host_type: 'kiri',
      });
      provisionedBots.push({ id: existingOnline.id, name: spec.name, maxConcurrent: spec.maxConcurrent });
      console.log(`[Kiri] Reutilizando bot online ${spec.name} (${existingOnline.id})`);
      continue;
    }
    const res = await apiJson('POST', '/api/agents', token, {
      name: spec.name,
      host_type: 'kiri',
      max_concurrent: spec.maxConcurrent,
      capabilities: { browsers: ['chromium'], frameworks: ['playwright'], max_concurrent: spec.maxConcurrent },
    });
    if (!res.ok || !res.data?.agent?.token) {
      throw new Error(`Falha ao provisionar ${spec.name}: ${res.status} ${res.raw}`);
    }
    const containerId = startKiriBotContainer(spec.name, res.data.agent.token, spec.maxConcurrent);
    console.log(`[Kiri] Bot ${spec.name} iniciado em container ${containerId.slice(0, 12)}`);
    provisionedBots.push({ id: res.data.agent.id, name: spec.name, maxConcurrent: spec.maxConcurrent });
  }

  // Configure max_global_parallel=6 & weighted_least_loaded
  await apiJson('PUT', '/api/admin/settings', token, {
    max_global_parallel: 6,
    load_balancing_strategy: 'weighted_least_loaded',
  });

  // Wait for all 3 Kiri bots online
  const botDeadline = Date.now() + 45000;
  let onlineFleet = [];
  while (Date.now() < botDeadline) {
    const res = await apiJson('GET', '/api/agents', token);
    const list = res.data?.agents || [];
    onlineFleet = list.filter((a) => provisionedBots.some((b) => b.id === a.id) && (a.status === 'online' || a.status === 'busy'));
    if (onlineFleet.length === provisionedBots.length) break;
    await sleep(500);
  }
  if (onlineFleet.length !== provisionedBots.length) {
    throw new Error(`Apenas ${onlineFleet.length}/${provisionedBots.length} bots Kiri ficaram online`);
  }
  console.log(`[Kiri] Frota online confirmada: ${onlineFleet.map((a) => `${a.name}(${a.max_concurrent}x)`).join(', ')}`);

  // 2. Sync Essence QA specs WITHOUT importing static result.json and clear prior failed attempts
  const syncRes = await apiJson('POST', '/api/qa-hub/sync', token, {
    import_results: false,
    reset_imported_runs: true,
    reset_project_runs: true,
    refresh_automation_base: true,
  });
  if (!syncRes.ok) {
    throw new Error(`Falha em POST /api/qa-hub/sync: ${syncRes.status} ${syncRes.raw}`);
  }
  console.log('[Sync] Specs-only:', JSON.stringify(syncRes.data));
  if (syncRes.data.runs !== 0) {
    throw new Error(`Esperado runs=0 com import_results=false, veio ${syncRes.data.runs}`);
  }

  const projectId = syncRes.data.projectId;
  const suitesRes = await apiJson('GET', `/api/projects/${projectId}/suites`, token);
  const suites = suitesRes.data?.suites || [];
  const allTcIds = [];
  for (const s of suites) {
    const tcRes = await apiJson('GET', `/api/suites/${s.id}/testcases`, token);
    for (const tc of (tcRes.data?.test_cases || [])) {
      if (tc.status === 'active') allTcIds.push(tc.id);
    }
  }
  console.log(`[Batch] Total de test_cases ativos do Essence QA: ${allTcIds.length}`);

  // 3. Execute all 93 specs in parallel inside Kiri (6x parallel across 3 Kiri bots)
  const startedAt = performance.now();
  const batchRes = await apiJson('POST', '/api/batches', token, {
    project_id: projectId,
    test_case_ids: allTcIds,
    label: `Essence QA — Execução Paralela Multi-Bot Kiri (${allTcIds.length} Specs)`,
    trigger_source: 'manual',
    max_parallel: 6,
    browsers: ['chromium'],
    video_enabled: false,
    screenshot_enabled: true,
    timeout: 90000,
  });
  if (!batchRes.ok || !batchRes.data?.batch?.id) {
    throw new Error(`Falha ao criar batch Essence QA: ${batchRes.status} ${batchRes.raw}`);
  }
  const batchId = batchRes.data.batch.id;
  console.log(`[Batch] Iniciado batch=${batchId} (${allTcIds.length} casos @ 6x paralelo dentro do Kiri)...`);

  let peakActiveSlots = 0;
  let finalDetail = null;
  const batchDeadline = Date.now() + 600000;
  let lastLogAt = 0;

  while (Date.now() < batchDeadline) {
    await sleep(1500);
    const [pulseRes, detailRes] = await Promise.all([
      apiJson('GET', '/api/pulse', token),
      apiJson('GET', `/api/batches/${batchId}`, token),
    ]);
    const pulse = pulseRes.data;
    if (pulse) {
      peakActiveSlots = Math.max(peakActiveSlots, Number(pulse.agents?.active_slots ?? pulse.executions?.running ?? 0));
    }
    const b = detailRes.data?.batch;
    const execs = detailRes.data?.executions || [];
    const doneCount = execs.filter((e) => ['passed', 'failed', 'error', 'cancelled'].includes(e.status)).length;
    if (Date.now() - lastLogAt > 8000 || (b && ['completed', 'failed', 'cancelled'].includes(b.status))) {
      const freeMb = Math.round(os.freemem() / (1024 * 1024));
      console.log(`[Batch] progresso=${doneCount}/${execs.length} status=${b?.status} activeSlots=${pulse?.agents?.active_slots ?? '?'} freeHostRAM=${freeMb}MB`);
      lastLogAt = Date.now();
    }
    if (b && ['completed', 'failed', 'cancelled'].includes(b.status)) {
      finalDetail = detailRes.data;
      break;
    }
  }

  if (!finalDetail) {
    throw new Error('Timeout aguardando lote paralelo do Essence QA concluir');
  }

  const wallClockMs = Math.round(performance.now() - startedAt);
  const execs = finalDetail.executions || [];
  const passedCount = execs.filter((e) => e.status === 'passed').length;
  const failedCount = execs.filter((e) => e.status !== 'passed').length;
  const agentDistribution = {};
  for (const e of execs) {
    const k = e.agent_name || 'unassigned';
    agentDistribution[k] = (agentDistribution[k] || 0) + 1;
  }

  const summaryRes = await apiJson('GET', '/api/qa-hub/summary', token);
  const specsListRes = await apiJson('GET', '/api/qa-hub/specs?limit=200', token);
  const specsList = specsListRes.data?.specs || [];
  const liveLinkedCount = specsList.filter((s) => Boolean(s.latest_execution_id)).length;
  const withMetricsCount = specsList.filter((s) => Number(s.api_metrics_count || 0) > 0).length;

  const result = {
    executedAt: new Date().toISOString(),
    batchId,
    projectId,
    kiriFleet: onlineFleet.map((a) => ({ id: a.id, name: a.name, max_concurrent: a.max_concurrent, host_type: a.host_type })),
    totalSpecsSynced: syncRes.data.specs,
    totalTestCasesExecuted: execs.length,
    passed: passedCount,
    failed: failedCount,
    wallClockMs,
    throughputTestsPerMin: Number(((execs.length / (wallClockMs / 1000)) * 60).toFixed(1)),
    peakActiveSlotsObserved: peakActiveSlots,
    agentDistribution,
    qaHubSummaryCounts: summaryRes.data?.counts || null,
    specsWithLiveExecution: liveLinkedCount,
    specsWithApiMetrics: withMetricsCount,
    hostFreeRamAfterRunMb: Math.round(os.freemem() / (1024 * 1024)),
  };

  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(result, null, 2));
  console.log('\n[Essence Parallel Run] Concluído:', JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error('[Essence Parallel Run] ERRO:', err);
  process.exit(1);
});
