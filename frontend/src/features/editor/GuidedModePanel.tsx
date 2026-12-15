import { useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  ArrowRight,
  Blocks,
  CheckCircle2,
  Code2,
  Crosshair,
  Eye,
  FileText,
  FormInput,
  Globe,
  Info,
  Layers,
  Loader2,
  MousePointerClick,
  Plus,
  Search,
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
  Workflow,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';
import EssenceRoutinesPanel from '../qa-authoring/EssenceRoutinesDrawer';
import SelectorInspectorPanel from '../qa-authoring/SelectorInspectorPanel';
import type { FromEssenceRoutineResponse } from '../qa-authoring/api';

export interface GuidedCasePreview {
  type: 'web' | 'api';
  description: string;
  steps: { type: string; label: string; params: Record<string, string> }[];
  source: { adapter: string; version: number; template: string };
}

interface QaComponentItem {
  id: string;
  name: string;
  category?: string;
  filePath?: string;
  description?: string;
  exports?: string[];
  steps?: { type: string; label?: string; params?: Record<string, string> }[];
}

type TemplateId = 'web-text' | 'web-required-field' | 'api-contract' | 'full-flow';

type FieldKey =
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

interface FlowFieldRow {
  selector: string;
  value: string;
}

const INITIAL_FIELDS: Record<FieldKey, string> = {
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

const FIELD_META: Record<FieldKey, { label: string; hint: string; requiredMessage: string }> = {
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

function getFieldValidationError(key: FieldKey, value: string, template: TemplateId): string {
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

function summarizeStepParams(step: GuidedCasePreview['steps'][number]): string {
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

function stepPhaseBadge(
  step: GuidedCasePreview['steps'][number],
  template: string
): { text: string; tone: 'muted' | 'warning' | 'success' } | null {
  if (template !== 'web-required-field') return null;
  if (step.type === 'expect_hidden') return { text: 'Antes da ação', tone: 'warning' };
  if (step.type === 'expect_visible') return { text: 'Após acionar', tone: 'success' };
  return null;
}

const TEMPLATE_OPTIONS: { id: TemplateId; title: string; subtitle: string; icon: typeof Globe }[] = [
  { id: 'web-text', title: 'Página / Texto', subtitle: 'Acessar URL e validar texto visível', icon: Globe },
  { id: 'web-required-field', title: 'Formulário / Campo Obrigatório', subtitle: 'Enviar em branco e validar mensagem', icon: FormInput },
  { id: 'api-contract', title: 'API Contrato + Latência ms', subtitle: 'Validar status HTTP, JSON e tempo', icon: Code2 },
  { id: 'full-flow', title: 'Fluxo Completo (Sem Código)', subtitle: 'Abrir, preencher campos, clicar e validar', icon: Workflow },
];

export default function GuidedModePanel({
  hasContent,
  projectId,
  suiteId,
  onApply,
  onApplyRoutine,
  onInsertComponentSteps,
  onClose,
}: {
  hasContent: boolean;
  projectId?: string;
  suiteId?: string;
  onApply: (preview: GuidedCasePreview) => void;
  onApplyRoutine?: (routine: FromEssenceRoutineResponse) => void;
  onInsertComponentSteps?: (steps: { type: string; label: string; params: Record<string, string> }[], componentName: string) => void;
  onClose?: () => void;
}) {
  const baseId = useId();
  const alertRef = useRef<HTMLDivElement | null>(null);
  const previewHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const [guidedTab, setGuidedTab] = useState<'builder' | 'essence' | 'inspector'>('builder');
  const [template, setTemplate] = useState<TemplateId>('web-text');
  const [fields, setFields] = useState<Record<FieldKey, string>>(INITIAL_FIELDS);
  const [flowRows, setFlowRows] = useState<FlowFieldRow[]>([{ selector: '', value: '' }]);
  const [includeScreenshot, setIncludeScreenshot] = useState(true);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [preview, setPreview] = useState<GuidedCasePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);
  const [componentSearch, setComponentSearch] = useState('');

  const componentsQuery = useQuery({
    queryKey: ['qa-hub-components'],
    queryFn: async () => (await api.get<{ components: QaComponentItem[] }>('/api/qa-hub/components')).data,
    retry: false,
  });

  const qaComponents = useMemo(() => {
    const list = componentsQuery.data?.components ?? [];
    const q = componentSearch.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.category || '').toLowerCase().includes(q) ||
        (c.description || '').toLowerCase().includes(q)
    );
  }, [componentsQuery.data, componentSearch]);

  const fieldId = (key: FieldKey | 'replace') => `${baseId}-${key}`;
  const hintId = (key: FieldKey) => `${baseId}-${key}-hint`;
  const errorId = (key: FieldKey) => `${baseId}-${key}-error`;

  const update = (key: FieldKey, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setPreview(null);
    setError('');
    setReplace(false);
  };

  const handleBlur = (key: FieldKey) => {
    setTouched((current) => ({ ...current, [key]: true }));
  };

  const handleTemplateChange = (nextTemplate: TemplateId) => {
    setTemplate(nextTemplate);
    setPreview(null);
    setError('');
    setReplace(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitAttempted(true);

    const activeKeys: FieldKey[] =
      template === 'web-text'
        ? ['objective', 'businessRule', 'preconditions', 'url', 'expectedText']
        : template === 'web-required-field'
          ? ['objective', 'businessRule', 'preconditions', 'url', 'fieldLabel', 'submitLabel', 'expectedText']
          : template === 'api-contract'
            ? ['objective', 'businessRule', 'preconditions', 'url', 'expectedStatus', 'expectedBody', 'maxLatencyMs']
            : ['objective', 'businessRule', 'preconditions', 'url'];

    const firstInvalid = activeKeys.find((key) =>
      Boolean(getFieldValidationError(key, fields[key], template))
    );

    if (firstInvalid) {
      document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    if (template === 'full-flow') {
      const steps: GuidedCasePreview['steps'] = [
        { type: 'goto', label: `Abrir endereço inicial`, params: { url: fields.url.trim() } },
      ];
      for (const row of flowRows) {
        if (row.selector.trim()) {
          steps.push({
            type: 'fill',
            label: `Preencher ${row.selector.trim()}`,
            params: { selector: row.selector.trim(), value: row.value },
          });
        }
      }
      if (fields.flowActionButton.trim()) {
        const btn = fields.flowActionButton.trim();
        const selector = /^(role=|text=|css=|#|\[|\.|button)/.test(btn) ? btn : `role=button[name=${JSON.stringify(btn)}]`;
        steps.push({ type: 'click', label: `Acionar "${btn}"`, params: { selector } });
      }
      if (fields.flowExpectedUrl.trim()) {
        steps.push({ type: 'assert_url', label: `Confirmar navegação para ${fields.flowExpectedUrl.trim()}`, params: { url: fields.flowExpectedUrl.trim() } });
      }
      if (fields.expectedText.trim()) {
        steps.push({
          type: 'expect_text',
          label: `Validar mensagem "${fields.expectedText.trim()}"`,
          params: { selector: `text=${JSON.stringify(fields.expectedText.trim())}`, text: fields.expectedText.trim() },
        });
      }
      if (includeScreenshot) {
        steps.push({ type: 'screenshot', label: 'Capturar evidência final', params: { filename: 'evidencia_fluxo.png' } });
      }
      const generated: GuidedCasePreview = {
        type: 'web',
        description: `Objetivo: ${fields.objective.trim()}\n\nRegra de negócio: ${fields.businessRule.trim()}\n\nPré-condições: ${fields.preconditions.trim()}\n\nFluxo completo gerado no Modo Guiado (${steps.length} passos).`,
        steps,
        source: { adapter: 'qa-authoring-guided', version: 2, template: 'full-flow' },
      };
      setPreview(generated);
      setError('');
      window.requestAnimationFrame(() => previewHeadingRef.current?.focus({ preventScroll: true }));
      return;
    }

    setBusy(true);
    setError('');
    setPreview(null);
    setReplace(false);

    const common = {
      template,
      objective: fields.objective,
      businessRule: fields.businessRule,
      preconditions: fields.preconditions,
      url: fields.url,
    };

    const payload =
      template === 'web-text'
        ? { ...common, expectedText: fields.expectedText }
        : template === 'web-required-field'
          ? {
              ...common,
              fieldLabel: fields.fieldLabel,
              submitLabel: fields.submitLabel,
              expectedText: fields.expectedText,
            }
          : {
              ...common,
              expectedStatus: Number(fields.expectedStatus),
              expectedBody: fields.expectedBody,
            };

    try {
      const response = await api.post<GuidedCasePreview>('/api/qa-authoring/preview', payload);
      const data = response.data;
      if (template === 'api-contract' && fields.maxLatencyMs.trim() && data.steps[0]) {
        data.steps[0].params.maxLatencyMs = fields.maxLatencyMs.trim();
      }
      setPreview(data);
      window.requestAnimationFrame(() => previewHeadingRef.current?.focus({ preventScroll: true }));
    } catch (failure: unknown) {
      const errObj = failure as { response?: { status?: number; data?: { error?: string } } };
      const status = errObj.response?.status;
      const apiMessage = errObj.response?.data?.error;
      if (status === 403) {
        setError(apiMessage || 'Seu perfil possui acesso somente leitura e não tem permissão para alterar este caso.');
      } else if (status === 401) {
        setError(apiMessage || 'Sua sessão expirou. Faça login novamente.');
      } else {
        setError(apiMessage || 'Não foi possível gerar a prévia. Confira os campos informados e tente novamente.');
      }
      window.requestAnimationFrame(() => alertRef.current?.focus({ preventScroll: true }));
    } finally {
      setBusy(false);
    }
  };

  const renderTextInputField = (
    key: FieldKey,
    options: { placeholder?: string; icon?: 'field' | 'button'; optional?: boolean }
  ) => {
    const meta = FIELD_META[key];
    const validationError =
      touched[key] || submitAttempted ? getFieldValidationError(key, fields[key], template) : '';
    const isInvalid = Boolean(validationError);
    const describedBy = isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key);

    return (
      <div className="space-y-1.5 min-w-0" key={key}>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={fieldId(key)} className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text)]">
            {options.icon === 'field' && <FormInput className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />}
            {options.icon === 'button' && <MousePointerClick className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />}
            <span>{meta.label}</span>
          </label>
          <span aria-hidden="true" className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
            {options.optional ? 'Opcional' : 'Obrigatório'}
          </span>
        </div>
        <p id={hintId(key)} className="text-xs leading-relaxed text-[var(--text-muted)]">
          {meta.hint}
        </p>
        <input
          id={fieldId(key)}
          type="text"
          required={!options.optional}
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={describedBy}
          value={fields[key]}
          placeholder={options.placeholder ?? ''}
          onChange={(event) => update(key, event.target.value)}
          onBlur={() => handleBlur(key)}
          className={`input ${isInvalid ? 'border-[var(--error)] focus-visible:ring-[var(--error)]' : ''}`}
        />
        {isInvalid && (
          <p id={errorId(key)} className="flex items-start gap-1.5 text-xs font-medium text-[var(--error)]">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        )}
      </div>
    );
  };

  const renderTextareaField = (
    key: FieldKey,
    options?: { placeholder?: string; rows?: number; mono?: boolean; hintOverride?: string; optional?: boolean }
  ) => {
    const meta = FIELD_META[key];
    const validationError =
      touched[key] || submitAttempted ? getFieldValidationError(key, fields[key], template) : '';
    const isInvalid = Boolean(validationError);
    const describedBy = isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key);

    return (
      <div className="space-y-1.5 min-w-0" key={key}>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={fieldId(key)} className="text-sm font-medium text-[var(--text)]">
            {meta.label}
          </label>
          <span aria-hidden="true" className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
            {options?.optional ? 'Opcional' : 'Obrigatório'}
          </span>
        </div>
        <p id={hintId(key)} className="text-xs leading-relaxed text-[var(--text-muted)]">
          {options?.hintOverride ?? meta.hint}
        </p>
        <textarea
          id={fieldId(key)}
          required={!options?.optional}
          rows={options?.rows ?? 2}
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={describedBy}
          value={fields[key]}
          placeholder={options?.placeholder ?? ''}
          onChange={(event) => update(key, event.target.value)}
          onBlur={() => handleBlur(key)}
          className={`input ${options?.mono ? 'font-mono text-xs sm:text-sm' : ''} ${
            isInvalid ? 'border-[var(--error)] focus-visible:ring-[var(--error)]' : ''
          }`}
        />
        {isInvalid && (
          <p id={errorId(key)} className="flex items-start gap-1.5 text-xs font-medium text-[var(--error)]">
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        )}
      </div>
    );
  };

  const statusError =
    touched.expectedStatus || submitAttempted
      ? getFieldValidationError('expectedStatus', fields.expectedStatus, template)
      : '';
  const isStatusInvalid = Boolean(statusError);

  return (
    <section
      id="qa-guided-authoring-panel"
      aria-label="Modo Guiado sem código"
      className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-4 space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border)]">
        <div className="space-y-1 min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Modo Guiado (Sem Código)</span>
          </div>
          <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text)]">
            Descreva o teste em português e confira os passos gerados
          </h2>
          <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-3xl leading-relaxed">
            Ideal para analistas, POs e QA: escolha um modelo guiado ou insira blocos reutilizáveis do acervo QA.
          </p>
        </div>

        {onClose && (
          <button type="button" onClick={onClose} className="btn-secondary shrink-0">
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Fechar modo guiado</span>
          </button>
        )}
      </div>

      {/* Sub-navigation: Guided Builder | Essence Routines | Real Selector Inspector */}
      <div className="flex flex-wrap items-center gap-2">
        {[
          { id: 'builder', label: 'Construtor Guiado (Sem Código)', icon: Sparkles },
          { id: 'essence', label: 'Rotinas Essence QA (1 Clique)', icon: Wand2 },
          { id: 'inspector', label: 'Inspetor de Seletores Reais', icon: Crosshair },
        ].map((item) => {
          const Icon = item.icon;
          const active = guidedTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setGuidedTab(item.id as any)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                  : 'border-[var(--border)] bg-[var(--surface-1)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {guidedTab === 'essence' && (
        <EssenceRoutinesPanel
          projectId={projectId}
          suiteId={suiteId}
          onGenerated={(res) => {
            if (onApplyRoutine) {
              onApplyRoutine(res);
            } else {
              onApply({
                type: res.type,
                description: res.gherkin || res.title,
                steps: res.steps.map((s) => ({ type: s.type, label: s.label || s.type, params: s.params || {} })),
                source: { adapter: 'essence-routine', version: 1, template: res.routineId },
              });
            }
          }}
        />
      )}

      {guidedTab === 'inspector' && (
        <SelectorInspectorPanel
          initialUrl={fields.url}
          onSelectSelector={(selector, cand) => {
            if (onInsertComponentSteps) {
              const stepType = cand.tag === 'input' || cand.tag === 'textarea' ? 'fill' : 'click';
              onInsertComponentSteps(
                [
                  {
                    type: stepType,
                    label: `${stepType === 'fill' ? 'Preencher' : 'Clicar em'} ${cand.label || cand.text || cand.tag}`,
                    params: stepType === 'fill' ? { selector, value: 'VALOR_TESTE' } : { selector },
                  },
                ],
                `Seletor (${cand.strategy})`
              );
            } else {
              setFlowRows((prev) => [...prev, { selector, value: '' }]);
              setGuidedTab('builder');
            }
          }}
        />
      )}

      {guidedTab === 'builder' && (
      <div className={preview || error || busy ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}>
        {/* Left: Guided Wizard Form */}
        <form noValidate onSubmit={handleSubmit} className="min-w-0 space-y-4">
          <fieldset disabled={busy} className="space-y-4 min-w-0">
            {/* Group 1: Model Selection Cards */}
            <div className="card p-4 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Layers className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>1. Modelo de verificação</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {TEMPLATE_OPTIONS.map((opt) => {
                  const Icon = opt.icon;
                  const active = template === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleTemplateChange(opt.id)}
                      className={`flex items-start gap-3 rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--primary)] bg-[var(--primary)]/10'
                          : 'border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--primary)]/50'
                      }`}
                    >
                      <div className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? 'border-[var(--primary)]/40 bg-[var(--primary)]/15 text-[var(--primary)]'
                          : 'border-[var(--border)] bg-[var(--surface-1)] text-[var(--text-muted)]'
                      }`}>
                        <Icon className="w-4 h-4" aria-hidden="true" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold text-[var(--text)]">{opt.title}</p>
                        <p className="text-[11px] text-[var(--text-muted)] mt-0.5 leading-snug">{opt.subtitle}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Group 2: Objective, Rule, Preconditions */}
            <div className="card p-4 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>2. Objetivo, regra de negócio e pré-condições</span>
              </div>
              {renderTextareaField('objective', {
                placeholder:
                  template === 'web-required-field'
                    ? 'Ex.: Verificar aviso de campo obrigatório no cadastro'
                    : template === 'api-contract'
                      ? 'Ex.: Validar listagem de pedidos e latência da API'
                      : 'Ex.: Confirmar que a página inicial exibe a orientação esperada',
              })}
              {renderTextareaField('businessRule', {
                placeholder: 'Ex.: Usuários autenticados devem visualizar o status atualizado sem erros HTTP',
              })}
              {renderTextareaField('preconditions', {
                placeholder: 'Ex.: Ambiente de teste acessível com massa fictícia isolada',
              })}
            </div>

            {/* Group 3: Target & Expectation */}
            <div className="card p-4 space-y-4">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                <Globe className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                <span>3. Alvo e expectativa explícita</span>
              </div>

              {renderTextareaField('url', {
                placeholder: template === 'api-contract' ? '{{API_URL}}/recurso' : '{{WEB_URL}}/pagina',
                rows: 2,
                mono: true,
              })}

              <div className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                <ShieldAlert className="w-4 h-4 mt-0.5 text-[var(--warning)] shrink-0" aria-hidden="true" />
                <p>
                  Cadastre variáveis como <code className="font-mono">{'{{WEB_URL}}'}</code> ou <code className="font-mono">{'{{API_URL}}'}</code> em Ambientes. Nunca informe senhas reais aqui.
                </p>
              </div>

              {template === 'web-text' &&
                renderTextareaField('expectedText', {
                  placeholder: 'Ex.: Entrar na plataforma',
                  rows: 2,
                })}

              {template === 'web-required-field' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/60 p-3">
                    {renderTextInputField('fieldLabel', { placeholder: 'Ex.: Nome completo', icon: 'field' })}
                    {renderTextInputField('submitLabel', { placeholder: 'Ex.: Salvar cadastro', icon: 'button' })}
                  </div>
                  {renderTextareaField('expectedText', {
                    placeholder: 'Ex.: Informe o nome completo.',
                    rows: 2,
                    hintOverride: 'Mensagem exibida após acionar o botão com o campo em branco.',
                  })}
                </div>
              )}

              {template === 'api-contract' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <label htmlFor={fieldId('expectedStatus')} className="text-sm font-medium text-[var(--text)]">
                          {FIELD_META.expectedStatus.label}
                        </label>
                        <span className="text-[11px] font-medium text-[var(--text-muted)]">Obrigatório</span>
                      </div>
                      <input
                        id={fieldId('expectedStatus')}
                        type="number"
                        required
                        min={100}
                        max={599}
                        aria-invalid={isStatusInvalid ? 'true' : 'false'}
                        value={fields.expectedStatus}
                        onChange={(event) => update('expectedStatus', event.target.value)}
                        onBlur={() => handleBlur('expectedStatus')}
                        className={`input font-mono ${isStatusInvalid ? 'border-[var(--error)]' : ''}`}
                      />
                      {isStatusInvalid && (
                        <p className="text-xs font-medium text-[var(--error)]">{statusError}</p>
                      )}
                    </div>
                    {renderTextInputField('maxLatencyMs', { placeholder: 'Ex.: 800', optional: true })}
                  </div>

                  {renderTextareaField('expectedBody', {
                    placeholder: '{"ok":true}',
                    rows: 3,
                    mono: true,
                  })}

                  <div className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-xs text-[var(--text-muted)]">
                    <Info className="w-4 h-4 mt-0.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
                    <p>O executor valida o contrato JSON e registra automaticamente a latência em milissegundos (ms).</p>
                  </div>
                </div>
              )}

              {template === 'full-flow' && (
                <div className="space-y-4">
                  <div className="space-y-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[var(--text)]">Campos a preencher (opcional)</span>
                      <button
                        type="button"
                        onClick={() => setFlowRows((rows) => [...rows, { selector: '', value: '' }])}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[var(--primary)] hover:underline cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Adicionar campo
                      </button>
                    </div>
                    {flowRows.map((row, rIdx) => (
                      <div key={rIdx} className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-2 items-center">
                        <input
                          className="input text-xs font-mono"
                          placeholder='Campo (ex.: input[name="cliente"] ou #nome)'
                          value={row.selector}
                          onChange={(e) =>
                            setFlowRows((rows) => rows.map((r, i) => (i === rIdx ? { ...r, selector: e.target.value } : r)))
                          }
                        />
                        <input
                          className="input text-xs"
                          placeholder="Valor a preencher"
                          value={row.value}
                          onChange={(e) =>
                            setFlowRows((rows) => rows.map((r, i) => (i === rIdx ? { ...r, value: e.target.value } : r)))
                          }
                        />
                        {flowRows.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setFlowRows((rows) => rows.filter((_, i) => i !== rIdx))}
                            className="btn-ghost p-1.5 text-[var(--error)]"
                            aria-label="Remover campo"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {renderTextInputField('flowActionButton', { placeholder: 'Ex.: Salvar pedido', icon: 'button', optional: true })}
                    {renderTextInputField('flowExpectedUrl', { placeholder: 'Ex.: /pedidos', optional: true })}
                  </div>

                  {renderTextareaField('expectedText', {
                    placeholder: 'Ex.: Pedido salvo com sucesso',
                    rows: 2,
                    optional: true,
                  })}

                  <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={includeScreenshot}
                      onChange={(e) => setIncludeScreenshot(e.target.checked)}
                      className="rounded border-[var(--border)]"
                    />
                    Incluir captura de tela automática ao final do fluxo
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <button type="submit" disabled={busy} className="btn-primary w-full sm:w-auto">
                {busy ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Preparando prévia…</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-4 h-4" aria-hidden="true" />
                    <span>Gerar prévia em português</span>
                  </>
                )}
              </button>
              <span className="text-xs text-[var(--text-muted)]">A prévia não salva nem executa o teste.</span>
            </div>
          </fieldset>
        </form>

        {/* Right: Preview + QA Reusable Blocks */}
        <aside aria-label="Prévia e blocos reutilizáveis QA" className="min-w-0 space-y-4">
          {error && (
            <div ref={alertRef} role="alert" tabIndex={-1} className="rounded-lg border border-[var(--error)]/50 bg-[var(--error)]/10 p-4 text-sm text-[var(--text)]">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 mt-0.5 text-[var(--error)] shrink-0" aria-hidden="true" />
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold text-[var(--error)]">Não foi possível gerar a prévia</p>
                  <p className="text-xs sm:text-sm break-words">{error}</p>
                </div>
              </div>
            </div>
          )}

          {!busy && preview && (
            <div className="card border-[var(--success)]/50 p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                <div className="flex items-center gap-2 min-w-0">
                  <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" aria-hidden="true" />
                  <h3 ref={previewHeadingRef} tabIndex={-1} className="text-sm sm:text-base font-semibold text-[var(--text)] focus:outline-none">
                    Prévia em Português
                  </h3>
                </div>
                <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                  {preview.steps.length} {preview.steps.length === 1 ? 'passo' : 'passos'}
                </span>
              </div>

              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs leading-relaxed text-[var(--text-muted)] whitespace-pre-line">
                {preview.description}
              </div>

              <ol className="space-y-2">
                {preview.steps.map((step, index) => {
                  const phase = stepPhaseBadge(step, preview.source.template);
                  return (
                    <li key={`${step.type}-${index}`} className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)] border border-[var(--border)] font-mono text-[11px] font-semibold text-[var(--text)]">
                        {index + 1}
                      </span>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-[var(--text)]">{step.label}</span>
                          {phase && (
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                              phase.tone === 'warning' ? 'bg-[var(--warning)]/15 text-[var(--warning)]' : 'bg-[var(--success)]/15 text-[var(--success)]'
                            }`}>
                              {phase.text}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-[var(--text-muted)] break-all">{summarizeStepParams(step)}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>

              {hasContent && (
                <label className="flex items-start gap-2 rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--text)] cursor-pointer">
                  <input
                    id={fieldId('replace')}
                    type="checkbox"
                    checked={replace}
                    onChange={(e) => setReplace(e.target.checked)}
                    className="mt-0.5"
                  />
                  <span>Substituir os passos atuais deste caso de teste pelo rascunho acima.</span>
                </label>
              )}

              <button
                type="button"
                disabled={hasContent && !replace}
                onClick={() => onApply(preview)}
                className="btn-primary w-full"
              >
                <span>Aplicar ao Caso de Teste</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          {/* QA Reusable Components from /api/qa-hub/components */}
          <div className="card p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Blocks className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[var(--text)]">Blocos Reutilizáveis QA</h3>
              </div>
              <span className="text-[11px] font-mono text-[var(--text-muted)]">
                {qaComponents.length} blocos
              </span>
            </div>
            <p className="text-xs text-[var(--text-muted)]">
              Componentes sincronizados de <code className="font-mono">pages/</code>, <code className="font-mono">helpers/</code> e <code className="font-mono">core/</code>.
            </p>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                className="input pl-8 text-xs"
                placeholder="Buscar bloco (ex.: Login, Auth, Pedido)..."
                value={componentSearch}
                onChange={(e) => setComponentSearch(e.target.value)}
              />
            </div>
            {componentsQuery.isPending ? (
              <div className="flex items-center gap-2 py-4 text-xs text-[var(--text-muted)]">
                <Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando biblioteca QA…
              </div>
            ) : qaComponents.length === 0 ? (
              <p className="text-xs text-[var(--text-muted)] py-3 text-center border border-dashed border-[var(--border)] rounded-lg">
                Nenhum bloco encontrado. Sincronize a pasta QA no Hub QA para importar componentes.
              </p>
            ) : (
              <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
                {qaComponents.slice(0, 20).map((comp) => (
                  <div
                    key={comp.id}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--text)] truncate">{comp.name}</p>
                        {comp.filePath && (
                          <p className="text-[10px] font-mono text-[var(--text-muted)] truncate">{comp.filePath}</p>
                        )}
                      </div>
                      {comp.category && (
                        <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--primary)] shrink-0">
                          {comp.category}
                        </span>
                      )}
                    </div>
                    {comp.description && (
                      <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">{comp.description}</p>
                    )}
                    {onInsertComponentSteps && (
                      <button
                        type="button"
                        onClick={() => {
                          const stepsToAdd =
                            Array.isArray(comp.steps) && comp.steps.length > 0
                              ? comp.steps.map((s) => ({
                                  type: s.type || 'reference',
                                  label: s.label || comp.name,
                                  params: s.params || { source: comp.filePath || comp.name },
                                }))
                              : [
                                  {
                                    type: 'reference',
                                    label: `Bloco QA: ${comp.name}`,
                                    params: { source: comp.filePath || comp.name },
                                  },
                                ];
                          onInsertComponentSteps(stepsToAdd, comp.name);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] hover:underline cursor-pointer pt-0.5"
                      >
                        <Plus className="w-3 h-3" /> Inserir no caso de teste
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
      )}
    </section>
  );
}
