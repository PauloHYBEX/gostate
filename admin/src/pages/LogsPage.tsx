import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ScrollText,
  Loader2,
  X,
  Filter,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { auditApi, usersApi, AuditLogEntry, AdminUser } from '../api';
import { ToastBanner, ToastState } from '../components/Toast';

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
      second: '2-digit',
    }).format(new Date(normalized));
  } catch {
    return d;
  }
}

function normalizeIp(raw: string | null | undefined): string {
  if (!raw) return '—';
  if (raw === '::1' || raw === '::ffff:127.0.0.1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

const ACTION_TONE: Record<string, 'success' | 'primary' | 'error' | 'warning' | 'neutral'> = {
  create: 'success',
  provision: 'success',
  update: 'primary',
  settings: 'primary',
  sync: 'primary',
  login: 'primary',
  delete: 'error',
  revoke: 'error',
  cancel: 'warning',
};

const ENTITY_LABELS: Record<string, string> = {
  execution: 'Execução',
  execution_batch: 'Lote de Execução',
  project: 'Projeto',
  testcase: 'Caso de Teste',
  suite: 'Suíte',
  user: 'Usuário',
  schedule: 'Agendamento',
  agent: 'Agente',
  integration: 'Integração',
  settings: 'Configurações',
  qa_hub: 'QA Hub',
  api_token: 'API Token',
};

const PAGE_SIZE = 15;

function escapeCsv(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

function LogDetailModal({
  log,
  onClose,
}: {
  log: AuditLogEntry;
  onClose: () => void;
}) {
  const formattedDetail = useMemo(() => {
    if (!log.detail) return null;
    try {
      const parsed = JSON.parse(log.detail);
      return JSON.stringify(parsed, null, 2);
    } catch {
      return log.detail;
    }
  }, [log.detail]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="audit-detail-title"
        className="card w-full max-w-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: 'var(--border)' }}
        >
          <div>
            <span className="eyebrow">Inspeção de Auditoria</span>
            <h2 id="audit-detail-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              {ENTITY_LABELS[log.entity] || log.entity} · <span className="font-mono text-sm">{log.action}</span>
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar detalhes"
            className="btn-ghost !p-1.5"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[75vh] space-y-4 overflow-y-auto p-5 text-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="card-muted p-3">
              <p className="eyebrow">Data / Hora</p>
              <p className="mt-1 font-mono text-xs tabular-nums" style={{ color: 'var(--text)' }}>
                {formatDate(log.created_at)}
              </p>
            </div>
            <div className="card-muted p-3">
              <p className="eyebrow">Origem (IP)</p>
              <p className="mt-1 font-mono text-xs tabular-nums" style={{ color: 'var(--text)' }}>
                {normalizeIp(log.ip)}
              </p>
            </div>
            <div className="card-muted p-3">
              <p className="eyebrow">Usuário</p>
              <p className="mt-1 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                {log.user_name || 'Sistema'}
              </p>
              {log.user_email && (
                <p className="mt-0.5 font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                  {log.user_email}
                </p>
              )}
            </div>
            <div className="card-muted p-3">
              <p className="eyebrow">Entidade / ID</p>
              <p className="mt-1 text-xs font-semibold" style={{ color: 'var(--text)' }}>
                {ENTITY_LABELS[log.entity] || log.entity}
              </p>
              <p className="mt-0.5 break-all font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                {log.entity_id || '—'}
              </p>
            </div>
          </div>

          <div>
            <p className="eyebrow mb-1.5">Payload / Detalhes</p>
            {formattedDetail ? (
              <pre className="code-block max-h-64 overflow-auto p-3.5 text-xs leading-relaxed whitespace-pre-wrap break-words">
                {formattedDetail}
              </pre>
            ) : (
              <div className="card-muted p-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                Sem detalhes adicionais registrados para este evento.
              </div>
            )}
          </div>
        </div>

        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{ borderColor: 'var(--border)' }}
        >
          <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
            ID: {log.id}
          </span>
          <button type="button" className="btn-secondary !min-h-9 text-xs" onClick={onClose}>
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LogsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [exporting, setExporting] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const entityFilter = searchParams.get('entity') || '';
  const actionFilter = searchParams.get('action') || '';
  const userFilter = searchParams.get('user_id') || '';
  const rawPage = Number(searchParams.get('page') || '1');
  const page = Number.isFinite(rawPage) && rawPage >= 1 ? Math.floor(rawPage) - 1 : 0;

  const updateFilter = (key: 'entity' | 'action' | 'user_id' | 'page', value: string) => {
    const next = new URLSearchParams(searchParams);
    if (!value || (key === 'page' && value === '1')) {
      next.delete(key);
    } else {
      next.set(key, value);
    }
    if (key !== 'page') {
      next.delete('page');
    }
    setSearchParams(next, { replace: true });
  };

  const clearFilters = () => {
    setSearchParams({}, { replace: true });
  };

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-logs', entityFilter, actionFilter, userFilter, page],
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
    queryKey: ['admin-users-audit'],
    queryFn: () => usersApi.list(),
  });

  const users: AdminUser[] = usersData?.data?.users || [];
  const logs: AuditLogEntry[] = data?.data?.logs || [];
  const total: number = data?.data?.total || 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const hasFilters = !!(entityFilter || actionFilter || userFilter);

  const exportCsv = async () => {
    setExporting(true);
    try {
      const res = await auditApi.list({
        entity: entityFilter || undefined,
        action: actionFilter || undefined,
        user_id: userFilter || undefined,
        limit: 1000,
        offset: 0,
      });
      const rows = res.data.logs || [];
      const header = ['id', 'created_at', 'user_name', 'user_email', 'action', 'entity', 'entity_id', 'detail', 'ip'];
      const lines = [
        header.join(','),
        ...rows.map((r) =>
          [
            escapeCsv(r.id),
            escapeCsv(r.created_at),
            escapeCsv(r.user_name || 'Sistema'),
            escapeCsv(r.user_email || ''),
            escapeCsv(r.action),
            escapeCsv(r.entity),
            escapeCsv(r.entity_id || ''),
            escapeCsv(r.detail || ''),
            escapeCsv(normalizeIp(r.ip)),
          ].join(',')
        ),
      ];
      const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `gostate-audit-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      setToast({ message: `${rows.length} registro(s) exportado(s) em CSV.`, tone: 'success' });
      setTimeout(() => setToast(null), 3000);
    } catch {
      setToast({ message: 'Erro ao exportar CSV de auditoria.', tone: 'error' });
      setTimeout(() => setToast(null), 3500);
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />
      {selectedLog && <LogDetailModal log={selectedLog} onClose={() => setSelectedLog(null)} />}

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Segurança & Rastreabilidade</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <ScrollText className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Logs de Auditoria</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Histórico imutável de operações administrativas e eventos de segurança ({total.toLocaleString('pt-BR')} registro{total === 1 ? '' : 's'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            className="btn-secondary !min-h-9 text-xs"
            onClick={() => refetch()}
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            className="btn-secondary"
            onClick={exportCsv}
            disabled={exporting || total === 0}
          >
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Exportar CSV</span>
          </button>
        </div>
      </header>

      {/* Filters (persisted in URL) */}
      <div className="surface-bar grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor="audit-entity" className="field-label mb-1 flex items-center gap-1.5 text-xs">
            <Filter className="h-3.5 w-3.5" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
            <span>Entidade</span>
          </label>
          <select
            id="audit-entity"
            className="input"
            value={entityFilter}
            onChange={(e) => updateFilter('entity', e.target.value)}
          >
            <option value="">Todas as entidades</option>
            {Object.entries(ENTITY_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audit-action" className="field-label mb-1 text-xs">
            Ação
          </label>
          <select
            id="audit-action"
            className="input"
            value={actionFilter}
            onChange={(e) => updateFilter('action', e.target.value)}
          >
            <option value="">Todas as ações</option>
            {['create', 'update', 'delete', 'cancel', 'login', 'provision', 'sync'].map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="audit-user" className="field-label mb-1 text-xs">
            Usuário
          </label>
          <select
            id="audit-user"
            className="input"
            value={userFilter}
            onChange={(e) => updateFilter('user_id', e.target.value)}
          >
            <option value="">Todos os usuários</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name || u.email}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-end justify-between gap-2">
          {hasFilters ? (
            <button type="button" className="btn-secondary w-full" onClick={clearFilters}>
              <X className="h-4 w-4" aria-hidden="true" />
              <span>Limpar filtros</span>
            </button>
          ) : (
            <div className="flex h-10 w-full items-center justify-end text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              {total.toLocaleString('pt-BR')} resultado{total === 1 ? '' : 's'}
            </div>
          )}
        </div>
      </div>

      {/* Table */}
      {isLoading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Carregando logs de auditoria...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--error)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível consultar os logs de auditoria.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="card p-12 text-center space-y-2">
          <ScrollText className="mx-auto h-9 w-9" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Nenhum registro encontrado
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Eventos administrativos e de execução aparecerão aqui conforme ocorrerem.
          </p>
        </div>
      ) : (
        <div className="table-shell">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr>
                  <th className="table-th">Quando</th>
                  <th className="table-th">Usuário</th>
                  <th className="table-th">Ação</th>
                  <th className="table-th">Entidade</th>
                  <th className="table-th">Detalhe</th>
                  <th className="table-th">IP</th>
                  <th className="table-th text-right">Inspecionar</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => (
                  <tr key={log.id} className="table-row">
                    <td className="px-4 py-3 font-mono text-xs whitespace-nowrap tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {formatDate(log.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-semibold" style={{ color: 'var(--text)' }}>
                        {log.user_name || 'Sistema'}
                      </p>
                      {log.user_email && (
                        <p className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          {log.user_email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span className="status-pill font-mono" data-tone={ACTION_TONE[log.action] || 'neutral'}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-xs font-medium" style={{ color: 'var(--text)' }}>
                        {ENTITY_LABELS[log.entity] || log.entity}
                      </p>
                      {log.entity_id && (
                        <code className="block font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                          #{log.entity_id.slice(0, 8)}
                        </code>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <span
                        className="block truncate font-mono text-xs"
                        style={{ color: 'var(--text-muted)' }}
                        title={log.detail || ''}
                      >
                        {log.detail || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
                      {normalizeIp(log.ip)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        className="btn-ghost !px-2.5 !py-1 text-xs"
                        onClick={() => setSelectedLog(log)}
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Detalhes</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div
            className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-3"
            style={{ borderColor: 'var(--border)' }}
          >
            <span className="text-xs tabular-nums" style={{ color: 'var(--text-muted)' }}>
              Página {page + 1} de {totalPages} · {total.toLocaleString('pt-BR')} registros
            </span>

            <div className="flex items-center gap-1">
              <button
                type="button"
                className="btn-secondary !min-h-8 !px-2.5 text-xs"
                disabled={page === 0}
                onClick={() => updateFilter('page', String(page))}
              >
                <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Anterior</span>
              </button>

              {Array.from({ length: Math.min(totalPages, 7) }, (_, i) => {
                let p: number;
                if (totalPages <= 7) p = i;
                else if (page < 4) p = i < 5 ? i : i === 5 ? -1 : totalPages - 1;
                else if (page > totalPages - 5) p = i === 0 ? 0 : i === 1 ? -1 : totalPages - 7 + i;
                else p = i === 0 ? 0 : i === 1 ? -1 : i === 2 ? page - 1 : i === 3 ? page : i === 4 ? page + 1 : i === 5 ? -1 : totalPages - 1;

                if (p === -1) {
                  return (
                    <span key={`ellipsis-${i}`} className="px-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
                      …
                    </span>
                  );
                }

                const active = p === page;
                return (
                  <button
                    key={p}
                    type="button"
                    aria-current={active ? 'page' : undefined}
                    onClick={() => updateFilter('page', String(p + 1))}
                    className="h-8 min-w-[2rem] rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                    style={
                      active
                        ? { background: 'var(--action)', color: '#ffffff' }
                        : { color: 'var(--text-muted)' }
                    }
                  >
                    {p + 1}
                  </button>
                );
              })}

              <button
                type="button"
                className="btn-secondary !min-h-8 !px-2.5 text-xs"
                disabled={page >= totalPages - 1}
                onClick={() => updateFilter('page', String(page + 2))}
              >
                <span>Próxima</span>
                <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
