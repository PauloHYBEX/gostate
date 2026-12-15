import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { auditApi, usersApi } from '../lib/api';
import { formatDate } from '../lib/utils';
import { ScrollText, Loader2, X, Filter, ChevronLeft, ChevronRight } from 'lucide-react';

const ACTION_COLORS: Record<string, string> = {
  create: 'text-green-400 bg-green-500/10 border-green-500/20',
  update: 'text-blue-400 bg-blue-500/10 border-blue-500/20',
  delete: 'text-red-400 bg-red-500/10 border-red-500/20',
  cancel: 'text-orange-400 bg-orange-500/10 border-orange-500/20',
  login:  'text-teal-400 bg-teal-500/10 border-teal-500/20',
};

const ENTITY_LABELS: Record<string, string> = {
  execution:   'Execução',
  project:     'Projeto',
  testcase:    'Caso de Teste',
  suite:       'Suite',
  user:        'Usuário',
  schedule:    'Agendamento',
  agent:       'Agente',
  integration: 'Integração',
};

function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return '—';
  if (raw === '::1' || raw === '::ffff:127.0.0.1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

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
  const page = Number.isSafeInteger(requestedPage * PAGE_SIZE) && requestedPage >= 1 && Number.isInteger(requestedPage)
    ? requestedPage - 1 : 0;

  const { data, isLoading, isError } = useQuery({
    queryKey: ['audit', entityFilter, actionFilter, userFilter, page],
    queryFn: () => auditApi.list({
      entity:  entityFilter || undefined,
      action:  actionFilter || undefined,
      user_id: userFilter   || undefined,
      limit:   PAGE_SIZE,
      offset:  page * PAGE_SIZE,
    }),
  });

  const { data: usersData } = useQuery({
    queryKey: ['users-simple'],
    queryFn: () => usersApi.list(),
  });
  const users: any[] = usersData?.data?.users || [];

  const logs: any[]   = data?.data?.logs  || [];
  const total: number = data?.data?.total || 0;
  const totalPages    = Math.max(1, Math.ceil(total / PAGE_SIZE));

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
  const hasFilters   = !!(entityFilter || actionFilter || userFilter);

  return (
    <div className="page-shell-wide">
      <header className="page-header">
        <div>
          <h1>Auditoria</h1>
          <p className="mt-1 text-sm text-text-muted">Ações registradas por usuário</p>
        </div>
      </header>

      {/* Filters */}
      <div className="card p-3 flex items-center gap-3 flex-wrap">
        <Filter className="w-3.5 h-3.5 flex-shrink-0" style={{ color: 'var(--text-muted)' }} />

        <select aria-label="Entidade" className="input text-sm py-1.5 w-36 max-w-full" value={entityFilter}
          onChange={e => setFilter('entity', e.target.value)}>
          <option value="">Entidade</option>
          {Object.entries(ENTITY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>

        <select aria-label="Ação" className="input text-sm py-1.5 w-36 max-w-full" value={actionFilter}
          onChange={e => setFilter('action', e.target.value)}>
          <option value="">Ação</option>
          {ACTIONS.map(a => (
            <option key={a} value={a}>{a}</option>
          ))}
        </select>

        <select aria-label="Usuário" className="input text-sm py-1.5 w-48 max-w-full" value={userFilter}
          onChange={e => setFilter('user_id', e.target.value)}>
          <option value="">Usuário</option>
          {users.map((u: any) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
        </select>

        {hasFilters && (
          <button className="flex items-center gap-1 text-xs px-2 py-1.5 rounded-lg hover:bg-red-500/10 text-red-400 transition-colors" onClick={() => setParams({})}>
            <X className="w-3 h-3" /> Limpar filtros
          </button>
        )}

        <div className="ml-auto text-xs" style={{ color: 'var(--text-muted)' }}>
          {total} resultado{total !== 1 ? 's' : ''}
        </div>
      </div>

      {/* Table */}
      {isError ? <p role="alert">Não foi possível carregar a auditoria.</p> : isLoading ? (
        <div className="flex justify-center py-12">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--text-muted)' }} />
        </div>
      ) : page >= totalPages ? (
        <div className="card p-4">
          <p role="status">Esta página não está disponível para os filtros atuais.</p>
          <button className="btn-ghost mt-2" onClick={() => setPage(0)}>Voltar à primeira página</button>
        </div>
      ) : logs.length === 0 ? (
        <div className="card p-12 text-center">
          <ScrollText className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--text-muted)' }} />
          <p className="font-medium" style={{ color: 'var(--text-muted)' }}>Nenhum registro de log</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            Ações como criar execuções, projetos e usuários serão registradas aqui
          </p>
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--border)' }}>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Quando</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Usuário</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Ação</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Entidade</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider w-1/3" style={{ color: 'var(--text-muted)' }}>Detalhe</th>
                  <th className="px-4 py-3 text-left text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>IP</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log, i) => (
                  <tr key={log.id}
                    className="border-b transition-colors"
                    style={{ borderColor: 'var(--border)' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td className="px-4 py-2.5 text-xs whitespace-nowrap" style={{ color: 'var(--text-muted)' }}>
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs font-medium" style={{ color: 'var(--text)' }}>{log.user_name || '—'}</p>
                      {log.user_email && (
                        <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>{log.user_email}</p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`text-xs px-2 py-0.5 rounded-full border font-medium ${ACTION_COLORS[log.action] || 'text-slate-400 bg-slate-500/10 border-slate-500/20'}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="text-xs" style={{ color: 'var(--text)' }}>{ENTITY_LABELS[log.entity] || log.entity}</p>
                      {log.entity_id && (
                        <code className="block text-xs font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          #{log.entity_id.slice(0, 8)}
                        </code>
                      )}
                    </td>
                    <td className="px-4 py-2.5 max-w-xs">
                      <span className="text-xs block truncate" style={{ color: 'var(--text-muted)' }} title={log.detail || ''}>
                        {log.detail || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="text-xs font-mono" style={{ color: 'var(--text-muted)' }}>
                        {normalizeIp(log.ip)}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination — always visible */}
          <div className="flex items-center justify-between px-4 py-3 border-t" style={{ borderColor: 'var(--border)' }}>
            <span className="text-xs" style={{ color: 'var(--text-muted)' }}>
              Pág. {page + 1} de {totalPages} · {total} total
            </span>
            <div className="flex items-center gap-1">
              <button
                className="flex items-center gap-1 text-xs btn-ghost py-1.5 px-3 disabled:opacity-30"
                disabled={page === 0}
                onClick={() => setPage(page - 1)}
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Anterior
              </button>

              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let p: number;
                if (totalPages <= 7) {
                  p = i;
                } else if (page < 4) {
                  p = i < 5 ? i : (i === 5 ? -1 : totalPages - 1);
                } else if (page > totalPages - 5) {
                  p = i === 0 ? 0 : (i === 1 ? -1 : totalPages - 7 + i);
                } else {
                  p = i === 0 ? 0 : i === 1 ? -1 : i === 2 ? page - 1 : i === 3 ? page : i === 4 ? page + 1 : i === 5 ? -1 : totalPages - 1;
                }
                if (p === -1) return <span key={i} className="text-xs px-1" style={{ color: 'var(--text-muted)' }}>…</span>;
                return (
                  <button key={i}
                    className={`text-xs w-7 h-7 rounded-lg transition-colors font-medium ${p === page ? 'bg-cyan-500/20 text-cyan-400' : 'btn-ghost'}`}
                    onClick={() => setPage(p)}
                  >
                    {p + 1}
                  </button>
                );
              })}

              <button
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
