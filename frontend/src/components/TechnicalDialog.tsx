import { useEffect, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';

export interface TechnicalDialogProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  eyebrow?: string;
  ariaLabel?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'full';
  hideHeader?: boolean;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<TechnicalDialogProps['size']>, string> = {
  sm: 'w-full max-w-md',
  md: 'w-full max-w-lg',
  lg: 'w-full max-w-2xl',
  xl: 'w-full max-w-4xl',
  full: 'w-full max-w-6xl',
};

export default function TechnicalDialog({
  open,
  onClose,
  title,
  eyebrow,
  ariaLabel,
  size = 'md',
  hideHeader = false,
  children,
  footer,
  className = '',
}: TechnicalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    // Enable light-dismiss on modern browsers alongside rect fallback
    dialog.setAttribute('closedby', 'any');

    if (open && !dialog.open) {
      try {
        dialog.showModal();
      } catch {
        dialog.setAttribute('open', '');
      }
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-label={ariaLabel || title || 'Diálogo'}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        if (open) onClose();
      }}
      onClick={(e) => {
        const dialog = dialogRef.current;
        if (!dialog) return;
        const rect = dialog.getBoundingClientRect();
        const clickedInside =
          e.clientX >= rect.left &&
          e.clientX <= rect.right &&
          e.clientY >= rect.top &&
          e.clientY <= rect.bottom;
        if (!clickedInside) {
          onClose();
        }
      }}
      className={`oc-dialog ${SIZE_CLASSES[size]} ${className}`}
    >
      {open && (
        <div className="flex flex-col max-h-[calc(100dvh-2.5rem)] overflow-hidden">
          {!hideHeader && (
            <div className="oc-pane-head shrink-0">
              <div className="min-w-0 flex-1">
                {eyebrow && <span className="oc-eyebrow block mb-1">{eyebrow}</span>}
                {title && (
                  <h2 className="font-mono text-sm font-semibold truncate" style={{ color: 'var(--ink)' }}>
                    {title}
                  </h2>
                )}
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Fechar janela"
                className="btn-ghost p-1 shrink-0"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}

          <div className="overflow-y-auto flex-1 min-h-0">{children}</div>

          {footer && (
            <div
              className="flex flex-wrap items-center justify-end gap-2 px-4 py-3 border-t shrink-0"
              style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}
            >
              {footer}
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
