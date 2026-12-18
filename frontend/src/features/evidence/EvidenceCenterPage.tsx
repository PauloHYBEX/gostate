import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Box,
  Bug,
  Download,
  ExternalLink,
  FileText,
  Film,
  Image as ImageIcon,
  Layers,
  Loader2,
  RefreshCw,
  Search,
} from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { navigateWithTransition } from '@shared/viewTransition';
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
      const res = await evidenceApi.listRecentArtifacts({
        project_id: projectFilter || undefined,
        limit: 300,
      });
      const artifacts = res.data.artifacts || [];
      const items: UnifiedEvidenceItem[] = [];
      for (const art of artifacts) {
        if (!art.url) continue;
        const mappedType = mapArtifactType(art.type, art.filename || '');
        const isEph = Boolean(art.ephemeral_name || art.execution_mode === 'ephemeral');
        items.push({
          id: `live-${art.id || art.filename}`,
          source: 'live-execution',
          type: mappedType,
          label: art.tc_title || art.script_filename || art.filename,
          fileName: art.filename,
          url: art.url,
          sprint: art.sprint || undefined,
          projectId: art.project_id || undefined,
          projectName: art.project_name || undefined,
          executionId: art.execution_id,
          isBug: mappedType === 'bug' || art.execution_status === 'failed',
          isEphemeral: isEph,
          ephemeralName: art.ephemeral_name || null,
          createdAt: art.created_at || art.execution_created_at || undefined,
        });
      }
      return items;
    },
    retry: false,
  });

  const qaProjectId = summaryQuery.data?.projectId || null;

  const combinedItems = useMemo(() => {
    const liveItems = liveEvidenceQuery.data || [];
    const liveIds = new Set(liveItems.map((i) => i.id.replace(/^live-/, '')));
    const qaItems: UnifiedEvidenceItem[] =
      projectFilter && qaProjectId && projectFilter !== qaProjectId
        ? []
        : (qaEvidenceQuery.data?.evidence || [])
            .filter((ev) => !liveIds.has(ev.id))
            .map((ev) => {
              const bug =
                ev.isBug ||
                ev.type === 'bug' ||
                isBugEvidence({ filename: ev.fileName, label: ev.label, url: ev.mediaUrl });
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
                projectName: 'Essence',
                specId: ev.specId,
                isBug: bug,
              };
            });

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
          <span className="oc-eyebrow">Evidências &amp; Artefatos</span>
          <h1 className="text-[var(--text)]">Central de Evidências</h1>
          <p className="text-sm prose-copy text-[var(--text-muted)]">
            Galeria unificada de screenshots, capturas de bugs, vídeos e relatórios de execuções ao vivo e do acervo QA.
          </p>
        </div>
      </header>

      {/* Telemetry Ribbon */}
      <section aria-label="Resumo de evidências" className="oc-ribbon">
        <div>
          <p className="oc-kicker">Total Filtrado</p>
          <p className="text-2xl font-bold font-mono text-[var(--text)] mt-1 tabular-nums">{combinedItems.length}</p>
        </div>
        <div>
          <p className="oc-kicker">Screenshots</p>
          <p className="text-2xl font-bold font-mono text-[var(--primary)] mt-1 tabular-nums">{screenshotCount}</p>
        </div>
        <div>
          <p className="oc-kicker">Bugs Sinalizados</p>
          <p className="text-2xl font-bold font-mono text-[var(--error)] mt-1 tabular-nums">{bugCount}</p>
        </div>
        <div>
          <p className="oc-kicker">Vídeos &amp; Relatórios</p>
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
      {(liveEvidenceQuery.isError || qaEvidenceQuery.isError) && (
        <div
          role="alert"
          className="oc-pane oc-alert-error"
          style={{ borderColor: 'var(--brand)', color: 'var(--brand)' }}
        >
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar todas as evidências.
          </span>
          <button
            type="button"
            className="btn-secondary min-h-8 py-1 px-2.5 text-xs"
            onClick={() => {
              void liveEvidenceQuery.refetch();
              void qaEvidenceQuery.refetch();
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      )}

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
          <div className="oc-mosaic grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 rounded-md overflow-hidden">
            {pagedItems.map((item) => {
              const isImg = item.type === 'screenshot' || item.type === 'bug';
              const imgIdx = isImg ? imageItems.findIndex((x) => x.id === item.id) : -1;

              return (
                <article
                  key={item.id}
                  className={`cv-auto oc-mosaic-cell overflow-hidden flex flex-col ${
                    item.isBug ? 'ring-1 ring-inset ring-rose-500/40' : ''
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
                      className="relative aspect-video w-full overflow-hidden bg-[#050505] cursor-pointer group"
                    >
                      <AuthImage
                        src={item.url}
                        alt={item.label}
                        className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                      />
                      {item.isBug && (
                        <span
                          className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-semibold"
                          style={{
                            borderColor: 'var(--brand)',
                            background: 'rgba(8, 8, 10, 0.9)',
                            color: '#ef4444',
                          }}
                        >
                          <Bug className="w-3 h-3" /> (bug)
                        </span>
                      )}
                      {item.sprint && (
                        <span
                          className="absolute bottom-2 right-2 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]"
                          style={{
                            background: 'rgba(8, 8, 10, 0.9)',
                            borderColor: 'var(--hair)',
                            color: '#ffffff',
                          }}
                        >
                          {item.sprint}
                        </span>
                      )}
                    </button>
                  ) : item.type === 'video' ? (
                    <button
                      type="button"
                      onClick={() => setVideoPreview(item)}
                      className="relative flex aspect-video w-full flex-col items-center justify-center gap-2 bg-[#050505] text-white hover:bg-[#08080a] cursor-pointer"
                    >
                      <Film className="w-8 h-8" style={{ color: 'var(--cyan)' }} />
                      <span className="font-mono text-xs font-medium">Reproduzir vídeo (.webm)</span>
                      {item.isEphemeral && (
                        <span
                          className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 text-[10px] font-mono font-semibold"
                          style={{
                            borderColor: 'var(--cyan)',
                            background: 'rgba(8, 8, 10, 0.9)',
                            color: 'var(--cyan)',
                          }}
                        >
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
                            onClick={() => navigateWithTransition(navigate, `/executions/${item.executionId}`)}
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

      <TechnicalDialog
        open={Boolean(videoPreview)}
        onClose={() => setVideoPreview(null)}
        size="xl"
        eyebrow={videoPreview?.ephemeralName ? `Efêmero · ${videoPreview.ephemeralName}` : 'Evidência em Vídeo'}
        title={videoPreview?.label || 'Vídeo .webm'}
        ariaLabel={videoPreview?.label || 'Reproduzir vídeo'}
      >
        {videoPreview && (
          <div className="bg-[#050505] rounded-md overflow-hidden border border-[var(--border)]">
            <video
              src={resolveApiUrl(videoPreview.url)}
              controls
              autoPlay
              preload="none"
              width={1280}
              height={720}
              className="w-full max-h-[72vh]"
            />
          </div>
        )}
      </TechnicalDialog>
    </div>
  );
}
