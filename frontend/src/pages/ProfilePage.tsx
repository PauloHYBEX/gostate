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
  RefreshCw,
  Shield,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { apiTokensApi, type ApiTokenItem } from '../lib/api';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { extractApiError } from '@shared/formatters';

const AVAILABLE_SCOPES = [
  { id: 'ci:trigger', label: 'Disparar CI/CD (ci:trigger)', hideForViewer: true },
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
  isViewer,
  onClose,
  onCreate,
}: {
  isAdmin: boolean;
  isViewer: boolean;
  onClose: () => void;
  onCreate: (raw: string) => void;
}) {
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [expires, setExpires] = useState('');
  const [scopes, setScopes] = useState<string[]>(
    isViewer ? ['read:reports'] : ['ci:trigger', 'read:reports']
  );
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
    onError: (err: unknown) => {
      setError(extractApiError(err, 'Erro ao criar token.'));
    },
  });

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Credenciais"
      title="Novo API Token"
      size="sm"
      footer={
        <>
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
        </>
      }
    >
      <div className="p-5 space-y-3.5">
        <div>
          <label
            htmlFor="token-name-input"
            className="oc-label"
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
          <span className="oc-label">
            Escopos permitidos
          </span>
          <div className="space-y-1.5">
            {AVAILABLE_SCOPES.filter((s) => (!s.adminOnly || isAdmin) && (!s.hideForViewer || !isViewer)).map((scope) => (
              <label
                key={scope.id}
                className="flex items-center gap-2.5 rounded-[4px] border px-3 py-2 text-xs cursor-pointer hover:bg-[var(--deep)]"
                style={{ borderColor: 'var(--hair)' }}
              >
                <input
                  type="checkbox"
                  checked={scopes.includes(scope.id)}
                  onChange={() => toggleScope(scope.id)}
                  className="accent-[#dc2626]"
                />
                <span style={{ color: 'var(--ink)' }}>{scope.label}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label
            htmlFor="token-expires-input"
            className="oc-label"
          >
            Expiração <span className="font-normal text-[var(--muted)]">(opcional)</span>
          </label>
          <input
            id="token-expires-input"
            className="input"
            type="datetime-local"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
          />
        </div>

        {error && (
          <div
            role="alert"
            className="flex items-center gap-2 font-mono text-xs rounded-[4px] px-3 py-2 border"
            style={{
              background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
              borderColor: 'color-mix(in srgb, var(--brand) 36%, var(--hair))',
              color: 'var(--brand)',
            }}
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </TechnicalDialog>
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
    <TechnicalDialog
      open
      onClose={onClose}
      eyebrow="Token Gerado"
      title="Token criado com sucesso"
      size="md"
      footer={
        <button type="button" className="btn-primary w-full" onClick={onClose}>
          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
          <span>Já copiei, fechar</span>
        </button>
      }
    >
      <div className="p-5 space-y-4">
        <div
          className="flex items-start gap-2.5 rounded-[4px] px-3 py-2.5 text-xs border"
          style={{
            background: 'color-mix(in srgb, var(--amber) 10%, var(--pane-solid))',
            borderColor: 'color-mix(in srgb, var(--amber) 36%, var(--hair))',
            color: 'var(--amber)',
          }}
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Copie este token agora. Por segurança, ele não será exibido novamente.</span>
        </div>

        <div className="oc-pane overflow-hidden">
          <div className="oc-pane-head">
            <span className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
              BEARER TOKEN
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn-ghost p-1"
                onClick={() => setVisible((v) => !v)}
                aria-label={visible ? 'Ocultar token' : 'Mostrar token'}
              >
                {visible ? <EyeOff className="w-3.5 h-3.5" aria-hidden="true" /> : <Eye className="w-3.5 h-3.5" aria-hidden="true" />}
              </button>
              <button
                type="button"
                className="inline-flex items-center gap-1 px-2 py-1 rounded text-xs font-mono hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                style={{ color: copied ? 'var(--emerald)' : 'var(--ink)' }}
                onClick={copy}
              >
                {copied ? <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{copied ? 'Copiado' : 'Copiar'}</span>
              </button>
            </div>
          </div>
          <div className="p-4 font-mono text-xs sm:text-sm break-all select-all" style={{ color: 'var(--cyan)' }}>
            {visible ? rawToken : rawToken.slice(0, 12) + '•'.repeat(Math.max(12, rawToken.length - 12))}
          </div>
        </div>

        <div className="oc-pane p-4 space-y-2 text-xs">
          <p className="font-mono font-semibold" style={{ color: 'var(--ink)' }}>
            Uso no CI/CD
          </p>
          <p className="prose-copy" style={{ color: 'var(--muted-2)' }}>
            Envie <code className="font-mono" style={{ color: 'var(--cyan)' }}>Authorization: Bearer SEU_TOKEN</code> ao acionar <code className="font-mono">/api/cicd/trigger</code>.
          </p>
          <pre
            className="rounded-[4px] p-3 font-mono text-[11px] overflow-x-auto border"
            style={{ background: 'var(--bg)', borderColor: 'var(--hair)', color: 'var(--ink)' }}
          >
{`curl -X POST \\
  -H "Authorization: Bearer ${rawToken.slice(0, 14)}..." \\
  -H "Content-Type: application/json" \\
  -d '{"projectId":"...","testPlanId":"...","maxParallel":4}' \\
  ${typeof window !== 'undefined' ? window.location.origin : 'https://seu-gostate'}/api/cicd/trigger`}
          </pre>
        </div>
      </div>
    </TechnicalDialog>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [showNewModal, setShowNewModal] = useState(false);
  const [rawToken, setRawToken] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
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
          isViewer={user?.role === 'viewer'}
          onClose={() => setShowNewModal(false)}
          onCreate={handleCreate}
        />
      )}
      {rawToken && <RevealTokenModal rawToken={rawToken} onClose={() => setRawToken(null)} />}

      <header className="page-header">
        <div className="min-w-0">
          <span className="oc-eyebrow mb-1.5">Governança & Credenciais</span>
          <h1>Meu Perfil & API Tokens</h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Dados da sua conta e tokens pessoais para pipelines CI/CD e automação via CLI.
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

      {/* User Ribbon */}
      <section className="oc-ribbon" aria-label="Informações do usuário">
        <div>
          <p className="oc-eyebrow">Operador</p>
          <p className="font-mono text-sm font-semibold mt-1.5 truncate" style={{ color: 'var(--ink)' }}>
            {user?.name || 'Usuário'}
          </p>
        </div>
        <div>
          <p className="oc-eyebrow">E-mail</p>
          <p className="font-mono text-sm mt-1.5 truncate" style={{ color: 'var(--muted-2)' }}>
            {user?.email}
          </p>
        </div>
        <div>
          <p className="oc-eyebrow">Papel</p>
          <div className="mt-1.5">
            <span className="oc-role-badge" data-tone={user?.role === 'admin' ? 'rose' : 'cyan'}>
              <Shield className="w-3 h-3" aria-hidden="true" />
              {user?.role === 'admin' ? 'Administrador' : user?.role === 'tester' ? 'QA / Testador' : user?.role}
            </span>
          </div>
        </div>
      </section>

      <div
        className="oc-pane flex items-start gap-3 px-4 py-3 text-xs"
        style={{ color: 'var(--muted-2)' }}
      >
        <Info className="w-4 h-4 shrink-0 mt-0.5" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
        <div className="prose-copy space-y-1">
          <p>
            Tokens <code className="font-mono font-semibold" style={{ color: 'var(--cyan)' }}>gst_</code> autenticam <code className="font-mono">/api/cicd/*</code> e endpoints via <code className="font-mono">Authorization: Bearer</code>.
          </p>
          <p>
            Limite de <strong style={{ color: 'var(--ink)' }}>20 tokens ativos</strong> por conta. Tokens expirados são rejeitados automaticamente.
          </p>
        </div>
      </div>

      {/* Swiss Ledger Token List */}
      <section className="oc-ledger" aria-labelledby="tokens-list-title">
        <div className="oc-pane-head">
          <span id="tokens-list-title" className="inline-flex items-center gap-2">
            <KeyRound className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            TOKENS ATIVOS
          </span>
          <span className="font-mono text-[11px] tabular-nums" style={{ color: 'var(--muted)' }}>
            {tokens.length} / 20
          </span>
        </div>

        {isLoading ? (
          <div className="p-8 flex justify-center">
            <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          </div>
        ) : isError ? (
          <div
            role="alert"
            className="p-5 flex items-center justify-between gap-3 font-mono text-xs"
            style={{ color: 'var(--brand)' }}
          >
            <span className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              Não foi possível carregar os API tokens.
            </span>
            <button
              type="button"
              className="btn-secondary min-h-8 py-1 px-2.5 text-xs"
              onClick={() => void refetch()}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Tentar novamente
            </button>
          </div>
        ) : tokens.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <KeyRound className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
              Nenhum token criado
            </p>
            <p className="prose-copy text-xs max-w-md mx-auto" style={{ color: 'var(--muted-2)' }}>
              Crie um token pessoal para acionar suítes via GitHub Actions, GitLab CI, Jenkins ou scripts locais.
            </p>
            <button type="button" className="btn-primary mx-auto" onClick={() => setShowNewModal(true)}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Criar primeiro token</span>
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--hair)]">
            {tokens.map((token) => {
              const expired = isExpired(token.expires_at);
              const scopes = parseScopes(token.scopes);
              return (
                <li
                  key={token.id}
                  className="px-4 py-3 flex flex-wrap items-center gap-3 hover:bg-[var(--deep)] transition-colors"
                  style={{ opacity: expired ? 0.65 : 1 }}
                >
                  <KeyRound
                    className="w-4 h-4 shrink-0"
                    style={{ color: expired ? 'var(--brand)' : 'var(--cyan)' }}
                    aria-hidden="true"
                  />

                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-xs sm:text-sm truncate" style={{ color: 'var(--ink)' }}>
                        {token.name}
                      </span>
                      {expired && <span className="badge-failed">EXPIRADO</span>}
                      {scopes.map((sc) => (
                        <span key={sc} className="oc-role-badge">
                          {sc}
                        </span>
                      ))}
                    </div>
                    <div className="flex items-center gap-3 font-mono text-[11px] flex-wrap tabular-nums" style={{ color: 'var(--muted)' }}>
                      <code style={{ color: 'var(--cyan)' }}>{token.token_prefix}••••••••</code>
                      <span>Criado: {formatDate(token.created_at)}</span>
                      {token.last_used_at && <span>Último uso: {formatDate(token.last_used_at)}</span>}
                      <span>{token.expires_at ? `Expira: ${formatDate(token.expires_at)}` : 'Sem expiração'}</span>
                    </div>
                  </div>

                  {deletingId === token.id ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
                        Revogar?
                      </span>
                      <button
                        type="button"
                        className="btn-primary min-h-8 px-2.5 py-1 text-xs"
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
                      className="btn-ghost p-1.5 hover:text-[var(--brand)]"
                      aria-label={`Revogar token ${token.name}`}
                      title="Revogar token"
                      onClick={() => setDeletingId(token.id)}
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
