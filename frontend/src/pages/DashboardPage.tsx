import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FolderPlus,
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
        /* ignore */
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
      {/* Editorial Header */}
      <header className="page-header">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="oc-eyebrow">Cockpit Operacional</span>
            <span
              className="oc-role-badge"
              data-tone={liveConnected ? 'emerald' : 'neutral'}
            >
              <Radio className="w-3 h-3" aria-hidden="true" />
              {liveConnected ? 'WS TEMPO REAL' : 'SINCRONIZADO'}
            </span>
          </div>
          <h1 id="dashboard-title">Dashboard</h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Telemetria de execuções paralelas, saúde da API, cobertura QA e início rápido.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link className="btn-secondary" to="/app/qa-hub">
            <BookOpen size={15} aria-hidden="true" />
            <span>QA Hub</span>
          </Link>
          <Link className="btn-primary" to={`/executions${projectQuerySuffix}`}>
            <PlayCircle size={15} aria-hidden="true" />
            <span>Execuções</span>
          </Link>
        </div>
      </header>

      {/* Guided 3-Step Quickstart Bar */}
      <section aria-label="Início rápido guiado" className="oc-pane overflow-hidden">
        <div className="oc-pane-head">
          <span className="inline-flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
            <span>INÍCIO RÁPIDO EM 3 PASSOS</span>
          </span>
          <span className="oc-role-badge" data-tone="amber">
            FLUXO SEM CÓDIGO
          </span>
        </div>

        <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--hair)]">
          <Link
            to="/projects"
            className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <span
              className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
              style={{
                borderColor: 'color-mix(in srgb, var(--amber) 40%, var(--hair))',
                color: 'var(--amber)',
                background: 'color-mix(in srgb, var(--amber) 10%, var(--pane-solid))',
              }}
            >
              01
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                <FolderPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                Selecione ou crie um projeto
              </span>
              <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
                Organize suítes, ambientes e permissões por produto.
              </span>
            </span>
          </Link>

          <Link
            to={`/app/test-cases${projectQuerySuffix}`}
            className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <span
              className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
              style={{
                borderColor: 'color-mix(in srgb, var(--cyan) 40%, var(--hair))',
                color: 'var(--cyan)',
                background: 'color-mix(in srgb, var(--cyan) 10%, var(--pane-solid))',
              }}
            >
              02
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                <ListChecks className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
                Monte um caso guiado ou importe specs
              </span>
              <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
                Use rotinas Essence QA ou o inspetor de seletores ao vivo.
              </span>
            </span>
          </Link>

          <Link
            to={`/executions${projectQuerySuffix}`}
            className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          >
            <span
              className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
              style={{
                borderColor: 'color-mix(in srgb, var(--emerald) 40%, var(--hair))',
                color: 'var(--emerald)',
                background: 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))',
              }}
            >
              03
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
                <PlayCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                Dispare em paralelo e revise vídeos
              </span>
              <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
                Multi-Watch 2×2, latência (ms) e gravações .webm.
              </span>
            </span>
          </Link>
        </div>
      </section>

      {/* Live Active Execution Banner */}
      {(activeRuns.length > 0 || (totals?.active ?? 0) > 0) && (
        <section
          aria-label="Execuções ativas em tempo real"
          className="oc-pane px-4 py-3 flex flex-wrap items-center justify-between gap-3"
          style={{
            borderColor: 'color-mix(in srgb, var(--cyan) 48%, var(--hair))',
            background: 'color-mix(in srgb, var(--cyan) 7%, var(--pane-solid))',
          }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <Activity
              className="w-4 h-4 shrink-0 animate-pulse motion-reduce:animate-none"
              style={{ color: 'var(--cyan)' }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>
                {totals?.active ?? activeRuns.length}{' '}
                {(totals?.active ?? activeRuns.length) === 1
                  ? 'EXECUÇÃO ATIVA AGORA'
                  : 'EXECUÇÕES ATIVAS AGORA'}
              </p>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--muted-2)' }}>
                {lastLiveEvent?.name
                  ? `Último passo: ${lastLiveEvent.name}`
                  : activeRuns[0]?.title
                    ? `${activeRuns[0].title} (${activeRuns[0].projectName})`
                    : 'Stream e telemetria disponíveis no trace viewer.'}
              </p>
            </div>
          </div>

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
        </section>
      )}

      {dashboardQuery.isPending && (
        <div role="status" className="oc-pane p-5 font-mono text-xs" style={{ color: 'var(--muted)' }}>
          CARREGANDO TELEMETRIA DO DASHBOARD...
        </div>
      )}

      {dashboardQuery.isError && (
        <div role="alert" className="oc-pane p-5 flex items-center gap-3 text-xs font-mono" style={{ color: 'var(--brand)' }}>
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Não foi possível carregar os dados do dashboard.</span>
        </div>
      )}

      {data && totals && (
        <>
          {/* 1px Hairline Telemetry Ribbon (4 KPIs) */}
          <section aria-label="Indicadores principais" className="oc-ribbon">
            <div>
              <p className="oc-eyebrow">Taxa de Aprovação</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--emerald)' }}>
                {passRate}%
              </p>
              <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
                {totals.passed} passed · {totals.failed} failed
              </p>
            </div>

            <div>
              <p className="oc-eyebrow">Latência Média</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--cyan)' }}>
                {avgApiLatencyMs > 0 ? `${avgApiLatencyMs}ms` : '—'}
              </p>
              <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
                Endpoints & passos recentes
              </p>
            </div>

            <div>
              <p className="oc-eyebrow">Execuções & Casos</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--ink)' }}>
                {totals.total}
              </p>
              <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
                {totals.active} ativas · {totalCases} casos ({totalDrafts} rasc.)
              </p>
            </div>

            <div>
              <p className="oc-eyebrow">Capacidade da Frota</p>
              <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--ink)' }}>
                {usedSlots}/{totalSlots}
              </p>
              <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
                {onlineAgents.length} de {agentsList.length} agentes online
              </p>
            </div>
          </section>

          {/* Asymmetric Split: 46fr (Activity + QA Hub) | 54fr (Trend + Flakiness + Outcomes) */}
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,46fr)_minmax(0,54fr)]">
            {/* Left Column (46fr): Recent Activity + QA Hub Summary */}
            <div className="space-y-4 min-w-0">
              <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="activity-title">
                <header className="oc-pane-head">
                  <span id="activity-title">[01] ATIVIDADE RECENTE</span>
                  <Link
                    to={`/executions${projectQuerySuffix}`}
                    className="inline-flex items-center gap-1 text-[11px] hover:underline"
                    style={{ color: 'var(--brand)' }}
                  >
                    VER TODAS
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </header>

                {filteredActivity.length === 0 ? (
                  <p className="p-5 text-sm" style={{ color: 'var(--muted-2)' }}>
                    As primeiras rodadas aparecerão aqui assim que forem executadas.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--hair)]">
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
                            <span className="block break-words font-mono font-medium text-xs sm:text-sm" style={{ color: 'var(--ink)' }}>
                              {run.title}
                            </span>
                            <span className="block font-mono text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--muted)' }}>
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
                          <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="oc-pane overflow-hidden" aria-labelledby="qa-hub-card-title">
                <header className="oc-pane-head">
                  <span id="qa-hub-card-title">[02] ACERVO ESSENCE QA HUB</span>
                  <span className="oc-role-badge" data-tone="amber">
                    {qaSprintsCount || 0} SPRINTS
                  </span>
                </header>

                <div className="p-4 space-y-3">
                  <div className="grid grid-cols-3 border border-[var(--hair)] rounded-[4px] divide-x divide-[var(--hair)] text-center">
                    <div className="p-2.5">
                      <p className="font-mono text-lg font-bold tabular-nums">{qaSpecsCount || '—'}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                        Specs
                      </p>
                    </div>
                    <div className="p-2.5">
                      <p className="font-mono text-lg font-bold tabular-nums">{qaRunsCount || '—'}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                        Rodadas
                      </p>
                    </div>
                    <div className="p-2.5">
                      <p className="font-mono text-lg font-bold tabular-nums">{qaEvidencesCount || '—'}</p>
                      <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                        Evidências
                      </p>
                    </div>
                  </div>

                  <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
                    Explore specs Playwright importadas, resultados de homologação, métricas de API e galeria de screenshots.
                  </p>

                  <div className="flex flex-wrap gap-2">
                    <Link to="/app/qa-hub" className="btn-primary text-xs flex-1">
                      <Layers size={14} aria-hidden="true" />
                      <span>Abrir QA Hub</span>
                    </Link>
                    <Link to="/app/evidence" className="btn-secondary text-xs">
                      <span>Evidências</span>
                    </Link>
                  </div>
                </div>
              </section>
            </div>

            {/* Right Column (54fr): Trend Chart + Flakiness + Distribution */}
            <div className="space-y-4 min-w-0">
              <section className="oc-pane overflow-hidden" aria-labelledby="trend-title">
                <header className="oc-pane-head">
                  <span id="trend-title" className="inline-flex items-center gap-2">
                    <TrendingUp className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                    [03] TENDÊNCIA DE EXECUÇÕES (7 DIAS)
                  </span>
                  <Link
                    to="/reports"
                    className="inline-flex items-center gap-1 text-[11px] hover:underline"
                    style={{ color: 'var(--brand)' }}
                  >
                    RELATÓRIOS
                    <ArrowRight size={12} aria-hidden="true" />
                  </Link>
                </header>

                <div className="p-4">
                  {trendData.length === 0 ? (
                    <div
                      className="h-52 rounded-[4px] border border-dashed flex items-center justify-center font-mono text-xs"
                      style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}
                    >
                      Sem histórico suficiente nos últimos 7 dias.
                    </div>
                  ) : (
                    <div className="h-56 w-full min-w-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                          <defs>
                            <linearGradient id="ocPassedGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                              <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                            </linearGradient>
                            <linearGradient id="ocFailedGrad" x1="0" y1="0" x2="0" y2="1">
                              <stop offset="5%" stopColor="#ef4444" stopOpacity={0.32} />
                              <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                            </linearGradient>
                          </defs>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--hair)" vertical={false} />
                          <XAxis
                            dataKey="day"
                            tick={{ fill: 'var(--muted)', fontSize: 11 }}
                            axisLine={{ stroke: 'var(--hair)' }}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fill: 'var(--muted)', fontSize: 11 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            contentStyle={{
                              backgroundColor: 'var(--pane-solid)',
                              borderColor: 'var(--hair)',
                              borderRadius: '6px',
                              color: 'var(--ink)',
                              fontSize: '12px',
                              fontFamily: 'var(--font-mono)',
                            }}
                          />
                          <Area
                            type="monotone"
                            dataKey="Aprovadas"
                            stroke="#22c55e"
                            strokeWidth={2}
                            fill="url(#ocPassedGrad)"
                          />
                          <Area
                            type="monotone"
                            dataKey="Falhas"
                            stroke="#ef4444"
                            strokeWidth={2}
                            fill="url(#ocFailedGrad)"
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </section>

              <div className="grid gap-4 sm:grid-cols-2">
                <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="flaky-title">
                  <header className="oc-pane-head">
                    <span id="flaky-title" className="inline-flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                      INSTABILIDADE
                    </span>
                    <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
                      30D
                    </span>
                  </header>

                  <div className="p-3.5">
                    {flakyTests.length === 0 ? (
                      <div
                        className="flex items-center gap-2 text-xs font-mono"
                        style={{ color: 'var(--muted-2)' }}
                      >
                        <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                        <span>Nenhuma alternância instável detectada.</span>
                      </div>
                    ) : (
                      <ul className="divide-y divide-[var(--hair)]">
                        {flakyTests.map((tc) => (
                          <li key={tc.id} className="py-2 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-mono text-xs font-medium truncate">{tc.title}</p>
                              <p className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
                                {tc.total} runs
                              </p>
                            </div>
                            <span className="oc-role-badge tabular-nums" data-tone="amber">
                              {Math.round(tc.score * 100)}%
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </section>

                <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="outcomes-title">
                  <header className="oc-pane-head">
                    <span id="outcomes-title">DISTRIBUIÇÃO</span>
                    <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
                      TOTAL {totals.total}
                    </span>
                  </header>

                  <dl className="divide-y divide-[var(--hair)] px-3.5 py-1 font-mono text-xs">
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                        <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                        Aprovadas
                      </dt>
                      <dd className="font-semibold tabular-nums" style={{ color: 'var(--emerald)' }}>
                        {totals.passed}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                        <XCircle className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                        Com falha
                      </dt>
                      <dd className="font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>
                        {totals.failed}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                        <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                        Bloqueadas
                      </dt>
                      <dd className="font-semibold tabular-nums" style={{ color: 'var(--amber)' }}>
                        {totals.blocked}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3 py-2">
                      <dt style={{ color: 'var(--muted-2)' }}>Canceladas</dt>
                      <dd className="font-semibold tabular-nums" style={{ color: 'var(--muted)' }}>
                        {totals.cancelled}
                      </dd>
                    </div>
                    {stats?.executions?.avg_duration_ms ? (
                      <div className="flex justify-between gap-3 py-2">
                        <dt style={{ color: 'var(--muted-2)' }}>Duração média</dt>
                        <dd className="font-semibold tabular-nums">
                          {formatDuration(stats.executions.avg_duration_ms)}
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </section>
              </div>
            </div>
          </div>
        </>
      )}
    </article>
  );
}
