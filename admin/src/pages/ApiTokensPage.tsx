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
  Info,
  ChevronDown,
  ShieldCheck,
} from 'lucide-react';
import { apiTokensApi, ApiTokenRecord, TokenScope } from '../api';
import TechnicalDialog from '../components/TechnicalDialog';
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

function NewTokenDialog({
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
    onError: (err: any) => {
      setError(err?.response?.data?.error || 'Erro ao criar token.');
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

function RevealTokenDialog({ rawToken, onClose }: { rawToken: string | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const [visible, setVisible] = useState(true);

  const copy = () => {
    if (!rawToken) return;
    navigator.clipboard.writeText(rawToken).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <TechnicalDialog
      open={Boolean(rawToken)}
      onClose={onClose}
      eyebrow="Exibição única"
      title="Token criado com sucesso"
      size="lg"
      footer={
        <button type="button" className="btn-primary" onClick={onClose}>
          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          <span>Já copiei o token</span>
        </button>
      }
    >
      {rawToken && (
        <div className="space-y-4 p-5">
          <div
            className="flex items-start gap-2.5 rounded-[6px] border px-3.5 py-2.5 text-xs"
            style={{
              background: 'color-mix(in srgb, var(--amber) 12%, var(--pane-solid))',
              borderColor: 'color-mix(in srgb, var(--amber) 38%, var(--hair))',
              color: 'var(--amber)',
            }}
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <span>
              Copie e armazene este segredo agora. Ele é salvo apenas como hash SHA-256 e não poderá ser exibido novamente.
            </span>
          </div>

          <div className="code-block overflow-hidden">
            <div
              className="flex items-center justify-between border-b px-3.5 py-2"
              style={{ borderColor: 'var(--hair)' }}
            >
              <span className="text-xs" style={{ color: 'var(--muted)' }}>
                Secret Token
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  className="btn-ghost !min-h-7 !px-2 text-xs"
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? (
                    <EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{visible ? 'Ocultar' : 'Mostrar'}</span>
                </button>
                <button
                  type="button"
                  className="btn-ghost !min-h-7 !px-2 text-xs"
                  style={{ color: copied ? 'var(--emerald)' : 'var(--brand)' }}
                  onClick={copy}
                >
                  {copied ? (
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{copied ? 'Copiado' : 'Copiar'}</span>
                </button>
              </div>
            </div>
            <div className="select-all break-all p-4 text-sm" style={{ color: 'var(--cyan)' }}>
              {visible ? rawToken : rawToken.slice(0, 12) + '•'.repeat(Math.max(0, rawToken.length - 12))}
            </div>
          </div>

          <div className="card-muted space-y-2 p-3.5 text-xs">
            <p className="font-mono font-semibold" style={{ color: 'var(--ink)' }}>
              Exemplo de uso em CI/CD
            </p>
            <pre className="code-block overflow-x-auto p-3 text-[11px] leading-relaxed">
{`curl -X POST http://localhost:4000/api/cicd/trigger \\
  -H "Authorization: Bearer ${rawToken.slice(0, 16)}..." \\
  -H "Content-Type: application/json" \\
  -d '{"project_id":"...","max_parallel":3}'`}
            </pre>
          </div>
        </div>
      )}
    </TechnicalDialog>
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
      <NewTokenDialog open={showNewModal} onClose={() => setShowNewModal(false)} onCreate={handleCreate} />
      <RevealTokenDialog rawToken={rawToken} onClose={() => setRawToken(null)} />

      {/* Header */}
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

      {/* Collapsible quick guide */}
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

      {/* Token Swiss Ledger */}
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
        <div className="oc-pane p-12 text-center space-y-3">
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
