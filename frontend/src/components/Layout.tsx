import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, NavLink, Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Code2,
  Cpu,
  ExternalLink,
  FolderKanban,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlayCircle,
  Search,
  Shield,
  Sun,
  Users,
  Webhook,
  X,
  type LucideIcon,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { projectsApi, pulseApi, type PulseResponse } from '../lib/api';
import { getSharedSocket, useThrottledQueryInvalidation } from '../lib/socket';
import { cn } from '../lib/utils';
import CommandPalette from './CommandPalette';
import GoStateIcon from './GoStateIcon';

interface NavItem {
  to: string;
  Icon: LucideIcon;
  label: string;
  projectScoped?: boolean;
  adminOnly?: boolean;
}

interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: 'command',
    title: 'Comando',
    items: [
      { to: '/dashboard', Icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/projects', Icon: FolderKanban, label: 'Projetos' },
    ],
  },
  {
    id: 'catalog',
    title: 'Catálogo & QA',
    items: [
      { to: '/app/qa-hub', Icon: BookOpen, label: 'QA Hub' },
      { to: '/app/test-cases', Icon: ClipboardList, label: 'Casos de Teste', projectScoped: true },
      { to: '/app/test-collections', Icon: Layers, label: 'Coleções', projectScoped: true },
      { to: '/app/test-plans', Icon: Activity, label: 'Planos de Teste', projectScoped: true },
      { to: '/scripts', Icon: Code2, label: 'Scripts', projectScoped: true },
    ],
  },
  {
    id: 'execution',
    title: 'Execução & Tempo Real',
    items: [
      { to: '/executions', Icon: PlayCircle, label: 'Execuções', projectScoped: true },
      { to: '/app/evidence', Icon: ImageIcon, label: 'Evidências' },
      { to: '/app/containers', Icon: Box, label: 'Containers & Efêmeros' },
      { to: '/scheduler', Icon: CalendarClock, label: 'Agendamentos' },
      { to: '/agents', Icon: Cpu, label: 'Agentes' },
    ],
  },
  {
    id: 'analysis',
    title: 'Análise & DevOps',
    items: [
      { to: '/reports', Icon: BarChart3, label: 'Relatórios' },
      { to: '/app/cicd', Icon: GitBranch, label: 'CI/CD & Pipelines' },
      { to: '/app/environments', Icon: Globe2, label: 'Ambientes', projectScoped: true },
      { to: '/integrations', Icon: Webhook, label: 'Integrações' },
    ],
  },
  {
    id: 'governance',
    title: 'Governança',
    items: [
      { to: '/app/team', Icon: Users, label: 'Equipe do Projeto', projectScoped: true },
      { to: '/account', Icon: KeyRound, label: 'Perfil & Tokens' },
      { to: '/users', Icon: Users, label: 'Usuários', adminOnly: true },
      { to: '/app/audit', Icon: Shield, label: 'Auditoria', adminOnly: true },
    ],
  },
];

const PULSE_EVENTS = [
  'pulse:update',
  'agent:capacity',
  'batch:update',
  'exec:created',
  'exec:finished',
  'agent:online',
  'agent:offline',
] as const;

const PULSE_KEYS = [['pulse']] as const;

function routeMatchesItem(pathname: string, itemTo: string): boolean {
  if (pathname === itemTo || pathname.startsWith(`${itemTo}/`)) return true;
  if (itemTo === '/app/test-cases' && pathname.startsWith('/suites/')) return true;
  if (itemTo === '/app/qa-hub' && pathname.endsWith('/catalog')) return true;
  return false;
}

function resolveAdminUrl(): string {
  const configured = import.meta.env.VITE_ADMIN_URL;
  if (configured) return configured;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || 'localhost';
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${host}:4001`;
  }
  return 'http://localhost:4001';
}

export default function Layout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const openMenuButton = useRef<HTMLButtonElement>(null);
  const closeMenuButton = useRef<HTMLButtonElement>(null);
  const collapsed = desktopCollapsed && !mobileOpen;

  const projectRoute = useMatch('/projects/:projectId/*');
  const runRoute = useMatch('/executions/ephemeral/:projectId/:runId');
  const searchParams = new URLSearchParams(location.search);
  const activeProjectId =
    searchParams.get('projectId') ??
    projectRoute?.params.projectId ??
    runRoute?.params.projectId ??
    '';

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const stored = localStorage.getItem('gostate:theme');
    return stored === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
    localStorage.setItem('gostate:theme', theme);
  }, [theme]);

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));

  // Global Ctrl+K / Cmd+K shortcut
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Mobile drawer escape key & focus
  useEffect(() => {
    if (!mobileOpen) return;
    closeMenuButton.current?.focus();
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        openMenuButton.current?.focus();
      }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [mobileOpen]);

  // Projects list for Top Context Bar (cached, invalidated on project mutations)
  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    staleTime: 60_000,
    refetchInterval: false,
  });
  const projects: Array<{ id: string; name: string }> = projectsQuery.data?.data?.projects ?? [];

  // Ultra-light Pulse telemetry (zero periodic polling — WebSocket driven)
  const pulseQuery = useQuery({
    queryKey: ['pulse'],
    queryFn: async () => (await pulseApi.get()).data,
    staleTime: 60_000,
    refetchInterval: false,
  });

  // Push live pulse:update payloads straight into React Query cache when visible
  useEffect(() => {
    const socket = getSharedSocket();
    if (!socket) return;
    const onPulse = (payload: PulseResponse) => {
      if (document.visibilityState === 'hidden') return;
      if (payload && payload.agents && payload.executions) {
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
    const used = Number(agents?.active_slots ?? 0);
    const total = Number(agents?.max_concurrent ?? 0);
    const onlineCount = Number(agents?.online ?? 0) + Number(agents?.busy ?? 0);
    return { used, total, onlineCount };
  }, [pulse]);

  const activeRunsCount = useMemo(() => {
    const execs = pulse?.executions;
    return Number(execs?.running ?? 0) + Number(execs?.queued ?? 0);
  }, [pulse]);

  const handleProjectSwitch = (nextProjectId: string) => {
    if (projectRoute?.params.projectId) {
      if (nextProjectId) {
        navigate(`/projects/${nextProjectId}`);
      } else {
        navigate('/projects');
      }
      return;
    }
    const nextParams = new URLSearchParams(location.search);
    if (nextProjectId) {
      nextParams.set('projectId', nextProjectId);
    } else {
      nextParams.delete('projectId');
    }
    const qs = nextParams.toString();
    navigate({ pathname: location.pathname, search: qs ? `?${qs}` : '' });
  };

  const handleLogout = () => {
    logout();
    navigate('/login');
  };

  const adminUrl = resolveAdminUrl();
  const isAdmin = user?.role === 'admin';

  const renderNavLink = (item: NavItem) => {
    if (item.adminOnly && !isAdmin) return null;
    const toTarget =
      item.projectScoped && activeProjectId
        ? {
            pathname: item.to,
            search: `?${new URLSearchParams({ projectId: activeProjectId }).toString()}`,
          }
        : item.to;

    const activeMatch = routeMatchesItem(location.pathname, item.to);

    return (
      <NavLink
        key={item.to}
        to={toTarget}
        aria-label={item.label}
        onClick={() => setMobileOpen(false)}
        title={collapsed ? item.label : undefined}
        className={({ isActive }) =>
          cn(
            'flex items-center gap-2.5 py-1.5 rounded-lg text-[13px] transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]',
            collapsed ? 'justify-center px-0 h-9 w-9 mx-auto' : 'px-2.5',
            !(isActive || activeMatch) && 'hover:bg-[var(--surface-3)] hover:text-[var(--text)]'
          )
        }
        style={({ isActive }) =>
          isActive || activeMatch
            ? {
                background: 'var(--sidebar-active-bg)',
                color: 'var(--sidebar-active-text)',
                fontWeight: 600,
              }
            : { color: 'var(--text-muted)' }
        }
      >
        {({ isActive }) => {
          const active = isActive || activeMatch;
          return (
            <>
              <item.Icon className="w-4 h-4 shrink-0" aria-hidden={true} />
              {!collapsed && <span className="truncate flex-1">{item.label}</span>}
              {!collapsed && active && (
                <span
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ background: 'var(--primary)' }}
                  aria-hidden="true"
                />
              )}
            </>
          );
        }}
      </NavLink>
    );
  };

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--text)]">
      {mobileOpen && (
        <div
          aria-hidden="true"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-30 bg-slate-950/60 backdrop-blur-[1px] md:hidden"
        />
      )}

      {/* Sidebar */}
      <aside
        aria-label="Navegação principal"
        id="primary-navigation"
        className={cn(
          'fixed md:relative inset-y-0 left-0 z-40 md:flex flex-col h-full border-r transition-all duration-200 ease-out motion-reduce:transition-none flex-shrink-0',
          mobileOpen ? 'flex' : 'hidden',
          collapsed ? 'w-16' : 'w-60'
        )}
        style={{ background: 'var(--surface-1)', borderColor: 'var(--border)' }}
      >
        {/* Brand */}
        <div
          className={cn(
            'flex items-center h-14 border-b flex-shrink-0 px-3',
            collapsed ? 'justify-center' : 'gap-2.5'
          )}
          style={{ borderColor: 'var(--border)' }}
        >
          <Link
            to="/dashboard"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 min-w-0 flex-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-md"
          >
            <GoStateIcon size={28} className="shrink-0" />
            {!collapsed && (
              <span className="text-[15px] tracking-tight truncate" style={{ color: 'var(--text)' }}>
                go<span className="font-bold">State</span>
              </span>
            )}
          </Link>
          <button
            ref={closeMenuButton}
            type="button"
            className="btn-ghost md:hidden p-1.5"
            aria-label="Fechar menu"
            onClick={() => {
              setMobileOpen(false);
              openMenuButton.current?.focus();
            }}
          >
            <X size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            onClick={() => setDesktopCollapsed((prev) => !prev)}
            className="hidden md:flex items-center justify-center p-1.5 rounded-md transition-colors hover:bg-[var(--surface-3)] shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ color: 'var(--text-muted)' }}
            title={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        {/* Grouped Navigation — Always visible, no hidden submenus */}
        <nav className="flex-1 px-2.5 py-3 space-y-4 overflow-y-auto">
          {NAV_GROUPS.map((group, groupIdx) => {
            const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
            if (!visibleItems.length) return null;

            return (
              <div key={group.id} className="space-y-1">
                {collapsed ? (
                  groupIdx > 0 && (
                    <div
                      role="separator"
                      className="my-2 mx-2 border-t"
                      style={{ borderColor: 'var(--border)' }}
                    />
                  )
                ) : (
                  <p
                    className="px-2.5 text-[11px] font-semibold uppercase tracking-wider"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {group.title}
                  </p>
                )}
                <div className="space-y-0.5">{visibleItems.map(renderNavLink)}</div>
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-2.5 border-t space-y-1.5" style={{ borderColor: 'var(--border)' }}>
          {!collapsed && (
            <Link
              to="/account"
              onClick={() => setMobileOpen(false)}
              className="flex items-center gap-2.5 px-2.5 py-2 rounded-lg transition-colors hover:bg-[var(--surface-3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              style={{ background: 'var(--surface-2)' }}
            >
              <span
                className="w-7 h-7 rounded-md flex items-center justify-center text-xs font-bold shrink-0"
                style={{ background: 'var(--primary-dim)', color: 'var(--primary)' }}
              >
                {(user?.name || user?.email || '?').slice(0, 1).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold truncate" style={{ color: 'var(--text)' }}>
                  {user?.name || user?.email}
                </span>
                <span className="block text-[11px] truncate" style={{ color: 'var(--text-muted)' }}>
                  {user?.role === 'admin'
                    ? 'Administrador'
                    : user?.role === 'tester'
                      ? 'QA / Testador'
                      : 'Visualizador'}
                </span>
              </span>
            </Link>
          )}
          <button
            type="button"
            onClick={handleLogout}
            className={cn(
              'flex items-center gap-2.5 rounded-lg text-[13px] transition-colors duration-150 py-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--error)] hover:bg-[var(--surface-3)]',
              collapsed ? 'justify-center w-10 h-10 mx-auto px-0' : 'w-full px-2.5'
            )}
            style={{ color: 'var(--text-muted)' }}
            title="Sair da conta"
            aria-label="Sair da conta"
          >
            <LogOut className="w-4 h-4 shrink-0" style={{ color: 'var(--error)' }} aria-hidden="true" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Context Bar */}
        <header
          className="flex min-h-14 shrink-0 flex-wrap items-center justify-between gap-2 border-b px-3 sm:px-6 py-2"
          style={{ background: 'var(--surface-1)', borderColor: 'var(--border)' }}
        >
          {/* Left: Mobile drawer trigger + Project context selector */}
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              ref={openMenuButton}
              type="button"
              className="btn-ghost md:hidden p-1.5 shrink-0"
              aria-label="Abrir menu"
              aria-controls="primary-navigation"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
            >
              <Menu size={20} aria-hidden="true" />
            </button>

            <div className="flex items-center gap-2 min-w-0 max-w-xs sm:max-w-sm flex-1">
              <FolderKanban
                className="w-4 h-4 shrink-0 hidden sm:block"
                style={{ color: 'var(--primary)' }}
                aria-hidden="true"
              />
              <label htmlFor="global-project-selector" className="sr-only">
                Selecionar projeto ativo
              </label>
              <select
                id="global-project-selector"
                value={activeProjectId}
                onChange={(e) => handleProjectSwitch(e.target.value)}
                className="input py-1.5 px-2.5 text-xs sm:text-sm min-w-0 cursor-pointer"
                aria-label="Projeto ativo"
              >
                <option value="">Todos os projetos</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Right: Live telemetry + Command Palette + Theme + Admin link */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            {/* Pulsing Live Tests Pill */}
            <Link
              to={activeProjectId ? `/executions?projectId=${encodeURIComponent(activeProjectId)}` : '/executions'}
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold border transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] tabular-nums"
              style={
                activeRunsCount > 0
                  ? {
                      color: 'var(--primary)',
                      background: 'var(--primary-dim)',
                      borderColor: 'color-mix(in srgb, var(--primary) 40%, var(--border))',
                    }
                  : {
                      color: 'var(--text-muted)',
                      background: 'var(--surface-2)',
                      borderColor: 'var(--border)',
                    }
              }
              title="Execuções em andamento"
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {activeRunsCount > 0 && (
                  <span
                    className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-75"
                    style={{ background: 'var(--primary)' }}
                  />
                )}
                <span
                  className="relative inline-flex rounded-full h-2 w-2"
                  style={{ background: activeRunsCount > 0 ? 'var(--primary)' : 'var(--text-muted)' }}
                />
              </span>
              <span>{activeRunsCount}</span>
              <span className="hidden sm:inline">ao vivo</span>
            </Link>

            {/* Agent Fleet Slot Counter */}
            <Link
              to="/agents"
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium border transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] tabular-nums"
              style={{
                background: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: fleetSlots.onlineCount > 0 ? 'var(--text)' : 'var(--text-muted)',
              }}
              title={`Frota de agentes: ${fleetSlots.onlineCount} online, ${fleetSlots.used}/${fleetSlots.total} slots em uso`}
            >
              <Cpu
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: fleetSlots.onlineCount > 0 ? 'var(--success)' : 'var(--text-muted)' }}
                aria-hidden="true"
              />
              <span className="font-mono">
                {fleetSlots.used}/{fleetSlots.total}
              </span>
              <span className="hidden md:inline text-[var(--text-muted)]">slots</span>
            </Link>

            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--surface-2)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              style={{
                background: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text-muted)',
              }}
              aria-label="Abrir busca rápida (Ctrl+K)"
            >
              <Search className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Buscar...</span>
              <kbd
                className="hidden sm:inline-block rounded px-1.5 py-0.5 text-[10px] font-mono border"
                style={{
                  background: 'var(--surface-1)',
                  borderColor: 'var(--border)',
                  color: 'var(--text-muted)',
                }}
              >
                Ctrl+K
              </kbd>
            </button>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
              title={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
              className="inline-flex items-center justify-center h-8 w-8 rounded-lg border transition-colors hover:bg-[var(--surface-2)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
              style={{
                background: 'var(--surface-2)',
                borderColor: 'var(--border)',
                color: 'var(--text)',
              }}
            >
              {theme === 'dark' ? (
                <Sun className="w-4 h-4" style={{ color: 'var(--warning)' }} aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              )}
            </button>

            {/* Admin Portal Link */}
            {isAdmin && (
              <a
                href={adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors hover:bg-[var(--surface-2)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                style={{
                  borderColor: 'var(--border)',
                  color: 'var(--primary)',
                  background: 'var(--surface-1)',
                }}
                title="Abrir Portal Administrativo (:4001)"
              >
                <span>Admin</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            )}
          </div>
        </header>

        {/* Main Scroll Area */}
        <main className="app-main min-w-0 flex-1 overflow-y-auto overflow-x-hidden">
          <Outlet />
        </main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        activeProjectId={activeProjectId}
        theme={theme}
        onToggleTheme={toggleTheme}
        isAdmin={isAdmin}
        adminUrl={adminUrl}
      />
    </div>
  );
}
