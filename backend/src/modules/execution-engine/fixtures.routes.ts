import { Router, Request, Response } from 'express';
import { getDb } from '../../db/schema';
import { parseJSON } from '../../shared/utils';

const router = Router();

const ORDERS = [
  { id: 'ORD-1001', customer: 'Ana Beatriz Silva', items: 3, total: 249.9, status: 'paid' },
  { id: 'ORD-1002', customer: 'Carlos Eduardo Lima', items: 1, total: 89.5, status: 'pending' },
  { id: 'ORD-1003', customer: 'Mariana Souza', items: 5, total: 512.0, status: 'delivered' },
];

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function resolveScenarioState(specKey: string, req: Request) {
  const db = getDb();
  const spec = db.prepare(`
    SELECT sp.id, sp.spec_key, sp.sprint, sp.title, r.status AS latest_status, r.steps_json, tc.automation_base
    FROM qa_hub_specs sp
    LEFT JOIN test_cases tc ON tc.id = sp.test_case_id
    LEFT JOIN qa_hub_runs r ON r.spec_id = sp.id
    WHERE sp.spec_key = ?
    ORDER BY COALESCE(r.finished_at, r.started_at, r.updated_at) DESC
    LIMIT 1
  `).get(specKey) as {
    id: string;
    spec_key: string;
    sprint: string;
    title: string;
    latest_status: string | null;
    steps_json: string | null;
    automation_base: string | null;
  } | undefined;

  const q = req.query as Record<string, string | undefined>;
  const b = (req.body || {}) as Record<string, unknown>;

  const simulateFix = String(q.simulateFix ?? b.simulateFix ?? 'false') === 'true';
  const simulateRegression = String(q.simulateRegression ?? b.simulateRegression ?? 'false') === 'true';
  const expected = String(q.expected ?? b.expected ?? spec?.latest_status ?? 'APROVADO').toUpperCase();
  const explicitStatus = Number(q.statusCode ?? b.statusCode);
  const delayMs = Math.min(10000, Math.max(0, Number(q.delayMs ?? b.delayMs ?? 0) || 0));
  const offset = Number(q.offset ?? b.offset ?? 180);

  let effectiveOutcome = expected || 'APROVADO';
  let httpStatus = Number.isInteger(explicitStatus) && explicitStatus >= 100 && explicitStatus <= 599
    ? explicitStatus
    : 200;

  if (simulateFix) {
    effectiveOutcome = 'APROVADO';
    httpStatus = 200;
  } else if (simulateRegression) {
    effectiveOutcome = 'REPROVADO';
    httpStatus = Number.isInteger(explicitStatus) && explicitStatus >= 400 ? explicitStatus : 500;
  } else if (expected === 'REPROVADO') {
    effectiveOutcome = 'REPROVADO';
    httpStatus = Number.isInteger(explicitStatus) && explicitStatus >= 100 ? explicitStatus : 500;
  }

  const rawSteps = parseJSON<Array<{ name?: string; status?: string; details?: string }>>(spec?.steps_json, []);
  const baseCheckpoints = parseJSON<{ checkpoints?: Array<{ name?: string; expectedStatus?: string; details?: string }> }>(
    spec?.automation_base,
    {},
  ).checkpoints;
  const resolvedSteps =
    rawSteps.length > 0
      ? rawSteps
      : Array.isArray(baseCheckpoints) && baseCheckpoints.length > 0
        ? baseCheckpoints.map((cp) => ({
            name: cp.name,
            status: cp.expectedStatus || 'OK',
            details: cp.details || '',
          }))
        : [];

  const checkpoints = resolvedSteps.length > 0
    ? resolvedSteps.map((s) => ({
        name: s.name || 'CT01',
        status: simulateFix ? 'OK' : (simulateRegression ? 'FALHOU' : (s.status || 'OK')),
        details: s.details || '',
      }))
    : [{ name: 'CT01 — Cenário QA', status: effectiveOutcome === 'REPROVADO' ? 'FALHOU' : 'OK', details: '' }];

  return {
    specKey,
    sprint: spec?.sprint || 'sandbox',
    title: spec?.title || specKey,
    effectiveOutcome,
    httpStatus,
    delayMs,
    offset: Number.isFinite(offset) ? offset : 180,
    simulateFix,
    simulateRegression,
    checkpoints,
    customPayload: b.customPayload ?? null,
  };
}

router.get('/app', (_req: Request, res: Response) => {
  res.type('html').send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>goState QA Fixture App</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; max-width: 720px; margin-bottom: 16px; }
    label { display: block; font-size: 13px; margin-bottom: 4px; font-weight: 600; }
    input, button { padding: 8px 12px; border-radius: 6px; border: 1px solid #cbd5e1; font-size: 14px; }
    button { background: #2563eb; color: #fff; border-color: #2563eb; cursor: pointer; }
    table { width: 100%; border-collapse: collapse; margin-top: 12px; }
    th, td { text-align: left; padding: 8px; border-bottom: 1px solid #e2e8f0; font-size: 14px; }
    .hidden { display: none; }
  </style>
</head>
<body>
  <h1>goState Fixture Portal</h1>
  <div class="card">
    <h2>Autenticação</h2>
    <form id="login-form">
      <div>
        <label for="email">E-mail</label>
        <input id="email" name="email" type="email" value="qa@gostate.local" required />
      </div>
      <div style="margin-top:8px">
        <label for="password">Senha</label>
        <input id="password" name="password" type="password" value="qa123456" required />
      </div>
      <div style="margin-top:12px">
        <button id="login-btn" type="submit">Entrar</button>
      </div>
    </form>
    <p id="status-message" role="status" class="hidden"></p>
  </div>

  <div class="card">
    <h2>Pedidos</h2>
    <button id="load-orders-btn" type="button">Carregar Pedidos</button>
    <table id="orders-table">
      <thead>
        <tr><th>ID</th><th>Cliente</th><th>Itens</th><th>Total</th><th>Status</th></tr>
      </thead>
      <tbody id="orders-tbody"></tbody>
    </table>
  </div>

  <script>
    const statusEl = document.getElementById('status-message');
    const tbody = document.getElementById('orders-tbody');

    function renderOrders(orders) {
      tbody.replaceChildren();
      for (const o of (orders || [])) {
        const tr = document.createElement('tr');
        const cells = [o.id, o.customer, String(o.items), Number(o.total).toFixed(2), o.status];
        for (const text of cells) {
          const td = document.createElement('td');
          td.textContent = text;
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
    }

    async function loadOrders() {
      const res = await fetch('/api/qa-fixtures/api/orders');
      const data = await res.json();
      renderOrders(data.orders || []);
    }

    document.getElementById('login-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('email').value;
      const password = document.getElementById('password').value;
      const res = await fetch('/api/qa-fixtures/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const body = await res.json();
      statusEl.classList.remove('hidden');
      if (res.ok) {
        statusEl.textContent = 'Sessão autenticada: ' + body.user.email;
        await loadOrders();
      } else {
        statusEl.textContent = body.error || 'Falha no login';
      }
    });

    document.getElementById('load-orders-btn').addEventListener('click', loadOrders);
  </script>
</body>
</html>`);
});

router.post('/api/login', (req: Request, res: Response) => {
  const { email, password } = req.body || {};
  if (!email || !password || password === 'invalid') {
    res.status(401).json({ ok: false, error: 'Credenciais inválidas' });
    return;
  }
  res.json({
    ok: true,
    token: 'fixture-deterministic-token',
    user: { email: String(email), role: 'tester' },
  });
});

router.get('/api/orders', (_req: Request, res: Response) => {
  res.json({
    orders: ORDERS,
    total: ORDERS.length,
  });
});

router.all('/qa-scenario/:specKey/api', async (req: Request, res: Response) => {
  const specKey = decodeURIComponent(req.params.specKey || 'custom');
  const state = resolveScenarioState(specKey, req);
  if (state.delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, state.delayMs));
  }
  res.status(state.httpStatus).json({
    ok: state.httpStatus < 400,
    specKey: state.specKey,
    sprint: state.sprint,
    outcome: state.effectiveOutcome,
    status: state.httpStatus,
    offset: state.offset,
    checkpointsCount: state.checkpoints.length,
    customPayload: state.customPayload,
  });
});

router.get('/qa-scenario/:specKey*', (req: Request, res: Response) => {
  const wildcard = (req.params as Record<string, string | undefined>)[0] || '';
  const rawParam = req.params.specKey + wildcard;
  const specKey = decodeURIComponent(rawParam || 'custom');
  const state = resolveScenarioState(specKey, req);
  const badgeColor = state.effectiveOutcome === 'REPROVADO' ? '#dc2626' : (state.effectiveOutcome.includes('RESSALVA') ? '#d97706' : '#16a34a');

  res.type('html').send(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${escapeHtml(state.title)}</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 24px; background: #f8fafc; color: #0f172a; }
    .card { background: #fff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 16px; max-width: 800px; margin-bottom: 16px; }
    .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-weight: 700; font-size: 12px; color: #fff; background: ${badgeColor}; }
    ul { padding-left: 20px; }
    li { margin: 6px 0; font-size: 14px; }
  </style>
</head>
<body>
  <div class="card">
    <h1 id="scenario-title">${escapeHtml(state.title)}</h1>
    <p>Sprint: <strong>${escapeHtml(state.sprint)}</strong> | Spec: <code>${escapeHtml(state.specKey)}</code></p>
    <p>Status: <span class="badge" data-testid="scenario-status">${escapeHtml(state.effectiveOutcome)}</span></p>
  </div>
  <div class="card">
    <h2>Checkpoints</h2>
    <ul id="checkpoints-list"></ul>
  </div>
  <script>
    const checkpoints = ${JSON.stringify(state.checkpoints)};
    const list = document.getElementById('checkpoints-list');
    checkpoints.forEach((cp, idx) => {
      const li = document.createElement('li');
      li.setAttribute('data-testid', 'checkpoint-' + idx);
      li.textContent = '[' + (cp.status || 'OK') + '] ' + (cp.name || ('CT' + (idx + 1)));
      list.appendChild(li);
    });
  </script>
</body>
</html>`);
});

export default router;
