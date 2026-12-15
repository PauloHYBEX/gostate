import { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Code2,
  Eye,
  FileText,
  FormInput,
  Globe,
  Info,
  Layers,
  Loader2,
  MousePointerClick,
  ShieldAlert,
  X,
} from 'lucide-react';
import { api } from '../../lib/api';

export interface GuidedCasePreview {
  type: 'web' | 'api';
  description: string;
  steps: { type: string; label: string; params: Record<string, string> }[];
  source: { adapter: string; version: number; template: string };
}

type TemplateId = 'web-text' | 'web-required-field' | 'api-contract';

type FieldKey =
  | 'objective'
  | 'businessRule'
  | 'preconditions'
  | 'url'
  | 'fieldLabel'
  | 'submitLabel'
  | 'expectedText'
  | 'expectedStatus'
  | 'expectedBody';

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
};

const FIELD_META: Record<
  FieldKey,
  { label: string; hint: string; requiredMessage: string }
> = {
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
};

function getFieldValidationError(
  key: FieldKey,
  value: string,
  template: TemplateId
): string {
  const trimmed = value.trim();
  if (key === 'expectedStatus' && template === 'api-contract') {
    const parsed = Number(trimmed);
    if (!trimmed || !Number.isInteger(parsed) || parsed < 100 || parsed > 599) {
      return FIELD_META.expectedStatus.requiredMessage;
    }
    return '';
  }
  if (!trimmed) {
    return FIELD_META[key].requiredMessage;
  }
  return '';
}

function summarizeStepParams(step: GuidedCasePreview['steps'][number]): string {
  if (step.type === 'goto' && step.params.url) {
    return `URL: ${step.params.url}`;
  }
  if (step.type === 'clear' && step.params.selector) {
    return `Campo: ${step.params.selector}`;
  }
  if (step.type === 'expect_value' && step.params.selector) {
    return `Valor esperado: "${step.params.value ?? ''}" em ${step.params.selector}`;
  }
  if (step.type === 'expect_hidden' && step.params.selector) {
    return `Oculto antes do envio: ${step.params.selector}`;
  }
  if (step.type === 'click' && step.params.selector) {
    return `Botão: ${step.params.selector}`;
  }
  if (step.type === 'expect_visible' && step.params.selector) {
    return `Visível: ${step.params.selector}`;
  }
  if (step.type === 'expect_text' && step.params.text) {
    return `Texto: "${step.params.text}"`;
  }
  if (step.type === 'api_call') {
    const method = step.params.method || 'GET';
    const status = step.params.expectedStatus ? ` · HTTP ${step.params.expectedStatus}` : '';
    return `${method} ${step.params.url || ''}${status}`;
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
  if (step.type === 'expect_hidden') {
    return { text: 'Antes da ação', tone: 'warning' };
  }
  if (step.type === 'expect_visible') {
    return { text: 'Após acionar', tone: 'success' };
  }
  return null;
}

export default function GuidedCaseForm({
  hasContent,
  onApply,
  onClose,
}: {
  hasContent: boolean;
  onApply: (preview: GuidedCasePreview) => void;
  onClose: () => void;
}) {
  const baseId = useId();
  const alertRef = useRef<HTMLDivElement | null>(null);
  const previewHeadingRef = useRef<HTMLHeadingElement | null>(null);
  const announceTimerRef = useRef<number | null>(null);

  const [template, setTemplate] = useState<TemplateId>('web-text');
  const [fields, setFields] = useState<Record<FieldKey, string>>(INITIAL_FIELDS);
  const [touched, setTouched] = useState<Partial<Record<FieldKey, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [preview, setPreview] = useState<GuidedCasePreview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [replace, setReplace] = useState(false);

  const fieldId = (key: FieldKey | 'template' | 'replace') => `${baseId}-${key}`;
  const hintId = (key: FieldKey) => `${baseId}-${key}-hint`;
  const errorId = (key: FieldKey) => `${baseId}-${key}-error`;

  const announceFieldError = (key: FieldKey, message: string) => {
    if (announceTimerRef.current) {
      window.clearTimeout(announceTimerRef.current);
    }
    setLiveAnnouncement('');
    if (!message) return;
    announceTimerRef.current = window.setTimeout(() => {
      setLiveAnnouncement(`${FIELD_META[key].label}: ${message}`);
    }, 350);
  };

  const update = (key: FieldKey, value: string) => {
    setFields((current) => ({ ...current, [key]: value }));
    setPreview(null);
    setError('');
    setReplace(false);
    if (touched[key] || submitAttempted) {
      const nextErr = getFieldValidationError(key, value, template);
      if (!nextErr) {
        setLiveAnnouncement('');
      }
    }
  };

  const handleBlur = (key: FieldKey) => {
    setTouched((current) => ({ ...current, [key]: true }));
    const err = getFieldValidationError(key, fields[key], template);
    if (err) {
      announceFieldError(key, err);
    }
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
          : ['objective', 'businessRule', 'preconditions', 'url', 'expectedStatus', 'expectedBody'];

    const firstInvalid = activeKeys.find((key) =>
      Boolean(getFieldValidationError(key, fields[key], template))
    );

    if (firstInvalid) {
      const target = document.getElementById(fieldId(firstInvalid));
      target?.focus();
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
      setPreview(response.data);
      window.requestAnimationFrame(() => {
        previewHeadingRef.current?.focus({ preventScroll: true });
      });
    } catch (failure: unknown) {
      const errObj = failure as {
        response?: { status?: number; data?: { error?: string } };
      };
      const status = errObj.response?.status;
      const apiMessage = errObj.response?.data?.error;
      if (status === 403) {
        setError(
          apiMessage ||
            'Seu perfil possui acesso somente leitura e não tem permissão para gerar ou aplicar alterações neste caso.'
        );
      } else if (status === 401) {
        setError(
          apiMessage ||
            'Sua sessão expirou ou não está autenticada. Faça login novamente para gerar a prévia.'
        );
      } else {
        setError(
          apiMessage ||
            'Não foi possível gerar a prévia. Confira os campos informados e tente novamente.'
        );
      }
      window.requestAnimationFrame(() => {
        alertRef.current?.focus({ preventScroll: true });
      });
    } finally {
      setBusy(false);
    }
  };

  const renderTextInputField = (
    key: FieldKey,
    options: { placeholder?: string; icon?: 'field' | 'button' }
  ) => {
    const meta = FIELD_META[key];
    const validationError =
      touched[key] || submitAttempted
        ? getFieldValidationError(key, fields[key], template)
        : '';
    const isInvalid = Boolean(validationError);
    const describedBy = isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key);

    return (
      <div className="space-y-1.5 min-w-0" key={key}>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={fieldId(key)}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--text)]"
          >
            {options.icon === 'field' && (
              <FormInput className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            )}
            {options.icon === 'button' && (
              <MousePointerClick className="w-3.5 h-3.5 text-[var(--primary)] shrink-0" aria-hidden="true" />
            )}
            <span>{meta.label}</span>
          </label>
          <span
            aria-hidden="true"
            className="text-[11px] font-medium text-[var(--text-muted)] shrink-0"
          >
            Obrigatório
          </span>
        </div>
        <p id={hintId(key)} className="text-xs leading-relaxed text-[var(--text-muted)]">
          {meta.hint}
        </p>
        <input
          id={fieldId(key)}
          type="text"
          required
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={describedBy}
          value={fields[key]}
          placeholder={options.placeholder ?? ''}
          onChange={(event) => update(key, event.target.value)}
          onBlur={() => handleBlur(key)}
          className={`w-full rounded-md border bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
            isInvalid
              ? 'border-[var(--error)] focus-visible:ring-[var(--error)]'
              : 'border-[var(--border)] focus:border-[var(--primary)] focus-visible:ring-[var(--primary)]'
          }`}
        />
        {isInvalid && (
          <p
            id={errorId(key)}
            className="flex items-start gap-1.5 text-xs font-medium text-[var(--error)]"
          >
            <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" aria-hidden="true" />
            <span>{validationError}</span>
          </p>
        )}
      </div>
    );
  };

  const renderTextareaField = (
    key: FieldKey,
    options?: { placeholder?: string; rows?: number; mono?: boolean; hintOverride?: string }
  ) => {
    const meta = FIELD_META[key];
    const validationError =
      touched[key] || submitAttempted
        ? getFieldValidationError(key, fields[key], template)
        : '';
    const isInvalid = Boolean(validationError);
    const describedBy = isInvalid ? `${hintId(key)} ${errorId(key)}` : hintId(key);

    return (
      <div className="space-y-1.5 min-w-0" key={key}>
        <div className="flex items-baseline justify-between gap-2">
          <label
            htmlFor={fieldId(key)}
            className="text-sm font-medium text-[var(--text)]"
          >
            {meta.label}
          </label>
          <span
            aria-hidden="true"
            className="text-[11px] font-medium text-[var(--text-muted)] shrink-0"
          >
            Obrigatório
          </span>
        </div>
        <p
          id={hintId(key)}
          className="text-xs leading-relaxed text-[var(--text-muted)]"
        >
          {options?.hintOverride ?? meta.hint}
        </p>
        <textarea
          id={fieldId(key)}
          required
          rows={options?.rows ?? 2}
          aria-invalid={isInvalid ? 'true' : 'false'}
          aria-describedby={describedBy}
          value={fields[key]}
          placeholder={options?.placeholder ?? ''}
          onChange={(event) => update(key, event.target.value)}
          onBlur={() => handleBlur(key)}
          className={`w-full rounded-md border bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--text-muted)] transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:opacity-60 disabled:cursor-not-allowed ${
            options?.mono ? 'font-mono text-xs sm:text-sm' : ''
          } ${
            isInvalid
              ? 'border-[var(--error)] focus-visible:ring-[var(--error)]'
              : 'border-[var(--border)] focus:border-[var(--primary)]'
          }`}
        />
        {isInvalid && (
          <p
            id={errorId(key)}
            className="flex items-start gap-1.5 text-xs font-medium text-[var(--error)]"
          >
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
      aria-label="Criação guiada de teste"
      className="flex-1 min-h-0 bg-[var(--bg)] overflow-y-auto overflow-x-hidden"
    >
      {/* Polite live region for post-blur field validation announcements */}
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {liveAnnouncement}
      </div>

      <div className="space-y-4">
        {/* Header & Stage Separation */}
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[var(--border)]">
          <div className="space-y-1.5 min-w-0">
            <h2 className="text-base sm:text-lg font-semibold tracking-tight text-[var(--text)]">
              Criação guiada
            </h2>
            <p className="text-xs sm:text-sm text-[var(--text-muted)] max-w-3xl leading-relaxed">
              Escolha um modelo e confira os passos antes de aplicar.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center gap-1.5 self-start rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs sm:text-sm font-medium text-[var(--text)] hover:bg-[var(--surface-2)] transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
            <span>Fechar criação guiada</span>
          </button>
        </div>

        <div className={preview || error || busy
          ? "grid items-start gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
          : "grid gap-4"}>
          {/* Left: Structured Form */}
          <form
            noValidate
            onSubmit={handleSubmit}
            className="min-w-0 space-y-4"
          >
            <fieldset disabled={busy} className="space-y-4 min-w-0">
              {/* Group 1: Model Selection */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3.5 sm:p-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <Layers className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>1. Modelo de verificação</span>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor={fieldId('template')}
                    className="block text-sm font-medium text-[var(--text)]"
                  >
                    O que deseja verificar?
                  </label>
                  <select
                    id={fieldId('template')}
                    aria-label="O que deseja verificar?"
                    value={template}
                    onChange={(event) =>
                      handleTemplateChange(event.target.value as TemplateId)
                    }
                    className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm text-[var(--text)] transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus:outline-none focus:border-[var(--primary)] focus-visible:ring-2 focus-visible:ring-[var(--primary)] disabled:opacity-60 disabled:cursor-not-allowed"
                  >
                    <option value="web-text">Uma página apresenta o texto esperado</option>
                    <option value="web-required-field">
                      Um campo obrigatório mostra aviso ao enviar em branco
                    </option>
                    <option value="api-contract">
                      Uma consulta de API retorna status e conteúdo esperados
                    </option>
                  </select>
                </div>
              </div>

              {/* Group 2: Objective, Business Rule, Preconditions */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3.5 sm:p-4 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  <FileText className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  <span>2. Objetivo, regra e pré-condições</span>
                </div>

                {renderTextareaField('objective', {
                  placeholder:
                    template === 'web-required-field'
                      ? 'Ex.: Verificar aviso de campo obrigatório no cadastro'
                      : 'Ex.: Confirmar que a página inicial exibe a orientação de entrada',
                })}
                {renderTextareaField('businessRule', {
                  placeholder:
                    template === 'web-required-field'
                      ? 'Ex.: Ao salvar sem preencher o campo, a tela exibe o aviso previsto'
                      : 'Ex.: Usuários sem sessão ativa devem visualizar o texto de boas-vindas',
                })}
                {renderTextareaField('preconditions', {
                  placeholder: 'Ex.: Ambiente de teste acessível com massa fictícia isolada',
                })}
              </div>

              {/* Group 3: Target & Expectation */}
              <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3.5 sm:p-4 space-y-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  {template === 'api-contract' ? (
                    <Code2 className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  ) : template === 'web-required-field' ? (
                    <FormInput className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  ) : (
                    <Globe className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
                  )}
                  <span>3. Alvo e expectativa explícita</span>
                </div>

                {renderTextareaField('url', {
                  placeholder:
                    template === 'api-contract' ? '{{API_URL}}/recurso' : '{{WEB_URL}}/pagina',
                  rows: 2,
                  mono: true,
                })}

                <div className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                  <ShieldAlert
                    className="w-4 h-4 mt-0.5 text-[var(--warning)] shrink-0"
                    aria-hidden="true"
                  />
                  <p>
                    Cadastre os valores das variáveis em Ambientes. Não inclua senhas, tokens ou
                    dados pessoais neste formulário.{' '}
                    {template === 'web-required-field'
                      ? 'Este modelo valida o aviso exibido na tela; a ausência de gravação no servidor exige critério próprio.'
                      : 'O modelo web verifica texto público; sessões autenticadas terão blocos próprios.'}
                  </p>
                </div>

                {template === 'web-text' &&
                  renderTextareaField('expectedText', {
                    placeholder: 'Ex.: Entrar na plataforma',
                    rows: 2,
                  })}

                {template === 'web-required-field' && (
                  <div className="space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-md border border-[var(--border)] bg-[var(--surface-2)]/50 p-3">
                      {renderTextInputField('fieldLabel', {
                        placeholder: 'Ex.: Nome completo',
                        icon: 'field',
                      })}
                      {renderTextInputField('submitLabel', {
                        placeholder: 'Ex.: Salvar cadastro',
                        icon: 'button',
                      })}
                    </div>

                    {renderTextareaField('expectedText', {
                      placeholder: 'Ex.: Informe o nome completo.',
                      rows: 2,
                      hintOverride:
                        'Mensagem de validação que deve estar oculta antes do clique e visível após acionar o botão com o campo em branco.',
                    })}
                  </div>
                )}

                {template === 'api-contract' && (
                  <div className="space-y-4">
                    <div className="space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <label
                          htmlFor={fieldId('expectedStatus')}
                          className="text-sm font-medium text-[var(--text)]"
                        >
                          {FIELD_META.expectedStatus.label}
                        </label>
                        <span
                          aria-hidden="true"
                          className="text-[11px] font-medium text-[var(--text-muted)] shrink-0"
                        >
                          Obrigatório
                        </span>
                      </div>
                      <p
                        id={hintId('expectedStatus')}
                        className="text-xs leading-relaxed text-[var(--text-muted)]"
                      >
                        {FIELD_META.expectedStatus.hint}
                      </p>
                      <input
                        id={fieldId('expectedStatus')}
                        type="number"
                        required
                        min={100}
                        max={599}
                        aria-invalid={isStatusInvalid ? 'true' : 'false'}
                        aria-describedby={
                          isStatusInvalid
                            ? `${hintId('expectedStatus')} ${errorId('expectedStatus')}`
                            : hintId('expectedStatus')
                        }
                        value={fields.expectedStatus}
                        onChange={(event) => update('expectedStatus', event.target.value)}
                        onBlur={() => handleBlur('expectedStatus')}
                        className={`w-full sm:w-44 rounded-md border bg-[var(--surface-2)] px-3 py-2 font-mono text-sm text-[var(--text)] transition-colors duration-150 motion-reduce:transition-none focus:outline-none focus-visible:ring-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                          isStatusInvalid
                            ? 'border-[var(--error)] focus-visible:ring-[var(--error)]'
                            : 'border-[var(--border)] focus:border-[var(--primary)] focus-visible:ring-[var(--primary)]'
                        }`}
                      />
                      {isStatusInvalid && (
                        <p
                          id={errorId('expectedStatus')}
                          className="flex items-start gap-1.5 text-xs font-medium text-[var(--error)]"
                        >
                          <AlertTriangle
                            className="w-3.5 h-3.5 mt-0.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>{statusError}</span>
                        </p>
                      )}
                    </div>

                    {renderTextareaField('expectedBody', {
                      placeholder: '{"situacao":"disponivel"}',
                      rows: 3,
                      mono: true,
                    })}

                    <div className="flex items-start gap-2 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2.5 text-xs leading-relaxed text-[var(--text-muted)]">
                      <Info
                        className="w-4 h-4 mt-0.5 text-[var(--primary)] shrink-0"
                        aria-hidden="true"
                      />
                      <p>
                        Consulta GET. Objetos verificam os campos informados; listas e valores
                        simples exigem correspondência exata. O executor registra o tempo em ms, sem
                        impor um limite de desempenho.
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Submit Action */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center justify-center gap-2 w-full sm:w-auto rounded-md bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 motion-reduce:transition-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg)]"
                >
                  {busy ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                      <span>Preparando prévia…</span>
                    </>
                  ) : (
                    <>
                      <Eye className="w-4 h-4" aria-hidden="true" />
                      <span>Conferir passos gerados</span>
                    </>
                  )}
                </button>
                <span className="text-xs text-[var(--text-muted)]">
                  A prévia não salva nem executa o teste.
                </span>
              </div>
            </fieldset>
          </form>

          {/* Right: Preview, Error & Apply Confirmation */}
          {(preview || error || busy) && <aside
            aria-label="Prévia dos passos gerados"
            className="min-w-0 space-y-4"
          >
            {error && (
              <div
                ref={alertRef}
                role="alert"
                tabIndex={-1}
                className="rounded-lg border border-[var(--error)]/50 bg-[var(--error)]/10 p-3.5 sm:p-4 text-sm text-[var(--text)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--error)]"
              >
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-4 h-4 mt-0.5 text-[var(--error)] shrink-0"
                    aria-hidden="true"
                  />
                  <div className="min-w-0 space-y-1">
                    <p className="font-semibold text-[var(--error)]">
                      Não foi possível gerar a prévia
                    </p>
                    <p className="text-xs sm:text-sm leading-relaxed break-words">{error}</p>
                  </div>
                </div>
              </div>
            )}

            {busy && (
              <div
                aria-live="polite"
                className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-4 space-y-3"
              >
                <div className="flex items-center gap-2 text-sm font-medium text-[var(--text)]">
                  <Loader2
                    className="w-4 h-4 animate-spin motion-reduce:animate-none text-[var(--primary)]"
                    aria-hidden="true"
                  />
                  <span>Validando campos e montando a prévia…</span>
                </div>
                <p className="text-xs text-[var(--text-muted)]">
                  A edição permanece bloqueada enquanto a prévia é preparada para evitar divergência
                  entre o formulário e os passos gerados.
                </p>
              </div>
            )}

            {!busy && preview && (
              <div className="rounded-lg border border-[var(--success)]/40 bg-[var(--surface-1)] p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
                  <div className="flex items-center gap-2 min-w-0">
                    <CheckCircle2
                      className="w-4 h-4 text-[var(--success)] shrink-0"
                      aria-hidden="true"
                    />
                    <h3
                      ref={previewHeadingRef}
                      tabIndex={-1}
                      className="text-sm sm:text-base font-semibold text-[var(--text)] focus:outline-none"
                    >
                      Confira antes de usar
                    </h3>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--text)]">
                      {preview.type === 'api' ? 'API GET' : 'WEB'}
                    </span>
                    <span className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
                      {preview.steps.length} {preview.steps.length === 1 ? 'passo' : 'passos'}
                    </span>
                    <span className="inline-flex items-center rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {preview.source.adapter}/v{preview.source.version}
                    </span>
                  </div>
                </div>

                {/* Structured Design Summary */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Resumo do design registrado na descrição
                  </p>
                  <pre className="whitespace-pre-wrap break-words rounded-md border border-[var(--border)] bg-[var(--surface-2)] p-3 font-sans text-xs sm:text-sm leading-relaxed text-[var(--text)]">
                    {preview.description}
                  </pre>
                </div>

                {/* Native Steps Preview */}
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                    Passos nativos gerados
                  </p>
                  <ol className="space-y-2 list-decimal pl-5 text-sm text-[var(--text)]">
                    {preview.steps.map((step, index) => {
                      const summary = summarizeStepParams(step);
                      const phase = stepPhaseBadge(step, preview.source.template);
                      return (
                        <li
                          key={`${step.type}-${index}`}
                          className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 marker:text-[var(--text-muted)] marker:font-mono"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="font-medium text-xs sm:text-sm text-[var(--text)]">
                              {step.label}
                            </span>
                            <div className="flex items-center gap-1.5">
                              {phase && (
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                    phase.tone === 'warning'
                                      ? 'bg-[var(--warning)]/15 text-[var(--warning)]'
                                      : 'bg-[var(--success)]/15 text-[var(--success)]'
                                  }`}
                                >
                                  {phase.text}
                                </span>
                              )}
                              <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                                {step.type}
                              </span>
                            </div>
                          </div>
                          {summary && (
                            <p className="mt-1 font-mono text-[11px] text-[var(--text-muted)] break-all">
                              {summary}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>

                {/* Explicit Replacement Confirmation */}
                {hasContent && (
                  <div className="rounded-md border border-[var(--warning)]/50 bg-[var(--warning)]/10 p-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--warning)]">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Este rascunho já possui passos no editor</span>
                    </div>
                    <label
                      htmlFor={fieldId('replace')}
                      className="flex items-start gap-2.5 text-xs sm:text-sm leading-snug text-[var(--text)] cursor-pointer"
                    >
                      <input
                        id={fieldId('replace')}
                        type="checkbox"
                        checked={replace}
                        onChange={(event) => setReplace(event.target.checked)}
                        className="mt-0.5 h-4 w-4 rounded border-[var(--border)] accent-[var(--primary)] cursor-pointer shrink-0 focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                      />
                      <span>
                        Substituir os passos e o design guiado atuais deste rascunho pelos da prévia
                      </span>
                    </label>
                  </div>
                )}

                {/* Apply Action */}
                <div className="space-y-2.5 pt-1">
                  <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                    Aplicar modifica apenas o editor. Use Salvar para registrar uma versão e
                    Executar quando o ambiente estiver preparado.
                  </p>
                  <button
                    type="button"
                    disabled={hasContent && !replace}
                    onClick={() => onApply(preview)}
                    className="inline-flex items-center justify-center gap-2 w-full rounded-md bg-[var(--primary)] hover:bg-[var(--primary-hover)] px-4 py-2.5 text-sm font-semibold text-white transition-colors duration-150 motion-reduce:transition-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-1)]"
                  >
                    <span>Usar passos no rascunho</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </aside>}
        </div>
      </div>
    </section>
  );
}
