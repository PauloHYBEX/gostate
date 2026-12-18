import {
  AlertCircle,
  Bell,
  CheckCircle2,
  Eye,
  FileText,
  Globe,
  List,
  Paperclip,
  Play,
  XCircle,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { extractApiError } from '@shared/formatters';

export type IntegrationTone = 'cyan' | 'emerald' | 'amber' | 'crimson' | 'neutral';

export interface IntegrationTypeDef {
  value: string;
  label: string;
  tone: IntegrationTone;
  urlPlaceholder: string;
  docUrl: string;
  steps: string[];
}

export interface IntegrationEventDef {
  value: string;
  label: string;
  icon: LucideIcon;
  tone: IntegrationTone;
}

export interface IncludeFlags {
  detailed_report: boolean;
  steps: boolean;
  artifacts: boolean;
  environment_info: boolean;
  browser_info: boolean;
  error_summary: boolean;
  retry_info: boolean;
  flaky_detection: boolean;
}

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  from: string;
  to: string;
  subject_prefix: string;
}

export interface IntegrationFormValues {
  type: string;
  label: string;
  webhook_url: string;
  events: string[];
  enabled: boolean;
  project_id: string | null;
  include_flags: IncludeFlags;
  smtp_config: SmtpConfig;
}

export interface IntegrationRecord {
  id: string;
  type: string;
  label: string;
  webhook_url?: string | null;
  events: string[];
  enabled: boolean | number;
  project_id?: string | null;
  include_flags?: Partial<IncludeFlags> | null;
  smtp_config?: Partial<SmtpConfig> | null;
  created_at?: string;
}

export const INTEGRATION_TYPES: IntegrationTypeDef[] = [
  {
    value: 'discord',
    label: 'Discord',
    tone: 'cyan',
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
    tone: 'emerald',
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
    tone: 'cyan',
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
    tone: 'cyan',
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
    tone: 'cyan',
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
    tone: 'emerald',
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
    tone: 'amber',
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
    tone: 'emerald',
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
    tone: 'amber',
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
    tone: 'cyan',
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
    tone: 'neutral',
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
    tone: 'amber',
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

export const EVENT_GROUPS: Array<{ group: string; events: IntegrationEventDef[] }> = [
  {
    group: 'Execução',
    events: [
      { value: 'execution.passed', label: 'Passou', icon: CheckCircle2, tone: 'emerald' },
      { value: 'execution.failed', label: 'Falhou', icon: XCircle, tone: 'crimson' },
      { value: 'execution.error', label: 'Erro', icon: AlertCircle, tone: 'amber' },
      { value: 'execution.started', label: 'Iniciada', icon: Play, tone: 'cyan' },
      { value: 'execution.queued', label: 'Na fila', icon: Zap, tone: 'neutral' },
      { value: 'execution.retried', label: 'Nova tentativa', icon: Play, tone: 'cyan' },
      { value: 'execution.flaky', label: 'Instável', icon: AlertCircle, tone: 'amber' },
    ],
  },
  {
    group: 'Plano de Testes',
    events: [
      { value: 'plan.started', label: 'Plano iniciado', icon: Play, tone: 'cyan' },
      { value: 'plan.finished', label: 'Plano concluído', icon: CheckCircle2, tone: 'emerald' },
    ],
  },
  {
    group: 'Agendamentos',
    events: [{ value: 'schedule.triggered', label: 'Agendamento disparado', icon: Bell, tone: 'amber' }],
  },
];

export const INTEGRATION_EVENTS: IntegrationEventDef[] = EVENT_GROUPS.flatMap((g) => g.events);

export const INCLUDE_FLAGS_OPTIONS: Array<{
  key: keyof IncludeFlags;
  icon: LucideIcon;
  label: string;
  description: string;
}> = [
  { key: 'detailed_report', icon: FileText, label: 'Relatório detalhado', description: 'Total de passos, passaram/falharam e taxa de sucesso' },
  { key: 'steps', icon: List, label: 'Lista de passos', description: 'Cada passo com status, duração e erro' },
  { key: 'error_summary', icon: AlertCircle, label: 'Resumo do erro', description: 'Mensagem do primeiro passo falho ou erro' },
  { key: 'environment_info', icon: Globe, label: 'Info de ambiente', description: 'Nome do ambiente de variáveis usado' },
  { key: 'browser_info', icon: Eye, label: 'Info de navegador', description: 'Qual(is) navegador(es) foram usados' },
  { key: 'retry_info', icon: Play, label: 'Info de repetição', description: 'Número de tentativas automáticas' },
  { key: 'flaky_detection', icon: Zap, label: 'Detecção de instabilidade', description: 'Indica se a execução alternou entre pass/fail' },
  { key: 'artifacts', icon: Paperclip, label: 'Artefatos', description: 'Links dos arquivos gerados (vídeos, capturas)' },
];

export const EMPTY_FLAGS: IncludeFlags = {
  detailed_report: false,
  steps: false,
  artifacts: false,
  environment_info: false,
  browser_info: false,
  error_summary: false,
  retry_info: false,
  flaky_detection: false,
};

export const EMPTY_SMTP: SmtpConfig = {
  host: '',
  port: 587,
  secure: false,
  user: '',
  pass: '',
  from: '',
  to: '',
  subject_prefix: '[goState]',
};

export const EMPTY_FORM: IntegrationFormValues = {
  type: 'discord',
  label: '',
  webhook_url: '',
  events: ['execution.failed'],
  enabled: true,
  project_id: '',
  include_flags: { ...EMPTY_FLAGS },
  smtp_config: { ...EMPTY_SMTP },
};

export function getIntegrationTypeInfo(type: string): IntegrationTypeDef {
  return INTEGRATION_TYPES.find((t) => t.value === type) || INTEGRATION_TYPES[INTEGRATION_TYPES.length - 1];
}

interface ValidationErrorData {
  response?: {
    data?: {
      details?: { fieldErrors?: Record<string, unknown>; formErrors?: unknown[] };
      error?: unknown;
    };
  };
}

export function getIntegrationErrorMessage(error: unknown): string {
  const errObj = error as ValidationErrorData | undefined;
  const details = errObj?.response?.data?.details;
  const messages: string[] = [];
  if (Array.isArray(details?.formErrors)) {
    messages.push(...details.formErrors.filter((m): m is string => typeof m === 'string' && m.trim().length > 0));
  }
  if (details?.fieldErrors && typeof details.fieldErrors === 'object') {
    Object.values(details.fieldErrors).forEach((val) => {
      if (Array.isArray(val)) {
        messages.push(...val.filter((m): m is string => typeof m === 'string' && m.trim().length > 0));
      }
    });
  }
  if (messages.length > 0) return messages.join(' ');
  return extractApiError(error, 'Erro inesperado');
}
