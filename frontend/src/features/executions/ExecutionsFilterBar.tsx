import { useNavigate } from 'react-router-dom';
import {
  ChevronDown,
  ChevronUp,
  Columns2,
  Download,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  X,
} from 'lucide-react';
import { formatDate } from '@shared/formatters';
import type { Execution } from '../../lib/api';
import EphemeralExecutions from '../ephemeral-environments/EphemeralExecutions';
import type { BatchRecord } from './api';
import { ExecutionStatusDot } from './ComparePanel';
import type { ProjectOption } from './LaunchBatchModal';

export const STATUS_FILTERS = [
  { key: 'all', label: 'Todas' },
  { key: 'running', label: 'Executando' },
  { key: 'passed', label: 'Passou' },
  { key: 'failed', label: 'Falhou' },
  { key: 'queued', label: 'Na fila' },
  { key: 'error', label: 'Erro' },
  { key: 'cancelled', label: 'Cancelado' },
] as const;

export default function ExecutionsFilterBar({
  projects,
  filterProject,
  onFilterProject,
  batches,
  expandedBatchId,
  onToggleBatch,
  expandedBatchDetail,
  canWrite,
  onCancelBatch,
  showEphemeral,
  onToggleEphemeral,
  compareCount,
  onOpenCompare,
  onClearCompare,
  failedCount,
  rerunFailedPending,
  onRerunFailed,
  onExportCsv,
  onRefetch,
  total,
  pageExecutions,
  filterStatus,
  onFilterStatus,
  dateFrom,
  onDateFrom,
  dateTo,
  onDateTo,
  onResetFilters,
}: {
  projects: ProjectOption[];
  filterProject: string;
  onFilterProject: (id: string) => void;
  batches: BatchRecord[];
  expandedBatchId: string | null;
  onToggleBatch: (id: string | null) => void;
  expandedBatchDetail?: { batch: BatchRecord; executions: Execution[] };
  canWrite: boolean;
  onCancelBatch: (id: string) => void;
  showEphemeral: boolean;
  onToggleEphemeral: () => void;
  compareCount: number;
  onOpenCompare: () => void;
  onClearCompare: () => void;
  failedCount: number;
  rerunFailedPending: boolean;
  onRerunFailed: () => void;
  onExportCsv: () => void;
  onRefetch: () => void;
  total: number;
  pageExecutions: Execution[];
  filterStatus: string;
  onFilterStatus: (s: string) => void;
  dateFrom: string;
  onDateFrom: (v: string) => void;
  dateTo: string;
  onDateTo: (v: string) => void;
  onResetFilters: () => void;
}) {
  const navigate = useNavigate();
  const runningCount = pageExecutions.filter((e) => e.status === 'running' || e.status === 'queued').length;
  const passedCount = pageExecutions.filter((e) => e.status === 'passed').length;
  const failedPageCount = pageExecutions.filter((e) => e.status === 'failed').length;
  const pagePassRate = pageExecutions.length > 0 ? Math.round((passedCount / pageExecutions.length) * 100) : 0;

  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="execution-project" className="text-sm font-semibold text-[var(--text)]">
          Projeto
        </label>
        {projects.length > 0 && (
          <select
            id="execution-project"
            className="input text-sm py-1.5 px-3 w-full sm:max-w-sm"
            value={filterProject}
            onChange={(e) => onFilterProject(e.target.value)}
          >
            {(projects.length > 1 || !filterProject) && <option value="">Todos os projetos</option>}
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {batches.length > 0 && (
        <section aria-label="Lotes paralelos recentes" className="card p-4 space-y-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-[var(--primary)]" />
            <h2 className="text-sm font-semibold text-[var(--text)]">Lotes Paralelos ({batches.length})</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {batches.map((b) => {
              const totalItems = Math.max(1, b.total_items || 0);
              const passedPct = Math.round(((b.passed_items || 0) / totalItems) * 100);
              const failedPct = Math.round(((b.failed_items || 0) / totalItems) * 100);
              const isOpen = expandedBatchId === b.id;
              return (
                <div key={b.id} className="cv-auto rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/60 p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs font-semibold text-[var(--text)] truncate">
                          {b.label || `Lote #${b.id.slice(0, 8)}`}
                        </span>
                        <span className="rounded bg-[var(--surface-3)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--primary)]">
                          {b.max_parallel}x
                        </span>
                        <span className="rounded border border-[var(--border)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                          {b.status}
                        </span>
                      </div>
                      <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
                        {formatDate(b.created_at)} · {b.passed_items || 0}/{b.total_items || 0} passou
                        {b.failed_items > 0 ? ` · ${b.failed_items} falhou` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {canWrite && (b.status === 'queued' || b.status === 'running') && (
                        <button type="button" onClick={() => onCancelBatch(b.id)} className="btn-ghost p-1 text-[var(--error)]" title="Cancelar lote">
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onToggleBatch(isOpen ? null : b.id)}
                        className="btn-ghost p-1"
                        title={isOpen ? 'Recolher execuções' : 'Ver execuções do lote'}
                      >
                        {isOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>
                  <div className="h-2 w-full rounded-full overflow-hidden flex bg-[var(--surface-3)]">
                    <div className="bg-emerald-500 h-full transition-all" style={{ width: `${passedPct}%` }} />
                    <div className="bg-rose-500 h-full transition-all" style={{ width: `${failedPct}%` }} />
                  </div>
                  {isOpen && expandedBatchDetail?.batch.id === b.id && (
                    <div className="border-t border-[var(--border)] pt-2 space-y-1 max-h-44 overflow-y-auto">
                      {(expandedBatchDetail.executions || []).map((ex) => (
                        <button
                          key={ex.id}
                          type="button"
                          onClick={() => navigate(`/executions/${ex.id}`)}
                          className="w-full flex items-center justify-between gap-2 rounded px-2 py-1 text-left text-xs hover:bg-[var(--surface-1)] cursor-pointer"
                        >
                          <span className="truncate text-[var(--text)]">{ex.tc_title || `#${ex.id.slice(0, 8)}`}</span>
                          <ExecutionStatusDot status={ex.status} />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {filterProject && projects.some((project) => project.id === filterProject) && (
        <div className="space-y-2">
          <button type="button" onClick={onToggleEphemeral} className="btn-secondary min-h-9 py-1.5 text-xs">
            {showEphemeral ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showEphemeral ? 'Ocultar Execuções Efêmeras Kiri' : 'Exibir Execuções Efêmeras Kiri'}</span>
          </button>
          {showEphemeral && <EphemeralExecutions key={filterProject} projectId={filterProject} />}
        </div>
      )}

      <header className="oc-toolbar">
        <h2 className="text-base font-semibold text-[var(--text)]">Execuções por caso ou script</h2>
        <div className="flex flex-wrap items-center gap-2">
          {compareCount === 2 && (
            <button type="button" className="btn-secondary min-h-9 py-1.5 text-xs" onClick={onOpenCompare}>
              <Columns2 className="w-3.5 h-3.5 text-[var(--primary)]" /> Comparar selecionadas
            </button>
          )}
          {compareCount > 0 && (
            <button type="button" className="text-xs px-2 py-1.5 rounded-lg text-[var(--text-muted)]" onClick={onClearCompare}>
              <X className="w-3 h-3 inline mr-1" />
              Limpar ({compareCount}/2)
            </button>
          )}
          {canWrite && failedCount > 0 && (
            <button
              type="button"
              className="btn-secondary min-h-9 py-1.5 text-xs disabled:opacity-50"
              disabled={rerunFailedPending}
              onClick={onRerunFailed}
            >
              {rerunFailedPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RotateCcw className="w-3.5 h-3.5" />}
              Re-executar falhos ({failedCount})
            </button>
          )}
          <button type="button" className="btn-secondary min-h-9 py-1.5 text-xs" onClick={onExportCsv}>
            <Download className="w-3.5 h-3.5" /> CSV
          </button>
          <button type="button" className="btn-ghost flex items-center gap-2 text-sm" onClick={onRefetch}>
            <RefreshCw className="w-3.5 h-3.5" /> Atualizar
          </button>
        </div>
      </header>

      {total > 0 && (
        <div className="oc-ribbon flex-shrink-0">
          <div>
            <p className="oc-kicker mb-1">Aprovação (Página)</p>
            <div className="flex items-center gap-2">
              <span
                className={`text-lg font-bold font-mono tabular-nums ${
                  pagePassRate >= 80 ? 'text-[var(--success)]' : pagePassRate >= 50 ? 'text-[var(--warning)]' : 'text-[var(--error)]'
                }`}
              >
                {pagePassRate}%
              </span>
              <div className="flex-1 h-1.5 rounded-full overflow-hidden bg-[var(--border)]">
                <div
                  className={`h-full rounded-full ${pagePassRate >= 80 ? 'bg-emerald-500' : pagePassRate >= 50 ? 'bg-amber-500' : 'bg-rose-500'}`}
                  style={{ width: `${pagePassRate}%` }}
                />
              </div>
            </div>
          </div>
          <div>
            <p className="oc-kicker mb-0.5">Passaram</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--success)]">{passedCount}</p>
          </div>
          <div>
            <p className="oc-kicker mb-0.5">Falharam</p>
            <p className="text-lg font-bold font-mono tabular-nums text-[var(--error)]">{failedPageCount}</p>
          </div>
          <div>
            <p className="oc-kicker mb-0.5">Total Filtrado</p>
            <p className={`text-lg font-bold font-mono tabular-nums ${runningCount > 0 ? 'text-[var(--primary)]' : 'text-[var(--text)]'}`}>
              {total}
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
        <label className="col-span-2 grid gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          Status
          <select className="input h-10 w-full" value={filterStatus} onChange={(event) => onFilterStatus(event.target.value)}>
            {STATUS_FILTERS.map((status) => (
              <option key={status.key} value={status.key}>
                {status.label}
              </option>
            ))}
          </select>
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          De
          <input type="date" className="input h-10 w-full min-w-0" value={dateFrom} onChange={(event) => onDateFrom(event.target.value)} />
        </label>
        <label className="grid min-w-0 gap-1.5 text-sm sm:w-44 text-[var(--text-muted)]">
          Até
          <input type="date" className="input h-10 w-full min-w-0" value={dateTo} onChange={(event) => onDateTo(event.target.value)} />
        </label>
        {(filterStatus !== 'all' || dateFrom || dateTo) && (
          <button type="button" className="btn-ghost h-10" onClick={onResetFilters}>
            Limpar filtros
          </button>
        )}
      </div>
    </>
  );
}
