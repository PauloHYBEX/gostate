// Deterministic compilation. User values are serialized, never inserted as code.
type Step = { type: string; label?: string; params?: Record<string, unknown> };
const q = JSON.stringify;
const runtime = `const { test, expect } = require('@playwright/test');
const path = require('path');
const apiMetrics = [];
const value = input => String(input ?? '').replace(/\\{\\{([^}]+)\\}\\}/g, (_, key) => {
  if (process.env[key] === undefined) throw new Error('Variável de ambiente ausente: ' + key);
  return process.env[key];
});
test.afterEach(async ({}, testInfo) => {
  if (apiMetrics.length) {
    const file = testInfo.outputPath('api-metrics.json');
    require('fs').mkdirSync(path.dirname(file), {recursive:true});
    require('fs').writeFileSync(file, JSON.stringify(apiMetrics, null, 2));
    await testInfo.attach('api-metrics', {path:file, contentType:'application/json'});
  }
});
`;

function apiCode(p: Record<string, unknown>): string {
  const status = Number(p.expectedStatus);
  if (!Number.isInteger(status) || status < 100 || status > 599) throw new Error('Informe o status HTTP esperado (100–599)');
  if (!p.url) throw new Error('Informe a URL da API');
  if (!p.expectedBody || !String(p.expectedBody).trim()) throw new Error('Informe o corpo JSON esperado');
  // Parse templates only at runtime; ensure ordinary JSON is valid at save time.
  for (const key of ['body', 'headers', 'expectedBody']) {
    if (p[key] && !String(p[key]).includes('{{')) JSON.parse(String(p[key]));
  }
  const method = String(p.method || 'GET').toUpperCase();
  if (!['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'].includes(method)) throw new Error('Método HTTP inválido');
  const timeout = Number(p.timeout || 30000);
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 300000) throw new Error('Timeout de API inválido');
  return `{
    const endpoint = value(${q(p.url)});
    const started = performance.now();
    const metric = {method:${q(method)}, endpoint:new URL(endpoint).origin + new URL(endpoint).pathname, status:null, durationMs:0, contractOk:false};
    try {
      const response = await page.request.fetch(endpoint, {method:${q(method)}, timeout:${timeout},
        headers:JSON.parse(value(${q(p.headers || '{}')})),
        ${p.body ? `data:JSON.parse(value(${q(p.body)})),` : ''}
      });
      metric.status = response.status();
      const payload = await response.json();
      metric.durationMs = Math.round(performance.now() - started);
      expect(response.status()).toBe(${status});
      const expected = JSON.parse(value(${q(p.expectedBody)}));
      if (Array.isArray(expected) || expected === null || typeof expected !== 'object') expect(payload).toEqual(expected);
      else expect(payload).toMatchObject(expected);
      metric.contractOk = true;
    } finally {
      metric.durationMs = Math.round(performance.now() - started);
      apiMetrics.push(metric);
    }
  }`;
}

function stepCode(step: Step): string {
  const p = step.params || {};
  const selector = `value(${q(p.selector || 'body')})`;
  const val = (key: string) => `value(${q(p[key] || '')})`;
  switch (step.type) {
    case 'goto': return `await page.goto(${val('url')});`;
    case 'click': return `await page.locator(${selector}).click();`;
    case 'fill': return `await page.locator(${selector}).fill(${val('value')});`;
    case 'clear': return `await page.locator(${selector}).fill('');`;
    case 'hover': return `await page.locator(${selector}).hover();`;
    case 'double_click': return `await page.locator(${selector}).dblclick();`;
    case 'select_option': return `await page.locator(${selector}).selectOption(${val('value')});`;
    case 'keyboard': return `await page.keyboard.press(${val('key')});`;
    case 'expect_text': return `await expect(page.locator(${selector})).toContainText(${val('text')});`;
    case 'expect_visible': return `await expect(page.locator(${selector})).toBeVisible();`;
    case 'expect_hidden': return `await expect(page.locator(${selector})).toBeHidden();`;
    case 'expect_value': return `await expect(page.locator(${selector})).toHaveValue(${val('value')});`;
    case 'assert_url': return `await expect.poll(() => page.url()).toContain(${val('url')});`;
    case 'assert_title': return `await expect.poll(() => page.title()).toContain(${val('title')});`;
    case 'wait_for': return `await page.locator(${selector}).waitFor({state:'visible'});`;
    case 'wait_for_url': return `await page.waitForURL('**' + ${val('url')} + '**');`;
    case 'screenshot': return `await page.screenshot({path:path.join('test-results','manual-screenshot-' + Date.now() + '.png')});`;
    case 'scroll': return p.selector ? `await page.locator(${selector}).scrollIntoViewIfNeeded();` : `await page.evaluate(() => window.scrollBy(0, ${p.direction === 'up' ? -300 : 300}));`;
    case 'api_call': return apiCode(p);
    case 'reference': return `{ await page.goto('http://backend:4000/api/qa-fixtures/app'); await expect(page.locator('h1')).toBeVisible(); }`;
    case 'wait_ms': throw new Error('Use espera por estado do elemento ou URL em vez de tempo fixo');
    default: throw new Error('Passo desconhecido: ' + step.type);
  }
}

function stepsCode(steps: Step[]): string {
  return steps.map((s, i) => `await test.step(${q(s.label || `${i + 1}. ${s.type}`)}, async () => { ${stepCode(s)} });`).join('\n');
}

export function compileStepsToPlaywright(steps: Step[]): string {
  if (!Array.isArray(steps) || steps.length === 0) throw new Error('Caso de teste vazio');
  return runtime + `test('goState Test', async ({page}) => {\n${stepsCode(steps)}\n});\n`;
}

interface FlowGraphNodeData {
  selector?: string;
  url?: string;
  steps?: Step[];
  message?: string;
  label?: string;
  [key: string]: unknown;
}

interface FlowGraphNode {
  id: string;
  type: string;
  data?: FlowGraphNodeData;
}

interface FlowGraphEdge {
  source: string;
  target: string;
  sourceHandle?: string | null;
}

interface FlowGraph {
  nodes?: FlowGraphNode[];
  edges?: FlowGraphEdge[];
}

export function compileGraphToPlaywright(graph: FlowGraph): string {
  const nodes: FlowGraphNode[] = graph.nodes || [];
  const edges: FlowGraphEdge[] = graph.edges || [];
  if (!nodes.length) throw new Error('Canvas vazio');
  const ids = new Set(nodes.map(n => n.id));
  if (ids.size !== nodes.length) throw new Error('IDs de nós duplicados');
  for (const n of nodes) if (!['webFlow','smartWebFlow','ifCondition','httpCall','apiCall','logNode','stopAndFail'].includes(n.type)) throw new Error('Tipo de nó não suportado: ' + n.type);
  for (const e of edges) if (!ids.has(e.source) || !ids.has(e.target)) throw new Error('Conexão inválida');
  const roots = nodes.filter(n => !edges.some(e => e.target === n.id));
  if (roots.length !== 1) throw new Error('Canvas deve ter um único nó inicial, sem ciclos ou nós desconectados');
  const reached = new Set<string>();
  const visit = (id: string, ancestors = new Set<string>()): string => {
    if (ancestors.has(id)) throw new Error('Ciclo no Canvas');
    reached.add(id);
    const n = nodes.find(n => n.id === id)!;
    const p: FlowGraphNodeData = n.data || {};
    const next = edges.filter(e => e.source === id);
    const stack = new Set(ancestors).add(id);
    if (n.type === 'ifCondition') {
      const trueEdge = next.find(e => e.sourceHandle === 'true');
      const falseEdge = next.find(e => e.sourceHandle === 'false');
      if (next.length !== 2 || !trueEdge || !falseEdge) throw new Error('Condição exige saídas true e false');
      return `if (await page.locator(value(${q(p.selector || 'body')})).isVisible()) {\n${visit(trueEdge.target, stack)}\n} else {\n${visit(falseEdge.target, stack)}\n}`;
    }
    if (next.length > 1) throw new Error('Múltiplas saídas exigem um nó de condição');
    let code = '';
    if (n.type === 'webFlow' || n.type === 'smartWebFlow') {
      if (p.url) code += `await page.goto(value(${q(p.url)}));\n`;
      code += stepsCode(p.steps || []);
      if (!code) throw new Error('Fluxo Web vazio');
    } else if (n.type === 'httpCall' || n.type === 'apiCall') code = apiCode(p);
    else if (n.type === 'stopAndFail') code = `throw new Error(${q(p.message || 'Fluxo reprovado')});`;
    else code = `test.info().annotations.push({type:'nota',description:${q(p.message || '')}});`;
    return `await test.step(${q(p.label || n.type)}, async () => {\n${code}\n});\n` + (next[0] ? visit(next[0].target, stack) : '');
  };
  const code = visit(roots[0].id);
  if (reached.size !== nodes.length) throw new Error('Nós desconectados no Canvas');
  return runtime + `test('goState Canvas Test', async ({page}) => {\n${code}\n});\n`;
}
