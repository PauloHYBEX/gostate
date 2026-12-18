import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export {
  formatDate,
  formatDateTime,
  formatBytes,
  timeSince,
  normalizeIp,
  extractApiError,
  type ApiErrorShape,
} from '@shared/formatters';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function formatDuration(ms: number | null | undefined): string {
  if (!ms) return '—';
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${Math.floor(ms / 60000)}m ${Math.floor((ms % 60000) / 1000)}s`;
}

export function statusBadgeClass(status: string): string {
  const map: Record<string, string> = {
    passed: 'badge-passed',
    failed: 'badge-failed',
    running: 'badge-running',
    paused: 'badge-queued',
    queued: 'badge-queued',
    error: 'badge-error',
    cancelled: 'badge-cancelled',
  };
  return map[status] || 'badge-cancelled';
}

export function statusLabel(status: string): string {
  const map: Record<string, string> = {
    passed: 'Passou',
    failed: 'Falhou',
    running: 'Executando',
    paused: 'Pausado',
    queued: 'Na fila',
    error: 'Erro',
    cancelled: 'Cancelado',
    online: 'Online',
    offline: 'Offline',
    busy: 'Ocupado',
  };
  return map[status] || status;
}
