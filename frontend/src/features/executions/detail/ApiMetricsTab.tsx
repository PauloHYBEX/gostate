import { CheckCircle2, XCircle } from 'lucide-react';
import type { ExecutionApiMetric } from '../../../lib/api';

export default function ApiMetricsTab({ apiMetrics }: { apiMetrics: ExecutionApiMetric[] }) {
  return (
    <div className="card overflow-hidden">
      {apiMetrics.length === 0 ? (
        <p className="p-8 text-center text-sm text-[var(--text-muted)]">Nenhuma métrica de chamada API registrada nesta execução.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs sm:text-sm">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] text-left">
                <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Método</th>
                <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Endpoint / URL</th>
                <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Status</th>
                <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)]">Contrato</th>
                <th className="px-4 py-2.5 font-semibold text-[var(--text-muted)] text-right">Latência (ms)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {apiMetrics.map((m, i) => {
                const status = m.status ?? 200;
                const ms = m.durationMs;
                const msClass =
                  ms == null
                    ? 'text-[var(--text-muted)]'
                    : ms > 1000
                      ? 'text-[var(--error)] font-bold'
                      : ms > 400
                        ? 'text-[var(--warning)] font-semibold'
                        : 'text-[var(--success)] font-semibold';
                return (
                  <tr key={i} className="hover:bg-[var(--surface-2)]/50">
                    <td className="px-4 py-2.5 font-mono font-semibold text-[var(--primary)]">{m.method || 'GET'}</td>
                    <td className="px-4 py-2.5 font-mono text-xs text-[var(--text)] break-all max-w-md">
                      {m.endpoint || m.url || '—'}
                      {m.notes && <span className="block text-[11px] text-[var(--text-muted)]">{m.notes}</span>}
                    </td>
                    <td className="px-4 py-2.5 font-mono">
                      <span
                        className={`rounded px-1.5 py-0.5 text-xs ${
                          status >= 400 ? 'bg-[var(--error)]/15 text-[var(--error)]' : 'bg-[var(--success)]/15 text-[var(--success)]'
                        }`}
                      >
                        {status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      {m.contractOk === false ? (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--error)]">
                          <XCircle className="w-3.5 h-3.5" /> Falhou
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--success)]">
                          <CheckCircle2 className="w-3.5 h-3.5" /> OK
                        </span>
                      )}
                    </td>
                    <td className={`px-4 py-2.5 font-mono text-right tabular-nums ${msClass}`}>
                      {ms != null ? `${ms} ms` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
