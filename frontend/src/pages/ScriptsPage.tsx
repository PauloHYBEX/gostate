import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { scriptsApi, projectsApi, executionsApi, agentsApi } from '../lib/api';
import { formatDate, statusBadgeClass, statusLabel } from '../lib/utils';
import {
  AlertTriangle, Code2, Plus, Trash2, Play, Save, Loader2, FileCode,
  ChevronDown, RefreshCw, Video, Circle
} from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';
import { navigateWithTransition } from '@shared/viewTransition';
import { normalizeRecordedScript } from '../lib/scriptNormalizer';

type ProjectItem = Awaited<ReturnType<typeof projectsApi.list>>['data']['projects'][number];
type ScriptItem = Awaited<ReturnType<typeof scriptsApi.list>>['data']['scripts'][number];
interface OnlineAgent {
  id: string;
  name: string;
  status?: string;
}

const DEFAULT_SCRIPT = `const { test, expect } = require('@playwright/test');

test('Meu Teste', async ({ page }) => {
  await page.goto('https://example.com');
  await expect(page.locator('h1')).toBeVisible();
  await expect(page.locator('h1')).toContainText('Example Domain');
});
`;

export default function ScriptsPage() {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const canWrite = user?.role !== 'viewer';

  const [selected, setSelected] = useState<ScriptItem | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [pendingScript, setPendingScript] = useState<ScriptItem | null>(null);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [newName, setNewName] = useState('');
  const [newProject, setNewProject] = useState('');
  const [showRunModal, setShowRunModal] = useState(false);
  const [runAgent, setRunAgent] = useState('');
  const [runBrowser, setRunBrowser] = useState('chromium');
  const [editingFilename, setEditingFilename] = useState(false);
  const [filenameVal, setFilenameVal] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);
  const [recorderUrl, setRecorderUrl] = useState('https://');
  const [recorderProject, setRecorderProject] = useState('');
  const [recorderName, setRecorderName] = useState('');
  const [recorderPasted, setRecorderPasted] = useState('');
  const [recorderNormalize, setRecorderNormalize] = useState(true);
  const [recorderPreview, setRecorderPreview] = useState('');
  const [recorderChanges, setRecorderChanges] = useState<string[]>([]);
  const [runVideo, setRunVideo] = useState(false);
  const [runScreenshot, setRunScreenshot] = useState(true);

  const { data: projectsData } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list(),
  });
  const projects: ProjectItem[] = projectsData?.data?.projects || [];

  const [search] = useSearchParams();
  const [filterProject, setFilterProject] = useState(() => search.get('projectId') ?? '');

  const { data: scriptsData, isLoading, isError, refetch } = useQuery({
    queryKey: ['scripts', filterProject],
    queryFn: () => scriptsApi.list(filterProject || undefined),
  });
  const scripts: ScriptItem[] = scriptsData?.data?.scripts || [];

  const { data: agentsData } = useQuery({
    queryKey: ['agents'],
    queryFn: () => agentsApi.list(),
  });
  const agents: OnlineAgent[] = ((agentsData?.data?.agents as OnlineAgent[] | undefined) || []).filter((a) => a.status === 'online');

  const createScript = useMutation({
    mutationFn: (data: Parameters<typeof scriptsApi.create>[0]) => scriptsApi.create(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['scripts'] });
      const s = res.data.script;
      setSelected(s);
      setEditorContent(s.content);
      setDirty(false);
      setShowNew(false);
      setNewName('');
    },
  });

  const updateScript = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof scriptsApi.update>[1] }) => scriptsApi.update(id, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['scripts'] });
      setSelected(res.data.script);
      setDirty(false);
      setEditingFilename(false);
      toast.success('Script salvo');
    },
    onError: () => toast.error('Erro ao salvar script'),
  });

  function commitRenameFilename() {
    if (!selected || !filenameVal.trim()) { setEditingFilename(false); return; }
    const fn = filenameVal.trim().endsWith('.spec.js') || filenameVal.trim().endsWith('.test.js')
      ? filenameVal.trim() : `${filenameVal.trim()}.spec.js`;
    if (fn !== selected.filename) {
      updateScript.mutate({ id: selected.id, data: { filename: fn, content: editorContent } });
    } else {
      setEditingFilename(false);
    }
  }

  const deleteScript = useMutation({
    mutationFn: (id: string) => scriptsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['scripts'] });
      setShowDeleteModal(false);
      setSelected(null);
      setEditorContent('');
      toast.success('Script excluído');
    },
    onError: (error: unknown) => toast.error(extractApiError(error, 'Erro ao excluir script')),
  });

  const runScript = useMutation({
    mutationFn: (data: Parameters<typeof executionsApi.create>[0]) => executionsApi.create(data),
    onSuccess: (res) => {
      setShowRunModal(false);
      toast.success('Execução criada — redirecionando...');
      navigateWithTransition(navigate, `/executions/${res.data.execution.id}`);
    },
    onError: () => toast.error('Erro ao criar execução'),
  });

  async function openSelectedScript(s: ScriptItem) {
    if (typeof s.content === 'string' && s.content.length > 0) {
      setSelected(s);
      setEditorContent(s.content);
      setDirty(false);
      return;
    }
    try {
      const res = await scriptsApi.get(s.id);
      const full = (res.data?.script as ScriptItem | undefined) || s;
      setSelected(full);
      setEditorContent(full.content || '');
      setDirty(false);
    } catch {
      toast.error('Erro ao carregar conteúdo do script');
    }
  }

  function selectScript(s: ScriptItem) {
    if (dirty) {
      setPendingScript(s);
      setShowDiscardModal(true);
      return;
    }
    void openSelectedScript(s);
  }

  function confirmDiscard() {
    if (pendingScript) {
      const target = pendingScript;
      setPendingScript(null);
      void openSelectedScript(target);
    }
    setShowDiscardModal(false);
  }

  function handleEditorChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    setEditorContent(e.target.value);
    setDirty(true);
  }

  function handleSave() {
    if (!selected) return;
    updateScript.mutate({ id: selected.id, data: { content: editorContent } });
  }

  function handleDeleteScript() {
    if (!selected) return;
    deleteScript.mutate(selected.id);
  }

  function handleCreate() {
    if (!newName.trim() || !newProject) return;
    const filename = newName.trim().endsWith('.spec.js') ? newName.trim() : `${newName.trim()}.spec.js`;
    createScript.mutate({
      project_id: newProject,
      filename,
      content: DEFAULT_SCRIPT,
      framework: 'playwright',
      language: 'js',
    });
  }

  function handleRun() {
    if (!selected) return;
    runScript.mutate({
      script_id: selected.id,
      scriptContent: editorContent,
      browsers: [runBrowser],
      video_enabled: runVideo,
      screenshot_enabled: runScreenshot,
      timeout: 60000,
      ...(runAgent ? { agent_id: runAgent } : {}),
    });
  }

  function handleImportRecording() {
    if (!recorderPasted.trim() || !recorderName.trim() || !recorderProject) return;
    const filename = recorderName.trim().endsWith('.spec.js') ? recorderName.trim() : `${recorderName.trim()}.spec.js`;
    const normalized = recorderNormalize
      ? normalizeRecordedScript(recorderPasted.trim(), { testName: recorderName.trim() })
      : { content: recorderPasted.trim(), changes: [] as string[] };
    createScript.mutate(
      { project_id: recorderProject, filename, content: normalized.content, framework: 'playwright', language: 'js' },
      {
        onSuccess: () => {
          setShowRecorder(false);
          setRecorderPasted('');
          setRecorderName('');
          setRecorderPreview('');
          setRecorderChanges([]);
          toast.success(normalized.changes.length > 0 ? 'Script importado com melhorias automáticas' : 'Script de gravação importado!');
        },
      }
    );
  }

  function handleRecorderPasteChange(value: string) {
    setRecorderPasted(value);
    if (recorderNormalize && value.trim()) {
      const result = normalizeRecordedScript(value, { testName: recorderName.trim() });
      setRecorderPreview(result.content);
      setRecorderChanges(result.changes);
      return;
    }
    setRecorderPreview(value);
    setRecorderChanges([]);
  }

  return (
    <div className="page-shell-wide flex flex-col gap-3 min-h-[calc(100dvh-6rem)]">
      {/* T2 Top ADE IDE Header */}
      <header className="oc-pane px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <span className="oc-eyebrow">T2 · ADE Scripts IDE</span>
          <h1 className="text-lg font-bold text-[var(--text)]">Editor de Scripts Playwright</h1>
        </div>
        {canWrite && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => setShowRecorder(true)}
            >
              <Circle className="w-3 h-3 text-[var(--brand)] fill-[var(--brand)]" />
              <span>Importar Recorder</span>
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={() => setShowNew(true)}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Script</span>
            </button>
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-3 flex-1 min-h-0">
      {/* Discard confirmation modal */}
      <TechnicalDialog
        open={showDiscardModal}
        onClose={() => { setShowDiscardModal(false); setPendingScript(null); }}
        size="sm"
        eyebrow="Alterações Pendentes"
        title="Alterações não salvas"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => { setShowDiscardModal(false); setPendingScript(null); }}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={confirmDiscard}
            >
              Descartar e abrir
            </button>
          </>
        }
      >
        <p className="text-sm prose-copy text-[var(--text-muted)]">
          Há alterações não salvas neste script. Deseja descartá-las e abrir outro script?
        </p>
      </TechnicalDialog>

      <TechnicalDialog
        open={Boolean(showDeleteModal && selected)}
        onClose={() => setShowDeleteModal(false)}
        size="sm"
        eyebrow="Confirmar Remoção"
        title="Excluir script"
        footer={
          <>
            <button
              type="button"
              className="btn-secondary text-xs"
              onClick={() => setShowDeleteModal(false)}
              disabled={deleteScript.isPending}
            >
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={handleDeleteScript}
              disabled={deleteScript.isPending}
            >
              {deleteScript.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
              <span>Excluir</span>
            </button>
          </>
        }
      >
        {selected && (
          <div className="space-y-2">
            <p className="text-sm text-[var(--text-muted)]">
              Deseja excluir <span className="font-mono text-[var(--text)]">{selected.filename}</span>?
            </p>
            <p className="text-xs text-[var(--text-muted)]">
              O histórico de execuções será preservado, mas o script deixará de aparecer na lista.
            </p>
          </div>
        )}
      </TechnicalDialog>

      {/* [01] Explorador */}
      <div className="oc-pane flex flex-col max-h-72 lg:max-h-none overflow-hidden">
        <div className="oc-pane-head">
          <span>[01] EXPLORADOR</span>
          <span className="oc-role-badge" data-tone="amber">{scripts.length}</span>
        </div>

        {/* Filter by project */}
        <div className="px-3 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
          <div className="relative">
            <select
              className="w-full bg-transparent text-xs border border-transparent focus:outline-none appearance-none cursor-pointer" style={{ color: 'var(--text-muted)' }}
              value={filterProject}
              onChange={e => setFilterProject(e.target.value)}
            >
              <option value="">Todos os projetos</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <ChevronDown className="w-3 h-3 text-[var(--muted)] absolute right-0 top-0.5 pointer-events-none" />
          </div>
        </div>

        {/* Script list */}
        <div className="flex-1 overflow-y-auto">
          {isError ? (
            <div role="alert" className="p-4 space-y-2 text-xs font-mono" style={{ color: 'var(--brand)' }}>
              <p className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                Erro ao carregar scripts.
              </p>
              <button type="button" className="btn-secondary min-h-7 py-1 px-2 text-[11px]" onClick={() => void refetch()}>
                <RefreshCw className="w-3 h-3" aria-hidden="true" /> Tentar novamente
              </button>
            </div>
          ) : isLoading ? (
            <div className="flex justify-center py-8"><Loader2 className="w-4 h-4 animate-spin text-[var(--muted)]" /></div>
          ) : scripts.length === 0 ? (
            <div className="p-6 text-center">
              <FileCode className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
              <p className="text-xs font-medium mb-1" style={{ color: 'var(--text)' }}>Nenhum script</p>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                Crie um script Playwright para executar testes customizados
              </p>
            </div>
          ) : (
            scripts.map(s => (
              <button
                key={s.id}
                className={`w-full text-left px-3 py-2.5 border-b text-xs transition-colors ${selected?.id === s.id
                  ? 'bg-[var(--primary)]/12 text-[var(--primary)] border-[var(--primary)]/30'
                  : 'hover:bg-[var(--deep)]'
                }`}
                style={{ borderColor: selected?.id === s.id ? undefined : 'var(--border)' }}
                onClick={() => selectScript(s)}
              >
                <div className="flex items-center gap-2">
                  <Code2 className="w-3 h-3 flex-shrink-0" />
                  <span className="truncate font-mono">{s.filename}</span>
                </div>
                <p className="mt-0.5 text-xs pl-5" style={{ color: 'var(--text-muted)' }}>{formatDate(s.created_at)}</p>
              </button>
            ))
          )}
        </div>
      </div>

      {/* [02] Editor Mono */}
      <div className="oc-pane flex-1 flex flex-col min-w-0 min-h-[26rem] overflow-hidden">
        {selected ? (
          <>
            {/* Editor toolbar */}
            <div className="oc-pane-head flex-shrink-0">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <span className="shrink-0">[02] EDITOR MONO</span>
                <Code2 className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                {editingFilename ? (
                  <input
                    className="input flex-1 font-mono text-xs py-0.5 px-2 h-7"
                    value={filenameVal}
                    autoFocus
                    onChange={e => setFilenameVal(e.target.value)}
                    onBlur={commitRenameFilename}
                    onKeyDown={e => { if (e.key === 'Enter') commitRenameFilename(); if (e.key === 'Escape') setEditingFilename(false); }}
                  />
                ) : (
                  <span
                    className={`text-xs font-mono truncate ${canWrite ? 'cursor-pointer hover:text-[var(--primary)]' : ''} transition-colors`}
                    style={{ color: 'var(--text)' }}
                    title={canWrite ? 'Clique para renomear' : undefined}
                    onClick={() => { if (canWrite) { setFilenameVal(selected.filename); setEditingFilename(true); } }}
                  >{selected.filename}</span>
                )}
                {dirty && <span className="text-[11px] text-[var(--warning)] font-medium shrink-0">● não salvo</span>}
              </div>
              {canWrite && (
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    className="btn-secondary min-h-7 py-1 px-2.5 text-xs"
                    onClick={handleSave}
                    disabled={updateScript.isPending || !dirty}
                  >
                    {updateScript.isPending ? <Loader2 className="w-3 h-3 animate-spin" /> : <Save className="w-3 h-3" />}
                    Salvar
                  </button>
                  <button
                    type="button"
                    className="btn-primary min-h-7 py-1 px-2.5 text-xs"
                    onClick={() => setShowRunModal(true)}
                  >
                    <Play className="w-3 h-3" /> Executar
                  </button>
                  <button
                    type="button"
                    className="btn-ghost p-1 text-[var(--error)]"
                    onClick={() => setShowDeleteModal(true)}
                    title="Excluir script"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* Code editor */}
            <div className="flex-1 relative min-h-[22rem] bg-[#050505]">
              {/* Line numbers */}
              <div className="absolute left-0 top-0 bottom-0 w-10 flex flex-col pt-4 pb-4 text-right pr-2 select-none pointer-events-none bg-[#050505] border-r border-white/10">
                {editorContent.split('\n').map((_, i) => (
                  <span key={i} className="text-xs leading-5 text-[#7b8494]">{i + 1}</span>
                ))}
              </div>
              <textarea
                className="absolute inset-0 left-10 w-[calc(100%-2.5rem)] h-full resize-none font-mono text-sm text-emerald-200 p-4 focus:outline-none bg-transparent"
                style={{ lineHeight: '1.25rem', caretColor: '#ef4444', tabSize: 2 }}
                value={editorContent}
                readOnly={!canWrite}
                onChange={handleEditorChange}
                spellCheck={false}
                onKeyDown={(e) => {
                  if (!canWrite) return;
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    const start = e.currentTarget.selectionStart;
                    const end = e.currentTarget.selectionEnd;
                    const newVal = editorContent.substring(0, start) + '  ' + editorContent.substring(end);
                    setEditorContent(newVal);
                    setDirty(true);
                    requestAnimationFrame(() => {
                      e.currentTarget.selectionStart = start + 2;
                      e.currentTarget.selectionEnd = start + 2;
                    });
                  }
                  if ((e.ctrlKey || e.metaKey) && e.key === 's') {
                    e.preventDefault();
                    handleSave();
                  }
                }}
              />
            </div>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[var(--deep)]">
            <Code2 className="w-12 h-12 text-[var(--muted)] mb-4" />
            <p className="text-[var(--ink)] font-medium font-mono text-sm">Selecione um script para editar</p>
            <p className="text-xs text-[var(--muted)] mt-1">
              {canWrite ? <>ou crie um novo clicando em <strong>Novo Script</strong></> : 'Selecione um script no explorador à esquerda'}
            </p>
          </div>
        )}
      </div>
      </div>

      {/* Modal: Novo Script */}
      <TechnicalDialog
        open={showNew}
        onClose={() => setShowNew(false)}
        size="sm"
        eyebrow="Novo Arquivo Playwright"
        title="Novo Script"
        footer={
          <>
            <button type="button" className="btn-secondary text-xs" onClick={() => setShowNew(false)}>Cancelar</button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={handleCreate}
              disabled={!newName.trim() || !newProject || createScript.isPending}
            >
              {createScript.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              Criar
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="text-xs text-[var(--text-muted)] mb-1 block">Projeto</label>
            <select
              className="input w-full"
              value={newProject}
              onChange={e => setNewProject(e.target.value)}
            >
              <option value="">Selecione um projeto...</option>
              {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-[var(--text-muted)] mb-1 block">Nome do arquivo</label>
            <input
              className="input w-full font-mono"
              placeholder="meu-teste.spec.js"
              value={newName}
              onChange={e => setNewName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleCreate()}
            />
            <p className="text-xs text-[var(--text-muted)] mt-1">Deve terminar com .spec.js ou .test.js</p>
          </div>
        </div>
      </TechnicalDialog>

      {/* Modal: Playwright Recorder */}
      <TechnicalDialog
        open={showRecorder}
        onClose={() => setShowRecorder(false)}
        size="lg"
        eyebrow="[03] Recorder & Diagnóstico"
        title="Playwright Recorder"
        footer={
          <>
            <button type="button" className="btn-secondary text-xs" onClick={() => setShowRecorder(false)}>Cancelar</button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={handleImportRecording}
              disabled={!recorderPasted.trim() || !recorderName.trim() || !recorderProject || createScript.isPending}
            >
              {createScript.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Code2 className="w-3.5 h-3.5" />}
              Importar Gravação
            </button>
          </>
        }
      >
        <div className="space-y-4">

            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Como gravar</p>
              <ol className="space-y-2">
                <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
                  <span className="text-[var(--primary)] font-bold flex-shrink-0">1.</span>
                  <span>Abra um terminal e execute o comando abaixo para iniciar o gravador:</span>
                </li>
                <div className="font-mono text-xs rounded-lg px-3 py-2 select-all cursor-text flex items-center justify-between gap-2 bg-[#050505] border border-[var(--border)] text-emerald-300">
                  <code>npx playwright codegen {recorderUrl !== 'https://' ? recorderUrl : 'https://sua-url.com'}</code>
                  <button
                    type="button"
                    className="text-[#9ca3af] hover:text-white transition-colors flex-shrink-0"
                    onClick={() => navigator.clipboard.writeText(`npx playwright codegen ${recorderUrl !== 'https://' ? recorderUrl : 'https://sua-url.com'}`)}
                    title="Copiar comando"
                  >
                    <Video className="w-3.5 h-3.5" />
                  </button>
                </div>
                <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
                  <span className="text-[var(--primary)] font-bold flex-shrink-0">2.</span>
                  <span>Realize as ações no browser. O Playwright gera o código automaticamente na janela do Recorder.</span>
                </li>
                <li className="text-sm flex gap-2" style={{ color: 'var(--text)' }}>
                  <span className="text-[var(--primary)] font-bold flex-shrink-0">3.</span>
                  <span>Copie o código gerado e cole abaixo para importar como script.</span>
                </li>
              </ol>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">URL alvo (para o comando)</label>
                <input
                  className="input w-full font-mono text-sm"
                  placeholder="https://sua-url.com"
                  value={recorderUrl}
                  onChange={e => setRecorderUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="text-xs text-[var(--muted-2)] mb-1 block">Nome do script</label>
                <input
                  className="input w-full font-mono"
                  placeholder="gravacao.spec.js"
                  value={recorderName}
                  onChange={e => setRecorderName(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-[var(--muted-2)] mb-1 block">Projeto</label>
              <select className="input w-full" value={recorderProject} onChange={e => setRecorderProject(e.target.value)}>
                <option value="">Selecione um projeto...</option>
                {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>

            <div>
              <label className="text-xs text-[var(--muted-2)] mb-1 block">Cole o código gerado pelo Recorder</label>
              <textarea
                className="w-full h-40 font-mono text-xs rounded-xl px-3 py-2.5 resize-none outline-none"
                style={{ background: '#050505', border: '1px solid var(--hair)', color: '#22c55e', lineHeight: '1.4' }}
                placeholder={`const { test, expect } = require('@playwright/test');

test('test', async ({ page }) => {
  // código gerado pelo playwright codegen...
});`}
                value={recorderPasted}
                onChange={e => handleRecorderPasteChange(e.target.value)}
                spellCheck={false}
              />
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={recorderNormalize}
                onChange={e => {
                  const checked = e.target.checked;
                  setRecorderNormalize(checked);
                  if (checked && recorderPasted.trim()) {
                    const result = normalizeRecordedScript(recorderPasted, { testName: recorderName.trim() });
                    setRecorderPreview(result.content);
                    setRecorderChanges(result.changes);
                  } else {
                    setRecorderPreview(recorderPasted);
                    setRecorderChanges([]);
                  }
                }}
                className="w-4 h-4 rounded accent-[#dc2626]"
              />
              <span className="text-sm" style={{ color: 'var(--text)' }}>Normalizar código automaticamente ao importar</span>
            </label>

            {(recorderChanges.length > 0 || recorderPreview) && (
              <div className="space-y-3">
                {recorderChanges.length > 0 && (
                  <div className="rounded-xl p-3 space-y-2" style={{ background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                    <p className="text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Melhorias detectadas</p>
                    <div className="space-y-1">
                      {recorderChanges.map((change, idx) => (
                        <p key={`${change}-${idx}`} className="text-xs" style={{ color: 'var(--text)' }}>- {change}</p>
                      ))}
                    </div>
                  </div>
                )}
                {recorderPreview && recorderPreview !== recorderPasted && (
                  <div>
                    <label className="text-xs text-[var(--muted-2)] mb-1 block">Prévia normalizada</label>
                    <textarea
                      className="w-full h-36 font-mono text-xs rounded-xl px-3 py-2.5 resize-none outline-none"
                      style={{ background: '#050505', border: '1px solid var(--hair)', color: '#22d3ee', lineHeight: '1.4' }}
                      value={recorderPreview}
                      readOnly
                      spellCheck={false}
                    />
                  </div>
                )}
              </div>
            )}

        </div>
      </TechnicalDialog>

      {/* Modal: Executar */}
      <TechnicalDialog
        open={Boolean(showRunModal && selected)}
        onClose={() => setShowRunModal(false)}
        size="sm"
        eyebrow={selected?.filename || 'Execução'}
        title="Executar Script"
        footer={
          <>
            <button type="button" className="btn-secondary text-xs" onClick={() => setShowRunModal(false)}>Cancelar</button>
            <button
              type="button"
              className="btn-primary text-xs"
              onClick={handleRun}
              disabled={runScript.isPending}
            >
              {runScript.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Executar
            </button>
          </>
        }
      >
            <div className="space-y-3">
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">Agente</label>
                <select className="input w-full" value={runAgent} onChange={e => setRunAgent(e.target.value)}>
                  <option value="">Auto (qualquer disponível)</option>
                  {agents.map(a => <option key={a.id} value={a.id}>{a.name} — online</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs text-[var(--text-muted)] mb-1 block">Browser</label>
                <select className="input w-full" value={runBrowser} onChange={e => setRunBrowser(e.target.value)}>
                  <option value="chromium">Chromium</option>
                  <option value="firefox">Firefox</option>
                  <option value="webkit">WebKit (Safari)</option>
                </select>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={runVideo} onChange={e => setRunVideo(e.target.checked)} className="w-4 h-4 rounded" />
                <span className="text-sm text-[var(--text)]">Gravar vídeo (.webm)</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={runScreenshot} onChange={e => setRunScreenshot(e.target.checked)} className="w-4 h-4 rounded" />
                <span className="text-sm text-[var(--text)]">Capturar screenshots automáticos</span>
              </label>
              {dirty && (
                <div className="flex items-center gap-2 p-3 rounded-lg bg-amber-500/10 border border-amber-500/20">
                  <RefreshCw className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <p className="text-xs text-amber-400">O script será executado com as alterações não salvas</p>
                </div>
              )}
            </div>
      </TechnicalDialog>
    </div>
  );
}
