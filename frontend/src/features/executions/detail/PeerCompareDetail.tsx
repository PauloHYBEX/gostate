import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { executionsApi, type Execution, type ExecutionStepDto } from '../../../lib/api';
import { formatDuration, statusLabel } from '../../../lib/utils';

export default function PeerCompareDetail({ peerId }: { peerId: string }) {
  const { data, isLoading } = useQuery({
    queryKey: ['execution', peerId],
    queryFn: () => executionsApi.get(peerId),
  });
  if (isLoading) return <Loader2 className="w-4 h-4 animate-spin text-[var(--primary)]" />;
  const peer = data?.data?.execution as Execution | undefined;
  const peerSteps = (data?.data?.steps || []) as ExecutionStepDto[];
  if (!peer) return null;

  return (
    <div className="space-y-2">
      <p className="text-xs text-[var(--text-muted)]">
        Status: {statusLabel(peer.status)} · Duração: {formatDuration(peer.duration_ms)} · Passos: {peerSteps.length}
      </p>
      {peerSteps.map((s, i) => (
        <div key={s.id || i} className="flex items-center justify-between rounded bg-[var(--surface-2)] px-2.5 py-1.5 text-xs">
          <span className="truncate text-[var(--text)]">{s.name}</span>
          <span className="font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
        </div>
      ))}
    </div>
  );
}

export function CompareExecutionDialog({
  open,
  onClose,
  exec,
  displaySteps,
  previousPeer,
}: {
  open: boolean;
  onClose: () => void;
  exec: Execution;
  displaySteps: ExecutionStepDto[];
  previousPeer?: Execution;
}) {
  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      size="xl"
      eyebrow="Comparação de Trace"
      title="Comparação com Execução Anterior"
      ariaLabel="Comparação com Execução Anterior"
    >
      <div className="p-4 grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)] gap-4">
        <div className="space-y-2">
          <p className="text-xs font-mono font-bold uppercase text-[var(--primary)]">Execução Atual (#{exec.id.slice(0, 8)})</p>
          <p className="text-xs text-[var(--text-muted)]">
            Status: {statusLabel(exec.status)} · Duração: {formatDuration(exec.duration_ms)} · Passos: {displaySteps.length}
          </p>
          {displaySteps.map((s, i) => (
            <div key={s.id || i} className="flex items-center justify-between rounded bg-[var(--surface-2)] px-2.5 py-1.5 text-xs">
              <span className="truncate text-[var(--text)]">{s.name}</span>
              <span className="font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
            </div>
          ))}
        </div>
        <div className="space-y-2 md:pl-4 pt-3 md:pt-0">
          <p className="text-xs font-mono font-bold uppercase text-[var(--text-muted)]">
            {previousPeer ? `Execução Anterior (#${previousPeer.id.slice(0, 8)})` : 'Sem execução anterior'}
          </p>
          {previousPeer ? (
            <PeerCompareDetail peerId={previousPeer.id} />
          ) : (
            <p className="text-xs text-[var(--text-muted)] py-6">Nenhuma execução anterior encontrada para comparar.</p>
          )}
        </div>
      </div>
    </TechnicalDialog>
  );
}
