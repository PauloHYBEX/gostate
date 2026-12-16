import { useEffect, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Sliders,
  FolderSync,
  Trash2,
  Loader2,
  Save,
  AlertTriangle,
  CheckCircle2,
  Calendar,
  HardDrive,
  FileImage,
  Film,
  FileText,
  ExternalLink,
  Search,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  KeyRound,
  Eye,
  EyeOff,
  PlugZap,
  ShieldAlert,
} from 'lucide-react';
import {
  adminApi,
  qaHubApi,
  qaAuthoringApi,
  AdminSettings,
  ArtifactItem,
  API_BASE,
  LoadBalancingStrategy,
  AiProvider,
  AiConfigTestResult,
} from '../api';
import { useThrottledQueryInvalidation } from '../lib/socket';
import { ToastBanner, ToastState } from '../components/Toast';

const AI_PROVIDERS: {
  id: AiProvider;
  label: string;
  defaultModel: string;
  defaultBaseUrl: string;
}[] = [
  {
    id: 'local-heuristic',
    label: 'Heurística Local (Determinística)',
    defaultModel: 'deterministic-v1',
    defaultBaseUrl: '',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    defaultBaseUrl: 'https://api.openai.com/v1',
  },
  {
    id: 'gemini',
    label: 'Google Gemini',
    defaultModel: 'gemini-2.0-flash',
    defaultBaseUrl: 'https://generativelanguage.googleapis.com/v1beta',
  },
  {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-3-5-sonnet-latest',
    defaultBaseUrl: 'https://api.anthropic.com/v1',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local / Privado)',
    defaultModel: 'llama3.1',
    defaultBaseUrl: 'http://localhost:11434',
  },
];

function formatBytes(b: number | undefined | null) {
  const bytes = Number(b || 0);
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDate(d: string | null | undefined) {
  if (!d) return '—';
  const normalized = d.includes('T') ? d : d.replace(' ', 'T') + 'Z';
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(normalized));
  } catch {
    return d;
  }
}

const ARTIFACT_PAGE_SIZE = 15;

export default function ArtifactsPage() {
  const qc = useQueryClient();
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 4000);
  };

  // Global Platform Settings
  const {
    data: settingsRes,
    isLoading: settingsLoading,
    isError: settingsError,
    refetch: refetchSettings,
  } = useQuery({
    queryKey: ['admin-settings'],
    queryFn: () => adminApi.getSettings(),
  });

  const [form, setForm] = useState<AdminSettings>({
    max_global_parallel: 6,
    artifact_retention_days: 30,
    default_timeout_ms: 60000,
    qa_workspace_path: '',
    auto_sync_qa: true,
    load_balancing_strategy: 'weighted_least_loaded',
  });

  useEffect(() => {
    const s = settingsRes?.data?.settings;
    if (s) {
      setForm({
        max_global_parallel: Number(s.max_global_parallel ?? 6),
        artifact_retention_days: Number(s.artifact_retention_days ?? 30),
        default_timeout_ms: Number(s.default_timeout_ms ?? 60000),
        qa_workspace_path: s.qa_workspace_path || '',
        auto_sync_qa: Boolean(s.auto_sync_qa),
        load_balancing_strategy: (s.load_balancing_strategy as LoadBalancingStrategy) || 'weighted_least_loaded',
      });
    }
  }, [settingsRes]);

  const saveSettings = useMutation({
    mutationFn: () => adminApi.updateSettings(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Configurações globais salvas com sucesso.');
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao salvar configurações.', 'error');
    },
  });

  // Configurable AI Validation
  const {
    data: aiConfigRes,
    isLoading: aiConfigLoading,
    refetch: refetchAiConfig,
  } = useQuery({
    queryKey: ['admin-ai-config'],
    queryFn: () => qaAuthoringApi.getAiConfig(),
  });

  const [aiEnabled, setAiEnabled] = useState(false);
  const [aiProvider, setAiProvider] = useState<AiProvider>('local-heuristic');
  const [aiModel, setAiModel] = useState('deterministic-v1');
  const [aiBaseUrl, setAiBaseUrl] = useState('');
  const [aiTemperature, setAiTemperature] = useState(0.2);
  const [aiApiKey, setAiApiKey] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);
  const [aiTestResult, setAiTestResult] = useState<AiConfigTestResult | null>(null);

  const savedAiConfig = aiConfigRes?.data?.config;

  useEffect(() => {
    if (!savedAiConfig) return;
    setAiEnabled(Boolean(savedAiConfig.enabled));
    setAiProvider(savedAiConfig.provider || 'local-heuristic');
    setAiModel(savedAiConfig.model || '');
    setAiBaseUrl(savedAiConfig.baseUrl || '');
    setAiTemperature(Number(savedAiConfig.temperature ?? 0.2));
  }, [savedAiConfig]);

  const handleAiProviderChange = (next: AiProvider) => {
    setAiProvider(next);
    setAiTestResult(null);
    const meta = AI_PROVIDERS.find((p) => p.id === next);
    if (meta) {
      setAiModel(meta.defaultModel);
      setAiBaseUrl(meta.defaultBaseUrl);
    }
  };

  const saveAiConfig = useMutation({
    mutationFn: () =>
      qaAuthoringApi.updateAiConfig({
        enabled: aiEnabled,
        provider: aiProvider,
        model: aiModel.trim(),
        baseUrl: aiBaseUrl.trim(),
        temperature: aiTemperature,
        ...(aiApiKey.trim() ? { apiKey: aiApiKey.trim() } : {}),
      }),
    onSuccess: () => {
      setAiApiKey('');
      qc.invalidateQueries({ queryKey: ['admin-ai-config'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Configuração de validação com IA salva.');
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao salvar configuração de IA.', 'error');
    },
  });

  const clearAiKey = useMutation({
    mutationFn: () => qaAuthoringApi.updateAiConfig({ clearApiKey: true }),
    onSuccess: () => {
      setAiApiKey('');
      setAiTestResult(null);
      qc.invalidateQueries({ queryKey: ['admin-ai-config'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Chave de API removida com segurança.', 'info');
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao remover chave.', 'error');
    },
  });

  const testAiConfig = useMutation({
    mutationFn: () =>
      qaAuthoringApi.testAiConfig({
        provider: aiProvider,
        model: aiModel.trim() || undefined,
        baseUrl: aiBaseUrl.trim() || undefined,
        temperature: aiTemperature,
        ...(aiApiKey.trim() ? { apiKey: aiApiKey.trim() } : {}),
      }),
    onSuccess: (res) => {
      setAiTestResult(res.data);
      notify(
        res.data.ok
          ? `Conexão validada (${res.data.latencyMs} ms).`
          : res.data.message || 'Falha no teste de conexão.',
        res.data.ok ? 'success' : 'error'
      );
    },
    onError: (err: any) => {
      const msg = err?.response?.data?.error || 'Falha ao testar provedor de IA.';
      setAiTestResult({
        ok: false,
        provider: aiProvider,
        model: aiModel,
        latencyMs: 0,
        message: msg,
      });
      notify(msg, 'error');
    },
  });

  // QA Hub Sync & Overview
  const { data: overviewRes } = useQuery({
    queryKey: ['admin-overview'],
    queryFn: () => adminApi.getOverview(),
  });

  const syncQa = useMutation({
    mutationFn: () => qaHubApi.sync(form.qa_workspace_path.trim() || undefined),
    onSuccess: (res) => {
      const d = res.data;
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(
        `Sincronização concluída: ${d.specs} specs, ${d.sprints} sprints, ${d.runs} runs, ${d.evidences} evidências.`
      );
    },
    onError: (err: any) => {
      notify(err?.response?.data?.error || 'Erro ao sincronizar QA Workspace.', 'error');
    },
  });

  // Artifact cleanup
  const today = new Date().toISOString().slice(0, 10);
  const [cleanFrom, setCleanFrom] = useState('');
  const [cleanTo, setCleanTo] = useState(today);
  const [confirmCleanup, setConfirmCleanup] = useState(false);

  const cleanup = useMutation({
    mutationFn: () =>
      adminApi.cleanupArtifacts({
        from: cleanFrom || undefined,
        to: cleanTo || undefined,
      }),
    onSuccess: (res) => {
      const { deleted_records, deleted_files } = res.data;
      setConfirmCleanup(false);
      qc.invalidateQueries({ queryKey: ['admin-artifacts'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify(`${deleted_records} registro(s) e ${deleted_files} arquivo(s) removidos.`, 'info');
    },
    onError: (err: any) => {
      setConfirmCleanup(false);
      notify(err?.response?.data?.error || 'Erro ao limpar artefatos.', 'error');
    },
  });

  // Artifacts Inventory
  const [typeFilter, setTypeFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);

  const { data: artifactsRes, isLoading: artifactsLoading } = useQuery({
    queryKey: ['admin-artifacts', typeFilter, page],
    queryFn: () =>
      adminApi.listArtifacts({
        type: typeFilter || undefined,
        limit: ARTIFACT_PAGE_SIZE,
        offset: page * ARTIFACT_PAGE_SIZE,
      }),
  });

  useThrottledQueryInvalidation(
    ['batch:update', 'exec:finished'],
    [['admin-artifacts'], ['admin-overview']],
    800
  );

  const artifacts: ArtifactItem[] = artifactsRes?.data?.artifacts || [];
  const totalArtifacts: number = artifactsRes?.data?.total ?? artifacts.length;
  const totalBytes: number =
    artifactsRes?.data?.total_size_bytes ??
    artifacts.reduce((acc, a) => acc + (a.size_bytes || 0), 0);

  const visibleArtifacts = search.trim()
    ? artifacts.filter(
        (a) =>
          a.filename?.toLowerCase().includes(search.trim().toLowerCase()) ||
          a.execution_id?.toLowerCase().includes(search.trim().toLowerCase())
      )
    : artifacts;

  const totalPages = Math.max(1, Math.ceil(totalArtifacts / ARTIFACT_PAGE_SIZE));
  const qaHub = overviewRes?.data?.qa_hub;
  const cacheHitRate = Number(overviewRes?.data?.cache?.hit_rate ?? 0);

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Operações da Plataforma · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Sliders className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>Configurações, IA & Artefatos</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Calibre limites globais de execução, provedor de validação por IA, sincronização QA e retenção em disco.
          </p>
        </div>
      </header>

      {/* Settings & QA Sync Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <form
          className="oc-pane overflow-hidden lg:col-span-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveSettings.mutate();
          }}
        >
          <div className="oc-pane-head">
            <span>[01] PARÂMETROS GLOBAIS DO MOTOR</span>
            <button
              type="submit"
              className="btn-primary !min-h-7 !px-3 text-[11px]"
              disabled={settingsLoading || saveSettings.isPending}
            >
              {saveSettings.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>Salvar configurações</span>
            </button>
          </div>

          <div className="p-5">
            {settingsLoading ? (
              <div className="flex items-center gap-2 py-8 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>CARREGANDO CONFIGURAÇÕES...</span>
              </div>
            ) : settingsError ? (
              <div
                role="alert"
                className="card-muted flex items-center justify-between p-4 text-xs"
                style={{ color: 'var(--brand)' }}
              >
                <span>Erro ao carregar configurações globais.</span>
                <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetchSettings()}>
                  Recarregar
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="cfg-max-parallel" className="field-label mb-1">
                    Paralelismo global máximo
                  </label>
                  <p className="field-hint mb-1.5">Limite total de testes simultâneos somando todos os lotes.</p>
                  <input
                    id="cfg-max-parallel"
                    type="number"
                    min={1}
                    max={50}
                    className="input font-mono tabular-nums"
                    value={form.max_global_parallel}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, max_global_parallel: Math.max(1, Number(e.target.value) || 1) }))
                    }
                  />
                </div>

                <div>
                  <label htmlFor="cfg-retention" className="field-label mb-1">
                    Retenção de artefatos (dias)
                  </label>
                  <p className="field-hint mb-1.5">Prazo padrão de guarda antes da limpeza automática.</p>
                  <input
                    id="cfg-retention"
                    type="number"
                    min={1}
                    max={365}
                    className="input font-mono tabular-nums"
                    value={form.artifact_retention_days}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, artifact_retention_days: Math.max(1, Number(e.target.value) || 1) }))
                    }
                  />
                </div>

                <div>
                  <label htmlFor="cfg-timeout" className="field-label mb-1">
                    Timeout padrão (ms)
                  </label>
                  <p className="field-hint mb-1.5">Tempo limite por execução quando não especificado no caso.</p>
                  <input
                    id="cfg-timeout"
                    type="number"
                    min={5000}
                    step={1000}
                    max={600000}
                    className="input font-mono tabular-nums"
                    value={form.default_timeout_ms}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, default_timeout_ms: Math.max(5000, Number(e.target.value) || 5000) }))
                    }
                  />
                </div>

                <div className="flex flex-col justify-end">
                  <label
                    htmlFor="cfg-auto-sync"
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2.5"
                    style={{
                      borderColor: form.auto_sync_qa ? 'var(--brand)' : 'var(--hair)',
                      background: 'var(--deep)',
                    }}
                  >
                    <div>
                      <span className="block font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                        Auto-sync QA na inicialização
                      </span>
                      <span className="block text-xs" style={{ color: 'var(--muted-2)' }}>
                        Sincroniza <code className="font-mono">qa-playwright</code> no boot
                      </span>
                    </div>
                    <input
                      id="cfg-auto-sync"
                      type="checkbox"
                      checked={form.auto_sync_qa}
                      onChange={(e) => setForm((p) => ({ ...p, auto_sync_qa: e.target.checked }))}
                      className="h-4 w-4 accent-[var(--brand-2)]"
                    />
                  </label>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cfg-lb-strategy" className="field-label mb-1">
                    Estratégia de Balanceamento da Frota
                  </label>
                  <p className="field-hint mb-1.5">
                    Define como o dispatcher escolhe o próximo agente online quando há múltiplos nós disponíveis.
                  </p>
                  <select
                    id="cfg-lb-strategy"
                    className="input"
                    value={form.load_balancing_strategy}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        load_balancing_strategy: e.target.value as LoadBalancingStrategy,
                      }))
                    }
                  >
                    <option value="weighted_least_loaded">
                      Menor carga ponderada (weighted_least_loaded) — menor razão slots ativos / capacidade
                    </option>
                    <option value="round_robin">
                      Rodízio sequencial (round_robin) — alterna uniformemente entre os nós elegíveis
                    </option>
                    <option value="resource_aware">
                      Sensível a CPU e RAM (resource_aware) — evita nós sobrecarregados com circuit-breaker
                    </option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label htmlFor="cfg-qa-path" className="field-label mb-1">
                    Caminho do Workspace QA
                  </label>
                  <p className="field-hint mb-1.5">
                    Em branco para detecção automática (<code className="font-mono">QA_WORKSPACE_PATH</code>,{' '}
                    <code className="font-mono">/qa-source</code> ou{' '}
                    <code className="font-mono">essence-qa-automation/qa-playwright</code>).
                  </p>
                  <input
                    id="cfg-qa-path"
                    className="input font-mono text-xs"
                    placeholder="Ex: /qa-source ou C:\...\essence-qa-automation\qa-playwright"
                    value={form.qa_workspace_path}
                    onChange={(e) => setForm((p) => ({ ...p, qa_workspace_path: e.target.value }))}
                  />
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Right Column: QA Sync + Safe Cleanup */}
        <div className="space-y-5">
          <section className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <span className="flex items-center gap-2">
                <FolderSync className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                <span>[02] WORKSPACE QA</span>
              </span>
              <span className="oc-role-badge" data-tone={qaHub?.synced ? 'emerald' : 'amber'}>
                {qaHub?.synced ? 'SINCRONIZADO' : 'PENDENTE'}
              </span>
            </div>

            <div className="space-y-3.5 p-4">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
                Importa specs (<code className="font-mono">.spec.mjs</code>), resultados (
                <code className="font-mono">.result.json</code>), evidências, docs e componentes sem duplicação.
              </p>

              {qaHub && (
                <div className="card-muted space-y-1.5 p-3 font-mono text-xs tabular-nums">
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--muted)' }}>CATÁLOGO:</span>
                    <span style={{ color: 'var(--ink)' }}>
                      {qaHub.specs} specs · {qaHub.evidences} evidências
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span style={{ color: 'var(--muted)' }}>ÚLTIMA SYNC:</span>
                    <span style={{ color: 'var(--ink)' }}>{formatDate(qaHub.last_synced_at)}</span>
                  </div>
                </div>
              )}

              <button
                type="button"
                className="btn-primary w-full"
                disabled={syncQa.isPending}
                onClick={() => syncQa.mutate()}
              >
                {syncQa.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FolderSync className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{syncQa.isPending ? 'Sincronizando...' : 'Sincronizar Pasta QA Agora'}</span>
              </button>
            </div>
          </section>

          <section className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <span className="flex items-center gap-2">
                <Trash2 className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                <span>[03] LIMPEZA DE ARTEFATOS</span>
              </span>
            </div>

            <div className="space-y-3.5 p-4">
              <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
                Remove vídeos, screenshots e registros do intervalo informado para liberar armazenamento.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="cleanup-from" className="field-label mb-1 flex items-center gap-1">
                    <Calendar className="h-3 w-3" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                    <span>De</span>
                  </label>
                  <input
                    id="cleanup-from"
                    type="date"
                    className="input font-mono text-xs"
                    value={cleanFrom}
                    onChange={(e) => setCleanFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label htmlFor="cleanup-to" className="field-label mb-1 flex items-center gap-1">
                    <Calendar className="h-3 w-3" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                    <span>Até</span>
                  </label>
                  <input
                    id="cleanup-to"
                    type="date"
                    className="input font-mono text-xs"
                    value={cleanTo}
                    onChange={(e) => setCleanTo(e.target.value)}
                  />
                </div>
              </div>

              {!confirmCleanup ? (
                <button type="button" className="btn-danger w-full" onClick={() => setConfirmCleanup(true)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                  <span>
                    Limpar artefatos{cleanFrom ? ` de ${cleanFrom}` : ''}
                    {cleanTo ? ` até ${cleanTo}` : ''}
                  </span>
                </button>
              ) : (
                <div
                  className="space-y-3 rounded-[6px] border p-3"
                  style={{
                    background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
                    borderColor: 'color-mix(in srgb, var(--brand) 40%, var(--hair))',
                  }}
                >
                  <div className="flex items-start gap-2 text-xs" style={{ color: 'var(--brand)' }}>
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>Ação irreversível: exclui arquivos em disco e registros do intervalo.</span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-danger flex-1 !min-h-8 text-xs"
                      disabled={cleanup.isPending}
                      onClick={() => cleanup.mutate()}
                    >
                      {cleanup.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      <span>Confirmar exclusão</span>
                    </button>
                    <button
                      type="button"
                      className="btn-secondary !min-h-8 text-xs"
                      onClick={() => setConfirmCleanup(false)}
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </div>

      {/* Configurable AI Validation + Active Rate Limits */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <form
          id="ai-validation"
          className="oc-pane overflow-hidden lg:col-span-2"
          onSubmit={(e) => {
            e.preventDefault();
            saveAiConfig.mutate();
          }}
        >
          <div className="oc-pane-head">
            <span className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              <span>[04] VALIDAÇÃO COM IA CONFIGURÁVEL</span>
            </span>

            <div className="flex flex-wrap items-center gap-2">
              <span className="status-pill" data-tone={aiEnabled ? 'success' : 'neutral'}>
                {aiEnabled ? 'IA ATIVA' : 'HEURÍSTICA LOCAL'}
              </span>
              <button
                type="button"
                className="btn-secondary !min-h-7 !px-2.5 text-[11px]"
                disabled={aiConfigLoading || testAiConfig.isPending}
                onClick={() => testAiConfig.mutate()}
              >
                {testAiConfig.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <PlugZap className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Testar Conexão</span>
              </button>
              <button
                type="submit"
                className="btn-primary !min-h-7 !px-2.5 text-[11px]"
                disabled={aiConfigLoading || saveAiConfig.isPending}
              >
                {saveAiConfig.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                <span>Salvar Config de IA</span>
              </button>
            </div>
          </div>

          <div className="p-5 space-y-4">
            {aiConfigLoading ? (
              <div className="flex items-center gap-2 py-6 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                <span>CARREGANDO CONFIGURAÇÃO DE IA...</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label
                    htmlFor="ai-enabled-toggle"
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-[6px] border px-3.5 py-2.5"
                    style={{
                      borderColor: aiEnabled ? 'var(--brand)' : 'var(--hair)',
                      background: 'var(--deep)',
                    }}
                  >
                    <div>
                      <span className="block font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                        Habilitar revisão por modelo de IA
                      </span>
                      <span className="block text-xs" style={{ color: 'var(--muted-2)' }}>
                        Quando desativado ou sem provedor externo, o Studio usa apenas a validação heurística determinística.
                      </span>
                    </div>
                    <input
                      id="ai-enabled-toggle"
                      type="checkbox"
                      checked={aiEnabled}
                      onChange={(e) => setAiEnabled(e.target.checked)}
                      className="h-4 w-4 accent-[var(--brand-2)]"
                    />
                  </label>
                </div>

                <div>
                  <label htmlFor="ai-provider" className="field-label mb-1">
                    Provedor
                  </label>
                  <p className="field-hint mb-1.5">Selecione provedor em nuvem ou Ollama local.</p>
                  <select
                    id="ai-provider"
                    className="input"
                    value={aiProvider}
                    onChange={(e) => handleAiProviderChange(e.target.value as AiProvider)}
                  >
                    {AI_PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="ai-model" className="field-label mb-1">
                    Modelo
                  </label>
                  <p className="field-hint mb-1.5">Identificador do modelo usado nas validações.</p>
                  <input
                    id="ai-model"
                    className="input font-mono text-xs"
                    placeholder="gpt-4o-mini"
                    value={aiModel}
                    onChange={(e) => setAiModel(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="ai-baseurl" className="field-label mb-1">
                    Endpoint Base (Base URL)
                  </label>
                  <p className="field-hint mb-1.5">Obrigatório para Ollama ou gateways compatíveis.</p>
                  <input
                    id="ai-baseurl"
                    className="input font-mono text-xs"
                    placeholder="https://api.openai.com/v1"
                    value={aiBaseUrl}
                    onChange={(e) => setAiBaseUrl(e.target.value)}
                  />
                </div>

                <div>
                  <label htmlFor="ai-temperature" className="field-label mb-1">
                    Temperatura ({aiTemperature.toFixed(1)})
                  </label>
                  <p className="field-hint mb-1.5">Valores baixos (0.1–0.3) geram análises mais consistentes.</p>
                  <input
                    id="ai-temperature"
                    type="number"
                    min={0}
                    max={1}
                    step={0.1}
                    className="input font-mono tabular-nums"
                    value={aiTemperature}
                    onChange={(e) => setAiTemperature(Math.min(1, Math.max(0, Number(e.target.value) || 0)))}
                  />
                </div>

                <div className="sm:col-span-2">
                  <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="ai-apikey" className="field-label flex items-center gap-1.5">
                      <KeyRound className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                      <span>Chave de API (API Key)</span>
                    </label>
                    {savedAiConfig?.hasApiKey && (
                      <div className="flex items-center gap-2">
                        <span className="status-pill font-mono text-[11px]" data-tone="success">
                          Salva: {savedAiConfig.maskedApiKey || '••••••••'}
                        </span>
                        <button
                          type="button"
                          className="btn-ghost !min-h-7 !px-2 text-xs hover:!text-[var(--brand)]"
                          disabled={clearAiKey.isPending}
                          onClick={() => clearAiKey.mutate()}
                        >
                          Remover chave
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="field-hint mb-1.5">
                    A chave nunca é exposta após salva; preencha apenas para cadastrar ou substituir.
                  </p>
                  <div className="relative">
                    <input
                      id="ai-apikey"
                      type={showAiKey ? 'text' : 'password'}
                      autoComplete="off"
                      className="input !pr-10 font-mono text-xs"
                      placeholder={
                        savedAiConfig?.hasApiKey
                          ? 'Deixe em branco para manter a chave salva'
                          : 'sk-... ou AIza...'
                      }
                      value={aiApiKey}
                      onChange={(e) => setAiApiKey(e.target.value)}
                    />
                    <button
                      type="button"
                      aria-label={showAiKey ? 'Ocultar chave' : 'Mostrar chave'}
                      onClick={() => setShowAiKey((v) => !v)}
                      className="btn-ghost absolute right-1 top-1/2 -translate-y-1/2 !min-h-8 !p-1.5"
                    >
                      {showAiKey ? (
                        <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>
              </div>
            )}

            {aiTestResult && (
              <div
                role="status"
                className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border px-3.5 py-2.5 text-xs"
                style={{
                  background: aiTestResult.ok
                    ? 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))'
                    : 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
                  borderColor: `color-mix(in srgb, ${aiTestResult.ok ? 'var(--emerald)' : 'var(--brand)'} 38%, var(--hair))`,
                  color: aiTestResult.ok ? 'var(--emerald)' : 'var(--brand)',
                }}
              >
                <div className="flex min-w-0 items-center gap-2">
                  {aiTestResult.ok ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span className="font-medium">{aiTestResult.message}</span>
                </div>
                <span className="font-mono tabular-nums">
                  {aiTestResult.provider} / {aiTestResult.model} · {aiTestResult.latencyMs} ms
                </span>
              </div>
            )}
          </div>
        </form>

        {/* Active Rate Limits & Cache Snapshot */}
        <section className="oc-pane overflow-hidden">
          <div className="oc-pane-head">
            <span className="flex items-center gap-2">
              <ShieldAlert className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              <span>[05] RATE LIMITS & CACHE</span>
            </span>
          </div>

          <div className="space-y-3.5 p-4">
            <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
              Limites vigentes aplicados pelo backend para suportar campanhas paralelas sem sobrecarga.
            </p>

            <div className="divide-y rounded-[6px] border font-mono text-xs tabular-nums" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: 'var(--muted-2)' }}>Autenticação (15 min)</span>
                <span className="font-bold" style={{ color: 'var(--ink)' }}>
                  {overviewRes?.data?.rate_limits?.auth_max_15m ?? 10} req
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: 'var(--muted-2)' }}>Mutações intensas (1 min)</span>
                <span className="font-bold" style={{ color: 'var(--ink)' }}>
                  {overviewRes?.data?.rate_limits?.heavy_mutation_max_1m ?? 120} req
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: 'var(--muted-2)' }}>Leituras API (1 min)</span>
                <span className="font-bold" style={{ color: 'var(--ink)' }}>
                  {overviewRes?.data?.rate_limits?.read_max_1m ?? 600} req
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: 'var(--muted-2)' }}>Bloqueios (429)</span>
                <span
                  className="font-bold"
                  style={{
                    color: (overviewRes?.data?.rate_limits?.blocked_total ?? 0) > 0 ? 'var(--amber)' : 'var(--emerald)',
                  }}
                >
                  {overviewRes?.data?.rate_limits?.blocked_total ?? 0}
                </span>
              </div>
              <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
                <span style={{ color: 'var(--muted-2)' }}>Cache Hit-Rate</span>
                <span className="font-bold" style={{ color: 'var(--emerald)' }}>
                  {cacheHitRate.toFixed(1)}% ({overviewRes?.data?.cache?.keys ?? 0} chaves)
                </span>
              </div>
            </div>

            <button
              type="button"
              className="btn-secondary w-full text-xs"
              onClick={() => {
                refetchAiConfig();
                qc.invalidateQueries({ queryKey: ['admin-overview'] });
              }}
            >
              Atualizar telemetria
            </button>
          </div>
        </section>
      </div>

      {/* Artifacts Inventory Swiss Ledger */}
      <section className="space-y-3">
        <div className="surface-bar flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <HardDrive className="h-4 w-4" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <div>
              <h2 className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                Inventário de Artefatos
              </h2>
              <p className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                {totalArtifacts.toLocaleString('pt-BR')} arquivo(s) · {formatBytes(totalBytes)} em disco
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2"
                style={{ color: 'var(--muted)' }}
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Filtrar artefatos"
                className="input !min-h-9 !pl-8 text-xs sm:w-56"
                placeholder="Nome ou ID execução..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            <select
              aria-label="Filtrar por tipo de artefato"
              className="input !min-h-9 !w-auto text-xs"
              value={typeFilter}
              onChange={(e) => {
                setTypeFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">Todos os tipos</option>
              <option value="screenshot">Screenshot</option>
              <option value="video">Vídeo</option>
              <option value="trace">Trace</option>
              <option value="log">Log</option>
            </select>
          </div>
        </div>

        <div className="table-shell">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr>
                  <th className="table-th">Arquivo</th>
                  <th className="table-th">Tipo</th>
                  <th className="table-th">Tamanho</th>
                  <th className="table-th">Execução</th>
                  <th className="table-th">Criado em</th>
                  <th className="table-th text-right">Abrir</th>
                </tr>
              </thead>
              <tbody>
                {artifactsLoading ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" aria-hidden="true" />
                      CARREGANDO ARTEFATOS...
                    </td>
                  </tr>
                ) : visibleArtifacts.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-12 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
                      Nenhum artefato encontrado para os filtros aplicados.
                    </td>
                  </tr>
                ) : (
                  visibleArtifacts.map((a) => {
                    const isImage = /\.(png|jpg|jpeg|gif|webp)$/i.test(a.filename || '');
                    const isVideo = /\.(mp4|webm|mov)$/i.test(a.filename || '');
                    const Icon = isImage ? FileImage : isVideo ? Film : FileText;
                    return (
                      <tr key={a.id} className="table-row">
                        <td className="px-4 py-2.5">
                          <div className="flex items-center gap-2.5">
                            <Icon className="h-4 w-4 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
                            <span className="max-w-xs truncate font-mono text-xs" style={{ color: 'var(--ink)' }} title={a.filename}>
                              {a.filename}
                            </span>
                          </div>
                        </td>
                        <td className="px-4 py-2.5">
                          <span className="status-pill" data-tone={a.type === 'video' ? 'warning' : 'primary'}>
                            {a.type || 'arquivo'}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                          {formatBytes(a.size_bytes)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--brand)' }}>
                          #{(a.execution_id || '').slice(0, 8)}
                        </td>
                        <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                          {formatDate(a.created_at)}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          <a
                            href={`${API_BASE}${a.url}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-ghost !px-2.5 !py-1 text-xs"
                          >
                            <span>Visualizar</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div
              className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3"
              style={{ borderColor: 'var(--hair)' }}
            >
              <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                Página {page + 1} de {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  className="btn-secondary !min-h-8 !px-2.5 text-xs"
                  disabled={page === 0}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Anterior</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary !min-h-8 !px-2.5 text-xs"
                  disabled={page >= totalPages - 1}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <span>Próxima</span>
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
