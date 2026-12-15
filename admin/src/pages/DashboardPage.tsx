import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  Users,
  Database,
  HardDrive,
  RefreshCw,
  FolderSync,
  Settings,
  ScrollText,
  Layers,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  Clock,
  ArrowRight,
  Cpu,
  Gauge,
  ShieldAlert,
  Box,
  Sparkles,
} from 'lucide-react';
import { adminApi, qaHubApi, healthApi, AdminOverview, LoadBalancingStrategy } from '../api';
import { useSocketConnected, useThrottledQueryInvalidation } from '../lib/socket';
import { ToastBanner, ToastState } from '../components/Toast';

const LB_LABELS: Record<LoadBalancingStrategy, string> = {
  weighted_least_loaded: 'Menor carga ponderada',
  round_robin: 'Round-robin (rodízio)',
  resource_aware: 'Sensível a CPU/RAM',
};

function formatBytes(bytes: number | undefined | null): string {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(d: string | null | undefined): string {
  if (!d) return 'Nunca';
  const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(normalized));
  } catch {
    return d;
  }
}

function formatUptime(sec: number | undefined): string {
  if (sec === undefined) return '—';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return `${h}h ${m}m`;
}

export default function DashboardPage() {
  const qc = useQueryClient();
  const socketConnected = useSocketConnected();
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  };

  const {
    data: overviewRes,
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => adminApi.getOverview(),
  });

  const { data: healthRes } = useQuery({
    queryKey: ['admin-health'],
    queryFn: () => healthApi.get(),
  });

  useThrottledQueryInvalidation(
    [
      'agent:online',
      'agent:offline',
      'agent:capacity',
      'batch:update',
      'pulse:update',
      'container:update',
      'ephemeral:update',
    ],
    [['admin-overview'], ['admin-health']],
    800
  );

  const syncQa = useMutation({
    mutationFn: () => qaHubApi.sync(),
    onSuccess: (res) => {
      const d = res.data;
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(
        `QA Hub sincronizado: ${d.specs} specs, ${d.sprints} sprints, ${d.runs} resultados e ${d.evidences} evidências.`
      );
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Falha ao sincronizar pasta QA.', 'error');
    },
  });

  const overview: AdminOverview | undefined = overviewRes?.data;
  const health = healthRes?.data;

  const activeSlots = overview?.agents?.active_slots ?? 0;
  const maxConcurrent = overview?.agents?.max_concurrent ?? 0;
  const capacityPct = maxConcurrent > 0 ? Math.min(100, Math.round((activeSlots / maxConcurrent) * 100)) : 0;

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Central Operacional</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <Activity className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Visão Geral da Plataforma</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Telemetria em tempo real da frota, runtime Docker/Kiri, cache de consultas, rate-limits e QA Hub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="status-pill" data-tone={socketConnected ? 'success' : 'warning'}>
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{socketConnected ? 'WebSocket ativo' : 'Desconectado'}</span>
          </span>
          <button
            type="button"
            className="btn-secondary !min-h-9 text-xs"
            onClick={() => {
              refetch();
              qc.invalidateQueries({ queryKey: ['admin-health'] });
            }}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Atualizar</span>
          </button>
        </div>
      </header>

      {isLoading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Carregando telemetria operacional...</span>
        </div>
      ) : isError || !overview ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--error)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível carregar o painel de telemetria.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          {/* Primary KPI Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {/* Fleet Capacity Gauge Card */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Capacidade da Frota</span>
                <Cpu className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <p className="text-2xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                  {activeSlots}{' '}
                  <span className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
                    / {maxConcurrent} slots
                  </span>
                </p>
                <span
                  className="font-mono text-xs font-semibold tabular-nums"
                  style={{ color: capacityPct >= 85 ? 'var(--warning)' : 'var(--success)' }}
                >
                  {capacityPct}%
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full" style={{ background: 'var(--surface-3)' }}>
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${capacityPct}%`,
                    background: capacityPct >= 85 ? 'var(--warning)' : 'var(--action)',
                  }}
                />
              </div>
              <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {overview.agents.online} online · {overview.agents.busy} ocupados · {overview.agents.draining} em dreno
              </p>
            </div>

            {/* Queue Depth Card */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Fila & Lotes Paralelos</span>
                <Layers className="h-4 w-4" style={{ color: 'var(--warning)' }} aria-hidden="true" />
              </div>
              <div className="flex items-baseline gap-3">
                <p className="text-2xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                  {overview.executions.queued}
                </p>
                <span className="text-xs" style={{ color: 'var(--text-muted)' }}>na fila</span>
                <span className="ml-auto font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--success)' }}>
                  {overview.executions.running} rodando
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                <span>Lotes ativos: <strong style={{ color: 'var(--text)' }}>{overview.batches.running}</strong></span>
                <span>·</span>
                <span>Em fila: <strong style={{ color: 'var(--text)' }}>{overview.batches.queued}</strong></span>
                <span>·</span>
                <span>Concluídos: <strong style={{ color: 'var(--text)' }}>{overview.batches.completed}</strong></span>
              </div>
            </div>

            {/* Storage Telemetry Card */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Armazenamento</span>
                <Database className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>SQLite DB</p>
                  <p className="font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {formatBytes(overview.storage.db_size_bytes)}
                  </p>
                </div>
                <div>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>Artefatos</p>
                  <p className="font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {formatBytes(overview.storage.artifacts_size_bytes)}
                  </p>
                </div>
              </div>
              <p className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                {overview.storage.artifacts_count.toLocaleString('pt-BR')} arquivo(s) gravado(s) em disco
              </p>
            </div>

            {/* Users & Health Card */}
            <div className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Contas & Serviço</span>
                <Users className="h-4 w-4" style={{ color: 'var(--success)' }} aria-hidden="true" />
              </div>
              <div className="flex items-baseline justify-between">
                <p className="text-2xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                  {overview.users.active}{' '}
                  <span className="text-xs font-normal" style={{ color: 'var(--text-muted)' }}>ativos</span>
                </p>
                <span className="status-pill" data-tone={health?.status === 'ok' ? 'success' : 'primary'}>
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>API {health?.status || 'ok'}</span>
                </span>
              </div>
              <div className="flex items-center justify-between text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                <span>Total: {overview.users.total} ({overview.users.admins} admin)</span>
                <span>Uptime: {formatUptime(health?.uptime)}</span>
              </div>
            </div>
          </div>

          {/* Runtime, Query Cache, Rate-Limit & AI Validation Telemetry Row */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
            {/* Container Runtime Card */}
            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Box className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Runtime Kiri / Docker
                  </h2>
                </div>
                <span className="status-pill" data-tone={overview.runtime?.available ? 'success' : 'neutral'}>
                  {overview.runtime?.available ? 'Ativo' : 'Indisponível'}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Gerenciados</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.runtime?.managed_containers ?? 0}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Efêmeros</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--primary)' }}>
                    {overview.runtime?.active_ephemeral ?? 0}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Histórico</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.runtime?.total_ephemeral_runs ?? 0}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                  {overview.runtime?.socket_path || 'Socket não detectado'}
                </span>
                <Link to="/containers" className="font-semibold shrink-0 hover:underline" style={{ color: 'var(--primary)' }}>
                  Gerenciar →
                </Link>
              </div>
            </section>

            {/* Query Cache Card */}
            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Gauge className="h-4 w-4" style={{ color: 'var(--success)' }} aria-hidden="true" />
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Cache de Consultas
                  </h2>
                </div>
                <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--success)' }}>
                  {Math.round((overview.cache?.hit_rate ?? 0) * 100)}% hit-rate
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Hits</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--success)' }}>
                    {(overview.cache?.hits ?? 0).toLocaleString('pt-BR')}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Misses</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {(overview.cache?.misses ?? 0).toLocaleString('pt-BR')}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Chaves</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--primary)' }}>
                    {overview.cache?.keys ?? 0}
                  </p>
                </div>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Cache em memória com invalidação automática por prefixo nas mutações.
              </p>
            </section>

            {/* Rate Limit Card */}
            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert className="h-4 w-4" style={{ color: 'var(--warning)' }} aria-hidden="true" />
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Proteção & Rate Limits
                  </h2>
                </div>
                <span
                  className="status-pill tabular-nums"
                  data-tone={(overview.rate_limits?.blocked_total ?? 0) > 0 ? 'warning' : 'success'}
                >
                  {overview.rate_limits?.blocked_total ?? 0} bloqueios
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 text-xs">
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Auth 15m</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.rate_limits?.auth_max_15m ?? 10}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Mutações/m</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.rate_limits?.heavy_mutation_max_1m ?? 120}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Leitura/m</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.rate_limits?.read_max_1m ?? 600}
                  </p>
                </div>
              </div>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Proteção contra força bruta e rajadas mantendo cabeçalhos padrão <code className="font-mono">RateLimit-*</code>.
              </p>
            </section>

            {/* AI Validation Config Telemetry Card */}
            <section className="card p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Validação com IA
                  </h2>
                </div>
                <span
                  className="status-pill"
                  data-tone={overview.ai_config?.enabled ? 'success' : 'neutral'}
                >
                  {overview.ai_config?.enabled ? 'Ativa' : 'Heurística local'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Provedor</p>
                  <p className="mt-1 truncate font-mono text-xs font-bold" style={{ color: 'var(--text)' }}>
                    {overview.ai_config?.provider || 'local-heuristic'}
                  </p>
                </div>
                <div className="card-muted p-2.5">
                  <p className="eyebrow">Chave API</p>
                  <p
                    className="mt-1 font-mono text-xs font-bold"
                    style={{ color: overview.ai_config?.hasApiKey ? 'var(--success)' : 'var(--text-muted)' }}
                  >
                    {overview.ai_config?.hasApiKey ? 'Configurada' : 'Sem chave'}
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-mono" style={{ color: 'var(--text-muted)' }}>
                  {overview.ai_config?.model || 'padrão'}
                </span>
                <Link to="/artifacts" className="font-semibold shrink-0 hover:underline" style={{ color: 'var(--primary)' }}>
                  Configurar IA →
                </Link>
              </div>
            </section>
          </div>

          {/* QA Hub Sync + Global Settings Quick Status */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* QA Hub Sync Card */}
            <section className="card p-5 space-y-4">
              <div className="section-header">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: 'var(--sidebar-active-bg)', color: 'var(--primary)' }}
                  >
                    <FolderSync className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                      Sincronização QA Hub
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Importação idempotente de specs, resultados e evidências do workspace QA.
                    </p>
                  </div>
                </div>

                <span
                  className="status-pill"
                  data-tone={overview.qa_hub.synced ? 'success' : overview.qa_hub.source_detected ? 'warning' : 'neutral'}
                >
                  {overview.qa_hub.synced
                    ? 'Sincronizado'
                    : overview.qa_hub.source_detected
                      ? 'Pendente'
                      : 'Origem não detectada'}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                <div className="card-muted p-3">
                  <p className="eyebrow">Sprints</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.qa_hub.sprints}
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Specs</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.qa_hub.specs}
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Execuções</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.qa_hub.runs}
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Evidências</p>
                  <p className="mt-1 text-lg font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.qa_hub.evidences}
                  </p>
                </div>
              </div>

              <div className="card-muted p-3 space-y-1 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Caminho detectado</span>
                  <span className="truncate font-mono" style={{ color: 'var(--text)' }} title={overview.qa_hub.source_path || ''}>
                    {overview.qa_hub.source_path || 'Não configurado'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--text-muted)' }}>Última sincronização</span>
                  <span className="font-mono tabular-nums" style={{ color: 'var(--text)' }}>
                    {formatDateTime(overview.qa_hub.last_synced_at)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  className="btn-primary"
                  disabled={syncQa.isPending}
                  onClick={() => syncQa.mutate()}
                >
                  {syncQa.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <FolderSync className="h-4 w-4" aria-hidden="true" />
                  )}
                  <span>{syncQa.isPending ? 'Sincronizando...' : 'Sincronizar Pasta QA'}</span>
                </button>

                <Link to="/artifacts" className="btn-ghost text-xs">
                  <span>Configurar caminho</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>
            </section>

            {/* Global Settings Quick Status */}
            <section className="card p-5 space-y-4">
              <div className="section-header">
                <div className="flex items-center gap-2.5">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg"
                    style={{ background: 'var(--sidebar-active-bg)', color: 'var(--primary)' }}
                  >
                    <Settings className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                      Parâmetros Globais da Plataforma
                    </h2>
                    <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                      Balanceamento da frota, paralelismo, retenção de mídia e timeout padrão.
                    </p>
                  </div>
                </div>

                <Link to="/artifacts" className="btn-secondary !min-h-8 !px-3 text-xs">
                  <span>Editar</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </Link>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <div className="card-muted p-3">
                  <p className="eyebrow">Balanceamento de Frota</p>
                  <p className="mt-1 text-sm font-semibold" style={{ color: 'var(--primary)' }}>
                    {LB_LABELS[overview.settings.load_balancing_strategy] ||
                      overview.settings.load_balancing_strategy ||
                      'Menor carga ponderada'}
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Paralelismo Global</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.settings.max_global_parallel}x simultâneos
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Retenção de Artefatos</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {overview.settings.artifact_retention_days} dias
                  </p>
                </div>
                <div className="card-muted p-3">
                  <p className="eyebrow">Timeout Padrão</p>
                  <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--text)' }}>
                    {Math.round((overview.settings.default_timeout_ms || 0) / 1000)}s ({overview.settings.default_timeout_ms} ms)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                <span className="flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Execuções históricas: {overview.executions.total.toLocaleString('pt-BR')}</span>
                </span>
                <Link to="/agents" className="font-semibold hover:underline" style={{ color: 'var(--primary)' }}>
                  Gerenciar nós ({overview.agents.total}) →
                </Link>
              </div>
            </section>
          </div>

          {/* Recent Admin Activity */}
          <section className="card p-5 space-y-4">
            <div className="section-header">
              <div className="flex items-center gap-2.5">
                <ScrollText className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                <div>
                  <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                    Atividade Recente
                  </h2>
                  <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                    Últimos eventos registrados na trilha de auditoria.
                  </p>
                </div>
              </div>
              <Link to="/logs" className="btn-secondary !min-h-8 !px-3 text-xs">
                <span>Ver auditoria completa</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>

            {!overview.recent_audit || overview.recent_audit.length === 0 ? (
              <div className="card-muted p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                Nenhum evento de auditoria recente registrado.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
                {overview.recent_audit.slice(0, 8).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-2.5 text-xs"
                    style={{ borderColor: 'var(--border)' }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="status-pill font-mono" data-tone="primary">
                        {entry.action}
                      </span>
                      <span className="font-semibold" style={{ color: 'var(--text)' }}>
                        {entry.entity}
                      </span>
                      <span className="truncate" style={{ color: 'var(--text-muted)' }}>
                        {entry.user_name || entry.user_email || 'Sistema'}
                        {entry.detail ? ` — ${entry.detail}` : ''}
                      </span>
                    </div>
                    <span className="flex items-center gap-1 font-mono text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <Clock className="h-3 w-3" aria-hidden="true" />
                      <span>{formatDateTime(entry.created_at)}</span>
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
