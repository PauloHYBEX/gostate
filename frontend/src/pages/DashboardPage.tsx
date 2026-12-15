import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock3,
  Cpu,
  FolderPlus,
  Gauge,
  Layers,
  ListChecks,
  PlayCircle,
  Radio,
  Sparkles,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { agentsApi, dashboardApi, qaHubApi, statsApi } from '../lib/api';
import { ephemeralRunPath } from '../features/ephemeral-environments/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';

type DashboardProject = { id: string; name: string; suites: number; cases: number; drafts: number };
type DashboardRun = {
  id: string;
  projectId: string;
  projectName: string;
  status: string;
  title: string;
  createdAt: string;
  kind: 'standard' | 'ephemeral';
};
type DashboardSummary = {
  projects: DashboardProject[];
  activity: DashboardRun[];
  archived: { projectId: string; reports: number; evidence: number }[];
  executions: {
    total: number;
    active: number;
    passed: number;
    failed: number;
    blocked: number;
    cancelled: number;
  };
};

type LiveStepBanner = {
  execId: string;
  name?: string;
  status?: string;
  timestamp: number;
};

const DASHBOARD_EVENTS = [
  'exec:created',
  'exec:finished',
  'exec:update',
  'agent:capacity',
  'agent:online',
  'agent:offline',
  'batch:update',
] as const;

export default function DashboardPage() {
  const [searchParams] = useSearchParams();
  const activeProjectId = searchParams.get('projectId') || '';

  const [lastLiveEvent, setLastLiveEvent] = useState<LiveStepBanner | null>(null);
  const [liveConnected, setLiveConnected] = useState(false);

  const dashboardQuery = useQuery({
    queryKey: ['dashboard'],
    queryFn: async () => (await dashboardApi.get()).data as DashboardSummary,
    refetchInterval: false,
  });

  const statsQuery = useQuery({
    queryKey: ['stats', activeProjectId],
    queryFn: async () =>
      (await statsApi.get(activeProjectId ? { project_id: activeProjectId } : undefined)).data,
    refetchInterval: false,
  });

  const qaSummaryQuery = useQuery({
    queryKey: ['qa-hub-summary'],
    queryFn: async () => (await qaHubApi.summary()).data,
    retry: false,
    staleTime: 60_000,
    refetchInterval: false,
  });

  const agentsQuery = useQuery({
    queryKey: ['agents-fleet-summary'],
    queryFn: agentsApi.list,
    refetchInterval: false,
  });

  const dashboardInvalidationKeys = useMemo(
    () => [['dashboard'], ['stats', activeProjectId], ['agents-fleet-summary']],
    [activeProjectId]
  );

  useThrottledQueryInvalidation(DASHBOARD_EVENTS, dashboardInvalidationKeys, 800);

  useEffect(() => {
    const socket = getSharedSocket();
    if (!socket) return;

    setLiveConnected(socket.connected);

    const onConnect = () => setLiveConnected(true);
    const onDisconnect = () => setLiveConnected(false);

    const onExecStep = (payload: { execId?: string; name?: string; status?: string }) => {
      if (document.visibilityState === 'hidden') return;
      if (payload?.execId) {
        setLastLiveEvent({
          execId: payload.execId,
          name: payload.name,
          status: payload.status,
          timestamp: Date.now(),
        });
      }
    };

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    socket.on('exec:step', onExecStep);

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      socket.off('exec:step', onExecStep);
    };
  }, []);

  const data = dashboardQuery.data;
  const stats = statsQuery.data;
  const qaSummary = qaSummaryQuery.data;

  const filteredProjects = useMemo(() => {
    const list = data?.projects ?? [];
    if (!activeProjectId) return list;
    return list.filter((p) => p.id === activeProjectId);
  }, [data?.projects, activeProjectId]);

  const filteredActivity = useMemo(() => {
    const list = data?.activity ?? [];
    if (!activeProjectId) return list;
    return list.filter((r) => r.projectId === activeProjectId);
  }, [data?.activity, activeProjectId]);

  const activeRuns = useMemo(
    () =>
      (data?.activity ?? []).filter((r) =>
        ['queued', 'preparing', 'running', 'paused'].includes(r.status)
      ),
    [data?.activity]
  );

  const totals = data?.executions;
  const totalCases = filteredProjects.reduce((sum, p) => sum + p.cases, 0);
  const totalDrafts = filteredProjects.reduce((sum, p) => sum + p.drafts, 0);

  const passRate: number = useMemo(() => {
    if (typeof stats?.executions?.pass_rate === 'number') return stats.executions.pass_rate;
    if (!totals) return 0;
    const finished = totals.passed + totals.failed;
    return finished > 0 ? Math.round((totals.passed / finished) * 100) : 0;
  }, [stats?.executions?.pass_rate, totals]);

  const avgApiLatencyMs: number = useMemo(() => {
    if (
      typeof stats?.executions?.avg_api_latency_ms === 'number' &&
      stats.executions.avg_api_latency_ms > 0
    ) {
      return Math.round(stats.executions.avg_api_latency_ms);
    }
    const recent = (stats?.recent ?? []) as Array<{ api_metrics?: string | unknown[] }>;
    const latencies: number[] = [];
    for (const item of recent) {
      if (!item.api_metrics) continue;
      try {
        const parsed =
          typeof item.api_metrics === 'string' ? JSON.parse(item.api_metrics) : item.api_metrics;
        if (Array.isArray(parsed)) {
          for (const m of parsed) {
            const ms = Number((m as any)?.durationMs ?? (m as any)?.duration_ms ?? (m as any)?.latencyMs);
            if (Number.isFinite(ms) && ms > 0) latencies.push(ms);
          }
        }
      } catch {
        /* ignore malformed json */
      }
    }
    if (latencies.length > 0) {
      return Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    }
    return Math.round(stats?.executions?.avg_duration_ms || 0);
  }, [stats?.executions?.avg_api_latency_ms, stats?.executions?.avg_duration_ms, stats?.recent]);

  const trendData = useMemo(() => {
    const rows: Array<{ day: string; total: number; passed: number; failed: number }> =
      stats?.last7days ?? [];
    return rows.map((row) => ({
      day: row.day?.slice(5) || row.day,
      Aprovadas: Number(row.passed) || 0,
      Falhas: Number(row.failed) || 0,
      Total: Number(row.total) || 0,
    }));
  }, [stats?.last7days]);

  const flakyTests: Array<{ id: string; title: string; score: number; total: number }> =
    stats?.flaky_tcs ?? [];

  const agentsList: Array<{
    id: string;
    name: string;
    status: string;
    active_slots?: number;
    max_concurrent?: number;
  }> = agentsQuery.data?.data?.agents ?? [];

  const onlineAgents = agentsList.filter((a) => a.status === 'online' || a.status === 'busy');
  const usedSlots = onlineAgents.reduce((s, a) => s + (Number(a.active_slots) || 0), 0);
  const totalSlots = onlineAgents.reduce((s, a) => s + (Number(a.max_concurrent) || 3), 0);

  const qaSpecsCount = Number(qaSummary?.counts?.specs ?? 0);
  const qaRunsCount =
    Number(qaSummary?.counts?.runs ?? 0) ||
    (data?.archived ?? []).reduce((s, a) => s + a.reports, 0);
  const qaEvidencesCount =
    Number(qaSummary?.counts?.evidences ?? 0) ||
    (data?.archived ?? []).reduce((s, a) => s + a.evidence, 0);
  const qaSprintsCount =
    Number(qaSummary?.counts?.sprints ?? 0) ||
    (Array.isArray(qaSummary?.sprints) ? qaSummary.sprints.length : 0);

  const projectQuerySuffix = activeProjectId
    ? `?projectId=${encodeURIComponent(activeProjectId)}`
    : '';

  return (
    <article className="page-shell-wide page-transition" aria-labelledby="dashboard-title">
      {/* Header */}
      <header className="page-header">
        <div className="min-w-0">
          <div className="flex items-center gap-2 mb-1">
            <span
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: 'var(--text-muted)' }}
            >
              Centro de Comando QA
            </span>
            <span
              className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium border"
              style={{
                borderColor: 'var(--border)',
                background: 'var(--surface-2)',
                color: liveConnected ? 'var(--success)' : 'var(--text-muted)',
              }}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              {liveConnected ? 'Tempo real ativo' : 'Sincronizado'}
            </span>
          </div>
          <h1 id="dashboard-title">Dashboard Operacional</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Acompanhe execuções paralelas, saúde da API, evidências e cobertura de testes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link className="btn-secondary" to="/app/qa-hub">
            <BookOpen size={16} aria-hidden="true" />
            <span>QA Hub</span>
          </Link>
          <Link className="btn-primary" to={`/executions${projectQuerySuffix}`}>
            <PlayCircle size={16} aria-hidden="true" />
            <span>Execuções</span>
          </Link>
        </div>
      </header>

      {/* Guided 3-Step Quickstart Bar */}
      <section
        aria-label="Início rápido guiado"
        className="card p-4 sm:p-5"
        style={{ background: 'var(--surface-1)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <h2 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Início rápido em 3 passos
            </h2>
          </div>
          <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Fluxo guiado sem necessidade de código
          </span>
        </div>

        <div className="grid gap-3 md:grid-cols-3">
          <Link
            to="/projects"
            className="flex items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ borderColor: 'var(--border)' }}
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0"
              style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
            >
              1
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <FolderPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                Selecione ou crie um projeto
              </span>
              <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Organize suítes, ambientes e acessos da equipe.
              </span>
            </span>
          </Link>

          <Link
            to={`/app/test-cases${projectQuerySuffix}`}
            className="flex items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ borderColor: 'var(--border)' }}
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0"
              style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
            >
              2
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <ListChecks className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                Monte um caso guiado ou importe specs
              </span>
              <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Use templates sem código ou o acervo do QA Hub.
              </span>
            </span>
          </Link>

          <Link
            to={`/executions${projectQuerySuffix}`}
            className="flex items-start gap-3 rounded-xl border p-3 transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ borderColor: 'var(--border)' }}
          >
            <span
              className="w-7 h-7 rounded-lg flex items-center justify-center text-xs font-bold tabular-nums shrink-0"
              style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
            >
              3
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 text-sm font-semibold">
                <PlayCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                Dispare em paralelo e revise evidências
              </span>
              <span className="block text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                Acompanhe logs, latência (ms) e screenshots ao vivo.
              </span>
            </span>
          </Link>
        </div>
      </section>

      {/* Live Active Execution Banner */}
      {(activeRuns.length > 0 || (totals?.active ?? 0) > 0) && (
        <section
          aria-label="Execuções ativas em tempo real"
          className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
          style={{
            background: 'var(--primary-dim)',
            borderColor: 'color-mix(in srgb, var(--primary) 45%, var(--border))',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
              style={{ background: 'var(--surface-1)', color: 'var(--primary)' }}
            >
              <Activity className="w-5 h-5 animate-pulse motion-reduce:animate-none" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold tabular-nums" style={{ color: 'var(--text)' }}>
                {totals?.active ?? activeRuns.length}{' '}
                {(totals?.active ?? activeRuns.length) === 1
                  ? 'execução ativa neste momento'
                  : 'execuções ativas neste momento'}
              </p>
              <p className="text-xs truncate" style={{ color: 'var(--text-muted)' }}>
                {lastLiveEvent?.name
                  ? `Último passo ao vivo: ${lastLiveEvent.name}`
                  : activeRuns[0]?.title
                    ? `Em andamento: ${activeRuns[0].title} (${activeRuns[0].projectName})`
                    : 'Acompanhe o trace e stream de tela em tempo real.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeRuns[0] && (
              <Link
                to={
                  activeRuns[0].kind === 'ephemeral'
                    ? ephemeralRunPath(activeRuns[0].projectId, activeRuns[0].id)
                    : `/executions/${activeRuns[0].id}`
                }
                className="btn-primary text-xs"
              >
                <span>Ver ao vivo</span>
                <ArrowRight size={14} aria-hidden="true" />
              </Link>
            )}
          </div>
        </section>
      )}

      {dashboardQuery.isPending && (
        <div role="status" className="card p-6 text-sm" style={{ color: 'var(--text-muted)' }}>
          Carregando indicadores do dashboard...
        </div>
      )}

      {dashboardQuery.isError && (
        <div
          role="alert"
          className="card p-5 flex items-center gap-3 text-sm"
          style={{ color: 'var(--error)' }}
        >
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Não foi possível carregar os dados do dashboard.</span>
        </div>
      )}

      {data && totals && (
        <>
          {/* KPI Grid */}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <section className="card p-4 sm:p-5 flex items-start gap-3">
              <span className="section-icon">
                <CheckCircle2 size={20} style={{ color: 'var(--success)' }} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Taxa de aprovação
                </h2>
                <p className="mt-1 text-2xl sm:text-3xl font-bold tabular-nums">{passRate}%</p>
                <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {totals.passed} aprovadas · {totals.failed} falhas
                </p>
              </div>
            </section>

            <section className="card p-4 sm:p-5 flex items-start gap-3">
              <span className="section-icon">
                <Gauge size={20} style={{ color: 'var(--primary)' }} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Latência / Duração média
                </h2>
                <p className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                  {avgApiLatencyMs > 0 ? `${avgApiLatencyMs}ms` : '—'}
                </p>
                <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  Média observada nos testes recentes
                </p>
              </div>
            </section>

            <section className="card p-4 sm:p-5 flex items-start gap-3">
              <span className="section-icon">
                <Clock3 size={20} style={{ color: 'var(--warning)' }} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Execuções registradas
                </h2>
                <p className="mt-1 text-2xl sm:text-3xl font-bold tabular-nums">{totals.total}</p>
                <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {totals.active} ativas · {totalCases} casos ({totalDrafts} rascunhos)
                </p>
              </div>
            </section>

            <section className="card p-4 sm:p-5 flex items-start gap-3">
              <span className="section-icon">
                <Cpu size={20} style={{ color: onlineAgents.length > 0 ? 'var(--success)' : 'var(--text-muted)' }} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                  Capacidade da frota
                </h2>
                <p className="mt-1 text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                  {usedSlots}/{totalSlots}
                </p>
                <p className="text-xs mt-1 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {onlineAgents.length} de {agentsList.length} agentes online
                </p>
              </div>
            </section>
          </div>

          {/* Main 2-Column Analytical Grid */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            {/* Left Column: Trend Chart + Recent Activity */}
            <div className="space-y-4 min-w-0">
              <section className="card p-4 sm:p-5" aria-labelledby="trend-title">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                  <div>
                    <h2 id="trend-title" className="text-sm sm:text-base font-semibold flex items-center gap-2">
                      <TrendingUp className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
                      Tendência de execuções (últimos 7 dias)
                    </h2>
                    <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
                      Comparativo diário entre rodadas aprovadas e falhas
                    </p>
                  </div>
                  <Link
                    to="/reports"
                    className="text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                    style={{ color: 'var(--primary)' }}
                  >
                    Relatórios completos
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </div>

                {trendData.length === 0 ? (
                  <div
                    className="h-52 rounded-lg border border-dashed flex items-center justify-center text-sm"
                    style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    Sem histórico suficiente nos últimos 7 dias para exibir gráfico.
                  </div>
                ) : (
                  <div className="h-56 w-full min-w-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gostatePassedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#14b8a6" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#14b8a6" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="gostateFailedGrad" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#e11d48" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                        <XAxis
                          dataKey="day"
                          tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                          axisLine={{ stroke: 'var(--border)' }}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: 'var(--text-muted)', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          contentStyle={{
                            backgroundColor: 'var(--surface-1)',
                            borderColor: 'var(--border)',
                            borderRadius: '10px',
                            color: 'var(--text)',
                            fontSize: '12px',
                          }}
                        />
                        <Area
                          type="monotone"
                          dataKey="Aprovadas"
                          stroke="#14b8a6"
                          strokeWidth={2}
                          fill="url(#gostatePassedGrad)"
                        />
                        <Area
                          type="monotone"
                          dataKey="Falhas"
                          stroke="#e11d48"
                          strokeWidth={2}
                          fill="url(#gostateFailedGrad)"
                        />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </section>

              {/* Recent Activity */}
              <section className="card overflow-hidden cv-auto" aria-labelledby="activity-title">
                <header className="section-header border-b border-border">
                  <h2 id="activity-title" className="text-sm sm:text-base font-semibold">
                    Atividade recente
                  </h2>
                  <Link
                    to={`/executions${projectQuerySuffix}`}
                    className="text-xs font-semibold inline-flex items-center gap-1 hover:underline"
                    style={{ color: 'var(--primary)' }}
                  >
                    Ver todas
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </header>

                {filteredActivity.length === 0 ? (
                  <p className="p-5 text-sm" style={{ color: 'var(--text-muted)' }}>
                    As primeiras rodadas aparecerão aqui assim que forem executadas.
                  </p>
                ) : (
                  <ul className="divide-y divide-border">
                    {filteredActivity.map((run) => (
                      <li key={run.kind + run.id}>
                        <Link
                          className="execution-history-link"
                          to={
                            run.kind === 'ephemeral'
                              ? ephemeralRunPath(run.projectId, run.id)
                              : `/executions/${run.id}`
                          }
                        >
                          <span className="min-w-0 flex-1">
                            <span className="block break-words font-medium text-sm">{run.title}</span>
                            <span className="block text-xs mt-0.5 tabular-nums" style={{ color: 'var(--text-muted)' }}>
                              {run.projectName} · {formatDate(run.createdAt)}
                            </span>
                          </span>
                          <span className={statusBadgeClass(run.status)}>
                            {run.status === 'preparing'
                              ? 'Preparando'
                              : run.status === 'blocked'
                                ? 'Bloqueada'
                                : statusLabel(run.status)}
                          </span>
                          <ArrowRight size={15} className="shrink-0 text-primary" aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>

            {/* Right Column */}
            <div className="space-y-4 min-w-0">
              <section className="card p-4 sm:p-5 space-y-3" aria-labelledby="qa-hub-card-title">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span
                      className="text-[11px] font-semibold uppercase tracking-wider"
                      style={{ color: 'var(--primary)' }}
                    >
                      Acervo Essence QA
                    </span>
                    <h2 id="qa-hub-card-title" className="text-base font-semibold mt-0.5">
                      QA Hub & Sprints
                    </h2>
                  </div>
                  <span className="section-icon h-9 w-9">
                    <BookOpen size={18} aria-hidden="true" />
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div
                    className="rounded-lg p-2.5 border"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <p className="text-lg font-bold tabular-nums">{qaSpecsCount || '—'}</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Specs</p>
                  </div>
                  <div
                    className="rounded-lg p-2.5 border"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <p className="text-lg font-bold tabular-nums">{qaRunsCount || '—'}</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Rodadas</p>
                  </div>
                  <div
                    className="rounded-lg p-2.5 border"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
                  >
                    <p className="text-lg font-bold tabular-nums">{qaEvidencesCount || '—'}</p>
                    <p className="text-[11px]" style={{ color: 'var(--text-muted)' }}>Evidências</p>
                  </div>
                </div>

                <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                  {qaSprintsCount > 0
                    ? `${qaSprintsCount} sprints sincronizadas com relatórios de homologação, métricas de API e galeria de screenshots.`
                    : 'Explore todas as specs Playwright, resultados históricos e evidências visuais em um único lugar.'}
                </p>

                <div className="flex flex-wrap gap-2 pt-1">
                  <Link to="/app/qa-hub" className="btn-primary text-xs flex-1">
                    <Layers size={14} aria-hidden="true" />
                    <span>Abrir QA Hub</span>
                  </Link>
                  <Link to="/app/evidence" className="btn-secondary text-xs">
                    <span>Evidências</span>
                  </Link>
                </div>
              </section>

              <section className="card p-4 sm:p-5 space-y-3 cv-auto" aria-labelledby="flaky-title">
                <div className="flex items-center justify-between gap-2">
                  <h2 id="flaky-title" className="text-sm sm:text-base font-semibold flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4" style={{ color: 'var(--warning)' }} aria-hidden="true" />
                    Instabilidade (Flakiness)
                  </h2>
                  <span className="text-[11px] font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
                    30 dias
                  </span>
                </div>

                {flakyTests.length === 0 ? (
                  <div
                    className="rounded-lg p-3 text-xs border flex items-center gap-2"
                    style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success)' }} aria-hidden="true" />
                    <span>Nenhum caso com alternância instável detectado.</span>
                  </div>
                ) : (
                  <ul className="divide-y divide-border">
                    {flakyTests.map((tc) => (
                      <li key={tc.id} className="py-2.5 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium truncate">{tc.title}</p>
                          <p className="text-[11px] tabular-nums" style={{ color: 'var(--text-muted)' }}>
                            {tc.total} execuções avaliadas
                          </p>
                        </div>
                        <span
                          className="text-xs font-mono font-semibold tabular-nums px-2 py-0.5 rounded-full shrink-0"
                          style={{
                            background: 'color-mix(in srgb, var(--warning) 15%, var(--surface-1))',
                            color: 'var(--warning)',
                          }}
                        >
                          {Math.round(tc.score * 100)}%
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="card p-4 sm:p-5 cv-auto" aria-labelledby="outcomes-title">
                <h2 id="outcomes-title" className="text-sm sm:text-base font-semibold mb-2">
                  Distribuição de resultados
                </h2>
                <dl className="divide-y divide-border text-sm">
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                      <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--success)' }} aria-hidden="true" />
                      Aprovadas
                    </dt>
                    <dd className="font-semibold tabular-nums" style={{ color: 'var(--success)' }}>
                      {totals.passed}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                      <XCircle className="w-3.5 h-3.5" style={{ color: 'var(--error)' }} aria-hidden="true" />
                      Com falha
                    </dt>
                    <dd className="font-semibold tabular-nums" style={{ color: 'var(--error)' }}>
                      {totals.failed}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt className="flex items-center gap-1.5" style={{ color: 'var(--text-muted)' }}>
                      <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--warning)' }} aria-hidden="true" />
                      Bloqueadas
                    </dt>
                    <dd className="font-semibold tabular-nums" style={{ color: 'var(--warning)' }}>
                      {totals.blocked}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-3 py-2">
                    <dt style={{ color: 'var(--text-muted)' }}>Canceladas</dt>
                    <dd className="font-semibold tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {totals.cancelled}
                    </dd>
                  </div>
                  {stats?.executions?.avg_duration_ms ? (
                    <div className="flex justify-between gap-3 py-2">
                      <dt style={{ color: 'var(--text-muted)' }}>Duração média</dt>
                      <dd className="font-mono font-semibold tabular-nums">
                        {formatDuration(stats.executions.avg_duration_ms)}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </section>
            </div>
          </div>
        </>
      )}
    </article>
  );
}
