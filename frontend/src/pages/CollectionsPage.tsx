import { useState } from 'react';
import { createSearchParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { suitesApi, testcasesApi, executionsApi, agentsApi, environmentsApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDate, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  Plus,
  ChevronDown,
  ChevronRight,
  Trash2,
  Loader2,
  FolderOpen,
  Play,
  Pencil,
  PlayCircle,
  Tag,
  Search,
  X,
  ArrowRightLeft,
  Copy,
  CheckSquare,
  Square,
  ArrowRight,
} from 'lucide-react';
import TechnicalDialog from '../components/TechnicalDialog';
import { execEngineApi } from '../features/executions/api';

type Collection = { id: string; name: string; description: string | null; order_index: number; tc_count: number };

export default function CollectionsPage({ projectId }: { projectId: string }) {
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [openSuites, setOpenSuites] = useState<Set<string>>(new Set());
  const [showSuiteForm, setShowSuiteForm] = useState(false);
  const [suiteName, setSuiteName] = useState('');
  const [showTcForm, setShowTcForm] = useState<string | null>(null);
  const [tcTitle, setTcTitle] = useState('');

  const { data: suitesData, isLoading, isError } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suitesApi.list(projectId),
  });
  const suites: Collection[] = suitesData?.data.suites ?? [];

  const createSuite = useMutation({
    mutationFn: (name: string) => suitesApi.create(projectId, { name }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['suites', projectId] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
      setShowSuiteForm(false);
      setSuiteName('');
    },
  });

  const deleteSuite = useMutation({
    mutationFn: (id: string) => suitesApi.remove(projectId!, id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['suites', projectId] });
      void qc.invalidateQueries({ queryKey: ['projects'] });
    },
  });

  const updateSuite = useMutation({
    mutationFn: ({ collection, name }: { collection: Collection; name: string }) =>
      suitesApi.update(projectId, collection.id, {
        name,
        description: collection.description ?? undefined,
        order_index: collection.order_index,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['suites', projectId] }),
  });

  const createTc = useMutation({
    mutationFn: (suiteId: string) => testcasesApi.create(suiteId, { title: tcTitle, steps: [], tags: [] }),
    onSuccess: (_, suiteId) => {
      qc.invalidateQueries({ queryKey: ['testcases', suiteId] });
      setShowTcForm(null);
      setTcTitle('');
    },
  });

  const deleteTc = useMutation({
    mutationFn: ({ suiteId, tcId }: { suiteId: string; tcId: string }) => testcasesApi.remove(suiteId, tcId),
    onSuccess: (_r, vars) => qc.invalidateQueries({ queryKey: ['testcases', vars.suiteId] }),
  });

  const moveTc = useMutation({
    mutationFn: ({ suiteId, tcId, targetSuiteId }: { suiteId: string; tcId: string; targetSuiteId: string }) =>
      testcasesApi.move(suiteId, tcId, targetSuiteId),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: ['testcases', vars.suiteId] });
      qc.invalidateQueries({ queryKey: ['testcases', vars.targetSuiteId] });
      qc.invalidateQueries({ queryKey: ['suites', projectId] });
    },
  });

  const duplicateTc = useMutation({
    mutationFn: ({ suiteId, tcId, targetSuiteId }: { suiteId: string; tcId: string; targetSuiteId?: string }) =>
      testcasesApi.duplicate(suiteId, tcId, targetSuiteId),
    onSuccess: (_r, vars) => {
      qc.invalidateQueries({ queryKey: ['testcases', vars.targetSuiteId || vars.suiteId] });
      qc.invalidateQueries({ queryKey: ['suites', projectId] });
    },
  });

  const [runModal, setRunModal] = useState<{ tcId: string; title: string } | null>(null);
  const [runSuiteModal, setRunSuiteModal] = useState<{ suiteId: string; suiteName: string } | null>(null);
  const [filters, setFilters] = useSearchParams();
  const tagFilter = filters.get('tag') ?? '';
  const searchFilter = filters.get('search') ?? '';
  const updateFilter = (key: 'tag' | 'search', value: string) => {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    setFilters(next, { replace: true });
  };
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkSuiteCtx, setBulkSuiteCtx] = useState<string | null>(null);

  const toggleBulkSelect = (tcId: string, suiteId: string) => {
    setBulkSuiteCtx(suiteId);
    setBulkSelected((prev) => {
      const n = new Set(prev);
      if (n.has(tcId)) {
        n.delete(tcId);
        if (n.size === 0) setBulkSuiteCtx(null);
      } else {
        n.add(tcId);
      }
      return n;
    });
  };

  const clearBulk = () => {
    setBulkSelected(new Set());
    setBulkSuiteCtx(null);
  };

  const toggleSuite = (id: string) => {
    setOpenSuites((prev) => {
      const n = new Set(prev);
      n.has(id) ? n.delete(id) : n.add(id);
      return n;
    });
  };

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Catálogo & QA · Agrupamento</span>
          <h1>Coleções</h1>
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Organize casos em coleções, filtre por título ou tag e dispare suítes em lote paralelo.
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowSuiteForm(!showSuiteForm)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Nova coleção
          </button>
        )}
      </header>

      {bulkSelected.size > 0 && (
        <div
          className="oc-pane flex flex-wrap items-center gap-3 px-4 py-2.5"
          style={{ borderColor: 'var(--brand)', background: 'var(--primary-dim)' }}
        >
          <CheckSquare className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <span className="font-mono text-xs font-semibold">
            {bulkSelected.size} caso{bulkSelected.size !== 1 ? 's' : ''} selecionado{bulkSelected.size !== 1 ? 's' : ''}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            {bulkSuiteCtx && suites.filter((s) => s.id !== bulkSuiteCtx).length > 0 && (
              <div className="relative group/bulk-move">
                <button type="button" className="btn-secondary min-h-8 px-2.5 py-1 text-xs">
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /> Mover para
                </button>
                <div className="oc-pane absolute right-0 top-full mt-1 hidden group-hover/bulk-move:block z-30 min-w-[180px] overflow-hidden">
                  {suites
                    .filter((s) => s.id !== bulkSuiteCtx)
                    .map((s: any) => (
                      <button
                        type="button"
                        key={s.id}
                        className="w-full text-left px-3 py-2 font-mono text-xs hover:bg-[var(--deep)] transition-colors truncate cursor-pointer"
                        onClick={async () => {
                          for (const tcId of Array.from(bulkSelected)) {
                            await moveTc.mutateAsync({ suiteId: bulkSuiteCtx!, tcId, targetSuiteId: s.id });
                          }
                          clearBulk();
                        }}
                      >
                        {s.name}
                      </button>
                    ))}
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn-secondary min-h-8 px-2.5 py-1 text-xs"
              style={{ color: 'var(--brand)' }}
              onClick={async () => {
                if (!confirm(`Excluir ${bulkSelected.size} caso${bulkSelected.size !== 1 ? 's' : ''} de teste?`)) return;
                for (const tcId of Array.from(bulkSelected)) {
                  await deleteTc.mutateAsync({ suiteId: bulkSuiteCtx!, tcId });
                }
                clearBulk();
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" /> Excluir
            </button>
            <button type="button" className="btn-ghost text-xs" onClick={clearBulk}>
              <X className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
              Cancelar
            </button>
          </div>
        </div>
      )}

      <div className="surface-bar flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <input
            className="input w-full text-sm pl-8 pr-8 py-1.5"
            placeholder="Buscar casos de teste..."
            aria-label="Buscar casos de teste"
            value={searchFilter}
            onChange={(e) => updateFilter('search', e.target.value)}
          />
          {searchFilter && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--surface-3)] cursor-pointer"
              aria-label="Limpar busca"
              onClick={() => updateFilter('search', '')}
            >
              <X className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="relative sm:w-48">
          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <input
            className="input text-sm pl-8 pr-8 py-1.5 w-full"
            placeholder="Filtrar por tag"
            aria-label="Filtrar por tag"
            value={tagFilter}
            onChange={(e) => updateFilter('tag', e.target.value.toLowerCase())}
          />
          {tagFilter && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--surface-3)] cursor-pointer"
              aria-label="Limpar filtro de tag"
              onClick={() => updateFilter('tag', '')}
            >
              <X className="w-3.5 h-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {showSuiteForm && (
        <form
          className="oc-pane p-4 space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (suiteName.trim() && !createSuite.isPending) createSuite.mutate(suiteName.trim());
          }}
        >
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider" htmlFor="collection-name">
            Nome da coleção
          </label>
          <input
            id="collection-name"
            className="input w-full"
            required
            maxLength={100}
            placeholder="Ex.: Regressão de cadastro"
            value={suiteName}
            onChange={(e) => setSuiteName(e.target.value)}
            autoFocus
          />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary" disabled={!suiteName.trim() || createSuite.isPending}>
              Criar coleção
            </button>
            <button
              className="btn-secondary"
              type="button"
              disabled={createSuite.isPending}
              onClick={() => {
                createSuite.reset();
                setShowSuiteForm(false);
              }}
            >
              Cancelar
            </button>
          </div>
          {createSuite.isError && (
            <p role="alert" className="font-mono text-xs font-medium" style={{ color: 'var(--brand)' }}>
              Não foi possível criar a coleção. Confira sua permissão e tente novamente.
            </p>
          )}
        </form>
      )}

      {(updateSuite.isError || deleteSuite.isError) && (
        <p role="alert" className="oc-pane px-3.5 py-2.5 font-mono text-xs" style={{ color: 'var(--brand)' }}>
          Não foi possível alterar a coleção.
        </p>
      )}

      {isError ? (
        <p role="alert" className="oc-pane px-3.5 py-2.5 font-mono text-xs" style={{ color: 'var(--brand)' }}>
          Não foi possível carregar as coleções deste projeto.
        </p>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : suites.length === 0 ? (
        <div className="oc-pane p-10 text-center space-y-2">
          <FolderOpen className="w-8 h-8 mx-auto" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="font-mono text-sm font-semibold">Nenhuma coleção neste projeto</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Crie uma coleção para agrupar e executar casos de teste.
          </p>
          {canWrite && (
            <button type="button" className="btn-primary mt-3 mx-auto" onClick={() => setShowSuiteForm(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Criar primeira coleção
            </button>
          )}
        </div>
      ) : (
        <div className="oc-ledger divide-y divide-[var(--hair)] cv-auto">
          {suites.map((suite) => (
            <SuiteItem
              key={suite.id}
              suite={suite}
              projectId={projectId}
              canWrite={canWrite}
              open={openSuites.has(suite.id)}
              onToggle={() => toggleSuite(suite.id)}
              onDelete={() => {
                if (confirm(`Excluir a coleção “${suite.name}” e os ${suite.tc_count} casos vinculados?`)) deleteSuite.mutate(suite.id);
              }}
              showTcForm={showTcForm === suite.id}
              onShowTcForm={() => setShowTcForm(showTcForm === suite.id ? null : suite.id)}
              tcTitle={tcTitle}
              onTcTitle={setTcTitle}
              onCreateTc={() => createTc.mutate(suite.id)}
              onDeleteTc={(tcId: string) => {
                if (confirm('Excluir caso de teste?')) deleteTc.mutate({ suiteId: suite.id, tcId });
              }}
              onMoveTc={(tcId: string, targetSuiteId: string) => moveTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              onDuplicateTc={(tcId: string, targetSuiteId?: string) => duplicateTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              otherSuites={suites.filter((s) => s.id !== suite.id)}
              onRename={(name: string) => updateSuite.mutate({ collection: suite, name })}
              onRunTc={(tcId: string, title: string) => setRunModal({ tcId, title })}
              onRunSuite={() => setRunSuiteModal({ suiteId: suite.id, suiteName: suite.name })}
              onEditTc={(tcId: string) => navigate(`/suites/${suite.id}/testcases/${tcId}/editor`)}
              creating={createTc.isPending}
              tagFilter={tagFilter}
              searchFilter={searchFilter}
              bulkSelected={bulkSelected}
              bulkSuiteCtx={bulkSuiteCtx}
              onBulkToggle={toggleBulkSelect}
            />
          ))}
        </div>
      )}

      {runModal && (
        <RunModal tcId={runModal.tcId} title={runModal.title} projectId={projectId} onClose={() => setRunModal(null)} />
      )}
      {runSuiteModal && (
        <RunSuiteModal projectId={projectId} suiteId={runSuiteModal.suiteId} suiteName={runSuiteModal.suiteName} onClose={() => setRunSuiteModal(null)} />
      )}
    </div>
  );
}

function RunModal({ tcId, title, onClose, projectId }: { tcId: string; title: string; onClose: () => void; projectId?: string }) {
  const navigate = useNavigate();
  const { data } = useQuery({ queryKey: ['agents'], queryFn: () => agentsApi.list() });
  const { data: envsData } = useQuery({
    queryKey: ['environments', projectId],
    queryFn: () => environmentsApi.list(projectId!),
    enabled: !!projectId,
  });
  const agents: any[] = (data?.data?.agents || []).filter((a: any) => a.status !== 'offline');
  const envs: any[] = envsData?.data?.items || [];
  const [agentId, setAgentId] = useState('');
  const [browsers, setBrowsers] = useState('chromium');
  const [video, setVideo] = useState(true);
  const [screenshot, setScreenshot] = useState(true);
  const [envId, setEnvId] = useState('');

  const run = useMutation({
    mutationFn: () =>
      executionsApi.create({
        test_case_id: tcId,
        agent_id: agentId || undefined,
        browsers: [browsers],
        video_enabled: video,
        screenshot_enabled: screenshot,
        timeout: 60000,
        environment_id: envId || undefined,
      }),
    onSuccess: (res) => {
      onClose();
      navigate(`/executions/${res.data.execution.id}`);
    },
  });

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Execução"
      title={`Disparar: ${title}`}
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {run.isPending ? 'Disparando...' : 'Executar'}
          </button>
        </>
      }
    >
      <div className="p-5 space-y-3.5">
        <div>
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">Agente</label>
          <select className="input" value={agentId} onChange={(e) => setAgentId(e.target.value)}>
            <option value="">Auto (qualquer disponível)</option>
            {agents.map((a: any) => (
              <option key={a.id} value={a.id}>
                {a.name} — {a.status}
              </option>
            ))}
          </select>
          {agents.length === 0 && (
            <p className="font-mono text-xs mt-1" style={{ color: 'var(--amber)' }}>
              Nenhum agente online. Inicie um agente remoto primeiro.
            </p>
          )}
        </div>

        <div>
          <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">Browser</label>
          <select className="input" value={browsers} onChange={(e) => setBrowsers(e.target.value)}>
            <option value="chromium">Chromium</option>
            <option value="firefox">Firefox</option>
            <option value="webkit">WebKit (Safari)</option>
          </select>
        </div>

        {envs.length > 0 && (
          <div>
            <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">Ambiente</label>
            <select className="input" value={envId} onChange={(e) => setEnvId(e.target.value)}>
              <option value="">Nenhum (sem variáveis de ambiente)</option>
              {envs.map((e: any) => (
                <option key={e.id} value={e.id}>
                  {e.name} ({e.variables?.length || 0} vars)
                </option>
              ))}
            </select>
          </div>
        )}

        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
          <span className="text-sm">Gravar vídeo (.webm)</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={screenshot} onChange={(e) => setScreenshot(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
          <span className="text-sm">Capturar screenshots automáticos</span>
        </label>

        {run.isError && (
          <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
            {(run.error as any)?.response?.data?.error || 'Erro ao disparar execução'}
          </p>
        )}
      </div>
    </TechnicalDialog>
  );
}

function RunSuiteModal({ projectId, suiteId, suiteName, onClose }: { projectId: string; suiteId: string; suiteName: string; onClose: () => void }) {
  const navigate = useNavigate();
  const { data: agentsData } = useQuery({ queryKey: ['agents'], queryFn: () => agentsApi.list() });
  const { data: tcsData } = useQuery({ queryKey: ['testcases', suiteId], queryFn: () => testcasesApi.list(suiteId) });
  const agents: any[] = (agentsData?.data?.agents || []).filter((a: any) => a.status !== 'offline');
  const tcs: any[] = tcsData?.data?.test_cases || [];
  const [browsers, setBrowsers] = useState('chromium');
  const [maxParallel, setMaxParallel] = useState(3);
  const [video, setVideo] = useState(true);
  const [screenshot, setScreenshot] = useState(true);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ id: string; title: string }[]>([]);
  const [error, setError] = useState('');

  const handleRun = async () => {
    if (tcs.length === 0) return;
    setRunning(true);
    setError('');
    try {
      const batchRes = await execEngineApi.createBatch({
        project_id: projectId,
        suite_id: suiteId,
        label: `Suíte: ${suiteName}`,
        max_parallel: maxParallel,
        browsers: [browsers],
        video_enabled: video,
        screenshot_enabled: screenshot,
        trigger_source: 'suite',
      });
      const created = (batchRes.data.executions || []).map((ex: any) => ({
        id: ex.id,
        title: ex.tc_title || tcs.find((t) => t.id === ex.test_case_id)?.title || `#${ex.id.slice(0, 8)}`,
      }));
      setResults(created);
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Erro ao disparar lote paralelo');
    } finally {
      setRunning(false);
    }
  };

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Execução em Lote"
      title={`Suite: ${suiteName} (${tcs.length})`}
      size="sm"
      footer={
        results.length === 0 ? (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="button" className="btn-primary" disabled={running || tcs.length === 0} onClick={handleRun}>
              {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
              {running ? 'Disparando...' : `Executar ${tcs.length} caso${tcs.length !== 1 ? 's' : ''}`}
            </button>
          </>
        ) : (
          <>
            <button type="button" className="btn-secondary" onClick={onClose}>
              Fechar
            </button>
            <button
              type="button"
              className="btn-primary"
              onClick={() => {
                onClose();
                navigate('/executions');
              }}
            >
              Ver Execuções
            </button>
          </>
        )
      }
    >
      <div className="p-5 space-y-3.5">
        {results.length === 0 ? (
          <>
            <div>
              <label className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">Browser</label>
              <select className="input" value={browsers} onChange={(e) => setBrowsers(e.target.value)}>
                <option value="chromium">Chromium</option>
                <option value="firefox">Firefox</option>
                <option value="webkit">WebKit (Safari)</option>
              </select>
            </div>
            <div>
              <div className="flex items-center justify-between font-mono text-xs mb-1">
                <span>Paralelismo simultâneo</span>
                <span className="font-bold tabular-nums" style={{ color: 'var(--cyan)' }}>{maxParallel}x</span>
              </div>
              <input
                type="range"
                min={1}
                max={10}
                value={maxParallel}
                onChange={(e) => setMaxParallel(Number(e.target.value))}
                className="w-full accent-[#dc2626]"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={video} onChange={(e) => setVideo(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
              <span className="text-sm">Gravar vídeo das execuções (.webm)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input type="checkbox" checked={screenshot} onChange={(e) => setScreenshot(e.target.checked)} className="w-4 h-4 accent-[#dc2626]" />
              <span className="text-sm">Capturar screenshots automáticos</span>
            </label>
            {agents.length === 0 && (
              <p className="font-mono text-xs" style={{ color: 'var(--amber)' }}>Nenhum agente online. Inicie um agente primeiro.</p>
            )}
            {tcs.length === 0 && (
              <p className="font-mono text-xs" style={{ color: 'var(--muted)' }}>Esta suite não possui casos de teste.</p>
            )}
            {error && <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>{error}</p>}
          </>
        ) : (
          <div className="space-y-1.5">
            <p className="font-mono text-xs mb-2" style={{ color: 'var(--muted)' }}>
              {results.length} execução{results.length !== 1 ? 'ões' : ''} criadas:
            </p>
            {results.map((r) => (
              <button
                key={r.id}
                type="button"
                className="w-full text-left px-3 py-2 rounded-[4px] border border-[var(--hair)] hover:bg-[var(--deep)] transition-colors flex items-center gap-2 cursor-pointer"
                onClick={() => {
                  onClose();
                  navigate(`/executions/${r.id}`);
                }}
              >
                <PlayCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--emerald)' }} />
                <span className="font-mono text-xs truncate">{r.title}</span>
                <span className="font-mono text-[11px] ml-auto" style={{ color: 'var(--muted)' }}>#{r.id.slice(0, 8)}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </TechnicalDialog>
  );
}

function SuiteItem({
  suite,
  projectId,
  canWrite,
  open,
  onToggle,
  onDelete,
  onRename,
  showTcForm,
  onShowTcForm,
  tcTitle,
  onTcTitle,
  onCreateTc,
  onDeleteTc,
  onMoveTc,
  onDuplicateTc,
  otherSuites,
  onRunTc,
  onRunSuite,
  onEditTc,
  creating,
  tagFilter,
  searchFilter,
  bulkSelected,
  bulkSuiteCtx,
  onBulkToggle,
}: any) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['testcases', suite.id],
    queryFn: () => testcasesApi.list(suite.id),
    enabled: open,
  });
  const allTcs: any[] = data?.data?.test_cases || [];
  const tcs = allTcs.filter((tc) => {
    const tags: string[] = typeof tc.tags === 'string' ? JSON.parse(tc.tags || '[]') : tc.tags || [];
    const matchesTag = !tagFilter || tags.some((t: string) => t.includes(tagFilter));
    const matchesSearch = !searchFilter || tc.title.toLowerCase().includes(searchFilter.toLowerCase());
    return matchesTag && matchesSearch;
  });
  const isFiltering = !!(tagFilter || searchFilter);
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(suite.name);

  const commitRename = () => {
    if (nameVal.trim() && nameVal.trim() !== suite.name) onRename(nameVal.trim());
    setEditingName(false);
  };

  return (
    <div>
      <div
        className="flex flex-wrap items-center gap-2 px-4 py-3 transition-colors group hover:bg-[var(--deep)] cursor-pointer"
        onClick={() => !editingName && onToggle()}
      >
        <button
          type="button"
          className="shrink-0"
          aria-label={`Casos de ${suite.name}`}
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
        >
          {open ? (
            <ChevronDown className="w-4 h-4" style={{ color: 'var(--muted)' }} />
          ) : (
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--muted)' }} />
          )}
        </button>
        {editingName ? (
          <input
            className="input flex-1 text-sm py-0.5 px-2 h-7"
            value={nameVal}
            aria-label="Novo nome da coleção"
            maxLength={100}
            autoFocus
            onChange={(e) => setNameVal(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setNameVal(suite.name);
                setEditingName(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="font-mono font-semibold text-xs sm:text-sm flex-1 min-w-24 break-words">{suite.name}</span>
        )}
        <span className="oc-role-badge tabular-nums">
          {suite.tc_count || 0} {suite.tc_count === 1 ? 'caso' : 'casos'}
        </span>
        <Link
          className="font-mono text-xs font-semibold hover:underline"
          style={{ color: 'var(--cyan)' }}
          to={{ pathname: '/app/test-cases', search: createSearchParams({ projectId, suiteId: suite.id }).toString() }}
          aria-label={`Abrir catálogo de casos de ${suite.name}`}
          onClick={(event) => event.stopPropagation()}
        >
          Abrir catálogo
        </Link>
        {canWrite && (
          <>
            <button
              type="button"
              className="btn-ghost p-1.5"
              title="Renomear coleção"
              onClick={(e) => {
                e.stopPropagation();
                setEditingName(true);
                setNameVal(suite.name);
              }}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--emerald)]"
              title="Executar coleção inteira"
              onClick={(e) => {
                e.stopPropagation();
                onRunSuite();
              }}
            >
              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--cyan)]"
              title="Adicionar caso"
              onClick={(e) => {
                e.stopPropagation();
                onShowTcForm();
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--brand)]"
              title="Excluir coleção"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {showTcForm && (
        <div className="px-4 pb-3 flex gap-2 border-t" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
          <input
            className="input flex-1 mt-3"
            placeholder="Título do caso de teste *"
            value={tcTitle}
            onChange={(e) => onTcTitle(e.target.value)}
            autoFocus
          />
          <button type="button" className="btn-primary mt-3" disabled={!tcTitle.trim() || creating} onClick={onCreateTc}>
            {creating && <Loader2 className="w-3 h-3 animate-spin" />} Criar
          </button>
        </div>
      )}

      {open && (
        <div className="border-t divide-y divide-[var(--hair)]" style={{ borderColor: 'var(--hair)' }}>
          {isLoading ? (
            <p role="status" className="p-3 font-mono text-xs" style={{ color: 'var(--muted)' }}>
              Carregando casos…
            </p>
          ) : isError ? (
            <p role="alert" className="p-3 font-mono text-xs" style={{ color: 'var(--brand)' }}>
              Não foi possível carregar os casos.
            </p>
          ) : tcs.length === 0 ? (
            <p className="font-mono text-xs px-10 py-4" style={{ color: 'var(--muted)' }}>
              {isFiltering ? 'Nenhum resultado para este filtro' : 'Nenhum caso de teste nesta coleção'}
            </p>
          ) : (
            tcs.map((tc) => (
              <div
                key={tc.id}
                className="flex flex-wrap items-center gap-2 px-4 sm:px-10 py-2.5 transition-colors group hover:bg-[var(--deep)]"
              >
                {canWrite && (
                  <button
                    type="button"
                    className="shrink-0 p-0.5 rounded transition-colors cursor-pointer"
                    style={{
                      color: bulkSelected.has(tc.id) ? 'var(--brand)' : 'var(--muted)',
                      opacity: bulkSuiteCtx && bulkSuiteCtx !== suite.id ? 0.3 : 1,
                    }}
                    title={bulkSelected.has(tc.id) ? 'Desselecionar' : 'Selecionar para ação em massa'}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!bulkSuiteCtx || bulkSuiteCtx === suite.id) onBulkToggle(tc.id, suite.id);
                    }}
                  >
                    {bulkSelected.has(tc.id) ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  </button>
                )}
                <span className="font-mono text-xs sm:text-sm truncate">{tc.title}</span>
                {(() => {
                  const tags: string[] = typeof tc.tags === 'string' ? JSON.parse(tc.tags || '[]') : tc.tags || [];
                  return tags.length > 0 ? (
                    <div className="hidden lg:flex items-center gap-1 shrink-0">
                      {tags.slice(0, 3).map((tag: string) => (
                        <span key={tag} className="oc-role-badge" data-tone={tagFilter === tag ? 'crimson' : 'cyan'}>
                          {tag}
                        </span>
                      ))}
                      {tags.length > 3 && <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>+{tags.length - 3}</span>}
                    </div>
                  ) : null;
                })()}
                <span className="flex-1" />
                {tc.last_exec_status ? (
                  <button
                    type="button"
                    className={`${statusBadgeClass(tc.last_exec_status)} shrink-0 hover:opacity-80 cursor-pointer`}
                    title={`Última execução: ${tc.last_exec_status}${tc.last_exec_at ? ' — ' + formatDate(tc.last_exec_at) : ''}`}
                    onClick={() => tc.last_exec_id && navigate(`/executions/${tc.last_exec_id}`)}
                  >
                    {statusLabel(tc.last_exec_status)}
                  </button>
                ) : (
                  <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>
                    sem execução
                  </span>
                )}
                {tc.exec_count > 0 && (
                  <span className="font-mono text-xs tabular-nums shrink-0" style={{ color: 'var(--muted)' }}>
                    {tc.exec_count}x
                  </span>
                )}
                <span className="font-mono text-[11px] capitalize shrink-0 hidden lg:block" style={{ color: 'var(--muted)' }}>
                  {tc.priority}
                </span>
                <button
                  type="button"
                  className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] transition-all cursor-pointer"
                  style={{ color: 'var(--muted)' }}
                  title="Editar"
                  onClick={() => onEditTc(tc.id)}
                >
                  <Pencil className="w-3 h-3" />
                </button>
                {canWrite && (
                  <>
                    <button
                      type="button"
                      className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--emerald)] transition-all cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                      title="Executar"
                      onClick={() => onRunTc(tc.id, tc.title)}
                    >
                      <Play className="w-3 h-3" />
                    </button>
                    <button
                      type="button"
                      className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--cyan)] transition-all cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                      title="Duplicar caso de teste"
                      onClick={() => onDuplicateTc(tc.id)}
                    >
                      <Copy className="w-3 h-3" />
                    </button>
                    {otherSuites.length > 0 && (
                      <div className="relative group/move">
                        <button
                          type="button"
                          className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--amber)] transition-all cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                          title="Mover para outra suite"
                        >
                          <ArrowRightLeft className="w-3 h-3" />
                        </button>
                        <div className="oc-pane absolute right-0 top-full mt-0.5 hidden group-hover/move:block z-30 min-w-[160px] overflow-hidden">
                          <p className="px-3 py-1.5 font-mono text-[10px] uppercase font-semibold border-b" style={{ color: 'var(--muted)', borderColor: 'var(--hair)' }}>
                            Mover para
                          </p>
                          {otherSuites.map((s: any) => (
                            <button
                              key={s.id}
                              type="button"
                              className="w-full text-left px-3 py-2 font-mono text-xs hover:bg-[var(--deep)] transition-colors truncate cursor-pointer"
                              onClick={() => onMoveTc(tc.id, s.id)}
                            >
                              {s.name}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                    <button
                      type="button"
                      className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--brand)] transition-all cursor-pointer"
                      style={{ color: 'var(--muted)' }}
                      onClick={() => onDeleteTc(tc.id)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </>
                )}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
