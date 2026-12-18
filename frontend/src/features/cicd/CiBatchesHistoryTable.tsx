import { useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCode2,
  GitBranch,
  Loader2,
  RefreshCw,
  Terminal,
  XCircle,
} from 'lucide-react';
import { formatDate } from '@shared/formatters';
import { navigateWithTransition } from '@shared/viewTransition';
import type { CicdBatch } from './api';

export default function CiBatchesHistoryTable({
  batches,
  isPending,
  isError,
  onRefetch,
  onDownloadJunit,
}: {
  batches: CicdBatch[];
  isPending: boolean;
  isError: boolean;
  onRefetch: () => void;
  onDownloadJunit: (batchId: string) => void;
}) {
  const navigate = useNavigate();

  return (
    <section aria-label="Lotes CI/CD executados" className="oc-ledger">
      <div className="oc-pane-head">
        <div className="flex items-center gap-2">
          <Terminal className="w-3.5 h-3.5 text-[var(--primary)]" />
          <h2>[02] LOTES EXECUTADOS VIA CI/CD ({batches.length})</h2>
        </div>
        <span className="oc-role-badge" data-tone="cyan">
          SWISS LEDGER
        </span>
      </div>

      {isError ? (
        <div role="alert" className="oc-alert-error p-5">
          <span>Não foi possível carregar os lotes CI/CD.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={onRefetch}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isPending ? (
        <div className="p-10 flex items-center justify-center gap-2 text-sm text-[var(--text-muted)]">
          <Loader2 className="w-5 h-5 animate-spin text-[var(--primary)]" /> Carregando lotes…
        </div>
      ) : batches.length === 0 ? (
        <div className="p-10 text-center space-y-1">
          <FileCode2 className="w-9 h-9 mx-auto text-[var(--text-muted)]" />
          <p className="text-sm font-medium text-[var(--text)]">Nenhum lote CI/CD disparado ainda</p>
          <p className="text-xs text-[var(--text-muted)]">
            Use o botão &quot;Disparar Teste CI Agora&quot; ou configure seu pipeline acima.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-2)]/60 text-left">
                <th className="px-4 py-2.5 oc-kicker">Status</th>
                <th className="px-4 py-2.5 oc-kicker">Lote / Origem</th>
                <th className="px-4 py-2.5 oc-kicker">Progresso</th>
                <th className="px-4 py-2.5 oc-kicker">Paralelo</th>
                <th className="px-4 py-2.5 oc-kicker">Criado</th>
                <th className="px-4 py-2.5 oc-kicker text-right">JUnit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {batches.map((b) => {
                const total = Math.max(1, b.total_items || 0);
                const passedPct = Math.round(((b.passed_items || 0) / total) * 100);
                const failedPct = Math.round(((b.failed_items || 0) / total) * 100);
                return (
                  <tr key={b.id} className="hover:bg-[var(--surface-2)]/50">
                    <td className="px-4 py-3 whitespace-nowrap">
                      {b.status === 'completed' && b.failed_items === 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-xs font-semibold text-[var(--success)]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Concluído
                        </span>
                      ) : b.status === 'completed' && b.failed_items > 0 ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/35 bg-rose-500/12 px-2 py-0.5 text-xs font-semibold text-[var(--error)]">
                          <XCircle className="w-3.5 h-3.5" /> Com falhas
                        </span>
                      ) : (
                        <span className="oc-role-badge" data-tone="cyan">
                          <Loader2 className="w-3 h-3 animate-spin" /> {b.status}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 min-w-[200px]">
                      <p className="font-semibold text-[var(--text)] truncate">{b.label || `Batch #${b.id.slice(0, 8)}`}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-muted)] font-mono mt-0.5">
                        <span>{b.ci_provider || b.trigger_source || 'cicd'}</span>
                        {b.ci_branch && (
                          <span className="inline-flex items-center gap-1">
                            <GitBranch className="w-3 h-3" /> {b.ci_branch}
                          </span>
                        )}
                        {b.project_name && <span>· {b.project_name}</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 min-w-[160px]">
                      <div className="flex items-center justify-between text-[11px] font-mono tabular-nums mb-1">
                        <span className="text-[var(--success)]">{b.passed_items || 0}✓</span>
                        {b.failed_items > 0 && <span className="text-[var(--error)]">{b.failed_items}✗</span>}
                        <span className="text-[var(--text-muted)]">/{b.total_items || 0}</span>
                      </div>
                      <div className="h-1.5 w-full rounded-full overflow-hidden flex bg-[var(--surface-3)]">
                        <div className="bg-emerald-500 h-full" style={{ width: `${passedPct}%` }} />
                        <div className="bg-rose-500 h-full" style={{ width: `${failedPct}%` }} />
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[var(--text)] tabular-nums">{b.max_parallel}x</td>
                    <td className="px-4 py-3 text-xs text-[var(--text-muted)] whitespace-nowrap">{formatDate(b.created_at)}</td>
                    <td className="px-4 py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button type="button" onClick={() => onDownloadJunit(b.id)} className="btn-secondary min-h-8 py-1 px-2.5 text-xs" title="Baixar JUnit XML">
                          <Download className="w-3.5 h-3.5" />
                          <span>XML</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateWithTransition(navigate, `/executions?projectId=${encodeURIComponent(b.project_id)}`)}
                          className="btn-ghost p-1.5"
                          title="Ver execuções"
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
      )}
    </section>
  );
}
