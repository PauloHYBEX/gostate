import { Loader2, Play, X } from 'lucide-react';

const BROWSER_OPTIONS = [
  { id: 'chromium', label: 'Chromium' },
  { id: 'firefox', label: 'Firefox' },
  { id: 'webkit', label: 'WebKit (Safari)' },
] as const;

export interface RunConfigValues {
  environmentId: string;
  browsers: string[];
  videoEnabled: boolean;
  screenshotEnabled: boolean;
  timeout: number;
}

export default function RunConfigModal({
  open,
  environments,
  values,
  onChange,
  onClose,
  onConfirm,
  isPending,
}: {
  open: boolean;
  environments: { id: string; name: string }[];
  values: RunConfigValues;
  onChange: (next: RunConfigValues) => void;
  onClose: () => void;
  onConfirm: () => void;
  isPending: boolean;
}) {
  if (!open) return null;

  const toggleBrowser = (id: string) => {
    const exists = values.browsers.includes(id);
    if (exists && values.browsers.length === 1) return;
    const next = exists ? values.browsers.filter((b) => b !== id) : [...values.browsers, id];
    onChange({ ...values, browsers: next });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Configurar execução"
        className="card rounded-xl w-full max-w-md p-5 shadow-xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h2 className="text-base font-bold text-[var(--text)]">Iniciar Execução</h2>
          <button type="button" onClick={onClose} className="btn-ghost p-1" aria-label="Fechar modal">
            <X className="w-4 h-4" />
          </button>
        </div>

        <label className="block text-xs font-medium text-[var(--text-muted)]">
          Ambiente de teste
          <select
            aria-label="Ambiente de teste"
            className="input mt-1 w-full"
            value={values.environmentId}
            onChange={(e) => onChange({ ...values, environmentId: e.target.value })}
          >
            <option value="">Sem variáveis de ambiente</option>
            {environments.map((env) => (
              <option key={env.id} value={env.id}>
                {env.name}
              </option>
            ))}
          </select>
        </label>

        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-[var(--text-muted)]">Navegadores</span>
          <div className="flex flex-wrap gap-2">
            {BROWSER_OPTIONS.map((b) => {
              const active = values.browsers.includes(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => toggleBrowser(b.id)}
                  className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--primary)] bg-[var(--primary)]/15 text-[var(--text)]'
                      : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)]'
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>

        <label className="block text-xs font-medium text-[var(--text-muted)]">
          Timeout máximo (ms)
          <select
            className="input mt-1 w-full font-mono"
            value={values.timeout}
            onChange={(e) => onChange({ ...values, timeout: Number(e.target.value) })}
          >
            <option value={15000}>15.000 ms (15s)</option>
            <option value={30000}>30.000 ms (30s)</option>
            <option value={60000}>60.000 ms (1 min)</option>
            <option value={120000}>120.000 ms (2 min)</option>
            <option value={300000}>300.000 ms (5 min)</option>
          </select>
        </label>

        <div className="space-y-2.5 pt-1">
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={values.screenshotEnabled}
              onChange={(e) => onChange({ ...values, screenshotEnabled: e.target.checked })}
              className="rounded border-[var(--border)]"
            />
            Capturar Screenshots automáticos
          </label>
          <label className="flex items-center gap-2 text-xs font-semibold text-[var(--text)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={values.videoEnabled}
              onChange={(e) => onChange({ ...values, videoEnabled: e.target.checked })}
              className="rounded border-[var(--border)]"
            />
            Gravar Vídeo da Execução
          </label>
        </div>

        <div className="flex gap-2 pt-2 border-t border-[var(--border)]">
          <button type="button" className="btn-secondary flex-1" onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className="btn-primary flex-1" disabled={isPending} onClick={onConfirm}>
            {isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>Disparar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
