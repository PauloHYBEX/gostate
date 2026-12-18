import { AlertTriangle, CheckCircle2, RefreshCw } from 'lucide-react';
import { formatDateTime } from '@shared';
import { EphemeralRunRecord } from '../../api';

export interface EphemeralRunsTabProps {
  runs: EphemeralRunRecord[];
  error: boolean;
  onRefetch: () => void;
}

export function EphemeralRunsTab({ runs, error, onRefetch }: EphemeralRunsTabProps) {
  return (
    <div className="table-shell">
      <div className="oc-pane-head">
        <span>CICLO DE VIDA DE EXECUÇÕES EFÊMERAS</span>
        <button type="button" className="btn-ghost !min-h-7 !px-2 text-[11px]" onClick={onRefetch}>
          <RefreshCw className="h-3 w-3" aria-hidden="true" />
          <span>Atualizar</span>
        </button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] text-sm">
          <thead>
            <tr>
              <th className="table-th">Container</th>
              <th className="table-th">Imagem</th>
              <th className="table-th">Execução</th>
              <th className="table-th">Estado</th>
              <th className="table-th">Iniciado</th>
              <th className="table-th">Destruído</th>
              <th className="table-th">Motivo</th>
            </tr>
          </thead>
          <tbody>
            {error ? (
              <tr>
                <td colSpan={7} className="px-4 py-6">
                  <div role="alert" className="flex flex-wrap items-center justify-between gap-3 text-xs" style={{ color: 'var(--brand)' }}>
                    <span className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Erro ao consultar o histórico de execuções efêmeras.</span>
                    </span>
                    <button type="button" className="btn-secondary !min-h-8 text-xs" onClick={onRefetch}>
                      Tentar novamente
                    </button>
                  </div>
                </td>
              </tr>
            ) : runs.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-12 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
                  Nenhuma execução efêmera registrada ainda.
                </td>
              </tr>
            ) : (
              runs.map((r) => {
                const tone =
                  r.status === 'destroyed'
                    ? 'neutral'
                    : r.status === 'running'
                      ? 'success'
                      : r.status === 'error'
                        ? 'error'
                        : 'primary';
                return (
                  <tr key={r.id} className="table-row">
                    <td className="px-4 py-2.5">
                      <p className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                        {r.name}
                      </p>
                      {r.container_docker_id && (
                        <p className="font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                          {r.container_docker_id.slice(0, 12)}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                      {r.image_tag}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--cyan)' }}>
                      {r.execution_id ? `#${r.execution_id.slice(0, 8)}` : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="status-pill font-mono" data-tone={tone}>
                        {r.status === 'destroyed' && <CheckCircle2 className="h-3 w-3" aria-hidden="true" />}
                        <span>{r.status}</span>
                      </span>
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                      {formatDateTime(r.started_at)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs tabular-nums" style={{ color: 'var(--muted-2)' }}>
                      {formatDateTime(r.destroyed_at)}
                    </td>
                    <td className="px-4 py-2.5 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                      {r.destroy_reason || '—'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
