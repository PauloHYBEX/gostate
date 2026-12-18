import { useMemo, useState } from 'react';
import type { Edge, Node } from 'reactflow';
import { ChevronDown, ChevronUp, Code, Crosshair, Eye, EyeOff, Plus, Trash2 } from 'lucide-react';
import CodeViewer from '../shared/CodeViewer';
import SelectorInspectorPanel from '../qa-authoring/SelectorInspectorPanel';
import { ALL_STEP_TYPES, COLOR_MAP, STEP_CATALOG, generatePlaywrightPreview, getStepMeta, type EditorStep } from './stepCatalog';

export default function StepsCodePanel({
  title,
  editorMode,
  steps,
  nodes,
  edges,
  expandedIdx,
  setExpandedIdx,
  addStep,
  updateParam,
  removeStep,
  moveStep,
  onAdaptReference,
  onSwitchToListMode,
  readOnly = false,
}: {
  title: string;
  editorMode: 'canvas' | 'list';
  steps: EditorStep[];
  nodes: Node[];
  edges: Edge[];
  expandedIdx: number | null;
  setExpandedIdx: (idx: number | null) => void;
  addStep: (type: string) => void;
  updateParam: (idx: number, key: string, value: string) => void;
  removeStep: (idx: number) => void;
  moveStep: (from: number, to: number) => void;
  onAdaptReference: (idx: number, nextType: string, params: Record<string, string>) => void;
  onSwitchToListMode: () => void;
  readOnly?: boolean;
}) {
  const [showCodePreview, setShowCodePreview] = useState(true);
  const [showInspector, setShowInspector] = useState(false);

  const playwrightCode = useMemo(
    () => generatePlaywrightPreview({ title, editorMode, steps, nodes, edges }),
    [title, editorMode, steps, nodes, edges]
  );

  const slug = (title || 'caso-de-teste')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');

  if (editorMode === 'canvas') {
    return (
      <div className="space-y-3">
        {readOnly && (
          <div
            role="status"
            className="rounded-lg border px-3.5 py-2 text-xs font-mono"
            style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}
          >
            Modo somente leitura (perfil visualizador) — edição, adição e conversão de passos estão desabilitadas.
          </div>
        )}
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <section className="card p-4 sm:p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-semibold text-sm text-[var(--text)]">Blocos do Fluxo Visual ({nodes.length})</h2>
                <p className="text-xs text-[var(--text-muted)]">Resumo dos nós configurados no canvas.</p>
              </div>
              {!readOnly && (
                <button type="button" className="btn-secondary text-xs" onClick={onSwitchToListMode}>
                  Converter para Lista de Passos
                </button>
              )}
            </div>
          {nodes.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)] py-6 text-center">Nenhum bloco no canvas ainda.</p>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {nodes.map((node) => (
                <li key={node.id} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[var(--text)]">{node.data?.label || node.type}</span>
                    <span className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {node.type}
                    </span>
                  </div>
                  {node.data?.url && <p className="break-all text-xs font-mono text-[var(--text-muted)]">{node.data.url}</p>}
                  {Array.isArray(node.data?.steps) && node.data.steps.length > 0 && (
                    <ul className="ml-4 list-disc space-y-0.5 text-xs text-[var(--text-muted)]">
                      {(node.data.steps as EditorStep[]).map((step, index) => (
                        <li key={index}>{step.label || getStepMeta(step.type)?.label || step.type}</li>
                      ))}
                    </ul>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="min-w-0">
          <CodeViewer code={playwrightCode} filename={`${slug || 'teste'}.spec.mjs`} language="playwright" maxHeight="560px" />
        </section>
      </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {readOnly && (
        <div
          role="status"
          className="rounded-lg border px-3.5 py-2 text-xs font-mono"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}
        >
          Modo somente leitura (perfil visualizador) — adição, edição e remoção de passos estão desabilitadas.
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-[var(--text-muted)]">
          {readOnly
            ? 'Inspecione os passos configurados e copie o código Playwright gerado.'
            : 'Monte os passos à esquerda e visualize o código Playwright gerado em tempo real.'}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          {!readOnly && (
            <button
              type="button"
              className="btn-secondary text-xs min-h-8 py-1"
              onClick={() => setShowInspector((v) => !v)}
            >
              <Crosshair className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>{showInspector ? 'Fechar Inspetor de Seletores' : 'Capturar Seletores Reais'}</span>
            </button>
          )}
          <button
            type="button"
            className="btn-secondary text-xs min-h-8 py-1"
            onClick={() => setShowCodePreview((v) => !v)}
          >
            {showCodePreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
            <span>{showCodePreview ? 'Ocultar Prévia Playwright' : 'Mostrar Prévia Playwright'}</span>
          </button>
        </div>
      </div>

      {!readOnly && showInspector && (
        <SelectorInspectorPanel
          compact
          initialUrl={steps.find((s) => s.type === 'goto' && s.params?.url)?.params?.url || ''}
          onSelectSelector={(selector) => {
            const targetIdx =
              expandedIdx !== null
                ? expandedIdx
                : steps.findIndex((s) => s.params && Object.prototype.hasOwnProperty.call(s.params, 'selector'));
            if (targetIdx >= 0) {
              updateParam(targetIdx, 'selector', selector);
            } else {
              addStep('click');
            }
          }}
        />
      )}

      <div
        className={`grid gap-4 ${
          readOnly
            ? showCodePreview
              ? 'grid-cols-1 xl:grid-cols-2'
              : 'grid-cols-1'
            : showCodePreview
              ? 'grid-cols-1 xl:grid-cols-[220px_minmax(0,1fr)_minmax(0,1fr)]'
              : 'grid-cols-1 md:grid-cols-[220px_minmax(0,1fr)]'
        }`}
      >
        {/* [01] Step Catalog */}
        {!readOnly && (
        <div className="oc-pane flex flex-col max-h-60 md:max-h-[600px] overflow-hidden">
          <div className="oc-pane-head flex-shrink-0">
            <span>[01] PASSOS</span>
            <span className="oc-role-badge" data-tone="amber">CATÁLOGO</span>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {STEP_CATALOG.map((group) => (
              <div key={group.group}>
                <p className="text-[11px] font-semibold uppercase tracking-wider mb-1.5 px-1 text-[var(--text-muted)]">
                  {group.group}
                </p>
                <div className="space-y-1">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const colorClass = COLOR_MAP[item.color] || COLOR_MAP.blue;
                    return (
                      <button
                        key={item.type}
                        type="button"
                        onClick={() => addStep(item.type)}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg transition-colors text-left hover:bg-[var(--surface-2)] cursor-pointer"
                      >
                        <div className={`w-6 h-6 rounded-md flex items-center justify-center flex-shrink-0 border ${colorClass}`}>
                          <Icon className="w-3.5 h-3.5" />
                        </div>
                        <span className="text-xs font-medium text-[var(--text)] truncate">{item.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
        )}

        {/* [02] Step List */}
        <div className="space-y-2 min-w-0">
          <div className="oc-pane-head rounded-md border border-[var(--border)]">
            <span>[02] FLUXO DO CASO ({steps.length})</span>
            <span className="oc-role-badge" data-tone="cyan">ORQUESTRAÇÃO</span>
          </div>
          {steps.length === 0 ? (
            <div className="card flex flex-col items-center justify-center py-14 px-4 text-center">
              <div className="w-12 h-12 rounded-2xl bg-[var(--primary)]/10 flex items-center justify-center mb-3">
                <Plus className="w-6 h-6 text-[var(--primary)]" />
              </div>
              <p className="font-medium text-sm text-[var(--text)]">Nenhum passo cadastrado</p>
              <p className="text-xs text-[var(--text-muted)] mt-1">Adicione ações no catálogo ao lado ou use o Modo Guiado.</p>
            </div>
          ) : (
            steps.map((step, idx) => {
              const meta = getStepMeta(step.type) ?? {
                label: step.type === 'reference' ? 'Referência do acervo' : step.type,
                icon: Code,
                color: 'blue',
                fields: [],
                summary: () => step.params?.source || 'Passo de referência',
              };
              const Icon = meta.icon;
              const colorClass = COLOR_MAP[meta.color] || COLOR_MAP.blue;
              const isExpanded = expandedIdx === idx;

              return (
                <div key={step.id ?? step._id ?? idx} id={`test-step-${idx}`} className="card overflow-hidden">
                  <div
                    className="flex items-center gap-2.5 px-3.5 py-2.5 cursor-pointer hover:bg-[var(--surface-2)] transition-colors select-none"
                    onClick={() => setExpandedIdx(isExpanded ? null : idx)}
                  >
                    <span className="text-xs font-mono text-[var(--text-muted)] w-5 flex-shrink-0 tabular-nums">{idx + 1}</span>
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0 border ${colorClass}`}>
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <span className="text-sm font-medium text-[var(--text)] block truncate">{step.label || meta.label}</span>
                      <p className="text-xs truncate text-[var(--text-muted)]">{meta.summary(step.params || {})}</p>
                    </div>
                    {!readOnly && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {idx > 0 && (
                          <button
                            type="button"
                            className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveStep(idx, idx - 1);
                            }}
                            title="Mover para cima"
                          >
                            <ChevronUp className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {idx < steps.length - 1 && (
                          <button
                            type="button"
                            className="p-1 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                            onClick={(e) => {
                              e.stopPropagation();
                              moveStep(idx, idx + 1);
                            }}
                            title="Mover para baixo"
                          >
                            <ChevronDown className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          className="p-1 rounded hover:bg-[var(--error)]/10 text-[var(--text-muted)] hover:text-[var(--error)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            removeStep(idx);
                          }}
                          title="Remover passo"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    )}
                  </div>

                  {isExpanded && (
                    <fieldset disabled={readOnly} className="px-4 pb-4 pt-3 border-t border-[var(--border)] space-y-3 bg-[var(--surface-2)]/40 min-w-0">
                      {step.type === 'reference' && (
                        <div className="space-y-2 text-xs">
                          <p className="break-words text-[var(--text-muted)]">{step.params?.source}</p>
                          {!readOnly && (
                            <label className="block font-medium text-[var(--text)]">
                              Adaptar para uma ação executável
                              <select
                                className="input mt-1 w-full"
                                value=""
                                onChange={(event) => {
                                  const next = getStepMeta(event.target.value);
                                  if (!next) return;
                                  const params = Object.fromEntries(
                                    next.fields.map((field) => [field.key, field.key === 'timeout' ? '30000' : ''])
                                  );
                                  if (next.type === 'api_call') params.method = 'GET';
                                  onAdaptReference(idx, next.type, params);
                                }}
                              >
                                <option value="">Selecione uma ação</option>
                                {ALL_STEP_TYPES.map((action) => (
                                  <option key={action.type} value={action.type}>
                                    {action.label}
                                  </option>
                                ))}
                              </select>
                            </label>
                          )}
                        </div>
                      )}
                      {meta.fields.map((field) => (
                        <div key={field.key}>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <label className="block text-xs font-medium text-[var(--text-muted)]">{field.label}</label>
                            {!readOnly && field.key === 'selector' && (
                              <button
                                type="button"
                                onClick={() => setShowInspector(true)}
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                              >
                                <Crosshair className="w-3 h-3" /> Capturar seletor
                              </button>
                            )}
                          </div>
                          {field.type === 'select' ? (
                            <select
                              className="input w-full text-sm"
                              value={step.params?.[field.key] || ''}
                              onChange={(e) => updateParam(idx, field.key, e.target.value)}
                            >
                              {(field.options || []).map((o) => (
                                <option key={o} value={o}>
                                  {o}
                                </option>
                              ))}
                            </select>
                          ) : (
                            <input
                              className="input w-full text-sm font-mono"
                              type={field.type === 'number' ? 'number' : 'text'}
                              placeholder={field.placeholder}
                              value={step.params?.[field.key] || ''}
                              onChange={(e) => updateParam(idx, field.key, e.target.value)}
                            />
                          )}
                        </div>
                      ))}
                    </fieldset>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Playwright Code Preview */}
        {showCodePreview && (
          <div className="min-w-0">
            <CodeViewer code={playwrightCode} filename={`${slug || 'teste'}.spec.mjs`} language="playwright" maxHeight="600px" />
          </div>
        )}
      </div>
    </div>
  );
}
