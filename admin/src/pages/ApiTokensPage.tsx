import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  ChevronDown,
  Info,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { formatDate, extractApiError } from '@shared';
import { apiTokensApi, ApiTokenRecord, TokenScope } from '../api';
import { useToast } from '../components/Toast';
import { NewTokenDialog, SCOPE_OPTIONS } from '../features/api-tokens/NewTokenDialog';
import { RevealTokenDialog } from '../features/api-tokens/RevealTokenDialog';

function isExpired(expiresAt: string | null | undefined) {
  if (!expiresAt) return false;
  return new Date(expiresAt) < new Date();
}

function parseScopes(raw: ApiTokenRecord['scopes']): TokenScope[] {
  if (Array.isArray(raw)) return raw as TokenScope[];
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      return ['ci:trigger', 'read:reports'];
    }
  }
  return ['ci:trigger', 'read:reports'];
}

export default function ApiTokensPage() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [showNewModal, setShowNewModal] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-api-tokens'],
    queryFn: () => apiTokensApi.listMine(),
  });

  const tokens: ApiTokenRecord[] = data?.data?.tokens || [];

  const remove = useMutation({
    mutationFn: (id: string) => apiTokensApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-api-tokens'] });
      setDeletingId(null);
      notify('Token revogado com sucesso.', 'info');
    },
    onError: (err: unknown) => {
      notify(extractApiError(err, 'Erro ao revogar token.'), 'error');
    },
  });

  const handleCreate = (raw: string) => {
    setShowNewModal(false);
    setRawToken(raw);
  };

  return (
    <div className="admin-page">
      <NewTokenDialog open={showNewModal} onClose={() => setShowNewModal(false)} onCreate={handleCreate} />
      <RevealTokenDialog rawToken={rawToken} onClose={() => setRawToken(null)} />

      <header className="page-header">
        <div>
          <span className="eyebrow">Automação & Integrações · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>API Tokens</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Credenciais de serviço com escopos granulares para CI/CD, pipelines e scripts externos.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowNewModal(true)}
          disabled={tokens.length >= 20}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Novo Token</span>
        </button>
      </header>

      <div className="oc-pane overflow-hidden">
        <button
          type="button"
          aria-expanded={showGuide}
          onClick={() => setShowGuide((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--deep)]"
        >
          <div className="flex items-center gap-2.5 text-xs" style={{ color: 'var(--muted-2)' }}>
            <Info className="h-4 w-4 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
            <span>
              Tokens com prefixo <code className="font-mono font-semibold" style={{ color: 'var(--cyan)' }}>gst_</code> autenticam via{' '}
              <code className="font-mono">Authorization: Bearer</code>. Limite de{' '}
              <strong style={{ color: 'var(--ink)' }}>20 tokens</strong> ativos ({tokens.length}/20).
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform ${showGuide ? 'rotate-180' : ''}`}
            style={{ color: 'var(--muted)' }}
            aria-hidden="true"
          />
        </button>

        {showGuide && (
          <div className="space-y-3 border-t px-4 py-4 text-xs" style={{ borderColor: 'var(--hair)' }}>
            <p style={{ color: 'var(--muted-2)' }}>
              Os escopos restringem o que cada pipeline pode fazer sem expor credenciais de administrador.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SCOPE_OPTIONS.map((s) => (
                <div key={s.id} className="card-muted p-3">
                  <p className="font-mono font-semibold" style={{ color: 'var(--cyan)' }}>
                    {s.label}
                  </p>
                  <p className="mt-1" style={{ color: 'var(--muted-2)' }}>
                    {s.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {isLoading ? (
        <div className="oc-pane flex items-center justify-center gap-2 py-16 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>CARREGANDO TOKENS...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Erro ao carregar seus API tokens.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : tokens.length === 0 ? (
        <div className="oc-pane space-y-3 p-12 text-center">
          <div
            className="mx-auto flex h-11 w-11 items-center justify-center rounded-[6px] border"
            style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--brand)' }}
          >
            <KeyRound className="h-5 w-5" aria-hidden="true" />
          </div>
          <div>
            <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Nenhum token configurado
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs" style={{ color: 'var(--muted-2)' }}>
              Crie um API Token para acionar suítes via GitHub Actions, GitLab CI, Jenkins ou scripts locais.
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={() => setShowNewModal(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Criar primeiro token</span>
          </button>
        </div>
      ) : (
        <div className="oc-ledger divide-y" style={{ borderColor: 'var(--hair)' }}>
          {tokens.map((token) => {
            const expired = isExpired(token.expires_at);
            const scopes = parseScopes(token.scopes);
            return (
              <div
                key={token.id}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--deep)]"
                style={{ opacity: expired ? 0.68 : 1, borderColor: 'var(--hair)' }}
              >
                <div className="flex min-w-0 flex-1 items-start gap-3.5">
                  <div
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border"
                    style={{
                      borderColor: expired ? 'var(--brand)' : 'var(--hair)',
                      background: expired ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                      color: expired ? 'var(--brand)' : 'var(--cyan)',
                    }}
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                  </div>

                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                        {token.name}
                      </span>
                      {expired && (
                        <span className="status-pill" data-tone="error">
                          EXPIRADO
                        </span>
                      )}
                      {scopes.map((sc) => (
                        <span key={sc} className="oc-role-badge" data-tone="cyan">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          <span>{sc}</span>
                        </span>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                      <code className="font-semibold" style={{ color: 'var(--brand)' }}>
                        {token.token_prefix}••••••••
                      </code>
                      <span className="tabular-nums">Criado: {formatDate(token.created_at)}</span>
                      {token.last_used_at && (
                        <span className="tabular-nums">Último uso: {formatDate(token.last_used_at)}</span>
                      )}
                      <span className="tabular-nums" style={{ color: expired ? 'var(--brand)' : 'var(--muted-2)' }}>
                        {token.expires_at ? `Expira: ${formatDate(token.expires_at)}` : 'Sem expiração'}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {deletingId === token.id ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        className="btn-danger !min-h-8 !px-3 text-xs"
                        disabled={remove.isPending}
                        onClick={() => remove.mutate(token.id)}
                      >
                        {remove.isPending && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        <span>Confirmar revogação</span>
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !min-h-8 text-xs"
                        onClick={() => setDeletingId(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost !p-2 hover:!text-[var(--brand)]"
                      aria-label={`Revogar token ${token.name}`}
                      title="Revogar token"
                      onClick={() => setDeletingId(token.id)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
