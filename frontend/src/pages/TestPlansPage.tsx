import { useState } from 'react';
import { extractApiError } from '@shared/formatters';
import type { Execution } from '../lib/api';
import { useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { testPlansApi, suitesApi, testcasesApi } from '../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { formatDate } from '../lib/utils';
import {
  Plus,
  Play,
  Trash2,
  Loader2,
  ClipboardList,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Clock,
  RefreshCw,
  GripVertical,
  ListOrdered,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { execEngineApi } from '../features/executions/api';

interface TestPlanItem {
  id: string;
  name: string;
  description?: string | null;
  max_parallel?: number;
  test_case_ids?: string[];
  tc_titles?: Array<{ id: string; title: string }>;
  last_run_at?: string | null;
  last_run_status?: string | null;
}

interface SuiteSummary {
  id: string;
  name: string;
}

interface TestCaseSummary {
  id: string;
  title: string;
}

interface PlanProgressSummary {
  total?: number;
  passed?: number;
  failed?: number;
  error?: number;
  running?: number;
  progress_pct?: number;
  executions?: Execution[];
}

function PlanProgressBar({ passed = 0, failed = 0, error = 0, running = 0, total = 0 }: PlanProgressSummary) {
  if (!total) return null;
  const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
  return (
    <div className="w-full h-1.5 rounded-[2px] overflow-hidden flex bg-[var(--hair)]">
      <div className="h-full transition-all" style={{ width: pct(passed), background: 'var(--emerald)' }} title={`${passed} passou`} />
      <div className="h-full transition-all" style={{ width: pct(failed), background: 'var(--brand)' }} title={`${failed} falhou`} />
      <div className="h-full transition-all" style={{ width: pct(error), background: 'var(--amber)' }} title={`${error} erro`} />
      <div className="h-full transition-all animate-pulse" style={{ width: pct(running), background: 'var(--cyan)' }} title={`${running} rodando`} />
    </div>
  );
}

function StatusIcon({ status }: { status?: string }) {
  if (status === 'passed') return <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} />;
  if (status === 'failed') return <XCircle className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} />;
  if (status === 'error') return <AlertCircle className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} />;
  if (status === 'running' || status === 'queued') return <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--cyan)' }} />;
  return <Clock className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} />;
}

export default function TestPlansPage({ projectId }: { projectId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [showForm, setShowForm] = useState(false);
  const [confirmDeletePlan, setConfirmDeletePlan] = useState<TestPlanItem | null>(null);
  const [expandedPlan, setExpandedPlan] = useState<string | null>(null);
  const [showTcOrder, setShowTcOrder] = useState<string | null>(null);
  const [form, setForm] = useState({ name: '', description: '', max_parallel: 1 });
  const [selectedTcIds, setSelectedTcIds] = useState<Set<string>>(new Set());
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [orderedTcIds, setOrderedTcIds] = useState<string[]>([]);

  const { data: plansData, isLoading, isError, refetch } = useQuery({
    queryKey: ['test-plans', projectId],
    queryFn: () => testPlansApi.list(projectId!),
  });
  const plans: TestPlanItem[] = (plansData?.data?.items as TestPlanItem[] | undefined) || [];

  const { data: suitesData } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suitesApi.list(projectId!),
    enabled: showForm,
  });
  const suites: SuiteSummary[] = (suitesData?.data?.suites as SuiteSummary[] | undefined) || [];

  const tcQueries = useQuery({
    queryKey: ['all-testcases-for-plan', projectId, suites.map((s) => s.id).join(',')],
    queryFn: async () => {
      const results = await Promise.all(suites.map((s) => testcasesApi.list(s.id)));
      return suites.map((s, i) => ({ suite: s, testcases: results[i]?.data?.test_cases || [] }));
    },
    enabled: showForm && suites.length > 0,
  });
  const suiteGroups: Array<{ suite: SuiteSummary; testcases: TestCaseSummary[] }> = (tcQueries.data as Array<{ suite: SuiteSummary; testcases: TestCaseSummary[] }> | undefined) || [];

  const { data: latestRun, refetch: refetchRun } = useQuery({
    queryKey: ['plan-latest-run', expandedPlan],
    queryFn: () => testPlansApi.latestRun(expandedPlan!),
    enabled: !!expandedPlan,
    refetchInterval: (q) => {
      const st = q.state.data?.data?.data?.status;
      const active = st === 'running' || st === 'queued';
      return expandedPlan && active && !getSharedSocket()?.connected ? 3000 : false;
    },
  });
  const runData = latestRun?.data?.data;

  useThrottledQueryInvalidation(
    ['exec:finished', 'plan:started', 'batch:update'],
    [['test-plans', projectId], ...(expandedPlan ? [['plan-latest-run', expandedPlan]] : [])],
    800
  );

  const create = useMutation({
    mutationFn: () =>
      testPlansApi.create({
        name: form.name,
        description: form.description || undefined,
        project_id: projectId,
        test_case_ids: Array.from(selectedTcIds),
        max_parallel: form.max_parallel,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['test-plans', projectId] });
      toast.success('Plano criado com sucesso');
      setShowForm(false);
      setForm({ name: '', description: '', max_parallel: 1 });
      setSelectedTcIds(new Set());
    },
    onError: () => toast.error('Erro ao criar plano'),
  });

  const runPlan = useMutation({
    mutationFn: (plan: TestPlanItem) =>
      execEngineApi
        .createBatch({
          project_id: projectId,
          test_plan_id: plan.id,
          label: `Plano: ${plan.name}`,
          max_parallel: Math.max(1, Math.min(10, Number(plan.max_parallel || 1))),
          trigger_source: 'plan',
        })
        .catch(() => testPlansApi.run(plan.id)),
    onSuccess: (_, plan) => {
      qc.invalidateQueries({ queryKey: ['test-plans', projectId] });
      qc.invalidateQueries({ queryKey: ['execution-batches'] });
      toast.success(`Execução iniciada (${plan.max_parallel || 1}x paralelo)`);
      setExpandedPlan(plan.id);
    },
    onError: () => toast.error('Erro ao iniciar execução'),
  });

  const retryPlan = useMutation({
    mutationFn: (id: string) => testPlansApi.retry(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['test-plans', projectId] });
      toast.success('Re-executando casos com falha');
    },
    onError: (e: unknown) => toast.error(extractApiError(e, 'Nenhuma falha para re-executar')),
  });

  const updatePlan = useMutation({
    mutationFn: ({ id, test_case_ids }: { id: string; test_case_ids: string[] }) =>
      testPlansApi.update(id, { test_case_ids }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['test-plans', projectId] });
      setShowTcOrder(null);
      toast.success('Ordem dos casos atualizada');
    },
    onError: () => toast.error('Erro ao reordenar casos'),
  });

  const deletePlan = useMutation({
    mutationFn: (id: string) => testPlansApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['test-plans', projectId] });
      toast.success('Plano removido');
    },
    onError: () => toast.error('Erro ao remover plano'),
  });

  const toggleTc = (tcId: string) => {
    setSelectedTcIds((prev) => {
      const n = new Set(prev);
      n.has(tcId) ? n.delete(tcId) : n.add(tcId);
      return n;
    });
  };

  const openTcOrder = (plan: TestPlanItem) => {
    const ids: string[] = plan.test_case_ids || [];
    setOrderedTcIds([...ids]);
    setShowTcOrder(plan.id);
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const handleDragStart = (i: number) => setDragIdx(i);
  const handleDragOver = (e: React.DragEvent, i: number) => {
    e.preventDefault();
    setDragOverIdx(i);
  };
  const handleDrop = (i: number) => {
    if (dragIdx === null || dragIdx === i) return;
    const next = [...orderedTcIds];
    const [moved] = next.splice(dragIdx, 1);
    next.splice(i, 0, moved);
    setOrderedTcIds(next);
    setDragIdx(null);
    setDragOverIdx(null);
  };

  const toggleSuiteAll = (testcases: TestCaseSummary[]) => {
    const ids = testcases.map((tc) => tc.id);
    const allSelected = ids.every((id) => selectedTcIds.has(id));
    setSelectedTcIds((prev) => {
      const n = new Set(prev);
      if (allSelected) ids.forEach((id) => n.delete(id));
      else ids.forEach((id) => n.add(id));
      return n;
    });
  };

  const reorderPlan = showTcOrder ? plans.find((p) => p.id === showTcOrder) : null;

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Catálogo & QA · Campanhas</span>
          <h1>Planos de teste</h1>
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Agrupe e execute múltiplos casos de teste em lote com controle de paralelismo.
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowForm((v) => !v)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Novo Plano
          </button>
        )}
      </header>

      {showForm && canWrite && (
        <div className="oc-pane p-5 space-y-4" style={{ borderColor: 'var(--brand)' }}>
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider">Novo Test Plan</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="oc-label mb-1">Nome *</label>
              <input
                className="input w-full"
                placeholder="Ex: Smoke Test — Produção"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div>
              <label className="oc-label mb-1">Paralelos simultâneos</label>
              <select className="input w-full" value={form.max_parallel} onChange={(e) => setForm((f) => ({ ...f, max_parallel: Number(e.target.value) }))}>
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                  <option key={n} value={n}>
                    {n}x paralelo ({n} slot{n > 1 ? 's' : ''})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="oc-label mb-1">Descrição</label>
            <input
              className="input w-full"
              placeholder="Opcional"
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
            />
          </div>

          <div>
            <label className="oc-label mb-2">
              Casos de Teste *
              {selectedTcIds.size > 0 && (
                <span className="oc-role-badge ml-2" data-tone="cyan">
                  {selectedTcIds.size} selecionados
                </span>
              )}
            </label>
            {tcQueries.isLoading ? (
              <div className="flex items-center gap-2 font-mono text-xs py-4" style={{ color: 'var(--muted)' }}>
                <Loader2 className="w-4 h-4 animate-spin" /> Carregando casos de teste...
              </div>
            ) : suiteGroups.length === 0 ? (
              <p className="font-mono text-xs py-4 text-center" style={{ color: 'var(--muted)' }}>
                Nenhuma suite encontrada neste projeto
              </p>
            ) : (
              <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                {suiteGroups.map(({ suite, testcases }) =>
                  testcases.length === 0 ? null : (
                    <div key={suite.id} className="rounded-[4px] border p-3" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
                      <label className="flex items-center gap-2 cursor-pointer mb-2">
                        <input
                          type="checkbox"
                          className="accent-[#dc2626]"
                          checked={testcases.every((tc) => selectedTcIds.has(tc.id))}
                          onChange={() => toggleSuiteAll(testcases)}
                        />
                        <span className="font-mono text-xs font-semibold">{suite.name}</span>
                        <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>({testcases.length})</span>
                      </label>
                      <div className="space-y-1 pl-5">
                        {testcases.map((tc) => (
                          <label key={tc.id} className="flex items-center gap-2 cursor-pointer">
                            <input
                              type="checkbox"
                              className="accent-[#dc2626]"
                              checked={selectedTcIds.has(tc.id)}
                              onChange={() => toggleTc(tc.id)}
                            />
                            <span className="text-xs truncate">{tc.title}</span>
                          </label>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              className="btn-primary text-xs"
              disabled={!form.name.trim() || selectedTcIds.size === 0 || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Criar Plano
            </button>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => {
                setShowForm(false);
                setSelectedTcIds(new Set());
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)' }}>
          <span>Não foi possível consultar este módulo para o projeto selecionado.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-10 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : plans.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <ClipboardList className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhum plano criado</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Crie um Test Plan para executar múltiplos casos de teste de uma vez.
          </p>
          {canWrite && (
            <button type="button" className="btn-primary mt-3 mx-auto" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" /> Criar primeiro plano
            </button>
          )}
        </div>
      ) : (
        <div className="oc-ledger divide-y divide-[var(--hair)] cv-auto">
          {plans.map((plan) => {
            const isExpanded = expandedPlan === plan.id;
            const tcCount = plan.test_case_ids?.length || 0;
            const isRunning = runningPlan(plan);

            return (
              <div key={plan.id}>
                <div className="p-4 hover:bg-[var(--deep)] transition-colors">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-mono font-semibold text-sm truncate">{plan.name}</h3>
                        <span className="oc-role-badge tabular-nums">
                          {tcCount} caso{tcCount !== 1 ? 's' : ''}
                        </span>
                        {(plan.max_parallel ?? 1) > 1 && (
                          <span className="oc-role-badge tabular-nums" data-tone="cyan">
                            {plan.max_parallel}x paralelo
                          </span>
                        )}
                        {isRunning && (
                          <span className="oc-role-badge" data-tone="amber">
                            <Loader2 className="w-3 h-3 animate-spin" /> Executando
                          </span>
                        )}
                      </div>
                      {plan.description && (
                        <p className="prose-copy text-xs mt-1 truncate" style={{ color: 'var(--muted-2)' }}>
                          {plan.description}
                        </p>
                      )}
                      <div className="flex items-center gap-3 mt-1 font-mono text-[11px]">
                        {plan.last_run_at && (
                          <span style={{ color: 'var(--muted)' }}>Último run: {formatDate(plan.last_run_at)}</span>
                        )}
                        {plan.last_run_status && (
                          <span
                            className="font-semibold uppercase"
                            style={{
                              color:
                                plan.last_run_status === 'passed'
                                  ? 'var(--emerald)'
                                  : plan.last_run_status === 'failed'
                                    ? 'var(--brand)'
                                    : plan.last_run_status === 'error'
                                      ? 'var(--amber)'
                                      : 'var(--muted)',
                            }}
                          >
                            {plan.last_run_status}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {canWrite && (
                        <>
                          <button
                            type="button"
                            className="btn-primary min-h-8 px-3 py-1 text-xs"
                            disabled={runPlan.isPending}
                            onClick={() => runPlan.mutate(plan)}
                            title="Executar plano em paralelo"
                          >
                            {runPlan.isPending && (runPlan.variables as TestPlanItem | undefined)?.id === plan.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Play className="w-3.5 h-3.5" />
                            )}
                            Executar
                          </button>
                          <button
                            type="button"
                            className="btn-ghost p-1.5 hover:text-[var(--amber)]"
                            title="Re-executar falhos"
                            disabled={retryPlan.isPending}
                            onClick={() => retryPlan.mutate(plan.id)}
                          >
                            {retryPlan.isPending && retryPlan.variables === plan.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button type="button" className="btn-ghost p-1.5" onClick={() => openTcOrder(plan)} title="Reordenar casos de teste">
                            <ListOrdered className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="btn-ghost p-1.5"
                        onClick={() => setExpandedPlan(isExpanded ? null : plan.id)}
                        title={isExpanded ? 'Fechar' : 'Ver detalhes'}
                      >
                        {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {canWrite && (
                        <button
                          type="button"
                          className="btn-ghost p-1.5 hover:text-[var(--brand)]"
                          onClick={() => setConfirmDeletePlan(plan)}
                          title="Remover plano"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {isExpanded && (
                  <div className="border-t px-4 pb-4 bg-[var(--deep)]" style={{ borderColor: 'var(--hair)' }}>
                    <div className="flex items-center justify-between py-3">
                      <span className="font-mono text-xs font-semibold uppercase tracking-wider">Último Lote</span>
                      <button type="button" className="btn-ghost p-1" onClick={() => refetchRun()} title="Atualizar">
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    </div>

                    {!runData ? (
                      <p className="font-mono text-xs py-2 text-center" style={{ color: 'var(--muted)' }}>
                        Nenhuma execução encontrada para este plano
                      </p>
                    ) : (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-5 border border-[var(--hair)] rounded-[4px] divide-x divide-[var(--hair)] mb-3 bg-[var(--pane-solid)]">
                          {[
                            { label: 'Total', value: runData.total, color: 'var(--ink)' },
                            { label: 'Passou', value: runData.passed, color: 'var(--emerald)' },
                            { label: 'Falhou', value: runData.failed, color: 'var(--brand)' },
                            { label: 'Erro', value: runData.error, color: 'var(--amber)' },
                            { label: 'Rodando', value: runData.running, color: 'var(--cyan)' },
                          ].map(({ label, value, color }) => (
                            <div key={label} className="text-center p-2">
                              <p className="font-mono text-base font-bold tabular-nums" style={{ color }}>
                                {value || 0}
                              </p>
                              <p className="font-mono text-[10px] uppercase" style={{ color: 'var(--muted)' }}>
                                {label}
                              </p>
                            </div>
                          ))}
                        </div>

                        <div className="mb-3">
                          <div className="flex items-center justify-between font-mono text-xs mb-1">
                            <span style={{ color: 'var(--muted)' }}>Progresso</span>
                            <span className="tabular-nums">{runData.progress_pct}%</span>
                          </div>
                          <PlanProgressBar {...runData} />
                        </div>

                        {runData.executions?.length > 0 && (
                          <div className="divide-y divide-[var(--hair)] border border-[var(--hair)] rounded-[4px] max-h-48 overflow-y-auto bg-[var(--pane-solid)]">
                            {(runData.executions as Execution[]).map((exec) => (
                              <div
                                key={exec.id}
                                className="flex items-center gap-2 py-2 px-3 cursor-pointer hover:bg-[var(--deep)] transition-colors"
                                onClick={() => navigate(`/executions/${exec.id}`)}
                              >
                                <StatusIcon status={exec.status} />
                                <span className="flex-1 font-mono text-xs truncate">{exec.tc_title || exec.id.slice(0, 8)}</span>
                                {exec.agent_name && (
                                  <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                                    {exec.agent_name}
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {reorderPlan && (() => {
        const tcMeta: Record<string, string> = {};
        (reorderPlan.tc_titles || []).forEach((t) => {
          if (t.id) tcMeta[t.id] = t.title;
        });
        return (
          <TechnicalDialog
            open
            onClose={() => setShowTcOrder(null)}
            eyebrow="Ordenação"
            title={`Reordenar: ${reorderPlan.name}`}
            size="sm"
            footer={
              <>
                <button type="button" className="btn-secondary" onClick={() => setShowTcOrder(null)}>
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  disabled={updatePlan.isPending}
                  onClick={() => updatePlan.mutate({ id: reorderPlan.id, test_case_ids: orderedTcIds })}
                >
                  {updatePlan.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ListOrdered className="w-3.5 h-3.5" />}
                  Salvar Ordem
                </button>
              </>
            }
          >
            <div className="p-4 space-y-1.5 max-h-72 overflow-y-auto">
              {orderedTcIds.map((tcId, i) => (
                <div
                  key={tcId}
                  draggable
                  onDragStart={() => handleDragStart(i)}
                  onDragOver={(e) => handleDragOver(e, i)}
                  onDrop={() => handleDrop(i)}
                  onDragEnd={() => {
                    setDragIdx(null);
                    setDragOverIdx(null);
                  }}
                  className="flex items-center gap-2 px-3 py-2 rounded-[4px] border cursor-grab select-none transition-all"
                  style={{
                    background: 'var(--deep)',
                    borderColor: dragOverIdx === i ? 'var(--brand)' : 'var(--hair)',
                    opacity: dragIdx === i ? 0.45 : 1,
                  }}
                >
                  <GripVertical className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
                  <span className="font-mono text-xs flex-1 truncate">{tcMeta[tcId] || tcId.slice(0, 8)}</span>
                  <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
                    #{i + 1}
                  </span>
                </div>
              ))}
            </div>
          </TechnicalDialog>
        );
      })()}
      <TechnicalDialog
        open={Boolean(confirmDeletePlan)}
        onClose={() => setConfirmDeletePlan(null)}
        eyebrow="Planos de Teste"
        title="Remover plano"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDeletePlan(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={deletePlan.isPending}
              onClick={() => {
                if (!confirmDeletePlan) return;
                deletePlan.mutate(confirmDeletePlan.id);
                setConfirmDeletePlan(null);
              }}
            >
              Confirmar Remoção
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja remover o plano <strong style={{ color: 'var(--ink)' }}>{confirmDeletePlan?.name}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}

function runningPlan(plan: TestPlanItem): boolean {
  return plan.last_run_status === 'running' || plan.last_run_status === 'queued';
}
