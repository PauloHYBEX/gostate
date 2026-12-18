import { useEffect, useState, type MouseEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Filter, LayoutGrid, List, Loader2, PlayCircle, RefreshCw, X, Zap } from 'lucide-react';
import { extractApiError } from '@shared/formatters';
import { navigateWithTransition } from '@shared/viewTransition';
import { executionsApi, projectsApi, agentsApi, type Execution } from '../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { execEngineApi, type BatchRecord } from '../features/executions/api';
import MultiWatchGrid from '../features/executions/MultiWatchGrid';
import RerunWithBaseModal from '../features/executions/RerunWithBaseModal';
import LaunchBatchModal, { type ProjectOption } from '../features/executions/LaunchBatchModal';
import { CompareModal } from '../features/executions/ComparePanel';
import ExecutionsFilterBar from '../features/executions/ExecutionsFilterBar';
import ExecutionsLedgerTable, { parseFirstBrowser } from '../features/executions/ExecutionsLedgerTable';

export default function ExecutionsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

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

  const togglePin = (id: string, e?: MouseEvent) => {
    e?.stopPropagation();
    setPinnedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id].slice(-4)));
  };

  const toggleCompare = (id: string, e: MouseEvent) => {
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

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['executions', queryParams],
    queryFn: () => executionsApi.list(queryParams),
    refetchInterval: (q) => {
      const list = (q.state.data?.data?.executions || []) as Execution[];
      const hasActive = list.some((e) => e.status === 'running' || e.status === 'queued' || e.status === 'paused');
      return hasActive && !getSharedSocket()?.connected ? 5000 : false;
    },
  });

  const { data: batchesData } = useQuery({
    queryKey: ['execution-batches', filterProject],
    queryFn: async () => (await execEngineApi.listBatches({ project_id: filterProject || undefined, limit: 8 })).data,
    refetchInterval: (q) => {
      const list = q.state.data?.batches || [];
      const hasActive = list.some((b) => b.status === 'running' || b.status === 'queued');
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
  const projects = (projectsData?.data?.projects || []) as ProjectOption[];
  const onlyProject = projects.length === 1 ? projects[0].id : '';
  useEffect(() => {
    if (filterProject || !onlyProject) return;
    const next = new URLSearchParams(search);
    next.set('projectId', onlyProject);
    setSearch(next, { replace: true });
  }, [filterProject, onlyProject, search, setSearch]);

  const pageExecutions = (data?.data?.executions || []) as Execution[];
  const total: number = data?.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  useEffect(() => setPage(1), [filterStatus, filterProject, pageSize, dateFrom, dateTo]);
  useEffect(() => {
    if (page > totalPages) setPage(totalPages);
  }, [totalPages, page]);

  const quickRerun = useMutation({
    mutationFn: (execId: string) => execEngineApi.rerunExecution(execId, {}),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      toast.success('Re-execução iniciada');
      if (res.data?.execution?.id) navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao re-executar')),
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
      const agent = ((agentsData?.agents || []) as Array<{ status: string }>).find((a) => a.status === 'online');
      if (!agent) throw new Error('Nenhum agente online disponível');
      const failedInView = pageExecutions.filter((e) => (e.status === 'failed' || e.status === 'error') && e.test_case_id);
      const uniqueTcIds = [...new Set(failedInView.map((e) => e.test_case_id).filter(Boolean))] as string[];
      if (uniqueTcIds.length === 0) throw new Error('Nenhum caso de teste com falha nesta visão');
      await Promise.all(
        uniqueTcIds.map((tcId) =>
          executionsApi.create({ test_case_id: tcId, browsers: ['chromium'], video_enabled: true, screenshot_enabled: true })
        )
      );
      return uniqueTcIds.length;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ['executions'] });
      toast.success(`${count} caso${count !== 1 ? 's' : ''} re-executado${count !== 1 ? 's' : ''}`);
    },
    onError: (e) => toast.error(extractApiError(e, 'Erro ao re-executar')),
  });

  const exportCSV = () => {
    const headers = ['ID', 'Status', 'Caso / Script', 'Projeto', 'Navegador', 'Agente', 'Duração (ms)', 'Iniciado'];
    const rows = pageExecutions.map((e) => [
      e.id, e.status, e.tc_title || e.script_filename || '', e.project_name || '',
      parseFirstBrowser(e.browsers), e.agent_name || '', e.duration_ms ?? '', e.created_at || '',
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
    [['executions'], ['execution-batches'], ...(expandedBatchId ? [['execution-batch-detail', expandedBatchId]] : [])],
    800
  );

  const failedCount = pageExecutions.filter((e) => e.status === 'failed' || e.status === 'error').length;
  const batches: BatchRecord[] = batchesData?.batches || [];

  return (
    <div className="page-shell-wide">
      <div className="page-header">
        <div className="min-w-0 space-y-1">
          <span className="oc-eyebrow">Monitoramento &amp; Execução</span>
          <h1 className="text-[var(--text)]">Execuções &amp; Lotes Paralelos</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Dispare suítes em paralelo (1x–10x), acompanhe até 4 transmissões simultâneas no Multi-Watch 2×2 ou audite o histórico.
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
          {canWrite && (
            <button type="button" onClick={() => setShowBatchModal(true)} className="btn-primary shrink-0 w-full sm:w-auto">
              <Zap className="w-4 h-4" />
              <span>Execução em Lote (Paralela)</span>
            </button>
          )}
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

      <ExecutionsFilterBar
        projects={projects}
        filterProject={filterProject}
        onFilterProject={setFilterProject}
        batches={batches}
        expandedBatchId={expandedBatchId}
        onToggleBatch={setExpandedBatchId}
        expandedBatchDetail={expandedBatchDetail}
        canWrite={canWrite}
        onCancelBatch={(id) => cancelBatch.mutate(id)}
        showEphemeral={showEphemeral}
        onToggleEphemeral={() => setShowEphemeral((v) => !v)}
        compareCount={compareSet.size}
        onOpenCompare={() => setShowCompare(true)}
        onClearCompare={() => setCompareSet(new Set())}
        failedCount={failedCount}
        rerunFailedPending={rerunFailed.isPending}
        onRerunFailed={() => rerunFailed.mutate()}
        onExportCsv={exportCSV}
        onRefetch={() => void refetch()}
        total={total}
        pageExecutions={pageExecutions}
        filterStatus={filterStatus}
        onFilterStatus={setFilterStatus}
        dateFrom={dateFrom}
        onDateFrom={setDateFrom}
        dateTo={dateTo}
        onDateTo={setDateTo}
        onResetFilters={() => {
          setFilterStatus('all');
          setDateFrom('');
          setDateTo('');
        }}
      />

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error">
          <span className="inline-flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar as execuções.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="flex justify-center py-12 flex-shrink-0">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
        </div>
      ) : pageExecutions.length === 0 ? (
        <div className="card p-12 text-center flex-shrink-0">
          {filterStatus === 'all' && !filterProject && !dateFrom && !dateTo ? (
            <>
              <PlayCircle className="w-10 h-10 mx-auto mb-3 text-[var(--text-muted)]" />
              <p className="font-medium text-[var(--text)]">Nenhuma execução ainda</p>
              <p className="text-sm mt-1 text-[var(--text-muted)]">Execute um caso de teste ou lote paralelo para ver os resultados aqui</p>
              {canWrite && (
                <button type="button" className="btn-primary mt-4 text-sm mx-auto" onClick={() => setShowBatchModal(true)}>
                  <Zap className="w-4 h-4" /> Disparar lote paralelo
                </button>
              )}
            </>
          ) : (
            <>
              <Filter className="w-10 h-10 mx-auto mb-3 text-[var(--text-muted)]" />
              <p className="font-medium text-[var(--text)]">Nenhuma execução encontrada</p>
              <p className="text-sm mt-1 text-[var(--text-muted)]">Tente ajustar os filtros aplicados</p>
              <button
                type="button"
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
        <ExecutionsLedgerTable
          executions={pageExecutions}
          total={total}
          page={page}
          pageSize={pageSize}
          totalPages={totalPages}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pinnedIds={pinnedIds}
          onTogglePin={togglePin}
          compareSet={compareSet}
          onToggleCompare={toggleCompare}
          canWrite={canWrite}
          onCancel={(id) => cancel.mutate(id)}
          onQuickRerun={(id) => quickRerun.mutate(id)}
          onOpenRerunModal={setRerunTarget}
        />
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
