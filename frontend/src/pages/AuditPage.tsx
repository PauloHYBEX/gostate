import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { auditApi, usersApi } from '../lib/api';
import { formatDate, normalizeIp } from '@shared/formatters';
import { ScrollText, Loader2, X, Filter, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';

type AuditUser = Awaited<ReturnType<typeof usersApi.list>>['data']['users'][number];
type AuditLog = Awaited<ReturnType<typeof auditApi.list>>['data']['logs'][number];

const ACTION_TONES: Record<string, string> = {
  create: 'emerald',
  update: 'cyan',
  delete: 'crimson',
  cancel: 'amber',
  login: 'rose',
};

const ENTITY_LABELS: Record<string, string> = {
  execution: 'Execução',
  project: 'Projeto',
  testcase: 'Caso de Teste',
  suite: 'Suite',
  user: 'Usuário',
  schedule: 'Agendamento',
  agent: 'Agente',
  integration: 'Integração',
};

const PAGE_SIZE = 10;
const ACTIONS = ['create', 'update', 'delete', 'cancel', 'login'];

export default function AuditPage() {
  const [params, setParams] = useSearchParams();
  const entity = params.get('entity') ?? '';
  const action = params.get('action') ?? '';
  const entityFilter = Object.keys(ENTITY_LABELS).includes(entity) ? entity : '';
  const actionFilter = ACTIONS.includes(action) ? action : '';
  const userFilter = params.get('user_id') ?? '';
  const requestedPage = Number(params.get('page'));
  const page =
    Number.isSafeInteger(requestedPage * PAGE_SIZE) && requestedPage >= 1 && Number.isInteger(requestedPage)
      ? requestedPage - 1
      : 0;

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['audit', entityFilter, actionFilter, userFilter, page],
    queryFn: () =>
      auditApi.list({
        entity: entityFilter || undefined,
        action: actionFilter || undefined,
        user_id: userFilter || undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      }),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users-simple'],
    queryFn: () => usersApi.list(),
  });
  const users: AuditUser[] = usersData?.data?.users || [];

  const logs: AuditLog[] = data?.data?.logs || [];
  const total: number = data?.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  function setFilter(key: 'entity' | 'action' | 'user_id', value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    next.delete('page');
    setParams(next);
  }

  function setPage(index: number) {
    const next = new URLSearchParams(params);
    if (index > 0) next.set('page', String(index + 1));
    else next.delete('page');
    setParams(next);
  }
  const hasFilters = !!(entityFilter || actionFilter || userFilter);

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Governança · Logs</span>
          <h1>Auditoria</h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Ações registradas por usuário e endpoint.
          </p>
        </div>
      </header>

      <div className="surface-bar flex items-center gap-3 flex-wrap">
        <Filter className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--muted)' }} />

        <select
          aria-label="Entidade"
          className="input text-xs py-1.5 w-36 max-w-full"
          value={entityFilter}
          onChange={(e) => setFilter('entity', e.target.value)}
        >
          <option value="">Entidade</option>
          {Object.entries(ENTITY_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>

        <select
          aria-label="Ação"
          className="input text-xs py-1.5 w-36 max-w-full"
          value={actionFilter}
          onChange={(e) => setFilter('action', e.target.value)}
        >
          <option value="">Ação</option>
          {ACTIONS.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <select
          aria-label="Usuário"
          className="input text-xs py-1.5 w-48 max-w-full"
          value={userFilter}
          onChange={(e) => setFilter('user_id', e.target.value)}
        >
          <option value="">Usuário</option>
          {users.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name || u.email}
            </option>
          ))}
        </select>

        {hasFilters && (
          <button
            type="button"
            className="btn-secondary min-h-8 px-2.5 py-1 text-xs"
            style={{ color: 'var(--brand)' }}
            onClick={() => setParams({})}
          >
            <X className="w-3 h-3" /> Limpar filtros
          </button>
        )}

        <div className="ml-auto font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
          {total} REGISTRO{total !== 1 ? 'S' : ''}
        </div>
      </div>

      {isError ? (
        <div
          role="alert"
          className="oc-pane p-4 flex items-center justify-between gap-3 font-mono text-xs"
          style={{ color: 'var(--brand)' }}
        >
          <span>Não foi possível carregar a auditoria.</span>
          <button
            type="button"
            className="btn-secondary min-h-8 py-1 px-2.5 text-xs"
            onClick={() => void refetch()}
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : page >= totalPages ? (
        <div className="oc-pane p-4">
          <p role="status" className="font-mono text-xs">Esta página não está disponível para os filtros atuais.</p>
          <button type="button" className="btn-secondary mt-2" onClick={() => setPage(0)}>
            Voltar à primeira página
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <ScrollText className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhum registro de log</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Ações como criar execuções, projetos e usuários serão registradas aqui.
          </p>
        </div>
      ) : (
        <div className="oc-ledger cv-auto">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3 text-left">Quando</th>
                  <th className="px-4 py-3 text-left">Usuário</th>
                  <th className="px-4 py-3 text-left">Ação</th>
                  <th className="px-4 py-3 text-left">Entidade</th>
                  <th className="px-4 py-3 text-left w-1/3">Detalhe</th>
                  <th className="px-4 py-3 text-left">IP</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hair)]">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-[var(--deep)] transition-colors">
                    <td className="px-4 py-2.5 font-mono text-xs whitespace-nowrap tabular-nums" style={{ color: 'var(--muted)' }}>
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs font-medium">{log.user_name || '—'}</p>
                      {log.user_email && (
                        <p className="font-mono text-[11px] mt-0.5" style={{ color: 'var(--muted)' }}>
                          {log.user_email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="oc-role-badge" data-tone={ACTION_TONES[log.action] || 'neutral'}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs">{ENTITY_LABELS[log.entity] || log.entity}</p>
                      {log.entity_id && (
                        <code className="block text-[11px] font-mono mt-0.5" style={{ color: 'var(--muted)' }}>
                          #{log.entity_id.slice(0, 8)}
                        </code>
                      )}
                    </td>
                    <td className="px-4 py-2.5 max-w-xs">
                      <span className="text-xs block truncate" style={{ color: 'var(--muted-2)' }} title={log.detail || ''}>
                        {log.detail || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-xs font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
                        {normalizeIp(log.ip)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between px-4 py-3 border-t font-mono" style={{ borderColor: 'var(--hair)' }}>
            <span className="text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
              Pág. {page + 1} de {totalPages} · {total} total
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                className="flex items-center gap-1 text-xs btn-ghost py-1.5 px-3 disabled:opacity-30"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>

              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let p: number;
                if (totalPages <= 7) p = i;
                else if (page < 4) p = i < 5 ? i : i === 5 ? -1 : totalPages - 1;
                else if (page > totalPages - 5) p = i === 0 ? 0 : i === 1 ? -1 : totalPages - 7 + i;
                else p = i === 0 ? 0 : i === 1 ? -1 : i === 2 ? page - 1 : i === 3 ? page : i === 4 ? page + 1 : i === 5 ? -1 : totalPages - 1;
                if (p === -1) return <span key={i} className="text-xs px-1" style={{ color: 'var(--muted)' }}>…</span>;
                return (
                  <button
                    key={i}
                    type="button"
                    className="text-xs w-7 h-7 rounded-[4px] transition-colors font-mono font-medium cursor-pointer"
                    style={
                      p === page
                        ? { background: 'var(--primary-dim)', color: 'var(--brand)', border: '1px solid var(--brand)' }
                        : { color: 'var(--muted-2)' }
                    }
                    onClick={() => setPage(p)}
                  >
                    {p + 1}
                  </button>
                );
              })}

              <button
                type="button"
                className="flex items-center gap-1 text-xs btn-ghost py-1.5 px-3 disabled:opacity-30"
                disabled={page >= totalPages - 1}
                onClick={() => setPage(page + 1)}
              >
                Próxima <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
