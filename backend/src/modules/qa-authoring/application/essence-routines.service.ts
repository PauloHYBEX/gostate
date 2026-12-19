import Database from 'better-sqlite3';
import { v4 as uuidv4 } from 'uuid';
import { buildDefaultAutomationBase, buildScenarioPlaywrightScript } from '../../qa-hub/qa-automation-base';

export interface EssenceRoutineStep {
  order: number;
  type: string;
  label: string;
  params: Record<string, unknown>;
}

export interface EssenceRoutineDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  tags: string[];
  defaultBaseUrl: string;
  specPatterns: string[];
  checkpoints: string[];
  defaultSteps: EssenceRoutineStep[];
}

const CURATED_ROUTINES: EssenceRoutineDefinition[] = [
  {
    id: 'essence-auth-login',
    name: 'Auth / Login & Loja Segura',
    category: 'Autenticação',
    description: 'Valida login autenticado, seleção da loja segura BASE DO PAULO TESTE e estabilidade de sessão.',
    tags: ['essence', 'auth', 'smoke'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/app',
    specPatterns: ['login', 'perfil', 'sessionstorage'],
    checkpoints: ['CT01 — Formulário de Login', 'CT02 — Autenticação e Sessão', 'CT03 — Integridade da Página'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Abrir tela de autenticação', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'fill', label: 'Informar e-mail de QA', params: { selector: '#email', value: 'qa@gostate.local' } },
      { order: 3, type: 'fill', label: 'Informar senha de QA', params: { selector: '#password', value: 'qa123456' } },
      { order: 4, type: 'click', label: 'Acionar Entrar', params: { selector: '#login-btn' } },
      { order: 5, type: 'expect_visible', label: 'Validar status autenticado', params: { selector: '#status-message' } },
      { order: 6, type: 'screenshot', label: 'Evidência pós-login', params: { filename: 'step-1.png' } },
    ],
  },
  {
    id: 'essence-pedidos-2127',
    name: 'Pedidos 2127 / Lançamento e Campos Obrigatórios',
    category: 'Essence Go',
    description: 'Valida carregamento de pedidos, campos obrigatórios no lançamento e contrato da listagem.',
    tags: ['essence', 'go', 'pedidos', '2127'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/app',
    specPatterns: ['lancamento', 'pedido', '2127', '793'],
    checkpoints: ['CT01 — Tabela de Pedidos', 'CT02 — Contrato GET /orders', 'CT03 — Validação de Campos'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Abrir portal de pedidos', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'click', label: 'Carregar lista de pedidos', params: { selector: '#load-orders-btn' } },
      { order: 3, type: 'expect_visible', label: 'Confirmar tabela visível', params: { selector: '#orders-table' } },
      { order: 4, type: 'api_call', label: 'Validar contrato de pedidos', params: { method: 'GET', url: 'http://backend:4000/api/qa-fixtures/api/orders', expectedStatus: '200', expectedBody: '{"total":3}' } },
      { order: 5, type: 'screenshot', label: 'Evidência tabela de pedidos', params: { filename: 'step-1.png' } },
    ],
  },
  {
    id: 'essence-dashboard-kpis',
    name: 'Dashboard & KPIs (+ Ver mais)',
    category: 'Dashboard',
    description: 'Confere consistência de totalizadores, indicadores e consulta analítica de KPIs.',
    tags: ['essence', 'dashboard', 'kpis'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/qa-scenario/chamados_dez_2026%2F01_go_totalizador_cancelar_ticket_2100',
    specPatterns: ['dashboard', 'totalizador', 'painel_geral'],
    checkpoints: ['CT01 — Totalizadores do Período', 'CT02 — Consistência Analítica', 'CT03 — Contrato API'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Abrir cenário de totalizadores', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'expect_visible', label: 'Validar título do painel', params: { selector: '#scenario-title' } },
      { order: 3, type: 'expect_text', label: 'Validar badge de homologação', params: { selector: '[data-testid="scenario-status"]', text: 'APROVADO' } },
      { order: 4, type: 'screenshot', label: 'Evidência KPIs', params: { filename: 'step-1.png' } },
    ],
  },
  {
    id: 'essence-entregas-rotas',
    name: 'Encaminhar Entrega / Rotas & WhatsApp',
    category: 'Logística',
    description: 'Verifica fluxo de entrega parcial, envio de confirmação e status de rota.',
    tags: ['essence', 'entrega', 'whatsapp'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/qa-scenario/chamados_dez_2026%2F02_go_entrega_parcial_whatsapp_1909',
    specPatterns: ['entrega', 'whatsapp', 'flow'],
    checkpoints: ['CT01 — Seleção de Itens', 'CT02 — Entrega Parcial', 'CT03 — Notificação'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Abrir fluxo de entrega', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'expect_visible', label: 'Confirmar checkpoints visíveis', params: { selector: '#checkpoints-list' } },
      { order: 3, type: 'screenshot', label: 'Evidência fluxo de entrega', params: { filename: 'step-1.png' } },
    ],
  },
  {
    id: 'essence-chamados-financeiro',
    name: 'Chamados & Financeiro (Fechamento / OffSet)',
    category: 'Financeiro',
    description: 'Valida fechamento de caixa, descontos em múltiplos tickets e estorno com OffSet.',
    tags: ['essence', 'financeiro', 'caixa'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/qa-scenario/chamados_dez_2026%2F03_go_fechamento_caixa_resumo_dia_2097',
    specPatterns: ['fechamento', 'financeiro', 'desconto', 'credito'],
    checkpoints: ['CT01 — Resumo Financeiro', 'CT02 — Regra de Cálculo / OffSet', 'CT03 — Sem Erros HTTP'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Abrir cenário financeiro', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'expect_visible', label: 'Confirmar resumo visível', params: { selector: '#scenario-title' } },
      { order: 3, type: 'screenshot', label: 'Evidência financeira', params: { filename: 'step-1.png' } },
    ],
  },
  {
    id: 'essence-layout-smoke-api',
    name: 'Layout Responsivo + Smoke API (ms)',
    category: 'Qualidade & API',
    description: 'Audita renderização limpa sem overflow horizontal e mede latência em ms dos endpoints principais.',
    tags: ['essence', 'responsivo', 'api', 'smoke'],
    defaultBaseUrl: 'http://backend:4000/api/qa-fixtures/app',
    specPatterns: ['impressao_ticket', 'mobile', 'api'],
    checkpoints: ['CT01 — Layout Desktop/Mobile', 'CT02 — Contrato & Latência API', 'CT03 — Evidência Visual'],
    defaultSteps: [
      { order: 1, type: 'goto', label: 'Carregar aplicação alvo', params: { url: '{{BASE_URL}}' } },
      { order: 2, type: 'expect_visible', label: 'Validar cabeçalho visível', params: { selector: 'h1' } },
      { order: 3, type: 'api_call', label: 'Medir contrato e latência API', params: { method: 'GET', url: 'http://backend:4000/api/qa-fixtures/api/orders', expectedStatus: '200', expectedBody: '{"total":3}' } },
      { order: 4, type: 'screenshot', label: 'Captura responsiva', params: { filename: 'step-1.png' } },
    ],
  },
];

export function listEssenceRoutines(db: Database.Database) {
  let specs: Array<{ spec_key: string; sprint: string; title: string }> = [];
  try {
    specs = db.prepare('SELECT spec_key, sprint, title FROM qa_hub_specs').all() as Array<{ spec_key: string; sprint: string; title: string }>;
  } catch (err) {
    console.warn('[EssenceRoutines] qa_hub_specs indisponível:', err instanceof Error ? err.message : String(err));
  }

  return CURATED_ROUTINES.map((routine) => {
    const matched = specs.filter((sp) => {
      const hay = `${sp.spec_key} ${sp.title}`.toLowerCase();
      return routine.specPatterns.some((pat) => hay.includes(pat.toLowerCase()));
    });

    return {
      id: routine.id,
      name: routine.name,
      category: routine.category,
      description: routine.description,
      tags: routine.tags,
      defaultBaseUrl: routine.defaultBaseUrl,
      sampleSpecsCount: matched.length,
      stepsCount: routine.defaultSteps.length,
      checkpoints: routine.checkpoints,
      defaultSteps: routine.defaultSteps,
      sampleSpecKeys: matched.slice(0, 5).map((m) => m.spec_key),
    };
  });
}

export function generateFromEssenceRoutine(
  db: Database.Database,
  userId: string,
  input: {
    routineId: string;
    projectId?: string;
    suiteId?: string;
    baseUrl?: string;
    title?: string;
    save?: boolean;
  },
) {
  const routine = CURATED_ROUTINES.find((r) => r.id === input.routineId);
  if (!routine) {
    throw new Error(`Rotina Essence não encontrada: ${input.routineId}`);
  }

  const targetUrl = (input.baseUrl || routine.defaultBaseUrl).trim();
  const title = (input.title || `${routine.name} (Essence)`).trim();

  const steps = routine.defaultSteps.map((s) => ({
    ...s,
    params: Object.fromEntries(
      Object.entries(s.params).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\{\{BASE_URL\}\}/g, targetUrl) : v]),
    ),
  }));

  const automationBase = buildDefaultAutomationBase({
    specKey: routine.id,
    sprint: 'essence_routine',
    title,
    originalStatus: 'APROVADO',
    steps: routine.checkpoints.map((cp) => ({ name: cp, status: 'OK' })),
  });
  automationBase.baseUrl = targetUrl;
  const script = buildScenarioPlaywrightScript(automationBase, title);

  const gherkin = [
    `# language: pt`,
    `Funcionalidade: ${routine.name}`,
    ``,
    `  Cenário: ${title}`,
    `    Dado que o ambiente aponta para "${targetUrl}"`,
    ...routine.checkpoints.map((cp, idx) => `    ${idx === 0 ? 'Quando' : 'E'} executo "${cp}"`),
    `    Então todas as validações de tela e API devem ser aprovadas`,
  ].join('\n');

  let savedCase: Record<string, unknown> | null = null;
  if (input.save && input.suiteId) {
    const suite = db.prepare('SELECT id FROM suites WHERE id = ?').get(input.suiteId);
    if (!suite) throw new Error('Suite não encontrada para salvar o caso');
    const tcId = uuidv4();
    db.prepare(`
      INSERT INTO test_cases (id, suite_id, title, description, steps, tags, priority, status, type, automation_base, created_by)
      VALUES (?, ?, ?, ?, ?, ?, 'high', 'active', 'web', ?, ?)
    `).run(
      tcId,
      input.suiteId,
      title,
      routine.description,
      JSON.stringify(steps),
      JSON.stringify(routine.tags),
      JSON.stringify(automationBase),
      userId,
    );
    savedCase = (db.prepare('SELECT * FROM test_cases WHERE id = ?').get(tcId) as Record<string, unknown> | undefined) ?? null;
  }

  return {
    routineId: routine.id,
    title,
    type: 'web' as const,
    priority: 'high' as const,
    tags: routine.tags,
    steps,
    gherkin,
    script,
    automation_base: automationBase,
    ...(savedCase ? { test_case: savedCase } : {}),
  };
}
