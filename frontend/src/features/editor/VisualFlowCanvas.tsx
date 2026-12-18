import { useEffect, useRef, useState } from 'react';
import ReactFlow, {
  Background,
  BackgroundVariant,
  Controls,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type ReactFlowInstance,
} from 'reactflow';
import 'reactflow/dist/style.css';
import { AlertTriangle, CheckCircle2, Crosshair, Database, GitBranch, Globe, Plus, Terminal, Trash2, Workflow, X, XCircle } from 'lucide-react';
import TestFlow from '../qa-authoring/TestFlow';
import SelectorInspectorPanel from '../qa-authoring/SelectorInspectorPanel';
import { customNodeTypes } from './FlowNodes';
import { ALL_STEP_TYPES, getStepMeta, stepsToCanvasGraph, type EditorStep } from './stepCatalog';

export default function VisualFlowCanvas({
  editorMode,
  steps,
  nodes,
  edges,
  selectedNodeId,
  setSelectedNodeId,
  onNodesChange,
  onEdgesChange,
  onConnect,
  addNodeToCanvas,
  removeNodeFromCanvas,
  updateNodeData,
  onMarkDirty,
  onSwitchToEditableCanvas,
  onEditListStep,
  readOnly = false,
}: {
  editorMode: 'canvas' | 'list';
  steps: EditorStep[];
  nodes: Node[];
  edges: Edge[];
  selectedNodeId: string | null;
  setSelectedNodeId: (id: string | null) => void;
  onNodesChange: (changes: NodeChange[]) => void;
  onEdgesChange: (changes: EdgeChange[]) => void;
  onConnect: (params: Connection) => void;
  addNodeToCanvas: (type: string) => void;
  removeNodeFromCanvas: (nodeId: string) => void;
  updateNodeData: (nodeId: string, key: string, val: unknown) => void;
  onMarkDirty: () => void;
  onSwitchToEditableCanvas: (graph: { nodes: Node[]; edges: Edge[] }) => void;
  onEditListStep: (index: number) => void;
  readOnly?: boolean;
}) {
  const flowContainer = useRef<HTMLDivElement | null>(null);
  const flowInstance = useRef<ReactFlowInstance | null>(null);
  const [showNodeSelectorPicker, setShowNodeSelectorPicker] = useState(false);

  useEffect(() => {
    if (!flowContainer.current || editorMode !== 'canvas') return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => flowInstance.current?.fitView({ padding: 0.2, maxZoom: 1 }));
      });
    });
    observer.observe(flowContainer.current);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [editorMode]);

  if (editorMode === 'list') {
    return (
      <div className="space-y-4">
        {readOnly && (
          <div
            role="status"
            className="rounded-lg border px-3.5 py-2 text-xs font-mono"
            style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}
          >
            Modo somente leitura (perfil visualizador) — conversão e edição do fluxo visual estão desabilitadas.
          </div>
        )}
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-[var(--text)]">Visualização em Fluxograma</h2>
            <p className="text-xs text-[var(--text-muted)]">
              {readOnly
                ? 'Este caso está em modo lista de passos. Clique em qualquer passo para inspecioná-lo.'
                : 'Este caso está em modo lista de passos. Clique em qualquer passo para editar ou converta para o canvas interativo.'}
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              className="btn-secondary shrink-0"
              onClick={() => onSwitchToEditableCanvas(stepsToCanvasGraph(steps))}
            >
              <Workflow className="w-4 h-4 text-[var(--primary)]" aria-hidden="true" />
              <span>Converter para Canvas Editável</span>
            </button>
          )}
        </div>
        <TestFlow
          steps={steps}
          labelFor={(type) => getStepMeta(type)?.label ?? type}
          onEdit={onEditListStep}
        />
      </div>
    );
  }

  const selectedNode = nodes.find((n) => n.id === selectedNodeId);
  const warningNodesCount = nodes.filter((n) => {
    if (n.type === 'webFlow') return !n.data?.url || !Array.isArray(n.data?.steps) || n.data.steps.length === 0;
    if (n.type === 'httpCall') return !n.data?.url;
    if (n.type === 'ifCondition') return !n.data?.selector;
    if (n.type === 'logNode') return !n.data?.message;
    return false;
  }).length;

  return (
    <div className="flex flex-col flex-1 min-w-0 gap-3">
      {readOnly && (
        <div
          role="status"
          className="rounded-lg border px-3.5 py-2 text-xs font-mono"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}
        >
          Modo somente leitura (perfil visualizador) — adição, movimentação e remoção de blocos estão desabilitadas.
        </div>
      )}
      <div className="flex flex-col sm:flex-row flex-1 min-w-0 overflow-hidden relative rounded-xl border border-[var(--border)] bg-[var(--surface-1)]">
      {/* Compact Orange-style Categorized Palette */}
      {!readOnly && (
      <div className="w-full sm:w-52 lg:w-56 max-h-48 sm:max-h-none border-b sm:border-b-0 sm:border-r border-[var(--border)] bg-[var(--surface-1)] flex flex-col flex-shrink-0">
        <div className="flex items-center justify-between px-3.5 py-2.5 border-b border-[var(--border)] flex-shrink-0 bg-[var(--deep)]">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text-muted)]">[01] Widgets</span>
          <span className="font-mono text-[10px] text-[var(--text-muted)]">{nodes.length} nós</span>
        </div>
        <div className="flex-1 overflow-y-auto p-2.5 space-y-3">
          <div className="space-y-1.5">
            <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-cyan-600 dark:text-cyan-400">Navegação & API</p>
            <button
              type="button"
              onClick={() => addNodeToCanvas('webFlow')}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] text-left text-xs transition-colors cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-cyan-500/10 flex items-center justify-center border border-cyan-500/25 text-cyan-500 dark:text-cyan-400 shrink-0">
                <Globe className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">Fluxo Web</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">WEB-FLOW</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => addNodeToCanvas('httpCall')}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] text-left text-xs transition-colors cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-cyan-500/10 flex items-center justify-center border border-cyan-500/25 text-[var(--cyan)] shrink-0">
                <Globe className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">Chamada API</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">HTTP REQUEST</span>
              </div>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">Lógica & Dados</p>
            <button
              type="button"
              onClick={() => addNodeToCanvas('ifCondition')}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] text-left text-xs transition-colors cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-amber-500/10 flex items-center justify-center border border-amber-500/25 text-amber-500 dark:text-amber-400 shrink-0">
                <GitBranch className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">Condição Se</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">IF BRANCH</span>
              </div>
            </button>

            <button
              type="button"
              disabled
              title="Consulta direta de banco disponível em breve"
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] opacity-50 text-left text-xs cursor-not-allowed"
            >
              <div className="w-6 h-6 rounded-md bg-emerald-500/10 flex items-center justify-center border border-emerald-500/25 text-emerald-500 shrink-0">
                <Database className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">PostgreSQL</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">DB QUERY</span>
              </div>
            </button>
          </div>

          <div className="space-y-1.5">
            <p className="px-1 text-[10px] font-bold uppercase tracking-wider text-[var(--emerald)]">Diagnóstico</p>
            <button
              type="button"
              onClick={() => addNodeToCanvas('logNode')}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] text-left text-xs transition-colors cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-emerald-500/10 flex items-center justify-center border border-emerald-500/25 text-[var(--emerald)] shrink-0">
                <Terminal className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">Log</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">LOG MESSAGE</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => addNodeToCanvas('stopAndFail')}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--surface-2)] text-left text-xs transition-colors cursor-pointer"
            >
              <div className="w-6 h-6 rounded-md bg-rose-500/10 flex items-center justify-center border border-rose-500/25 text-rose-500 dark:text-rose-400 shrink-0">
                <XCircle className="w-3.5 h-3.5" />
              </div>
              <div className="min-w-0">
                <span className="font-semibold text-[var(--text)] block truncate leading-tight">Falhar</span>
                <span className="text-[10px] text-[var(--text-muted)] font-mono">STOP & FAIL</span>
              </div>
            </button>
          </div>
        </div>
      </div>
      )}

      {/* ReactFlow Graph with compact live status bar */}
      <div className="flex-1 flex flex-col min-w-0 bg-[var(--deep)]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--deep)] text-[11px]">
          <div className="flex items-center gap-3 text-[var(--text-muted)] font-mono">
            <span className="font-bold">[02] CANVAS</span>
            <span>{nodes.length} blocos</span>
            <span>{edges.length} conexões</span>
          </div>
          {warningNodesCount > 0 ? (
            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-300 font-medium">
              <AlertTriangle className="w-3.5 h-3.5" /> {warningNodesCount} bloco(s) com campos pendentes
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 text-[var(--success)] font-medium">
              <CheckCircle2 className="w-3.5 h-3.5" /> Fluxo visual consistente
            </span>
          )}
        </div>
        <div ref={flowContainer} className="flex-1 min-h-[26rem] min-w-0 sm:h-[62dvh]">
        <ReactFlow
          onInit={(instance) => {
            flowInstance.current = instance;
          }}
          nodes={nodes}
          edges={edges}
          nodesDraggable={!readOnly}
          nodesConnectable={!readOnly}
          elementsSelectable={true}
          onNodesChange={(changes) => {
            if (readOnly) {
              const nonMutating = changes.filter((c) => c.type === 'select' || c.type === 'dimensions');
              if (nonMutating.length > 0) onNodesChange(nonMutating);
              return;
            }
            onNodesChange(changes);
            if (changes.some((c) => c.type !== 'select' && c.type !== 'dimensions')) onMarkDirty();
          }}
          onEdgesChange={(changes) => {
            if (readOnly) {
              const nonMutating = changes.filter((c) => c.type === 'select');
              if (nonMutating.length > 0) onEdgesChange(nonMutating);
              return;
            }
            onEdgesChange(changes);
            if (changes.some((c) => c.type !== 'select')) onMarkDirty();
          }}
          onConnect={(connection) => {
            if (readOnly) return;
            onConnect(connection);
            onMarkDirty();
          }}
          nodeTypes={customNodeTypes}
          onNodeClick={(_, node) => setSelectedNodeId(node.id)}
          onPaneClick={() => setSelectedNodeId(null)}
          fitView
        >
          <Background variant={BackgroundVariant.Dots} gap={16} size={1} color="var(--hair)" />
          <Controls />
        </ReactFlow>
        </div>
      </div>

      {/* Right Property Inspector */}
      {selectedNode && (
        <div className="absolute inset-0 z-20 sm:relative sm:inset-auto w-full sm:w-80 border-l border-[var(--border)] bg-[var(--deep)] flex flex-col flex-shrink-0">
          <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--border)] flex-shrink-0">
            <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[var(--text)]">[03] Inspetor</span>
            <button type="button" onClick={() => setSelectedNodeId(null)} className="btn-ghost p-1" aria-label="Fechar inspetor">
              <X className="w-4 h-4" />
            </button>
          </div>

          <fieldset disabled={readOnly} className="flex-1 overflow-y-auto p-4 space-y-4 min-w-0">
            <div className="space-y-1">
              <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Etiqueta do Bloco</label>
              <input
                className="input"
                value={selectedNode.data?.label || ''}
                onChange={(e) => updateNodeData(selectedNode.id, 'label', e.target.value)}
              />
            </div>

            {selectedNode.type === 'webFlow' && (
              <>
                <div className="space-y-1">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">URL do Navegador</label>
                  <input
                    className="input font-mono text-xs"
                    value={selectedNode.data?.url || ''}
                    onChange={(e) => updateNodeData(selectedNode.id, 'url', e.target.value)}
                    placeholder="https://exemplo.com"
                  />
                </div>
                <div className="space-y-2 pt-2 border-t border-[var(--border)]">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)] block">
                    Passos Internos ({selectedNode.data?.steps?.length || 0})
                  </label>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const currentSteps = selectedNode.data?.steps || [];
                        updateNodeData(selectedNode.id, 'steps', [...currentSteps, { type: 'click', params: { selector: 'button' } }]);
                      }}
                      className="btn-primary w-full text-xs"
                    >
                      <Plus className="w-3.5 h-3.5" /> Adicionar Passo
                    </button>
                  )}
                  <div className="space-y-2 max-h-60 overflow-y-auto">
                    {((selectedNode.data?.steps as EditorStep[] | undefined) || []).map((st, sIdx) => (
                      <div key={sIdx} className="p-2.5 space-y-2 bg-[var(--surface-2)] border border-[var(--border)] rounded-lg text-xs min-w-0">
                        <label className="block font-medium text-[var(--text)]">
                          Ação ou verificação
                          <select
                            className="input mt-1 w-full text-xs"
                            value={st.type}
                            onChange={(e) => {
                              const current = [...(selectedNode.data?.steps || [])];
                              current[sIdx] = { type: e.target.value, params: {} };
                              updateNodeData(selectedNode.id, 'steps', current);
                            }}
                          >
                            {ALL_STEP_TYPES.map((meta) => (
                              <option key={meta.type} value={meta.type}>
                                {meta.label}
                              </option>
                            ))}
                          </select>
                        </label>
                        {(getStepMeta(st.type)?.fields || []).map((field) => (
                          <label key={field.key} className="block text-[var(--text-muted)]">
                            {field.label}
                            {field.type === 'select' ? (
                              <select
                                className="input mt-1 w-full text-xs"
                                value={st.params?.[field.key] || ''}
                                onChange={(e) => {
                                  const current = [...selectedNode.data.steps];
                                  current[sIdx] = { ...st, params: { ...st.params, [field.key]: e.target.value } };
                                  updateNodeData(selectedNode.id, 'steps', current);
                                }}
                              >
                                <option value="">Selecione</option>
                                {(field.options || []).map((option) => (
                                  <option key={option} value={option}>
                                    {option}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                className="input mt-1 w-full text-xs font-mono"
                                placeholder={field.placeholder}
                                value={st.params?.[field.key] || ''}
                                onChange={(e) => {
                                  const current = [...selectedNode.data.steps];
                                  current[sIdx] = { ...st, params: { ...st.params, [field.key]: e.target.value } };
                                  updateNodeData(selectedNode.id, 'steps', current);
                                }}
                              />
                            )}
                          </label>
                        ))}
                        {!readOnly && (
                          <button
                            type="button"
                            className="text-xs font-medium text-[var(--error)] hover:underline cursor-pointer"
                            onClick={() =>
                              updateNodeData(
                                selectedNode.id,
                                'steps',
                                (selectedNode.data.steps as EditorStep[]).filter((_, idx) => idx !== sIdx)
                              )
                            }
                          >
                            Remover passo
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </>
            )}

            {selectedNode.type === 'ifCondition' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Seletor de Elemento Visível</label>
                  {!readOnly && (
                    <button
                      type="button"
                      onClick={() => setShowNodeSelectorPicker((v) => !v)}
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--primary)] hover:underline cursor-pointer"
                    >
                      <Crosshair className="w-3 h-3" /> {showNodeSelectorPicker ? 'Ocultar' : 'Capturar'}
                    </button>
                  )}
                </div>
                <input
                  className="input font-mono text-xs"
                  placeholder="Ex: #login-button"
                  value={selectedNode.data?.selector || ''}
                  onChange={(e) => updateNodeData(selectedNode.id, 'selector', e.target.value)}
                />
                {!readOnly && showNodeSelectorPicker && (
                  <SelectorInspectorPanel
                    compact
                    onSelectSelector={(sel) => {
                      updateNodeData(selectedNode.id, 'selector', sel);
                      setShowNodeSelectorPicker(false);
                    }}
                  />
                )}
              </div>
            )}

            {selectedNode.type === 'httpCall' && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Método HTTP</label>
                  <select
                    className="input text-xs"
                    value={selectedNode.data?.method || 'GET'}
                    onChange={(e) => updateNodeData(selectedNode.id, 'method', e.target.value)}
                  >
                    <option>GET</option>
                    <option>POST</option>
                    <option>PUT</option>
                    <option>DELETE</option>
                    <option>PATCH</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">URL da Requisição</label>
                  <input
                    className="input font-mono text-xs"
                    placeholder="{{API_URL}}/v1/users"
                    value={selectedNode.data?.url || ''}
                    onChange={(e) => updateNodeData(selectedNode.id, 'url', e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Payload JSON (Body)</label>
                  <textarea
                    className="input font-mono text-xs h-20"
                    placeholder='{"name": "test"}'
                    value={selectedNode.data?.body || ''}
                    onChange={(e) => updateNodeData(selectedNode.id, 'body', e.target.value)}
                  />
                </div>
                {[
                  ['expectedStatus', 'Status HTTP esperado', '200'],
                  ['expectedBody', 'JSON esperado (campos a validar)', '{"ok":true}'],
                  ['headers', 'Headers JSON (opcional)', '{}'],
                  ['maxLatencyMs', 'Latência máxima SLA (ms, opcional)', '800'],
                  ['timeout', 'Timeout máximo (ms)', '30000'],
                ].map(([key, label, placeholder]) => (
                  <label key={key} className="block text-xs text-[var(--text-muted)]">
                    {label}
                    <input
                      className="input mt-1 w-full font-mono text-xs"
                      value={selectedNode.data?.[key] || ''}
                      placeholder={placeholder}
                      onChange={(e) => updateNodeData(selectedNode.id, key, e.target.value)}
                    />
                  </label>
                ))}
              </div>
            )}

            {selectedNode.type === 'logNode' && (
              <div className="space-y-1">
                <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Mensagem a registrar</label>
                <input
                  className="input text-xs"
                  value={selectedNode.data?.message || ''}
                  onChange={(e) => updateNodeData(selectedNode.id, 'message', e.target.value)}
                />
              </div>
            )}

            {selectedNode.type === 'stopAndFail' && (
              <div className="space-y-1">
                <label className="text-[11px] uppercase font-bold text-[var(--text-muted)]">Mensagem do erro</label>
                <input
                  className="input text-xs"
                  value={selectedNode.data?.message || ''}
                  onChange={(e) => updateNodeData(selectedNode.id, 'message', e.target.value)}
                />
              </div>
            )}

            {!readOnly && (
              <button
                type="button"
                onClick={() => removeNodeFromCanvas(selectedNode.id)}
                className="w-full flex items-center justify-center gap-1.5 py-2 rounded-lg border border-[var(--error)]/40 text-[var(--error)] hover:bg-[var(--error)]/10 transition-colors text-xs font-semibold mt-4 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" /> Remover Bloco
              </button>
            )}
          </fieldset>
        </div>
      )}
    </div>
    </div>
  );
}
