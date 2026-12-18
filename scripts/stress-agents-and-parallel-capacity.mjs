import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const AGENT_ENTRY = path.join(ROOT_DIR, 'agent', 'dist', 'agent.js');
const REPORT_JSON_PATH = path.join(ROOT_DIR, 'docs', 'validation', 'agent-parallel-capacity-report.json');
const BASE_URL = (process.env.GOSTATE_BASE_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const map = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    let val = trimmed.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    map[key] = val;
  }
  return map;
}

const envFile = loadDotEnv(path.join(ROOT_DIR, '.env'));
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || envFile.ADMIN_EMAIL || 'admin@gostate.dev';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || envFile.ADMIN_PASSWORD || '';

const SLOS_ASSUMED = {
  max_http_5xx_rate: 0.0,
  max_api_p95_ms: 500,
  min_nominal_pass_rate: 0.98,
  max_bot_disconnects_nominal: 0,
  basis: 'ASSUMIDO (SLOs de capacidade e estabilidade para orquestração goState multi-bot)',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function percentile(values, p) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(2));
}

function readCpuSnapshot() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total, cores: cpus.length };
}

function cpuUsagePct(prev, curr) {
  const dTotal = curr.total - prev.total;
  const dIdle = curr.idle - prev.idle;
  if (dTotal <= 0) return 0;
  return Number((((dTotal - dIdle) / dTotal) * 100).toFixed(1));
}

async function apiJson(method, pathname, token, body) {
  const started = performance.now();
  const res = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {}
  return {
    ok: res.ok,
    status: res.status,
    durationMs: Number((performance.now() - started).toFixed(2)),
    data: json,
    raw: text,
  };
}

async function measureApiBurst(token, iterations = 24, concurrency = 8) {
  const latencies = [];
  let status5xx = 0;
  let status429 = 0;
  let validPayloads = 0;
  const endpoints = ['/api/pulse', '/api/agents'];

  let idx = 0;
  const worker = async () => {
    while (idx < iterations) {
      const myIdx = idx++;
      const ep = endpoints[myIdx % endpoints.length];
      const r = await apiJson('GET', ep, token);
      latencies.push(r.durationMs);
      if (r.status >= 500) status5xx += 1;
      if (r.status === 429) status429 += 1;
      if (r.status === 200 && r.data && (typeof r.data.agents?.online === 'number' || Array.isArray(r.data.agents))) {
        validPayloads += 1;
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return {
    requests: iterations,
    validPayloads,
    status5xx,
    status429,
    p50Ms: percentile(latencies, 50),
    p95Ms: percentile(latencies, 95),
    p99Ms: percentile(latencies, 99),
  };
}

function buildStressSpecSteps() {
  return [
    { order: 1, type: 'goto', label: 'Abrir Fixture Portal', params: { url: '{{GOSTATE_BACKEND_ORIGIN}}/api/qa-fixtures/app' } },
    { order: 2, type: 'expect_visible', label: 'Validar formulário de login', params: { selector: '#login-form' } },
    {
      order: 3,
      type: 'api_call',
      label: 'Validar contrato /orders',
      params: {
        method: 'GET',
        url: '{{GOSTATE_BACKEND_ORIGIN}}/api/qa-fixtures/api/orders',
        expectedStatus: '200',
        expectedBody: '{"total":3}',
      },
    },
  ];
}

async function runStressBenchmark() {
  if (!ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD obrigatório: defina ADMIN_PASSWORD no ambiente ou no arquivo .env na raiz do projeto.');
  }
  if (!fs.existsSync(AGENT_ENTRY)) {
    throw new Error(`Agent build não encontrado em ${AGENT_ENTRY}`);
  }

  console.log(`[Stress] Autenticando fora do loop em ${BASE_URL}...`);
  const loginRes = await apiJson('POST', '/api/auth/login', null, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  if (!loginRes.ok || !loginRes.data?.token) {
    throw new Error(`Falha no login admin: HTTP ${loginRes.status} ${loginRes.raw}`);
  }
  const token = loginRes.data.token;

  const origSettingsRes = await apiJson('GET', '/api/admin/settings', token);
  const originalSettings = origSettingsRes.data?.settings || {};

  const spawnedBots = [];
  let stressProjectId = null;

  const spawnOneBot = async (index, maxConcurrent = 4) => {
    const name = `stress-bot-${String(index).padStart(2, '0')}`;
    const createRes = await apiJson('POST', '/api/agents', token, {
      name,
      host_type: 'node',
      max_concurrent: maxConcurrent,
      capabilities: { browsers: ['chromium'], frameworks: ['playwright'], max_concurrent: maxConcurrent },
    });
    if (!createRes.ok || !createRes.data?.agent?.token) {
      throw new Error(`Falha ao provisionar ${name}: HTTP ${createRes.status} ${createRes.raw}`);
    }
    const botId = createRes.data.agent.id;
    const botToken = createRes.data.agent.token;
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `gostate-${name}-`));

    const child = spawn(process.execPath, [AGENT_ENTRY], {
      cwd: path.join(ROOT_DIR, 'agent'),
      stdio: ['ignore', 'pipe', 'pipe'],
      env: {
        ...process.env,
        BACKEND_URL: BASE_URL,
        AGENT_TOKEN: botToken,
        AGENT_MAX_CONCURRENT: String(maxConcurrent),
        AGENT_HOST_TYPE: 'node',
        AGENT_WORK_DIR: workDir,
        PLAYWRIGHT_BROWSERS_PATH: process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright'),
        PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
          || path.join(process.env.LOCALAPPDATA || '', 'ms-playwright', 'chromium-1194', 'chrome-win', 'chrome.exe'),
      },
    });

    const botRecord = {
      index,
      id: botId,
      name,
      maxConcurrent,
      workDir,
      child,
      stderrTail: [],
      exitedEarly: false,
      startedAt: performance.now(),
    };
    child.stderr?.on('data', (chunk) => {
      botRecord.stderrTail.push(chunk.toString('utf8').trim());
      if (botRecord.stderrTail.length > 5) botRecord.stderrTail.shift();
    });
    child.on('exit', () => {
      botRecord.exitedEarly = true;
    });
    spawnedBots.push(botRecord);
    return botRecord;
  };

  const cleanup = async () => {
    console.log('\n[Stress/Teardown] Encerrando bots temporários e limpando projeto de benchmark...');
    for (const bot of spawnedBots) {
      try {
        if (!bot.child.killed) bot.child.kill('SIGTERM');
      } catch {}
    }
    await sleep(1000);
    for (const bot of spawnedBots) {
      try {
        if (!bot.child.killed) bot.child.kill('SIGKILL');
      } catch {}
      try {
        fs.rmSync(bot.workDir, { recursive: true, force: true });
      } catch {}
      await apiJson('DELETE', `/api/agents/${bot.id}`, token).catch(() => {});
    }
    if (stressProjectId) {
      await apiJson('DELETE', `/api/projects/${stressProjectId}`, token).catch(() => {});
    }
    if (originalSettings && typeof originalSettings.max_global_parallel === 'number') {
      await apiJson('PUT', '/api/admin/settings', token, {
        max_global_parallel: originalSettings.max_global_parallel,
        load_balancing_strategy: originalSettings.load_balancing_strategy || 'weighted_least_loaded',
      }).catch(() => {});
    }
  };

  try {
    // Prepare high global limit for stress experiments
    await apiJson('PUT', '/api/admin/settings', token, {
      max_global_parallel: 64,
      load_balancing_strategy: 'weighted_least_loaded',
    });

    const baselineAgentsRes = await apiJson('GET', '/api/agents', token);
    const baseOnlineCount = (baselineAgentsRes.data?.agents || []).filter((a) => a.status === 'online' || a.status === 'busy').length;
    console.log(`[Stress] Agentes já online inicialmente (ex.: Kiri): ${baseOnlineCount}`);

    // -----------------------------------------------------------------------
    // EXPERIMENTO A: Rampa de Agentes (Bots) Simultâneos
    // -----------------------------------------------------------------------
    const botTiers = [4, 8, 16, 24, 32];
    const experimentAResults = [];

    for (const targetTotalBots of botTiers) {
      const targetSpawned = Math.max(1, targetTotalBots - baseOnlineCount);
      const stepStart = performance.now();
      const cpuBefore = readCpuSnapshot();

      const batchPromises = [];
      for (let i = spawnedBots.length + 1; i <= targetSpawned; i++) {
        batchPromises.push(spawnOneBot(i, 4));
      }
      await Promise.all(batchPromises);

      // Wait for all spawned bots to register online in backend
      const deadline = Date.now() + 30000;
      let onlineSettleMs = 0;
      let lastPulse = null;
      let allAgentsList = [];

      while (Date.now() < deadline) {
        const agentsRes = await apiJson('GET', '/api/agents', token);
        const pulseRes = await apiJson('GET', '/api/pulse', token);
        allAgentsList = agentsRes.data?.agents || [];
        lastPulse = pulseRes.data;
        const activeIds = new Set(allAgentsList.filter((a) => a.status === 'online' || a.status === 'busy').map((a) => a.id));
        const connectedSpawned = spawnedBots.filter((b) => activeIds.has(b.id)).length;
        if (connectedSpawned === spawnedBots.length) {
          onlineSettleMs = Number((performance.now() - stepStart).toFixed(0));
          break;
        }
        await sleep(300);
      }

      // Hold plateau for 3 seconds to confirm zero disconnects + measure API latency
      await sleep(3000);
      const burst = await measureApiBurst(token, 24, 8);
      const postAgentsRes = await apiJson('GET', '/api/agents', token);
      const postPulseRes = await apiJson('GET', '/api/pulse', token);
      const cpuAfter = readCpuSnapshot();

      const postAgents = postAgentsRes.data?.agents || [];
      const postOnlineCount = postAgents.filter((a) => a.status === 'online' || a.status === 'busy').length;
      const deadBots = spawnedBots.filter((b) => b.exitedEarly).length;
      const totalCapacity = postPulseRes.data?.agents?.max_concurrent ?? 0;
      const freeRamMb = Math.round(os.freemem() / (1024 * 1024));
      const totalRamMb = Math.round(os.totalmem() / (1024 * 1024));
      const cpuPct = cpuUsagePct(cpuBefore, cpuAfter);

      const tierResult = {
        targetBots: targetTotalBots,
        observedOnlineAgents: postOnlineCount,
        totalParallelSlots: totalCapacity,
        handshakeSettleMs: onlineSettleMs || Number((performance.now() - stepStart).toFixed(0)),
        disconnectedBots: deadBots,
        apiBurst: burst,
        hostCpuPct: cpuPct,
        hostFreeRamMb: freeRamMb,
        hostTotalRamMb: totalRamMb,
        sloPassed:
          postOnlineCount >= targetTotalBots &&
          deadBots === 0 &&
          burst.status5xx === 0 &&
          burst.p95Ms <= SLOS_ASSUMED.max_api_p95_ms,
      };
      experimentAResults.push(tierResult);
      console.log(
        `[Exp A | ${targetTotalBots} bots] online=${tierResult.observedOnlineAgents} slots=${tierResult.totalParallelSlots} handshake=${tierResult.handshakeSettleMs}ms p95=${burst.p95Ms}ms cpu=${cpuPct}% freeRAM=${freeRamMb}MB slo=${tierResult.sloPassed}`
      );
    }

    // Reduce fleet cleanly to 9 host bots + 1 Kiri bot (~39 slots across 10 bots) for Experiment B
    // so Experiment B tests up to 32 parallel Playwright Chromium browsers without wasting RAM on 22 idle bot processes
    console.log('\n[Stress] Ajustando frota para 10 bots ativos (~39 slots totais) para Experimento B (Playwright simultâneo)...');
    while (spawnedBots.length > 9) {
      const bot = spawnedBots.pop();
      try { bot.child.kill('SIGKILL'); } catch {}
      try { fs.rmSync(bot.workDir, { recursive: true, force: true }); } catch {}
      await apiJson('DELETE', `/api/agents/${bot.id}`, token).catch(() => {});
    }
    await sleep(1500);

    // -----------------------------------------------------------------------
    // EXPERIMENTO B: Rampa de Testes Playwright Simultâneos em Paralelo
    // -----------------------------------------------------------------------
    const projRes = await apiJson('POST', '/api/projects', token, {
      name: `Stress Parallel Benchmark ${Date.now()}`,
      description: 'Projeto efêmero de benchmark de capacidade multi-bot e paralelismo.',
    });
    if (!projRes.ok || !projRes.data?.project?.id) {
      throw new Error(`Falha ao criar projeto de benchmark: ${projRes.status} ${projRes.raw}`);
    }
    stressProjectId = projRes.data.project.id;

    const suiteRes = await apiJson('POST', `/api/projects/${stressProjectId}/suites`, token, {
      name: 'Stress Playwright Suite',
      description: '32 cenários reais idênticos para curva de escalabilidade paralela',
    });
    const suiteId = suiteRes.data.suite.id;

    const testCaseIds = [];
    const steps = buildStressSpecSteps();
    for (let i = 1; i <= 32; i++) {
      const tcRes = await apiJson('POST', `/api/suites/${suiteId}/testcases`, token, {
        title: `Stress Chromium Scenario #${String(i).padStart(2, '0')}`,
        steps,
        tags: ['stress'],
        priority: 'medium',
        status: 'active',
        type: 'web',
      });
      if (!tcRes.ok || !tcRes.data?.test_case?.id) {
        throw new Error(`Falha ao criar TC ${i}: ${tcRes.status} ${tcRes.raw}`);
      }
      testCaseIds.push(tcRes.data.test_case.id);
    }

    const parallelTiers = [
      { maxParallel: 4, label: '4x (Warm-up)', screenshotEnabled: false },
      { maxParallel: 8, label: '8x', screenshotEnabled: false },
      { maxParallel: 12, label: '12x', screenshotEnabled: false },
      { maxParallel: 16, label: '16x', screenshotEnabled: false },
      { maxParallel: 24, label: '24x', screenshotEnabled: false },
      { maxParallel: 32, label: '32x (Stress Ceiling)', screenshotEnabled: false },
      { maxParallel: 12, label: '12x (Com Screenshot Real)', screenshotEnabled: true },
    ];

    const experimentBResults = [];

    for (const tier of parallelTiers) {
      const stepStart = performance.now();
      let cpuPrev = readCpuSnapshot();
      const cpuSamples = [];
      let minFreeRamMb = Math.round(os.freemem() / (1024 * 1024));
      let peakActiveSlots = 0;
      let peakRunningExecs = 0;
      let api5xxDuringBatch = 0;

      const batchRes = await apiJson('POST', '/api/batches', token, {
        project_id: stressProjectId,
        suite_id: suiteId,
        test_case_ids: testCaseIds,
        label: `Stress Benchmark ${tier.label}`,
        trigger_source: 'manual',
        max_parallel: tier.maxParallel,
        browsers: ['chromium'],
        video_enabled: false,
        screenshot_enabled: tier.screenshotEnabled,
        timeout: 90000,
      });
      if (!batchRes.ok || !batchRes.data?.batch?.id) {
        throw new Error(`Falha ao disparar batch ${tier.label}: ${batchRes.status} ${batchRes.raw}`);
      }
      const batchId = batchRes.data.batch.id;

      let finalBatch = null;
      let finalExecutions = [];
      const batchDeadline = Date.now() + 240000;

      while (Date.now() < batchDeadline) {
        await sleep(500);
        const [pulseRes, detailRes] = await Promise.all([
          apiJson('GET', '/api/pulse', token),
          apiJson('GET', `/api/batches/${batchId}`, token),
        ]);
        if (pulseRes.status >= 500 || detailRes.status >= 500) api5xxDuringBatch += 1;

        const pulse = pulseRes.data;
        if (pulse) {
          peakActiveSlots = Math.max(peakActiveSlots, Number(pulse.agents?.active_slots ?? pulse.executions?.running ?? 0));
          peakRunningExecs = Math.max(peakRunningExecs, Number(pulse.executions?.running ?? 0));
        }

        const cpuNow = readCpuSnapshot();
        cpuSamples.push(cpuUsagePct(cpuPrev, cpuNow));
        cpuPrev = cpuNow;
        minFreeRamMb = Math.min(minFreeRamMb, Math.round(os.freemem() / (1024 * 1024)));

        const b = detailRes.data?.batch;
        const execs = detailRes.data?.executions || [];
        if (b && ['completed', 'failed', 'cancelled'].includes(b.status)) {
          finalBatch = b;
          finalExecutions = execs;
          break;
        }
      }

      const wallClockMs = Math.round(performance.now() - stepStart);
      if (!finalBatch) {
        throw new Error(`Timeout aguardando conclusão do lote ${tier.label}`);
      }

      const durations = finalExecutions.map((e) => Number(e.duration_ms || 0)).filter((d) => d > 0);
      const passedCount = finalExecutions.filter((e) => e.status === 'passed').length;
      const failedCount = finalExecutions.length - passedCount;
      const passRate = Number((passedCount / Math.max(1, finalExecutions.length)).toFixed(4));
      const testsPerSec = Number((finalExecutions.length / (wallClockMs / 1000)).toFixed(3));
      const testsPerMin = Number((testsPerSec * 60).toFixed(1));
      const avgCpuPct = cpuSamples.length ? Number((cpuSamples.reduce((a, b) => a + b, 0) / cpuSamples.length).toFixed(1)) : 0;
      const peakCpuPct = cpuSamples.length ? Math.max(...cpuSamples) : 0;

      const agentDistribution = {};
      for (const e of finalExecutions) {
        const key = e.agent_name || 'unassigned';
        agentDistribution[key] = (agentDistribution[key] || 0) + 1;
      }

      const row = {
        label: tier.label,
        requestedMaxParallel: tier.maxParallel,
        screenshotEnabled: tier.screenshotEnabled,
        totalTests: finalExecutions.length,
        passed: passedCount,
        failed: failedCount,
        passRate,
        peakObservedActiveSlots: peakActiveSlots,
        peakObservedRunningExecs: peakRunningExecs,
        wallClockMs,
        throughputTestsPerSec: testsPerSec,
        throughputTestsPerMin: testsPerMin,
        testDurationMs: {
          p50: percentile(durations, 50),
          p95: percentile(durations, 95),
          p99: percentile(durations, 99),
          max: durations.length ? Math.max(...durations) : 0,
        },
        avgCpuPct,
        peakCpuPct,
        minFreeRamMb,
        api5xxCount: api5xxDuringBatch,
        distinctAgentsUsed: Object.keys(agentDistribution).length,
        agentDistribution,
        sloPassed: passRate >= SLOS_ASSUMED.min_nominal_pass_rate && api5xxDuringBatch === 0,
      };
      experimentBResults.push(row);
      console.log(
        `[Exp B | ${tier.label}] peakSlots=${peakActiveSlots} wall=${wallClockMs}ms vazao=${testsPerMin} t/min p95=${row.testDurationMs.p95}ms pass=${passedCount}/${finalExecutions.length} cpuAvg=${avgCpuPct}% cpuPeak=${peakCpuPct}% minRAM=${minFreeRamMb}MB bots=${row.distinctAgentsUsed}`
      );
      await sleep(1500);
    }

    const noShotSteps = experimentBResults.filter((r) => !r.screenshotEnabled && r.sloPassed);
    const optimalStep = noShotSteps.sort((a, b) => b.throughputTestsPerMin - a.throughputTestsPerMin)[0]
      || experimentBResults.filter((r) => !r.screenshotEnabled).sort((a, b) => b.throughputTestsPerMin - a.throughputTestsPerMin)[0]
      || experimentBResults[0];
    const maxHealthyBots = experimentAResults.filter((r) => r.sloPassed).slice(-1)[0] || experimentAResults[0];
    const maxHealthyParallel = (noShotSteps.length ? noShotSteps : experimentBResults)
      .reduce((acc, r) => Math.max(acc, r.peakObservedActiveSlots), 0);

    const summary = {
      generatedAt: new Date().toISOString(),
      environment: {
        baseUrl: BASE_URL,
        cpuModel: os.cpus()[0]?.model || 'unknown',
        cpuCores: os.cpus().length,
        totalRamMb: Math.round(os.totalmem() / (1024 * 1024)),
        platform: `${os.platform()}/${os.arch()}`,
        nodeVersion: process.version,
      },
      slosAssumed: SLOS_ASSUMED,
      conclusions: {
        maxSimultaneousBotsValidated: maxHealthyBots?.observedOnlineAgents ?? 0,
        maxSimultaneousSlotsRegistered: maxHealthyBots?.totalParallelSlots ?? 0,
        maxSimultaneousPlaywrightTestsObserved: maxHealthyParallel,
        optimalParallelSweetSpot: optimalStep
          ? {
              requestedMaxParallel: optimalStep.requestedMaxParallel,
              throughputTestsPerMin: optimalStep.throughputTestsPerMin,
              wallClockMsFor32Tests: optimalStep.wallClockMs,
              p95TestDurationMs: optimalStep.testDurationMs.p95,
              peakObservedActiveSlots: optimalStep.peakObservedActiveSlots,
            }
          : null,
      },
      experimentA_simultaneousBots: experimentAResults,
      experimentB_parallelPlaywrightTests: experimentBResults,
    };

    fs.mkdirSync(path.dirname(REPORT_JSON_PATH), { recursive: true });
    fs.writeFileSync(REPORT_JSON_PATH, JSON.stringify(summary, null, 2));
    console.log(`\n[Stress] Relatório JSON exportado em: ${REPORT_JSON_PATH}`);
    console.log('[Stress] Conclusões:', JSON.stringify(summary.conclusions, null, 2));
  } finally {
    await cleanup();
  }
}

runStressBenchmark().catch((err) => {
  console.error('[Stress] ERRO FATAL:', err);
  process.exit(1);
});
