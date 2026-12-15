import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { CheckCircle2, XCircle, AlertCircle, Info, X } from 'lucide-react';

type ToastType = 'success' | 'error' | 'warning' | 'info';

interface Toast {
  id: string;
  type: ToastType;
  message: string;
}

interface ToastCtx {
  toast: (type: ToastType, message: string) => void;
  success: (message: string) => void;
  error: (message: string) => void;
  warning: (message: string) => void;
  info: (message: string) => void;
}

const ToastContext = createContext<ToastCtx | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const t = timers.current.get(id);
    if (t) {
      clearTimeout(t);
      timers.current.delete(id);
    }
  }, []);

  const toast = useCallback(
    (type: ToastType, message: string) => {
      const id = Math.random().toString(36).slice(2);
      setToasts((prev) => [...prev.slice(-4), { id, type, message }]);
      const t = setTimeout(() => dismiss(id), 4000);
      timers.current.set(id, t);
    },
    [dismiss]
  );

  const ctx: ToastCtx = {
    toast,
    success: (m) => toast('success', m),
    error: (m) => toast('error', m),
    warning: (m) => toast('warning', m),
    info: (m) => toast('info', m),
  };

  const ICONS = {
    success: <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--success)' }} aria-hidden="true" />,
    error: <XCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--error)' }} aria-hidden="true" />,
    warning: <AlertCircle className="w-4 h-4 shrink-0" style={{ color: 'var(--warning)' }} aria-hidden="true" />,
    info: <Info className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />,
  };

  const ACCENTS = {
    success: 'var(--success)',
    error: 'var(--error)',
    warning: 'var(--warning)',
    info: 'var(--primary)',
  };

  return (
    <ToastContext.Provider value={ctx}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-4 right-4 z-[9999] flex flex-col gap-2 pointer-events-none max-w-[calc(100vw-2rem)] sm:max-w-[360px]"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className="flex items-center gap-3 px-4 py-3 rounded-xl border shadow-card pointer-events-auto"
            style={{
              background: 'var(--surface-1)',
              borderColor: `color-mix(in srgb, ${ACCENTS[t.type]} 45%, var(--border))`,
              color: 'var(--text)',
            }}
          >
            {ICONS[t.type]}
            <p className="text-sm flex-1 leading-snug">{t.message}</p>
            <button
              type="button"
              aria-label="Fechar notificação"
              className="p-1 rounded-md hover:bg-[var(--surface-3)] transition-colors flex-shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              style={{ color: 'var(--text-muted)' }}
              onClick={() => dismiss(t.id)}
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
