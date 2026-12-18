import { useId, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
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
  ShieldAlert,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { extractApiError } from '@shared/formatters';
import { api } from '../../lib/api';
import EssenceRoutinesPanel from '../qa-authoring/EssenceRoutinesDrawer';
import SelectorInspectorPanel from '../qa-authoring/SelectorInspectorPanel';
import type { FromEssenceRoutineResponse } from '../qa-authoring/api';
import GuidedPreviewPane from './GuidedPreviewPane';
import {
  FIELD_META,
  INITIAL_FIELDS,
  TEMPLATE_OPTIONS,
  getFieldValidationError,
  type FieldKey,
  type FlowFieldRow,
  type GuidedCasePreview,
  type QaComponentItem,
  type TemplateId,
} from './guidedCatalog';

export type { GuidedCasePreview };

export default function GuidedModePanel({
  hasContent,
  projectId,
  suiteId,
  readOnly = false,
  onApply,
  onApplyRoutine,
  onInsertComponentSteps,
  onClose,
}: {
  hasContent: boolean;
  projectId?: string;
  suiteId?: string;
  readOnly?: boolean;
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

  const handleBlur = (key: FieldKey) => setTouched((current) => ({ ...current, [key]: true }));

  const handleTemplateChange = (nextTemplate: TemplateId) => {
    setTemplate(nextTemplate);
    setPreview(null);
    setError('');
    setReplace(false);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly) return;
    setSubmitAttempted(true);

    const activeKeys: FieldKey[] =
      template === 'web-text'
        ? ['objective', 'businessRule', 'preconditions', 'url', 'expectedText']
        : template === 'web-required-field'
          ? ['objective', 'businessRule', 'preconditions', 'url', 'fieldLabel', 'submitLabel', 'expectedText']
          : template === 'api-contract'
            ? ['objective', 'businessRule', 'preconditions', 'url', 'expectedStatus', 'expectedBody', 'maxLatencyMs']
            : ['objective', 'businessRule', 'preconditions', 'url'];

    const firstInvalid = activeKeys.find((key) => Boolean(getFieldValidationError(key, fields[key], template)));
    if (firstInvalid) {
      document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    if (template === 'full-flow') {
      const steps: GuidedCasePreview['steps'] = [{ type: 'goto', label: 'Abrir endereço inicial', params: { url: fields.url.trim() } }];
      for (const row of flowRows) {
        if (row.selector.trim()) {
          steps.push({ type: 'fill', label: `Preencher ${row.selector.trim()}`, params: { selector: row.selector.trim(), value: row.value } });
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
      setPreview({
        type: 'web',
        description: `Objetivo: ${fields.objective.trim()}\n\nRegra de negócio: ${fields.businessRule.trim()}\n\nPré-condições: ${fields.preconditions.trim()}\n\nFluxo completo gerado no Modo Guiado (${steps.length} passos).`,
        steps,
        source: { adapter: 'qa-authoring-guided', version: 2, template: 'full-flow' },
      });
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
          ? { ...common, fieldLabel: fields.fieldLabel, submitLabel: fields.submitLabel, expectedText: fields.expectedText }
          : { ...common, expectedStatus: Number(fields.expectedStatus), expectedBody: fields.expectedBody };

    try {
      const response = await api.post<GuidedCasePreview>('/api/qa-authoring/preview', payload);
      const data = response.data;
      if (template === 'api-contract' && fields.maxLatencyMs.trim() && data.steps[0]) {
        data.steps[0].params.maxLatencyMs = fields.maxLatencyMs.trim();
      }
      setPreview(data);
      window.requestAnimationFrame(() => previewHeadingRef.current?.focus({ preventScroll: true }));
    } catch (failure: unknown) {
      const status = (failure as { response?: { status?: number } })?.response?.status;
      const fallback =
        status === 403
          ? 'Seu perfil possui acesso somente leitura e não tem permissão para alterar este caso.'
          : status === 401
            ? 'Sua sessão expirou. Faça login novamente.'
            : 'Não foi possível gerar a prévia. Confira os campos informados e tente novamente.';
      setError(extractApiError(failure, fallback));
      window.requestAnimationFrame(() => alertRef.current?.focus({ preventScroll: true }));
    } finally {
      setBusy(false);
    }
  };

  const renderTextInputField = (key: FieldKey, options: { placeholder?: string; icon?: 'field' | 'button'; optional?: boolean }) => {
    const meta = FIELD_META[key];
    const validationError = touched[key] || submitAttempted ? getFieldValidationError(key, fields[key], template) : '';
    const isInvalid = Boolean(validationError);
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
        <p id={hintId(key)} className="text-xs leading-relaxed text-[var(--text-muted)]">{meta.hint}</p>
        <input
          id={fieldId(key)}
          type="text"
          required={!options.optional}
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key)}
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
    const validationError = touched[key] || submitAttempted ? getFieldValidationError(key, fields[key], template) : '';
    const isInvalid = Boolean(validationError);
    return (
      <div className="space-y-1.5 min-w-0" key={key}>
        <div className="flex items-baseline justify-between gap-2">
          <label htmlFor={fieldId(key)} className="text-sm font-medium text-[var(--text)]">{meta.label}</label>
          <span aria-hidden="true" className="text-[11px] font-medium text-[var(--text-muted)] shrink-0">
            {options?.optional ? 'Opcional' : 'Obrigatório'}
          </span>
        </div>
        <p id={hintId(key)} className="text-xs leading-relaxed text-[var(--text-muted)]">{options?.hintOverride ?? meta.hint}</p>
        <textarea
          id={fieldId(key)}
          required={!options?.optional}
          rows={options?.rows ?? 2}
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key)}
          value={fields[key]}
          placeholder={options?.placeholder ?? ''}
          onChange={(event) => update(key, event.target.value)}
          onBlur={() => handleBlur(key)}
          className={`input ${options?.mono ? 'font-mono text-xs sm:text-sm' : ''} ${isInvalid ? 'border-[var(--error)] focus-visible:ring-[var(--error)]' : ''}`}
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

  const statusError = touched.expectedStatus || submitAttempted ? getFieldValidationError('expectedStatus', fields.expectedStatus, template) : '';
  const isStatusInvalid = Boolean(statusError);

  return (
    <section id="qa-guided-authoring-panel" aria-label="Modo Guiado sem código" className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden py-4 space-y-6">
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

      {readOnly && (
        <div role="status" className="rounded-lg border px-3.5 py-2.5 text-xs font-mono" style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}>
          Modo somente leitura (perfil visualizador) — geração de prévia, inspetor de seletores e edição de rascunho estão desabilitados.
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'builder' as const, label: 'Construtor Guiado (Sem Código)', icon: Sparkles },
            ...(!readOnly
              ? [
                  { id: 'essence' as const, label: 'Rotinas Essence QA (1 Clique)', icon: Wand2 },
                  { id: 'inspector' as const, label: 'Inspetor de Seletores Reais', icon: Crosshair },
                ]
              : []),
          ]
        ).map((item) => {
          const Icon = item.icon;
          const active = guidedTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setGuidedTab(item.id)}
              className={`oc-chip-btn px-3 ${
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

      {!readOnly && guidedTab === 'essence' && (
        <EssenceRoutinesPanel
          projectId={projectId}
          suiteId={suiteId}
          onGenerated={(res) => {
            if (onApplyRoutine) {
              onApplyRoutine(res);
            } else {
              onApply({
                type: res.type as 'web' | 'api',
                description: res.gherkin || res.title,
                steps: res.steps.map((s) => ({
                  type: s.type,
                  label: s.label || s.type,
                  params: (s.params || {}) as Record<string, string>,
                })),
                source: { adapter: 'essence-routine', version: 1, template: res.routineId },
              });
            }
          }}
        />
      )}

      {!readOnly && guidedTab === 'inspector' && (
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

      {(readOnly || guidedTab === 'builder') && (
        <div className={preview || error || busy ? 'grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]' : 'grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]'}>
          <form noValidate onSubmit={handleSubmit} className="min-w-0 space-y-4">
            <fieldset disabled={busy || readOnly} className="space-y-4 min-w-0">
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
                          active ? 'border-[var(--primary)] bg-[var(--primary)]/10' : 'border-[var(--border)] bg-[var(--surface-2)] hover:border-[var(--primary)]/50'
                        }`}
                      >
                        <div
                          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                            active
                              ? 'border-[var(--primary)]/40 bg-[var(--primary)]/15 text-[var(--primary)]'
                              : 'border-[var(--border)] bg-[var(--surface-1)] text-[var(--text-muted)]'
                          }`}
                        >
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

                {template === 'web-text' && renderTextareaField('expectedText', { placeholder: 'Ex.: Entrar na plataforma', rows: 2 })}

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
                        {isStatusInvalid && <p className="text-xs font-medium text-[var(--error)]">{statusError}</p>}
                      </div>
                      {renderTextInputField('maxLatencyMs', { placeholder: 'Ex.: 800', optional: true })}
                    </div>
                    {renderTextareaField('expectedBody', { placeholder: '{"ok":true}', rows: 3, mono: true })}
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
                            onChange={(e) => setFlowRows((rows) => rows.map((r, i) => (i === rIdx ? { ...r, selector: e.target.value } : r)))}
                          />
                          <input
                            className="input text-xs"
                            placeholder="Valor a preencher"
                            value={row.value}
                            onChange={(e) => setFlowRows((rows) => rows.map((r, i) => (i === rIdx ? { ...r, value: e.target.value } : r)))}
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
                    {renderTextareaField('expectedText', { placeholder: 'Ex.: Pedido salvo com sucesso', rows: 2, optional: true })}
                    <label className="flex items-center gap-2 text-xs font-medium text-[var(--text)] cursor-pointer select-none">
                      <input type="checkbox" checked={includeScreenshot} onChange={(e) => setIncludeScreenshot(e.target.checked)} className="rounded border-[var(--border)]" />
                      Incluir captura de tela automática ao final do fluxo
                    </label>
                  </div>
                )}
              </div>

              {!readOnly && (
                <div className="oc-toolbar pt-1">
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
              )}
            </fieldset>
          </form>

          <GuidedPreviewPane
            alertRef={alertRef}
            previewHeadingRef={previewHeadingRef}
            error={error}
            busy={busy}
            preview={preview}
            readOnly={readOnly}
            hasContent={hasContent}
            replace={replace}
            setReplace={setReplace}
            replaceInputId={fieldId('replace')}
            onApply={onApply}
            qaComponents={qaComponents}
            componentsLoading={componentsQuery.isPending}
            componentSearch={componentSearch}
            setComponentSearch={setComponentSearch}
            onInsertComponentSteps={onInsertComponentSteps}
          />
        </div>
      )}
    </section>
  );
}
