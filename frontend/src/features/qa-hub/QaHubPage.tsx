import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bug,
  CheckCircle2,
  FolderGit2,
  GitBranch,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import { extractApiError, formatDate } from '@shared/formatters';
import { useAuth } from '../../contexts/AuthContext';
import { useToast } from '../../components/Toast';
import { formatDuration } from '../../lib/utils';
import { execEngineApi } from '../executions/api';
import RerunWithBaseModal from '../executions/RerunWithBaseModal';
import Lightbox, { isBugEvidence, type LightboxItem } from '../shared/Lightbox';
import { qaHubApi, type QaEvidenceItem, type QaSpecSummary } from './api';
import { QaDocsDialog, QaSpecDetailPane, homologationBadge, type DetailTab } from './QaSpecDetailPane';

type HomologationFilter = '' | 'approved' | 'approved_with_remarks' | 'rejected';

export default function QaHubPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [sprintFilter, setSprintFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<HomologationFilter>('');
  const [search, setSearch] = useState('');
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('steps');
  const [showDocsDrawer, setShowDocsDrawer] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [showRerunModal, setShowRerunModal] = useState(false);

  const quickRerunMutation = useMutation({
    mutationFn: (execId: string) => execEngineApi.rerunExecution(execId, {}),
    onSuccess: (res) => {
      toast.success('Re-execução iniciada');
      if (res.data?.execution?.id) navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao re-executar')),
  });

  const summaryQuery = useQuery({
    queryKey: ['qa-hub-summary'],
    queryFn: async () => (await qaHubApi.summary()).data,
    retry: false,
  });

  const specsQuery = useQuery({
    queryKey: ['qa-hub-specs', sprintFilter, statusFilter, search],
    queryFn: async () =>
      (
        await qaHubApi.listSpecs({
          sprint: sprintFilter || undefined,
          status: statusFilter || undefined,
          search: search.trim() || undefined,
          limit: 200,
        })
      ).data,
    retry: false,
  });

  const specDetailQuery = useQuery({
    queryKey: ['qa-hub-spec-detail', selectedSpecId],
    queryFn: async () => (await qaHubApi.getSpec(selectedSpecId!)).data,
    enabled: Boolean(selectedSpecId),
  });

  const docsQuery = useQuery({
    queryKey: ['qa-hub-docs'],
    queryFn: async () => (await qaHubApi.listDocs()).data,
    enabled: showDocsDrawer,
  });

  const syncMutation = useMutation({
    mutationFn: () => qaHubApi.sync(),
    onSuccess: (res) => {
      const d = res.data;
      toast.success(`Sincronizado: ${d.specs} specs · ${d.sprints} sprints · ${d.runs} execuções · ${d.evidences} evidências`);
      qc.invalidateQueries({ queryKey: ['qa-hub-summary'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-specs'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-spec-detail'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-docs'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-components'] });
    },
    onError: (err) => toast.error(extractApiError(err, 'Não foi possível sincronizar a pasta QA.')),
  });

  const summary = summaryQuery.data;
  const specs = specsQuery.data?.specs ?? [];
  const detail = specDetailQuery.data;

  const lightboxItems: LightboxItem[] = useMemo(() => {
    const items = (detail?.evidence ?? []).filter(
      (ev: QaEvidenceItem) =>
        ev.type !== 'video' &&
        !ev.mimeType?.startsWith('video/') &&
        ev.type !== 'document' &&
        ev.type !== 'report'
    );
    return items.map((ev: QaEvidenceItem) => ({
      id: ev.id,
      url: ev.mediaUrl,
      label: ev.label,
      filename: ev.fileName,
      sprint: ev.sprint,
      isBug: ev.isBug || ev.type === 'bug' || isBugEvidence({ filename: ev.fileName, label: ev.label, url: ev.mediaUrl }),
      subtitle: ev.relativePath,
    }));
  }, [detail]);

  const activeSpec: QaSpecSummary | undefined = detail?.spec ?? specs.find((s) => s.id === selectedSpecId);

  const openEditor = () => {
    if (!activeSpec) return;
    const tcId = detail?.testCaseId || activeSpec.test_case_id;
    const suiteId = detail?.suiteId || activeSpec.suite_id;
    if (suiteId && tcId) {
      navigate(`/suites/${encodeURIComponent(suiteId)}/testcases/${encodeURIComponent(tcId)}/editor`);
    } else if (summary?.projectId) {
      navigate(`/app/test-cases?projectId=${encodeURIComponent(summary.projectId)}&q=${encodeURIComponent(activeSpec.title)}`);
    } else {
      toast.warning('Este spec ainda não possui Caso de Teste editável vinculado.');
    }
  };

  const openExecution = () => {
    const execId = detail?.executionId || activeSpec?.latest_execution_id;
    if (execId) navigate(`/executions/${execId}`);
    else toast.info('Nenhuma execução registrada para este spec.');
  };

  return (
    <div className="page-shell-wide space-y-6">
      <header className="page-header">
        <div className="min-w-0 space-y-1">
          <span className="oc-eyebrow">Acervo &amp; Homologação · qa-playwright</span>
          <h1 className="text-[var(--text)]">Hub QA Essence</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Explore suítes Playwright, execuções históricas, métricas de latência API, documentos de design e evidências.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={() => setShowDocsDrawer(true)} className="btn-secondary">
            <BookOpen className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>Documentos QA</span>
          </button>
          {canWrite && (
            <button type="button" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending} className="btn-primary">
              {syncMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> : <RefreshCw className="w-4 h-4" aria-hidden="true" />}
              <span>{syncMutation.isPending ? 'Sincronizando…' : 'Sincronizar Pasta QA'}</span>
            </button>
          )}
        </div>
      </header>

      {syncMutation.data && (
        <div role="status" className="oc-toolbar rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-[var(--text)]">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
            <span>
              Sincronização concluída: <strong>{syncMutation.data.data.specs}</strong> specs ·{' '}
              <strong>{syncMutation.data.data.sprints}</strong> sprints ·{' '}
              <strong>{syncMutation.data.data.runs}</strong> execuções ·{' '}
              <strong>{syncMutation.data.data.evidences}</strong> evidências
            </span>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)]">{syncMutation.data.data.sourcePath}</span>
        </div>
      )}

      {summary && (
        <section aria-label="Resumo do acervo QA" className="oc-ribbon">
          <div>
            <p className="oc-kicker">Specs</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--text)] tabular-nums">{summary.counts.specs}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{summary.counts.sprints} sprints</p>
          </div>
          <div>
            <p className="oc-kicker">Execuções</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--text)] tabular-nums">{summary.counts.runs}</p>
            <p className="text-[11px] text-[var(--text-muted)]">resultados importados</p>
          </div>
          <div>
            <p className="oc-kicker">Evidências</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--primary)] tabular-nums">{summary.counts.evidences}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{summary.counts.docs} docs</p>
          </div>
          <div>
            <p className="oc-kicker">Aprovados</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--success)] tabular-nums">{summary.counts.approved}</p>
            <p className="text-[11px] text-[var(--text-muted)]">homologação OK</p>
          </div>
          <div>
            <p className="oc-kicker">Com Ressalvas</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--warning)] tabular-nums">{summary.counts.approved_with_remarks}</p>
            <p className="text-[11px] text-[var(--text-muted)]">atenção requerida</p>
          </div>
          <div>
            <p className="oc-kicker">Reprovados</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--error)] tabular-nums">{summary.counts.rejected}</p>
            <p className="text-[11px] text-[var(--text-muted)]">falhas registradas</p>
          </div>
        </section>
      )}

      <section aria-label="Filtros do Hub QA" className="card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_1fr] gap-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Buscar spec, título ou branch
            <div className="relative mt-1">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                className="input pl-8"
                placeholder="Ex.: faturamento, cancelamento, 2100..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </label>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Sprint
            <select className="input mt-1" value={sprintFilter} onChange={(e) => setSprintFilter(e.target.value)}>
              <option value="">Todos os sprints ({summary?.counts.sprints ?? 0})</option>
              {(summary?.sprints ?? []).map((sp) => (
                <option key={sp.name} value={sp.name}>
                  {sp.label || sp.name} ({sp.total_specs})
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Status de Homologação
            <select className="input mt-1" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as HomologationFilter)}>
              <option value="">Todos os status</option>
              <option value="approved">Aprovado</option>
              <option value="approved_with_remarks">Com Ressalvas</option>
              <option value="rejected">Reprovado</option>
            </select>
          </label>
        </div>

        {(summary?.sprints?.length ?? 0) > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            <button
              type="button"
              onClick={() => setSprintFilter('')}
              className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                sprintFilter === ''
                  ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                  : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              Todos
            </button>
            {summary!.sprints.map((sp) => (
              <button
                key={sp.name}
                type="button"
                onClick={() => setSprintFilter(sprintFilter === sp.name ? '' : sp.name)}
                className={`rounded-full px-2.5 py-1 text-xs font-medium border transition-colors cursor-pointer ${
                  sprintFilter === sp.name
                    ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                {sp.label || sp.name} <span className="font-mono opacity-75">({sp.total_specs})</span>
              </button>
            ))}
          </div>
        )}
      </section>

      {specsQuery.isError ? (
        <div role="alert" className="oc-pane oc-alert-error">
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar as especificações QA.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void specsQuery.refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : specsQuery.isPending ? (
        <div className="card p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
          <span>Carregando especificações QA…</span>
        </div>
      ) : !summary?.synced && specs.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <FolderGit2 className="w-10 h-10 mx-auto text-[var(--primary)]" />
          <h2 className="text-base font-semibold text-[var(--text)]">Acervo QA ainda não sincronizado</h2>
          <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
            {canWrite ? (
              <>Clique em <strong>Sincronizar Pasta QA</strong> acima para importar todos os specs, resultados, métricas de API e evidências de <code className="font-mono">qa-playwright</code>.</>
            ) : (
              <>Nenhum acervo QA sincronizado ainda.</>
            )}
          </p>
          {canWrite && (
            <button type="button" onClick={() => syncMutation.mutate()} disabled={syncMutation.isPending} className="btn-primary mx-auto">
              {syncMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              <span>Sincronizar Agora</span>
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.35fr)] gap-5 items-start">
          <section aria-label="Lista de specs QA" className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <h2>[01] SUÍTES E SPECS ({specs.length})</h2>
              {summary?.lastSyncedAt && (
                <span className="text-[11px] font-normal text-[var(--text-muted)]">Sincronizado {formatDate(summary.lastSyncedAt)}</span>
              )}
            </div>

            {specs.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">Nenhum spec encontrado para os filtros atuais.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] max-h-[72vh] overflow-y-auto">
                {specs.map((spec) => {
                  const badge = homologationBadge(spec.quality_review_status, spec.latest_status);
                  const BadgeIcon = badge.Icon;
                  const active = selectedSpecId === spec.id;
                  return (
                    <li key={spec.id} className="cv-auto">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedSpecId(spec.id);
                          setDetailTab('steps');
                        }}
                        className={`w-full text-left px-4 py-3.5 transition-colors cursor-pointer space-y-2 ${
                          active ? 'bg-[var(--sidebar-active-bg)]/60 border-l-2 border-[var(--primary)]' : 'hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[var(--text)] break-words leading-snug">{spec.title}</p>
                          <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold shrink-0 ${badge.cls}`}>
                            <BadgeIcon className="w-3 h-3" aria-hidden="true" />
                            {badge.label}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--text-muted)]">
                          <span className="rounded bg-[var(--surface-2)] border border-[var(--border)] px-1.5 py-0.5 font-mono text-[var(--text)]">
                            {spec.sprint}
                          </span>
                          <span className="font-mono tabular-nums">{spec.steps_count} CTs</span>
                          <span className="font-mono tabular-nums">{spec.evidences_count} evidências</span>
                          {spec.bug_evidences_count > 0 && (
                            <span className="inline-flex items-center gap-1 text-rose-500 dark:text-rose-400 font-semibold">
                              <Bug className="w-3 h-3" /> {spec.bug_evidences_count} bug(s)
                            </span>
                          )}
                          {spec.api_metrics_count > 0 && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Activity className="w-3 h-3 text-[var(--primary)]" /> {spec.api_metrics_count} APIs
                            </span>
                          )}
                          {spec.duration_ms ? <span className="font-mono tabular-nums">{formatDuration(spec.duration_ms)}</span> : null}
                        </div>

                        {(spec.front_branch || spec.back_branch) && (
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-[var(--text-muted)]">
                            <GitBranch className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span className="truncate">{spec.front_branch || spec.back_branch}</span>
                          </div>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-label="Detalhes do spec" className="oc-pane overflow-hidden">
            <QaSpecDetailPane
              selectedSpecId={selectedSpecId}
              detail={detail}
              isPending={specDetailQuery.isPending}
              isError={specDetailQuery.isError}
              detailTab={detailTab}
              setDetailTab={setDetailTab}
              canWrite={canWrite}
              quickRerunPending={quickRerunMutation.isPending}
              onClearSelection={() => setSelectedSpecId(null)}
              onOpenEditor={openEditor}
              onOpenExecution={openExecution}
              onQuickRerun={(id) => quickRerunMutation.mutate(id)}
              onOpenRerunModal={() => setShowRerunModal(true)}
              onOpenLightbox={(idx) => {
                setLightboxIndex(idx);
                setLightboxOpen(true);
              }}
            />
          </section>
        </div>
      )}

      <Lightbox items={lightboxItems} initialIndex={lightboxIndex} open={lightboxOpen} onClose={() => setLightboxOpen(false)} />

      <RerunWithBaseModal
        open={showRerunModal}
        onClose={() => setShowRerunModal(false)}
        executionId={detail?.executionId || detail?.spec.latest_execution_id || undefined}
        testCaseId={detail?.spec.test_case_id || undefined}
        defaultTitle={detail?.spec.title}
      />

      <QaDocsDialog
        open={showDocsDrawer}
        onClose={() => setShowDocsDrawer(false)}
        docs={docsQuery.data?.docs ?? []}
        isPending={docsQuery.isPending}
      />
    </div>
  );
}
