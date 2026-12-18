import { Code2, FormInput, Globe, Workflow } from 'lucide-react';

export interface GuidedCasePreview {
  type: 'web' | 'api';
  description: string;
  steps: { type: string; label: string; params: Record<string, string> }[];
  source: { adapter: string; version: number; template: string };
}

export interface QaComponentItem {
  id: string;
  name: string;
  category?: string;
  filePath?: string;
  description?: string;
  exports?: string[];
  steps?: { type: string; label?: string; params?: Record<string, string> }[];
}

export type TemplateId = 'web-text' | 'web-required-field' | 'api-contract' | 'full-flow';

export type FieldKey =
  | 'objective'
  | 'businessRule'
  | 'preconditions'
  | 'url'
  | 'fieldLabel'
  | 'submitLabel'
  | 'expectedText'
  | 'expectedStatus'
  | 'expectedBody'
  | 'maxLatencyMs'
  | 'flowActionButton'
  | 'flowExpectedUrl';

export interface FlowFieldRow {
  selector: string;
  value: string;
}

export const INITIAL_FIELDS: Record<FieldKey, string> = {
  objective: '',
  businessRule: '',
  preconditions: '',
  url: '',
  fieldLabel: '',
  submitLabel: '',
  expectedText: '',
  expectedStatus: '200',
  expectedBody: '',
  maxLatencyMs: '',
  flowActionButton: '',
  flowExpectedUrl: '',
};

export const FIELD_META: Record<FieldKey, { label: string; hint: string; requiredMessage: string }> = {
  objective: {
    label: 'Objetivo do teste',
    hint: 'Descreva em uma frase o comportamento de negócio que este caso valida.',
    requiredMessage: 'Informe o objetivo do teste antes de gerar a prévia.',
  },
  businessRule: {
    label: 'Regra de negócio',
    hint: 'Cite o critério ou regra de aceite que determina quando o resultado está correto.',
    requiredMessage: 'Informe a regra de negócio associada ao cenário.',
  },
  preconditions: {
    label: 'Pré-condições e dados necessários',
    hint: 'Liste estado inicial ou massa sintética esperada. Não informe senhas ou dados reais.',
    requiredMessage: 'Informe as pré-condições e dados necessários para o cenário.',
  },
  url: {
    label: 'Endereço no ambiente de teste',
    hint: 'Use variável de ambiente ({{WEB_URL}}/rota ou {{API_URL}}/recurso) ou URL HTTP(S) sem credenciais.',
    requiredMessage: 'Informe um endereço HTTP(S) ou variável de ambiente válida.',
  },
  fieldLabel: {
    label: 'Nome do campo obrigatório',
    hint: 'Nome acessível (rótulo visível) do campo de texto que será enviado em branco.',
    requiredMessage: 'Informe o nome acessível do campo obrigatório.',
  },
  submitLabel: {
    label: 'Nome do botão de envio',
    hint: 'Texto acessível do botão acionado para tentar salvar ou enviar o formulário.',
    requiredMessage: 'Informe o nome do botão de envio do formulário.',
  },
  expectedText: {
    label: 'Texto que deve estar visível',
    hint: 'Texto exato ou mensagem de validação esperada na tela.',
    requiredMessage: 'Informe o texto visível esperado na página.',
  },
  expectedStatus: {
    label: 'Status HTTP esperado',
    hint: 'Código HTTP inteiro entre 100 e 599 (ex.: 200, 201, 404).',
    requiredMessage: 'Informe um status HTTP inteiro entre 100 e 599.',
  },
  expectedBody: {
    label: 'Conteúdo JSON esperado',
    hint: 'JSON válido com pelo menos um campo ou item. Objetos validam os campos informados.',
    requiredMessage: 'Informe o conteúdo JSON esperado para validar o contrato.',
  },
  maxLatencyMs: {
    label: 'Latência máxima SLA (ms, opcional)',
    hint: 'Ex.: 800. Se preenchido, o relatório destacará violações acima deste limite em milissegundos.',
    requiredMessage: 'Informe um número positivo em ms.',
  },
  flowActionButton: {
    label: 'Botão ou ação principal (opcional)',
    hint: 'Seletor ou texto do botão a acionar após preencher os campos (ex.: button:has-text("Salvar")).',
    requiredMessage: 'Informe o botão da ação.',
  },
  flowExpectedUrl: {
    label: 'Parte da URL após concluir (opcional)',
    hint: 'Ex.: /pedidos ou /dashboard.',
    requiredMessage: 'Informe a URL esperada.',
  },
};

export const TEMPLATE_OPTIONS: { id: TemplateId; title: string; subtitle: string; icon: typeof Globe }[] = [
  { id: 'web-text', title: 'Página / Texto', subtitle: 'Acessar URL e validar texto visível', icon: Globe },
  { id: 'web-required-field', title: 'Formulário / Campo Obrigatório', subtitle: 'Enviar em branco e validar mensagem', icon: FormInput },
  { id: 'api-contract', title: 'API Contrato + Latência ms', subtitle: 'Validar status HTTP, JSON e tempo', icon: Code2 },
  { id: 'full-flow', title: 'Fluxo Completo (Sem Código)', subtitle: 'Abrir, preencher campos, clicar e validar', icon: Workflow },
];

export function getFieldValidationError(key: FieldKey, value: string, template: TemplateId): string {
  const trimmed = value.trim();
  if (key === 'expectedStatus' && template === 'api-contract') {
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isInteger(parsed) || parsed < 100 || parsed > 599) {
      return FIELD_META.expectedStatus.requiredMessage;
    }
    return '';
  }
  if (key === 'maxLatencyMs' || key === 'flowActionButton' || key === 'flowExpectedUrl') {
    if (key === 'maxLatencyMs' && trimmed && (!Number.isFinite(Number(trimmed)) || Number(trimmed) <= 0)) {
      return FIELD_META.maxLatencyMs.requiredMessage;
    }
    return '';
  }
  if (key === 'expectedText' && template === 'full-flow') return '';
  if (!trimmed) return FIELD_META[key].requiredMessage;
  return '';
}

export function summarizeStepParams(step: GuidedCasePreview['steps'][number]): string {
  if (step.type === 'goto' && step.params.url) return `Abrir página: ${step.params.url}`;
  if (step.type === 'fill') return `Preencher "${step.params.selector}" com "${step.params.value ?? ''}"`;
  if (step.type === 'clear' && step.params.selector) return `Limpar campo: ${step.params.selector}`;
  if (step.type === 'expect_value' && step.params.selector) return `Confirmar valor "${step.params.value ?? ''}" em ${step.params.selector}`;
  if (step.type === 'expect_hidden' && step.params.selector) return `Confirmar oculto antes do envio: ${step.params.selector}`;
  if (step.type === 'click' && step.params.selector) return `Clicar em: ${step.params.selector}`;
  if (step.type === 'expect_visible' && step.params.selector) return `Verificar visível: ${step.params.selector}`;
  if (step.type === 'expect_text' && step.params.text) return `Verificar texto: "${step.params.text}"`;
  if (step.type === 'assert_url' && step.params.url) return `Verificar URL contendo: ${step.params.url}`;
  if (step.type === 'screenshot') return `Capturar evidência: ${step.params.filename || 'evidencia.png'}`;
  if (step.type === 'api_call') {
    const method = step.params.method || 'GET';
    const status = step.params.expectedStatus ? ` · HTTP ${step.params.expectedStatus}` : '';
    const latency = step.params.maxLatencyMs ? ` · SLA <= ${step.params.maxLatencyMs}ms` : '';
    return `${method} ${step.params.url || ''}${status}${latency}`;
  }
  return Object.entries(step.params)
    .filter(([, val]) => Boolean(val))
    .map(([k, val]) => `${k}: ${val}`)
    .join(' · ');
}

export function stepPhaseBadge(
  step: GuidedCasePreview['steps'][number],
  template: string
): { text: string; tone: 'muted' | 'warning' | 'success' } | null {
  if (template !== 'web-required-field') return null;
  if (step.type === 'expect_hidden') return { text: 'Antes da ação', tone: 'warning' };
  if (step.type === 'expect_visible') return { text: 'Após acionar', tone: 'success' };
  return null;
}
