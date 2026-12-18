import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Plus } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import { apiTokensApi, TokenScope } from '../../api';

export const SCOPE_OPTIONS: { id: TokenScope; label: string; description: string }[] = [
  {
    id: 'ci:trigger',
    label: 'ci:trigger',
    description: 'Disparar execuções e lotes paralelos em pipelines CI/CD',
  },
  {
    id: 'read:reports',
    label: 'read:reports',
    description: 'Consultar status de lotes, relatórios JUnit XML e métricas',
  },
  {
    id: 'admin:fleet',
    label: 'admin:fleet',
    description: 'Provisionar, drenar e ajustar capacidade dos agentes da frota',
  },
];

export function NewTokenDialog({
  open,
  onClose,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  onCreate: (raw: string) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [expires, setExpires] = useState('');
  const [scopes, setScopes] = useState<TokenScope[]>(['ci:trigger', 'read:reports']);
  const [error, setError] = useState('');

  const toggleScope = (scope: TokenScope) => {
    setScopes((prev) => (prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]));
  };

  const create = useMutation({
    mutationFn: () =>
      apiTokensApi.create({
        name: name.trim(),
        scopes,
        expires_at: expires ? new Date(expires).toISOString() : undefined,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['admin-api-tokens'] });
      setName('');
      setExpires('');
      setError('');
      onCreate(res.data.raw_token);
    },
    onError: (err: unknown) => {
      setError(extractApiError(err, 'Erro ao criar token.'));
    },
  });

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      eyebrow="Integração & CI/CD"
      title="Novo API Token"
      size="md"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!name.trim() || scopes.length === 0 || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Gerar Token</span>
          </button>
        </>
      }
    >
      <div className="space-y-4 p-5">
        <div>
          <label htmlFor="token-name-input" className="field-label mb-1">
            Identificação do token
          </label>
          <p className="field-hint mb-1.5">Use um nome claro para rastrear onde o token está em uso.</p>
          <input
            id="token-name-input"
            className="input"
            placeholder="Ex: GitHub Actions — Essence QA"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>

        <div>
          <span className="field-label mb-1">Permissões (Escopos)</span>
          <p className="field-hint mb-2">Selecione o menor privilégio necessário para a integração.</p>
          <div className="space-y-2">
            {SCOPE_OPTIONS.map((opt) => {
              const checked = scopes.includes(opt.id);
              return (
                <label
                  key={opt.id}
                  className="flex cursor-pointer items-start gap-3 rounded-[6px] border p-3 transition-colors"
                  style={{
                    borderColor: checked ? 'var(--brand)' : 'var(--hair)',
                    background: checked ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                  }}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleScope(opt.id)}
                    className="mt-0.5 h-4 w-4 accent-[var(--brand-2)]"
                  />
                  <div className="min-w-0 flex-1">
                    <span className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                      {opt.label}
                    </span>
                    <p className="mt-0.5 text-xs" style={{ color: 'var(--muted-2)' }}>
                      {opt.description}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div>
          <label htmlFor="token-expiry-input" className="field-label mb-1">
            Expiração (opcional)
          </label>
          <p className="field-hint mb-1.5">Deixe vazio para um token sem data de vencimento.</p>
          <input
            id="token-expiry-input"
            className="input font-mono"
            type="datetime-local"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-[6px] border px-3 py-2 text-xs"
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
      </div>
    </TechnicalDialog>
  );
}
