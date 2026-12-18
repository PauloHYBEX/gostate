import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckSquare,
  FolderOpen,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { suitesApi, testcasesApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import RunCaseModal from '../features/collections/RunCaseModal';
import RunSuiteModal from '../features/collections/RunSuiteModal';
import SuiteItemCard, { type Collection } from '../features/collections/SuiteItemCard';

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
  const [runModal, setRunModal] = useState<{ tcId: string; title: string } | null>(null);
  const [runSuiteModal, setRunSuiteModal] = useState<{ suiteId: string; suiteName: string } | null>(null);
  const [filters, setFilters] = useSearchParams();
  const tagFilter = filters.get('tag') ?? '';
  const searchFilter = filters.get('search') ?? '';
  const [bulkSelected, setBulkSelected] = useState<Set<string>>(new Set());
  const [bulkSuiteCtx, setBulkSuiteCtx] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { kind: 'bulk' }
    | { kind: 'suite'; suite: Collection }
    | { kind: 'tc'; suiteId: string; tcId: string }
    | null
  >(null);

  const updateFilter = (key: 'tag' | 'search', value: string) => {
    const next = new URLSearchParams(filters);
    if (value) next.set(key, value);
    else next.delete(key);
    setFilters(next, { replace: true });
  };

  const { data: suitesData, isLoading, isError, refetch } = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suitesApi.list(projectId),
  });
  const suites = (suitesData?.data?.suites ?? []) as Collection[];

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
    mutationFn: (id: string) => suitesApi.remove(projectId, id),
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
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  };

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Catálogo &amp; QA · Agrupamento</span>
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
        <div className="oc-pane flex flex-wrap items-center gap-3 px-4 py-2.5" style={{ borderColor: 'var(--brand)', background: 'var(--primary-dim)' }}>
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
                    .map((s) => (
                      <button
                        type="button"
                        key={s.id}
                        className="w-full text-left px-3 py-2 font-mono text-xs hover:bg-[var(--deep)] transition-colors truncate cursor-pointer"
                        onClick={async () => {
                          for (const tcId of Array.from(bulkSelected)) {
                            await moveTc.mutateAsync({ suiteId: bulkSuiteCtx, tcId, targetSuiteId: s.id });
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
              onClick={() => setConfirmAction({ kind: 'bulk' })}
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
          <label className="oc-label" htmlFor="collection-name">Nome da coleção</label>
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
        <div role="alert" className="oc-pane oc-alert-error">
          <span>Não foi possível carregar as coleções deste projeto.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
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
            <SuiteItemCard
              key={suite.id}
              suite={suite}
              projectId={projectId}
              canWrite={canWrite}
              open={openSuites.has(suite.id)}
              onToggle={() => toggleSuite(suite.id)}
              onDelete={() => setConfirmAction({ kind: 'suite', suite })}
              showTcForm={showTcForm === suite.id}
              onShowTcForm={() => setShowTcForm(showTcForm === suite.id ? null : suite.id)}
              tcTitle={tcTitle}
              onTcTitle={setTcTitle}
              onCreateTc={() => createTc.mutate(suite.id)}
              onDeleteTc={(tcId) => setConfirmAction({ kind: 'tc', suiteId: suite.id, tcId })}
              onMoveTc={(tcId, targetSuiteId) => moveTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              onDuplicateTc={(tcId, targetSuiteId) => duplicateTc.mutate({ suiteId: suite.id, tcId, targetSuiteId })}
              otherSuites={suites.filter((s) => s.id !== suite.id)}
              onRename={(name) => updateSuite.mutate({ collection: suite, name })}
              onRunTc={(tcId, title) => setRunModal({ tcId, title })}
              onRunSuite={() => setRunSuiteModal({ suiteId: suite.id, suiteName: suite.name })}
              onEditTc={(tcId) => navigate(`/suites/${suite.id}/testcases/${tcId}/editor`)}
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

      {runModal && <RunCaseModal tcId={runModal.tcId} title={runModal.title} projectId={projectId} onClose={() => setRunModal(null)} />}
      {runSuiteModal && (
        <RunSuiteModal projectId={projectId} suiteId={runSuiteModal.suiteId} suiteName={runSuiteModal.suiteName} onClose={() => setRunSuiteModal(null)} />
      )}

      <TechnicalDialog
        open={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        eyebrow="Ação Destrutiva"
        title={
          confirmAction?.kind === 'suite'
            ? 'Excluir coleção'
            : confirmAction?.kind === 'bulk'
              ? 'Excluir casos selecionados'
              : 'Excluir caso de teste'
        }
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmAction(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={deleteSuite.isPending || deleteTc.isPending}
              onClick={async () => {
                if (!confirmAction) return;
                const action = confirmAction;
                setConfirmAction(null);
                if (action.kind === 'bulk' && bulkSuiteCtx) {
                  for (const tcId of Array.from(bulkSelected)) {
                    await deleteTc.mutateAsync({ suiteId: bulkSuiteCtx, tcId });
                  }
                  clearBulk();
                } else if (action.kind === 'suite') {
                  deleteSuite.mutate(action.suite.id);
                } else if (action.kind === 'tc') {
                  deleteTc.mutate({ suiteId: action.suiteId, tcId: action.tcId });
                }
              }}
            >
              Confirmar Exclusão
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            {confirmAction?.kind === 'bulk'
              ? `Deseja excluir ${bulkSelected.size} caso${bulkSelected.size !== 1 ? 's' : ''} de teste selecionado${bulkSelected.size !== 1 ? 's' : ''}?`
              : confirmAction?.kind === 'suite'
                ? `Deseja excluir a coleção “${confirmAction.suite.name}” e os ${confirmAction.suite.tc_count} casos vinculados?`
                : 'Deseja excluir este caso de teste?'}
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
