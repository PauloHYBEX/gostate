import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { integrationsApi, projectsApi } from '../lib/api';
import { formatDate } from '../lib/utils';
import {
  Plus,
  Trash2,
  Loader2,
  Webhook,
  CheckCircle2,
  AlertCircle,
  Send,
  Play,
  XCircle,
  Zap,
  Bell,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Copy,
  Check,
  Pencil,
  FileText,
  List,
  Paperclip,
  Globe,
  FolderOpen,
  X,
  Mail,
  Eye,
  EyeOff,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import TechnicalDialog from '../components/TechnicalDialog';

function getErrorMessage(error: any): string {
  const data = error?.response?.data;
  if (!data) return error?.message || 'Erro inesperado';
  if (typeof data.error === 'string') return data.error;
  const fieldErrors = data?.details?.fieldErrors || data?.error?.fieldErrors;
  const formErrors = data?.details?.formErrors || data?.error?.formErrors;
  const messages: string[] = [];
  if (Array.isArray(formErrors)) {
    messages.push(...formErrors.filter((msg: any) => typeof msg === 'string' && msg.trim()));
  }
  if (fieldErrors && typeof fieldErrors === 'object') {
    Object.values(fieldErrors).forEach((value: any) => {
      if (Array.isArray(value)) {
        messages.push(...value.filter((msg: any) => typeof msg === 'string' && msg.trim()));
      }
    });
  }
  if (messages.length > 0) return messages.join(' ');
  return error?.message || 'Erro inesperado';
}

const TYPES = [
  {
    value: 'discord',
    label: 'Discord',
    tone: 'cyan' as const,
    urlPlaceholder: 'https://discord.com/api/webhooks/ID/TOKEN',
    docUrl: 'https://support.discord.com/hc/en-us/articles/228383668',
    steps: [
      'Abra o Discord e vá até o canal desejado.',
      'Clique em "Editar Canal" → "Integrações" → "Webhooks".',
      'Clique em "Criar Webhook", defina nome e avatar.',
      'Copie a "URL do Webhook" gerada.',
      'Cole a URL no campo abaixo e defina os eventos a notificar.',
    ],
  },
  {
    value: 'slack',
    label: 'Slack',
    tone: 'emerald' as const,
    urlPlaceholder: 'https://hooks.slack.com/services/T.../B.../...',
    docUrl: 'https://api.slack.com/messaging/webhooks',
    steps: [
      'Acesse api.slack.com/apps e clique em "Create New App".',
      'Escolha "From scratch", dê um nome e selecione o workspace.',
      'Em "Features", ative "Incoming Webhooks".',
      'Clique em "Add New Webhook to Workspace" e selecione o canal.',
      'Copie a "Webhook URL" gerada e cole no campo abaixo.',
    ],
  },
  {
    value: 'mattermost',
    label: 'Mattermost',
    tone: 'cyan' as const,
    urlPlaceholder: 'https://mattermost.empresa.com/hooks/TOKEN',
    docUrl: 'https://docs.mattermost.com/developer/webhooks-incoming.html',
    steps: [
      'No Mattermost, vá em Menu → Integrações → Incoming Webhooks.',
      'Clique em "Add Incoming Webhook" e selecione o canal.',
      'Defina um título e salve.',
      'Copie a URL gerada e cole no campo abaixo.',
    ],
  },
  {
    value: 'teams',
    label: 'Microsoft Teams',
    tone: 'cyan' as const,
    urlPlaceholder: 'https://outlook.office.com/webhook/...',
    docUrl: 'https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/add-incoming-webhook',
    steps: [
      'No Teams, vá até o canal onde quer receber notificações.',
      'Clique em "..." → "Conectores".',
      'Pesquise por "Incoming Webhook" e clique em "Configurar".',
      'Defina um nome e opcionalmente uma imagem.',
      'Copie a URL gerada e cole no campo abaixo.',
    ],
  },
  {
    value: 'telegram',
    label: 'Telegram',
    tone: 'cyan' as const,
    urlPlaceholder: 'https://api.telegram.org/botTOKEN/sendMessage?chat_id=ID',
    docUrl: 'https://core.telegram.org/bots/api',
    steps: [
      'Abra o Telegram e converse com @BotFather.',
      'Use o comando /newbot e siga as instruções para criar seu bot.',
      'Copie o token do bot gerado.',
      'Adicione o bot ao grupo/canal desejado e obtenha o chat_id.',
      'Monte a URL: https://api.telegram.org/botSEU_TOKEN/sendMessage?chat_id=SEU_CHAT_ID',
    ],
  },
  {
    value: 'pagerduty',
    label: 'PagerDuty',
    tone: 'emerald' as const,
    urlPlaceholder: 'https://events.pagerduty.com/v2/enqueue',
    docUrl: 'https://developer.pagerduty.com/docs/ZG9jOjExMDI5NTgw-send-an-alert-event',
    steps: [
      'No PagerDuty, vá em "Services" → "Service Directory".',
      'Selecione ou crie um serviço, depois vá em "Integrations".',
      'Adicione uma integração do tipo "Events API v2".',
      'Copie a "Integration Key" gerada.',
      'Use a URL: https://events.pagerduty.com/v2/enqueue',
    ],
  },
  {
    value: 'opsgenie',
    label: 'Opsgenie',
    tone: 'amber' as const,
    urlPlaceholder: 'https://api.opsgenie.com/v2/alerts',
    docUrl: 'https://docs.opsgenie.com/docs/alert-api',
    steps: [
      'No Opsgenie, acesse Settings → API key management.',
      'Crie ou copie uma API key existente.',
      'Use a URL: https://api.opsgenie.com/v2/alerts',
      'Adicione o header Authorization: GenieKey SEU_TOKEN via webhook genérico, ou configure diretamente.',
    ],
  },
  {
    value: 'datadog',
    label: 'Datadog',
    tone: 'emerald' as const,
    urlPlaceholder: 'https://api.datadoghq.com/api/v1/events',
    docUrl: 'https://docs.datadoghq.com/api/latest/events/',
    steps: [
      'No Datadog, acesse Organization Settings → API Keys.',
      'Crie uma nova API key.',
      'Use a URL: https://api.datadoghq.com/api/v1/events?api_key=SEU_TOKEN',
      'Cole a URL completa com a API key no campo abaixo.',
    ],
  },
  {
    value: 'grafana',
    label: 'Grafana',
    tone: 'amber' as const,
    urlPlaceholder: 'https://grafana.empresa.com/api/alerts/webhook',
    docUrl: 'https://grafana.com/docs/grafana/latest/alerting/manage-notifications/webhook-notifier/',
    steps: [
      'No Grafana, acesse Alerting → Notification channels.',
      'Crie um novo canal do tipo "Webhook".',
      'Configure a URL de callback do seu Grafana.',
      'Copie a URL do webhook e cole no campo abaixo.',
    ],
  },
  {
    value: 'linear',
    label: 'Linear',
    tone: 'cyan' as const,
    urlPlaceholder: '',
    docUrl: 'https://linear.app/docs/webhooks',
    steps: [
      'No Linear, acesse Settings → API → Personal API keys.',
      'Crie uma nova API key.',
      'O goState criará issues automaticamente quando testes falharem.',
      'Defina o Team ID e o label no campo de configuração.',
    ],
  },
  {
    value: 'webhook',
    label: 'Webhook Genérico',
    tone: 'neutral' as const,
    urlPlaceholder: 'https://seu-servidor.com/webhook',
    docUrl: '',
    steps: [
      'Configure um endpoint HTTP POST no seu servidor.',
      'O goState enviará um JSON com: event, execution_id, status, title, project, duration_ms, timestamp.',
      'Campos opcionais: environment, browsers, agent, retry_count, flaky, error_summary, report, steps, artifacts.',
      'Responda com status 2xx para confirmar recebimento.',
      'Cole a URL do seu endpoint no campo abaixo.',
    ],
  },
  {
    value: 'smtp',
    label: 'E-mail (SMTP)',
    tone: 'amber' as const,
    urlPlaceholder: '',
    docUrl: '',
    steps: [
      'Informe o host SMTP do seu provedor (ex: smtp.gmail.com, smtp.sendgrid.net).',
      'Use a porta 587 (TLS) ou 465 (SSL). Para Gmail, use 587 com TLS.',
      'Para Gmail: ative "Acesso a app menos seguro" ou use uma Senha de App.',
      'Preencha o e-mail remetente (from) e destinatário(s) (to).',
      'Os e-mails serão enviados em HTML com detalhes da execução.',
    ],
  },
];

const EVENT_GROUPS = [
  {
    group: 'Execução',
    events: [
      { value: 'execution.passed', label: 'Passou', icon: CheckCircle2, tone: 'emerald' as const },
      { value: 'execution.failed', label: 'Falhou', icon: XCircle, tone: 'crimson' as const },
      { value: 'execution.error', label: 'Erro', icon: AlertCircle, tone: 'amber' as const },
      { value: 'execution.started', label: 'Iniciada', icon: Play, tone: 'cyan' as const },
      { value: 'execution.queued', label: 'Na fila', icon: Zap, tone: 'neutral' as const },
      { value: 'execution.retried', label: 'Retry', icon: Play, tone: 'cyan' as const },
      { value: 'execution.flaky', label: 'Flaky', icon: AlertCircle, tone: 'amber' as const },
    ],
  },
  {
    group: 'Plano de Testes',
    events: [
      { value: 'plan.started', label: 'Plano iniciado', icon: Play, tone: 'cyan' as const },
      { value: 'plan.finished', label: 'Plano concluído', icon: CheckCircle2, tone: 'emerald' as const },
    ],
  },
  {
    group: 'Agendamentos',
    events: [{ value: 'schedule.triggered', label: 'Agendamento disparado', icon: Bell, tone: 'amber' as const }],
  },
];

const EVENTS = EVENT_GROUPS.flatMap((g) => g.events);

function CopyBtn({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="p-1 rounded transition-colors flex-shrink-0 cursor-pointer"
      style={{ color: copied ? 'var(--emerald)' : 'var(--muted)' }}
      onClick={() => {
        navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }}
    >
      {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
    </button>
  );
}

const INCLUDE_FLAGS_OPTIONS = [
  { key: 'detailed_report', icon: FileText, label: 'Relatório detalhado', description: 'Total de steps, passaram/falharam e taxa de sucesso' },
  { key: 'steps', icon: List, label: 'Lista de steps', description: 'Cada step com status, duração e erro' },
  { key: 'error_summary', icon: AlertCircle, label: 'Resumo do erro', description: 'Mensagem do primeiro step falho ou erro' },
  { key: 'environment_info', icon: Globe, label: 'Info de ambiente', description: 'Nome do ambiente de variáveis usado' },
  { key: 'browser_info', icon: Eye, label: 'Info de browser', description: 'Qual(is) browser(s) foram usados' },
  { key: 'retry_info', icon: Play, label: 'Info de retry', description: 'Número de tentativas automáticas' },
  { key: 'flaky_detection', icon: Zap, label: 'Detecção de flaky', description: 'Indica se a execução alternou entre pass/fail' },
  { key: 'artifacts', icon: Paperclip, label: 'Artefatos', description: 'Links dos arquivos gerados (vídeos, screenshots)' },
];

const EMPTY_FLAGS = {
  detailed_report: false,
  steps: false,
  artifacts: false,
  environment_info: false,
  browser_info: false,
  error_summary: false,
  retry_info: false,
  flaky_detection: false,
};
const EMPTY_SMTP = { host: '', port: 587, secure: false, user: '', pass: '', from: '', to: '', subject_prefix: '[goState]' };
const EMPTY_FORM = {
  type: 'discord',
  label: '',
  webhook_url: '',
  events: ['execution.failed'] as string[],
  enabled: true,
  project_id: '' as string | null,
  include_flags: EMPTY_FLAGS,
  smtp_config: { ...EMPTY_SMTP },
};

export default function IntegrationsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const [showForm, setShowForm] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const [filterProjectId, setFilterProjectId] = useState<string>('');
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<{ id: string; ok: boolean } | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editForm, setEditForm] = useState<any>(null);
  const [form, setForm] = useState<typeof EMPTY_FORM>({ ...EMPTY_FORM });
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [showEditSmtpPass, setShowEditSmtpPass] = useState(false);

  const { data: projectsData } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.list() });
  const projects: any[] = projectsData?.data?.projects || [];

  const { data, isLoading } = useQuery({
    queryKey: ['integrations', filterProjectId],
    queryFn: () => integrationsApi.list(filterProjectId || undefined),
  });
  const integrations: any[] = data?.data?.integrations || [];

  const create = useMutation({
    mutationFn: () =>
      integrationsApi.create({
        ...form,
        project_id: form.project_id || null,
        smtp_config: form.type === 'smtp' ? form.smtp_config : undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      setShowForm(false);
      setShowGuide(false);
      setForm({ ...EMPTY_FORM });
      toast.success('Integração criada com sucesso');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const update = useMutation({
    mutationFn: ({ id, data: payload }: { id: string; data: any }) => integrationsApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      setEditingId(null);
      setEditForm(null);
      toast.success('Integração atualizada');
    },
    onError: (error) => toast.error(getErrorMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (id: string) => integrationsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['integrations'] });
      toast.success('Integração removida');
    },
    onError: () => toast.error('Erro ao remover integração'),
  });

  const testIntegration = async (id: string) => {
    setTestingId(id);
    setTestResult(null);
    try {
      const res = await integrationsApi.test(id);
      setTestResult({ id, ok: res.data.ok });
      if (res.data.ok) toast.success('Webhook enviado com sucesso!');
      else toast.error('Falha ao enviar webhook');
    } catch {
      setTestResult({ id, ok: false });
      toast.error('Erro ao testar integração');
    } finally {
      setTestingId(null);
      setTimeout(() => setTestResult(null), 4000);
    }
  };

  const startEdit = (intg: any) => {
    setEditingId(intg.id);
    setEditForm({
      label: intg.label,
      webhook_url: intg.webhook_url || '',
      events: Array.isArray(intg.events) ? intg.events : [],
      enabled: !!intg.enabled,
      project_id: intg.project_id || '',
      include_flags: { ...EMPTY_FLAGS, ...(intg.include_flags || {}) },
      smtp_config: { ...EMPTY_SMTP, ...(intg.smtp_config || {}) },
    });
  };

  const toggleEvent = (event: string) => {
    setForm((f) => ({
      ...f,
      events: f.events.includes(event) ? f.events.filter((e) => e !== event) : [...f.events, event],
    }));
  };

  const toggleEditEvent = (event: string) => {
    setEditForm((f: any) => ({
      ...f,
      events: f.events.includes(event) ? f.events.filter((e: string) => e !== event) : [...f.events, event],
    }));
  };

  const typeInfo = (type: string) => TYPES.find((t) => t.value === type) || TYPES[TYPES.length - 1];
  const selectedType = typeInfo(form.type);
  const editIntg = editingId ? integrations.find((i) => i.id === editingId) : null;

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Análise & DevOps · Webhooks</span>
          <h1>Integrações</h1>
          <p className="prose-copy text-sm mt-1" style={{ color: 'var(--muted-2)' }}>
            Notificações para Discord, Slack, Teams, Telegram, PagerDuty, Mattermost, Opsgenie, Datadog, Grafana, Linear e SMTP.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <FolderOpen className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 pointer-events-none" style={{ color: 'var(--muted)' }} />
            <select className="input pl-8 pr-8 text-xs h-9" value={filterProjectId} onChange={(e) => setFilterProjectId(e.target.value)}>
              <option value="">Todos os projetos</option>
              {projects.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => {
              setShowForm((v) => !v);
              setShowGuide(false);
            }}
          >
            <Plus className="w-4 h-4" /> Nova Integração
          </button>
        </div>
      </header>

      {showForm && (
        <div className="oc-pane p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="font-mono text-xs font-semibold uppercase tracking-wider">Nova Integração</h2>
            <button
              type="button"
              className="btn-ghost p-1"
              onClick={() => {
                setShowForm(false);
                setShowGuide(false);
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-2">Tipo *</label>
            <div className="flex flex-wrap gap-2">
              {TYPES.map((t) => {
                const active = form.type === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => {
                      setForm((f) => ({ ...f, type: t.value }));
                      setShowGuide(false);
                    }}
                    className="font-mono text-xs px-3 py-1.5 rounded-[4px] border font-semibold transition-colors cursor-pointer"
                    style={
                      active
                        ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                        : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                    }
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="rounded-[4px] border overflow-hidden" style={{ borderColor: 'var(--hair)' }}>
            <button
              type="button"
              className="w-full flex items-center justify-between px-4 py-2.5 font-mono text-xs font-semibold transition-colors cursor-pointer"
              style={{ background: 'var(--deep)', color: 'var(--ink)' }}
              onClick={() => setShowGuide((v) => !v)}
            >
              <span className="flex items-center gap-2">
                <Zap className="w-3.5 h-3.5" style={{ color: 'var(--cyan)' }} />
                Como obter a URL do {selectedType.label}
              </span>
              {showGuide ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showGuide && (
              <div className="px-4 py-3 space-y-2 border-t border-[var(--hair)]">
                {selectedType.docUrl && (
                  <a href={selectedType.docUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-mono text-xs hover:underline" style={{ color: 'var(--cyan)' }}>
                    <ExternalLink className="w-3 h-3" /> Documentação oficial do {selectedType.label}
                  </a>
                )}
                {selectedType.steps.map((step, i) => (
                  <div key={i} className="flex items-start gap-2.5">
                    <span className="oc-role-badge mt-0.5 tabular-nums">{i + 1}</span>
                    <p className="prose-copy text-xs">{step}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">Rótulo *</label>
              <input className="input" placeholder="Ex: #alerts-ci, Equipe QA" value={form.label} onChange={(e) => setForm((f) => ({ ...f, label: e.target.value }))} />
            </div>
            {form.type !== 'smtp' && (
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">
                  {form.type === 'telegram' ? 'URL da API do Bot *' : 'Webhook URL *'}
                </label>
                <div className="relative">
                  <input className="input pr-8" placeholder={selectedType.urlPlaceholder} value={form.webhook_url} onChange={(e) => setForm((f) => ({ ...f, webhook_url: e.target.value }))} />
                  {form.webhook_url && (
                    <div className="absolute right-2 top-1/2 -translate-y-1/2">
                      <CopyBtn text={form.webhook_url} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {form.type === 'smtp' && (
            <div className="rounded-[4px] border p-4 space-y-3" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
              <p className="font-mono text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--amber)' }}>
                <Mail className="w-3.5 h-3.5" /> Configuração SMTP
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="block font-mono text-[11px] mb-1">Host *</label>
                  <input className="input text-xs" placeholder="smtp.gmail.com" value={form.smtp_config.host} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, host: e.target.value } }))} />
                </div>
                <div>
                  <label className="block font-mono text-[11px] mb-1">Porta</label>
                  <input className="input text-xs" type="number" value={form.smtp_config.port} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, port: Number(e.target.value) } }))} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[11px] mb-1">Usuário *</label>
                  <input className="input text-xs" placeholder="seu@email.com" value={form.smtp_config.user} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, user: e.target.value } }))} />
                </div>
                <div>
                  <label className="block font-mono text-[11px] mb-1">Senha *</label>
                  <div className="relative">
                    <input className="input text-xs pr-8" type={showSmtpPass ? 'text' : 'password'} value={form.smtp_config.pass} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, pass: e.target.value } }))} />
                    <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setShowSmtpPass((v) => !v)}>
                      {showSmtpPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[11px] mb-1">Remetente (from) *</label>
                  <input className="input text-xs" placeholder="goState <alerts@empresa.com>" value={form.smtp_config.from} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, from: e.target.value } }))} />
                </div>
                <div>
                  <label className="block font-mono text-[11px] mb-1">Destinatário(s) (to) *</label>
                  <input className="input text-xs" placeholder="qa@empresa.com" value={form.smtp_config.to} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, to: e.target.value } }))} />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <div>
                  <label className="block font-mono text-[11px] mb-1">Prefixo do assunto</label>
                  <input className="input text-xs" value={form.smtp_config.subject_prefix} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, subject_prefix: e.target.value } }))} />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" className="accent-[#dc2626]" checked={form.smtp_config.secure} onChange={(e) => setForm((f) => ({ ...f, smtp_config: { ...f.smtp_config, secure: e.target.checked } }))} />
                    <span className="font-mono text-xs">SSL (porta 465)</span>
                  </label>
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">Escopo do projeto</label>
            <select className="input text-sm" value={form.project_id || ''} onChange={(e) => setForm((f) => ({ ...f, project_id: e.target.value || null }))}>
              <option value="">Global — todos os projetos</option>
              {projects.map((p: any) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-2">O que incluir na notificação</label>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2">
              {INCLUDE_FLAGS_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = form.include_flags[opt.key as keyof typeof EMPTY_FLAGS];
                return (
                  <label
                    key={opt.key}
                    className="flex items-start gap-2.5 p-2.5 rounded-[4px] border cursor-pointer transition-colors min-h-[68px]"
                    style={
                      active
                        ? { borderColor: 'var(--cyan)', background: 'color-mix(in srgb, var(--cyan) 8%, var(--pane-solid))' }
                        : { borderColor: 'var(--hair)', background: 'var(--deep)' }
                    }
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-[#dc2626]"
                      checked={active}
                      onChange={() => setForm((f) => ({ ...f, include_flags: { ...f.include_flags, [opt.key]: !active } }))}
                    />
                    <Icon className="w-4 h-4 mt-0.5 shrink-0" style={{ color: active ? 'var(--cyan)' : 'var(--muted)' }} />
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold">{opt.label}</p>
                      <p className="prose-copy text-[11px] mt-0.5" style={{ color: 'var(--muted-2)' }}>
                        {opt.description}
                      </p>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-2">Eventos a notificar</label>
            <div className="space-y-3">
              {EVENT_GROUPS.map((group) => (
                <div key={group.group}>
                  <p className="font-mono text-[10px] uppercase tracking-wider mb-1.5" style={{ color: 'var(--muted)' }}>
                    {group.group}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {group.events.map((ev) => {
                      const Icon = ev.icon;
                      const active = form.events.includes(ev.value);
                      return (
                        <button
                          key={ev.value}
                          type="button"
                          onClick={() => toggleEvent(ev.value)}
                          className="flex items-center gap-1.5 font-mono text-xs px-2.5 py-1.5 rounded-[4px] border font-medium transition-colors cursor-pointer"
                          style={
                            active
                              ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                              : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                          }
                        >
                          <Icon className="w-3.5 h-3.5" />
                          {ev.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              className="btn-primary"
              disabled={
                !form.label ||
                (form.type !== 'smtp' && !form.webhook_url) ||
                (form.type === 'smtp' && (!form.smtp_config.host || !form.smtp_config.user || !form.smtp_config.pass || !form.smtp_config.from || !form.smtp_config.to)) ||
                form.events.length === 0 ||
                create.isPending
              }
              onClick={() => create.mutate()}
            >
              {create.isPending && <Loader2 className="w-3 h-3 animate-spin" />} Criar Integração
            </button>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => {
                setShowForm(false);
                setShowGuide(false);
              }}
            >
              Cancelar
            </button>
          </div>
          {create.isError && <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>{getErrorMessage(create.error)}</p>}
        </div>
      )}

      {isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : integrations.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <Webhook className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhuma integração configurada</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Configure notificações para Discord, Slack, Teams, Telegram ou qualquer webhook.
          </p>
        </div>
      ) : (
        <div className="oc-mosaic grid-cols-1 md:grid-cols-2 xl:grid-cols-3 rounded-[6px] overflow-hidden border border-[var(--hair)] cv-auto">
          {integrations.map((intg) => {
            const info = typeInfo(intg.type);
            const events: string[] = Array.isArray(intg.events) ? intg.events : [];
            const flags = intg.include_flags || {};
            const activeFlags = INCLUDE_FLAGS_OPTIONS.filter((o) => flags[o.key]);
            const intgProject = projects.find((p: any) => p.id === intg.project_id);

            return (
              <article key={intg.id} className="oc-mosaic-cell p-4 flex flex-col gap-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="section-icon">
                      <Webhook className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="oc-role-badge" data-tone={info.tone}>
                          {info.label}
                        </span>
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ background: intg.enabled ? 'var(--emerald)' : 'var(--muted)' }}
                          title={intg.enabled ? 'Ativo' : 'Inativo'}
                        />
                      </div>
                      <h2 className="font-mono text-sm font-bold truncate mt-1">{intg.label}</h2>
                    </div>
                  </div>
                  <div className="flex items-center gap-0.5 shrink-0">
                    <button type="button" className="btn-ghost p-1.5" title="Editar" onClick={() => startEdit(intg)}>
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-1.5 hover:text-[var(--brand)]"
                      title="Remover"
                      onClick={() => {
                        if (confirm('Remover integração?')) remove.mutate(intg.id);
                      }}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {intg.webhook_url && (
                  <p className="font-mono text-[11px] truncate px-2.5 py-1.5 rounded-[4px] border border-[var(--hair)] bg-[var(--deep)]" style={{ color: 'var(--muted-2)' }} title={intg.webhook_url}>
                    {intg.webhook_url}
                  </p>
                )}

                <div className="flex flex-wrap gap-1">
                  <span className="oc-role-badge">
                    {intgProject ? intgProject.name : 'Global'}
                  </span>
                  {activeFlags.slice(0, 3).map((f) => (
                    <span key={f.key} className="oc-role-badge" data-tone="cyan">
                      {f.label}
                    </span>
                  ))}
                  {events.map((ev) => {
                    const evInfo = EVENTS.find((e) => e.value === ev);
                    return (
                      <span key={ev} className="oc-role-badge" data-tone={evInfo?.tone || 'neutral'}>
                        {evInfo?.label || ev}
                      </span>
                    );
                  })}
                </div>

                <div className="mt-auto pt-2.5 border-t border-[var(--hair)] flex items-center justify-between font-mono text-[11px]">
                  <span className="tabular-nums" style={{ color: 'var(--muted)' }}>
                    {formatDate(intg.created_at)}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary min-h-7 px-2.5 py-1 text-[11px]"
                    disabled={testingId === intg.id}
                    onClick={() => testIntegration(intg.id)}
                  >
                    {testingId === intg.id ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : testResult && testResult.id === intg.id ? (
                      testResult.ok ? (
                        <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--emerald)' }} />
                      ) : (
                        <AlertCircle className="w-3 h-3" style={{ color: 'var(--brand)' }} />
                      )
                    ) : (
                      <Send className="w-3 h-3" />
                    )}
                    <span>{testResult && testResult.id === intg.id ? (testResult.ok ? 'Enviado' : 'Falhou') : 'Testar'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {editIntg && editForm && (
        <TechnicalDialog
          open
          onClose={() => setEditingId(null)}
          eyebrow={typeInfo(editIntg.type).label}
          title={`Editar: ${editIntg.label}`}
          size="lg"
          footer={
            <>
              <button type="button" className="btn-secondary" onClick={() => setEditingId(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-primary"
                disabled={update.isPending || !editForm.label || editForm.events.length === 0}
                onClick={() =>
                  update.mutate({
                    id: editIntg.id,
                    data: {
                      ...editForm,
                      project_id: editForm.project_id || null,
                      smtp_config: editIntg.type === 'smtp' ? editForm.smtp_config : undefined,
                    },
                  })
                }
              >
                {update.isPending && <Loader2 className="w-3 h-3 animate-spin" />} Salvar
              </button>
            </>
          }
        >
          <div className="p-5 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">Rótulo</label>
                <input className="input text-sm" value={editForm.label} onChange={(e) => setEditForm((f: any) => ({ ...f, label: e.target.value }))} />
              </div>
              {editIntg.type !== 'smtp' && (
                <div>
                  <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">Webhook URL</label>
                  <input className="input text-sm" value={editForm.webhook_url} onChange={(e) => setEditForm((f: any) => ({ ...f, webhook_url: e.target.value }))} />
                </div>
              )}
            </div>

            {editIntg.type === 'smtp' && editForm.smtp_config && (
              <div className="rounded-[4px] border p-4 space-y-3" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
                <p className="font-mono text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--amber)' }}>
                  <Mail className="w-3.5 h-3.5" /> Configuração SMTP
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-mono text-[11px] mb-1">Host</label>
                    <input className="input text-xs" value={editForm.smtp_config.host || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, host: e.target.value } }))} />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] mb-1">Porta</label>
                    <input className="input text-xs" type="number" value={editForm.smtp_config.port || 587} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, port: Number(e.target.value) } }))} />
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] mb-1">Usuário</label>
                    <input className="input text-xs" value={editForm.smtp_config.user || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, user: e.target.value } }))} />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] mb-1">Senha</label>
                    <div className="relative">
                      <input className="input text-xs pr-8" type={showEditSmtpPass ? 'text' : 'password'} value={editForm.smtp_config.pass || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, pass: e.target.value } }))} />
                      <button type="button" className="absolute right-2 top-1/2 -translate-y-1/2" onClick={() => setShowEditSmtpPass((v) => !v)}>
                        {showEditSmtpPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-mono text-[11px] mb-1">Remetente (from)</label>
                    <input className="input text-xs" value={editForm.smtp_config.from || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, from: e.target.value } }))} />
                  </div>
                  <div>
                    <label className="block font-mono text-[11px] mb-1">Destinatário(s) (to)</label>
                    <input className="input text-xs" value={editForm.smtp_config.to || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, smtp_config: { ...f.smtp_config, to: e.target.value } }))} />
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1">Projeto</label>
              <select className="input text-sm" value={editForm.project_id || ''} onChange={(e) => setEditForm((f: any) => ({ ...f, project_id: e.target.value || null }))}>
                <option value="">Global</option>
                {projects.map((p: any) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-2">Eventos a notificar</label>
              <div className="flex flex-wrap gap-1.5">
                {EVENTS.map((ev) => {
                  const Icon = ev.icon;
                  const active = editForm.events.includes(ev.value);
                  return (
                    <button
                      key={ev.value}
                      type="button"
                      onClick={() => toggleEditEvent(ev.value)}
                      className="flex items-center gap-1.5 font-mono text-xs px-2.5 py-1.5 rounded-[4px] border font-medium transition-colors cursor-pointer"
                      style={
                        active
                          ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                          : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                      }
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {ev.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-2">Incluir na notificação</label>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {INCLUDE_FLAGS_OPTIONS.map((opt) => {
                  const active = editForm.include_flags[opt.key as keyof typeof EMPTY_FLAGS];
                  return (
                    <label
                      key={opt.key}
                      className="flex items-start gap-2 p-2 rounded-[4px] border cursor-pointer"
                      style={{ borderColor: active ? 'var(--cyan)' : 'var(--hair)', background: 'var(--deep)' }}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 accent-[#dc2626]"
                        checked={!!active}
                        onChange={() => setEditForm((f: any) => ({ ...f, include_flags: { ...f.include_flags, [opt.key]: !active } }))}
                      />
                      <span className="font-mono text-xs">{opt.label}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </TechnicalDialog>
      )}
    </div>
  );
}
