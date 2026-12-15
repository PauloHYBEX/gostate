import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Bug,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  ExternalLink,
  FileText,
  FolderGit2,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Sliders,
  X,
  XCircle,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { formatDate, formatDuration } from '../../lib/utils';
import { execEngineApi } from '../executions/api';
import RerunWithBaseModal from '../executions/RerunWithBaseModal';
import { AuthImage, downloadAuthMedia } from '../shared/AuthImage';
import CodeViewer from '../shared/CodeViewer';
import Lightbox, { isBugEvidence, type LightboxItem } from '../shared/Lightbox';
import MarkdownViewer from '../shared/MarkdownViewer';
import { qaHubApi, type QaDocItem, type QaEvidenceItem, type QaSpecSummary } from './api';

type HomologationFilter = '' | 'approved' | 'approved_with_remarks' | 'rejected';
type DetailTab = 'steps' | 'api' | 'evidence' | 'docs' | 'code';

function homologationBadge(status?: string | null, latestStatus?: string | null) {
  const key = status || (latestStatus === 'passed' ? 'approved' : latestStatus === 'failed' ? 'rejected' : '');
  if (key === 'approved') {
    return {
      label: 'Aprovado',
      cls: 'border-emerald-500/35 bg-emerald-500/12 text-emerald-600 dark:text-emerald-300',
      Icon: CheckCircle2,
    };
  }
  if (key === 'approved_with_remarks') {
    return {
      label: 'Com Ressalvas',
      cls: 'border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300',
      Icon: AlertTriangle,
    };
  }
  if (key === 'rejected') {
    return {
      label: 'Reprovado',
      cls: 'border-rose-500/35 bg-rose-500/12 text-rose-700 dark:text-rose-300',
      Icon: XCircle,
    };
  }
  return {
    label: 'Sem execução',
    cls: 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]',
    Icon: Clock,
  };
}

function docContent(doc?: QaDocItem | string | null): string {
  if (!doc) return '';
  return typeof doc === 'string' ? doc : doc.content || '';
}

function docTitle(doc?: QaDocItem | string | null, fallback = 'Documento'): string {
  if (!doc || typeof doc === 'string') return fallback;
  return doc.title || doc.relativePath || fallback;
}

export default function QaHubPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();

  const [sprintFilter, setSprintFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<HomologationFilter>('');
  const [search, setSearch] = useState('');
  const [selectedSpecId, setSelectedSpecId] = useState<string | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>('steps');
  const [showDocsDrawer, setShowDocsDrawer] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [showRerunModal, setShowRerunModal] = useState(false);

  const quickRerunMutation = useMutation({
    mutationFn: (execId: string) => execEngineApi.rerunExecution(execId, {}),
    onSuccess: (res) => {
      toast.success('Re-execução iniciada');
      if (res.data?.execution?.id) navigate(`/executions/${res.data.execution.id}`);
    },
    onError: (err: any) => toast.error(err?.response?.data?.error || 'Erro ao re-executar'),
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
      toast.success(
        `Sincronizado: ${d.specs} specs · ${d.sprints} sprints · ${d.runs} execuções · ${d.evidences} evidências`
      );
      qc.invalidateQueries({ queryKey: ['qa-hub-summary'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-specs'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-spec-detail'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-docs'] });
      qc.invalidateQueries({ queryKey: ['qa-hub-components'] });
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || 'Não foi possível sincronizar a pasta QA.');
    },
  });

  const summary = summaryQuery.data;
  const specs = specsQuery.data?.specs ?? [];
  const detail = specDetailQuery.data;

  const lightboxItems: LightboxItem[] = useMemo(() => {
    const items = detail?.evidence ?? [];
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

  const activeSpec: QaSpecSummary | undefined =
    detail?.spec ?? specs.find((s) => s.id === selectedSpecId);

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

  const allDocs = docsQuery.data?.docs ?? [];
  const activeDoc = allDocs.find((d) => d.id === selectedDocId) ?? allDocs[0] ?? null;

  return (
    <div className="page-shell-wide space-y-6">
      {/* Header */}
      <header className="page-header">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
            Acervo & Homologação · qa-playwright
          </p>
          <h1 className="text-[var(--text)]">Hub QA Essence</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Explore suítes Playwright, execuções históricas, métricas de latência API, documentos de design e evidências.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setShowDocsDrawer(true)}
            className="btn-secondary"
          >
            <BookOpen className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <span>Documentos QA</span>
          </button>
          <button
            type="button"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="btn-primary"
          >
            {syncMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{syncMutation.isPending ? 'Sincronizando…' : 'Sincronizar Pasta QA'}</span>
          </button>
        </div>
      </header>

      {/* Live Sync Feedback Banner */}
      {syncMutation.data && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-3 text-xs sm:text-sm text-[var(--text)]"
        >
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" />
            <span>
              Sincronização concluída: <strong>{syncMutation.data.data.specs}</strong> specs ·{' '}
              <strong>{syncMutation.data.data.sprints}</strong> sprints ·{' '}
              <strong>{syncMutation.data.data.runs}</strong> runs ·{' '}
              <strong>{syncMutation.data.data.evidences}</strong> evidências
            </span>
          </div>
          <span className="font-mono text-xs text-[var(--text-muted)]">{syncMutation.data.data.sourcePath}</span>
        </div>
      )}

      {/* KPI Strip */}
      {summary && (
        <section aria-label="Resumo do acervo QA" className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Specs</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--text)] tabular-nums">{summary.counts.specs}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{summary.counts.sprints} sprints</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Runs</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--text)] tabular-nums">{summary.counts.runs}</p>
            <p className="text-[11px] text-[var(--text-muted)]">resultados importados</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Evidências</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--primary)] tabular-nums">{summary.counts.evidences}</p>
            <p className="text-[11px] text-[var(--text-muted)]">{summary.counts.docs} docs</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Aprovados</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--success)] tabular-nums">{summary.counts.approved}</p>
            <p className="text-[11px] text-[var(--text-muted)]">homologação OK</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Com Ressalvas</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--warning)] tabular-nums">{summary.counts.approved_with_remarks}</p>
            <p className="text-[11px] text-[var(--text-muted)]">atenção requerida</p>
          </div>
          <div className="card p-3.5">
            <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">Reprovados</p>
            <p className="mt-1 text-2xl font-bold font-mono text-[var(--error)] tabular-nums">{summary.counts.rejected}</p>
            <p className="text-[11px] text-[var(--text-muted)]">falhas registradas</p>
          </div>
        </section>
      )}

      {/* Filters */}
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
            <select
              className="input mt-1"
              value={sprintFilter}
              onChange={(e) => setSprintFilter(e.target.value)}
            >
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
            <select
              className="input mt-1"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as HomologationFilter)}
            >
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

      {/* Empty / Loading / Master-Detail */}
      {specsQuery.isPending ? (
        <div className="card p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
          <span>Carregando especificações QA…</span>
        </div>
      ) : !summary?.synced && specs.length === 0 ? (
        <div className="card p-10 text-center space-y-3">
          <FolderGit2 className="w-10 h-10 mx-auto text-[var(--primary)]" />
          <h2 className="text-base font-semibold text-[var(--text)]">Acervo QA ainda não sincronizado</h2>
          <p className="text-sm text-[var(--text-muted)] max-w-md mx-auto">
            Clique em <strong>Sincronizar Pasta QA</strong> acima para importar todos os specs, resultados, métricas de API e evidências de <code className="font-mono">qa-playwright</code>.
          </p>
          <button
            type="button"
            onClick={() => syncMutation.mutate()}
            disabled={syncMutation.isPending}
            className="btn-primary mx-auto"
          >
            {syncMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            <span>Sincronizar Agora</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1.35fr)] gap-5 items-start">
          {/* Spec List */}
          <section aria-label="Lista de specs QA" className="card overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
              <h2 className="text-sm font-semibold text-[var(--text)]">
                Suítes e Specs ({specs.length})
              </h2>
              {summary?.lastSyncedAt && (
                <span className="text-[11px] text-[var(--text-muted)]">
                  Sincronizado {formatDate(summary.lastSyncedAt)}
                </span>
              )}
            </div>

            {specs.length === 0 ? (
              <p className="p-6 text-center text-sm text-[var(--text-muted)]">
                Nenhum spec encontrado para os filtros atuais.
              </p>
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
                          <p className="text-sm font-semibold text-[var(--text)] break-words leading-snug">
                            {spec.title}
                          </p>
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
                          {spec.duration_ms ? (
                            <span className="font-mono tabular-nums">{formatDuration(spec.duration_ms)}</span>
                          ) : null}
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

          {/* Detail Panel */}
          <section aria-label="Detalhes do spec" className="card overflow-hidden">
            {!selectedSpecId ? (
              <div className="p-12 text-center space-y-2">
                <Layers className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
                <p className="text-sm font-semibold text-[var(--text)]">Selecione um spec na lista</p>
                <p className="text-xs text-[var(--text-muted)]">
                  Visualize a linha do tempo CT01..CTnn, latências de API em ms, galeria de evidências com zoom e documentação Markdown.
                </p>
              </div>
            ) : specDetailQuery.isPending ? (
              <div className="p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
                <span>Carregando detalhes do spec…</span>
              </div>
            ) : specDetailQuery.isError || !detail ? (
              <div className="p-8 text-center text-sm text-[var(--error)]">
                Não foi possível carregar os detalhes deste spec.
              </div>
            ) : (
              <div className="flex flex-col">
                {/* Detail Header */}
                <div className="p-4 sm:p-5 border-b border-[var(--border)] space-y-3 bg-[var(--surface-2)]/40">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                          {detail.spec.sprint}
                        </span>
                        {(() => {
                          const badge = homologationBadge(detail.spec.quality_review_status, detail.spec.latest_status);
                          const BadgeIcon = badge.Icon;
                          return (
                            <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                              <BadgeIcon className="w-3.5 h-3.5" />
                              {badge.label}
                            </span>
                          );
                        })()}
                      </div>
                      <h2 className="text-base sm:text-lg font-bold text-[var(--text)] break-words">
                        {detail.spec.title}
                      </h2>
                      <p className="font-mono text-[11px] text-[var(--text-muted)] break-all">
                        {detail.spec.source_path}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedSpecId(null)}
                      className="btn-ghost p-1.5 lg:hidden"
                      aria-label="Fechar detalhes"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button type="button" onClick={openEditor} className="btn-primary min-h-9 py-1.5 text-xs">
                      <Pencil className="w-3.5 h-3.5" />
                      <span>Abrir no Editor</span>
                    </button>
                    <button
                      type="button"
                      onClick={openExecution}
                      disabled={!detail.executionId && !detail.spec.latest_execution_id}
                      className="btn-secondary min-h-9 py-1.5 text-xs disabled:opacity-50"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Ver Execução</span>
                    </button>
                    {(detail.executionId || detail.spec.latest_execution_id) && (
                      <button
                        type="button"
                        disabled={quickRerunMutation.isPending}
                        onClick={() => quickRerunMutation.mutate((detail.executionId || detail.spec.latest_execution_id)!)}
                        className="btn-secondary min-h-9 py-1.5 text-xs text-[var(--success)] border-emerald-500/35"
                      >
                        {quickRerunMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
                        <span>Re-executar Agora</span>
                      </button>
                    )}
                    {(detail.executionId || detail.spec.latest_execution_id || detail.spec.test_case_id) && (
                      <button
                        type="button"
                        onClick={() => setShowRerunModal(true)}
                        className="btn-secondary min-h-9 py-1.5 text-xs"
                      >
                        <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
                        <span>Alterar Base & Re-executar</span>
                      </button>
                    )}
                    {(detail.spec.front_branch || detail.spec.back_branch) && (
                      <span className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] px-2.5 py-1.5 font-mono text-[11px] text-[var(--text-muted)]">
                        <GitBranch className="w-3.5 h-3.5 text-[var(--primary)]" />
                        Front: {detail.spec.front_branch || '—'} · Back: {detail.spec.back_branch || '—'}
                      </span>
                    )}
                  </div>
                </div>

                {/* Detail Tabs */}
                <div className="flex overflow-x-auto border-b border-[var(--border)] px-3 bg-[var(--surface-1)]">
                  {[
                    { id: 'steps', label: `CTs (${detail.steps.length})`, icon: ShieldCheck },
                    { id: 'api', label: `APIs (${detail.apiMetrics.length})`, icon: Activity },
                    { id: 'evidence', label: `Evidências (${detail.evidence.length})`, icon: ImageIcon },
                    { id: 'docs', label: 'Design & Sprint', icon: FileText },
                    { id: 'code', label: 'Código .spec.mjs', icon: Code2 },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    const active = detailTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setDetailTab(tab.id as DetailTab)}
                        className={`inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--primary)] text-[var(--primary)]'
                            : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Detail Tab Content */}
                <div className="p-4 sm:p-5 max-h-[62vh] overflow-y-auto space-y-4">
                  {detailTab === 'steps' && (
                    <div className="space-y-2.5">
                      {detail.steps.length === 0 ? (
                        <p className="text-sm text-[var(--text-muted)] text-center py-8">
                          Nenhum passo CT01..CTnn registrado para este spec.
                        </p>
                      ) : (
                        <ol className="space-y-2">
                          {detail.steps.map((step, idx) => {
                            const st = (step.status || '').toUpperCase();
                            const isFail = st.includes('FAIL') || st.includes('REPROV') || st === 'ERROR';
                            const isWarn = st.includes('WARN') || st.includes('RESSALV');
                            return (
                              <li
                                key={idx}
                                className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 space-y-1"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex items-start gap-2 min-w-0">
                                    {isFail ? (
                                      <XCircle className="w-4 h-4 text-[var(--error)] mt-0.5 shrink-0" />
                                    ) : isWarn ? (
                                      <AlertTriangle className="w-4 h-4 text-[var(--warning)] mt-0.5 shrink-0" />
                                    ) : (
                                      <CheckCircle2 className="w-4 h-4 text-[var(--success)] mt-0.5 shrink-0" />
                                    )}
                                    <span className="text-xs sm:text-sm font-semibold text-[var(--text)] break-words">
                                      {step.name}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2 shrink-0">
                                    {step.durationMs != null && (
                                      <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                                        {step.durationMs}ms
                                      </span>
                                    )}
                                    <span
                                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                                        isFail
                                          ? 'bg-[var(--error)]/15 text-[var(--error)]'
                                          : isWarn
                                            ? 'bg-[var(--warning)]/15 text-[var(--warning)]'
                                            : 'bg-[var(--success)]/15 text-[var(--success)]'
                                      }`}
                                    >
                                      {step.status || 'OK'}
                                    </span>
                                  </div>
                                </div>
                                {step.details && (
                                  <p className="text-xs text-[var(--text-muted)] pl-6 leading-relaxed break-words">
                                    {step.details}
                                  </p>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      )}
                    </div>
                  )}

                  {detailTab === 'api' && (
                    <div className="space-y-3">
                      {detail.apiMetrics.length === 0 ? (
                        <p className="text-sm text-[var(--text-muted)] text-center py-8">
                          Nenhuma chamada HTTP / métrica de latência registrada neste spec.
                        </p>
                      ) : (
                        <>
                          <div className="grid grid-cols-3 gap-2">
                            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                              <p className="text-[10px] uppercase text-[var(--text-muted)]">Chamadas</p>
                              <p className="text-base font-bold font-mono text-[var(--text)] tabular-nums">{detail.apiMetrics.length}</p>
                            </div>
                            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                              <p className="text-[10px] uppercase text-[var(--text-muted)]">Erros HTTP</p>
                              <p className="text-base font-bold font-mono text-[var(--error)] tabular-nums">
                                {detail.apiMetrics.filter((m) => (m.status ?? 200) >= 400).length}
                              </p>
                            </div>
                            <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                              <p className="text-[10px] uppercase text-[var(--text-muted)]">Latência Média</p>
                              <p className="text-base font-bold font-mono text-[var(--primary)] tabular-nums">
                                {(() => {
                                  const withMs = detail.apiMetrics.filter((m) => typeof m.durationMs === 'number');
                                  if (!withMs.length) return '—';
                                  const avg = Math.round(withMs.reduce((acc, m) => acc + (m.durationMs || 0), 0) / withMs.length);
                                  return `${avg}ms`;
                                })()}
                              </p>
                            </div>
                          </div>
                          <div className="overflow-x-auto rounded-lg border border-[var(--border)]">
                            <table className="w-full text-xs">
                              <thead>
                                <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-left">
                                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">Método</th>
                                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">Endpoint</th>
                                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)]">Status</th>
                                  <th className="px-3 py-2 font-semibold text-[var(--text-muted)] text-right">Latência</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[var(--border)]">
                                {detail.apiMetrics.map((m, idx) => {
                                  const status = m.status ?? 200;
                                  const isErr = status >= 400;
                                  return (
                                    <tr key={idx} className="hover:bg-[var(--surface-2)]/60">
                                      <td className="px-3 py-2 font-mono font-semibold text-[var(--primary)]">{m.method || 'GET'}</td>
                                      <td className="px-3 py-2 font-mono text-[var(--text)] break-all max-w-[260px]">
                                        {m.endpoint || m.url || '—'}
                                      </td>
                                      <td className="px-3 py-2">
                                        <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${
                                          isErr ? 'bg-[var(--error)]/15 text-[var(--error)]' : 'bg-[var(--success)]/15 text-[var(--success)]'
                                        }`}>
                                          {status}
                                        </span>
                                      </td>
                                      <td className="px-3 py-2 font-mono text-right tabular-nums text-[var(--text-muted)]">
                                        {m.durationMs != null ? `${m.durationMs} ms` : '—'}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </>
                      )}
                    </div>
                  )}

                  {detailTab === 'evidence' && (
                    <div>
                      {detail.evidence.length === 0 ? (
                        <p className="text-sm text-[var(--text-muted)] text-center py-8">
                          Nenhuma evidência anexada a este spec.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {detail.evidence.map((ev, idx) => {
                            const bug = ev.isBug || ev.type === 'bug' || isBugEvidence({ filename: ev.fileName, label: ev.label, url: ev.mediaUrl });
                            return (
                                <div
                                  key={ev.id || idx}
                                  className={`cv-auto group overflow-hidden rounded-xl border transition-colors ${
                                    bug ? 'border-rose-500/50 bg-rose-500/5' : 'border-[var(--border)] bg-[var(--surface-2)]'
                                  }`}
                                >
                                <button
                                  type="button"
                                  onClick={() => {
                                    setLightboxIndex(idx);
                                    setLightboxOpen(true);
                                  }}
                                  className="relative block w-full aspect-video overflow-hidden bg-slate-950 cursor-pointer"
                                >
                                  <AuthImage
                                    src={ev.mediaUrl}
                                    alt={ev.label || ev.fileName}
                                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
                                  />
                                  {bug && (
                                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-950/90 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                                      <Bug className="w-3 h-3" /> (bug)
                                    </span>
                                  )}
                                </button>
                                <div className="flex items-center justify-between gap-2 p-2.5">
                                  <div className="min-w-0">
                                    <p className="truncate text-xs font-semibold text-[var(--text)]">
                                      {ev.label || ev.fileName}
                                    </p>
                                    <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                                      {ev.fileName}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => void downloadAuthMedia(ev.mediaUrl, ev.fileName || 'evidencia.png')}
                                    className="btn-ghost p-1.5 shrink-0"
                                    title="Baixar evidência"
                                    aria-label={`Baixar ${ev.fileName}`}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {detailTab === 'docs' && (
                    <div className="space-y-5">
                      {!docContent(detail.designDoc) && !docContent(detail.sprintDoc) ? (
                        <p className="text-sm text-[var(--text-muted)] text-center py-8">
                          Nenhum documento de Design de Teste ou Sprint vinculado diretamente a este spec. Use o botão "Documentos QA" no topo para explorar todo o acervo Markdown.
                        </p>
                      ) : (
                        <>
                          {docContent(detail.designDoc) && (
                            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4">
                              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                                Design de Teste — {docTitle(detail.designDoc, 'Especificação')}
                              </h3>
                              <MarkdownViewer content={docContent(detail.designDoc)} />
                            </div>
                          )}
                          {docContent(detail.sprintDoc) && (
                            <div className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4">
                              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
                                Relatório da Sprint — {docTitle(detail.sprintDoc, 'Sprint')}
                              </h3>
                              <MarkdownViewer content={docContent(detail.sprintDoc)} />
                            </div>
                          )}
                        </>
                      )}
                    </div>
                  )}

                  {detailTab === 'code' && (
                    <div>
                      {detail.sourceCode ? (
                        <CodeViewer
                          code={detail.sourceCode}
                          filename={detail.spec.source_path.split('/').pop() || `${detail.spec.spec_key}.spec.mjs`}
                          language="playwright"
                          maxHeight="480px"
                        />
                      ) : (
                        <p className="text-sm text-[var(--text-muted)] text-center py-8">
                          Código-fonte `.spec.mjs` não disponível para este registro.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Lightbox for spec evidence */}
      <Lightbox
        items={lightboxItems}
        initialIndex={lightboxIndex}
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />

      <RerunWithBaseModal
        open={showRerunModal}
        onClose={() => setShowRerunModal(false)}
        executionId={detail?.executionId || detail?.spec.latest_execution_id || undefined}
        testCaseId={detail?.spec.test_case_id || undefined}
        defaultTitle={detail?.spec.title}
      />

      {/* All QA Docs Drawer */}
      {showDocsDrawer && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-sm" onClick={() => setShowDocsDrawer(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Documentos QA Markdown"
            className="flex h-full w-full max-w-4xl flex-col border-l border-[var(--border)] bg-[var(--surface-1)] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
              <div className="flex items-center gap-2">
                <BookOpen className="w-5 h-5 text-[var(--primary)]" />
                <div>
                  <h2 className="text-base font-bold text-[var(--text)]">Documentação QA & Design de Teste</h2>
                  <p className="text-xs text-[var(--text-muted)]">Arquivos Markdown importados de design-de-teste/ e docs/</p>
                </div>
              </div>
              <button type="button" onClick={() => setShowDocsDrawer(false)} className="btn-ghost p-1.5" aria-label="Fechar documentos">
                <X className="w-5 h-5" />
              </button>
            </div>

            {docsQuery.isPending ? (
              <div className="flex flex-1 items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
                <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" /> Carregando documentos…
              </div>
            ) : allDocs.length === 0 ? (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-[var(--text-muted)]">
                Nenhum documento sincronizado ainda.
              </div>
            ) : (
              <div className="grid flex-1 min-h-0 grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
                <ul className="border-b md:border-b-0 md:border-r border-[var(--border)] overflow-y-auto max-h-48 md:max-h-none divide-y divide-[var(--border)]">
                  {allDocs.map((doc) => (
                    <li key={doc.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`w-full text-left px-4 py-3 text-xs transition-colors cursor-pointer ${
                          activeDoc?.id === doc.id ? 'bg-[var(--sidebar-active-bg)] text-[var(--text)] font-semibold' : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)]'
                        }`}
                      >
                        <p className="truncate text-[var(--text)]">{doc.title}</p>
                        <p className="mt-0.5 truncate font-mono text-[10px] opacity-75">
                          {doc.sprint || doc.category}
                        </p>
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="overflow-y-auto p-5">
                  {activeDoc && (
                    <div className="space-y-3">
                      <div className="border-b border-[var(--border)] pb-2">
                        <p className="font-mono text-[11px] text-[var(--text-muted)]">{activeDoc.relativePath}</p>
                        <h3 className="text-base font-bold text-[var(--text)]">{activeDoc.title}</h3>
                      </div>
                      <MarkdownViewer content={activeDoc.content} />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
