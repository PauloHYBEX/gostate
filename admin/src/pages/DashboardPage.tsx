import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  RefreshCw,
  FolderSync,
  Settings,
  ScrollText,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  Wifi,
  Clock,
  ArrowRight,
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

function MatrixMeter({
  percent,
  cells = 10,
  color = 'var(--brand)',
  label,
}: {
  percent: number;
  cells?: number;
  color?: string;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const activeCount = Math.round((clamped / 100) * cells);
  return (
    <div
      className="oc-meter"
      role="progressbar"
      aria-label={label}
      aria-valuenow={clamped}
      aria-valuemin={0}
      aria-valuemax={100}
      style={{ '--meter-color': color } as React.CSSProperties}
    >
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className="oc-meter-cell" data-active={i < activeCount ? 'true' : 'false'} />
      ))}
    </div>
  );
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
  const cacheHitRate = Number(overview?.cache?.hit_rate ?? 0);

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Central Operacional · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Activity className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>Telemetria da Torre</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Monitoramento em tempo real da frota, runtime Docker/Kiri, cache de consultas, rate-limits e QA Hub.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="status-pill" data-tone={socketConnected ? 'success' : 'warning'}>
            <Wifi className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{socketConnected ? 'WEBSOCKET ATIVO' : 'DESCONECTADO'}</span>
          </span>
          <button
            type="button"
            className="btn-secondary"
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
        <div className="oc-pane flex items-center justify-center gap-2 py-16 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>CARREGANDO TELEMETRIA DA TORRE...</span>
        </div>
      ) : isError || !overview ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível carregar o painel de telemetria.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : (
        <>
          {/* Primary 1px Telemetry Ribbon with Matrix Meters (Zero truncated micro-cards) */}
          <section aria-label="Indicadores principais da frota" className="oc-ribbon">
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Capacidade da Frota</span>
                <span
                  className="font-mono text-xs font-semibold tabular-nums"
                  style={{ color: capacityPct >= 85 ? 'var(--amber)' : 'var(--emerald)' }}
                >
                  {capacityPct}%
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                {activeSlots}
                <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
                  {' '}/ {maxConcurrent} slots
                </span>
              </p>
              <MatrixMeter
                percent={capacityPct}
                color={capacityPct >= 85 ? 'var(--amber)' : 'var(--brand)'}
                label={`Capacidade ocupada: ${capacityPct}%`}
              />
              <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted-2)' }}>
                {overview.agents.online} online · {overview.agents.busy} busy · {overview.agents.draining} dreno
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Fila & Lotes</span>
                <span className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--emerald)' }}>
                  {overview.executions.running} ativos
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                {overview.executions.queued}
                <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
                  {' '}na fila
                </span>
              </p>
              <MatrixMeter
                percent={Math.min(100, overview.executions.running * 15 + overview.executions.queued * 10)}
                color="var(--cyan)"
                label="Volume da fila"
              />
              <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted-2)' }}>
                Lotes: {overview.batches.running} rodando · {overview.batches.queued} fila · {overview.batches.completed} fim
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Armazenamento</span>
                <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--cyan)' }}>
                  {overview.storage.artifacts_count.toLocaleString('pt-BR')} arq.
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                {formatBytes(overview.storage.db_size_bytes)}
                <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
                  {' '}SQLite
                </span>
              </p>
              <MatrixMeter
                percent={Math.min(100, Math.max(10, Math.round((overview.storage.artifacts_size_bytes / (512 * 1024 * 1024)) * 100)))}
                color="var(--amber)"
                label="Uso de armazenamento"
              />
              <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted-2)' }}>
                Artefatos em disco: {formatBytes(overview.storage.artifacts_size_bytes)}
              </p>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="eyebrow">Contas & Serviço</span>
                <span className="status-pill" data-tone={health?.status === 'ok' ? 'success' : 'error'}>
                  <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                  <span>API {health?.status || 'ok'}</span>
                </span>
              </div>
              <p className="font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                {overview.users.active}
                <span className="text-sm font-normal" style={{ color: 'var(--muted-2)' }}>
                  {' '}ativos
                </span>
              </p>
              <MatrixMeter
                percent={overview.users.total > 0 ? Math.round((overview.users.active / overview.users.total) * 100) : 100}
                color="var(--emerald)"
                label="Contas ativas"
              />
              <p className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted-2)' }}>
                Total: {overview.users.total} ({overview.users.admins} admin) · Up {formatUptime(health?.uptime)}
              </p>
            </div>
          </section>

          {/* Runtime, Cache, Rate Limits & AI Switchboard Grid */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {/* Container Runtime Pane */}
            <section className="oc-pane overflow-hidden">
              <div className="oc-pane-head">
                <span className="flex items-center gap-2">
                  <Box className="h-3.5 w-3.5" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
                  <span>[01] RUNTIME KIRI / DOCKER</span>
                </span>
                <span className="status-pill" data-tone={overview.runtime?.available ? 'success' : 'neutral'}>
                  {overview.runtime?.available ? 'ATIVO' : 'INDISPONÍVEL'}
                </span>
              </div>
              <div className="space-y-3 p-4">
                <div className="oc-ribbon">
                  <div>
                    <p className="eyebrow">Gerenciados</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.runtime?.managed_containers ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Efêmeros Ativos</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--cyan)' }}>
                      {overview.runtime?.active_ephemeral ?? 0}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Histórico</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.runtime?.total_ephemeral_runs ?? 0}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
                  <span className="truncate" style={{ color: 'var(--muted-2)' }}>
                    {overview.runtime?.socket_path || 'Socket não detectado'}
                  </span>
                  <Link to="/containers" className="font-semibold hover:underline" style={{ color: 'var(--brand)' }}>
                    Abrir Containers →
                  </Link>
                </div>
              </div>
            </section>

            {/* Query Cache & Rate-Limit Pane */}
            <section className="oc-pane overflow-hidden">
              <div className="oc-pane-head">
                <span className="flex items-center gap-2">
                  <Gauge className="h-3.5 w-3.5" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                  <span>[02] CACHE & PROTEÇÃO RATE LIMIT</span>
                </span>
                <span
                  className="status-pill tabular-nums"
                  data-tone={(overview.rate_limits?.blocked_total ?? 0) > 0 ? 'warning' : 'success'}
                >
                  <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                  <span>{overview.rate_limits?.blocked_total ?? 0} bloqueios 429</span>
                </span>
              </div>
              <div className="space-y-3 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--emerald)' }}>
                      {cacheHitRate.toFixed(1)}% hit-rate
                    </span>
                    <MatrixMeter percent={cacheHitRate} color="var(--emerald)" label={`Cache hit rate ${cacheHitRate.toFixed(1)}%`} />
                  </div>
                  <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                    {overview.cache?.hits ?? 0} hits · {overview.cache?.misses ?? 0} misses · {overview.cache?.keys ?? 0} chaves
                  </span>
                </div>
                <div className="oc-ribbon">
                  <div>
                    <p className="eyebrow">Auth 15 min</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.rate_limits?.auth_max_15m ?? 10} req
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Mutações / min</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.rate_limits?.heavy_mutation_max_1m ?? 120} req
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Leituras / min</p>
                    <p className="mt-1 font-mono text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.rate_limits?.read_max_1m ?? 600} req
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* QA Hub Sync + Global Settings & AI Config */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {/* QA Hub Sync Pane */}
            <section className="oc-pane overflow-hidden">
              <div className="oc-pane-head">
                <span className="flex items-center gap-2">
                  <FolderSync className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                  <span>[03] SINCRONIZAÇÃO QA HUB</span>
                </span>
                <span
                  className="status-pill"
                  data-tone={overview.qa_hub.synced ? 'success' : overview.qa_hub.source_detected ? 'warning' : 'neutral'}
                >
                  {overview.qa_hub.synced
                    ? 'SINCRONIZADO'
                    : overview.qa_hub.source_detected
                      ? 'PENDENTE'
                      : 'NÃO DETECTADO'}
                </span>
              </div>

              <div className="space-y-4 p-4">
                <div className="oc-ribbon">
                  <div>
                    <p className="eyebrow">Sprints</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.qa_hub.sprints}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Specs</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.qa_hub.specs}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Execuções</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.qa_hub.runs}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Evidências</p>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.qa_hub.evidences}
                    </p>
                  </div>
                </div>

                <div className="card-muted space-y-1.5 p-3 font-mono text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--muted)' }}>WORKSPACE:</span>
                    <span className="truncate" style={{ color: 'var(--ink)' }} title={overview.qa_hub.source_path || ''}>
                      {overview.qa_hub.source_path || 'Não configurado'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--muted)' }}>ÚLTIMA SYNC:</span>
                    <span className="tabular-nums" style={{ color: 'var(--ink)' }}>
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
              </div>
            </section>

            {/* Global Parameters & AI Config Switchboard */}
            <section className="oc-pane overflow-hidden">
              <div className="oc-pane-head">
                <span className="flex items-center gap-2">
                  <Settings className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                  <span>[04] MOTOR GLOBAL & VALIDAÇÃO IA</span>
                </span>
                <Link to="/artifacts" className="btn-secondary !min-h-7 !px-2.5 text-[11px]">
                  <span>Configurar</span>
                  <ArrowRight className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>

              <div className="space-y-4 p-4">
                <div className="oc-ribbon">
                  <div>
                    <p className="eyebrow">Balanceamento</p>
                    <p className="mt-1 font-mono text-xs font-semibold" style={{ color: 'var(--cyan)' }}>
                      {LB_LABELS[overview.settings.load_balancing_strategy] ||
                        overview.settings.load_balancing_strategy}
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Paralelo Global</p>
                    <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.settings.max_global_parallel}x
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Retenção</p>
                    <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {overview.settings.artifact_retention_days}d
                    </p>
                  </div>
                  <div>
                    <p className="eyebrow">Timeout</p>
                    <p className="mt-1 font-mono text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                      {Math.round((overview.settings.default_timeout_ms || 0) / 1000)}s
                    </p>
                  </div>
                </div>

                <div className="card-muted flex flex-wrap items-center justify-between gap-3 p-3.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Sparkles className="h-4 w-4 shrink-0" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                        IA: {overview.ai_config?.provider || 'local-heuristic'} · {overview.ai_config?.model || 'deterministic-v1'}
                      </p>
                      <p className="font-mono text-[11px]" style={{ color: 'var(--muted-2)' }}>
                        {overview.ai_config?.hasApiKey ? 'Chave configurada (mascarada)' : 'Modo heurístico local'}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="status-pill" data-tone={overview.ai_config?.enabled ? 'success' : 'neutral'}>
                      {overview.ai_config?.enabled ? 'IA ATIVA' : 'HEURÍSTICA'}
                    </span>
                    <Link to="/artifacts#ai-validation" className="btn-secondary !min-h-7 !px-2.5 text-[11px]">
                      Ajustar IA
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                  <span>Execuções totais: {overview.executions.total.toLocaleString('pt-BR')}</span>
                  <Link to="/agents" className="font-semibold hover:underline" style={{ color: 'var(--brand)' }}>
                    Orquestrar nós ({overview.agents.total}) →
                  </Link>
                </div>
              </div>
            </section>
          </div>

          {/* Recent Admin Activity Ledger */}
          <section className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <span className="flex items-center gap-2">
                <ScrollText className="h-3.5 w-3.5" style={{ color: 'var(--rose)' }} aria-hidden="true" />
                <span>[05] TRILHA RECENTE DE AUDITORIA</span>
              </span>
              <Link to="/logs" className="btn-secondary !min-h-7 !px-2.5 text-[11px]">
                <span>Auditoria completa</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </Link>
            </div>

            {!overview.recent_audit || overview.recent_audit.length === 0 ? (
              <div className="p-6 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
                Nenhum evento de auditoria recente registrado.
              </div>
            ) : (
              <div className="divide-y" style={{ borderColor: 'var(--hair)' }}>
                {overview.recent_audit.slice(0, 8).map((entry) => (
                  <div
                    key={entry.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs"
                    style={{ borderColor: 'var(--hair)' }}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span className="status-pill font-mono" data-tone="primary">
                        {entry.action}
                      </span>
                      <span className="font-mono font-semibold" style={{ color: 'var(--ink)' }}>
                        {entry.entity}
                      </span>
                      <span className="truncate" style={{ color: 'var(--muted-2)' }}>
                        {entry.user_name || entry.user_email || 'Sistema'}
                        {entry.detail ? ` — ${entry.detail}` : ''}
                      </span>
                    </div>
                    <span className="flex items-center gap-1 font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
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
