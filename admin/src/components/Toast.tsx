import {
  ToastProvider as SharedToastProvider,
  useToast,
  type ToastContextValue,
  type ToastItem,
  type ToastProviderProps,
  type ToastTone,
} from '@shared';

export function ToastProvider({ children, variant = 'admin' }: ToastProviderProps) {
  return <SharedToastProvider variant={variant}>{children}</SharedToastProvider>;
}

export { useToast, type ToastTone, type ToastItem, type ToastContextValue, type ToastProviderProps };
