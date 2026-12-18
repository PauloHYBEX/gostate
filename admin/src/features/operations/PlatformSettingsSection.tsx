import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Save } from 'lucide-react';
import { extractApiError } from '@shared';
import { adminApi, AdminSettings, LoadBalancingStrategy } from '../../api';
import { useToast } from '../../components/Toast';

export interface PlatformSettingsSectionProps {
  workspacePath: string;
  onWorkspacePathChange: (path: string) => void;
}

export function PlatformSettingsSection({
  workspacePath,
  onWorkspacePathChange,
}: PlatformSettingsSectionProps) {
  const qc = useQueryClient();
  const { notify } = useToast();

  const {
    data: settingsRes,
    isLoading,
    isError,
    refetch,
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
    if (!s) return;
    const path = s.qa_workspace_path || '';
    setForm({
      max_global_parallel: Number(s.max_global_parallel ?? 6),
      artifact_retention_days: Number(s.artifact_retention_days ?? 30),
      default_timeout_ms: Number(s.default_timeout_ms ?? 60000),
      qa_workspace_path: path,
      auto_sync_qa: Boolean(s.auto_sync_qa),
      load_balancing_strategy:
        (s.load_balancing_strategy as LoadBalancingStrategy) || 'weighted_least_loaded',
    });
    onWorkspacePathChange(path);
  }, [settingsRes, onWorkspacePathChange]);

  const saveSettings = useMutation({
    mutationFn: () => adminApi.updateSettings({ ...form, qa_workspace_path: workspacePath }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-settings'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      notify('Configurações globais salvas com sucesso.');
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao salvar configurações.'), 'error');
    },
  });

  return (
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
          disabled={isLoading || saveSettings.isPending}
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
        {isLoading ? (
          <div className="flex items-center gap-2 py-8 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            <span>CARREGANDO CONFIGURAÇÕES...</span>
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="card-muted flex flex-wrap items-center justify-between gap-3 p-4 text-xs"
            style={{ color: 'var(--brand)' }}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Erro ao carregar configurações globais.</span>
            </span>
            <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={() => refetch()}>
              Tentar novamente
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <div
                className="rounded-[6px] border px-3.5 py-2.5 text-xs leading-relaxed"
                style={{
                  borderColor:
                    form.max_global_parallel > 6
                      ? 'color-mix(in srgb, var(--amber) 45%, var(--hair))'
                      : 'var(--hair)',
                  background: 'var(--deep)',
                  color: 'var(--muted-2)',
                }}
              >
                <p
                  className="font-mono text-[11px] font-semibold"
                  style={{ color: form.max_global_parallel > 6 ? 'var(--amber)' : 'var(--ink)' }}
                >
                  Proteção de Memória Kiri (Host 16 GB RAM) · Padrão recomendado: max_global_parallel = 6
                </p>
                <p className="mt-1">
                  Cada navegador Playwright em execução (bots Kiri padrão ou containers efêmeros) consome entre 1 e 2 GB de RAM.
                  O limite <strong style={{ color: 'var(--ink)' }}>6</strong> soma execuções ativas e containers efêmeros para evitar travamentos por falta de memória no servidor.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="cfg-max-parallel" className="field-label mb-1">
                Paralelismo global máximo
              </label>
              <p className="field-hint mb-1.5">
                Quantos testes podem rodar ao mesmo tempo no total (padrão seguro: <code className="font-mono">6</code> para proteger os 16 GB de RAM).
              </p>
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
              {form.max_global_parallel > 6 && (
                <p className="mt-1 font-mono text-[11px]" style={{ color: 'var(--amber)' }}>
                  Acima de 6 slots simultâneos pode pressionar os 16 GB de RAM do host.
                </p>
              )}
            </div>

            <div>
              <label htmlFor="cfg-retention" className="field-label mb-1">
                Retenção de artefatos (dias)
              </label>
              <p className="field-hint mb-1.5">
                Por quantos dias prints, vídeos e traces ficam salvos antes da limpeza automática liberar espaço em disco.
              </p>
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
              <p className="field-hint mb-1.5">
                Tempo máximo antes de encerrar um teste travado e liberar o slot Kiri ({Math.round((form.default_timeout_ms || 0) / 1000)}s atuais).
              </p>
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
                value={workspacePath}
                onChange={(e) => onWorkspacePathChange(e.target.value)}
              />
            </div>
          </div>
        )}
      </div>
    </form>
  );
}
