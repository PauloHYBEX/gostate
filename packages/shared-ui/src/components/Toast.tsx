import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AlertCircle, AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

export interface ToastItem {
  id: string;
  message: string;
  tone: ToastTone;
}

export interface ToastContextValue {
  toast: (tone: ToastTone, message: string) => void;
  notify: (message: string, tone?: ToastTone) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

export interface ToastProviderProps {
  children: ReactNode;
  /** Visual variant to preserve subtle icon/typography differences between panels. */
  variant?: 'default' | 'admin';
}

const ToastContext = createContext<ToastContextValue | null>(null);

const TONE_COLOR: Record<ToastTone, string> = {
  success: 'var(--emerald)',
  error: 'var(--brand)',
  warning: 'var(--amber)',
  info: 'var(--cyan)',
};

const DEFAULT_ICONS: Record<ToastTone, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: XCircle,
  warning: AlertCircle,
  info: Info,
};

const ADMIN_ICONS: Record<ToastTone, typeof CheckCircle2> = {
  success: CheckCircle2,
  error: AlertTriangle,
  warning: AlertTriangle,
  info: Info,
};

export function ToastProvider({ children, variant = 'default' }: ToastProviderProps) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const popoverRef = useRef<HTMLDivElement>(null);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const notify = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev.slice(-4), { id, message, tone }]);
      const timer = setTimeout(() => dismiss(id), 4000);
      timersRef.current.set(id, timer);
    },
    [dismiss]
  );

  const toast = useCallback(
    (tone: ToastTone, message: string) => {
      notify(message, tone);
    },
    [notify]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of timers.values()) {
        clearTimeout(timer);
      }
      timers.clear();
    };
  }, []);

  // Promote toast container to Top Layer via Popover API so it renders above <dialog>::backdrop
  useEffect(() => {
    const el = popoverRef.current as
      | (HTMLDivElement & { showPopover?: () => void; hidePopover?: () => void })
      | null;
    if (!el) return;

    if (!el.hasAttribute('popover')) {
      el.setAttribute('popover', 'manual');
    }

    if (toasts.length > 0) {
      try {
        if (!el.matches(':popover-open')) {
          el.showPopover?.();
        }
      } catch {
        /* Fallback relies on fixed z-[70] */
      }
    } else {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover?.();
        }
      } catch {
        /* Ignore unsupported popover API */
      }
    }
  }, [toasts.length]);

  const value = useMemo<ToastContextValue>(
    () => ({
      toast,
      notify,
      success: (message) => notify(message, 'success'),
      error: (message) => notify(message, 'error'),
      warning: (message) => notify(message, 'warning'),
      info: (message) => notify(message, 'info'),
    }),
    [notify, toast]
  );

  const icons = variant === 'admin' ? ADMIN_ICONS : DEFAULT_ICONS;
  const isAdmin = variant === 'admin';

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div
        ref={popoverRef}
        role="status"
        aria-live="polite"
        className={`pointer-events-none fixed bottom-4 left-auto right-4 top-auto z-[70] m-0 flex max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-visible border-0 bg-transparent p-0 ${isAdmin ? 'sm:max-w-sm' : 'sm:max-w-[360px]'}`}
      >
        {toasts.map((item) => {
          const toneVar = TONE_COLOR[item.tone];
          const Icon = icons[item.tone];
          return (
            <div
              key={item.id}
              className={`pointer-events-auto flex items-center gap-3 rounded-[6px] border px-3.5 py-2.5 ${isAdmin ? 'text-xs font-medium sm:text-sm' : ''}`}
              style={{
                background: 'var(--pane-solid)',
                borderColor: `color-mix(in srgb, ${toneVar} 48%, var(--hair))`,
                color: 'var(--ink)',
              }}
            >
              <Icon className="h-4 w-4 shrink-0" style={{ color: toneVar }} aria-hidden="true" />
              {isAdmin ? (
                <span className="min-w-0 flex-1 leading-snug">{item.message}</span>
              ) : (
                <p className="flex-1 text-xs leading-snug sm:text-sm">{item.message}</p>
              )}
              <button
                type="button"
                aria-label="Fechar notificação"
                onClick={() => dismiss(item.id)}
                className="shrink-0 cursor-pointer rounded p-1 transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{ color: 'var(--muted-2)' }}
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast must be used within ToastProvider');
  }
  return ctx;
}
