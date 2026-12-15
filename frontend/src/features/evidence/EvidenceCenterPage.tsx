import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Box,
  Bug,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  X,
} from 'lucide-react';
import { formatDate } from '../../lib/utils';
import { AuthImage, downloadAuthMedia, resolveApiUrl } from '../shared/AuthImage';
import Lightbox, { isBugEvidence, type LightboxItem } from '../shared/Lightbox';
import { evidenceApi, type UnifiedEvidenceItem } from './api';

type TypeFilter = 'all' | 'screenshot' | 'bug' | 'video' | 'report';

function mapArtifactType(rawType: string, filename: string): UnifiedEvidenceItem['type'] {
  if (rawType === 'video' || /\.(mp4|webm)$/i.test(filename)) return 'video';
  if (rawType === 'bug' || isBugEvidence({ filename })) return 'bug';
  if (rawType === 'screenshot' || /\.(png|jpe?g|webp|gif)$/i.test(filename)) return 'screenshot';
  return 'report';
}

export default function EvidenceCenterPage() {
  const navigate = useNavigate();

  const [search, setSearch] = useState('');
  const [projectFilter, setProjectFilter] = useState('');
  const [sprintFilter, setSprintFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [onlyEphemeral, setOnlyEphemeral] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 48;

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const [videoPreview, setVideoPreview] = useState<UnifiedEvidenceItem | null>(null);

  const projectsQuery = useQuery({
    queryKey: ['evidence-projects'],
    queryFn: async () => (await evidenceApi.listProjects()).data.projects || [],
  });

  const summaryQuery = useQuery({
    queryKey: ['qa-hub-summary'],
    queryFn: async () => (await evidenceApi.getQaSummary()).data,
    retry: false,
  });

  const qaEvidenceQuery = useQuery({
    queryKey: ['evidence-qa-archive', sprintFilter, typeFilter, search],
    queryFn: async () =>
      (
        await evidenceApi.listQaEvidence({
          sprint: sprintFilter || undefined,
          type: typeFilter === 'all' ? undefined : typeFilter,
          search: search.trim() || undefined,
          limit: 600,
          page: 1,
        })
      ).data,
    retry: false,
  });

  const liveEvidenceQuery = useQuery({
    queryKey: ['evidence-live-executions', projectFilter],
    queryFn: async () => {
      const execRes = await evidenceApi.listRecentExecutions({
        project_id: projectFilter || undefined,
        limit: 20,
      });
      const execs = (execRes.data.executions || []).filter((e: any) => e.status !== 'queued');
      const details = await Promise.all(
        execs.slice(0, 15).map((e: any) =>
          evidenceApi.getExecutionDetail(e.id).then((r) => ({ exec: e, artifacts: r.data.artifacts || [] })).catch(() => null)
        )
      );
      const items: UnifiedEvidenceItem[] = [];
      for (const d of details) {
        if (!d) continue;
        for (const art of d.artifacts) {
          if (!art.url) continue;
          const mappedType = mapArtifactType(art.type, art.filename || '');
          const isEph = Boolean(d.exec.ephemeral_name || d.exec.execution_mode === 'ephemeral');
          items.push({
            id: `live-${art.id || art.filename}`,
            source: 'live-execution',
            type: mappedType,
            label: d.exec.tc_title || d.exec.script_filename || art.filename,
            fileName: art.filename,
            url: art.url,
            projectId: d.exec.project_id,
            projectName: d.exec.project_name,
            executionId: d.exec.id,
            isBug: mappedType === 'bug' || d.exec.status === 'failed',
            isEphemeral: isEph,
            ephemeralName: d.exec.ephemeral_name || null,
            createdAt: art.created_at || d.exec.created_at,
          });
        }
      }
      return items;
    },
    enabled: !sprintFilter,
    retry: false,
  });

  const qaProjectId = summaryQuery.data?.projectId || null;

  const combinedItems = useMemo(() => {
    const qaItems: UnifiedEvidenceItem[] =
      projectFilter && qaProjectId && projectFilter !== qaProjectId
        ? []
        : (qaEvidenceQuery.data?.evidence || []).map((ev) => {
            const bug = ev.isBug || ev.type === 'bug' || isBugEvidence({ filename: ev.fileName, label: ev.label, url: ev.mediaUrl });
            const type: UnifiedEvidenceItem['type'] =
              ev.type === 'video' ? 'video' : ev.type === 'report' ? 'report' : bug ? 'bug' : 'screenshot';
            return {
              id: `qa-${ev.id}`,
              source: 'qa-archive',
              type,
              label: ev.label || ev.fileName,
              fileName: ev.fileName,
              url: ev.mediaUrl,
              sprint: ev.sprint,
              projectId: qaProjectId || undefined,
              projectName: 'Essence QA Archive',
              specId: ev.specId,
              isBug: bug,
            };
          });

    const liveItems = liveEvidenceQuery.data || [];
    const merged = [...liveItems, ...qaItems];
    const term = search.trim().toLowerCase();

    return merged.filter((item) => {
      if (typeFilter !== 'all') {
        if (typeFilter === 'bug' && !item.isBug && item.type !== 'bug') return false;
        if (typeFilter !== 'bug' && item.type !== typeFilter) return false;
      }
      if (onlyEphemeral && !item.isEphemeral) return false;
      if (sprintFilter && item.sprint !== sprintFilter) return false;
      if (projectFilter && item.projectId && item.projectId !== projectFilter) return false;
      if (term) {
        const hay = `${item.label} ${item.fileName} ${item.sprint || ''} ${item.projectName || ''} ${item.ephemeralName || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }
      return true;
    });
  }, [qaEvidenceQuery.data, liveEvidenceQuery.data, projectFilter, qaProjectId, sprintFilter, typeFilter, onlyEphemeral, search]);

  const totalPages = Math.max(1, Math.ceil(combinedItems.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedItems = combinedItems.slice((safePage - 1) * pageSize, safePage * pageSize);

  const imageItems = useMemo(
    () => pagedItems.filter((item) => item.type === 'screenshot' || item.type === 'bug'),
    [pagedItems]
  );

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      imageItems.map((item) => ({
        id: item.id,
        url: item.url,
        label: item.label,
        filename: item.fileName,
        sprint: item.sprint,
        isBug: item.isBug,
        subtitle: item.projectName || item.sprint,
      })),
    [imageItems]
  );

  const bugCount = combinedItems.filter((i) => i.isBug || i.type === 'bug').length;
  const screenshotCount = combinedItems.filter((i) => i.type === 'screenshot' || i.type === 'bug').length;
  const videoCount = combinedItems.filter((i) => i.type === 'video').length;
  const reportCount = combinedItems.filter((i) => i.type === 'report').length;

  const isLoading = qaEvidenceQuery.isPending && liveEvidenceQuery.isPending;

  return (
    <div className="page-shell-wide space-y-6">
      <header className="page-header">
        <div className="min-w-0 space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--primary)]">
            Evidências & Artefatos
          </p>
          <h1 className="text-[var(--text)]">Central de Evidências</h1>
          <p className="text-sm text-[var(--text-muted)]">
            Galeria unificada de screenshots, capturas de bugs, vídeos e relatórios de execuções ao vivo e do acervo QA.
          </p>
        </div>
      </header>

      {/* Summary Strip */}
      <section aria-label="Resumo de evidências" className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="card p-3.5">
          <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Total Filtrado</p>
          <p className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">{combinedItems.length}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Screenshots</p>
          <p className="text-2xl font-bold font-mono text-[var(--primary)] mt-1 tabular-nums">{screenshotCount}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Bugs Sinalizados</p>
          <p className="text-2xl font-bold font-mono text-[var(--error)] mt-1 tabular-nums">{bugCount}</p>
        </div>
        <div className="card p-3.5">
          <p className="text-[11px] uppercase font-medium text-[var(--text-muted)]">Vídeos & Relatórios</p>
          <p className="text-2xl font-bold font-mono text-[var(--success)] mt-1 tabular-nums">{videoCount + reportCount}</p>
        </div>
      </section>

      {/* Filters Bar */}
      <section aria-label="Filtros de evidências" className="card p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Buscar evidência
            <div className="relative mt-1">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <input
                type="search"
                className="input pl-8"
                placeholder="Ex.: erro, pedido, bug, 2100..."
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
              />
            </div>
          </label>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Projeto
            <select
              className="input mt-1"
              value={projectFilter}
              onChange={(e) => {
                setProjectFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos os projetos</option>
              {(projectsQuery.data || []).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>

          <label className="block text-xs font-medium text-[var(--text-muted)]">
            Sprint QA
            <select
              className="input mt-1"
              value={sprintFilter}
              onChange={(e) => {
                setSprintFilter(e.target.value);
                setPage(1);
              }}
            >
              <option value="">Todos os sprints</option>
              {(summaryQuery.data?.sprints || []).map((s) => (
                <option key={s.name} value={s.name}>
                  {s.label || s.name} ({s.evidences_count})
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          {[
            { id: 'all', label: 'Todos', icon: Layers },
            { id: 'screenshot', label: 'Screenshots', icon: ImageIcon },
            { id: 'bug', label: 'Bugs', icon: Bug },
            { id: 'video', label: 'Vídeos', icon: Film },
            { id: 'report', label: 'Relatórios', icon: FileText },
          ].map((t) => {
            const Icon = t.icon;
            const active = typeFilter === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTypeFilter(t.id as TypeFilter);
                  setPage(1);
                }}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setOnlyEphemeral((v) => !v);
              setPage(1);
            }}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              onlyEphemeral
                ? 'border-cyan-500 bg-cyan-500/15 text-cyan-600 dark:text-cyan-300'
                : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Box className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Somente Efêmeras</span>
          </button>
        </div>
      </section>

      {/* Gallery */}
      {isLoading ? (
        <div className="card p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
          <span>Carregando evidências…</span>
        </div>
      ) : pagedItems.length === 0 ? (
        <div className="card p-12 text-center space-y-2">
          <ImageIcon className="w-10 h-10 mx-auto text-[var(--text-muted)]" />
          <p className="text-sm font-semibold text-[var(--text)]">Nenhuma evidência encontrada</p>
          <p className="text-xs text-[var(--text-muted)]">
            Ajuste os filtros ou sincronize o acervo QA no Hub QA.
          </p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {pagedItems.map((item) => {
              const isImg = item.type === 'screenshot' || item.type === 'bug';
              const imgIdx = isImg ? imageItems.findIndex((x) => x.id === item.id) : -1;

              return (
                <article
                  key={item.id}
                  className={`cv-auto card overflow-hidden flex flex-col ${
                    item.isBug ? 'border-rose-500/45' : ''
                  }`}
                >
                  {isImg ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (imgIdx >= 0) {
                          setLightboxIndex(imgIdx);
                          setLightboxOpen(true);
                        }
                      }}
                      className="relative aspect-video w-full overflow-hidden bg-slate-950 cursor-pointer group"
                    >
                      <AuthImage
                        src={item.url}
                        alt={item.label}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      {item.isBug && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-950/90 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                          <Bug className="w-3 h-3" /> (bug)
                        </span>
                      )}
                      {item.sprint && (
                        <span className="absolute bottom-2 right-2 rounded bg-slate-950/85 px-1.5 py-0.5 font-mono text-[10px] text-slate-200 border border-slate-700">
                          {item.sprint}
                        </span>
                      )}
                    </button>
                  ) : item.type === 'video' ? (
                    <button
                      type="button"
                      onClick={() => setVideoPreview(item)}
                      className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 bg-slate-950 text-slate-200 hover:bg-slate-900 cursor-pointer"
                    >
                      <Film className="w-8 h-8 text-sky-400" />
                      <span className="text-xs font-medium">Reproduzir vídeo (.webm)</span>
                      {item.isEphemeral && (
                        <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-cyan-500/45 bg-cyan-950/90 px-2 py-0.5 text-[10px] font-mono font-semibold text-cyan-200">
                          <Box className="w-3 h-3" /> {item.ephemeralName || 'Efêmero'}
                        </span>
                      )}
                    </button>
                  ) : (
                    <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-[var(--surface-2)] text-[var(--text-muted)]">
                      <FileText className="w-8 h-8 text-[var(--primary)]" />
                      <span className="font-mono text-xs uppercase">{item.type}</span>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col justify-between gap-2 p-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-xs font-semibold text-[var(--text)] line-clamp-2 break-words">
                        {item.label}
                      </p>
                      <p className="font-mono text-[10px] text-[var(--text-muted)] truncate">
                        {item.fileName}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-[var(--border)] text-[11px] text-[var(--text-muted)]">
                      <span className="truncate">
                        {item.source === 'live-execution'
                          ? item.createdAt
                            ? formatDate(item.createdAt)
                            : 'Execução ao vivo'
                          : item.sprint || 'Acervo QA'}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        {item.executionId && (
                          <button
                            type="button"
                            onClick={() => navigate(`/executions/${item.executionId}`)}
                            className="btn-ghost p-1"
                            title="Abrir execução"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void downloadAuthMedia(item.url, item.fileName || 'evidencia')}
                          className="btn-ghost p-1"
                          title="Baixar arquivo"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>

          {totalPages > 1 && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                Página {safePage} de {totalPages} ({combinedItems.length} itens)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="btn-secondary min-h-8 py-1 text-xs disabled:opacity-40"
                >
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="btn-secondary min-h-8 py-1 text-xs disabled:opacity-40"
                >
                  Próxima
                </button>
              </div>
            </div>
          )}
        </>
      )}

      <Lightbox
        items={lightboxItems}
        initialIndex={lightboxIndex}
        open={lightboxOpen}
        onClose={() => setLightboxOpen(false)}
      />

      {videoPreview && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={videoPreview.label}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4"
          onClick={() => setVideoPreview(null)}
        >
          <div className="card w-full max-w-4xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
              <span className="text-sm font-semibold text-[var(--text)] truncate">{videoPreview.label}</span>
              <button type="button" onClick={() => setVideoPreview(null)} className="btn-ghost p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="bg-black p-2">
              <video
                src={resolveApiUrl(videoPreview.url)}
                controls
                autoPlay
                preload="none"
                width={1280}
                height={720}
                className="w-full max-h-[72vh] rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
