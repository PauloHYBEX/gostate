import { useQuery } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Clock, Loader2, XCircle } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { formatDate } from '@shared/formatters';
import { executionsApi, type Execution, type ExecutionStepDto } from '../../lib/api';
import { formatDuration, statusBadgeClass, statusLabel } from '../../lib/utils';

export function ExecutionStatusDot({ status }: { status: string }) {
  if (status === 'running') {
    return (
      <span className="flex items-center gap-1 font-mono" style={{ color: 'var(--cyan)' }}>
        <Loader2 className="w-3.5 h-3.5 animate-spin" />
        <span className="text-xs font-medium">Executando</span>
      </span>
    );
  }
  if (status === 'passed') {
    return (
      <span className="flex items-center gap-1 font-mono text-[var(--success)]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Passou</span>
      </span>
    );
  }
  if (status === 'failed') {
    return (
      <span className="flex items-center gap-1 font-mono text-[var(--error)]">
        <XCircle className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Falhou</span>
      </span>
    );
  }
  if (status === 'queued') {
    return (
      <span className="flex items-center gap-1 font-mono text-[var(--warning)]">
        <Clock className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Na fila</span>
      </span>
    );
  }
  if (status === 'error') {
    return (
      <span className="flex items-center gap-1 font-mono" style={{ color: 'var(--amber)' }}>
        <AlertCircle className="w-3.5 h-3.5" />
        <span className="text-xs font-medium">Erro</span>
      </span>
    );
  }
  return <span className={`${statusBadgeClass(status)} text-xs`}>{statusLabel(status)}</span>;
}

export function ComparePanel({ exec }: { exec: Execution }) {
  const { data } = useQuery({
    queryKey: ['execution-detail', exec.id],
    queryFn: () => executionsApi.get(exec.id),
  });
  const detail = data?.data;
  const steps = (detail?.steps || []) as ExecutionStepDto[];

  return (
    <div className="flex flex-col gap-3 h-full overflow-y-auto">
      <div className="rounded-lg p-3 space-y-1 bg-[var(--surface-3)]">
        <div className="flex items-center gap-2 flex-wrap">
          <ExecutionStatusDot status={exec.status} />
          <span className="text-xs font-medium truncate text-[var(--text)]">
            {exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}
          </span>
        </div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs text-[var(--text-muted)]">
          <span>
            ID: <code className="font-mono">#{exec.id.slice(0, 8)}</code>
          </span>
          <span>Duração: {formatDuration(exec.duration_ms)}</span>
          <span>Agente: {exec.agent_name || '—'}</span>
          <span>Iniciado: {formatDate(exec.created_at)}</span>
        </div>
      </div>

      {steps.length > 0 ? (
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[var(--text-muted)]">Passos ({steps.length})</p>
          {steps.map((s, i) => (
            <div key={s.id || i} className="flex items-start gap-2 px-2 py-1.5 rounded text-xs bg-[var(--surface-2)]">
              <span className="flex-shrink-0 mt-0.5">
                {s.status === 'passed' ? (
                  <CheckCircle2 className="w-3 h-3 text-[var(--success)]" />
                ) : s.status === 'failed' ? (
                  <XCircle className="w-3 h-3 text-[var(--error)]" />
                ) : (
                  <Clock className="w-3 h-3 text-[var(--text-muted)]" />
                )}
              </span>
              <div className="flex-1 min-w-0">
                <span className="truncate block text-[var(--text)]">{s.name || s.action || `Passo ${i + 1}`}</span>
                {s.error_message && <span className="text-[var(--error)] block mt-0.5 truncate">{s.error_message}</span>}
              </div>
              {s.duration_ms != null && (
                <span className="flex-shrink-0 font-mono text-[var(--text-muted)]">{formatDuration(s.duration_ms)}</span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-xs text-center py-4 text-[var(--text-muted)]">
          {detail ? 'Sem passos registrados' : 'Carregando...'}
        </p>
      )}
    </div>
  );
}

export function CompareModal({
  ids,
  allExecs,
  onClose,
}: {
  ids: string[];
  allExecs: Execution[];
  onClose: () => void;
}) {
  const execA = allExecs.find((e) => e.id === ids[0]);
  const execB = allExecs.find((e) => e.id === ids[1]);
  if (!execA || !execB) return null;

  return (
    <TechnicalDialog
      open
      onClose={onClose}
      size="full"
      eyebrow="Comparação Lado a Lado"
      title="Comparação de Execuções"
      ariaLabel="Comparação de Execuções"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 divide-y md:divide-y-0 md:divide-x divide-[var(--border)]">
        {[execA, execB].map((exec, idx) => (
          <div key={exec.id} className="p-2 sm:p-3 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-muted)]">
              <span className="oc-role-badge" data-tone={idx === 0 ? 'crimson' : 'cyan'}>
                {idx === 0 ? 'A' : 'B'}
              </span>
              <span className="truncate">{exec.tc_title || exec.script_filename || `#${exec.id.slice(0, 8)}`}</span>
            </div>
            <ComparePanel exec={exec} />
          </div>
        ))}
      </div>
    </TechnicalDialog>
  );
}
