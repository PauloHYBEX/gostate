import { AlertTriangle, Box, Loader2, RotateCw, Square, Trash2 } from 'lucide-react';
import { formatDateTime } from '@shared';
import { ManagedContainerInfo } from '../../api';

export interface ContainersFleetTabProps {
  containers: ManagedContainerInfo[];
  loading: boolean;
  error: boolean;
  actionPending: boolean;
  onRefetch: () => void;
  onAction: (id: string, op: 'restart' | 'stop') => void;
  onRequestRemove: (container: ManagedContainerInfo) => void;
}

export function ContainersFleetTab({
  containers,
  loading,
  error,
  actionPending,
  onRefetch,
  onAction,
  onRequestRemove,
}: ContainersFleetTabProps) {
  if (loading) {
    return (
      <div className="oc-pane flex items-center justify-center gap-2 py-12 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
        <span>CONSULTANDO CONTAINERS NO RUNTIME...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
        <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Não foi possível listar os containers gerenciados.</span>
        </div>
        <button type="button" className="btn-secondary" onClick={onRefetch}>
          Tentar novamente
        </button>
      </div>
    );
  }

  if (containers.length === 0) {
    return (
      <div className="oc-pane space-y-2 p-10 text-center">
        <Box className="mx-auto h-9 w-9" style={{ color: 'var(--muted)' }} aria-hidden="true" />
        <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
          Nenhum container gerenciado ativo
        </p>
        <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
          Containers criados pelo goState ou execuções efêmeras aparecerão aqui.
        </p>
      </div>
    );
  }

  return (
    <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {containers.map((c) => {
        const running = c.state === 'running';
        return (
          <article key={c.dockerId} className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                  {c.name}
                </span>
                {c.ephemeral && (
                  <span className="oc-role-badge" data-tone="amber">
                    EFÊMERO
                  </span>
                )}
              </div>
              <span className="status-pill" data-tone={running ? 'success' : 'neutral'}>
                {c.state.toUpperCase()}
              </span>
            </div>

            <div className="space-y-3 p-4">
              <p className="truncate font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                {c.image} · {c.dockerId.slice(0, 12)}
              </p>

              <div className="card-muted space-y-1 p-3 font-mono text-xs">
                <div className="flex justify-between gap-2">
                  <span style={{ color: 'var(--muted)' }}>STATUS</span>
                  <span style={{ color: 'var(--ink)' }}>{c.status}</span>
                </div>
                {c.execId && (
                  <div className="flex justify-between gap-2">
                    <span style={{ color: 'var(--muted)' }}>EXECUÇÃO ALVO</span>
                    <span style={{ color: 'var(--cyan)' }}>#{c.execId.slice(0, 8)}</span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span style={{ color: 'var(--muted)' }}>CRIADO EM</span>
                  <span className="tabular-nums" style={{ color: 'var(--ink)' }}>
                    {formatDateTime(c.created)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  className="btn-secondary !min-h-8 !px-3 text-[11px]"
                  disabled={actionPending}
                  onClick={() => onAction(c.dockerId, 'restart')}
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reiniciar</span>
                </button>
                {running && (
                  <button
                    type="button"
                    className="btn-secondary !min-h-8 !px-3 text-[11px]"
                    disabled={actionPending}
                    onClick={() => onAction(c.dockerId, 'stop')}
                  >
                    <Square className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Parar</span>
                  </button>
                )}
                <button
                  type="button"
                  className="btn-danger !min-h-8 !px-3 text-[11px]"
                  disabled={actionPending}
                  onClick={() => onRequestRemove(c)}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remover</span>
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </section>
  );
}
