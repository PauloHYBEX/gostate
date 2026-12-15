import { useState } from 'react';
import { createSearchParams, Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { suitesApi, testcasesApi, executionsApi, agentsApi, environmentsApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { formatDate, statusBadgeClass, statusLabel } from '../lib/utils';
import { Plus, ChevronDown, ChevronRight, Trash2, TestTube2, Loader2, FolderOpen, Play, Pencil, PlayCircle, Tag, Search, X, ArrowRightLeft, Copy, CheckSquare, Square, ArrowRight } from 'lucide-react';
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

  const { data: suitesData, isLoading, isError } = useQuery({ queryKey: ['suites', projectId], queryFn: () => suitesApi.list(projectId) });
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
        name, description: collection.description ?? undefined, order_index: collection.order_index,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['suites', projectId] }),
  });

  const createTc = useMutation({
    mutationFn: (suiteId: string) => testcasesApi.create(suiteId, { title: tcTitle, steps: [], tags: [] }),
    onSuccess: (_, suiteId) => { qc.invalidateQueries({ queryKey: ['testcases', suiteId] }); setShowTcForm(null); setTcTitle(''); },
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
  const [bulkSuiteCtx, setBulkSuiteCtx] = useState<string | null>(null); // which suite the selection belongs to

  const toggleBulkSelect = (tcId: string, suiteId: string) => {
    setBulkSuiteCtx(suiteId);
    setBulkSelected(prev => {
      const n = new Set(prev);
      if (n.has(tcId)) { n.delete(tcId); if (n.size === 0) setBulkSuiteCtx(null); }
      else { n.add(tcId); }
      return n;
    });
  };

  const clearBulk = () => { setBulkSelected(new Set()); setBulkSuiteCtx(null); };

  const toggleSuite = (id: string) => {
    setOpenSuites(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  };

  return (
    <div className="page-shell">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Planejamento · Agrupamento
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text)]">
            Coleções
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Organize casos em coleções, filtre por título ou tag e acesse o catálogo vinculado.
          </p>
        </div>
        {canWrite && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              className="btn-primary w-full sm:w-auto"
              onClick={() => setShowSuiteForm(!showSuiteForm)}
            >
              <Plus className="w-4 h-4" aria-hidden="true" /> Nova coleção
            </button>
          </div>
        )}
      </header>

      {/* Bulk actions toolbar */}
      {bulkSelected.size > 0 && (
        <div className="flex flex-wrap items-center gap-3 px-4 py-2.5 rounded-lg border" style={{ background: 'var(--surface-2)', borderColor: 'var(--primary)' }}>
          <CheckSquare className="w-4 h-4 text-[var(--primary)] flex-shrink-0" aria-hidden="true" />
          <span className="text-sm font-medium" style={{ color: 'var(--text)' }}>
            {bulkSelected.size} caso{bulkSelected.size !== 1 ? 's' : ''} selecionado{bulkSelected.size !== 1 ? 's' : ''}
          </span>
          <div className="flex items-center gap-2 ml-auto">
            {/* Move bulk to another suite */}
            {bulkSuiteCtx && suites.filter(s => s.id !== bulkSuiteCtx).length > 0 && (
              <div className="relative group/bulk-move">
                <button
                  type="button"
                  className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border transition-colors cursor-pointer"
                  style={{ borderColor: 'var(--border)', color: 'var(--text-muted)' }}
                >
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" /> Mover para
                </button>
                <div
                  className="absolute right-0 top-full mt-1 hidden group-hover/bulk-move:block z-30 rounded-lg border shadow-xl min-w-[180px] overflow-hidden"
                  style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
                >
                  {suites.filter(s => s.id !== bulkSuiteCtx).map((s: any) => (
                    <button
                      type="button"
                      key={s.id}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-[var(--surface-3)] transition-colors truncate cursor-pointer"
                      style={{ color: 'var(--text)' }}
                      onClick={async () => {
                        for (const tcId of Array.from(bulkSelected)) {
                          await moveTc.mutateAsync({ suiteId: bulkSuiteCtx!, tcId, targetSuiteId: s.id });
                        }
                        clearBulk();
                      }}
                    >{s.name}</button>
                  ))}
                </div>
              </div>
            )}
            {/* Delete bulk */}
            <button
              type="button"
              className="flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-md border border-[var(--error)]/40 text-[var(--error)] hover:bg-[var(--error)]/10 transition-colors cursor-pointer"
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
            <button
              type="button"
              className="text-xs px-2 py-1.5 rounded-md transition-colors hover:bg-[var(--surface-3)] cursor-pointer"
              style={{ color: 'var(--text-muted)' }}
              onClick={clearBulk}
            >
              <X className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />Cancelar
            </button>
          </div>
        </div>
      )}

      {/* Search + tag filter bar */}
      <div className="card p-3.5 sm:p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="relative flex-1 min-w-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <input
            className="input w-full text-sm pl-8 pr-8 py-2"
            placeholder="Buscar casos de teste..."
            aria-label="Buscar casos de teste"
            value={searchFilter}
            onChange={e => updateFilter('search', e.target.value)}
          />
          {searchFilter && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--surface-3)] cursor-pointer"
              aria-label="Limpar busca"
              onClick={() => updateFilter('search', '')}
            >
              <X className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </button>
          )}
        </div>
        <div className="relative sm:w-48">
          <Tag className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <input
            className="input text-sm pl-8 pr-8 py-2 w-full"
            placeholder="Filtrar por tag"
            aria-label="Filtrar por tag"
            value={tagFilter}
            onChange={e => updateFilter('tag', e.target.value.toLowerCase())}
          />
          {tagFilter && (
            <button
              type="button"
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-[var(--surface-3)] cursor-pointer"
              aria-label="Limpar filtro de tag"
              onClick={() => updateFilter('tag', '')}
            >
              <X className="w-3.5 h-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {showSuiteForm && (
        <form className="card p-4 sm:p-5 space-y-3" onSubmit={event => {
          event.preventDefault();
          if (suiteName.trim() && !createSuite.isPending) createSuite.mutate(suiteName.trim());
        }}>
          <label className="block text-sm font-medium text-[var(--text)]" htmlFor="collection-name">Nome da coleção</label>
          <input id="collection-name" className="input w-full" required maxLength={100} placeholder="Ex.: Regressão de cadastro" value={suiteName} onChange={e => setSuiteName(e.target.value)} autoFocus />
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn-primary" disabled={!suiteName.trim() || createSuite.isPending}>Criar coleção</button>
            <button className="btn-ghost text-sm" type="button" disabled={createSuite.isPending} onClick={() => { createSuite.reset(); setShowSuiteForm(false); }}>Cancelar</button>
          </div>
          {createSuite.isError && <p role="alert" className="text-xs font-medium text-[var(--error)]">Não foi possível criar a coleção. Confira sua permissão e tente novamente.</p>}
        </form>
      )}

      {(updateSuite.isError || deleteSuite.isError) && <p role="alert" className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[var(--text)]">Não foi possível alterar a coleção.</p>}
      {isError ? <p role="alert" className="rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3.5 py-2.5 text-xs sm:text-sm text-[var(--text)]">Não foi possível carregar as coleções deste projeto.</p> : isLoading ? (
        <div className="flex justify-center py-12"><Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--primary)' }} /></div>
      ) : suites.length === 0 ? (
        <div className="card p-10 text-center space-y-2">
          <FolderOpen className="w-8 h-8 mx-auto text-[var(--text-muted)]" aria-hidden="true" />
          <p className="text-sm font-semibold text-[var(--text)]">Nenhuma coleção neste projeto</p>
          <p className="text-xs text-[var(--text-muted)]">Crie uma coleção para agrupar e executar casos de teste.</p>
          {canWrite && <button
            type="button"
            className="btn-primary mt-3 mx-auto"
            onClick={() => setShowSuiteForm(true)}
          >
            <Plus className="w-4 h-4" aria-hidden="true" /> Criar primeira coleção
          </button>}
        </div>
      ) : (
        <div className="space-y-2">
          {suites.map((suite) => (
            <SuiteItem
              key={suite.id}
              suite={suite}
              projectId={projectId}
              canWrite={canWrite}
              open={openSuites.has(suite.id)}
              onToggle={() => toggleSuite(suite.id)}
              onDelete={() => { if (confirm(`Excluir a coleção “${suite.name}” e os ${suite.tc_count} casos vinculados?`)) deleteSuite.mutate(suite.id); }}
              showTcForm={showTcForm === suite.id}
              onShowTcForm={() => setShowTcForm(showTcForm === suite.id ? null : suite.id)}
              tcTitle={tcTitle}
              onTcTitle={setTcTitle}
              onCreateTc={() => createTc.mutate(suite.id)}
              onDeleteTc={(tcId: string) => { if (confirm('Excluir caso de teste?')) deleteTc.mutate({ suiteId: suite.id, tcId }); }}
              onMoveTc={(tcId: string, targetSuiteId: string) => moveTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              onDuplicateTc={(tcId: string, targetSuiteId?: string) => duplicateTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              otherSuites={suites.filter(s => s.id !== suite.id)}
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
        <RunModal
          tcId={runModal.tcId}
          title={runModal.title}
          projectId={projectId}
          onClose={() => setRunModal(null)}
        />
      )}
      {runSuiteModal && (
        <RunSuiteModal
          projectId={projectId}
          suiteId={runSuiteModal.suiteId}
          suiteName={runSuiteModal.suiteName}
          onClose={() => setRunSuiteModal(null)}
        />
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
    mutationFn: () => executionsApi.create({
      test_case_id: tcId,
      browsers: [browsers],
      video_enabled: video,
      screenshot_enabled: screenshot,
      timeout: 60000,
      environment_id: envId || undefined,
    }),
    onSuccess: (res) => { onClose(); navigate(`/executions/${res.data.execution.id}`); },
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="card p-6 w-full max-w-md mx-4 space-y-4" style={{ background: 'var(--surface-2)' }} onClick={e => e.stopPropagation()}>
        <div>
          <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>Disparar Execução</h3>
          <p className="text-sm mt-1 truncate" style={{ color: 'var(--text-muted)' }}>{title}</p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>Agente</label>
            <select className="input" value={agentId} onChange={e => setAgentId(e.target.value)}>
              <option value="">Auto (qualquer disponível)</option>
              {agents.map((a: any) => (
                <option key={a.id} value={a.id}>{a.name} — {a.status}</option>
              ))}
            </select>
            {agents.length === 0 && (
              <p className="text-xs text-yellow-400 mt-1">Nenhum agente online. Inicie um agente remoto primeiro.</p>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>Browser</label>
            <select className="input" value={browsers} onChange={e => setBrowsers(e.target.value)}>
              <option value="chromium">Chromium</option>
              <option value="firefox">Firefox</option>
              <option value="webkit">WebKit (Safari)</option>
            </select>
          </div>

          {envs.length > 0 && (
            <div>
              <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>Ambiente</label>
              <select className="input" value={envId} onChange={e => setEnvId(e.target.value)}>
                <option value="">Nenhum (sem variáveis de ambiente)</option>
                {envs.map((e: any) => (
                  <option key={e.id} value={e.id}>{e.name} ({e.variables?.length || 0} vars)</option>
                ))}
              </select>
            </div>
          )}

          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={video} onChange={e => setVideo(e.target.checked)} className="w-4 h-4 rounded accent-blue-500" />
            <span className="text-sm" style={{ color: 'var(--text)' }}>Gravar vídeo da execução</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={screenshot} onChange={e => setScreenshot(e.target.checked)} className="w-4 h-4 rounded accent-blue-500" />
            <span className="text-sm" style={{ color: 'var(--text)' }}>Capturar screenshots automáticos</span>
          </label>
        </div>

        {run.isError && (
          <p className="text-xs text-red-400">{(run.error as any)?.response?.data?.error || 'Erro ao disparar execução'}</p>
        )}

        <div className="flex gap-2 pt-1">
          <button className="btn-primary flex items-center gap-2 flex-1 justify-center" disabled={run.isPending} onClick={() => run.mutate()}>
            {run.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
            {run.isPending ? 'Disparando...' : 'Executar'}
          </button>
          <button className="btn-ghost" onClick={onClose}>Cancelar</button>
        </div>
      </div>
    </div>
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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div className="card p-6 w-full max-w-md mx-4 space-y-4" style={{ background: 'var(--surface-2)' }} onClick={e => e.stopPropagation()}>
        <div>
          <h3 className="text-base font-bold" style={{ color: 'var(--text)' }}>Executar Suite</h3>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>{suiteName} · {tcs.length} caso{tcs.length !== 1 ? 's' : ''} de teste</p>
        </div>

        {results.length === 0 ? (
          <>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium mb-1.5" style={{ color: 'var(--text-muted)' }}>Browser</label>
                <select className="input" value={browsers} onChange={e => setBrowsers(e.target.value)}>
                  <option value="chromium">Chromium</option>
                  <option value="firefox">Firefox</option>
                  <option value="webkit">WebKit (Safari)</option>
                </select>
              </div>
              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-medium" style={{ color: 'var(--text-muted)' }}>Paralelismo simultâneo</span>
                  <span className="font-mono font-bold text-[var(--primary)]">{maxParallel}x</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={10}
                  value={maxParallel}
                  onChange={e => setMaxParallel(Number(e.target.value))}
                  className="w-full accent-[var(--action)]"
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={video} onChange={e => setVideo(e.target.checked)} className="w-4 h-4 rounded accent-blue-500" />
                <span className="text-sm" style={{ color: 'var(--text)' }}>Gravar vídeo das execuções</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={screenshot} onChange={e => setScreenshot(e.target.checked)} className="w-4 h-4 rounded accent-blue-500" />
                <span className="text-sm" style={{ color: 'var(--text)' }}>Capturar screenshots automáticos</span>
              </label>
              {agents.length === 0 && (
                <p className="text-xs text-yellow-400">Nenhum agente online. Inicie um agente primeiro.</p>
              )}
              {tcs.length === 0 && (
                <p className="text-xs text-slate-500">Esta suite não possui casos de teste.</p>
              )}
            </div>
            {error && <p className="text-xs text-red-400">{error}</p>}
            <div className="flex gap-2 pt-1">
              <button
                className="btn-primary flex items-center gap-2 flex-1 justify-center"
                disabled={running || tcs.length === 0}
                onClick={handleRun}
              >
                {running ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlayCircle className="w-4 h-4" />}
                {running ? 'Disparando...' : `Executar ${tcs.length} caso${tcs.length !== 1 ? 's' : ''}`}
              </button>
              <button className="btn-ghost" onClick={onClose}>Cancelar</button>
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1.5">
              <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>{results.length} execução{results.length !== 1 ? 'ões' : ''} criadas:</p>
              {results.map((r) => (
                <button
                  key={r.id}
                  className="w-full text-left px-3 py-2 rounded-lg text-sm hover:text-blue-400 transition-colors flex items-center gap-2"
                  style={{ color: 'var(--text)' }}
                  onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  onClick={() => { onClose(); navigate(`/executions/${r.id}`); }}
                >
                  <PlayCircle className="w-3.5 h-3.5 text-green-400 flex-shrink-0" />
                  {r.title}
                  <span className="text-xs ml-auto" style={{ color: 'var(--text-muted)' }}>#{r.id.slice(0, 8)}</span>
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <button className="btn-primary flex-1" onClick={() => { onClose(); navigate('/executions'); }}>Ver Execuções</button>
              <button className="btn-ghost" onClick={onClose}>Fechar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function SuiteItem({ suite, projectId, canWrite, open, onToggle, onDelete, onRename, showTcForm, onShowTcForm, tcTitle, onTcTitle, onCreateTc, onDeleteTc, onMoveTc, onDuplicateTc, otherSuites, onRunTc, onRunSuite, onEditTc, creating, tagFilter, searchFilter, bulkSelected, bulkSuiteCtx, onBulkToggle }: any) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['testcases', suite.id],
    queryFn: () => testcasesApi.list(suite.id),
    enabled: open,
  });
  const allTcs: any[] = data?.data?.test_cases || [];
  const tcs = allTcs.filter(tc => {
    const tags: string[] = typeof tc.tags === 'string' ? JSON.parse(tc.tags || '[]') : (tc.tags || []);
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
    <div className="card overflow-hidden">
      <div
        className="flex flex-wrap items-center gap-2 p-3 transition-colors group"
        onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
        onClick={() => !editingName && onToggle()}
        style={{ cursor: 'pointer' }}
      >
        <button className="flex-shrink-0" aria-label={`Casos de ${suite.name}`} aria-expanded={open} onClick={e => { e.stopPropagation(); onToggle(); }}>
          {open ? <ChevronDown className="w-4 h-4" style={{ color: 'var(--text-muted)' }} /> : <ChevronRight className="w-4 h-4" style={{ color: 'var(--text-muted)' }} />}
        </button>
        {editingName ? (
          <input
            className="input flex-1 text-sm py-0.5 px-2 h-7"
            value={nameVal}
            aria-label="Novo nome da coleção"
            maxLength={100}
            autoFocus
            onChange={e => setNameVal(e.target.value)}
            onBlur={commitRename}
            onKeyDown={e => { if (e.key === 'Enter') commitRename(); if (e.key === 'Escape') { setNameVal(suite.name); setEditingName(false); } }}
            onClick={e => e.stopPropagation()}
          />
        ) : (
          <span className="font-medium text-sm flex-1 min-w-24 break-words cursor-pointer" style={{ color: 'var(--text)' }}>{suite.name}</span>
        )}
        <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-xs font-medium text-[var(--text-muted)]">
          {suite.tc_count || 0} {suite.tc_count === 1 ? 'caso' : 'casos'}
        </span>
        <Link
          className="text-xs font-medium text-[var(--primary)] hover:underline focus:outline-none focus-visible:underline"
          to={{ pathname: '/app/test-cases', search: createSearchParams({ projectId, suiteId: suite.id }).toString() }}
          aria-label={`Abrir catálogo de casos de ${suite.name}`}
          onClick={event => event.stopPropagation()}
        >
          Abrir catálogo
        </Link>
        {canWrite && <>
        <button type="button" className="p-1.5 rounded-md hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] transition-colors cursor-pointer" style={{ color: 'var(--text-muted)' }} title="Renomear coleção" onClick={e => { e.stopPropagation(); setEditingName(true); setNameVal(suite.name); }}>
          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button type="button" className="p-1.5 rounded-md hover:bg-[var(--success)]/10 hover:text-[var(--success)] transition-colors cursor-pointer" style={{ color: 'var(--text-muted)' }} title="Executar coleção inteira" onClick={e => { e.stopPropagation(); onRunSuite(); }}>
          <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button type="button" className="p-1.5 rounded-md hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] transition-colors cursor-pointer" style={{ color: 'var(--text-muted)' }} title="Adicionar caso" onClick={e => { e.stopPropagation(); onShowTcForm(); }}>
          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
        <button type="button" className="p-1.5 rounded-md hover:bg-[var(--error)]/10 hover:text-[var(--error)] transition-colors cursor-pointer" style={{ color: 'var(--text-muted)' }} title="Excluir coleção" onClick={e => { e.stopPropagation(); onDelete(); }}>
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button></>}
      </div>

      {showTcForm && (
        <div className="px-3 pb-3 flex gap-2 border-t" style={{ borderColor: 'var(--border)' }}>
          <input className="input flex-1 mt-3" placeholder="Título do caso de teste *" value={tcTitle} onChange={e => onTcTitle(e.target.value)} autoFocus />
          <button className="btn-primary mt-3 flex items-center gap-1" disabled={!tcTitle.trim() || creating} onClick={onCreateTc}>
            {creating && <Loader2 className="w-3 h-3 animate-spin" />} Criar
          </button>
        </div>
      )}

      {open && (
        <div className="border-t" style={{ borderColor: 'var(--border)' }}>
          {isLoading ? <p role="status" className="p-3">Carregando casos…</p> : isError ? <p role="alert" className="p-3">Não foi possível carregar os casos.</p> : tcs.length === 0 ? (
            <p className="text-sm px-10 py-4" style={{ color: 'var(--text-muted)' }}>
              {isFiltering ? 'Nenhum resultado para este filtro' : 'Nenhum caso de teste nesta coleção'}
            </p>
          ) : (
            tcs.map((tc) => (
              <div
                key={tc.id}
                className="flex flex-wrap items-center gap-2 px-3 sm:px-10 py-2.5 transition-colors group border-b last:border-0"
                style={{ borderColor: 'var(--border)' }}
                onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
              >
                {canWrite && <button
                  className="flex-shrink-0 p-0.5 rounded transition-colors"
                  style={{ color: bulkSelected.has(tc.id) ? 'var(--primary)' : 'var(--text-muted)', opacity: (bulkSuiteCtx && bulkSuiteCtx !== suite.id) ? 0.3 : 1 }}
                  title={bulkSelected.has(tc.id) ? 'Desselecionar' : 'Selecionar para ação em massa'}
                  onClick={e => { e.stopPropagation(); if (!bulkSuiteCtx || bulkSuiteCtx === suite.id) onBulkToggle(tc.id, suite.id); }}
                >
                  {bulkSelected.has(tc.id) ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                </button>}
                <span className="text-sm truncate" style={{ color: 'var(--text)' }}>{tc.title}</span>
                {(() => {
                  const tags: string[] = typeof tc.tags === 'string' ? JSON.parse(tc.tags || '[]') : (tc.tags || []);
                  return tags.length > 0 ? (
                    <div className="flex items-center gap-1 flex-shrink-0 hidden lg:flex">
                      {tags.slice(0, 3).map((tag: string) => (
                        <span
                          key={tag}
                          className={`text-xs px-1.5 py-0.5 rounded cursor-pointer transition-colors ${
                            tagFilter === tag
                              ? 'bg-blue-500/30 text-blue-300 border border-blue-400/40'
                              : 'bg-blue-500/10 text-blue-400 border border-blue-500/20 hover:bg-blue-500/20'
                          }`}
                        >
                          {tag}
                        </span>
                      ))}
                      {tags.length > 3 && <span className="text-xs" style={{ color: 'var(--text-muted)' }}>+{tags.length - 3}</span>}
                    </div>
                  ) : null;
                })()}
                <span className="flex-1" />
                {tc.last_exec_status ? (
                  <button
                    className={`${statusBadgeClass(tc.last_exec_status)} text-xs flex-shrink-0 hover:opacity-80 transition-opacity`}
                    title={`Última execução: ${tc.last_exec_status}${tc.last_exec_at ? ' — ' + formatDate(tc.last_exec_at) : ''}`}
                    onClick={() => tc.last_exec_id && navigate(`/executions/${tc.last_exec_id}`)}
                  >
                    {statusLabel(tc.last_exec_status)}
                  </button>
                ) : (
                  <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>sem execução</span>
                )}
                {tc.exec_count > 0 && (
                  <span className="text-xs flex-shrink-0" style={{ color: 'var(--text-muted)' }}>{tc.exec_count}x</span>
                )}
                <span className="text-xs capitalize flex-shrink-0 hidden lg:block" style={{ color: 'var(--text-muted)' }}>{tc.priority}</span>
                <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-blue-500/10 hover:text-blue-400 transition-all" style={{ color: 'var(--text-muted)' }} title="Editar no-code" onClick={() => onEditTc(tc.id)}>
                  <Pencil className="w-3 h-3" />
                </button>
                {canWrite && <><button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-green-500/10 hover:text-green-400 transition-all" style={{ color: 'var(--text-muted)' }} title="Executar" onClick={() => onRunTc(tc.id, tc.title)}>
                  <Play className="w-3 h-3" />
                </button>
                <button
                  className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-cyan-500/10 hover:text-cyan-400 transition-all"
                  style={{ color: 'var(--text-muted)' }}
                  title="Duplicar caso de teste"
                  onClick={() => onDuplicateTc(tc.id)}
                >
                  <Copy className="w-3 h-3" />
                </button>
                {otherSuites.length > 0 && (
                  <div className="relative group/move">
                    <button
                      className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-amber-500/10 hover:text-amber-400 transition-all"
                      style={{ color: 'var(--text-muted)' }}
                      title="Mover para outra suite"
                    >
                      <ArrowRightLeft className="w-3 h-3" />
                    </button>
                    <div
                      className="absolute right-0 top-full mt-0.5 hidden group-hover/move:block z-30 rounded-lg border shadow-xl min-w-[160px] overflow-hidden"
                      style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
                    >
                      <p className="px-3 py-1.5 text-xs font-semibold border-b" style={{ color: 'var(--text-muted)', borderColor: 'var(--border)' }}>Mover para</p>
                      {otherSuites.map((s: any) => (
                        <button
                          key={s.id}
                          className="w-full text-left px-3 py-2 text-xs hover:bg-white/5 transition-colors truncate"
                          style={{ color: 'var(--text)' }}
                          onClick={() => onMoveTc(tc.id, s.id)}
                        >
                          {s.name}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <button className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-red-500/10 hover:text-red-400 transition-all" style={{ color: 'var(--text-muted)' }} onClick={() => onDeleteTc(tc.id)}>
                  <Trash2 className="w-3 h-3" />
                </button></>}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
