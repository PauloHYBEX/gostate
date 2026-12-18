import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

function loadSocketIoClient() {
  const candidates = [
    path.join(ROOT_DIR, 'agent', 'node_modules', 'socket.io-client'),
    path.join(ROOT_DIR, 'frontend', 'node_modules', 'socket.io-client'),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c)) {
      return require(c);
    }
  }
  throw new Error('socket.io-client not found in agent/node_modules or frontend/node_modules');
}

const { io } = loadSocketIoClient();
const BASE_URL = (process.env.GOSTATE_BASE_URL || 'http://127.0.0.1:4000').replace(/\/+$/, '');
const OUTPUT_JSON = path.join(ROOT_DIR, 'docs', 'validation', 'essence-one-by-one-live-report.json');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

async function verifySignedArtifact(urlPath, token) {
  const target = urlPath.startsWith('http') ? urlPath : `${BASE_URL}${urlPath}`;
  const res = await fetch(target, {
    method: 'GET',
    headers: urlPath.includes('artifact_token=') ? {} : { Authorization: `Bearer ${token}` },
  });
  const buf = await res.arrayBuffer();
  return { ok: res.ok, status: res.status, byteLength: buf.byteLength };
}

function connectRealtime(token) {
  return new Promise((resolve, reject) => {
    const socket = io(BASE_URL, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
    });
    const timer = setTimeout(() => {
      socket.disconnect();
      reject(new Error('Socket.IO connect timeout'));
    }, 15000);
    socket.once('connect', () => {
      clearTimeout(timer);
      resolve(socket);
    });
    socket.once('connect_error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function main() {
  if (!ADMIN_PASSWORD) {
    throw new Error('ADMIN_PASSWORD obrigatório no ambiente ou .env');
  }

  const login = await apiJson('POST', '/api/auth/login', null, {
    email: ADMIN_EMAIL,
    password: ADMIN_PASSWORD,
  });
  if (!login.ok || !login.data?.token) {
    throw new Error(`Falha login: ${login.status} ${login.raw}`);
  }
  const token = login.data.token;

  const projectsRes = await apiJson('GET', '/api/projects', token);
  const essence = (projectsRes.data?.projects || []).find((p) => p.name === 'Essence');
  if (!essence) {
    throw new Error('Projeto "Essence" não encontrado na base de dados.');
  }

  const suitesRes = await apiJson('GET', `/api/projects/${essence.id}/suites`, token);
  const suites = (suitesRes.data?.suites || []).sort((a, b) => (a.order_index ?? 0) - (b.order_index ?? 0));

  const cases = [];
  for (const suite of suites) {
    const tcRes = await apiJson('GET', `/api/suites/${suite.id}/testcases`, token);
    for (const tc of tcRes.data?.test_cases || []) {
      if (tc.status === 'active') {
        cases.push({ suiteName: suite.name, id: tc.id, title: tc.title, sourceKey: tc.source_key });
      }
    }
  }

  if (cases.length === 0) {
    throw new Error('Nenhum caso de teste ativo encontrado no projeto Essence.');
  }

  const socket = await connectRealtime(token);
  console.log(`[Live 1-by-1] Conectado ao WebSocket | Projeto Essence (${essence.id}) | Total de casos: ${cases.length}`);

  const results = [];
  const startedAll = performance.now();

  try {
    for (let idx = 0; idx < cases.length; idx++) {
      const tc = cases[idx];
      let finishedPromiseResolve;
      const finishedPromise = new Promise((resolve) => {
        finishedPromiseResolve = resolve;
      });

      const counters = {
        wsLiveFrames: 0,
        wsStepEvents: 0,
        wsLogEvents: 0,
        wsArtifactEvents: 0,
      };

      const createRes = await apiJson('POST', '/api/executions', token, {
        test_case_id: tc.id,
        browsers: ['chromium'],
        video_enabled: true,
        screenshot_enabled: true,
        timeout: 90000,
      });

      if (!createRes.ok || !createRes.data?.execution?.id) {
        throw new Error(`Falha ao disparar caso #${idx + 1} (${tc.title}): ${createRes.status} ${createRes.raw}`);
      }

      const execId = createRes.data.execution.id;

      const onLive = (p) => {
        if (p?.execId === execId) counters.wsLiveFrames += 1;
      };
      const onStep = (p) => {
        if (p?.execId === execId) counters.wsStepEvents += 1;
      };
      const onLog = (p) => {
        if (p?.execId === execId) counters.wsLogEvents += 1;
      };
      const onArtifact = (p) => {
        if (p?.execId === execId) counters.wsArtifactEvents += 1;
      };
      const onFinished = (p) => {
        if (p?.id === execId || p?.execId === execId) {
          finishedPromiseResolve(p);
        }
      };

      socket.on('exec:live', onLive);
      socket.on('exec:step', onStep);
      socket.on('exec:log', onLog);
      socket.on('exec:artifact', onArtifact);
      socket.on('exec:finished', onFinished);
      socket.emit('exec:watch', { execId, includeScript: false });

      const deadline = Date.now() + 95000;
      let detail = null;
      let settledBySocket = false;

      const raceResult = await Promise.race([
        finishedPromise.then(() => 'socket'),
        (async () => {
          await sleep(4500);
          while (Date.now() < deadline) {
            const check = await apiJson('GET', `/api/executions/${execId}`, token);
            const st = check.data?.execution?.status;
            if (st && ['passed', 'failed', 'error', 'cancelled'].includes(st)) {
              return 'poll';
            }
            await sleep(1500);
          }
          return 'timeout';
        })(),
      ]);

      settledBySocket = raceResult === 'socket';
      socket.emit('exec:unwatch', { execId });
      socket.off('exec:live', onLive);
      socket.off('exec:step', onStep);
      socket.off('exec:log', onLog);
      socket.off('exec:artifact', onArtifact);
      socket.off('exec:finished', onFinished);

      if (raceResult === 'timeout') {
        throw new Error(`Timeout aguardando término da execução #${idx + 1} (${execId} - ${tc.title})`);
      }

      // Brief grace so trailing video upload + status PATCH are flushed
      for (let attempt = 0; attempt < 8; attempt++) {
        const dRes = await apiJson('GET', `/api/executions/${execId}`, token);
        detail = dRes.data;
        const st = detail?.execution?.status;
        const arts = detail?.artifacts || [];
        const hasVideo = arts.some((a) => a.type === 'video');
        const hasShot = arts.some((a) => a.type === 'screenshot');
        if (st && ['passed', 'failed', 'error', 'cancelled'].includes(st) && hasVideo && hasShot) {
          break;
        }
        await sleep(350);
      }

      const ex = detail?.execution;
      const steps = detail?.steps || [];
      const artifacts = detail?.artifacts || [];
      const apiMetrics = Array.isArray(ex?.api_metrics) ? ex.api_metrics : [];
      const videoArt = artifacts.find((a) => a.type === 'video');
      const shotArts = artifacts.filter((a) => a.type === 'screenshot');

      const videoCheck = videoArt?.url ? await verifySignedArtifact(videoArt.url, token) : { ok: false, status: 0, byteLength: 0 };
      const firstShot = shotArts[0];
      const shotCheck = firstShot?.url ? await verifySignedArtifact(firstShot.url, token) : { ok: false, status: 0, byteLength: 0 };

      const record = {
        index: idx + 1,
        suiteName: tc.suiteName,
        testCaseId: tc.id,
        title: tc.title,
        execId,
        agentName: ex?.agent_name || null,
        status: ex?.status || 'unknown',
        durationMs: ex?.duration_ms ?? null,
        stepsCount: steps.length,
        passedSteps: steps.filter((s) => s.status === 'passed').length,
        apiMetricsCount: apiMetrics.length,
        settledBySocket,
        ...counters,
        videoFilename: videoArt?.filename || null,
        videoSizeBytes: videoArt?.size_bytes ?? videoCheck.byteLength,
        videoHttpStatus: videoCheck.status,
        screenshotCount: shotArts.length,
        screenshotBytes: shotCheck.byteLength,
        screenshotHttpStatus: shotCheck.status,
      };
      results.push(record);

      const ok =
        record.status === 'passed' &&
        record.stepsCount >= 3 &&
        record.apiMetricsCount >= 1 &&
        record.videoHttpStatus === 200 &&
        record.videoSizeBytes > 0 &&
        record.screenshotCount >= 1 &&
        record.screenshotHttpStatus === 200;

      console.log(
        `[${String(idx + 1).padStart(3, '0')}/${cases.length}] ${ok ? 'PASS' : 'FAIL'} | ${record.agentName || '?'} | ${record.durationMs ?? '?'}ms | live=${record.wsLiveFrames} | vid=${record.videoSizeBytes}B (${record.videoHttpStatus}) | png=${record.screenshotCount} (${record.screenshotHttpStatus}) | ${tc.title}`,
      );

      if (!ok) {
        console.error('DETALHE DA FALHA:', JSON.stringify(record, null, 2));
      }
    }
  } finally {
    socket.disconnect();
  }

  const totalWallMs = Math.round(performance.now() - startedAll);
  const summaryRes = await apiJson('GET', '/api/qa-hub/summary', token);
  const evidenceRes = await apiJson('GET', '/api/qa-hub/evidence?type=video&limit=5', token);
  const scriptsRes = await apiJson('GET', `/api/scripts?project_id=${essence.id}&limit=250`, token);

  const passedCount = results.filter((r) => r.status === 'passed').length;
  const withVideoCount = results.filter((r) => r.videoHttpStatus === 200 && r.videoSizeBytes > 0).length;
  const withScreenshotCount = results.filter((r) => r.screenshotCount >= 1 && r.screenshotHttpStatus === 200).length;
  const withLiveStreamCount = results.filter((r) => r.wsLiveFrames > 0 || r.wsStepEvents > 0 || r.wsLogEvents > 0).length;
  const withApiMetricsCount = results.filter((r) => r.apiMetricsCount >= 1).length;
  const agentDist = {};
  for (const r of results) {
    const k = r.agentName || 'unassigned';
    agentDist[k] = (agentDist[k] || 0) + 1;
  }

  const report = {
    executedAt: new Date().toISOString(),
    project: { id: essence.id, name: essence.name },
    totalCases: cases.length,
    executedOneByOne: results.length,
    passed: passedCount,
    failed: results.length - passedCount,
    withVideo: withVideoCount,
    withScreenshots: withScreenshotCount,
    withRealtimeEvents: withLiveStreamCount,
    withApiMetrics: withApiMetricsCount,
    totalWallClockMs: totalWallMs,
    agentDistribution: agentDist,
    scriptsLinkedToEssence: (scriptsRes.data?.scripts || []).length,
    qaHubSummary: summaryRes.data,
    sampleLiveVideoEvidence: evidenceRes.data?.evidence || [],
    hostFreeRamMb: Math.round(os.freemem() / (1024 * 1024)),
    results,
  };

  fs.mkdirSync(path.dirname(OUTPUT_JSON), { recursive: true });
  fs.writeFileSync(OUTPUT_JSON, JSON.stringify(report, null, 2));

  console.log('\n=== RESUMO FINAL 1 A 1 ===');
  console.log(
    JSON.stringify(
      {
        project: report.project,
        totalCases: report.totalCases,
        passed: report.passed,
        failed: report.failed,
        withVideo: report.withVideo,
        withScreenshots: report.withScreenshots,
        withRealtimeEvents: report.withRealtimeEvents,
        withApiMetrics: report.withApiMetrics,
        totalWallClockMs: report.totalWallClockMs,
        agentDistribution: report.agentDistribution,
        scriptsLinkedToEssence: report.scriptsLinkedToEssence,
        qaHubCounts: report.qaHubSummary?.counts,
      },
      null,
      2,
    ),
  );

  if (report.failed > 0 || report.withVideo !== report.totalCases || report.withScreenshots !== report.totalCases) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('[Live 1-by-1] ERRO:', err);
  process.exit(1);
});
