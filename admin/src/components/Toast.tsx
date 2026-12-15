import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';

export interface ToastState {
  message: string;
  tone: 'success' | 'error' | 'info';
}

export function ToastBanner({
  toast,
  onClose,
}: {
  toast: ToastState | null;
  onClose: () => void;
}) {
  if (!toast) return null;

  const toneVar =
    toast.tone === 'success'
      ? 'var(--success)'
      : toast.tone === 'error'
        ? 'var(--error)'
        : 'var(--primary)';

  const Icon =
    toast.tone === 'success'
      ? CheckCircle2
      : toast.tone === 'error'
        ? AlertTriangle
        : Info;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 flex max-w-sm items-center gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg"
      style={{
        background: 'var(--surface-1)',
        border: `1px solid color-mix(in srgb, ${toneVar} 45%, var(--border))`,
        color: 'var(--text)',
        boxShadow: 'var(--card-shadow)',
      }}
    >
      <Icon className="h-4 w-4 shrink-0" style={{ color: toneVar }} aria-hidden="true" />
      <span className="flex-1 min-w-0">{toast.message}</span>
      <button
        type="button"
        onClick={onClose}
        aria-label="Fechar notificação"
        className="rounded p-1 transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        style={{ color: 'var(--text-muted)' }}
      >
        <X className="h-3.5 w-3.5" aria-hidden="true" />
      </button>
    </div>
  );
}
