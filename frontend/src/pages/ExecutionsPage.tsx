import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  executionsApi,
  projectsApi,
  agentsApi,
  suitesApi,
  testPlansApi,
  environmentsApi,
} from '../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { formatDate, formatDuration, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  PlayCircle,
  RefreshCw,
  X,
  Loader2,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Box,
  ChevronsLeft,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Columns2,
  Download,
  Filter,
  Layers,
  LayoutGrid,
  List,
  Pin,
  PinOff,
  Sliders,
  Zap,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import TechnicalDialog from '../components/TechnicalDialog';
import { navigateWithTransition } from '../lib/viewTransition';
import EphemeralExecutions from '../features/ephemeral-environments/EphemeralExecutions';
import { execEngineApi, type BatchRecord } from '../features/executions/api';
import MultiWatchGrid from '../features/executions/MultiWatchGrid';
import RerunWithBaseModal from '../features/executions/RerunWithBaseModal';

const STATUS_FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: 'running', label: 'Executando' },
  { key: 'passed', label: 'Passou' },
  { key: 'failed', label: 'Falhou' },
  { key: 'queued', label: 'Na fila' },
  { key: 'error', label: 'Erro' },
  { key: 'cancelled', label: 'Cancelado' },
] as const;

const PAGE_SIZE_OPTIONS = [9, 20, 50] as const;
const VISIBLE_PAGES = 4;

function StatusDot({ status }: { status: string }) {
  if (status === 'running')
    return (
      <span className="flex items-center gap-1 text-sky-500 dark:text-sky-400">
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span className="text-xs font-medium">Executando</span>
      </span>
    );
  if (status === 'passed')
    return (
      <span className="flex items-center gap-1 text-[var(--success)]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Passou</span>
      </span>
    );
  if (status === 'failed')
    return (
      <span className="flex items-center gap-1 text-[var(--error)]">
        <XCircle className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Falhou</span>
      </span>
    );
  if (status === 'queued')
    return (
      <span className="flex items-center gap-1 text-[var(--warning)]">
        <Clock className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Na fila</span>
      </span>
    );
  if (status === 'error')
    return (
      <span className="flex items-center gap-1 text-orange-500 dark:text-orange-400">
        <AlertCircle className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Erro</span>
      </span>
    );
  return <span className={`${statusBadgeClass(status)} text-xs`}>{statusLabel(status)}</span>;
}

export default function ExecutionsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const [filterStatus, setFilterStatus] = useState<string>('all');
  const [search, setSearch] = useSearchParams();
  const filterProject = search.get('projectId') ?? '';
  const setFilterProject = (projectId: string) => {
    const next = new URLSearchParams(search);
    if (projectId) next.set('projectId', projectId);
    else next.delete('projectId');
    setSearch(next, { replace: true });
  };
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(9);
  const [compareSet, setCompareSet] = useState<Set<string>>(new Set());
  const [showCompare, setShowCompare] = useState(false);
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [showBatchModal, setShowBatchModal] = useState(false);
  const [expandedBatchId, setExpandedBatchId] = useState<string | null>(null);
  const [showEphemeral, setShowEphemeral] = useState(false);
  const [rerunTarget, setRerunTarget] = useState<{ executionId?: string; testCaseId?: string | null; title?: string } | null>(null);
  const [viewMode, setViewMode] = useState<'list' | 'multiwatch'>('list');
  const [pinnedIds, setPinnedIds] = useState<string[]>([]);

  const togglePin = (id: string, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setPinnedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      return [...prev, id].slice(-4);
    });
  };

  const toggleCompare = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCompareSet((prev) => {
      const n = new Set(prev);
      if (n.has(id)) n.delete(id);
      else if (n.size < 2) n.add(id);
      return n;
    });
  };

  const queryParams = {
    limit: pageSize,
    offset: (page - 1) * pageSize,
    ...(filterStatus !== 'all' && { status: filterStatus }),
    ...(filterProject && { project_id: filterProject }),
    ...(dateFrom && { date_from: dateFrom }),
    ...(dateTo && { date_to: dateTo }),
  };

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['executions', queryParams],
    queryFn: () => executionsApi.list(queryParams),
    refetchInterval: (q) => {
      const list = q.state.data?.data?.executions || [];
      const hasActive = list.some((e: any) => e.status === 'running' || e.status === 'queued' || e.status === 'paused');
      return hasActive && !getSharedSocket()?.connected ? 5000 : false;
    },
  });

  const { data: batchesData } = useQuery({
    queryKey: ['execution-batches', filterProject],
    queryFn: async () => (await execEngineApi.listBatches({ project_id: filterProject || undefined, limit: 8 })).data,
    refetchInterval: (q) => {
      const list = q.state.data?.batches || [];
      const hasActive = list.some((b: any) => b.status === 'running' || b.status === 'queued');
      return hasActive && !getSharedSocket()?.connected ? 4000 : false;
    },
    retry: false,
  });

  const { data: expandedBatchDetail } = useQuery({
    queryKey: ['execution-batch-detail', expandedBatchId],
    queryFn: async () => (await execEngineApi.getBatch(expandedBatchId!)).data,
    enabled: Boolean(expandedBatchId),
    refetchInterval: (q) => {
      const b = q.state.data?.batch;
      const hasActive = Boolean(b && (b.status === 'running' || b.status === 'queued'));
      return Boolean(expandedBatchId) && hasActive && !getSharedSocket()?.connected ? 3000 : false;
    },
  });

  const { data: projectsData } = useQuery({ queryKey: ['projects'], queryFn: () => projectsApi.list() });
  const projects: any[] = projectsData?.data?.projects || [];
  const onlyProject = projects.length === 1 ? (projects[0].id as string) : '';
  useEffect(() => {
    if (filterProject || !onlyProject) return;
    const next = new URLSearchParams(search);
    next.set('projectId', onlyProject);
    setSearch(next, { replace: true });
  }, [filterProject, onlyProject, search, setSearch]);

  const pageExecutions: any[] = data?.data?.executions || [];
  const total: number = data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => {
    setPage(1);
  }, [filterStatus, filterProject, pageSize, dateFrom, dateTo]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages, page]);

  const filtered = pageExecutions;

  const getPageNumbers = () => {
    if (totalPages <= VISIBLE_PAGES) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    let start = Math.max(1, page - Math.floor(VISIBLE_PAGES / 2));
    let end = start + VISIBLE_PAGES - 1;
    if (end > totalPages) {
      end = totalPages;
      start = Math.max(1, end - VISIBLE_PAGES + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  };

  const quickRerun = useMutation({
    mutationFn: (execId: string) => execEngineApi.rerunExecution(execId, {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      toast.success('Re-execução iniciada');
      if (res.data?.execution?.id) navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao re-executar'),
  });

  const cancel = useMutation({
    mutationFn: (id: string) => executionsApi.cancel(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['executions'] }),
  });

  const cancelBatch = useMutation({
    mutationFn: (id: string) => execEngineApi.cancelBatch(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['execution-batches'] });
      qc.invalidateQueries({ queryKey: ['executions'] });
      toast.info('Lote paralelo cancelado');
    },
  });

  const rerunFailed = useMutation({
    mutationFn: async () => {
      const { data: agentsData } = await agentsApi.list();
      const agent = (agentsData?.agents || []).find((a: any) => a.status === 'online');
      if (!agent) throw new Error('Nenhum agente online disponível');
      const failedInView = filtered.filter((e) => (e.status === 'failed' || e.status === 'error') && e.test_case_id);
      const uniqueTcIds = [...new Set(failedInView.map((e: any) => e.test_case_id))];
      if (uniqueTcIds.length === 0) throw new Error('Nenhum caso de teste com falha nesta visão');
      await Promise.all(
        uniqueTcIds.map((tcId: any) =>
          executionsApi.create({ test_case_id: tcId, browsers: ['chromium'], video_enabled: true, screenshot_enabled: true })
        )
      );
      return uniqueTcIds.length;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      toast.success(`${count} caso${count !== 1 ? 's' : ''} re-executado${count !== 1 ? 's' : ''}`);
    },
    onError: (e: any) => toast.error(e?.message || 'Erro ao re-executar'),
  });

  const failedCount = pageExecutions.filter((e) => e.status === 'failed' || e.status === 'error').length;

  const exportCSV = () => {
    const headers = ['ID', 'Status', 'Caso / Script', 'Projeto', 'Browser', 'Agente', 'Duração (ms)', 'Iniciado'];
    const rows = pageExecutions.map((e) => [
      e.id,
      e.status,
      e.tc_title || e.script_filename || '',
      e.project_name || '',
      (() => {
        try {
          return JSON.parse(e.browsers)?.[0] || '';
        } catch {
          return e.browsers || '';
        }
      })(),
      e.agent_name || '',
      e.duration_ms ?? '',
      e.created_at || '',
    ]);
    const csv = [headers, ...rows].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `execucoes_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useThrottledQueryInvalidation(
    ['exec:created', 'exec:started', 'exec:finished', 'exec:update', 'exec:cancelled', 'batch:update'],
    [
      ['executions'],
      ['execution-batches'],
      ...(expandedBatchId ? [['execution-batch-detail', expandedBatchId]] : []),
    ],
    800
  );

  const pageNums = getPageNumbers();
  const batches: BatchRecord[] = batchesData?.batches || [];

  return (
    <div className="page-shell-wide">
      {/* Header */}
      <div className="page-header">
        <div className="min-w-0 space-y-1">
          <span className="oc-eyebrow">Monitoramento &amp; Execução</span>
          <h1 className="text-[var(--text)]">Execuções &amp; Lotes Paralelos</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Dispare suítes em paralelo (1x–10x), acompanhe até 4 streams simultâneos no Multi-Watch 2×2 ou audite o histórico.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <div className="inline-flex rounded-md border border-[var(--border)] bg-[var(--deep)] p-0.5" role="group" aria-label="Modo de visualização">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              aria-pressed={viewMode === 'list'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'list' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <List className="w-3.5 h-3.5" /> Lista Hairline
            </button>
            <button
              type="button"
              onClick={() => setViewMode('multiwatch')}
              aria-pressed={viewMode === 'multiwatch'}
              className={`inline-flex items-center gap-1.5 rounded px-2.5 py-1.5 font-mono text-xs font-semibold transition-colors cursor-pointer ${
                viewMode === 'multiwatch' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" /> Multi-Watch 2×2
            </button>
          </div>
          <button
            type="button"
            onClick={() => setShowBatchModal(true)}
            className="btn-primary shrink-0 w-full sm:w-auto"
          >
            <Zap className="w-4 h-4" />
            <span>Execução em Lote (Paralela)</span>
          </button>
        </div>
      </div>

      {viewMode === 'multiwatch' && (
        <MultiWatchGrid
          executions={pageExecutions}
          pinnedIds={pinnedIds}
          onTogglePin={(id) => togglePin(id)}
          onOpenExecution={(id) => navigateWithTransition(navigate, `/executions/${id}`)}
        />
      )}

      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="execution-project" className="text-sm font-semibold text-[var(--text)]">
          Projeto
        </label>
        {projects.length > 0 && (
          <select
            id="execution-project"
            className="input text-sm py-1.5 px-3 w-full sm:max-w-sm"
            value={filterProject}
            onChange={(e) => setFilterProject(e.target.value)}
          >
            {(projects.length > 1 || !filterProject) && <option value="">Todos os projetos</option>}
            {projects.map((p: any) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Parallel Batches Strip */}
      {batches.length > 0 && (
        <section aria-label="Lotes paralelos recentes" className="card p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-[var(--primary)]" />
              <h2 className="text-sm font-semibold text-[var(--text)]">Lotes Paralelos ({batches.length})</h2>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {batches.map((b) => {
              const totalItems = Math.max(1, b.total_items || 0);
              const passedPct = Math.round(((b.passed_items || 0) / totalItems) * 100);
              const failedPct = Math.round(((b.failed_items || 0) / totalItems) * 100);
              const isOpen = expandedBatchId === b.id;
              return (
                <div key={b.id} className="cv-auto rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--text)] truncate">
                          {b.label || `Lote #${b.id.slice(0, 8)}`}
                        </span>
                        <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--primary)]">
                          {b.max_parallel}x
                        </span>
                        <span className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                          {b.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {formatDate(b.created_at)} · {b.passed_items || 0}/{b.total_items || 0} passou
                        {b.failed_items > 0 ? ` · ${b.failed_items} falhou` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {(b.status === 'queued' || b.status === 'running') && (
                        <button
                          type="button"
                          onClick={() => cancelBatch.mutate(b.id)}
                          className="btn-ghost p-1 text-[var(--error)]"
                          title="Cancelar lote"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedBatchId(isOpen ? null : b.id)}
                        className="btn-ghost p-1"
                        title={isOpen ? 'Recolher execuções' : 'Ver execuções do lote'}
                      >
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full overflow-hidden flex bg-[var(--surface-3)]">
                    <div className="bg-emerald-500 h-full transition-all" style={{ width: `${passedPct}%` }} />
                    <div className="bg-rose-500 h-full transition-all" style={{ width: `${failedPct}%` }} />
                  </div>
                  {isOpen && expandedBatchDetail?.batch.id === b.id && (
                    <div className="border-t border-[var(--border)] pt-2 space-y-1 max-h-44 overflow-y-auto">
                      {(expandedBatchDetail.executions || []).map((ex: any) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => navigate(`/executions/${ex.id}`)}
                          className="w-full flex items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-[var(--surface-1)] cursor-pointer"
                        >
                          <span className="truncate text-[var(--text)]">{ex.tc_title || `#${ex.id.slice(0, 8)}`}</span>
                          <StatusDot status={ex.status} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {filterProject && projects.some((project) => project.id === filterProject) && (
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowEphemeral((v) => !v)}
            className="btn-secondary min-h-9 py-1.5 text-xs"
          >
            {showEphemeral ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showEphemeral ? 'Ocultar Execuções Efêmeras Kiri' : 'Exibir Execuções Efêmeras Kiri'}</span>
          </button>
          {showEphemeral && <EphemeralExecutions key={filterProject} projectId={filterProject} />}
        </div>
      )}

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-semibold text-[var(--text)]">Execuções por caso ou script</h2>
        <div className="flex flex-wrap items-center gap-2">
          {compareSet.size === 2 && (
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs"
              onClick={() => setShowCompare(true)}
            >
              <Columns2 className="w-3.5 h-3.5 text-[var(--primary)]" /> Comparar selecionadas
            </button>
          )}
          {compareSet.size > 0 && (
            <button
              type="button"
              className="text-xs px-2 py-1.5 rounded-lg text-[var(--text-muted)]"
              onClick={() => setCompareSet(new Set())}
            >
              <X className="w-3 h-3 inline mr-1" />Limpar ({compareSet.size}/2)
            </button>
          )}
          {failedCount > 0 && (
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs disabled:opacity-50"
              disabled={rerunFailed.isPending}
              onClick={() => rerunFailed.mutate()}
            >
              {rerunFailed.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              Re-executar falhos ({failedCount})
            </button>
          )}
          <button type="button" className="btn-secondary min-h-9 py-1.5 text-xs" onClick={exportCSV}>
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" className="btn-ghost flex items-center gap-2 text-sm" onClick={() => refetch()}>
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
      </header>

      {/* Telemetry Ribbon */}
      {total > 0 &&
        (() => {
          const allTotal: number = total;
          const runningCount = pageExecutions.filter((e) => e.status === 'running' || e.status === 'queued').length;
          const passedCount = pageExecutions.filter((e) => e.status === 'passed').length;
          const failedCount2 = pageExecutions.filter((e) => e.status === 'failed').length;
          const pr = pageExecutions.length > 0 ? Math.round((passedCount / pageExecutions.length) * 100) : 0;
          return (
            <div className="oc-ribbon flex-shrink-0">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider mb-1 text-[var(--muted)]">Aprovação (Página)</p>
                <div className="flex items-center gap-2">
                  <span className={`text-lg font-bold font-mono tabular-nums ${pr >= 80 ? 'text-[var(--success)]' : pr >= 50 ? 'text-[var(--warning)]' : 'text-[var(--error)]'}`}>
                    {pr}%
                  </span>
                  <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-[var(--border)]">
                    <div className={`h-full rounded-full ${pr >= 80 ? 'bg-emerald-500' : pr >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`} style={{ width: `${pr}%` }} />
                  </div>
                </div>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">Passaram</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[var(--success)]">{passedCount}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">Falharam</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[var(--error)]">{failedCount2}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider mb-0.5 text-[var(--muted)]">Total Filtrado</p>
                <p className={`text-lg font-bold font-mono tabular-nums ${runningCount > 0 ? 'text-[var(--primary)]' : 'text-[var(--text)]'}`}>
                  {allTotal}
                </p>
              </div>
            </div>
          );
        })()}

      {/* Filters */}
      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <label className="col-span-2 grid gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          Status
          <select className="input h-10 w-full" value={filterStatus} onChange={(event) => setFilterStatus(event.target.value)}>
            {STATUS_FILTERS.map((status) => (
              <option key={status.key} value={status.key}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          De
          <input type="date" className="input h-10 w-full min-w-0" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          Até
          <input type="date" className="input h-10 w-full min-w-0" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
        </label>
        {(filterStatus !== 'all' || dateFrom || dateTo) && (
          <button
            type="button"
            className="btn-ghost h-10"
            onClick={() => {
              setFilterStatus('all');
              setDateFrom('');
              setDateTo('');
            }}
          >
            Limpar filtros
          </button>
        )}
      </div>

      {/* Table area */}
      {isLoading ? (
        <div className="flex justify-center py-12 flex-shrink-0">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-12 text-center flex-shrink-0">
          {filterStatus === 'all' && !filterProject && !dateFrom && !dateTo ? (
            <>
              <PlayCircle className="w-10 h-10 mx-auto mb-3 text-[var(--text-muted)]" />
              <p className="font-medium text-[var(--text)]">Nenhuma execução ainda</p>
              <p className="text-sm mt-1 text-[var(--text-muted)]">Execute um caso de teste ou lote paralelo para ver os resultados aqui</p>
              <button className="btn-primary mt-4 text-sm mx-auto" onClick={() => setShowBatchModal(true)}>
                <Zap className="w-4 h-4" /> Disparar lote paralelo
              </button>
            </>
          ) : (
            <>
              <Filter className="w-10 h-10 mx-auto mb-3 text-[var(--text-muted)]" />
              <p className="font-medium text-[var(--text)]">Nenhuma execução encontrada</p>
              <p className="text-sm mt-1 text-[var(--text-muted)]">Tente ajustar os filtros aplicados</p>
              <button
                className="btn-ghost mt-4 text-sm mx-auto"
                onClick={() => {
                  setFilterStatus('all');
                  setFilterProject('');
                  setDateFrom('');
                  setDateTo('');
                }}
              >
                <X className="w-4 h-4 inline mr-1" /> Limpar filtros
              </button>
            </>
          )}
        </div>
      ) : (
        <div className="oc-ledger flex-shrink-0">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-sm">
              <thead>
                <tr className="border-b text-left border-[var(--border)]">
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-32 text-[var(--text-muted)]">Status</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)]">Caso / Script</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-32 text-[var(--text-muted)]">Projeto</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-24 text-[var(--text-muted)]">Browser</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-32 text-[var(--text-muted)]">Agente</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-24 text-[var(--text-muted)]">Duração</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider w-36 text-[var(--text-muted)]">Iniciado</th>
                  <th className="px-4 py-3 w-20"></th>
                </tr>
              </thead>
              <tbody>
                {pageExecutions.map((exec) => (
                  <tr
                    key={exec.id}
                    className={`cv-auto border-b border-[var(--border)] transition-colors cursor-pointer group hover:bg-[var(--surface-2)] ${
                      compareSet.has(exec.id) ? 'ring-1 ring-inset ring-sky-500/40 bg-sky-500/5' : ''
                    }`}
                    onClick={() => navigateWithTransition(navigate, `/executions/${exec.id}`)}
                  >
                    <td className="px-4 py-3">
                      <StatusDot status={exec.status} />
                    </td>
                    <td className="px-4 py-3 max-w-[240px]">
                      <p className="font-medium truncate text-[var(--text)]">
                        {exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}
                      </p>
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                        {exec.suite_name && <p className="text-xs truncate text-[var(--text-muted)]">{exec.suite_name}</p>}
                        {(exec.ephemeral_name || exec.execution_mode === 'ephemeral') && (
                          <span className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-600 dark:text-cyan-300">
                            <Box className="w-2.5 h-2.5" /> {exec.ephemeral_name || 'Efêmero'}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-xs truncate text-[var(--text-muted)]">{exec.project_name || '—'}</td>
                    <td className="px-4 py-3 text-xs">
                      {exec.browsers ? (
                        <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text-muted)] border border-[var(--border)]">
                          {(() => {
                            try {
                              return JSON.parse(exec.browsers)[0];
                            } catch {
                              return exec.browsers;
                            }
                          })()}
                        </span>
                      ) : (
                        <span className="text-[var(--text-muted)]">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs truncate text-[var(--text-muted)]">{exec.agent_name || '—'}</td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text)] tabular-nums">{formatDuration(exec.duration_ms)}</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{formatDate(exec.created_at)}</td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className={`p-1.5 rounded transition-all ${
                            pinnedIds.includes(exec.id)
                              ? 'text-[var(--primary)] bg-[var(--primary)]/15'
                              : 'opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] text-[var(--text-muted)]'
                          }`}
                          onClick={(e) => {
                            togglePin(exec.id, e);
                            if (viewMode !== 'multiwatch') setViewMode('multiwatch');
                          }}
                          title={pinnedIds.includes(exec.id) ? 'Desafixar do Multi-Watch' : 'Fixar no Multi-Watch 2×2'}
                          aria-label={pinnedIds.includes(exec.id) ? 'Desafixar do Multi-Watch' : 'Fixar no Multi-Watch 2×2'}
                        >
                          {pinnedIds.includes(exec.id) ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                        </button>
                        <button
                          type="button"
                          className={`p-1.5 rounded transition-all ${
                            compareSet.has(exec.id)
                              ? 'text-sky-500 bg-sky-500/15'
                              : 'opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-sky-500/10 hover:text-sky-500 text-[var(--text-muted)]'
                          } ${compareSet.size >= 2 && !compareSet.has(exec.id) ? 'opacity-20 pointer-events-none' : ''}`}
                          onClick={(e) => toggleCompare(exec.id, e)}
                          title={compareSet.has(exec.id) ? 'Remover da comparação' : 'Selecionar para comparar'}
                        >
                          <Columns2 className="w-3.5 h-3.5" />
                        </button>
                        {['queued', 'running'].includes(exec.status) && (
                          <button
                            type="button"
                            className="p-1.5 rounded hover:bg-rose-500/10 hover:text-rose-500 text-[var(--text-muted)]"
                            onClick={(e) => {
                              e.stopPropagation();
                              cancel.mutate(exec.id);
                            }}
                            title="Cancelar"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!['queued', 'running', 'paused'].includes(exec.status) && (exec.test_case_id || exec.script_id) && (
                          <>
                            <button
                              type="button"
                              className="p-1.5 rounded hover:bg-emerald-500/10 hover:text-[var(--success)] text-[var(--text-muted)]"
                              onClick={(e) => {
                                e.stopPropagation();
                                quickRerun.mutate(exec.id);
                              }}
                              title="Re-executar agora"
                            >
                              <RotateCcw className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              className="p-1.5 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                              onClick={(e) => {
                                e.stopPropagation();
                                setRerunTarget({
                                  executionId: exec.id,
                                  testCaseId: exec.test_case_id,
                                  title: exec.tc_title || exec.script_filename,
                                });
                              }}
                              title="Alterar base & re-executar"
                            >
                              <Sliders className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          className="p-1.5 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(`/executions/${exec.id}`);
                          }}
                          title="Ver detalhes"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between px-4 py-3 border-t border-[var(--border)] gap-3">
            <div className="flex items-center gap-3">
              <span className="text-xs text-[var(--text-muted)]">
                {total === 0 ? '0' : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)}`} de {total}
              </span>
              <select
                className="text-xs rounded-md px-2 py-1 border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] outline-none"
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
              >
                {PAGE_SIZE_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n} por página
                  </option>
                ))}
              </select>
            </div>

            {totalPages > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]"
                  disabled={page === 1}
                  onClick={() => setPage(1)}
                  title="Primeira página"
                >
                  <ChevronsLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]"
                  disabled={page === 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  title="Página anterior"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                {pageNums.map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setPage(n)}
                    className={`w-7 h-7 text-xs rounded font-medium ${
                      n === page ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {n}
                  </button>
                ))}
                <button
                  type="button"
                  className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]"
                  disabled={page === totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  title="Próxima página"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {showCompare && compareSet.size === 2 && (
        <CompareModal ids={Array.from(compareSet)} allExecs={pageExecutions} onClose={() => setShowCompare(false)} />
      )}

      {showBatchModal && (
        <LaunchBatchModal
          projects={projects}
          initialProjectId={filterProject}
          onClose={() => setShowBatchModal(false)}
          onLaunched={() => {
            qc.invalidateQueries({ queryKey: ['execution-batches'] });
            qc.invalidateQueries({ queryKey: ['executions'] });
            setShowBatchModal(false);
          }}
        />
      )}

      <RerunWithBaseModal
        open={Boolean(rerunTarget)}
        onClose={() => setRerunTarget(null)}
        executionId={rerunTarget?.executionId}
        testCaseId={rerunTarget?.testCaseId}
        defaultTitle={rerunTarget?.title}
      />
    </div>
  );
}

function LaunchBatchModal({
  projects,
  initialProjectId,
  onClose,
  onLaunched,
}: {
  projects: any[];
  initialProjectId: string;
  onClose: () => void;
  onLaunched: () => void;
}) {
  const toast = useToast();
  const [projectId, setProjectId] = useState(initialProjectId || projects[0]?.id || '');
  const [targetType, setTargetType] = useState<'suite' | 'plan'>('suite');
  const [targetId, setTargetId] = useState('');
  const [environmentId, setEnvironmentId] = useState('');
  const [browser, setBrowser] = useState('chromium');
  const [maxParallel, setMaxParallel] = useState(3);
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenshotEnabled, setScreenshotEnabled] = useState(true);

  const { data: suitesData } = useQuery({
    queryKey: ['batch-suites', projectId],
    queryFn: () => suitesApi.list(projectId),
    enabled: Boolean(projectId),
  });
  const { data: plansData } = useQuery({
    queryKey: ['batch-plans', projectId],
    queryFn: () => testPlansApi.list(projectId),
    enabled: Boolean(projectId),
  });
  const { data: envsData } = useQuery({
    queryKey: ['batch-envs', projectId],
    queryFn: () => environmentsApi.list(projectId),
    enabled: Boolean(projectId),
  });

  const suites: any[] = suitesData?.data?.suites || [];
  const plans: any[] = plansData?.data?.items || [];
  const envs: any[] = envsData?.data?.items || [];

  const launchMutation = useMutation({
    mutationFn: () =>
      execEngineApi.createBatch({
        project_id: projectId,
        ...(targetType === 'suite' ? { suite_id: targetId } : { test_plan_id: targetId }),
        ...(environmentId ? { environment_id: environmentId } : {}),
        max_parallel: maxParallel,
        browsers: [browser],
        video_enabled: videoEnabled,
        screenshot_enabled: screenshotEnabled,
        trigger_source: targetType === 'suite' ? 'suite' : 'plan',
      }),
    onSuccess: (res) => {
      toast.success(`Lote paralelo criado (${res.data.executions?.length || res.data.batch.total_items} execuções, ${maxParallel}x)`);
      onLaunched();
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao lançar lote paralelo'),
  });

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      size="md"
      eyebrow="Orquestração Paralela"
      title="Execução em Lote (Paralela)"
      ariaLabel="Lançar lote paralelo"
      footer={
        <>
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={!projectId || !targetId || launchMutation.isPending}
            onClick={() => launchMutation.mutate()}
            className="btn-primary flex-1"
          >
            {launchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
            <span>Disparar {maxParallel}x</span>
          </button>
        </>
      }
    >
        <div className="space-y-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Projeto
            <select
              className="input mt-1"
              value={projectId}
              onChange={(e) => {
                setProjectId(e.target.value);
                setTargetId('');
                setEnvironmentId('');
              }}
            >
              <option value="">Selecione um projeto</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => {
                setTargetType('suite');
                setTargetId('');
              }}
              className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                targetType === 'suite'
                  ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
              }`}
            >
              Suíte / Coleção
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('plan');
                setTargetId('');
              }}
              className={`rounded-lg border py-2 text-xs font-semibold cursor-pointer ${
                targetType === 'plan'
                  ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
              }`}
            >
              Plano de Teste
            </button>
          </div>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            {targetType === 'suite' ? 'Suíte' : 'Plano de Teste'}
            <select className="input mt-1" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">Selecione…</option>
              {(targetType === 'suite' ? suites : plans).map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Ambiente
              <select className="input mt-1" value={environmentId} onChange={(e) => setEnvironmentId(e.target.value)}>
                <option value="">Padrão</option>
                {envs.map((env) => (
                  <option key={env.id} value={env.id}>
                    {env.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-xs font-medium text-[var(--text-muted)]">
              Browser
              <select className="input mt-1" value={browser} onChange={(e) => setBrowser(e.target.value)}>
                <option value="chromium">Chromium</option>
                <option value="firefox">Firefox</option>
                <option value="webkit">WebKit</option>
              </select>
            </label>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[var(--text-muted)]">Testes simultâneos (`max_parallel`)</span>
              <span className="font-mono font-bold text-[var(--primary)] tabular-nums">{maxParallel}x</span>
            </div>
            <input
              type="range"
              min={1}
              max={10}
              value={maxParallel}
              onChange={(e) => setMaxParallel(Number(e.target.value))}
              className="w-full accent-[var(--action)]"
            />
          </div>

          <div className="flex flex-wrap gap-4 pt-1">
            <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
              <input type="checkbox" checked={screenshotEnabled} onChange={(e) => setScreenshotEnabled(e.target.checked)} />
              Screenshots
            </label>
            <label className="flex items-center gap-2 text-xs text-[var(--text)] cursor-pointer">
              <input type="checkbox" checked={videoEnabled} onChange={(e) => setVideoEnabled(e.target.checked)} />
              Vídeo
            </label>
          </div>
        </div>
    </TechnicalDialog>
  );
}

function ComparePanel({ exec }: { exec: any }) {
  const { data } = useQuery({
    queryKey: ['execution-detail', exec.id],
    queryFn: () => executionsApi.get(exec.id),
  });
  const detail = data?.data;
  const steps: any[] = detail?.steps || [];

  return (
    <div className="flex flex-col gap-3 h-full overflow-y-auto">
      <div className="rounded-lg p-3 space-y-1 bg-[var(--surface-3)]">
        <div className="flex items-center gap-2 flex-wrap">
          <StatusDot status={exec.status} />
          <span className="text-xs font-medium truncate text-[var(--text)]">
            {exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-[var(--text-muted)]">
          <span>
            ID: <code className="font-mono">#{exec.id.slice(0, 8)}</code>
          </span>
          <span>Duração: {formatDuration(exec.duration_ms)}</span>
          <span>Agente: {exec.agent_name || '—'}</span>
          <span>Iniciado: {formatDate(exec.created_at)}</span>
        </div>
      </div>

      {steps.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Steps ({steps.length})</p>
          {steps.map((s: any, i: number) => (
            <div key={s.id || i} className="flex items-start gap-2 px-2 py-1.5 rounded text-xs bg-[var(--surface-2)]">
              <span className="flex-shrink-0 mt-0.5">
                {s.status === 'passed' ? (
                  <CheckCircle2 className="w-3 h-3 text-[var(--success)]" />
                ) : s.status === 'failed' ? (
                  <XCircle className="w-3 h-3 text-[var(--error)]" />
                ) : (
                  <Clock className="w-3 h-3 text-[var(--text-muted)]" />
                )}
              </span>
              <div className="flex-1 min-w-0">
                <span className="truncate block text-[var(--text)]">{s.name || s.action || `Step ${i + 1}`}</span>
                {s.error_message && <span className="text-[var(--error)] block mt-0.5 truncate">{s.error_message}</span>}
              </div>
              {s.duration_ms != null && (
                <span className="flex-shrink-0 font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-center py-4 text-[var(--text-muted)]">{detail ? 'Sem steps registrados' : 'Carregando...'}</p>
      )}
    </div>
  );
}

function CompareModal({ ids, allExecs, onClose }: { ids: string[]; allExecs: any[]; onClose: () => void }) {
  const execA = allExecs.find((e) => e.id === ids[0]);
  const execB = allExecs.find((e) => e.id === ids[1]);
  if (!execA || !execB) return null;

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      size="full"
      eyebrow="Comparação Lado a Lado"
      title="Comparação de Execuções"
      ariaLabel="Comparação de Execuções"
    >
        <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
          {[execA, execB].map((exec, idx) => (
            <div key={exec.id} className="p-2 sm:p-3 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
                <span className="oc-role-badge" data-tone={idx === 0 ? 'crimson' : 'cyan'}>{idx === 0 ? 'A' : 'B'}</span>
                <span className="truncate">{exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}</span>
              </div>
              <ComparePanel exec={exec} />
            </div>
          ))}
        </div>
    </TechnicalDialog>
  );
}
