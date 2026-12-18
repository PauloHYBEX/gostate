import { useNavigate } from 'react-router-dom';
import { AlertCircle, CheckCircle2, ExternalLink, Loader2, XCircle } from 'lucide-react';
import { formatDate, formatDuration } from '../../lib/utils';
import type { Execution } from '../../lib/api';

export default function RunsHistoryTab({
  execHistory,
  flakiness,
}: {
  execHistory: Execution[];
  flakiness: number | null;
}) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-1 overflow-y-auto flex-col py-4 space-y-5">
      <h2 className="text-base font-bold text-[var(--text)]">Histórico de Execuções</h2>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="card p-4">
          <span className="text-xs text-[var(--text-muted)] block font-medium uppercase tracking-wider">Total de Execuções</span>
          <span className="text-2xl font-bold font-mono mt-1 block text-[var(--text)] tabular-nums">{execHistory.length}</span>
        </div>
        <div className="card p-4">
          <span className="text-xs text-[var(--text-muted)] block font-medium uppercase tracking-wider">Taxa de Sucesso</span>
          <span className="text-2xl font-bold font-mono mt-1 text-[var(--success)] block tabular-nums">
            {execHistory.length > 0
              ? `${Math.round((execHistory.filter((h) => h.status === 'passed').length / execHistory.length) * 100)}%`
              : '0%'}
          </span>
        </div>
        {flakiness !== null && (
          <div className="card p-4">
            <span className="text-xs text-[var(--text-muted)] block font-medium uppercase tracking-wider">Instabilidade (Flaky)</span>
            <span className={`text-2xl font-bold font-mono mt-1 block tabular-nums ${flakiness > 0.3 ? 'text-[var(--warning)]' : 'text-[var(--success)]'}`}>
              {Math.round(flakiness * 100)}%
            </span>
          </div>
        )}
      </div>

      <div className="space-y-2">
        {execHistory.length === 0 ? (
          <div className="py-12 text-center text-sm text-[var(--text-muted)] border border-dashed border-[var(--border)] rounded-xl">
            Nenhuma execução registrada recentemente para este caso.
          </div>
        ) : (
          execHistory.map((exec) => {
            const browserText = (() => {
              try {
                if (Array.isArray(exec.browsers)) return exec.browsers.join(', ') || 'chromium';
                return exec.browsers ? JSON.parse(exec.browsers).join(', ') : 'chromium';
              } catch {
                return typeof exec.browsers === 'string' ? exec.browsers || 'chromium' : 'chromium';
              }
            })();
            return (
              <div
                key={exec.id}
                className="flex items-center gap-4 card p-4 hover:bg-[var(--surface-2)] cursor-pointer transition-colors"
                onClick={() => navigate(`/executions/${exec.id}`)}
              >
                <div className="flex-shrink-0">
                  {exec.status === 'passed' && <CheckCircle2 className="w-5 h-5 text-[var(--success)]" />}
                  {exec.status === 'failed' && <XCircle className="w-5 h-5 text-[var(--error)]" />}
                  {exec.status === 'error' && <AlertCircle className="w-5 h-5 text-[var(--warning)]" />}
                  {(exec.status === 'running' || exec.status === 'queued') && <Loader2 className="w-5 h-5 text-[var(--primary)] animate-spin" />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-[var(--text)] font-mono">Run #{exec.id.slice(0, 8)}</span>
                    <span className="text-xs text-[var(--text-muted)]">{formatDate(exec.created_at)}</span>
                  </div>
                  <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                    Agente: {exec.agent_name || '—'} · Navegador: {browserText}
                  </p>
                </div>
                {exec.duration_ms && (
                  <div className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
                    {formatDuration(exec.duration_ms)}
                  </div>
                )}
                <ExternalLink className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
