import type { RefObject } from 'react';
import { AlertTriangle, ArrowRight, Blocks, CheckCircle2, Loader2, Plus, Search } from 'lucide-react';
import { stepPhaseBadge, summarizeStepParams, type GuidedCasePreview, type QaComponentItem } from './guidedCatalog';

export default function GuidedPreviewPane({
  alertRef,
  previewHeadingRef,
  error,
  busy,
  preview,
  readOnly,
  hasContent,
  replace,
  setReplace,
  replaceInputId,
  onApply,
  qaComponents,
  componentsLoading,
  componentSearch,
  setComponentSearch,
  onInsertComponentSteps,
}: {
  alertRef: RefObject<HTMLDivElement>;
  previewHeadingRef: RefObject<HTMLHeadingElement>;
  error: string;
  busy: boolean;
  preview: GuidedCasePreview | null;
  readOnly: boolean;
  hasContent: boolean;
  replace: boolean;
  setReplace: (v: boolean) => void;
  replaceInputId: string;
  onApply: (preview: GuidedCasePreview) => void;
  qaComponents: QaComponentItem[];
  componentsLoading: boolean;
  componentSearch: string;
  setComponentSearch: (v: string) => void;
  onInsertComponentSteps?: (steps: { type: string; label: string; params: Record<string, string> }[], componentName: string) => void;
}) {
  return (
    <aside aria-label="Prévia e blocos reutilizáveis QA" className="min-w-0 space-y-4">
      {error && (
        <div ref={alertRef} role="alert" tabIndex={-1} className="rounded-lg border border-[var(--error)]/50 bg-[var(--error)]/10 p-4 text-sm text-[var(--text)]">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 mt-0.5 text-[var(--error)] shrink-0" aria-hidden="true" />
            <div className="min-w-0 space-y-1">
              <p className="font-semibold text-[var(--error)]">Não foi possível gerar a prévia</p>
              <p className="text-xs sm:text-sm break-words">{error}</p>
            </div>
          </div>
        </div>
      )}

      {!busy && preview && (
        <div className="card border-[var(--success)]/50 p-4 sm:p-5 space-y-4">
          <div className="oc-toolbar pb-3 border-b border-[var(--border)]">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[var(--success)] shrink-0" aria-hidden="true" />
              <h3 ref={previewHeadingRef} tabIndex={-1} className="text-sm sm:text-base font-semibold text-[var(--text)] focus:outline-none">
                Prévia em Português
              </h3>
            </div>
            <span className="rounded border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              {preview.steps.length} {preview.steps.length === 1 ? 'passo' : 'passos'}
            </span>
          </div>

          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-xs leading-relaxed text-[var(--text-muted)] whitespace-pre-line">
            {preview.description}
          </div>

          <ol className="space-y-2">
            {preview.steps.map((step, index) => {
              const phase = stepPhaseBadge(step, preview.source.template);
              return (
                <li key={`${step.type}-${index}`} className="flex items-start gap-2.5 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5">
                  <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--surface-1)] border border-[var(--border)] font-mono text-[11px] font-semibold text-[var(--text)]">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-semibold text-[var(--text)]">{step.label}</span>
                      {phase && (
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${
                            phase.tone === 'warning' ? 'bg-[var(--warning)]/15 text-[var(--warning)]' : 'bg-[var(--success)]/15 text-[var(--success)]'
                          }`}
                        >
                          {phase.text}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] break-all">{summarizeStepParams(step)}</p>
                  </div>
                </li>
              );
            })}
          </ol>

          {!readOnly && hasContent && (
            <label className="flex items-start gap-2 rounded-md border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-3 text-xs text-[var(--text)] cursor-pointer">
              <input id={replaceInputId} type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} className="mt-0.5" />
              <span>Substituir os passos atuais deste caso de teste pelo rascunho acima.</span>
            </label>
          )}

          {!readOnly && (
            <button type="button" disabled={hasContent && !replace} onClick={() => onApply(preview)} className="btn-primary w-full">
              <span>Aplicar ao Caso de Teste</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}
        </div>
      )}

      <div className="card p-4 space-y-3">
        <div className="oc-toolbar">
          <div className="flex items-center gap-2">
            <Blocks className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[var(--text)]">Blocos Reutilizáveis QA</h3>
          </div>
          <span className="text-[11px] font-mono text-[var(--text-muted)]">{qaComponents.length} blocos</span>
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          Componentes sincronizados de <code className="font-mono">pages/</code>, <code className="font-mono">helpers/</code> e <code className="font-mono">core/</code>.
        </p>
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            className="input pl-8 text-xs"
            placeholder="Buscar bloco (ex.: Login, Auth, Pedido)..."
            value={componentSearch}
            onChange={(e) => setComponentSearch(e.target.value)}
          />
        </div>
        {componentsLoading ? (
          <div className="flex items-center gap-2 py-4 text-xs text-[var(--text-muted)]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" /> Carregando biblioteca QA…
          </div>
        ) : qaComponents.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)] py-3 text-center border border-dashed border-[var(--border)] rounded-lg">
            Nenhum bloco encontrado. Sincronize a pasta QA no Hub QA para importar componentes.
          </p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {qaComponents.slice(0, 20).map((comp) => (
              <div key={comp.id} className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--text)] truncate">{comp.name}</p>
                    {comp.filePath && <p className="text-[10px] font-mono text-[var(--text-muted)] truncate">{comp.filePath}</p>}
                  </div>
                  {comp.category && (
                    <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 text-[10px] font-mono text-[var(--primary)] shrink-0">
                      {comp.category}
                    </span>
                  )}
                </div>
                {comp.description && <p className="text-[11px] text-[var(--text-muted)] line-clamp-2">{comp.description}</p>}
                {!readOnly && onInsertComponentSteps && (
                  <button
                    type="button"
                    onClick={() => {
                      const stepsToAdd =
                        Array.isArray(comp.steps) && comp.steps.length > 0
                          ? comp.steps.map((s) => ({
                              type: s.type || 'reference',
                              label: s.label || comp.name,
                              params: s.params || { source: comp.filePath || comp.name },
                            }))
                          : [{ type: 'reference', label: `Bloco QA: ${comp.name}`, params: { source: comp.filePath || comp.name } }];
                      onInsertComponentSteps(stepsToAdd, comp.name);
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--primary)] hover:underline cursor-pointer pt-0.5"
                  >
                    <Plus className="w-3 h-3" /> Inserir no caso de teste
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
