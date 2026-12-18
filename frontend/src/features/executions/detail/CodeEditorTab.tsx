import { useEffect, useState, type MutableRefObject } from 'react';
import { useMutation } from '@tanstack/react-query';
import type { Socket } from 'socket.io-client';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Clock,
  FileText,
  Keyboard,
  Loader2,
  MousePointer,
  Pencil,
  Plus,
  Save,
  Send,
  Sliders,
  Terminal,
  Zap,
} from 'lucide-react';
import { extractApiError } from '@shared/formatters';
import { useToast } from '../../../components/Toast';
import { execEngineApi, type AutomationBaseConfig } from '../api';
import type { ExecutionScriptState } from './executionMetrics';

const CODE_SNIPPETS = [
  { label: 'Captura de tela', icon: Camera, code: "  await page.screenshot({ path: 'test-results/manual-screenshot.png' });\n" },
  { label: 'Aguardar elemento', icon: Clock, code: "  await page.getByRole('button', { name: 'Continuar' }).waitFor({ state: 'visible' });\n" },
  { label: 'Clique', icon: MousePointer, code: "  await page.click('SELECTOR');\n" },
  { label: 'Preencher', icon: Pencil, code: "  await page.fill('SELECTOR', 'TEXTO');\n" },
  { label: 'Pressionar tecla', icon: Keyboard, code: "  await page.keyboard.press('Enter');\n" },
  { label: 'Validar visível', icon: CheckCircle2, code: "  await expect(page.locator('SELECTOR')).toBeVisible();\n" },
];

export default function CodeEditorTab({
  execId,
  canWrite,
  script,
  automationBaseData,
  isLoadingBase,
  codeDraft,
  setCodeDraft,
  patchStatus,
  currentStepName,
  isActive,
  isExecPaused,
  socketRef,
  onPatchSent,
  onRerunCreated,
}: {
  execId: string;
  canWrite: boolean;
  script: ExecutionScriptState | null;
  automationBaseData?: {
    resolved_base?: AutomationBaseConfig;
    automation_base?: AutomationBaseConfig;
    automation_base_override?: AutomationBaseConfig | null;
    script_content?: string | null;
  };
  isLoadingBase: boolean;
  codeDraft: string | null;
  setCodeDraft: (v: string | null) => void;
  patchStatus: 'idle' | 'sending' | 'ok' | 'error';
  currentStepName: string | null;
  isActive: boolean;
  isExecPaused: boolean;
  socketRef: MutableRefObject<Socket | null>;
  onPatchSent: () => void;
  onRerunCreated: (newExecId: string) => void;
}) {
  const toast = useToast();
  const [showSnippets, setShowSnippets] = useState(false);
  const [baseInit, setBaseInit] = useState(false);
  const [targetMode, setTargetMode] = useState<NonNullable<AutomationBaseConfig['targetMode']>>('auto');
  const [baseUrl, setBaseUrl] = useState('');
  const [expectedHttpStatus, setExpectedHttpStatus] = useState(200);
  const [maxApiLatencyMs, setMaxApiLatencyMs] = useState(3000);
  const [simulateRegression, setSimulateRegression] = useState(false);
  const [simulateFix, setSimulateFix] = useState(false);
  const [variablesText, setVariablesText] = useState('{}');
  const [customScriptText, setCustomScriptText] = useState('');

  useEffect(() => {
    if (automationBaseData && !baseInit) {
      const b = automationBaseData.resolved_base || automationBaseData.automation_base_override || automationBaseData.automation_base || {};
      setTargetMode(b.targetMode || 'auto');
      setBaseUrl(b.baseUrl || '');
      setExpectedHttpStatus(Number(b.expectedHttpStatus ?? 200));
      setMaxApiLatencyMs(Number(b.maxApiLatencyMs ?? 3000));
      setSimulateRegression(Boolean(b.simulateRegression));
      setSimulateFix(Boolean(b.simulateFix));
      setVariablesText(JSON.stringify(b.variables || {}, null, 2));
      setCustomScriptText(b.customScript || automationBaseData.script_content || '');
      setBaseInit(true);
    }
  }, [automationBaseData, baseInit]);

  const rerunWithBase = useMutation({
    mutationFn: async (persist: boolean) => {
      let parsedVars: Record<string, string> = {};
      try {
        parsedVars = JSON.parse(variablesText || '{}') as Record<string, string>;
      } catch {
        throw new Error('JSON de variáveis inválido');
      }
      const override: AutomationBaseConfig = {
        targetMode,
        baseUrl: baseUrl.trim() || undefined,
        expectedHttpStatus: Number(expectedHttpStatus) || 200,
        maxApiLatencyMs: Number(maxApiLatencyMs) || 3000,
        simulateRegression,
        simulateFix,
        variables: parsedVars,
        customScript: customScriptText.trim() || undefined,
      };
      return execEngineApi.rerunExecution(execId, {
        automation_base_override: override,
        scriptContent: customScriptText.trim() || undefined,
        persist_to_case: persist,
      });
    },
    onSuccess: (res, persist) => {
      toast.success(persist ? 'Base salva no caso e re-execução iniciada' : 'Variação iniciada');
      if (res.data?.execution?.id) onRerunCreated(res.data.execution.id);
    },
    onError: (err) => toast.error(extractApiError(err, 'Erro ao re-executar com base')),
  });

  const effectiveScript =
    script ||
    (automationBaseData?.script_content
      ? { content: automationBaseData.script_content, filename: 'automation-base.spec.mjs', type: 'script' }
      : null);
  const content = effectiveScript?.content || '';
  const isDirty = codeDraft !== null && codeDraft !== content;

  return (
    <div className="space-y-4">
      <section aria-label="Base de Automação e Variáveis" className="card p-4 space-y-3">
        <div className="oc-toolbar">
          <div className="flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[var(--primary)]" />
            <h3 className="text-sm font-semibold text-[var(--text)]">Base de Automação (Re-execução / Variação)</h3>
            {isLoadingBase && <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--text-muted)]" />}
          </div>
          {canWrite && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={rerunWithBase.isPending}
                onClick={() => rerunWithBase.mutate(false)}
                className="btn-secondary min-h-8 py-1 px-3 text-xs"
              >
                <Zap className="w-3.5 h-3.5 text-[var(--primary)]" /> Executar Variação
              </button>
              <button
                type="button"
                disabled={rerunWithBase.isPending}
                onClick={() => rerunWithBase.mutate(true)}
                className="btn-primary min-h-8 py-1 px-3 text-xs"
              >
                {rerunWithBase.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Salvar na Base &amp; Re-executar
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block text-xs text-[var(--text-muted)]">
            Modo de Alvo
            <select
              className="input mt-1 text-xs"
              value={targetMode}
              onChange={(e) => setTargetMode(e.target.value as NonNullable<AutomationBaseConfig['targetMode']>)}
            >
              <option value="auto">Automático</option>
              <option value="sandbox">Sandbox</option>
              <option value="live">Ambiente real</option>
              <option value="ephemeral">Container efêmero</option>
            </select>
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            URL Base
            <input className="input mt-1 font-mono text-xs" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} placeholder="https://..." />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            HTTP Esperado
            <input type="number" className="input mt-1 font-mono text-xs" value={expectedHttpStatus} onChange={(e) => setExpectedHttpStatus(Number(e.target.value) || 200)} />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            Latência Máx. API (ms)
            <input type="number" className="input mt-1 font-mono text-xs" value={maxApiLatencyMs} onChange={(e) => setMaxApiLatencyMs(Number(e.target.value) || 3000)} />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={simulateRegression} onChange={(e) => setSimulateRegression(e.target.checked)} />
            <span>Simular regressão controlada</span>
          </label>
          <label className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)]/60 px-3 py-2 text-xs text-[var(--text)] cursor-pointer">
            <input type="checkbox" checked={simulateFix} onChange={(e) => setSimulateFix(e.target.checked)} />
            <span>Simular correção de fluxo</span>
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          <label className="block text-xs text-[var(--text-muted)]">
            Variáveis JSON
            <textarea rows={4} className="input mt-1 font-mono text-xs" value={variablesText} onChange={(e) => setVariablesText(e.target.value)} spellCheck={false} />
          </label>
          <label className="block text-xs text-[var(--text-muted)]">
            Script / Override Playwright
            <textarea rows={4} className="input mt-1 font-mono text-xs" value={customScriptText} onChange={(e) => setCustomScriptText(e.target.value)} spellCheck={false} placeholder="// Script customizado opcional..." />
          </label>
        </div>
      </section>

      {!effectiveScript ? (
        <div className="card p-8 text-center">
          <FileText className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2 opacity-50" />
          <p className="text-[var(--text)] font-medium text-sm">Nenhum stream de script ativo</p>
          <p className="text-xs text-[var(--text-muted)] mt-1">
            {isActive ? 'Aguardando conexão com o agente…' : 'Use o editor de Base de Automação acima para re-executar ou personalizar o script.'}
          </p>
        </div>
      ) : effectiveScript.type === 'test_case' ? (
        <div className="card p-6 text-center">
          <Terminal className="w-8 h-8 text-[var(--text-muted)] mx-auto mb-2" />
          <p className="text-[var(--text)] text-sm">Este teste usa passos configurados no editor e a Base de Automação acima.</p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="oc-toolbar">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-[var(--text-muted)]" />
              <span className="text-sm font-medium truncate text-[var(--text)]">{effectiveScript.filename || 'test.spec.js'}</span>
              {currentStepName && isActive && (
                <span className="text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-400 border border-amber-500/25 truncate max-w-[220px]">
                  {currentStepName}
                </span>
              )}
            </div>
            {canWrite && script && (
              <div className="flex items-center gap-2">
                <div className="relative">
                  <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setShowSnippets((v) => !v)}>
                    <Plus className="w-3 h-3" /> Inserir
                  </button>
                  {showSnippets && (
                    <div className="absolute right-0 top-full mt-1 z-30 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] shadow-xl py-1 w-52">
                      {CODE_SNIPPETS.map((s) => {
                        const Icon = s.icon;
                        return (
                          <button
                            key={s.label}
                            type="button"
                            className="w-full text-left flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-[var(--surface-2)] text-[var(--text)]"
                            onClick={() => {
                              setCodeDraft((codeDraft ?? content) + '\n' + s.code);
                              setShowSnippets(false);
                            }}
                          >
                            <Icon className="w-3.5 h-3.5 text-[var(--primary)]" />
                            {s.label}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
                {isDirty && (
                  <>
                    <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setCodeDraft(null)}>
                      Descartar
                    </button>
                    <button
                      type="button"
                      className="btn-primary min-h-8 py-1 text-xs"
                      disabled={patchStatus === 'sending'}
                      onClick={() => {
                        if (!socketRef.current || codeDraft === null) return;
                        socketRef.current.emit('exec:code_patch', { execId, content: codeDraft });
                        onPatchSent();
                      }}
                    >
                      <Send className="w-3 h-3" />
                      {patchStatus === 'sending' ? 'Enviando…' : patchStatus === 'ok' ? 'Aplicado' : 'Aplicar'}
                    </button>
                  </>
                )}
                {!isDirty && codeDraft === null && (
                  <button type="button" className="btn-secondary min-h-8 py-1 text-xs" onClick={() => setCodeDraft(content)}>
                    <Pencil className="w-3 h-3" /> Editar
                  </button>
                )}
              </div>
            )}
          </div>

          {isActive && !isExecPaused && script && (
            <div className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs bg-amber-500/10 border border-amber-500/25 text-[var(--warning)]">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>Pause a execução antes de aplicar patches ao vivo.</span>
            </div>
          )}

          {codeDraft === null ? (
            <pre className="rounded-lg border border-[var(--border)] bg-[#050505] p-4 font-mono text-xs text-emerald-300 overflow-auto max-h-[500px]">
              {content}
            </pre>
          ) : (
            <textarea
              className="w-full h-[500px] rounded-lg border border-[var(--border)] bg-[#050505] p-4 font-mono text-xs text-emerald-300 outline-none"
              value={codeDraft}
              onChange={(e) => setCodeDraft(e.target.value)}
              spellCheck={false}
            />
          )}
        </div>
      )}
    </div>
  );
}
