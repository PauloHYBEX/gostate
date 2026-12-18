import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router-dom';
import { Activity, AlertTriangle, ArrowRight, BookOpen, PlayCircle, Radio, RefreshCw } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { agentsApi, dashboardApi, qaHubApi, statsApi } from '../lib/api';
import { ephemeralRunPath } from '../features/ephemeral-environments/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import DashboardKpiGrid, { QuickstartBar, type DashboardSummary } from '../features/dashboard/DashboardKpiGrid';
import FleetTelemetryCard from '../features/dashboard/FleetTelemetryCard';
import RecentRunsPanel from '../features/dashboard/RecentRunsPanel';

interface LiveStepBanner {
  execId: string;
  name?: string;
  status?: string;
  timestamp: number;
}

interface RawApiMetricItem {
  durationMs?: unknown;
  duration_ms?: unknown;
  latencyMs?: unknown;
}

interface StatsResponse {
  executions?: {
    pass_rate?: number;
    avg_api_latency_ms?: number;
    avg_duration_ms?: number;
  };
  recent?: Array<{ api_metrics?: string | RawApiMetricItem[] }>;
  last7days?: Array<{ day: string; total: number; passed: number; failed: number }>;
  flaky_tcs?: Array<{ id: string; title: string; score: number; total: number }>;
}

interface AgentFleetRow {
  id: string;
  name: string;
  status: string;
  active_slots?: number;
  max_concurrent?: number;
}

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
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';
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
      (await statsApi.get(activeProjectId ? { project_id: activeProjectId } : undefined)).data as StatsResponse,
    enabled: isAdmin,
    refetchInterval: false,
  });

  const hasEssenceQaAccess = Boolean(
    user &&
      (isAdmin ||
        (dashboardQuery.isSuccess &&
          dashboardQuery.data.projects.some((p) => p.name === 'Essence' || p.name === 'Essence QA')))
  );

  const qaSummaryQuery = useQuery({
    queryKey: ['qa-hub-summary'],
    queryFn: async () => (await qaHubApi.summary()).data,
    enabled: hasEssenceQaAccess,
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
        setLastLiveEvent({ execId: payload.execId, name: payload.name, status: payload.status, timestamp: Date.now() });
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
    return activeProjectId ? list.filter((p) => p.id === activeProjectId) : list;
  }, [data?.projects, activeProjectId]);

  const filteredActivity = useMemo(() => {
    const list = data?.activity ?? [];
    return activeProjectId ? list.filter((r) => r.projectId === activeProjectId) : list;
  }, [data?.activity, activeProjectId]);

  const activeRuns = useMemo(
    () => (data?.activity ?? []).filter((r) => ['queued', 'preparing', 'running', 'paused'].includes(r.status)),
    [data?.activity]
  );

  const totals = data?.executions;
  const totalCases = filteredProjects.reduce((sum, p) => sum + p.cases, 0);
  const totalDrafts = filteredProjects.reduce((sum, p) => sum + p.drafts, 0);

  const passRate = useMemo(() => {
    if (typeof stats?.executions?.pass_rate === 'number') return stats.executions.pass_rate;
    if (!totals) return 0;
    const finished = totals.passed + totals.failed;
    return finished > 0 ? Math.round((totals.passed / finished) * 100) : 0;
  }, [stats?.executions?.pass_rate, totals]);

  const avgApiLatencyMs = useMemo(() => {
    if (typeof stats?.executions?.avg_api_latency_ms === 'number' && stats.executions.avg_api_latency_ms > 0) {
      return Math.round(stats.executions.avg_api_latency_ms);
    }
    const recent = stats?.recent ?? [];
    const latencies: number[] = [];
    for (const item of recent) {
      if (!item.api_metrics) continue;
      try {
        const parsed =
          typeof item.api_metrics === 'string'
            ? (JSON.parse(item.api_metrics) as RawApiMetricItem[])
            : item.api_metrics;
        if (Array.isArray(parsed)) {
          for (const m of parsed) {
            const ms = Number(m?.durationMs ?? m?.duration_ms ?? m?.latencyMs);
            if (Number.isFinite(ms) && ms > 0) latencies.push(ms);
          }
        }
      } catch {
        // ignore invalid metric payload
      }
    }
    if (latencies.length > 0) return Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length);
    return Math.round(stats?.executions?.avg_duration_ms || 0);
  }, [stats?.executions?.avg_api_latency_ms, stats?.executions?.avg_duration_ms, stats?.recent]);

  const trendData = useMemo(
    () =>
      (stats?.last7days ?? []).map((row) => ({
        day: row.day?.slice(5) || row.day,
        Aprovadas: Number(row.passed) || 0,
        Falhas: Number(row.failed) || 0,
        Total: Number(row.total) || 0,
      })),
    [stats?.last7days]
  );

  const flakyTests = stats?.flaky_tcs ?? [];
  const agentsList = (agentsQuery.data?.data?.agents ?? []) as AgentFleetRow[];
  const onlineAgents = agentsList.filter((a) => a.status === 'online' || a.status === 'busy');
  const usedSlots = onlineAgents.reduce((s, a) => s + (Number(a.active_slots) || 0), 0);
  const totalSlots = onlineAgents.reduce((s, a) => s + (Number(a.max_concurrent) || 3), 0);

  const qaSpecsCount = Number(qaSummary?.counts?.specs ?? 0);
  const qaRunsCount = Number(qaSummary?.counts?.runs ?? 0) || (data?.archived ?? []).reduce((s, a) => s + a.reports, 0);
  const qaEvidencesCount = Number(qaSummary?.counts?.evidences ?? 0) || (data?.archived ?? []).reduce((s, a) => s + a.evidence, 0);
  const qaSprintsCount = Number(qaSummary?.counts?.sprints ?? 0) || (Array.isArray(qaSummary?.sprints) ? qaSummary.sprints.length : 0);
  const projectQuerySuffix = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';

  return (
    <article className="page-shell-wide page-transition" aria-labelledby="dashboard-title">
      <header className="page-header">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5 mb-1.5">
            <span className="oc-eyebrow">Cockpit Operacional</span>
            <span className="oc-role-badge" data-tone={liveConnected ? 'emerald' : 'neutral'}>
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

      <QuickstartBar projectQuerySuffix={projectQuerySuffix} />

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
            <Activity className="w-4 h-4 shrink-0 animate-pulse motion-reduce:animate-none" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold tabular-nums" style={{ color: 'var(--ink)' }}>
                {totals?.active ?? activeRuns.length}{' '}
                {(totals?.active ?? activeRuns.length) === 1 ? 'EXECUÇÃO ATIVA AGORA' : 'EXECUÇÕES ATIVAS AGORA'}
              </p>
              <p className="text-xs truncate mt-0.5" style={{ color: 'var(--muted-2)' }}>
                {lastLiveEvent?.name
                  ? `Último passo: ${lastLiveEvent.name}`
                  : activeRuns[0]?.title
                    ? `${activeRuns[0].title} (${activeRuns[0].projectName})`
                    : 'Stream e telemetria disponíveis no visualizador de trace.'}
              </p>
            </div>
          </div>

          {activeRuns[0] && (
            <Link
              to={activeRuns[0].kind === 'ephemeral' ? ephemeralRunPath(activeRuns[0].projectId, activeRuns[0].id) : `/executions/${activeRuns[0].id}`}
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
        <div role="alert" className="oc-pane oc-alert-error">
          <span className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar os dados do dashboard.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void dashboardQuery.refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      )}

      {data && totals && (
        <>
          <DashboardKpiGrid
            passRate={passRate}
            totals={totals}
            avgApiLatencyMs={avgApiLatencyMs}
            totalCases={totalCases}
            totalDrafts={totalDrafts}
            usedSlots={usedSlots}
            totalSlots={totalSlots}
            onlineAgentsCount={onlineAgents.length}
            totalAgentsCount={agentsList.length}
          />

          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,46fr)_minmax(0,54fr)]">
            <RecentRunsPanel
              filteredActivity={filteredActivity}
              projectQuerySuffix={projectQuerySuffix}
              qaSprintsCount={qaSprintsCount}
              qaSpecsCount={qaSpecsCount}
              qaRunsCount={qaRunsCount}
              qaEvidencesCount={qaEvidencesCount}
            />
            <FleetTelemetryCard
              trendData={trendData}
              flakyTests={flakyTests}
              totals={totals}
              avgDurationMs={stats?.executions?.avg_duration_ms}
            />
          </div>
        </>
      )}
    </article>
  );
}
