import { z } from 'zod';

export const AutomationCheckpointSchema = z.object({
  name: z.string().min(1).max(240),
  expectedStatus: z.string().max(40).optional(),
  details: z.string().max(1000).optional(),
});

export const AutomationBaseSchema = z.object({
  specKey: z.string().max(240).optional(),
  sprint: z.string().max(120).optional(),
  targetMode: z.enum(['auto', 'sandbox', 'live', 'ephemeral']).default('auto'),
  baseUrl: z.string().min(1).max(500).default('http://backend:4000/api/qa-fixtures/app'),
  liveUrl: z.string().max(500).default('http://host.docker.internal:4200'),
  expectedOriginalStatus: z.string().max(60).default('APROVADO'),
  expectedHttpStatus: z.number().int().min(100).max(599).default(200),
  simulateRegression: z.boolean().default(false),
  simulateFix: z.boolean().default(false),
  maxApiLatencyMs: z.number().int().min(50).max(120000).default(3000),
  checkpoints: z.array(AutomationCheckpointSchema).default([]),
  variables: z.record(z.string()).default({}),
  customScript: z.string().max(100000).optional(),
});

export type AutomationBaseConfig = z.infer<typeof AutomationBaseSchema>;

export function buildDefaultAutomationBase(params: {
  specKey: string;
  sprint: string;
  title: string;
  originalStatus?: string;
  steps?: Array<{ name?: string; status?: string; details?: string }>;
}): AutomationBaseConfig {
  const encodedKey = encodeURIComponent(params.specKey);
  const baseUrl = `http://backend:4000/api/qa-fixtures/qa-scenario/${encodedKey}`;
  const expectedOriginalStatus = (params.originalStatus || 'APROVADO').trim().toUpperCase();
  const checkpoints = Array.isArray(params.steps) && params.steps.length > 0
    ? params.steps.slice(0, 20).map((s, idx) => ({
        name: String(s.name || `CT${String(idx + 1).padStart(2, '0')}`),
        expectedStatus: s.status ? String(s.status) : 'OK',
        details: s.details ? String(s.details).slice(0, 300) : undefined,
      }))
    : [{ name: 'CT01 — Cenário Principal', expectedStatus: 'OK' }];

  const base: AutomationBaseConfig = {
    specKey: params.specKey,
    sprint: params.sprint,
    targetMode: 'auto',
    baseUrl,
    liveUrl: 'http://host.docker.internal:4200',
    expectedOriginalStatus,
    expectedHttpStatus: 200,
    simulateRegression: false,
    simulateFix: false,
    maxApiLatencyMs: 3000,
    checkpoints,
    variables: {},
  };

  base.customScript = buildScenarioPlaywrightScript(base, params.title);
  return base;
}

export function mergeAutomationBase(
  base: Partial<AutomationBaseConfig> | null | undefined,
  override: Partial<AutomationBaseConfig> | null | undefined,
): AutomationBaseConfig {
  const mergedRaw = {
    ...(base || {}),
    ...(override || {}),
    variables: {
      ...(base?.variables || {}),
      ...(override?.variables || {}),
    },
  };
  const parsed = AutomationBaseSchema.safeParse(mergedRaw);
  if (parsed.success) return parsed.data;
  return AutomationBaseSchema.parse({});
}

export function buildScenarioPlaywrightScript(
  base: AutomationBaseConfig,
  title = 'goState QA Scenario',
): string {
  const q = JSON.stringify;
  const serializedBase = q({
    specKey: base.specKey || 'custom',
    sprint: base.sprint || 'geral',
    targetMode: base.targetMode,
    baseUrl: base.baseUrl,
    liveUrl: base.liveUrl,
    expectedOriginalStatus: base.expectedOriginalStatus,
    expectedHttpStatus: base.expectedHttpStatus,
    simulateRegression: base.simulateRegression,
    simulateFix: base.simulateFix,
    maxApiLatencyMs: base.maxApiLatencyMs,
    checkpoints: base.checkpoints,
  });

  return `const { test, expect } = require('@playwright/test');

const apiMetrics = [];
const bakedBase = ${serializedBase};

function resolveRuntimeBase() {
  try {
    if (process.env.GOSTATE_AUTOMATION_BASE) {
      return { ...bakedBase, ...JSON.parse(process.env.GOSTATE_AUTOMATION_BASE) };
    }
  } catch (err) {
    console.warn('[qa-automation-base] GOSTATE_AUTOMATION_BASE inválido, usando bakedBase:', err instanceof Error ? err.message : String(err));
  }
  return bakedBase;
}

test.afterEach(async ({}, testInfo) => {
  if (apiMetrics.length) {
    await testInfo.attach('api-metrics', {
      body: Buffer.from(JSON.stringify(apiMetrics, null, 2)),
      contentType: 'application/json',
    });
  }
});

test(${q(title)}, async ({ page }, testInfo) => {
  const cfg = resolveRuntimeBase();
  let rawBase = (cfg.targetMode === 'live' && cfg.liveUrl) ? cfg.liveUrl : cfg.baseUrl;
  if (process.env.GOSTATE_BACKEND_ORIGIN && cfg.targetMode !== 'live') {
    const cleanOrigin = String(process.env.GOSTATE_BACKEND_ORIGIN).replace(new RegExp('/+$'), '');
    rawBase = rawBase.replace(new RegExp('^https?://backend:4000(?=/|$)', 'i'), cleanOrigin);
  }
  const query = new URLSearchParams({
    mode: String(cfg.targetMode || 'auto'),
    expected: String(cfg.expectedOriginalStatus || 'APROVADO'),
    simulateRegression: String(Boolean(cfg.simulateRegression)),
    simulateFix: String(Boolean(cfg.simulateFix)),
    expectedHttpStatus: String(cfg.expectedHttpStatus || 200),
  });
  const targetUrl = rawBase + (rawBase.includes('?') ? '&' : '?') + query.toString();
  const apiUrl = rawBase.replace(/\\/$/, '') + '/api?' + query.toString();

  await test.step('CT01 — Carregar cenário QA e validar título', async () => {
    await page.goto(targetUrl, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#scenario-title')).toBeVisible();
    await page.waitForTimeout(420);
  });

  const checkpoints = Array.isArray(cfg.checkpoints) ? cfg.checkpoints.slice(0, 8) : [];
  if (checkpoints.length > 0) {
    await test.step('CT02 — Verificar checkpoints do cenário (' + checkpoints.length + ')', async () => {
      for (let i = 0; i < checkpoints.length; i++) {
        const cpLocator = page.locator('[data-testid="checkpoint-' + i + '"]');
        await expect(cpLocator).toBeVisible();
      }
      await page.locator('#checkpoints-list').scrollIntoViewIfNeeded();
    });
  }

  await test.step('CT03 — Validar contrato e latência da API do cenário', async () => {
    const started = performance.now();
    const metric = { method: 'GET', endpoint: new URL(apiUrl).pathname, url: apiUrl, status: null, durationMs: 0, contractOk: false };
    try {
      const response = await page.request.fetch(apiUrl, { method: 'GET', timeout: 15000 });
      metric.status = response.status();
      const body = await response.json();
      metric.durationMs = Math.round(performance.now() - started);
      expect(response.status()).toBe(Number(cfg.expectedHttpStatus || 200));
      expect(metric.durationMs).toBeLessThanOrEqual(Number(cfg.maxApiLatencyMs || 3000));
      expect(body.ok).toBe(true);
      metric.contractOk = true;
    } finally {
      metric.durationMs = Math.round(performance.now() - started);
      apiMetrics.push(metric);
    }
  });

  await test.step('CT04 — Validar status de homologação e capturar evidência', async () => {
    const statusBadge = page.locator('[data-testid="scenario-status"]');
    await expect(statusBadge).toBeVisible();
    await expect(statusBadge).not.toContainText('REPROVADO');
    await page.waitForTimeout(250);
    await page.screenshot({ path: testInfo.outputPath('step-1.png'), fullPage: false });
  });
});
`;
}

export function buildExecutableStepsFromAutomationBase(
  base: AutomationBaseConfig,
  title: string,
): Array<{ order: number; type: string; label: string; params: Record<string, unknown> }> {
  const query = new URLSearchParams({
    mode: base.targetMode,
    expected: base.expectedOriginalStatus,
    simulateRegression: String(base.simulateRegression),
    simulateFix: String(base.simulateFix),
  }).toString();
  const pageUrl = `${base.baseUrl}?${query}`;
  const apiUrl = `${base.baseUrl.replace(/\/$/, '')}/api?${query}`;

  return [
    {
      order: 1,
      type: 'goto',
      label: `Abrir cenário: ${title.slice(0, 60)}`,
      params: { url: pageUrl },
    },
    {
      order: 2,
      type: 'expect_visible',
      label: 'Validar título e checkpoints visíveis',
      params: { selector: '#scenario-title' },
    },
    {
      order: 3,
      type: 'api_call',
      label: 'Validar contrato e latência do cenário',
      params: {
        method: 'GET',
        url: apiUrl,
        expectedStatus: String(base.expectedHttpStatus || 200),
        expectedBody: JSON.stringify({ ok: true }),
      },
    },
    {
      order: 4,
      type: 'screenshot',
      label: 'Capturar evidência final',
      params: { filename: 'step-1.png' },
    },
  ];
}
