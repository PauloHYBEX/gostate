import { useState, useCallback, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  useNodesState,
  useEdgesState,
  addEdge,
  MarkerType,
  type Connection,
  type Edge,
  type Node,
} from 'reactflow';
import {
  AlertCircle,
  ArrowLeft,
  Code2,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sliders,
  Sparkles,
  Tag,
  X,
  Zap,
} from 'lucide-react';
import { useToast } from '../components/Toast';
import { useAuth } from '../contexts/AuthContext';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { testcasesApi, executionsApi, environmentsApi, type Execution } from '../lib/api';
import { getStepMeta, type EditorStep } from '../features/editor/stepCatalog';

type CanvasNodeData = Record<string, unknown>;
type WindowWithEditorState = Window & { __gostateEditorDirty?: boolean };
import RerunWithBaseModal from '../features/executions/RerunWithBaseModal';
import CaseValidationPanel from '../features/qa-authoring/CaseValidationPanel';
import type { FromEssenceRoutineResponse, ValidationAutoFix } from '../features/qa-authoring/api';
import { replaceGuidedDescription } from '../features/qa-authoring/guided-description';
import GuidedModePanel, { type GuidedCasePreview } from '../features/editor/GuidedModePanel';
import VisualFlowCanvas from '../features/editor/VisualFlowCanvas';
import StepsCodePanel from '../features/editor/StepsCodePanel';
import RunConfigModal, { type RunConfigValues } from '../features/editor/RunConfigModal';
import RunsHistoryTab from '../features/editor/RunsHistoryTab';

type StudioTab = 'guided' | 'canvas' | 'code' | 'runs';

export default function TestCaseEditorPage() {
  const { suiteId, tcId } = useParams<{ suiteId: string; tcId: string }>();
  if (!suiteId || !tcId) return null;
  return <TestCaseEditor key={suiteId + '/' + tcId} suiteId={suiteId} tcId={tcId} />;
}

function TestCaseEditor({ suiteId, tcId }: { suiteId: string; tcId: string }) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [editorMode, setEditorMode] = useState<'canvas' | 'list'>('list');
  const [activeTab, setActiveTab] = useState<StudioTab>('code');
  const [guidedDesign, setGuidedDesign] = useState<{ description: string; type: 'web' | 'api' } | null>(null);
  const [saveError, setSaveError] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['tc', suiteId, tcId],
    queryFn: () => testcasesApi.get(suiteId, tcId),
  });
  const tc = data?.data?.test_case;

  const [steps, setSteps] = useState<EditorStep[]>([]);
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const [initialized, setInitialized] = useState(false);

  useEffect(() => {
    (window as WindowWithEditorState).__gostateEditorDirty = dirty;
    return () => {
      (window as WindowWithEditorState).__gostateEditorDirty = false;
    };
  }, [dirty]);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  const [showRunModal, setShowRunModal] = useState(false);
  const [showRerunBaseModal, setShowRerunBaseModal] = useState(false);
  const [showValidationDrawer, setShowValidationDrawer] = useState(false);
  const [runConfig, setRunConfig] = useState<RunConfigValues>({
    environmentId: '',
    browsers: ['chromium'],
    videoEnabled: true,
    screenshotEnabled: true,
    timeout: 60000,
  });

  const { data: environmentData } = useQuery({
    queryKey: ['run-environments', tc?.project_id],
    queryFn: () => environmentsApi.list(tc.project_id),
    enabled: !!tc?.project_id,
  });

  const [tags, setTags] = useState<string[]>([]);
  const [tagInput, setTagInput] = useState('');
  const [showTagInput, setShowTagInput] = useState(false);
  const [tagsInitialized, setTagsInitialized] = useState(false);

  useEffect(() => {
    if (tc && !initialized) {
      let parsed: EditorStep[] | { editorMode?: string; nodes?: Node[]; edges?: Edge[] } = [];
      try {
        parsed = typeof tc.steps === 'string' ? JSON.parse(tc.steps || '[]') : tc.steps || [];
      } catch {
        parsed = [];
      }

      if (parsed && !Array.isArray(parsed) && parsed.editorMode === 'canvas') {
        setNodes(parsed.nodes || []);
        setEdges(parsed.edges || []);
        setEditorMode('canvas');
        setActiveTab('canvas');
      } else {
        const stepArr = Array.isArray(parsed) ? parsed : [];
        setSteps(stepArr.map((s: EditorStep, i: number) => ({ ...s, _id: i })));
        setEditorMode('list');
        setActiveTab(stepArr.length === 0 && canWrite ? 'guided' : 'code');
      }
      setInitialized(true);
    }
  }, [tc, initialized, canWrite, setNodes, setEdges]);

  if (tc && !tagsInitialized) {
    try {
      const parsedTags = typeof tc.tags === 'string' ? JSON.parse(tc.tags || '[]') : tc.tags || [];
      setTags(Array.isArray(parsedTags) ? parsedTags : []);
    } catch {
      setTags([]);
    }
    setTagsInitialized(true);
  }

  const { data: execHistoryData } = useQuery({
    queryKey: ['tc-exec-history', tcId],
    queryFn: () => executionsApi.list({ test_case_id: tcId, limit: 20 }),
    enabled: activeTab === 'runs',
  });
  const execHistory: Execution[] = execHistoryData?.data?.executions || [];

  const flakiness = (() => {
    if (execHistory.length < 5) return null;
    const last10 = execHistory.slice(0, 10);
    let switches = 0;
    for (let i = 1; i < last10.length; i++) {
      if ((last10[i - 1].status === 'passed') !== (last10[i].status === 'passed')) switches++;
    }
    return switches / (last10.length - 1);
  })();

  const onConnect = useCallback(
    (params: Connection) =>
      setEdges((eds) =>
        addEdge(
          {
            ...params,
            animated: true,
            style: { stroke: 'var(--primary)', strokeWidth: 2 },
            markerEnd: { type: MarkerType.ArrowClosed, color: 'var(--primary)' },
          },
          eds
        )
      ),
    [setEdges]
  );

  const addNodeToCanvas = (type: string) => {
    const id = `node-${Date.now()}`;
    const x = 250 + ((nodes.length * 20) % 200);
    const y = 140 + ((nodes.length * 40) % 200);

    let defaultData: CanvasNodeData = { label: 'Novo Bloco' };
    if (type === 'webFlow') defaultData = { label: 'Navegação Web', url: 'https://', steps: [] };
    else if (type === 'ifCondition') defaultData = { label: 'Se (Condição)', selector: '' };
    else if (type === 'postgresQuery') defaultData = { label: 'Consulta Postgres', query: 'SELECT * FROM users;', variableName: 'dbUser', connectionString: '' };
    else if (type === 'httpCall') defaultData = { label: 'Chamada API', method: 'GET', url: '{{API_URL}}/recurso', body: '', expectedStatus: '200', expectedBody: '', timeout: '30000' };
    else if (type === 'logNode') defaultData = { label: 'Console Log', message: 'Mensagem de log...' };
    else if (type === 'stopAndFail') defaultData = { label: 'Falha do Fluxo', message: 'Erro na validação do fluxo' };

    setNodes((nds) => [...nds, { id, type, position: { x, y }, data: defaultData }]);
    setSelectedNodeId(id);
    setDirty(true);
  };

  const removeNodeFromCanvas = (nodeId: string) => {
    setNodes((nds) => nds.filter((n) => n.id !== nodeId));
    setEdges((eds) => eds.filter((e) => e.source !== nodeId && e.target !== nodeId));
    if (selectedNodeId === nodeId) setSelectedNodeId(null);
    setDirty(true);
  };

  const updateNodeData = (nodeId: string, key: string, val: unknown) => {
    setNodes((nds) =>
      nds.map((n) => (n.id === nodeId ? { ...n, data: { ...n.data, [key]: val } } : n))
    );
    setDirty(true);
  };

  const save = useMutation({
    mutationFn: () => {
      const finalSteps =
        editorMode === 'canvas'
          ? { editorMode: 'canvas', nodes, edges }
          : steps.map((s, i) => ({ ...s, order: i + 1, _id: undefined }));

      return testcasesApi.update(suiteId, tcId, {
        title: tc?.title || 'Sem título',
        description: guidedDesign?.description ?? tc?.description ?? '',
        steps: finalSteps,
        tags,
        priority: tc?.priority || 'medium',
        status: tc?.status || 'active',
        type: guidedDesign?.type ?? tc?.type ?? 'web',
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['tc'] });
      setDirty(false);
      setSaveError('');
      toast.success('Caso de teste salvo com sucesso');
    },
    onError: (err: unknown) => {
      const apiMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      const msg = apiMsg || 'Erro ao salvar os passos de teste. Confira suas permissões e tente novamente.';
      setSaveError(msg);
      toast.error(msg);
    },
  });

  const hasReferences = editorMode === 'list' && steps.some((step) => step.type === 'reference');

  const runExec = useMutation({
    mutationFn: async () => {
      if (hasReferences) throw new Error('Adapte os passos do acervo antes de executar.');
      if (dirty) await save.mutateAsync();
      return executionsApi.create({
        test_case_id: tcId,
        environment_id: runConfig.environmentId || undefined,
        browsers: runConfig.browsers,
        video_enabled: runConfig.videoEnabled,
        screenshot_enabled: runConfig.screenshotEnabled,
        timeout: runConfig.timeout,
      });
    },
    onSuccess: (res) => navigate(`/executions/${res.data.execution.id}`),
    onError: (err: unknown) => toast.error(extractApiError(err, 'Erro ao agendar execução no agente')),
  });

  const addTag = (raw: string) => {
    const tag = raw.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (tag && !tags.includes(tag)) {
      setTags([...tags, tag]);
      setDirty(true);
    }
    setTagInput('');
    setShowTagInput(false);
  };

  const removeTag = (tag: string) => {
    setTags((prev) => prev.filter((t) => t !== tag));
    setDirty(true);
  };

  const addStep = useCallback(
    (type: string) => {
      const meta = getStepMeta(type);
      if (!meta) return;
      const params: Record<string, string> = {};
      for (const f of meta.fields) params[f.key] = f.key === 'timeout' ? '30000' : '';
      if (type === 'api_call') params.method = 'GET';
      const newStep = { type, order: steps.length + 1, params, _id: Date.now() };
      setSteps((prev) => [...prev, newStep]);
      setExpandedIdx(steps.length);
      setDirty(true);
    },
    [steps.length]
  );

  const updateParam = (idx: number, key: string, value: string) => {
    setSteps((prev) => prev.map((s, i) => (i === idx ? { ...s, params: { ...s.params, [key]: value } } : s)));
    setDirty(true);
  };

  const removeStep = (idx: number) => {
    setSteps((prev) => prev.filter((_, i) => i !== idx));
    setExpandedIdx(null);
    setDirty(true);
  };

  const moveStep = (from: number, to: number) => {
    setSteps((prev) => {
      const arr = [...prev];
      const [item] = arr.splice(from, 1);
      arr.splice(to, 0, item);
      return arr;
    });
    setDirty(true);
  };

  const handleApplyGuided = (preview: GuidedCasePreview) => {
    setSteps(preview.steps.map((step, index) => ({ ...step, _id: Date.now() + index })));
    setGuidedDesign({
      description: replaceGuidedDescription(guidedDesign?.description ?? tc?.description ?? '', preview.description),
      type: preview.type,
    });
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setEditorMode('list');
    setActiveTab('code');
    setDirty(true);
    setSaveError('');
    toast.success('Passos aplicados ao rascunho. Clique em Salvar para registrar.');
  };

  const handleApplyRoutine = (routine: FromEssenceRoutineResponse) => {
    setSteps(routine.steps.map((step, index) => ({ ...step, _id: Date.now() + index })));
    setGuidedDesign({
      description: replaceGuidedDescription(guidedDesign?.description ?? tc?.description ?? '', routine.gherkin || routine.title),
      type: routine.type,
    });
    if (Array.isArray(routine.tags) && routine.tags.length > 0) {
      setTags((prev) => Array.from(new Set([...prev, ...routine.tags])));
    }
    setNodes([]);
    setEdges([]);
    setSelectedNodeId(null);
    setEditorMode('list');
    setActiveTab('code');
    setDirty(true);
    setSaveError('');
  };

  const handleApplyAutoFix = (fix: ValidationAutoFix) => {
    if (Array.isArray(fix.patch?.steps)) {
      setSteps((fix.patch.steps as EditorStep[]).map((s, i) => ({ ...s, _id: s._id ?? Date.now() + i })));
      setDirty(true);
    } else if (fix.patch?.removeWaitSteps) {
      setSteps((prev) => prev.filter((s) => s.type !== 'wait'));
      setDirty(true);
    } else if (fix.patch?.appendAssertion) {
      setSteps((prev) => [...prev, { type: 'expect_visible', params: { selector: 'body' }, _id: Date.now() }]);
      setDirty(true);
    }
  };

  const handleInsertComponentSteps = (
    componentSteps: { type: string; label: string; params: Record<string, string> }[],
    componentName: string
  ) => {
    setSteps((prev) => [
      ...prev,
      ...componentSteps.map((s, i) => ({ ...s, _id: Date.now() + i })),
    ]);
    setNodes([]);
    setEdges([]);
    setEditorMode('list');
    setActiveTab('code');
    setDirty(true);
    toast.success(`Bloco "${componentName}" inserido no caso de teste.`);
  };

  const handleSwitchToEditableCanvas = (graph: { nodes: Node[]; edges: Edge[] }) => {
    setNodes(graph.nodes);
    setEdges(graph.edges);
    setEditorMode('canvas');
    setDirty(true);
    toast.info('Convertido para Canvas editável. Salve para persistir o fluxograma.');
  };

  const handleSwitchToListFromCanvas = () => {
    const extracted: EditorStep[] = [];
    for (const n of nodes) {
      if (n.type === 'webFlow') {
        if (n.data?.url) extracted.push({ type: 'goto', label: n.data.label || 'Abrir URL', params: { url: n.data.url }, _id: Date.now() + extracted.length });
        for (const inner of n.data?.steps || []) {
          extracted.push({ ...inner, _id: Date.now() + extracted.length });
        }
      } else if (n.type === 'httpCall') {
        extracted.push({
          type: 'api_call',
          label: n.data?.label || 'Chamada API',
          params: {
            method: n.data?.method || 'GET',
            url: n.data?.url || '',
            body: n.data?.body || '',
            expectedStatus: n.data?.expectedStatus || '200',
            expectedBody: n.data?.expectedBody || '',
            headers: n.data?.headers || '',
            maxLatencyMs: n.data?.maxLatencyMs || '',
            timeout: n.data?.timeout || '30000',
          },
          _id: Date.now() + extracted.length,
        });
      }
    }
    setSteps(extracted);
    setEditorMode('list');
    setDirty(true);
    toast.info('Blocos convertidos para lista de passos.');
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" />
      </div>
    );
  }

  if (isError) {
    return (
      <div className="page-shell-wide">
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}>
          <span>Não foi possível carregar o caso de teste.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page-shell-wide flex min-h-full flex-col">
      {/* Studio Top Toolbar */}
      <div className="editor-header oc-pane p-3 sm:p-4">
        <button type="button" onClick={() => navigate(-1)} className="btn-ghost p-1.5" aria-label="Voltar">
          <ArrowLeft className="w-4 h-4" />
        </button>

        <div className="flex-1 min-w-0 basis-full sm:basis-auto">
          <span className="oc-eyebrow mb-1">Estúdio ADE · Autoria &amp; Diagnóstico</span>
          <h1 className="break-words text-[var(--text)]">{tc?.title || 'Editor de Caso'}</h1>
          <div className="flex items-center gap-2 flex-wrap mt-1">
            <p className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
              {editorMode === 'canvas' ? `${nodes.length} blocos` : `${steps.length} passos`}
            </p>
            {tags.map((tag) => (
              <span
                key={tag}
                className="oc-role-badge"
                data-tone="cyan"
              >
                <Tag className="w-2.5 h-2.5" />
                {tag}
                {canWrite && (
                  <button type="button" onClick={() => removeTag(tag)} className="hover:text-[var(--error)]" aria-label={`Remover tag ${tag}`}>
                    <X className="w-2.5 h-2.5" />
                  </button>
                )}
              </span>
            ))}
            {canWrite && (showTagInput ? (
              <input
                autoFocus
                className="input h-6 w-28 text-xs px-2 py-0"
                placeholder="nova-tag"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag(tagInput);
                  } else if (e.key === 'Escape') {
                    setShowTagInput(false);
                  }
                }}
                onBlur={() => {
                  if (tagInput.trim()) addTag(tagInput);
                  else setShowTagInput(false);
                }}
              />
            ) : (
              <button
                type="button"
                onClick={() => setShowTagInput(true)}
                className="inline-flex items-center gap-1 text-[11px] px-1.5 py-0.5 rounded border border-dashed border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
              >
                <Plus className="w-2.5 h-2.5" /> Tag
              </button>
            ))}
          </div>
        </div>

        {/* 3-Mode Studio Switcher + Runs */}
        <div className="flex flex-wrap items-center bg-[var(--surface-2)] border border-[var(--border)] p-0.5 rounded-lg gap-0.5">
          <button
            type="button"
            aria-pressed={activeTab === 'guided'}
            onClick={() => setActiveTab('guided')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'guided' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" /> Modo Guiado
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'canvas'}
            onClick={() => setActiveTab('canvas')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'canvas' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" /> Fluxo Visual
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'code'}
            onClick={() => setActiveTab('code')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'code' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" /> Passos & Código
          </button>
          <button
            type="button"
            aria-pressed={activeTab === 'runs'}
            onClick={() => setActiveTab('runs')}
            className={`px-3 py-1.5 text-xs font-semibold rounded-md flex items-center gap-1.5 transition-colors cursor-pointer ${
              activeTab === 'runs' ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" /> Execuções
          </button>
        </div>

        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            {dirty && (
              <span
                role="status"
                className="inline-flex items-center gap-1 rounded border border-[var(--warning)]/40 bg-[var(--warning)]/10 px-2 py-1 text-xs font-medium text-[var(--warning)]"
              >
                <AlertCircle className="w-3 h-3" aria-hidden="true" />
                Não salvo
              </span>
            )}
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs sm:text-sm disabled:opacity-50"
              onClick={() => save.mutate()}
              disabled={save.isPending || !dirty}
            >
              {save.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
              <span>Salvar</span>
            </button>
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs sm:text-sm"
              onClick={() => setShowValidationDrawer(true)}
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Qualidade & IA</span>
            </button>
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs sm:text-sm"
              onClick={() => setShowRerunBaseModal(true)}
            >
              <Sliders className="w-3.5 h-3.5 text-[var(--primary)]" />
              <span>Alterar Base & Re-executar</span>
            </button>
            <button
              type="button"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={hasReferences || (editorMode === 'list' && steps.length === 0)}
              title={hasReferences ? 'Adapte os passos de referência antes de executar.' : undefined}
              onClick={() => setShowRunModal(true)}
            >
              <Play className="w-3.5 h-3.5" />
              <span>Executar</span>
            </button>
          </div>
        )}
      </div>

      {saveError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 px-4 py-2.5 rounded-lg border border-[var(--error)]/40 bg-[var(--error)]/10 text-xs sm:text-sm text-[var(--text)]"
        >
          <div className="flex items-center gap-2 min-w-0">
            <AlertCircle className="w-4 h-4 text-[var(--error)] shrink-0" aria-hidden="true" />
            <span className="break-words">{saveError}</span>
          </div>
          <button type="button" onClick={() => setSaveError('')} aria-label="Dispensar erro" className="btn-ghost p-1 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Active Mode Content */}
      <div className="flex flex-1 flex-col min-w-0">
        {activeTab === 'guided' && (
          <GuidedModePanel
            hasContent={editorMode === 'canvas' ? nodes.length > 0 : steps.length > 0}
            projectId={tc?.project_id}
            suiteId={suiteId}
            readOnly={!canWrite}
            onApply={handleApplyGuided}
            onApplyRoutine={handleApplyRoutine}
            onInsertComponentSteps={handleInsertComponentSteps}
          />
        )}

        {activeTab === 'canvas' && (
          <VisualFlowCanvas
            editorMode={editorMode}
            steps={steps}
            nodes={nodes}
            edges={edges}
            selectedNodeId={selectedNodeId}
            setSelectedNodeId={setSelectedNodeId}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            addNodeToCanvas={addNodeToCanvas}
            removeNodeFromCanvas={removeNodeFromCanvas}
            updateNodeData={updateNodeData}
            onMarkDirty={() => setDirty(true)}
            onSwitchToEditableCanvas={handleSwitchToEditableCanvas}
            readOnly={!canWrite}
            onEditListStep={(index) => {
              setExpandedIdx(index);
              setActiveTab('code');
              requestAnimationFrame(() => document.getElementById(`test-step-${index}`)?.scrollIntoView({ block: 'nearest' }));
            }}
          />
        )}

        {activeTab === 'code' && (
          <StepsCodePanel
            title={tc?.title || ''}
            editorMode={editorMode}
            steps={steps}
            nodes={nodes}
            edges={edges}
            expandedIdx={expandedIdx}
            setExpandedIdx={setExpandedIdx}
            addStep={addStep}
            updateParam={updateParam}
            removeStep={removeStep}
            moveStep={moveStep}
            readOnly={!canWrite}
            onAdaptReference={(idx, nextType, params) => {
              setSteps((current) => current.map((item, index) => (index === idx ? { ...item, type: nextType, params } : item)));
              setDirty(true);
            }}
            onSwitchToListMode={handleSwitchToListFromCanvas}
          />
        )}

        {activeTab === 'runs' && <RunsHistoryTab execHistory={execHistory} flakiness={flakiness} />}
      </div>

      <RunConfigModal
        open={showRunModal}
        environments={environmentData?.data?.items || []}
        values={runConfig}
        onChange={setRunConfig}
        onClose={() => setShowRunModal(false)}
        onConfirm={() => runExec.mutate()}
        isPending={runExec.isPending}
      />

      <RerunWithBaseModal
        open={showRerunBaseModal}
        onClose={() => setShowRerunBaseModal(false)}
        testCaseId={tcId}
        defaultTitle={tc?.title}
      />

      <TechnicalDialog
        open={showValidationDrawer}
        onClose={() => setShowValidationDrawer(false)}
        size="lg"
        eyebrow="Verificação Determinística + IA"
        title="Auditoria de Qualidade & IA"
        ariaLabel="Auditoria de Qualidade e IA"
      >
        <CaseValidationPanel
          title={tc?.title}
          url={steps.find((s) => s.type === 'goto' && s.params?.url)?.params?.url || ''}
          browser={runConfig.browsers?.[0] || 'chromium'}
          steps={steps}
          gherkin={guidedDesign?.description ?? tc?.description}
          onApplyAutoFix={handleApplyAutoFix}
        />
      </TechnicalDialog>
    </div>
  );
}
