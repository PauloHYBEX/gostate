import { createRequire } from 'module';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const { io } = require(path.join(ROOT, 'agent', 'node_modules', 'socket.io-client'));

const API_URL = process.env.API_URL || 'http://127.0.0.1:4000';
const ENV_PATH = path.join(ROOT, '.env');
const OUT_JSON = path.join(ROOT, 'docs', 'validation', 'stress-load-report.json');
const OUT_MD = path.join(ROOT, 'docs', 'validation', 'STRESS-LOAD-REPORT.md');

function readEnv() {
  const map = {};
  if (!fs.existsSync(ENV_PATH)) return map;
  for (const line of fs.readFileSync(ENV_PATH, 'utf8').split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx > 0) map[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
  }
  return map;
}

function percentile(sorted, p) {
  if (sorted.length === 0) return 0;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[idx] * 100) / 100;
}

function summarizeTimings(results, wallMs) {
  const durations = results.map((r) => r.durationMs).sort((a, b) => a - b);
  const status2xx = results.filter((r) => r.status >= 200 && r.status < 300).length;
  const status4xx = results.filter((r) => r.status >= 400 && r.status < 500).length;
  const status5xx = results.filter((r) => r.status >= 500 || r.status === 0).length;
  return {
    total: results.length,
    status2xx,
    status4xx,
    status5xx,
    errorRate5xxPct: results.length ? Number(((status5xx / results.length) * 100).toFixed(2)) : 0,
    wallMs: Math.round(wallMs),
    rps: wallMs > 0 ? Number(((results.length / wallMs) * 1000).toFixed(2)) : 0,
    minMs: durations[0] ? Math.round(durations[0] * 100) / 100 : 0,
    p50Ms: percentile(durations, 50),
    p95Ms: percentile(durations, 95),
    p99Ms: percentile(durations, 99),
    maxMs: durations.length ? Math.round(durations[durations.length - 1] * 100) / 100 : 0,
  };
}

async function timedFetch(method, urlPath, token, body) {
  const start = performance.now();
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${API_URL}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, ok: res.ok, json, text, durationMs: performance.now() - start };
  } catch (err) {
    return { status: 0, ok: false, json: null, text: String(err), durationMs: performance.now() - start };
  }
}

async function main() {
  const env = readEnv();
  const adminEmail = env.ADMIN_EMAIL || 'admin@gostate.dev';
  const adminPass = env.ADMIN_PASSWORD;
  if (!adminPass) throw new Error('ADMIN_PASSWORD missing in .env');

  const login = await timedFetch('POST', '/api/auth/login', null, { email: adminEmail, password: adminPass });
  if (!login.ok || !login.json?.token) {
    throw new Error(`Admin login failed: ${login.status} ${login.text}`);
  }
  const jwt = login.json.token;

  const report = {
    executedAt: new Date().toISOString(),
    apiUrl: API_URL,
    authoringBurst: {},
    readBurst: {},
    parallelExecutionBurst: {},
    ephemeralVideoBurst: {},
    cleanup: {},
  };

  // ---------------------------------------------------------------------------
  // A. 36 Concurrent Authoring Requests (inspect-selectors, validate-case, ai-validate, preview)
  // ---------------------------------------------------------------------------
  const validCasePayload = {
    title: 'Stress Validation Case',
    url: 'http://backend:4000/api/qa-fixtures/app',
    browser: 'chromium',
    steps: [
      { order: 1, type: 'goto', label: 'Abrir fixture', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
      { order: 2, type: 'click', label: 'Carregar pedidos', params: { selector: '#load-orders-btn' } },
      { order: 3, type: 'expect_text', label: 'Validar cliente', params: { selector: '#orders-tbody', text: 'Ana Beatriz Silva' } },
    ],
  };
  const previewPayload = {
    template: 'web-text',
    objective: 'Validar portal fixture sob carga',
    businessRule: 'Titulo deve estar visivel',
    preconditions: 'Backend local ativo',
    url: 'http://backend:4000/api/qa-fixtures/app',
    expectedText: 'goState Fixture Portal',
  };

  const authoringTasks = [];
  for (let i = 0; i < 4; i++) {
    authoringTasks.push(() => timedFetch('POST', '/api/qa-authoring/inspect-selectors', jwt, {
      url: 'http://backend:4000/api/qa-fixtures/app',
      targetHint: 'Entrar',
    }));
  }
  for (let i = 0; i < 12; i++) {
    authoringTasks.push(() => timedFetch('POST', '/api/qa-authoring/validate-case', jwt, validCasePayload));
  }
  for (let i = 0; i < 12; i++) {
    authoringTasks.push(() => timedFetch('POST', '/api/qa-authoring/ai-validate', jwt, validCasePayload));
  }
  for (let i = 0; i < 8; i++) {
    authoringTasks.push(() => timedFetch('POST', '/api/qa-authoring/preview', jwt, previewPayload));
  }

  const authStart = performance.now();
  const authResults = await Promise.all(authoringTasks.map((fn) => fn()));
  const authWall = performance.now() - authStart;
  report.authoringBurst = summarizeTimings(authResults, authWall);

  // ---------------------------------------------------------------------------
  // B. 120 Concurrent Read Requests (essence-routines, qa-hub/summary, search, pulse)
  // ---------------------------------------------------------------------------
  const readPaths = [
    '/api/qa-authoring/essence-routines',
    '/api/qa-hub/summary',
    '/api/search?q=2127',
    '/api/pulse',
  ];
  const readTasks = [];
  for (let i = 0; i < 120; i++) {
    const p = readPaths[i % readPaths.length];
    readTasks.push(() => timedFetch('GET', p, jwt));
  }
  const readStart = performance.now();
  const readResults = await Promise.all(readTasks.map((fn) => fn()));
  const readWall = performance.now() - readStart;
  report.readBurst = summarizeTimings(readResults, readWall);

  // ---------------------------------------------------------------------------
  // C. Parallel Playwright Execution Burst (8 concurrent runs in temp project)
  // ---------------------------------------------------------------------------
  let stressProjectId = null;
  try {
    const projRes = await timedFetch('POST', '/api/projects', jwt, {
      name: `Stress Burst ${Date.now()}`,
      description: 'Temporary Wave 3 stress test project',
    });
    if (!projRes.ok) throw new Error(`Create stress project failed: ${projRes.status} ${projRes.text}`);
    stressProjectId = projRes.json.project.id;

    const suiteRes = await timedFetch('POST', `/api/projects/${stressProjectId}/suites`, jwt, {
      name: 'Stress Suite x8',
      description: '8 concurrent fixture tests',
    });
    const suiteId = suiteRes.json.suite.id;

    const tcIds = [];
    for (let i = 0; i < 8; i++) {
      const isApi = i % 2 === 1;
      const tcRes = await timedFetch('POST', `/api/suites/${suiteId}/testcases`, jwt, {
        title: `Stress Case #${i + 1} (${isApi ? 'API' : 'Web'})`,
        type: isApi ? 'api' : 'web',
        steps: isApi
          ? [
              {
                order: 1,
                type: 'api_call',
                label: 'GET /api/qa-fixtures/api/orders',
                params: {
                  url: 'http://backend:4000/api/qa-fixtures/api/orders',
                  method: 'GET',
                  expectedStatus: '200',
                  expectedBody: '{"total":3}',
                },
              },
            ]
          : [
              { order: 1, type: 'goto', label: 'Abrir fixture', params: { url: 'http://backend:4000/api/qa-fixtures/app' } },
              { order: 2, type: 'click', label: 'Carregar pedidos', params: { selector: '#load-orders-btn' } },
              { order: 3, type: 'expect_text', label: 'Validar tabela', params: { selector: '#orders-tbody', text: 'Ana Beatriz Silva' } },
            ],
      });
      tcIds.push(tcRes.json.test_case.id);
    }

    const batchStart = performance.now();
    const batchRes = await timedFetch('POST', '/api/batches', jwt, {
      project_id: stressProjectId,
      test_case_ids: tcIds,
      label: 'Stress Burst 8x',
      max_parallel: 3,
      browsers: ['chromium'],
      screenshot_enabled: true,
      video_enabled: false,
      timeout: 60000,
    });
    if (!batchRes.ok) throw new Error(`Create stress batch failed: ${batchRes.status} ${batchRes.text}`);
    const batchId = batchRes.json.batch.id;

    let batchDetail = null;
    for (let i = 0; i < 90; i++) {
      const b = await timedFetch('GET', `/api/batches/${batchId}`, jwt);
      if (b.ok) {
        batchDetail = b.json;
        if (batchDetail.batch.status === 'completed' || batchDetail.batch.status === 'cancelled') break;
      }
      await new Promise((r) => setTimeout(r, 1000));
    }
    const batchWall = performance.now() - batchStart;
    const execs = batchDetail?.executions || [];
    report.parallelExecutionBurst = {
      batchId,
      status: batchDetail?.batch?.status,
      total: execs.length,
      passed: execs.filter((e) => e.status === 'passed').length,
      failed: execs.filter((e) => e.status !== 'passed').length,
      wallMs: Math.round(batchWall),
      avgExecDurationMs: execs.length
        ? Math.round(execs.reduce((acc, e) => acc + (e.duration_ms || 0), 0) / execs.length)
        : 0,
    };
  } finally {
    if (stressProjectId) {
      const del = await timedFetch('DELETE', `/api/projects/${stressProjectId}`, jwt);
      report.cleanup.stressProjectDeleted = del.status;
    }
  }

  // ---------------------------------------------------------------------------
  // D. Simultaneous Ephemeral Self-Destroying Containers with Video + Live Stream
  // ---------------------------------------------------------------------------
  const specsRes = await timedFetch('GET', '/api/qa-hub/specs?limit=20', jwt);
  const targetSpec = (specsRes.json?.specs || []).find((s) => s.spec_key?.includes('01_go_totalizador_cancelar_ticket_2100'))
    || specsRes.json?.specs?.[0];
  const specDet = await timedFetch('GET', `/api/qa-hub/specs/${targetSpec.id}`, jwt);
  const baseExecId = specDet.json?.executionId || specDet.json?.runs?.[0]?.executionId;
  if (!baseExecId) throw new Error('No Essence baseExecId found for ephemeral video test');

  const liveFramesByExec = new Map();
  const socket = io(API_URL, { auth: { token: jwt }, transports: ['websocket', 'polling'] });
  socket.on('exec:live', (payload) => {
    const eid = payload?.execId;
    if (!eid) return;
    liveFramesByExec.set(eid, (liveFramesByExec.get(eid) || 0) + 1);
  });
  await new Promise((resolve) => {
    const t = setTimeout(resolve, 3000);
    socket.on('connect', () => { clearTimeout(t); resolve(); });
  });

  const ephStart = performance.now();
  const ephTriggers = await Promise.all([
    timedFetch('POST', `/api/executions/${baseExecId}/rerun`, jwt, {
      execution_mode: 'ephemeral',
      video_enabled: true,
      screenshot_enabled: true,
      ephemeral_config: { base_image: 'gostate-agent:local', memory_mb: 1024, ttl_seconds: 180 },
    }),
    timedFetch('POST', `/api/executions/${baseExecId}/rerun`, jwt, {
      execution_mode: 'ephemeral',
      video_enabled: true,
      screenshot_enabled: true,
      ephemeral_config: { base_image: 'gostate-agent:local', memory_mb: 1024, ttl_seconds: 180 },
    }),
  ]);

  const ephExecIds = ephTriggers.map((r) => r.json?.execution?.id).filter(Boolean);
  for (const eid of ephExecIds) {
    socket.emit('exec:watch', eid);
  }
  const ephResults = await Promise.all(
    ephExecIds.map(async (eid) => {
      for (let i = 0; i < 120; i++) {
        const d = await timedFetch('GET', `/api/executions/${eid}`, jwt);
        const st = d.json?.execution?.status;
        if (st && ['passed', 'failed', 'error', 'cancelled'].includes(st)) {
          return d.json;
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      return null;
    })
  );

  // Wait up to 15s for video flush & container auto-destroy
  let containerState = null;
  for (let i = 0; i < 15; i++) {
    const c = await timedFetch('GET', '/api/containers', jwt);
    const runs = (c.json?.ephemeral_runs || []).filter((r) => ephExecIds.includes(r.execution_id));
    const liveEph = (c.json?.containers || []).filter((ct) => ct.ephemeral || ct.name?.startsWith('gostate-eph-'));
    containerState = { runs, liveEphCount: liveEph.length };
    if (runs.length === ephExecIds.length && runs.every((r) => r.destroyed_at) && liveEph.length === 0) break;
    await new Promise((r) => setTimeout(r, 1000));
  }
  const ephWall = performance.now() - ephStart;
  socket.disconnect();

  // Re-fetch execution details after video flush window
  const finalEphDetails = await Promise.all(ephExecIds.map((eid) => timedFetch('GET', `/api/executions/${eid}`, jwt)));
  const ephRunsSummary = finalEphDetails.map((d, idx) => {
    const ex = d.json?.execution;
    const arts = d.json?.artifacts || [];
    const videos = arts.filter((a) => a.type === 'video' || /\.webm$/i.test(a.filename || ''));
    const shots = arts.filter((a) => a.type === 'screenshot' || /\.png$/i.test(a.filename || ''));
    return {
      execId: ex?.id || ephExecIds[idx],
      ephemeralName: ex?.ephemeral_name || null,
      status: ex?.status || null,
      durationMs: ex?.duration_ms || null,
      liveFramesReceived: liveFramesByExec.get(ephExecIds[idx]) || 0,
      videoArtifacts: videos.length,
      screenshotArtifacts: shots.length,
    };
  });

  report.ephemeralVideoBurst = {
    simultaneousCount: ephExecIds.length,
    wallMs: Math.round(ephWall),
    runs: ephRunsSummary,
    orphansRemaining: containerState?.liveEphCount ?? -1,
    allDestroyed: (containerState?.runs || []).length === ephExecIds.length
      && (containerState?.runs || []).every((r) => Boolean(r.destroyed_at))
      && (containerState?.liveEphCount ?? 1) === 0,
  };

  // Write JSON & Markdown reports
  fs.mkdirSync(path.dirname(OUT_JSON), { recursive: true });
  fs.writeFileSync(OUT_JSON, JSON.stringify(report, null, 2));

  const md = `# goState Wave 3 — Relatório de Stress, Carga e Containers Efêmeros

- **Data de execução:** ${report.executedAt}
- **Alvo:** \`${report.apiUrl}\` (Stack Kiri Compose: Backend + Frontend Nginx + Admin Nginx + Agent + Docker Socket)

## 1. Rajada de Autoria & IA (\`${report.authoringBurst.total}\` requisições simultâneas)

| Métrica | Valor |
|---|---|
| Total de requisições | ${report.authoringBurst.total} (4 \`inspect-selectors\`, 12 \`validate-case\`, 12 \`ai-validate\`, 8 \`preview\`) |
| HTTP 2xx / 4xx / 5xx | ${report.authoringBurst.status2xx} / ${report.authoringBurst.status4xx} / **${report.authoringBurst.status5xx}** (${report.authoringBurst.errorRate5xxPct}% 5xx) |
| Latência p50 / p95 / p99 | ${report.authoringBurst.p50Ms} ms / ${report.authoringBurst.p95Ms} ms / ${report.authoringBurst.p99Ms} ms |
| Latência Máxima / Vazão | ${report.authoringBurst.maxMs} ms / **${report.authoringBurst.rps} req/s** |

## 2. Rajada de Leitura Concorrente (\`${report.readBurst.total}\` requisições simultâneas)

| Métrica | Valor |
|---|---|
| Total de requisições | ${report.readBurst.total} (30x \`essence-routines\`, 30x \`qa-hub/summary\`, 30x \`search?q=2127\`, 30x \`pulse\`) |
| HTTP 2xx / 4xx / 5xx | ${report.readBurst.status2xx} / ${report.readBurst.status4xx} / **${report.readBurst.status5xx}** (${report.readBurst.errorRate5xxPct}% 5xx) |
| Latência p50 / p95 / p99 | ${report.readBurst.p50Ms} ms / ${report.readBurst.p95Ms} ms / ${report.readBurst.p99Ms} ms |
| Latência Máxima / Vazão | ${report.readBurst.maxMs} ms / **${report.readBurst.rps} req/s** |

## 3. Lote Paralelo Playwright (\`${report.parallelExecutionBurst.total}\` execuções concorrentes)

- **Batch ID:** \`${report.parallelExecutionBurst.batchId}\`
- **Status final:** \`${report.parallelExecutionBurst.status}\` (**${report.parallelExecutionBurst.passed}/${report.parallelExecutionBurst.total} aprovadas**, ${report.parallelExecutionBurst.failed} falhas)
- **Tempo total (wall):** ${report.parallelExecutionBurst.wallMs} ms | **Duração média por caso:** ${report.parallelExecutionBurst.avgExecDurationMs} ms

## 4. Containers Efêmeros Simultâneos com Vídeo \`.webm\` + Stream Ao Vivo

- **Execuções simultâneas:** ${report.ephemeralVideoBurst.simultaneousCount} | **Tempo total (wall):** ${report.ephemeralVideoBurst.wallMs} ms
- **Auto-destruição confirmada:** \`${report.ephemeralVideoBurst.allDestroyed}\` (**Órfãos restantes:** \`${report.ephemeralVideoBurst.orphansRemaining}\`)

| Execução | Container Efêmero | Status | Duração | Frames \`exec:live\` | Vídeos \`.webm\` | Screenshots |
|---|---|---|---|---|---|---|
${report.ephemeralVideoBurst.runs.map((r) => `| \`${r.execId.slice(0, 8)}\` | \`${r.ephemeralName || '-'}\` | \`${r.status}\` | ${r.durationMs} ms | ${r.liveFramesReceived} | ${r.videoArtifacts} | ${r.screenshotArtifacts} |`).join('\n')}

## 5. Limpeza

- Projeto temporário de stress removido (\`DELETE /api/projects/:id\` -> HTTP \`${report.cleanup.stressProjectDeleted}\`).
`;
  fs.writeFileSync(OUT_MD, md);

  console.log('=== WAVE 3 STRESS & LOAD REPORT ===');
  console.log(JSON.stringify(report, null, 2));

  if (report.authoringBurst.status5xx > 0 || report.readBurst.status5xx > 0) {
    throw new Error('5xx errors observed during stress burst');
  }
  if (report.parallelExecutionBurst.passed !== 8) {
    throw new Error(`Expected 8/8 passed in parallel burst, got ${report.parallelExecutionBurst.passed}/${report.parallelExecutionBurst.total}`);
  }
  if (!report.ephemeralVideoBurst.allDestroyed || report.ephemeralVideoBurst.runs.some((r) => r.videoArtifacts === 0 || r.liveFramesReceived === 0)) {
    throw new Error('Ephemeral video burst failed video/live-frame/auto-destroy assertion');
  }
}

main().catch((err) => {
  console.error('STRESS SUITE FAILED:', err);
  process.exit(1);
});
