import { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Bug,
  CheckCircle2,
  Clock,
  Code2,
  Download,
  ExternalLink,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  RotateCcw,
  ShieldCheck,
  Sliders,
  X,
  XCircle,
} from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { AuthImage, downloadAuthMedia, resolveApiUrl } from '../shared/AuthImage';
import CodeViewer from '../shared/CodeViewer';
import { isBugEvidence } from '../shared/Lightbox';
import MarkdownViewer from '../shared/MarkdownViewer';
import type { QaDocItem, QaSpecDetail } from './api';

export type DetailTab = 'steps' | 'api' | 'evidence' | 'docs' | 'code';

export function homologationBadge(status?: string | null, latestStatus?: string | null) {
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

export function QaSpecDetailPane({
  selectedSpecId,
  detail,
  isPending,
  isError,
  detailTab,
  setDetailTab,
  canWrite,
  quickRerunPending,
  onClearSelection,
  onOpenEditor,
  onOpenExecution,
  onQuickRerun,
  onOpenRerunModal,
  onOpenLightbox,
}: {
  selectedSpecId: string | null;
  detail?: QaSpecDetail;
  isPending: boolean;
  isError: boolean;
  detailTab: DetailTab;
  setDetailTab: (tab: DetailTab) => void;
  canWrite: boolean;
  quickRerunPending: boolean;
  onClearSelection: () => void;
  onOpenEditor: () => void;
  onOpenExecution: () => void;
  onQuickRerun: (execId: string) => void;
  onOpenRerunModal: () => void;
  onOpenLightbox: (index: number) => void;
}) {
  if (!selectedSpecId) {
    return (
      <div className="p-12 text-center space-y-2">
        <Layers className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
        <p className="text-sm font-semibold text-[var(--text)]">Selecione um spec na lista</p>
        <p className="text-xs text-[var(--text-muted)]">
          Visualize a linha do tempo CT01..CTnn, latências de API em ms, galeria de evidências com zoom e documentação Markdown.
        </p>
      </div>
    );
  }

  if (isPending) {
    return (
      <div className="p-12 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
        <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
        <span>Carregando detalhes do spec…</span>
      </div>
    );
  }

  if (isError || !detail) {
    return <div className="p-8 text-center text-sm text-[var(--error)]">Não foi possível carregar os detalhes deste spec.</div>;
  }

  const badge = homologationBadge(detail.spec.quality_review_status, detail.spec.latest_status);
  const BadgeIcon = badge.Icon;
  const execId = detail.executionId || detail.spec.latest_execution_id;

  return (
    <div className="flex flex-col">
      <div className="p-4 sm:p-5 border-b border-[var(--border)] space-y-3 bg-[var(--surface-2)]/40">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text)]">
                {detail.spec.sprint}
              </span>
              <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${badge.cls}`}>
                <BadgeIcon className="w-3.5 h-3.5" />
                {badge.label}
              </span>
            </div>
            <h2 className="text-base sm:text-lg font-bold text-[var(--text)] break-words">{detail.spec.title}</h2>
            <p className="font-mono text-[11px] text-[var(--text-muted)] break-all">{detail.spec.source_path}</p>
          </div>
          <button type="button" onClick={onClearSelection} className="btn-ghost p-1.5 lg:hidden" aria-label="Fechar detalhes">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button type="button" onClick={onOpenEditor} className="btn-primary min-h-9 py-1.5 text-xs">
            <Pencil className="w-3.5 h-3.5" />
            <span>Abrir no Editor</span>
          </button>
          <button
            type="button"
            onClick={onOpenExecution}
            disabled={!execId}
            className="btn-secondary min-h-9 py-1.5 text-xs disabled:opacity-50"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Ver Execução</span>
          </button>
          {canWrite && execId && (
            <button
              type="button"
              disabled={quickRerunPending}
              onClick={() => onQuickRerun(execId)}
              className="btn-secondary min-h-9 py-1.5 text-xs text-[var(--success)] border-emerald-500/35"
            >
              {quickRerunPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              <span>Re-executar Agora</span>
            </button>
          )}
          {canWrite && (execId || detail.spec.test_case_id) && (
            <button type="button" onClick={onOpenRerunModal} className="btn-secondary min-h-9 py-1.5 text-xs">
              <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Alterar Base &amp; Re-executar</span>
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

      <div className="flex overflow-x-auto border-b border-[var(--border)] px-3 bg-[var(--surface-1)]">
        {(
          [
            { id: 'steps', label: `CTs (${detail.steps.length})`, icon: ShieldCheck },
            { id: 'api', label: `APIs (${detail.apiMetrics.length})`, icon: Activity },
            { id: 'evidence', label: `Evidências (${detail.evidence.length})`, icon: ImageIcon },
            { id: 'docs', label: 'Design & Sprint', icon: FileText },
            { id: 'code', label: 'Código .spec.mjs', icon: Code2 },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = detailTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setDetailTab(tab.id)}
              className={`oc-tab-btn ${
                active ? 'border-[var(--primary)] text-[var(--primary)]' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text)]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      <div className="p-4 sm:p-5 max-h-[62vh] overflow-y-auto space-y-4">
        {detailTab === 'steps' && (
          <div className="space-y-2.5">
            {detail.steps.length === 0 ? (
              <p className="text-sm text-[var(--text-muted)] text-center py-8">Nenhum passo CT01..CTnn registrado para este spec.</p>
            ) : (
              <ol className="space-y-2">
                {detail.steps.map((step, idx) => {
                  const st = (step.status || '').toUpperCase();
                  const isFail = st.includes('FAIL') || st.includes('REPROV') || st === 'ERROR';
                  const isWarn = st.includes('WARN') || st.includes('RESSALV');
                  return (
                    <li key={idx} className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2 min-w-0">
                          {isFail ? (
                            <XCircle className="w-4 h-4 text-[var(--error)] mt-0.5 shrink-0" />
                          ) : isWarn ? (
                            <AlertTriangle className="w-4 h-4 text-[var(--warning)] mt-0.5 shrink-0" />
                          ) : (
                            <CheckCircle2 className="w-4 h-4 text-[var(--success)] mt-0.5 shrink-0" />
                          )}
                          <span className="text-xs sm:text-sm font-semibold text-[var(--text)] break-words">{step.name}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {step.durationMs != null && (
                            <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">{step.durationMs}ms</span>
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
                      {step.details && <p className="text-xs text-[var(--text-muted)] pl-6 leading-relaxed break-words">{step.details}</p>}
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
              <p className="text-sm text-[var(--text-muted)] text-center py-8">Nenhuma chamada HTTP / métrica de latência registrada neste spec.</p>
            ) : (
              <>
                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                    <p className="oc-kicker">Chamadas</p>
                    <p className="text-base font-bold font-mono text-[var(--text)] tabular-nums">{detail.apiMetrics.length}</p>
                  </div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                    <p className="oc-kicker">Erros HTTP</p>
                    <p className="text-base font-bold font-mono text-[var(--error)] tabular-nums">
                      {detail.apiMetrics.filter((m) => (m.status ?? 200) >= 400).length}
                    </p>
                  </div>
                  <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                    <p className="oc-kicker">Latência Média</p>
                    <p className="text-base font-bold font-mono text-[var(--primary)] tabular-nums">
                      {(() => {
                        const withMs = detail.apiMetrics.filter((m) => typeof m.durationMs === 'number');
                        if (!withMs.length) return '—';
                        return `${Math.round(withMs.reduce((acc, m) => acc + (m.durationMs || 0), 0) / withMs.length)}ms`;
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
                            <td className="px-3 py-2 font-mono text-[var(--text)] break-all max-w-[260px]">{m.endpoint || m.url || '—'}</td>
                            <td className="px-3 py-2">
                              <span className={`rounded px-1.5 py-0.5 font-mono font-semibold ${isErr ? 'bg-[var(--error)]/15 text-[var(--error)]' : 'bg-[var(--success)]/15 text-[var(--success)]'}`}>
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
              <p className="text-sm text-[var(--text-muted)] text-center py-8">Nenhuma evidência anexada a este spec.</p>
            ) : (
              <div className="oc-mosaic grid-cols-1 sm:grid-cols-2 rounded-md overflow-hidden">
                {detail.evidence.map((ev, idx) => {
                  const isVideo = ev.type === 'video' || Boolean(ev.mimeType?.startsWith('video/'));
                  const isDoc = ev.type === 'document' || ev.type === 'report';
                  const bug = ev.isBug || ev.type === 'bug' || isBugEvidence({ filename: ev.fileName, label: ev.label, url: ev.mediaUrl });
                  const imgIdx = detail.evidence
                    .slice(0, idx)
                    .filter((item) => item.type !== 'video' && !item.mimeType?.startsWith('video/') && item.type !== 'document' && item.type !== 'report').length;
                  return (
                    <div key={ev.id || idx} className={`cv-auto oc-mosaic-cell group overflow-hidden transition-colors ${bug ? 'ring-1 ring-inset ring-rose-500/45' : ''}`}>
                      {isVideo ? (
                        <div className="relative aspect-video w-full overflow-hidden bg-black">
                          <video
                            src={resolveApiUrl(ev.mediaUrl)}
                            controls
                            preload="metadata"
                            className="h-full w-full object-contain bg-black"
                          />
                        </div>
                      ) : isDoc ? (
                        <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-[var(--surface-2)] text-[var(--text-muted)]">
                          <FileText className="w-8 h-8 text-[var(--primary)]" />
                          <span className="font-mono text-xs uppercase">{ev.type}</span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onOpenLightbox(imgIdx)}
                          className="relative block w-full aspect-video overflow-hidden bg-[#050505] cursor-pointer"
                        >
                          <AuthImage src={ev.mediaUrl} alt={ev.label || ev.fileName} className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.02]" />
                          {bug && (
                            <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md border border-rose-500/50 bg-rose-950/90 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                              <Bug className="w-3 h-3" /> (bug)
                            </span>
                          )}
                        </button>
                      )}
                      <div className="flex items-center justify-between gap-2 p-2.5">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-semibold text-[var(--text)]">{ev.label || ev.fileName}</p>
                          <p className="truncate font-mono text-[10px] text-[var(--text-muted)]">{ev.fileName}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void downloadAuthMedia(ev.mediaUrl, ev.fileName || (isVideo ? 'evidencia.webm' : 'evidencia.png'))}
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
                Nenhum documento de Design de Teste ou Sprint vinculado diretamente a este spec. Use o botão &quot;Documentos QA&quot; no topo para explorar todo o acervo Markdown.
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
              <p className="text-sm text-[var(--text-muted)] text-center py-8">Código-fonte `.spec.mjs` não disponível para este registro.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function QaDocsDialog({
  open,
  onClose,
  docs,
  isPending,
}: {
  open: boolean;
  onClose: () => void;
  docs: QaDocItem[];
  isPending: boolean;
}) {
  const [selectedDocId, setSelectedDocId] = useState<string | null>(null);
  const activeDoc = docs.find((d) => d.id === selectedDocId) ?? docs[0] ?? null;

  return (
    <TechnicalDialog open={open} onClose={onClose} size="full" eyebrow="Acervo QA" title="Documentação QA & Design de Teste" ariaLabel="Documentos QA Markdown">
      {isPending ? (
        <div className="flex items-center justify-center gap-2 py-12 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" /> Carregando documentos…
        </div>
      ) : docs.length === 0 ? (
        <div className="flex items-center justify-center p-8 text-sm text-[var(--text-muted)]">Nenhum documento sincronizado ainda.</div>
      ) : (
        <div className="grid min-h-[60vh] grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)] border border-[var(--border)] rounded-md overflow-hidden">
          <ul className="border-b md:border-b-0 md:border-r border-[var(--border)] overflow-y-auto max-h-48 md:max-h-[68vh] divide-y divide-[var(--border)]">
            {docs.map((doc) => (
              <li key={doc.id}>
                <button
                  type="button"
                  onClick={() => setSelectedDocId(doc.id)}
                  className={`w-full text-left px-4 py-3 text-xs transition-colors cursor-pointer ${
                    activeDoc?.id === doc.id ? 'bg-[var(--sidebar-active-bg)] text-[var(--text)] font-semibold' : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)]'
                  }`}
                >
                  <p className="truncate text-[var(--text)]">{doc.title}</p>
                  <p className="mt-0.5 truncate font-mono text-[10px] opacity-75">{doc.sprint || doc.category}</p>
                </button>
              </li>
            ))}
          </ul>
          <div className="overflow-y-auto max-h-[68vh] p-5">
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
    </TechnicalDialog>
  );
}
