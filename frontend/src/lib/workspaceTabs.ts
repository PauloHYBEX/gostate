import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { navigateWithTransition } from '@shared/viewTransition';

export interface WorkspaceTab {
  pathname: string;
  search: string;
  label: string;
  pinned?: boolean;
}

const MAX_CLOSABLE_TABS = 8;
const PINNED_TAB: WorkspaceTab = {
  pathname: '/dashboard',
  search: '',
  label: 'Dashboard',
  pinned: true,
};

const ROUTE_LABELS: Record<string, string> = {
  '/dashboard': 'Dashboard',
  '/projects': 'Projetos',
  '/app/qa-hub': 'QA Hub',
  '/app/test-cases': 'Casos de Teste',
  '/app/test-collections': 'Coleções',
  '/app/test-plans': 'Planos de Teste',
  '/scripts': 'Scripts IDE',
  '/executions': 'Execuções',
  '/app/evidence': 'Evidências',
  '/app/containers': 'Containers',
  '/scheduler': 'Agendamentos',
  '/agents': 'Agentes',
  '/reports': 'Relatórios',
  '/app/cicd': 'CI/CD',
  '/app/environments': 'Ambientes',
  '/integrations': 'Integrações',
  '/app/team': 'Equipe',
  '/account': 'Perfil & Tokens',
  '/users': 'Usuários',
  '/app/audit': 'Auditoria',
};

function resolveTabLabel(pathname: string): string {
  if (ROUTE_LABELS[pathname]) return ROUTE_LABELS[pathname];
  if (pathname.startsWith('/suites/') && pathname.endsWith('/editor')) return 'Estúdio ADE';
  if (pathname.startsWith('/executions/ephemeral/')) return 'Efêmera';
  if (pathname.startsWith('/executions/')) return `Exec ${pathname.split('/').pop()?.slice(0, 8) || ''}`;
  if (pathname.endsWith('/catalog')) return 'QA Hub';
  if (pathname.startsWith('/projects/')) return 'Projeto';
  return pathname.replace(/^\//, '') || 'Workspace';
}

function storageKey(userId?: string | null): string {
  return `gostate:ws-tabs:${userId || 'anon'}`;
}

export function clearWorkspaceTabs(userId?: string | null): void {
  try {
    localStorage.removeItem(storageKey(userId));
  } catch {
    /* ignore */
  }
}

function loadStoredTabs(userId?: string | null): WorkspaceTab[] {
  try {
    const raw = localStorage.getItem(storageKey(userId));
    if (!raw) return [PINNED_TAB];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [PINNED_TAB];
    const closable = parsed
      .filter((t): t is Partial<WorkspaceTab> & { pathname: string } =>
        Boolean(t && typeof t === 'object' && typeof (t as { pathname?: unknown }).pathname === 'string' && (t as { pathname?: string }).pathname !== '/dashboard')
      )
      .slice(-MAX_CLOSABLE_TABS)
      .map((t) => ({
        pathname: t.pathname,
        search: typeof t.search === 'string' ? t.search : '',
        label: typeof t.label === 'string' ? t.label : resolveTabLabel(t.pathname),
        pinned: false,
      }));
    return [PINNED_TAB, ...closable];
  } catch {
    return [PINNED_TAB];
  }
}

interface PendingLeaveState {
  targetLabel: string;
  proceed: () => void;
}

function isEditorDirtyForLeave(targetPathname: string, currentPathname: string): boolean {
  if (targetPathname === currentPathname) return false;
  const win = window as Window & { __gostateEditorDirty?: boolean };
  return Boolean(win.__gostateEditorDirty);
}

export function useWorkspaceTabs(userId?: string | null) {
  const location = useLocation();
  const navigate = useNavigate();
  const [tabs, setTabs] = useState<WorkspaceTab[]>(() => loadStoredTabs(userId));
  const [pendingLeave, setPendingLeave] = useState<PendingLeaveState | null>(null);

  // Reload when user changes
  useEffect(() => {
    setTabs(loadStoredTabs(userId));
  }, [userId]);

  // Persist changes
  useEffect(() => {
    try {
      localStorage.setItem(storageKey(userId), JSON.stringify(tabs));
    } catch {
      /* ignore */
    }
  }, [tabs, userId]);

  // Sync current route into tabs (dedupe by pathname; update search in-place)
  useEffect(() => {
    const { pathname, search } = location;
    if (!pathname || pathname === '/login' || pathname === '/') return;

    setTabs((prev) => {
      if (pathname === '/dashboard') {
        const pinned = prev[0] ?? PINNED_TAB;
        if (pinned.search === search) return prev;
        return [{ ...pinned, search }, ...prev.slice(1)];
      }

      const existingIdx = prev.findIndex((t) => t.pathname === pathname);
      if (existingIdx !== -1) {
        const existing = prev[existingIdx];
        if (existing.search === search) return prev;
        const next = [...prev];
        next[existingIdx] = { ...existing, search };
        return next;
      }

      const newTab: WorkspaceTab = {
        pathname,
        search,
        label: resolveTabLabel(pathname),
        pinned: false,
      };
      const closable = prev.filter((t) => !t.pinned);
      const trimmed = [...closable, newTab].slice(-MAX_CLOSABLE_TABS);
      return [PINNED_TAB, ...trimmed];
    });
  }, [location.pathname, location.search]);

  const executeSwitch = useCallback(
    (tab: WorkspaceTab) => {
      navigateWithTransition(navigate, { pathname: tab.pathname, search: tab.search });
    },
    [navigate]
  );

  const executeClose = useCallback(
    (pathnameToClose: string) => {
      setTabs((prev) => {
        const idx = prev.findIndex((t) => t.pathname === pathnameToClose);
        if (idx === -1) return prev;
        const next = prev.filter((t) => t.pathname !== pathnameToClose);
        if (location.pathname === pathnameToClose) {
          const fallback = next[Math.max(0, idx - 1)] || PINNED_TAB;
          navigateWithTransition(navigate, { pathname: fallback.pathname, search: fallback.search });
        }
        return next;
      });
    },
    [location.pathname, navigate]
  );

  const switchTab = useCallback(
    (tab: WorkspaceTab) => {
      if (isEditorDirtyForLeave(tab.pathname, location.pathname)) {
        setPendingLeave({
          targetLabel: tab.label,
          proceed: () => executeSwitch(tab),
        });
        return;
      }
      executeSwitch(tab);
    },
    [executeSwitch, location.pathname]
  );

  const closeTab = useCallback(
    (pathnameToClose: string) => {
      if (pathnameToClose === '/dashboard') return;
      if (
        location.pathname === pathnameToClose &&
        isEditorDirtyForLeave('/dashboard', location.pathname)
      ) {
        setPendingLeave({
          targetLabel: 'fechar esta aba',
          proceed: () => executeClose(pathnameToClose),
        });
        return;
      }
      executeClose(pathnameToClose);
    },
    [executeClose, location.pathname]
  );

  const confirmPendingLeave = useCallback(() => {
    const win = window as Window & { __gostateEditorDirty?: boolean };
    win.__gostateEditorDirty = false;
    const action = pendingLeave?.proceed;
    setPendingLeave(null);
    action?.();
  }, [pendingLeave]);

  const cancelPendingLeave = useCallback(() => {
    setPendingLeave(null);
  }, []);

  // Alt+1..8 tab switching
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const num = Number(e.key);
      if (!Number.isInteger(num) || num < 1 || num > 8) return;
      const target = tabs[num - 1];
      if (!target) return;
      e.preventDefault();
      switchTab(target);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [switchTab, tabs]);

  return {
    tabs,
    activePathname: location.pathname,
    switchTab,
    closeTab,
    pendingLeave,
    confirmPendingLeave,
    cancelPendingLeave,
  };
}
