import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  KeyRound,
  Plus,
  Trash2,
  Copy,
  CheckCircle2,
  Loader2,
  AlertTriangle,
  Eye,
  EyeOff,
  X,
  Info,
  ChevronDown,
  ShieldCheck,
} from 'lucide-react';
import { apiTokensApi, ApiTokenRecord, TokenScope } from '../api';
import { ToastBanner, ToastState } from '../components/Toast';

const SCOPE_OPTIONS: { id: TokenScope; label: string; description: string }[] = [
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
      // ignore
    }
  }
  return ['ci:trigger', 'read:reports'];
}

function NewTokenModal({
  onClose,
  onCreate,
}: {
  onClose: () => void;
  onCreate: (raw: string) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [expires, setExpires] = useState('');
  const [scopes, setScopes] = useState<TokenScope[]>(['ci:trigger', 'read:reports']);
  const [error, setError] = useState('');

  const toggleScope = (scope: TokenScope) => {
    setScopes((prev) =>
      prev.includes(scope) ? prev.filter((s) => s !== scope) : [...prev, scope]
    );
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
      onCreate(res.data.raw_token);
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error || 'Erro ao criar token.');
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="new-token-title"
        className="card w-full max-w-lg p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Integração & CI/CD</span>
            <h2 id="new-token-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Novo API Token
            </h2>
          </div>
          <button type="button" className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fechar modal">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-4">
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
                    className="flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors"
                    style={{
                      borderColor: checked ? 'var(--primary)' : 'var(--border)',
                      background: checked ? 'var(--sidebar-active-bg)' : 'var(--surface-2)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleScope(opt.id)}
                      className="mt-0.5 h-4 w-4 accent-[var(--action)]"
                    />
                    <div className="min-w-0 flex-1">
                      <span className="font-mono text-xs font-semibold" style={{ color: 'var(--text)' }}>
                        {opt.label}
                      </span>
                      <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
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
              className="input"
              type="datetime-local"
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
            />
          </div>
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs"
            style={{
              background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
              color: 'var(--error)',
            }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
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
        </div>
      </div>
    </div>
  );
}

function RevealTokenModal({ rawToken, onClose }: { rawToken: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(true);

  const copy = () => {
    navigator.clipboard.writeText(rawToken).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reveal-token-title"
        className="card w-full max-w-lg p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Exibição única</span>
            <h2 id="reveal-token-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Token criado com sucesso
            </h2>
          </div>
          <button type="button" className="btn-ghost !p-1.5" onClick={onClose} aria-label="Fechar">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-xs"
          style={{
            background: 'color-mix(in srgb, var(--warning) 14%, var(--surface-1))',
            border: '1px solid color-mix(in srgb, var(--warning) 35%, var(--surface-1))',
            color: 'var(--warning)',
          }}
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>
            Copie e armazene este segredo agora. Por segurança, ele é salvo apenas como hash SHA-256 e não poderá ser exibido novamente.
          </span>
        </div>

        <div className="code-block overflow-hidden">
          <div
            className="flex items-center justify-between border-b px-3.5 py-2"
            style={{ borderColor: 'var(--border)' }}
          >
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Secret Token
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn-ghost !min-h-7 !px-2 text-xs"
                onClick={() => setVisible((v) => !v)}
              >
                {visible ? <EyeOff className="h-3.5 w-3.5" aria-hidden="true" /> : <Eye className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{visible ? 'Ocultar' : 'Mostrar'}</span>
              </button>
              <button
                type="button"
                className="btn-ghost !min-h-7 !px-2 text-xs"
                style={{ color: copied ? 'var(--success)' : 'var(--primary)' }}
                onClick={copy}
              >
                {copied ? <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </div>
          <div className="p-4 text-sm break-all select-all" style={{ color: 'var(--primary)' }}>
            {visible ? rawToken : rawToken.slice(0, 12) + '•'.repeat(Math.max(0, rawToken.length - 12))}
          </div>
        </div>

        <div className="card-muted p-3.5 space-y-2 text-xs">
          <p className="font-semibold" style={{ color: 'var(--text)' }}>
            Exemplo de uso em CI/CD
          </p>
          <pre className="code-block overflow-x-auto p-3 text-[11px] leading-relaxed">
{`curl -X POST http://localhost:4000/api/cicd/trigger \\
  -H "Authorization: Bearer ${rawToken.slice(0, 16)}..." \\
  -H "Content-Type: application/json" \\
  -d '{"project_id":"...","max_parallel":3}'`}
          </pre>
        </div>

        <button type="button" className="btn-primary w-full" onClick={onClose}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Já copiei o token</span>
        </button>
      </div>
    </div>
  );
}

export default function ApiTokensPage() {
  const qc = useQueryClient();
  const [showNewModal, setShowNewModal] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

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
      setToast({ message: 'Token revogado com sucesso.', tone: 'info' });
      setTimeout(() => setToast(null), 3000);
    },
    onError: () => {
      setToast({ message: 'Erro ao revogar token.', tone: 'error' });
      setTimeout(() => setToast(null), 3000);
    },
  });

  const handleCreate = (raw: string) => {
    setShowNewModal(false);
    setRawToken(raw);
  };

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
      {showNewModal && <NewTokenModal onClose={() => setShowNewModal(false)} onCreate={handleCreate} />}
      {rawToken && <RevealTokenModal rawToken={rawToken} onClose={() => setRawToken(null)} />}

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Automação & Integrações</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>API Tokens</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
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

      {/* Collapsible quick guide */}
      <div className="card overflow-hidden">
        <button
          type="button"
          aria-expanded={showGuide}
          onClick={() => setShowGuide((v) => !v)}
          className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-[var(--surface-2)]"
        >
          <div className="flex items-center gap-2.5 text-xs" style={{ color: 'var(--text-muted)' }}>
            <Info className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>
              Tokens com prefixo <code className="font-semibold" style={{ color: 'var(--primary)' }}>gst_</code> autenticam via{' '}
              <code>Authorization: Bearer</code>. Limite de <strong style={{ color: 'var(--text)' }}>20 tokens</strong> ativos ({tokens.length}/20).
            </span>
          </div>
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform ${showGuide ? 'rotate-180' : ''}`}
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
        </button>

        {showGuide && (
          <div className="border-t px-4 py-4 space-y-3 text-xs" style={{ borderColor: 'var(--border)' }}>
            <p style={{ color: 'var(--text-muted)' }}>
              Os escopos restringem o que cada pipeline pode fazer sem expor credenciais de administrador.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {SCOPE_OPTIONS.map((s) => (
                <div key={s.id} className="card-muted p-3">
                  <p className="font-mono font-semibold" style={{ color: 'var(--primary)' }}>
                    {s.label}
                  </p>
                  <p className="mt-1" style={{ color: 'var(--text-muted)' }}>
                    {s.description}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Token list */}
      {isLoading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Carregando tokens...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--error)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Erro ao carregar seus API tokens.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : tokens.length === 0 ? (
        <div className="card p-12 text-center space-y-3">
          <div
            className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl"
            style={{ background: 'var(--sidebar-active-bg)', color: 'var(--primary)' }}
          >
            <KeyRound className="h-6 w-6" aria-hidden="true" />
          </div>
          <div>
            <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Nenhum token configurado
            </p>
            <p className="mx-auto mt-1 max-w-sm text-xs" style={{ color: 'var(--text-muted)' }}>
              Crie um API Token para acionar suítes via GitHub Actions, GitLab CI, Jenkins ou scripts locais.
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={() => setShowNewModal(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Criar primeiro token</span>
          </button>
        </div>
      ) : (
        <div className="space-y-2.5">
          {tokens.map((token) => {
            const expired = isExpired(token.expires_at);
            const scopes = parseScopes(token.scopes);
            return (
              <div
                key={token.id}
                className="card p-4 transition-colors"
                style={{ opacity: expired ? 0.7 : 1 }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-start gap-3.5">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
                      style={{
                        background: expired
                          ? 'color-mix(in srgb, var(--error) 14%, var(--surface-1))'
                          : 'var(--sidebar-active-bg)',
                        color: expired ? 'var(--error)' : 'var(--primary)',
                      }}
                    >
                      <KeyRound className="h-4 w-4" aria-hidden="true" />
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold" style={{ color: 'var(--text)' }}>
                          {token.name}
                        </span>
                        {expired && (
                          <span className="status-pill" data-tone="error">
                            Expirado
                          </span>
                        )}
                        {scopes.map((sc) => (
                          <span key={sc} className="status-pill font-mono" data-tone="primary">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            <span>{sc}</span>
                          </span>
                        ))}
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" style={{ color: 'var(--text-muted)' }}>
                        <code className="font-mono font-semibold" style={{ color: 'var(--primary)' }}>
                          {token.token_prefix}••••••••
                        </code>
                        <span className="tabular-nums">Criado: {formatDate(token.created_at)}</span>
                        {token.last_used_at && (
                          <span className="tabular-nums">Último uso: {formatDate(token.last_used_at)}</span>
                        )}
                        <span className="tabular-nums" style={{ color: expired ? 'var(--error)' : 'var(--text-muted)' }}>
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
                        className="btn-ghost !p-2 hover:!text-[var(--error)]"
                        aria-label={`Revogar token ${token.name}`}
                        title="Revogar token"
                        onClick={() => setDeletingId(token.id)}
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
