import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { scriptsApi, projectsApi, executionsApi, agentsApi } from '../lib/api';
import { Circle, Code2, Loader2, Play, Plus, Save, Trash2 } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { useToast } from '../components/Toast';
import { extractApiError } from '@shared/formatters';
import { navigateWithTransition } from '@shared/viewTransition';
import { DeleteScriptDialog, DiscardScriptDialog } from '../features/scripts/ScriptConfirmDialogs';
import { NewScriptDialog } from '../features/scripts/NewScriptDialog';
import { RecorderImportDialog } from '../features/scripts/RecorderImportDialog';
import { RunScriptDialog, type RunScriptOptions } from '../features/scripts/RunScriptDialog';
import { ScriptExplorerPane } from '../features/scripts/ScriptExplorerPane';
import type { OnlineAgent, ProjectItem, ScriptItem } from '../features/scripts/types';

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
  const [showRunModal, setShowRunModal] = useState(false);
  const [editingFilename, setEditingFilename] = useState(false);
  const [filenameVal, setFilenameVal] = useState('');
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showRecorder, setShowRecorder] = useState(false);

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
  const agents: OnlineAgent[] = ((agentsData?.data?.agents as OnlineAgent[] | undefined) || []).filter(
    (a) => a.status === 'online'
  );

  const createScript = useMutation({
    mutationFn: (data: Parameters<typeof scriptsApi.create>[0]) => scriptsApi.create(data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['scripts'] });
      const s = res.data.script;
      setSelected(s);
      setEditorContent(s.content);
      setDirty(false);
      setShowNew(false);
    },
  });

  const updateScript = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Parameters<typeof scriptsApi.update>[1] }) =>
      scriptsApi.update(id, data),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['scripts'] });
      setSelected(res.data.script);
      setDirty(false);
      setEditingFilename(false);
      toast.success('Script salvo');
    },
    onError: () => toast.error('Erro ao salvar script'),
  });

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

  function commitRenameFilename() {
    if (!selected || !filenameVal.trim()) {
      setEditingFilename(false);
      return;
    }
    const trimmed = filenameVal.trim();
    const fn = trimmed.endsWith('.spec.js') || trimmed.endsWith('.test.js') ? trimmed : `${trimmed}.spec.js`;
    if (fn !== selected.filename) {
      updateScript.mutate({ id: selected.id, data: { filename: fn, content: editorContent } });
    } else {
      setEditingFilename(false);
    }
  }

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

  function handleSave() {
    if (!selected) return;
    updateScript.mutate({ id: selected.id, data: { content: editorContent } });
  }

  function handleCreate({ projectId, filename }: { projectId: string; filename: string }, onSuccess: () => void) {
    createScript.mutate(
      { project_id: projectId, filename, content: DEFAULT_SCRIPT, framework: 'playwright', language: 'js' },
      { onSuccess }
    );
  }

  function handleImportRecording(
    { projectId, filename, content, changesCount }: { projectId: string; filename: string; content: string; changesCount: number },
    onSuccess: () => void
  ) {
    createScript.mutate(
      { project_id: projectId, filename, content, framework: 'playwright', language: 'js' },
      {
        onSuccess: () => {
          setShowRecorder(false);
          onSuccess();
          toast.success(
            changesCount > 0 ? 'Script importado com melhorias automáticas' : 'Script de gravação importado!'
          );
        },
      }
    );
  }

  function handleRun(options: RunScriptOptions) {
    if (!selected) return;
    runScript.mutate({
      script_id: selected.id,
      scriptContent: editorContent,
      browsers: [options.browser],
      video_enabled: options.videoEnabled,
      screenshot_enabled: options.screenshotEnabled,
      timeout: 60000,
      ...(options.agentId ? { agent_id: options.agentId } : {}),
    });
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
            <button type="button" className="btn-secondary text-xs" onClick={() => setShowRecorder(true)}>
              <Circle className="w-3 h-3 text-[var(--brand)] fill-[var(--brand)]" />
              <span>Importar Recorder</span>
            </button>
            <button type="button" className="btn-primary text-xs" onClick={() => setShowNew(true)}>
              <Plus className="w-3.5 h-3.5" />
              <span>Novo Script</span>
            </button>
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 lg:grid-cols-[260px_minmax(0,1fr)] gap-3 flex-1 min-h-0">
        <ScriptExplorerPane
          scripts={scripts}
          projects={projects}
          filterProject={filterProject}
          onFilterProjectChange={setFilterProject}
          selectedId={selected?.id}
          onSelect={selectScript}
          isLoading={isLoading}
          isError={isError}
          onRetry={() => void refetch()}
        />

        {/* [02] Editor Mono */}
        <div className="oc-pane flex-1 flex flex-col min-w-0 min-h-[26rem] overflow-hidden">
          {selected ? (
            <>
              <div className="oc-pane-head flex-shrink-0">
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span className="shrink-0">[02] EDITOR MONO</span>
                  <Code2 className="w-3.5 h-3.5 text-[var(--muted)] shrink-0" />
                  {editingFilename ? (
                    <input
                      className="input flex-1 font-mono text-xs py-0.5 px-2 h-7"
                      value={filenameVal}
                      autoFocus
                      onChange={(e) => setFilenameVal(e.target.value)}
                      onBlur={commitRenameFilename}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') commitRenameFilename();
                        if (e.key === 'Escape') setEditingFilename(false);
                      }}
                    />
                  ) : (
                    <span
                      className={`text-xs font-mono truncate ${canWrite ? 'cursor-pointer hover:text-[var(--primary)]' : ''} transition-colors`}
                      style={{ color: 'var(--text)' }}
                      title={canWrite ? 'Clique para renomear' : undefined}
                      onClick={() => {
                        if (canWrite) {
                          setFilenameVal(selected.filename);
                          setEditingFilename(true);
                        }
                      }}
                    >
                      {selected.filename}
                    </span>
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

              <div className="flex-1 relative min-h-[22rem] bg-[#050505]">
                <div className="absolute left-0 top-0 bottom-0 w-10 flex flex-col pt-4 pb-4 text-right pr-2 select-none pointer-events-none bg-[#050505] border-r border-white/10">
                  {editorContent.split('\n').map((_, i) => (
                    <span key={i} className="text-xs leading-5 text-[#7b8494]">
                      {i + 1}
                    </span>
                  ))}
                </div>
                <textarea
                  className="absolute inset-0 left-10 w-[calc(100%-2.5rem)] h-full resize-none font-mono text-sm text-emerald-200 p-4 focus:outline-none bg-transparent"
                  style={{ lineHeight: '1.25rem', caretColor: '#ef4444', tabSize: 2 }}
                  value={editorContent}
                  readOnly={!canWrite}
                  onChange={(e) => {
                    setEditorContent(e.target.value);
                    setDirty(true);
                  }}
                  spellCheck={false}
                  onKeyDown={(e) => {
                    if (!canWrite) return;
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const start = e.currentTarget.selectionStart;
                      const end = e.currentTarget.selectionEnd;
                      setEditorContent(editorContent.substring(0, start) + '  ' + editorContent.substring(end));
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
                {canWrite ? (
                  <>ou crie um novo clicando em <strong>Novo Script</strong></>
                ) : (
                  'Selecione um script no explorador à esquerda'
                )}
              </p>
            </div>
          )}
        </div>
      </div>

      <DiscardScriptDialog
        open={showDiscardModal}
        onCancel={() => { setShowDiscardModal(false); setPendingScript(null); }}
        onConfirm={confirmDiscard}
      />
      <DeleteScriptDialog
        script={selected}
        open={showDeleteModal}
        isPending={deleteScript.isPending}
        onCancel={() => setShowDeleteModal(false)}
        onConfirm={() => selected && deleteScript.mutate(selected.id)}
      />
      <NewScriptDialog open={showNew} onClose={() => setShowNew(false)} projects={projects} isPending={createScript.isPending} onCreate={handleCreate} />
      <RecorderImportDialog open={showRecorder} onClose={() => setShowRecorder(false)} projects={projects} isPending={createScript.isPending} onImport={handleImportRecording} />
      <RunScriptDialog open={Boolean(showRunModal && selected)} onClose={() => setShowRunModal(false)} scriptFilename={selected?.filename} agents={agents} dirty={dirty} isPending={runScript.isPending} onRun={handleRun} />
    </div>
  );
}
