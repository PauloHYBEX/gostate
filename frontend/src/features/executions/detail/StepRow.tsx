import { useState, type ReactNode } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Clock, Loader2, XCircle } from 'lucide-react';
import type { ExecutionStepDto } from '../../../lib/api';
import { formatDuration } from '../../../lib/utils';
import { AuthImage } from '../../shared/AuthImage';

const STATUS_STYLE: Record<string, { border: string; icon: ReactNode; bg: string }> = {
  passed: {
    border: 'var(--emerald)',
    icon: <CheckCircle2 className="w-4 h-4 text-[var(--success)] flex-shrink-0" />,
    bg: 'bg-emerald-500',
  },
  failed: {
    border: 'var(--brand)',
    icon: <XCircle className="w-4 h-4 text-[var(--error)] flex-shrink-0" />,
    bg: 'bg-red-500',
  },
  running: {
    border: 'var(--cyan)',
    icon: <Loader2 className="w-4 h-4 animate-spin flex-shrink-0" style={{ color: 'var(--cyan)' }} />,
    bg: 'bg-cyan-500',
  },
  skipped: {
    border: 'var(--muted)',
    icon: <Clock className="w-4 h-4 text-[var(--text-muted)] flex-shrink-0" />,
    bg: 'bg-[var(--muted)]',
  },
};

export default function StepRow({
  step,
  index,
  totalDuration,
}: {
  step: ExecutionStepDto;
  index: number;
  totalDuration: number;
}) {
  const [open, setOpen] = useState(false);
  const statusColor = STATUS_STYLE[step.status] || STATUS_STYLE.skipped;
  const durationPct =
    totalDuration > 0 && step.duration_ms ? Math.min(100, Math.round((step.duration_ms / totalDuration) * 100)) : 0;
  const hasDetails = Boolean(step.error_message || step.screenshot_url);

  return (
    <div className="card overflow-hidden" style={{ borderLeft: `3px solid ${statusColor.border}` }}>
      <div
        className={`flex items-center gap-3 px-4 py-2.5 transition-colors ${hasDetails ? 'cursor-pointer hover:bg-[var(--surface-2)]' : ''}`}
        onClick={() => hasDetails && setOpen(!open)}
      >
        {statusColor.icon}
        <span className="text-xs w-5 flex-shrink-0 font-mono text-[var(--text-muted)] tabular-nums">{index + 1}</span>
        <span className="flex-1 text-sm truncate text-[var(--text)]">{step.name}</span>
        {step.type && (
          <span className="text-xs px-1.5 py-0.5 rounded flex-shrink-0 hidden sm:block bg-[var(--surface-3)] text-[var(--text-muted)] border border-[var(--border)]">
            {step.type}
          </span>
        )}
        {step.duration_ms != null && (
          <span className="text-xs font-mono flex-shrink-0 text-[var(--text-muted)] tabular-nums">
            {formatDuration(step.duration_ms)}
          </span>
        )}
        {hasDetails &&
          (open ? (
            <ChevronDown className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-[var(--text-muted)]" />
          ))}
      </div>

      {durationPct > 0 && (
        <div className="h-0.5 w-full bg-[var(--border)]">
          <div className={`h-full ${statusColor.bg} opacity-60`} style={{ width: `${durationPct}%` }} />
        </div>
      )}

      {open && hasDetails && (
        <div className="px-4 pb-3 pt-2 border-t border-[var(--border)] space-y-2">
          {step.error_message && (
            <pre className="text-xs text-[var(--error)] font-mono whitespace-pre-wrap break-all bg-rose-500/5 rounded p-2 border border-rose-500/20">
              {step.error_message}
            </pre>
          )}
          {step.screenshot_url && (
            <AuthImage
              src={step.screenshot_url}
              alt="Screenshot do passo"
              className="rounded border border-[var(--border)] max-w-full max-h-64 object-contain"
            />
          )}
        </div>
      )}
    </div>
  );
}
