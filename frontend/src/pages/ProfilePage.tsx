import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Info,
  KeyRound,
  Loader2,
  Plus,
  Shield,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiTokensApi, type ApiTokenItem } from '../lib/api';

const AVAILABLE_SCOPES = [
  { id: 'ci:trigger', label: 'Disparar CI/CD (ci:trigger)' },
  { id: 'read:reports', label: 'Ler Relatórios & JUnit (read:reports)' },
  { id: 'admin:fleet', label: 'Gerenciar Frota (admin:fleet)', adminOnly: true },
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

function parseScopes(raw: string | string[] | undefined): string[] {
  if (!raw) return ['ci:trigger', 'read:reports'];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [String(raw)];
  }
}

function NewTokenModal({
  isAdmin,
  onClose,
  onCreate,
}: {
  isAdmin: boolean;
  onClose: () => void;
  onCreate: (raw: string) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [expires, setExpires] = useState('');
  const [scopes, setScopes] = useState<string[]>(['ci:trigger', 'read:reports']);
  const [error, setError] = useState('');

  const toggleScope = (scopeId: string) => {
    setScopes((prev) =>
      prev.includes(scopeId) ? prev.filter((s) => s !== scopeId) : [...prev, scopeId]
    );
  };

  const create = useMutation({
    mutationFn: () =>
      apiTokensApi.create({
        name: name.trim(),
        expires_at: expires ? new Date(expires).toISOString() : undefined,
        scopes,
      }),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ['api-tokens'] });
      onCreate(res.data.raw_token);
    },
    onError: (err: any) => {
      setError(err?.response?.data?.error || 'Erro ao criar token.');
    },
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Novo API Token"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-md p-6 space-y-4"
        style={{ background: 'var(--surface-1)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
            Novo API Token
          </h3>
          <button
            type="button"
            className="btn-ghost p-1.5"
            aria-label="Fechar modal"
            onClick={onClose}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <label
              htmlFor="token-name-input"
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--text)' }}
            >
              Nome do token
            </label>
            <input
              id="token-name-input"
              className="input"
              placeholder="Ex: GitHub Actions CI, Pipeline Produção..."
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && name.trim() && create.mutate()}
            />
          </div>

          <div>
            <span className="block text-xs font-semibold mb-1.5" style={{ color: 'var(--text)' }}>
              Escopos permitidos
            </span>
            <div className="space-y-1.5">
              {AVAILABLE_SCOPES.filter((s) => !s.adminOnly || isAdmin).map((scope) => (
                <label
                  key={scope.id}
                  className="flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer hover:bg-[var(--surface-2)]"
                  style={{ borderColor: 'var(--border)' }}
                >
                  <input
                    type="checkbox"
                    checked={scopes.includes(scope.id)}
                    onChange={() => toggleScope(scope.id)}
                    className="rounded border-[var(--border)] accent-[#3859DC]"
                  />
                  <span style={{ color: 'var(--text)' }}>{scope.label}</span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label
              htmlFor="token-expires-input"
              className="block text-xs font-semibold mb-1.5"
              style={{ color: 'var(--text)' }}
            >
              Expiração{' '}
              <span className="font-normal" style={{ color: 'var(--text-muted)' }}>
                (opcional)
              </span>
            </label>
            <input
              id="token-expires-input"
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
            className="flex items-center gap-2 text-xs rounded-lg px-3 py-2 border"
            style={{
              background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
              borderColor: 'color-mix(in srgb, var(--error) 35%, var(--surface-1))',
              color: 'var(--error)',
            }}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        <div className="flex gap-2 justify-end pt-1">
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={!name.trim() || create.isPending}
            onClick={() => create.mutate()}
          >
            {create.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            ) : (
              <Plus className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Criar Token</span>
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Token criado com sucesso"
      onClick={onClose}
    >
      <div
        className="card w-full max-w-lg p-6 space-y-4"
        style={{ background: 'var(--surface-1)' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
            Token criado com sucesso
          </h3>
          <button type="button" className="btn-ghost p-1.5" aria-label="Fechar" onClick={onClose}>
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div
          className="flex items-start gap-2.5 rounded-lg px-3 py-2.5 text-xs border"
          style={{
            background: 'color-mix(in srgb, var(--warning) 12%, var(--surface-1))',
            borderColor: 'color-mix(in srgb, var(--warning) 36%, var(--surface-1))',
            color: 'var(--warning)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Copie este token agora. Por segurança, ele não será exibido novamente.</span>
        </div>

        <div
          className="rounded-xl overflow-hidden border"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
        >
          <div
            className="flex items-center justify-between px-3 py-2 border-b"
            style={{ borderColor: 'var(--border)' }}
          >
            <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
              Bearer Token
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn-ghost p-1.5"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? 'Ocultar token' : 'Mostrar token'}
              >
                {visible ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                style={{ color: copied ? 'var(--success)' : 'var(--text)' }}
                onClick={copy}
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{copied ? 'Copiado!' : 'Copiar'}</span>
              </button>
            </div>
          </div>
          <div className="p-4 font-mono text-xs sm:text-sm break-all select-all" style={{ color: 'var(--primary)' }}>
            {visible ? rawToken : rawToken.slice(0, 12) + '•'.repeat(Math.max(12, rawToken.length - 12))}
          </div>
        </div>

        <div
          className="rounded-xl p-4 space-y-2 text-xs border"
          style={{ background: 'var(--surface-2)', borderColor: 'var(--border)' }}
        >
          <p className="font-semibold" style={{ color: 'var(--text)' }}>
            Como usar no CI/CD
          </p>
          <p style={{ color: 'var(--text-muted)' }}>
            Envie no cabeçalho <code className="font-mono" style={{ color: 'var(--primary)' }}>Authorization: Bearer SEU_TOKEN</code> ao acionar <code className="font-mono">/api/cicd/trigger</code>.
          </p>
          <pre
            className="rounded-lg p-3 font-mono text-[11px] overflow-x-auto border"
            style={{ background: 'var(--bg)', borderColor: 'var(--border)', color: 'var(--text)' }}
          >
{`curl -X POST \\
  -H "Authorization: Bearer ${rawToken.slice(0, 14)}..." \\
  -H "Content-Type: application/json" \\
  -d '{"projectId":"...","testPlanId":"...","maxParallel":4}' \\
  ${typeof window !== 'undefined' ? window.location.origin : 'https://seu-gostate'}/api/cicd/trigger`}
          </pre>
        </div>

        <button type="button" className="btn-primary w-full" onClick={onClose}>
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          <span>Já copiei, fechar</span>
        </button>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showNewModal, setShowNewModal] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['api-tokens'],
    queryFn: () => apiTokensApi.list(),
  });
  const tokens: ApiTokenItem[] = data?.data?.tokens ?? [];

  const remove = useMutation({
    mutationFn: (id: string) => apiTokensApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['api-tokens'] });
      setDeletingId(null);
    },
  });

  const handleCreate = (raw: string) => {
    setShowNewModal(false);
    setRawToken(raw);
  };

  return (
    <div className="page-shell page-transition">
      {showNewModal && (
        <NewTokenModal
          isAdmin={user?.role === 'admin'}
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreate}
        />
      )}
      {rawToken && <RevealTokenModal rawToken={rawToken} onClose={() => setRawToken(null)} />}

      <header className="page-header">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Governança & Credenciais
          </p>
          <h1 className="mt-0.5">Meu Perfil & API Tokens</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Dados da sua conta e tokens pessoais para pipelines CI/CD e integrações externas.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setShowNewModal(true)}
          disabled={tokens.length >= 20}
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          <span>Novo Token</span>
        </button>
      </header>

      {/* User Summary Card */}
      <section className="card p-4 sm:p-5 flex flex-wrap items-center gap-4" aria-label="Informações do usuário">
        <div
          className="w-12 h-12 rounded-xl flex items-center justify-center text-lg font-bold shrink-0"
          style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
        >
          {user?.name?.slice(0, 1)?.toUpperCase() || user?.email?.slice(0, 1)?.toUpperCase() || '?'}
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-semibold text-base truncate" style={{ color: 'var(--text)' }}>
            {user?.name || 'Usuário'}
          </p>
          <p className="text-sm truncate" style={{ color: 'var(--text-muted)' }}>
            {user?.email}
          </p>
        </div>
        <span
          className="inline-flex items-center gap-1.5 text-xs px-3 py-1 rounded-full font-semibold"
          style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
        >
          <Shield className="w-3.5 h-3.5" aria-hidden="true" />
          {user?.role === 'admin' ? 'Administrador' : user?.role === 'tester' ? 'QA / Testador' : user?.role}
        </span>
      </section>

      {/* Info Banner */}
      <div
        className="flex items-start gap-3 rounded-xl px-4 py-3 text-xs border"
        style={{ background: 'var(--surface-2)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
        <div className="space-y-1">
          <p>
            Tokens com prefixo <code className="font-mono font-semibold" style={{ color: 'var(--primary)' }}>gst_</code> autenticam chamadas em <code className="font-mono">/api/cicd/*</code> e endpoints autenticados via <code className="font-mono">Authorization: Bearer</code>.
          </p>
          <p>
            Limite de <strong style={{ color: 'var(--text)' }}>20 tokens ativos</strong> por conta. Tokens expirados são rejeitados automaticamente.
          </p>
        </div>
      </div>

      {/* Tokens List */}
      <section className="space-y-3" aria-labelledby="tokens-list-title">
        <div className="flex items-center justify-between">
          <h2 id="tokens-list-title" className="text-sm font-semibold flex items-center gap-2">
            <KeyRound className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Tokens ativos</span>
            <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--text-muted)' }}>
              ({tokens.length}/20)
            </span>
          </h2>
        </div>

        {isLoading ? (
          <div className="card p-8 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          </div>
        ) : tokens.length === 0 ? (
          <div className="card p-10 text-center space-y-3">
            <KeyRound className="w-10 h-10 mx-auto" style={{ color: 'var(--text-muted)', opacity: 0.6 }} aria-hidden="true" />
            <p className="font-semibold" style={{ color: 'var(--text)' }}>
              Nenhum token criado
            </p>
            <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
              Crie um token pessoal para acionar suítes via GitHub Actions, GitLab CI, Jenkins ou scripts locais.
            </p>
            <button type="button" className="btn-primary mx-auto" onClick={() => setShowNewModal(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Criar primeiro token</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2">
            {tokens.map((token) => {
              const expired = isExpired(token.expires_at);
              const scopes = parseScopes(token.scopes);
              return (
                <div
                  key={token.id}
                  className="card p-4 flex flex-wrap items-center gap-3"
                  style={{ opacity: expired ? 0.65 : 1 }}
                >
                  <div
                    className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      background: expired
                        ? 'color-mix(in srgb, var(--error) 14%, var(--surface-1))'
                        : 'var(--primary-dim)',
                      color: expired ? 'var(--error)' : 'var(--primary)',
                    }}
                  >
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-sm truncate" style={{ color: 'var(--text)' }}>
                        {token.name}
                      </span>
                      {expired && <span className="badge-failed">Expirado</span>}
                      {scopes.map((sc) => (
                        <span
                          key={sc}
                          className="text-[11px] font-mono px-2 py-0.5 rounded-md border"
                          style={{
                            background: 'var(--surface-2)',
                            borderColor: 'var(--border)',
                            color: 'var(--text-muted)',
                          }}
                        >
                          {sc}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 text-xs flex-wrap tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      <code className="font-mono" style={{ color: 'var(--primary)' }}>
                        {token.token_prefix}••••••••
                      </code>
                      <span>Criado: {formatDate(token.created_at)}</span>
                      {token.last_used_at && <span>Último uso: {formatDate(token.last_used_at)}</span>}
                      <span>{token.expires_at ? `Expira: ${formatDate(token.expires_at)}` : 'Sem expiração'}</span>
                    </div>
                  </div>

                  {deletingId === token.id ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        Revogar?
                      </span>
                      <button
                        type="button"
                        className="text-xs px-2.5 py-1.5 rounded-lg font-semibold text-white cursor-pointer disabled:opacity-50"
                        style={{ background: '#b91c1c' }}
                        onClick={() => remove.mutate(token.id)}
                        disabled={remove.isPending}
                      >
                        {remove.isPending ? <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" /> : 'Confirmar'}
                      </button>
                      <button
                        type="button"
                        className="btn-secondary min-h-8 px-2.5 py-1 text-xs"
                        onClick={() => setDeletingId(null)}
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="btn-ghost p-2 hover:text-[var(--error)]"
                      aria-label={`Revogar token ${token.name}`}
                      title="Revogar token"
                      onClick={() => setDeletingId(token.id)}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
