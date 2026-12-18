import {
  Globe,
  MousePointer,
  Type,
  Eye,
  Camera,
  Clock,
  Code,
  CheckSquare,
  AlertCircle,
} from 'lucide-react';
import type { Edge, Node } from 'reactflow';

export type EditorStep = {
  id?: string;
  _id?: number;
  order?: number;
  type: string;
  label?: string;
  params?: Record<string, string>;
};

export interface StepFieldMeta {
  key: string;
  label: string;
  placeholder: string;
  type: 'text' | 'number' | 'select';
  options?: string[];
}

export interface StepTypeMeta {
  type: string;
  label: string;
  icon: typeof Globe;
  color: string;
  fields: StepFieldMeta[];
  summary: (p: Record<string, string>) => string;
}

export const STEP_CATALOG: { group: string; items: StepTypeMeta[] }[] = [
  {
    group: 'Navegação',
    items: [
      {
        type: 'goto',
        label: 'Abrir URL',
        icon: Globe,
        color: 'blue',
        fields: [{ key: 'url', label: 'URL', placeholder: 'https://exemplo.com', type: 'text' }],
        summary: (p) => p.url || 'URL não definida',
      },
    ],
  },
  {
    group: 'Interação',
    items: [
      {
        type: 'click',
        label: 'Clique',
        icon: MousePointer,
        color: 'cyan',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: 'button, #id, .classe', type: 'text' }],
        summary: (p) => p.selector || 'seletor não definido',
      },
      {
        type: 'fill',
        label: 'Preencher Campo',
        icon: Type,
        color: 'cyan',
        fields: [
          { key: 'selector', label: 'Seletor', placeholder: 'input[name="email"]', type: 'text' },
          { key: 'value', label: 'Valor', placeholder: 'texto a preencher', type: 'text' },
        ],
        summary: (p) => `${p.selector || '?'} = "${p.value || ''}"`,
      },
      {
        type: 'hover',
        label: 'Hover',
        icon: MousePointer,
        color: 'cyan',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: '.menu-item', type: 'text' }],
        summary: (p) => `hover em ${p.selector || '?'}`,
      },
      {
        type: 'double_click',
        label: 'Duplo Clique',
        icon: MousePointer,
        color: 'cyan',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: '.item', type: 'text' }],
        summary: (p) => `duplo clique em ${p.selector || '?'}`,
      },
      {
        type: 'select_option',
        label: 'Selecionar Opção',
        icon: CheckSquare,
        color: 'cyan',
        fields: [
          { key: 'selector', label: 'Seletor do select', placeholder: 'select#estado', type: 'text' },
          { key: 'value', label: 'Valor', placeholder: 'SP', type: 'text' },
        ],
        summary: (p) => `${p.selector || '?'} = "${p.value || ''}"`,
      },
      {
        type: 'clear',
        label: 'Limpar Campo',
        icon: Type,
        color: 'cyan',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: 'input[name="email"]', type: 'text' }],
        summary: (p) => `limpar ${p.selector || '?'}`,
      },
      {
        type: 'keyboard',
        label: 'Tecla do Teclado',
        icon: Code,
        color: 'amber',
        fields: [{ key: 'key', label: 'Tecla', placeholder: 'Enter, Tab, Escape, ArrowDown', type: 'text' }],
        summary: (p) => `tecla ${p.key || '?'}`,
      },
      {
        type: 'scroll',
        label: 'Rolar Página',
        icon: Globe,
        color: 'blue',
        fields: [
          { key: 'selector', label: 'Seletor (opcional)', placeholder: 'body, .container', type: 'text' },
          { key: 'direction', label: 'Direção', placeholder: 'down', type: 'select', options: ['down', 'up', 'bottom', 'top'] },
        ],
        summary: (p) => `scroll ${p.direction || 'down'} em ${p.selector || 'página'}`,
      },
    ],
  },
  {
    group: 'Verificações',
    items: [
      {
        type: 'expect_visible',
        label: 'Verificar Visível',
        icon: Eye,
        color: 'green',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: 'h1, .titulo', type: 'text' }],
        summary: (p) => `${p.selector || '?'} visível`,
      },
      {
        type: 'expect_hidden',
        label: 'Verificar Oculto',
        icon: Eye,
        color: 'yellow',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: '.loading-spinner', type: 'text' }],
        summary: (p) => `${p.selector || '?'} oculto`,
      },
      {
        type: 'expect_text',
        label: 'Verificar Texto',
        icon: CheckSquare,
        color: 'emerald',
        fields: [
          { key: 'selector', label: 'Seletor', placeholder: 'h1', type: 'text' },
          { key: 'text', label: 'Texto esperado', placeholder: 'Bem-vindo', type: 'text' },
        ],
        summary: (p) => `${p.selector || '?'} contém "${p.text || ''}"`,
      },
      {
        type: 'expect_value',
        label: 'Verificar Valor',
        icon: CheckSquare,
        color: 'emerald',
        fields: [
          { key: 'selector', label: 'Seletor', placeholder: 'input[name="email"]', type: 'text' },
          { key: 'value', label: 'Valor esperado', placeholder: 'usuario@email.com', type: 'text' },
        ],
        summary: (p) => `valor de ${p.selector || '?'} = "${p.value || ''}"`,
      },
      {
        type: 'assert_url',
        label: 'Verificar URL',
        icon: Globe,
        color: 'blue',
        fields: [{ key: 'url', label: 'URL esperada (contém)', placeholder: '/dashboard', type: 'text' }],
        summary: (p) => `URL contém "${p.url || '?'}"`,
      },
      {
        type: 'assert_title',
        label: 'Verificar Título da Página',
        icon: Globe,
        color: 'blue',
        fields: [{ key: 'title', label: 'Título esperado (contém)', placeholder: 'Minha App', type: 'text' }],
        summary: (p) => `título contém "${p.title || '?'}"`,
      },
      {
        type: 'wait_for',
        label: 'Aguardar Elemento',
        icon: AlertCircle,
        color: 'yellow',
        fields: [{ key: 'selector', label: 'Seletor', placeholder: '.loading-done', type: 'text' }],
        summary: (p) => `aguarda ${p.selector || '?'}`,
      },
      {
        type: 'wait_for_url',
        label: 'Aguardar URL',
        icon: Clock,
        color: 'amber',
        fields: [{ key: 'url', label: 'URL esperada (contém)', placeholder: '/success', type: 'text' }],
        summary: (p) => `aguarda URL "${p.url || '?'}"`,
      },
      {
        type: 'wait_ms',
        label: 'Aguardar Tempo (ms)',
        icon: Clock,
        color: 'amber',
        fields: [{ key: 'ms', label: 'Milissegundos', placeholder: '1000', type: 'number' }],
        summary: (p) => `aguardar ${p.ms || 1000}ms`,
      },
    ],
  },
  {
    group: 'Mídia & API',
    items: [
      {
        type: 'screenshot',
        label: 'Capturar Tela',
        icon: Camera,
        color: 'rose',
        fields: [{ key: 'filename', label: 'Nome do arquivo', placeholder: 'captura.png', type: 'text' }],
        summary: (p) => p.filename || 'screenshot.png',
      },
      {
        type: 'api_call',
        label: 'Chamada API',
        icon: Code,
        color: 'orange',
        fields: [
          { key: 'method', label: 'Método', placeholder: 'GET', type: 'select', options: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] },
          { key: 'url', label: 'URL', placeholder: 'https://api.exemplo.com/v1/recurso', type: 'text' },
          { key: 'body', label: 'Body JSON (opcional)', placeholder: '{"key":"value"}', type: 'text' },
          { key: 'expectedStatus', label: 'Status HTTP esperado (obrigatório)', placeholder: '200', type: 'number' },
          { key: 'expectedBody', label: 'JSON esperado (campos a validar)', placeholder: '{"ok":true}', type: 'text' },
          { key: 'headers', label: 'Headers JSON (opcional)', placeholder: '{"Authorization":"Bearer {{TOKEN}}"}', type: 'text' },
          { key: 'maxLatencyMs', label: 'Latência máxima SLA (ms, opcional)', placeholder: '800', type: 'number' },
          { key: 'timeout', label: 'Timeout máximo (ms)', placeholder: '30000', type: 'number' },
        ],
        summary: (p) => `${p.method || 'GET'} ${p.url || '?'}${p.expectedStatus ? ` · HTTP ${p.expectedStatus}` : ''}`,
      },
    ],
  },
];

export const ALL_STEP_TYPES = STEP_CATALOG.flatMap((g) => g.items);

export function getStepMeta(type: string): StepTypeMeta | null {
  return ALL_STEP_TYPES.find((s) => s.type === type) || null;
}

export const COLOR_MAP: Record<string, string> = {
  blue: 'bg-cyan-500/10 border-cyan-500/30 text-[var(--cyan)]',
  cyan: 'bg-cyan-500/10 border-cyan-500/30 text-[var(--cyan)]',
  amber: 'bg-amber-500/10 border-amber-500/30 text-[var(--amber)]',
  green: 'bg-emerald-500/10 border-emerald-500/30 text-[var(--emerald)]',
  emerald: 'bg-emerald-500/10 border-emerald-500/30 text-[var(--emerald)]',
  yellow: 'bg-amber-500/10 border-amber-500/30 text-[var(--amber)]',
  rose: 'bg-rose-500/10 border-rose-500/30 text-[var(--rose)]',
  orange: 'bg-amber-500/10 border-amber-500/30 text-[var(--amber)]',
  sky: 'bg-cyan-500/10 border-cyan-500/30 text-[var(--cyan)]',
};

function esc(val: unknown): string {
  return JSON.stringify(String(val ?? ''));
}

function stepToPlaywrightLine(step: EditorStep): string[] {
  const p = step.params || {};
  switch (step.type) {
    case 'goto':
      return [`  await page.goto(${esc(p.url || 'https://example.com')});`];
    case 'click':
      return [`  await page.locator(${esc(p.selector || 'button')}).click();`];
    case 'double_click':
      return [`  await page.locator(${esc(p.selector || '.item')}).dblclick();`];
    case 'hover':
      return [`  await page.locator(${esc(p.selector || '.item')}).hover();`];
    case 'fill':
      return [`  await page.locator(${esc(p.selector || 'input')}).fill(${esc(p.value || '')});`];
    case 'clear':
      return [`  await page.locator(${esc(p.selector || 'input')}).clear();`];
    case 'select_option':
      return [`  await page.locator(${esc(p.selector || 'select')}).selectOption(${esc(p.value || '')});`];
    case 'keyboard':
      return [`  await page.keyboard.press(${esc(p.key || 'Enter')});`];
    case 'scroll':
      return p.selector
        ? [`  await page.locator(${esc(p.selector)}).scrollIntoViewIfNeeded();`]
        : [`  await page.evaluate(() => window.scrollBy(0, ${p.direction === 'up' || p.direction === 'top' ? -500 : 500}));`];
    case 'expect_visible':
      return [`  await expect(page.locator(${esc(p.selector || 'h1')})).toBeVisible();`];
    case 'expect_hidden':
      return [`  await expect(page.locator(${esc(p.selector || '.loading')})).toBeHidden();`];
    case 'expect_text':
      return [`  await expect(page.locator(${esc(p.selector || 'h1')})).toContainText(${esc(p.text || '')});`];
    case 'expect_value':
      return [`  await expect(page.locator(${esc(p.selector || 'input')})).toHaveValue(${esc(p.value || '')});`];
    case 'assert_url':
      return [`  await expect(page).toHaveURL(new RegExp(${esc(p.url || '/')}));`];
    case 'assert_title':
      return [`  await expect(page).toHaveTitle(new RegExp(${esc(p.title || '')}));`];
    case 'wait_for':
      return [`  await page.locator(${esc(p.selector || 'body')}).waitFor({ state: 'visible' });`];
    case 'wait_for_url':
      return [`  await page.waitForURL(${esc(`**${p.url || '/'}**`)});`];
    case 'wait_ms':
      return [`  await page.waitForTimeout(${Number(p.ms) || 1000});`];
    case 'screenshot':
      return [`  await page.screenshot({ path: ${esc(`evidencias/${p.filename || 'captura.png'}`)}, fullPage: true });`];
    case 'api_call': {
      const method = (p.method || 'GET').toLowerCase();
      const lines = [
        `  const t0 = Date.now();`,
        `  const res = await request.${method}(${esc(p.url || '')}${p.body ? `, { data: ${p.body} }` : ''});`,
        `  const latencyMs = Date.now() - t0;`,
        `  expect(res.status()).toBe(${Number(p.expectedStatus) || 200});`,
      ];
      if (p.maxLatencyMs) {
        lines.push(`  expect(latencyMs).toBeLessThanOrEqual(${Number(p.maxLatencyMs)});`);
      }
      if (p.expectedBody) {
        lines.push(`  expect(await res.json()).toMatchObject(${p.expectedBody});`);
      }
      return lines;
    }
    case 'reference':
      return [`  // [Referência QA] ${p.source || step.label || 'Bloco reutilizável — adapte antes de executar'}`];
    default:
      return [`  // Passo ${step.type}: ${JSON.stringify(p)}`];
  }
}

export function generatePlaywrightPreview({
  title,
  editorMode,
  steps,
  nodes,
}: {
  title: string;
  editorMode: 'canvas' | 'list';
  steps: EditorStep[];
  nodes: Node[];
  edges: Edge[];
}): string {
  const safeTitle = title || 'Caso de teste';
  const bodyLines: string[] = [];

  if (editorMode === 'canvas') {
    for (const node of nodes) {
      if (node.type === 'webFlow') {
        bodyLines.push(`  // Bloco: ${node.data?.label || 'Fluxo Web'}`);
        if (node.data?.url) bodyLines.push(`  await page.goto(${esc(node.data.url)});`);
        for (const inner of node.data?.steps || []) {
          bodyLines.push(...stepToPlaywrightLine(inner));
        }
      } else if (node.type === 'httpCall') {
        bodyLines.push(`  // Bloco: ${node.data?.label || 'Requisição HTTP'}`);
        bodyLines.push(
          ...stepToPlaywrightLine({
            type: 'api_call',
            params: node.data || {},
          })
        );
      } else if (node.type === 'ifCondition') {
        bodyLines.push(`  // Condicional: elemento ${node.data?.selector || 'body'} visível`);
        bodyLines.push(`  const condVisible = await page.locator(${esc(node.data?.selector || 'body')}).isVisible();`);
      } else if (node.type === 'logNode') {
        bodyLines.push(`  console.log(${esc(node.data?.message || '')});`);
      } else if (node.type === 'stopAndFail') {
        bodyLines.push(`  throw new Error(${esc(node.data?.message || 'Falha do fluxo')});`);
      }
    }
  } else {
    for (const step of steps) {
      if (step.label) bodyLines.push(`  // ${step.label}`);
      bodyLines.push(...stepToPlaywrightLine(step));
    }
  }

  if (bodyLines.length === 0) {
    bodyLines.push('  // Adicione passos no Modo Guiado, Fluxo Visual ou Passos para gerar o código Playwright.');
  }

  return [
    `import { test, expect } from '@playwright/test';`,
    ``,
    `test(${esc(safeTitle)}, async ({ page, request }) => {`,
    ...bodyLines,
    `});`,
    ``,
  ].join('\n');
}

export function stepsToCanvasGraph(steps: EditorStep[]): { nodes: Node[]; edges: Edge[] } {
  const nodes: Node[] = [];
  const edges: Edge[] = [];
  let webSteps: EditorStep[] = [];
  let webUrl = '';
  let nodeIdx = 0;

  const flushWeb = () => {
    if (!webUrl && webSteps.length === 0) return;
    const id = `node-web-${nodeIdx++}`;
    nodes.push({
      id,
      type: 'webFlow',
      position: { x: 240, y: 80 + nodes.length * 160 },
      data: {
        label: `Fluxo Web ${nodes.length + 1}`,
        url: webUrl || 'https://',
        steps: webSteps.map((s) => ({ type: s.type, label: s.label, params: s.params || {} })),
      },
    });
    webSteps = [];
    webUrl = '';
  };

  for (const step of steps) {
    if (step.type === 'api_call') {
      flushWeb();
      const id = `node-api-${nodeIdx++}`;
      nodes.push({
        id,
        type: 'httpCall',
        position: { x: 240, y: 80 + nodes.length * 160 },
        data: {
          label: step.label || 'Chamada API',
          method: step.params?.method || 'GET',
          url: step.params?.url || '',
          body: step.params?.body || '',
          expectedStatus: step.params?.expectedStatus || '200',
          expectedBody: step.params?.expectedBody || '',
          headers: step.params?.headers || '',
          timeout: step.params?.timeout || '30000',
        },
      });
    } else if (step.type === 'goto') {
      if (webUrl || webSteps.length > 0) flushWeb();
      webUrl = step.params?.url || '';
    } else {
      webSteps.push(step);
    }
  }
  flushWeb();

  for (let i = 0; i < nodes.length - 1; i++) {
    edges.push({
      id: `edge-${nodes[i].id}-${nodes[i + 1].id}`,
      source: nodes[i].id,
      target: nodes[i + 1].id,
      animated: true,
      style: { stroke: 'var(--primary)', strokeWidth: 2 },
    });
  }

  return { nodes, edges };
}
