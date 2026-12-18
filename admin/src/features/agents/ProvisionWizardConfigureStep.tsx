import { AlertTriangle } from 'lucide-react';
import { HostType } from '../../api';
import { BROWSER_OPTIONS, HOST_PROFILES } from './agentCommands';

export interface ProvisionWizardConfigureStepProps {
  name: string;
  onNameChange: (value: string) => void;
  hostType: HostType;
  onHostTypeChange: (next: HostType) => void;
  maxConcurrent: number;
  onMaxConcurrentChange: (next: number) => void;
  browsers: string[];
  onToggleBrowser: (browser: string) => void;
  backendUrl: string;
  onBackendUrlChange: (value: string) => void;
  error: string;
}

export function ProvisionWizardConfigureStep({
  name,
  onNameChange,
  hostType,
  onHostTypeChange,
  maxConcurrent,
  onMaxConcurrentChange,
  browsers,
  onToggleBrowser,
  backendUrl,
  onBackendUrlChange,
  error,
}: ProvisionWizardConfigureStepProps) {
  return (
    <>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="wiz-name" className="field-label mb-1">
            Nome do agente
          </label>
          <p className="field-hint mb-1.5">Identificação amigável para a frota.</p>
          <input
            id="wiz-name"
            className="input"
            placeholder="Ex: kiri-windows-01 ou vps-prod-sp"
            value={name}
            onChange={(e) => onNameChange(e.target.value)}
            autoFocus
          />
        </div>

        <div>
          <label htmlFor="wiz-parallel" className="field-label mb-1">
            Execuções paralelas
          </label>
          <p className="field-hint mb-1.5">Recomendado: 2–4 por vCPU/2 GB RAM.</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              className="btn-secondary !min-h-9 !w-9 !px-0 font-bold"
              onClick={() => onMaxConcurrentChange(Math.max(1, maxConcurrent - 1))}
              aria-label="Diminuir paralelismo"
            >
              −
            </button>
            <input
              id="wiz-parallel"
              type="number"
              min={1}
              max={20}
              className="input text-center font-mono font-bold tabular-nums"
              value={maxConcurrent}
              onChange={(e) =>
                onMaxConcurrentChange(Math.min(20, Math.max(1, Number(e.target.value) || 1)))
              }
            />
            <button
              type="button"
              className="btn-secondary !min-h-9 !w-9 !px-0 font-bold"
              onClick={() => onMaxConcurrentChange(Math.min(20, maxConcurrent + 1))}
              aria-label="Aumentar paralelismo"
            >
              +
            </button>
          </div>
        </div>
      </div>

      <div>
        <span className="field-label mb-1">Onde este agente vai rodar?</span>
        <p className="field-hint mb-2">
          Escolha o ambiente para gerar o script pronto com token e endereço do backend.
        </p>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {HOST_PROFILES.map((p) => {
            const Icon = p.icon;
            const selected = hostType === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => onHostTypeChange(p.id)}
                className="flex items-start gap-3 rounded-[6px] border p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{
                  borderColor: selected ? 'var(--brand)' : 'var(--hair)',
                  background: selected ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                }}
              >
                <Icon
                  className="mt-0.5 h-5 w-5 shrink-0"
                  style={{ color: selected ? 'var(--brand)' : 'var(--muted-2)' }}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                      {p.title}
                    </span>
                    <span className="oc-role-badge" data-tone={selected ? 'crimson' : 'cyan'}>
                      {p.badge}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
                    {p.subtitle}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="wiz-backend" className="field-label mb-1">
            URL do Backend acessível pelo agente
          </label>
          <p className="field-hint mb-1.5">
            Containers Docker locais devem usar <code className="font-mono">host.docker.internal:4000</code>.
          </p>
          <input
            id="wiz-backend"
            className="input font-mono text-xs"
            value={backendUrl}
            onChange={(e) => onBackendUrlChange(e.target.value)}
            placeholder="http://localhost:4000"
          />
        </div>

        <div>
          <span className="field-label mb-1">Navegadores suportados</span>
          <p className="field-hint mb-1.5">Motores Playwright habilitados neste nó.</p>
          <div className="flex flex-wrap gap-2">
            {BROWSER_OPTIONS.map((b) => {
              const active = browsers.includes(b.id);
              return (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => onToggleBrowser(b.id)}
                  className="rounded-[6px] border px-3 py-2 font-mono text-xs font-semibold transition-colors"
                  style={{
                    borderColor: active ? 'var(--brand)' : 'var(--hair)',
                    background: active ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                    color: active ? 'var(--ink)' : 'var(--muted-2)',
                  }}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-[6px] border px-3 py-2.5 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
            borderColor: 'color-mix(in srgb, var(--brand) 38%, var(--hair))',
            color: 'var(--brand)',
          }}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
    </>
  );
}
