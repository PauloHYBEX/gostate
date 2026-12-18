import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertTriangle,
  Download,
  Eye,
  Filter,
  Loader2,
  RefreshCw,
  ScrollText,
  X,
} from 'lucide-react';
import { formatDateTime, normalizeIp, extractApiError } from '@shared';
import { AdminUser, auditApi, AuditLogEntry, usersApi } from '../api';
import { useToast } from '../components/Toast';
import { ACTION_TONE, ENTITY_LABELS, LogDetailDialog } from '../features/logs/LogDetailDialog';
import { LogsPagination } from '../features/logs/LogsPagination';

const PAGE_SIZE = 15;

function escapeCsv(value: unknown): string {
  const s = value === null || value === undefined ? '' : String(value);
  return `"${s.replace(/"/g, '""')}"`;
}

export default function LogsPage() {
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [exporting, setExporting] = useState(false);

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
      notify(`${rows.length} registro(s) exportado(s) em CSV.`, 'success');
    } catch (err: unknown) {
      notify(extractApiError(err, 'Erro ao exportar CSV de auditoria.'), 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="admin-page">
      <LogDetailDialog log={selectedLog} onClose={() => setSelectedLog(null)} />

      <header className="page-header">
        <div>
          <span className="eyebrow">Segurança & Rastreabilidade · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <ScrollText className="h-5 w-5 shrink-0" style={{ color: 'var(--rose)' }} aria-hidden="true" />
            <span>Logs de Auditoria</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Histórico imutável de operações administrativas e eventos de segurança ({total.toLocaleString('pt-BR')} registro{total === 1 ? '' : 's'}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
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

      <div className="surface-bar grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div>
          <label htmlFor="audit-entity" className="field-label mb-1 flex items-center gap-1.5">
            <Filter className="h-3 w-3" style={{ color: 'var(--muted)' }} aria-hidden="true" />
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
          <label htmlFor="audit-action" className="field-label mb-1">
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
          <label htmlFor="audit-user" className="field-label mb-1">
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
            <div className="flex h-9 w-full items-center justify-end font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
              {total.toLocaleString('pt-BR')} resultado{total === 1 ? '' : 's'}
            </div>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="oc-pane flex items-center justify-center gap-2 py-16 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>CARREGANDO LOGS DE AUDITORIA...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível consultar os logs de auditoria.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : logs.length === 0 ? (
        <div className="oc-pane space-y-3 p-12 text-center">
          <ScrollText className="mx-auto h-9 w-9" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            Nenhum registro encontrado
          </p>
          <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
            {hasFilters
              ? 'Nenhum evento corresponde aos filtros selecionados.'
              : 'Eventos administrativos e de execução aparecerão aqui conforme ocorrerem.'}
          </p>
          {hasFilters && (
            <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={clearFilters}>
              Limpar filtros
            </button>
          )}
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
                    <td className="whitespace-nowrap px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                      {formatDateTime(log.created_at)}
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                        {log.user_name || 'Sistema'}
                      </p>
                      {log.user_email && (
                        <p className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                          {log.user_email}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="status-pill font-mono" data-tone={ACTION_TONE[log.action] || 'neutral'}>
                        {log.action}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs font-medium" style={{ color: 'var(--ink)' }}>
                        {ENTITY_LABELS[log.entity] || log.entity}
                      </p>
                      {log.entity_id && (
                        <code className="block font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                          #{log.entity_id.slice(0, 8)}
                        </code>
                      )}
                    </td>
                    <td className="max-w-xs px-4 py-2.5">
                      <span
                        className="block truncate font-mono text-xs"
                        style={{ color: 'var(--muted-2)' }}
                        title={log.detail || ''}
                      >
                        {log.detail || '—'}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                      {normalizeIp(log.ip)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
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

          <LogsPagination
            page={page}
            totalPages={totalPages}
            total={total}
            onPageChange={(nextPage) => updateFilter('page', nextPage)}
          />
        </div>
      )}
    </div>
  );
}
