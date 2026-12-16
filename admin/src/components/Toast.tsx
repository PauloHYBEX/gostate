import { useEffect, useRef } from 'react';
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
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = popoverRef.current as
      | (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void })
      | null;
    if (!el) return;

    if (!el.hasAttribute('popover')) {
      el.setAttribute('popover', 'manual');
    }

    if (toast) {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover?.();
        }
      } catch {
        // Fallback relies on fixed z-[70]
      }
    } else {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
      } catch {
        // Ignore unsupported popover API
      }
    }
  }, [toast]);

  const toneVar =
    toast?.tone === 'success'
      ? 'var(--emerald)'
      : toast?.tone === 'error'
        ? 'var(--brand)'
        : 'var(--cyan)';

  const Icon =
    toast?.tone === 'success'
      ? CheckCircle2
      : toast?.tone === 'error'
        ? AlertTriangle
        : Info;

  return (
    <div
      ref={popoverRef}
      role="status"
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-auto right-4 top-auto z-[70] m-0 max-w-[calc(100vw-2rem)] overflow-visible border-0 bg-transparent p-0 sm:max-w-sm"
    >
      {toast && (
        <div
          className="pointer-events-auto flex items-center gap-3 rounded-[6px] border px-3.5 py-2.5 text-xs font-medium sm:text-sm"
          style={{
            background: 'var(--pane-solid)',
            borderColor: `color-mix(in srgb, ${toneVar} 48%, var(--hair))`,
            color: 'var(--ink)',
          }}
        >
          <Icon className="h-4 w-4 shrink-0" style={{ color: toneVar }} aria-hidden="true" />
          <span className="min-w-0 flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar notificação"
            className="rounded p-1 transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{ color: 'var(--muted-2)' }}
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
