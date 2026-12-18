import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Cpu, ExternalLink, FolderKanban, LogOut, Menu, Moon, Search, Sun } from 'lucide-react';
import { navigateWithTransition } from '@shared/viewTransition';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { useAuth } from '../contexts/AuthContext';
import { projectsApi, pulseApi, type PulseResponse } from '../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { clearWorkspaceTabs, useWorkspaceTabs } from '../lib/workspaceTabs';
import CommandPalette from './CommandPalette';
import GoStateIcon from './GoStateIcon';
import { PULSE_EVENTS, PULSE_KEYS, resolveAdminUrl, type RailMode } from './layout/navConfig';
import WorkspaceTabsStrip from './layout/WorkspaceTabsStrip';
import { MobileNavDrawer, SidebarRail } from './layout/SidebarRail';

export { resolveAdminUrl };

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [railMode, setRailMode] = useState<RailMode>('expanded');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const openMenuButton = useRef<HTMLButtonElement>(null);

  const projectRoute = useMatch('/projects/:projectId/*');
  const runRoute = useMatch('/executions/ephemeral/:projectId/:runId');
  const searchParams = new URLSearchParams(location.search);
  const activeProjectId = searchParams.get('projectId') ?? projectRoute?.params.projectId ?? runRoute?.params.projectId ?? '';

  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('gostate:theme') === 'light' ? 'light' : 'dark'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') document.documentElement.classList.remove('dark');
    else document.documentElement.classList.add('dark');
    localStorage.setItem('gostate:theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  useEffect(() => {
    const isIdeRoute = location.pathname.endsWith('/editor') || location.pathname.startsWith('/scripts');
    if (isIdeRoute && typeof window !== 'undefined' && window.innerWidth < 1536) {
      setRailMode((prev) => (prev === 'expanded' ? 'compact' : prev));
    }
  }, [location.pathname]);

  const cycleRailMode = () =>
    setRailMode((prev) => (prev === 'expanded' ? 'compact' : prev === 'compact' ? 'zen' : 'expanded'));

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        cycleRailMode();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { tabs, activePathname, switchTab, closeTab, pendingLeave, confirmPendingLeave, cancelPendingLeave } =
    useWorkspaceTabs(user?.id);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    staleTime: 60_000,
    refetchInterval: false,
  });
  const projects: Array<{ id: string; name: string }> = projectsQuery.data?.data?.projects ?? [];

  const pulseQuery = useQuery({
    queryKey: ['pulse'],
    queryFn: async () => (await pulseApi.get()).data,
    staleTime: 60_000,
    refetchInterval: false,
  });

  useEffect(() => {
    const socket = getSharedSocket();
    if (!socket) return;
    const onPulse = (payload: PulseResponse) => {
      if (document.visibilityState === 'hidden') return;
      if (payload?.agents && payload?.executions) {
        queryClient.setQueryData(['pulse'], payload);
      }
    };
    socket.on('pulse:update', onPulse);
    return () => {
      socket.off('pulse:update', onPulse);
    };
  }, [queryClient]);

  useThrottledQueryInvalidation(PULSE_EVENTS, PULSE_KEYS, 800);

  const pulse = pulseQuery.data;
  const fleetSlots = useMemo(() => {
    const agents = pulse?.agents;
    return {
      used: Number(agents?.active_slots ?? 0),
      total: Number(agents?.max_concurrent ?? 0),
      onlineCount: Number(agents?.online ?? 0) + Number(agents?.busy ?? 0),
    };
  }, [pulse]);

  const activeRunsCount = useMemo(
    () => Number(pulse?.executions?.running ?? 0) + Number(pulse?.executions?.queued ?? 0),
    [pulse]
  );

  const handleProjectSwitch = (nextProjectId: string) => {
    if (projectRoute?.params.projectId) {
      navigateWithTransition(navigate, nextProjectId ? `/projects/${nextProjectId}` : '/projects');
      return;
    }
    const nextParams = new URLSearchParams(location.search);
    if (nextProjectId) nextParams.set('projectId', nextProjectId);
    else nextParams.delete('projectId');
    const qs = nextParams.toString();
    navigate({ pathname: location.pathname, search: qs ? `?${qs}` : '' });
  };

  const handleLogout = async () => {
    clearWorkspaceTabs(user?.id);
    await logout();
    navigate('/login');
  };

  const adminUrl = resolveAdminUrl();
  const isAdmin = user?.role === 'admin';
  const isViewer = user?.role === 'viewer';
  const railLabel =
    railMode === 'expanded'
      ? 'Recolher rail para compacto (Ctrl+B)'
      : railMode === 'compact'
        ? 'Ativar modo Zen 0px (Ctrl+B)'
        : 'Expandir rail lateral (Ctrl+B)';

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      <header
        className="hidden md:flex flex-col shrink-0 border-b z-30"
        style={{ background: 'var(--nav-bg)', borderColor: 'var(--hair)', backdropFilter: 'blur(12px)' }}
      >
        <WorkspaceTabsStrip
          railMode={railMode}
          railLabel={railLabel}
          onCycleRail={cycleRailMode}
          tabs={tabs}
          activePathname={activePathname}
          onSwitchTab={switchTab}
          onCloseTab={closeTab}
        />

        <div className="flex items-center justify-between h-[40px] px-3 gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <FolderKanban className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <label htmlFor="global-project-selector" className="sr-only">
              Selecionar projeto ativo
            </label>
            <select
              id="global-project-selector"
              value={activeProjectId}
              onChange={(e) => handleProjectSwitch(e.target.value)}
              className="input py-1 px-2 text-xs max-w-[240px] cursor-pointer"
              aria-label="Projeto ativo"
            >
              <option value="">Todos os projetos</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>

            <Link
              to={activeProjectId ? `/executions?projectId=${encodeURIComponent(activeProjectId)}` : '/executions'}
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(
                  navigate,
                  activeProjectId ? `/executions?projectId=${encodeURIComponent(activeProjectId)}` : '/executions'
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 font-mono text-[11px] font-semibold border transition-colors hover:bg-[var(--surface-3)] tabular-nums shrink-0"
              style={
                activeRunsCount > 0
                  ? { color: 'var(--cyan)', background: 'color-mix(in srgb, var(--cyan) 10%, var(--pane-solid))', borderColor: 'color-mix(in srgb, var(--cyan) 40%, var(--hair))' }
                  : { color: 'var(--muted-2)', background: 'var(--deep)', borderColor: 'var(--hair)' }
              }
              title="Execuções em andamento"
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {activeRunsCount > 0 && (
                  <span className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-75" style={{ background: 'var(--cyan)' }} />
                )}
                <span className="relative inline-flex rounded-full h-2 w-2" style={{ background: activeRunsCount > 0 ? 'var(--cyan)' : 'var(--muted)' }} />
              </span>
              <span>{activeRunsCount} AO VIVO</span>
            </Link>

            <Link
              to="/agents"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/agents');
              }}
              className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 font-mono text-[11px] font-semibold border transition-colors hover:bg-[var(--surface-3)] tabular-nums shrink-0"
              style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: fleetSlots.onlineCount > 0 ? 'var(--ink)' : 'var(--muted)' }}
              title={`Frota de agentes: ${fleetSlots.onlineCount} online, ${fleetSlots.used}/${fleetSlots.total} slots em uso`}
            >
              <Cpu className="w-3.5 h-3.5 shrink-0" style={{ color: fleetSlots.onlineCount > 0 ? 'var(--emerald)' : 'var(--muted)' }} aria-hidden="true" />
              <span>SLOTS {fleetSlots.used}/{fleetSlots.total}</span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-[4px] border px-2.5 py-1 font-mono text-[11px] transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--muted-2)' }}
              aria-label="Abrir busca rápida (Ctrl+K)"
            >
              <Search className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Buscar...</span>
              <kbd className="rounded px-1 py-0.5 text-[10px] border" style={{ background: 'var(--pane-solid)', borderColor: 'var(--hair)', color: 'var(--muted)' }}>
                Ctrl+K
              </kbd>
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
              title={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
              className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--ink)' }}
            >
              {theme === 'dark' ? <Sun className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />}
            </button>

            {isAdmin && (
              <a
                href={adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono text-[11px] font-semibold transition-colors hover:bg-[var(--surface-3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{ borderColor: 'var(--hair)', color: 'var(--rose)', background: 'var(--deep)' }}
                title="Abrir Torre Administrativa (:4001)"
              >
                <span>TORRE</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            )}

            <Link
              to="/account"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/account');
              }}
              className="inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-1 font-mono text-[11px] transition-colors hover:bg-[var(--surface-3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] max-w-[160px]"
              style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--ink)' }}
              title={user?.email || 'Perfil & Tokens'}
            >
              <span className="w-4 h-4 rounded-[2px] flex items-center justify-center text-[10px] font-bold shrink-0" style={{ background: 'var(--primary-dim)', color: 'var(--brand)' }}>
                {(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}
              </span>
              <span className="truncate hidden xl:inline">{user?.name || user?.email}</span>
            </Link>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sair da conta"
              title="Sair da conta"
              className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--brand)' }}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      <header
        className="flex md:hidden items-center justify-between h-[44px] shrink-0 px-3 gap-2 border-b z-30"
        style={{ background: 'var(--nav-bg)', borderColor: 'var(--hair)', backdropFilter: 'blur(12px)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <button
            ref={openMenuButton}
            type="button"
            className="btn-ghost p-1.5 shrink-0"
            aria-label="Abrir menu"
            aria-controls="mobile-navigation-dialog"
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen(true)}
          >
            <Menu size={18} aria-hidden="true" />
          </button>
          <Link to="/dashboard" className="inline-flex items-center gap-1.5 min-w-0">
            <GoStateIcon size={20} className="shrink-0" />
            <span className="font-mono text-xs font-bold tracking-wider truncate">
              GOSTATE <span style={{ color: 'var(--brand)' }}>_</span>
            </span>
          </Link>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <Link
            to="/executions"
            className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono text-[10px] font-semibold tabular-nums"
            style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: activeRunsCount > 0 ? 'var(--cyan)' : 'var(--muted-2)' }}
          >
            <span>{activeRunsCount} LIVE</span>
          </Link>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            aria-label="Abrir busca rápida (Ctrl+K)"
            className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border"
            style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--muted-2)' }}
          >
            <Search className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
            className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border"
            style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--ink)' }}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" /> : <Moon className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />}
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 min-w-0">
        <SidebarRail railMode={railMode} isAdmin={isAdmin} isViewer={isViewer} activeProjectId={activeProjectId} />
        <main className="app-main min-w-0 flex-1 overflow-y-auto overflow-x-clip">
          <Outlet />
        </main>
      </div>

      <MobileNavDrawer
        open={mobileOpen}
        onClose={() => {
          setMobileOpen(false);
          openMenuButton.current?.focus();
        }}
        activeProjectId={activeProjectId}
        projects={projects}
        onProjectSwitch={handleProjectSwitch}
        isAdmin={isAdmin}
        isViewer={isViewer}
        adminUrl={adminUrl}
        onLogout={handleLogout}
      />

      <TechnicalDialog
        open={Boolean(pendingLeave)}
        onClose={cancelPendingLeave}
        title="Alterações não salvas no editor"
        eyebrow="Confirmação de Saída"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary text-xs" onClick={cancelPendingLeave}>Continuar editando</button>
            <button type="button" className="btn-primary text-xs" onClick={confirmPendingLeave}>Sair sem salvar</button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Existem alterações não salvas no editor. Deseja prosseguir para{' '}
            <strong style={{ color: 'var(--ink)' }}>{pendingLeave?.targetLabel}</strong> mesmo assim?
          </p>
        </div>
      </TechnicalDialog>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        activeProjectId={activeProjectId}
        theme={theme}
        onToggleTheme={toggleTheme}
        isAdmin={isAdmin}
        isViewer={isViewer}
        adminUrl={adminUrl}
      />
    </div>
  );
}
