import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  Box,
  Cpu,
  Globe,
  Loader2,
  Play,
  RotateCcw,
  Save,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { useToast } from '../../components/Toast';
import { api } from '../../lib/api';
import { execEngineApi, type AutomationBaseConfig } from './api';

export interface RerunModalProps {
  open: boolean;
  onClose: () => void;
  executionId?: string | null;
  testCaseId?: string | null;
  title?: string;
  defaultTitle?: string;
  onSuccessExecution?: (newExecId: string) => void;
}

export default function RerunWithBaseModal({
  open,
  onClose,
  executionId,
  testCaseId,
  title,
  defaultTitle,
  onSuccessExecution,
}: RerunModalProps) {
  const modalTitle = title || defaultTitle;
  const navigate = useNavigate();
  const toast = useToast();

  const [executionMode, setExecutionMode] = useState<'standard' | 'ephemeral'>('standard');
  const [templateId, setTemplateId] = useState('');
  const [ephemeralImage, setEphemeralImage] = useState('gostate-agent:local');
  const [ephemeralMemoryMb, setEphemeralMemoryMb] = useState(1024);
  const [ephemeralTtlSec, setEphemeralTtlSec] = useState(300);

  const [targetMode, setTargetMode] = useState<'auto' | 'sandbox' | 'live' | 'ephemeral'>('auto');
  const [baseUrl, setBaseUrl] = useState('');
  const [liveUrl, setLiveUrl] = useState('');
  const [expectedHttpStatus, setExpectedHttpStatus] = useState<number>(200);
  const [maxApiLatencyMs, setMaxApiLatencyMs] = useState<number>(3000);
  const [simulateRegression, setSimulateRegression] = useState(false);
  const [simulateFix, setSimulateFix] = useState(false);
  const [variablesText, setVariablesText] = useState('{}');
  const [customScript, setCustomScript] = useState('');
  const [browsers, setBrowsers] = useState<string>('chromium');
  const [videoEnabled, setVideoEnabled] = useState(true);
  const [screenshotEnabled, setScreenshotEnabled] = useState(true);
  const [initialized, setInitialized] = useState(false);

  const baseQuery = useQuery({
    queryKey: ['automation-base', executionId || testCaseId],
    queryFn: async () => {
      if (executionId) {
        return (await execEngineApi.getExecutionAutomationBase(executionId)).data;
      }
      if (testCaseId) {
        const res = (await execEngineApi.getTestCaseAutomationBase(testCaseId)).data;
        return {
          automation_base: res.automation_base,
          automation_base_override: null as AutomationBaseConfig | null,
          resolved_base: res.automation_base,
          script_content: res.generated_script || null,
          execution_mode: 'standard',
          test_case_id: testCaseId,
        };
      }
      return {
        automation_base: {} as AutomationBaseConfig,
        automation_base_override: null as AutomationBaseConfig | null,
        resolved_base: {} as AutomationBaseConfig,
        script_content: null as string | null,
        execution_mode: 'standard',
      };
    },
    enabled: open && Boolean(executionId || testCaseId),
  });

  const templatesQuery = useQuery({
    queryKey: ['ephemeral-templates-select'],
    queryFn: async () => (await api.get<{ templates: any[] }>('/api/containers/templates')).data.templates || [],
    enabled: open && executionMode === 'ephemeral',
    retry: false,
  });

  useEffect(() => {
    if (!open) {
      setInitialized(false);
      return;
    }
    if (baseQuery.data && !initialized) {
      const b = baseQuery.data.resolved_base || baseQuery.data.automation_base_override || baseQuery.data.automation_base || {};
      setTargetMode((b.targetMode as any) || 'auto');
      setBaseUrl(b.baseUrl || '');
      setLiveUrl(b.liveUrl || '');
      setExpectedHttpStatus(Number(b.expectedHttpStatus ?? 200));
      setMaxApiLatencyMs(Number(b.maxApiLatencyMs ?? 3000));
      setSimulateRegression(Boolean(b.simulateRegression));
      setSimulateFix(Boolean(b.simulateFix));
      setVariablesText(JSON.stringify(b.variables || {}, null, 2));
      setCustomScript(b.customScript || baseQuery.data.script_content || '');
      if (baseQuery.data.execution_mode === 'ephemeral') setExecutionMode('ephemeral');
      setInitialized(true);
    }
  }, [open, baseQuery.data, initialized]);

  const buildBasePayload = (): AutomationBaseConfig => {
    let parsedVars: Record<string, string> = {};
    try {
      const candidate = JSON.parse(variablesText || '{}');
      if (candidate && typeof candidate === 'object') parsedVars = candidate;
    } catch {
      throw new Error('JSON de variáveis inválido. Corrija antes de executar.');
    }

    return {
      ...(baseQuery.data?.automation_base || {}),
      targetMode,
      baseUrl: baseUrl.trim() || undefined,
      liveUrl: liveUrl.trim() || undefined,
      expectedHttpStatus: Number(expectedHttpStatus) || 200,
      maxApiLatencyMs: Number(maxApiLatencyMs) || 3000,
      simulateRegression,
      simulateFix,
      variables: parsedVars,
      customScript: customScript.trim() || undefined,
    };
  };

  const runMutation = useMutation({
    mutationFn: async (persistToCase: boolean) => {
      const nextBase = buildBasePayload();
      const ephemeralCfg =
        executionMode === 'ephemeral'
          ? {
              ...(templateId ? { template_id: templateId } : {}),
              base_image: ephemeralImage.trim() || 'gostate-agent:local',
              memory_mb: ephemeralMemoryMb,
              ttl_seconds: ephemeralTtlSec,
            }
          : undefined;

      if (executionId) {
        return (
          await execEngineApi.rerunExecution(executionId, {
            automation_base_override: nextBase,
            scriptContent: customScript.trim() || undefined,
            persist_to_case: persistToCase,
            execution_mode: executionMode,
            ephemeral_config: ephemeralCfg,
            browsers: [browsers],
            video_enabled: videoEnabled,
            screenshot_enabled: screenshotEnabled,
          })
        ).data;
      }

      if (testCaseId) {
        if (persistToCase) {
          await execEngineApi.updateTestCaseAutomationBase(testCaseId, { automation_base: nextBase });
        }
        const res = await api.post<{ execution: any }>('/api/executions', {
          test_case_id: testCaseId,
          automation_base_override: nextBase,
          scriptContent: customScript.trim() || undefined,
          execution_mode: executionMode,
          ephemeral_config: ephemeralCfg,
          browsers: [browsers],
          video_enabled: videoEnabled,
          screenshot_enabled: screenshotEnabled,
          timeout: 60000,
        });
        return res.data;
      }

      throw new Error('Nenhuma execução ou caso de teste selecionado.');
    },
    onSuccess: (res, persistToCase) => {
      const newId = res?.execution?.id;
      toast.success(
        persistToCase
          ? 'Base do caso atualizada e nova execução disparada!'
          : executionMode === 'ephemeral'
            ? 'Container efêmero provisionado para execução isolada!'
            : 'Variação disparada em nova execução!'
      );
      onClose();
      if (newId) {
        if (onSuccessExecution) onSuccessExecution(newId);
        else navigate(`/executions/${newId}`);
      }
    },
    onError: (err: any) => {
      toast.error(err?.response?.data?.error || err?.message || 'Erro ao re-executar');
    },
  });

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Alterar base da automação e re-executar"
        className="card w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Sliders className="w-4 h-4 text-[var(--primary)] shrink-0" />
              <h2 className="text-base font-bold text-[var(--text)] truncate">
                Alterar Base da Automação & Re-executar
              </h2>
            </div>
            {modalTitle && <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">{modalTitle}</p>}
          </div>
          <button type="button" onClick={onClose} className="btn-ghost p-1.5" aria-label="Fechar">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {baseQuery.isPending ? (
            <div className="flex items-center justify-center gap-2 py-10 text-sm text-[var(--text-muted)]">
              <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" />
              <span>Carregando base de automação…</span>
            </div>
          ) : (
            <>
              {/* Execution Mode: Standard vs Ephemeral Self-Destructing Container */}
              <div className="space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5" /> Modo de Execução
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setExecutionMode('standard')}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      executionMode === 'standard'
                        ? 'border-[var(--primary)] bg-[var(--primary)]/12'
                        : 'border-[var(--border)] bg-[var(--surface-2)]'
                    }`}
                  >
                    <p className="text-xs font-semibold text-[var(--text)]">Agente Padrão (Pool)</p>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Usa os slots livres dos agentes já conectados.
                    </p>
                  </button>

                  <button
                    type="button"
                    onClick={() => setExecutionMode('ephemeral')}
                    className={`rounded-xl border p-3 text-left transition-colors cursor-pointer ${
                      executionMode === 'ephemeral'
                        ? 'border-[var(--primary)] bg-[var(--primary)]/12'
                        : 'border-[var(--border)] bg-[var(--surface-2)]'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <Box className="w-3.5 h-3.5 text-[var(--primary)]" />
                      <p className="text-xs font-semibold text-[var(--text)]">Container Efêmero (Auto-Destrutivo)</p>
                    </div>
                    <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                      Sobe container Docker isolado, executa 1x e destrói ao terminar.
                    </p>
                  </button>
                </div>

                {executionMode === 'ephemeral' && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3">
                    <label className="block text-xs text-[var(--text-muted)]">
                      Template (opcional)
                      <select
                        className="input mt-1 text-xs"
                        value={templateId}
                        onChange={(e) => {
                          const id = e.target.value;
                          setTemplateId(id);
                          const tpl = (templatesQuery.data || []).find((t: any) => t.id === id);
                          if (tpl) {
                            setEphemeralImage(tpl.base_image || 'gostate-agent:local');
                            setEphemeralMemoryMb(Number(tpl.memory_mb || 1024));
                            setEphemeralTtlSec(Number(tpl.ttl_seconds || 300));
                          }
                        }}
                      >
                        <option value="">Personalizado</option>
                        {(templatesQuery.data || []).map((t: any) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs text-[var(--text-muted)]">
                      Imagem Docker
                      <input
                        className="input mt-1 font-mono text-xs"
                        value={ephemeralImage}
                        onChange={(e) => setEphemeralImage(e.target.value)}
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <label className="block text-xs text-[var(--text-muted)]">
                        RAM (MB)
                        <input
                          type="number"
                          min={256}
                          max={8192}
                          className="input mt-1 font-mono text-xs"
                          value={ephemeralMemoryMb}
                          onChange={(e) => setEphemeralMemoryMb(Number(e.target.value) || 1024)}
                        />
                      </label>
                      <label className="block text-xs text-[var(--text-muted)]">
                        TTL (s)
                        <input
                          type="number"
                          min={30}
                          max={3600}
                          className="input mt-1 font-mono text-xs"
                          value={ephemeralTtlSec}
                          onChange={(e) => setEphemeralTtlSec(Number(e.target.value) || 300)}
                        />
                      </label>
                    </div>
                    <label className="sm:col-span-3 flex items-center justify-between gap-2 rounded-lg border border-cyan-500/30 bg-cyan-500/8 px-3 py-2 text-xs text-[var(--text)] cursor-pointer">
                      <span>
                        <strong className="font-semibold">Gravar Vídeo (.webm)</strong> — consolida vídeo + screenshots antes de auto-destruir o container.
                      </span>
                      <input
                        type="checkbox"
                        checked={videoEnabled}
                        onChange={(e) => setVideoEnabled(e.target.checked)}
                      />
                    </label>
                  </div>
                )}
              </div>

              {/* Target & Parameters */}
              <div className="space-y-3 border-t border-[var(--border)] pt-4">
                <span className="text-xs font-bold uppercase tracking-wider text-[var(--primary)] flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5" /> Parâmetros do Cenário & Simulação
                </span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="block text-xs text-[var(--text-muted)]">
                    Modo de Alvo (`targetMode`)
                    <select
                      className="input mt-1 text-xs"
                      value={targetMode}
                      onChange={(e) => setTargetMode(e.target.value as any)}
                    >
                      <option value="auto">Auto (Sandbox / Fixture)</option>
                      <option value="sandbox">Sandbox Determinístico</option>
                      <option value="live">Ambiente Live</option>
                      <option value="ephemeral">Efêmero</option>
                    </select>
                  </label>

                  <label className="block text-xs text-[var(--text-muted)]">
                    Status HTTP Esperado
                    <input
                      type="number"
                      min={100}
                      max={599}
                      className="input mt-1 font-mono text-xs"
                      value={expectedHttpStatus}
                      onChange={(e) => setExpectedHttpStatus(Number(e.target.value) || 200)}
                    />
                  </label>

                  <label className="block text-xs text-[var(--text-muted)]">
                    SLA Latência API (ms)
                    <input
                      type="number"
                      min={50}
                      max={60000}
                      className="input mt-1 font-mono text-xs"
                      value={maxApiLatencyMs}
                      onChange={(e) => setMaxApiLatencyMs(Number(e.target.value) || 3000)}
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block text-xs text-[var(--text-muted)]">
                    URL Base (Sandbox / Fixture)
                    <input
                      className="input mt-1 font-mono text-xs"
                      value={baseUrl}
                      onChange={(e) => setBaseUrl(e.target.value)}
                      placeholder="http://backend:4000/api/qa-fixtures/qa-scenario/..."
                    />
                  </label>
                  <label className="block text-xs text-[var(--text-muted)]">
                    URL Live (Opcional)
                    <input
                      className="input mt-1 font-mono text-xs"
                      value={liveUrl}
                      onChange={(e) => setLiveUrl(e.target.value)}
                      placeholder="http://host.docker.internal:4200"
                    />
                  </label>
                </div>

                {/* Simulation Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={simulateRegression}
                      onChange={(e) => {
                        setSimulateRegression(e.target.checked);
                        if (e.target.checked) setSimulateFix(false);
                      }}
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-[var(--text)] block">Simular Regressão</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Força falha HTTP/UI para validar detecção de regressão no Chromium.
                      </span>
                    </div>
                  </label>

                  <label className="flex items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={simulateFix}
                      onChange={(e) => {
                        setSimulateFix(e.target.checked);
                        if (e.target.checked) setSimulateRegression(false);
                      }}
                      className="mt-0.5"
                    />
                    <div>
                      <span className="text-xs font-semibold text-[var(--text)] block">Simular Correção (Fix)</span>
                      <span className="text-[11px] text-[var(--text-muted)]">
                        Aplica correção ao cenário para obter aprovação alternativa real.
                      </span>
                    </div>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-center">
                  <label className="block text-xs text-[var(--text-muted)]">
                    Browser
                    <select className="input mt-1 text-xs" value={browsers} onChange={(e) => setBrowsers(e.target.value)}>
                      <option value="chromium">Chromium</option>
                      <option value="firefox">Firefox</option>
                      <option value="webkit">WebKit</option>
                    </select>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--text)] pt-4 cursor-pointer">
                    <input type="checkbox" checked={screenshotEnabled} onChange={(e) => setScreenshotEnabled(e.target.checked)} />
                    Screenshots
                  </label>
                  <label className="flex items-center gap-2 text-xs text-[var(--text)] pt-4 cursor-pointer">
                    <input type="checkbox" checked={videoEnabled} onChange={(e) => setVideoEnabled(e.target.checked)} />
                    Vídeo
                  </label>
                </div>

                <label className="block text-xs text-[var(--text-muted)]">
                  Variáveis JSON (`variables`)
                  <textarea
                    rows={3}
                    className="input mt-1 font-mono text-xs"
                    value={variablesText}
                    onChange={(e) => setVariablesText(e.target.value)}
                    spellCheck={false}
                  />
                </label>

                <label className="block text-xs text-[var(--text-muted)]">
                  Script Playwright Customizado (`customScript`, opcional)
                  <textarea
                    rows={6}
                    className="input mt-1 font-mono text-xs"
                    placeholder="const { test, expect } = require('@playwright/test'); ..."
                    value={customScript}
                    onChange={(e) => setCustomScript(e.target.value)}
                    spellCheck={false}
                  />
                </label>
              </div>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border)] px-5 py-3.5 bg-[var(--surface-2)]/40">
          <button type="button" className="btn-secondary text-xs" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => runMutation.mutate(false)}
            className="btn-secondary text-xs border-[var(--primary)]/50 text-[var(--primary)]"
          >
            {runMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>Executar Variação (Resultado Alternativo)</span>
          </button>
          <button
            type="button"
            disabled={runMutation.isPending}
            onClick={() => runMutation.mutate(true)}
            className="btn-primary text-xs"
          >
            {runMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>Salvar na Base do Caso & Re-executar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
