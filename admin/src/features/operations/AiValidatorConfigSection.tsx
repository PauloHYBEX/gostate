import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  PlugZap,
  Save,
  Sparkles,
} from 'lucide-react';
import { extractApiError } from '@shared';
import { AiConfigTestResult, AiProvider, qaAuthoringApi } from '../../api';
import { useToast } from '../../components/Toast';
import { AI_PROVIDERS } from './aiProviders';

export function AiValidatorConfigSection() {
  const qc = useQueryClient();
  const { notify } = useToast();

  const { data: aiConfigRes, isLoading, isError, refetch } = useQuery({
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
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao salvar configuração de IA.'), 'error');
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
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao remover chave.'), 'error');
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
    onError: (err: unknown) => {
      const msg = extractApiError(err, 'Falha ao testar provedor de IA.');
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

  return (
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
            disabled={isLoading || testAiConfig.isPending}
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
            disabled={isLoading || saveAiConfig.isPending}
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

      <div className="space-y-4 p-5">
        {isLoading ? (
          <div className="flex items-center gap-2 py-6 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>CARREGANDO CONFIGURAÇÃO DE IA...</span>
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="card-muted flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
            style={{ color: 'var(--brand)' }}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Erro ao carregar configuração do provedor de IA.</span>
            </span>
            <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <p className="mb-2 text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
                Controla se o Studio valida seletores e passos apenas com regras locais rápidas (gratuito e offline) ou com apoio de um modelo de IA (Ollama local ou API externa com latência/custo por chamada).
              </p>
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
                  placeholder={savedAiConfig?.hasApiKey ? 'Deixe em branco para manter a chave salva' : 'sk-... ou AIza...'}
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
  );
}
