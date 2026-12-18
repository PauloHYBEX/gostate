import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Box,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  Columns2,
  ExternalLink,
  Pin,
  PinOff,
  RotateCcw,
  Sliders,
  X,
} from 'lucide-react';
import { formatDate } from '@shared/formatters';
import { navigateWithTransition } from '@shared/viewTransition';
import type { Execution } from '../../lib/api';
import { formatDuration } from '../../lib/utils';
import { ExecutionStatusDot } from './ComparePanel';

export const PAGE_SIZE_OPTIONS = [9, 20, 50] as const;
const VISIBLE_PAGES = 4;

export function parseFirstBrowser(raw: string | string[] | undefined): string {
  if (!raw) return '';
  if (Array.isArray(raw)) return raw[0] || '';
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? String(parsed[0] || '') : raw;
  } catch {
    return raw;
  }
}

export default function ExecutionsLedgerTable({
  executions,
  total,
  page,
  pageSize,
  totalPages,
  onPageChange,
  onPageSizeChange,
  pinnedIds,
  onTogglePin,
  compareSet,
  onToggleCompare,
  canWrite,
  onCancel,
  onQuickRerun,
  onOpenRerunModal,
}: {
  executions: Execution[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  onPageChange: (nextPage: number) => void;
  onPageSizeChange: (size: number) => void;
  pinnedIds: string[];
  onTogglePin: (id: string, e: MouseEvent) => void;
  compareSet: Set<string>;
  onToggleCompare: (id: string, e: MouseEvent) => void;
  canWrite: boolean;
  onCancel: (id: string) => void;
  onQuickRerun: (id: string) => void;
  onOpenRerunModal: (target: { executionId: string; testCaseId?: string | null; title?: string }) => void;
}) {
  const navigate = useNavigate();

  const pageNums = (() => {
    if (totalPages <= VISIBLE_PAGES) return Array.from({ length: totalPages }, (_, i) => i + 1);
    let start = Math.max(1, page - Math.floor(VISIBLE_PAGES / 2));
    let end = start + VISIBLE_PAGES - 1;
    if (end > totalPages) {
      end = totalPages;
      start = Math.max(1, end - VISIBLE_PAGES + 1);
    }
    return Array.from({ length: end - start + 1 }, (_, i) => start + i);
  })();

  return (
    <div className="oc-ledger flex-shrink-0">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[780px] text-sm">
          <thead>
            <tr className="border-b text-left border-[var(--border)]">
              <th className="px-4 py-3 oc-kicker w-32">Status</th>
              <th className="px-4 py-3 oc-kicker">Caso / Script</th>
              <th className="px-4 py-3 oc-kicker w-32">Projeto</th>
              <th className="px-4 py-3 oc-kicker w-24">Navegador</th>
              <th className="px-4 py-3 oc-kicker w-32">Agente</th>
              <th className="px-4 py-3 oc-kicker w-24">Duração</th>
              <th className="px-4 py-3 oc-kicker w-36">Iniciado</th>
              <th className="px-4 py-3 w-20" />
            </tr>
          </thead>
          <tbody>
            {executions.map((exec) => {
              const firstBrowser = parseFirstBrowser(exec.browsers);
              return (
                <tr
                  key={exec.id}
                  className={`cv-auto border-b border-[var(--border)] transition-colors cursor-pointer group hover:bg-[var(--surface-2)] ${
                    compareSet.has(exec.id) ? 'ring-1 ring-inset ring-[var(--cyan)]/45 bg-[var(--cyan)]/5' : ''
                  }`}
                  onClick={() => navigateWithTransition(navigate, `/executions/${exec.id}`)}
                >
                  <td className="px-4 py-3">
                    <ExecutionStatusDot status={exec.status} />
                  </td>
                  <td className="px-4 py-3 max-w-[240px]">
                    <p className="font-medium truncate text-[var(--text)]">
                      {exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                      {exec.suite_name && <p className="text-xs truncate text-[var(--text-muted)]">{exec.suite_name}</p>}
                      {(exec.ephemeral_name || exec.execution_mode === 'ephemeral') && (
                        <span className="inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-600 dark:text-cyan-300">
                          <Box className="w-2.5 h-2.5" /> {exec.ephemeral_name || 'Efêmero'}
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-xs truncate text-[var(--text-muted)]">{exec.project_name || '—'}</td>
                  <td className="px-4 py-3 text-xs">
                    {firstBrowser ? (
                      <span className="text-xs px-1.5 py-0.5 rounded bg-[var(--surface-3)] text-[var(--text-muted)] border border-[var(--border)]">
                        {firstBrowser}
                      </span>
                    ) : (
                      <span className="text-[var(--text-muted)]">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs truncate text-[var(--text-muted)]">{exec.agent_name || '—'}</td>
                  <td className="px-4 py-3 font-mono text-xs text-[var(--text)] tabular-nums">{formatDuration(exec.duration_ms)}</td>
                  <td className="px-4 py-3 text-xs text-[var(--text-muted)]">{formatDate(exec.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        className={`p-1.5 rounded transition-all ${
                          pinnedIds.includes(exec.id)
                            ? 'text-[var(--primary)] bg-[var(--primary)]/15'
                            : 'opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] text-[var(--text-muted)]'
                        }`}
                        onClick={(e) => onTogglePin(exec.id, e)}
                        title={pinnedIds.includes(exec.id) ? 'Desafixar do Multi-Watch' : 'Fixar no Multi-Watch 2×2'}
                        aria-label={pinnedIds.includes(exec.id) ? 'Desafixar do Multi-Watch' : 'Fixar no Multi-Watch 2×2'}
                      >
                        {pinnedIds.includes(exec.id) ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                      </button>
                      <button
                        type="button"
                        className={`p-1.5 rounded transition-all ${
                          compareSet.has(exec.id)
                            ? 'text-[var(--cyan)] bg-[var(--cyan)]/15'
                            : 'opacity-70 sm:opacity-0 group-hover:opacity-100 hover:bg-[var(--cyan)]/10 hover:text-[var(--cyan)] text-[var(--text-muted)]'
                        } ${compareSet.size >= 2 && !compareSet.has(exec.id) ? 'opacity-20 pointer-events-none' : ''}`}
                        onClick={(e) => onToggleCompare(exec.id, e)}
                        title={compareSet.has(exec.id) ? 'Remover da comparação' : 'Selecionar para comparar'}
                      >
                        <Columns2 className="w-3.5 h-3.5" />
                      </button>
                      {canWrite && ['queued', 'running'].includes(exec.status) && (
                        <button
                          type="button"
                          className="p-1.5 rounded hover:bg-rose-500/10 hover:text-rose-500 text-[var(--text-muted)]"
                          onClick={(e) => {
                            e.stopPropagation();
                            onCancel(exec.id);
                          }}
                          title="Cancelar"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                      {canWrite && !['queued', 'running', 'paused'].includes(exec.status) && (exec.test_case_id || exec.script_id) && (
                        <>
                          <button
                            type="button"
                            className="p-1.5 rounded hover:bg-emerald-500/10 hover:text-[var(--success)] text-[var(--text-muted)]"
                            onClick={(e) => {
                              e.stopPropagation();
                              onQuickRerun(exec.id);
                            }}
                            title="Re-executar agora"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            className="p-1.5 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenRerunModal({
                                executionId: exec.id,
                                testCaseId: exec.test_case_id,
                                title: exec.tc_title || exec.script_filename || undefined,
                              });
                            }}
                            title="Alterar base e re-executar"
                          >
                            <Sliders className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        className="p-1.5 rounded hover:bg-[var(--surface-3)] text-[var(--text-muted)]"
                        onClick={(e) => {
                          e.stopPropagation();
                          navigate(`/executions/${exec.id}`);
                        }}
                        title="Ver detalhes"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="oc-toolbar px-4 py-3 border-t border-[var(--border)]">
        <div className="flex items-center gap-3">
          <span className="text-xs text-[var(--text-muted)]">
            {total === 0 ? '0' : `${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, total)}`} de {total}
          </span>
          <select
            className="text-xs rounded-md px-2 py-1 border border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] outline-none"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n} por página
              </option>
            ))}
          </select>
        </div>
        {totalPages > 1 && (
          <div className="flex items-center gap-1">
            <button type="button" className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]" disabled={page === 1} onClick={() => onPageChange(1)} title="Primeira página">
              <ChevronsLeft className="w-3.5 h-3.5" />
            </button>
            <button type="button" className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]" disabled={page === 1} onClick={() => onPageChange(Math.max(1, page - 1))} title="Página anterior">
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            {pageNums.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => onPageChange(n)}
                className={`w-7 h-7 text-xs rounded font-medium ${n === page ? 'bg-[var(--action)] text-white' : 'text-[var(--text-muted)]'}`}
              >
                {n}
              </button>
            ))}
            <button type="button" className="p-1.5 rounded disabled:opacity-30 text-[var(--text-muted)]" disabled={page === totalPages} onClick={() => onPageChange(Math.min(totalPages, page + 1))} title="Próxima página">
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
