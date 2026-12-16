import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet, NavLink, Link, useLocation, useMatch, useNavigate } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  CalendarClock,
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
  PanelLeft,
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
import { navigateWithTransition } from '../lib/viewTransition';
import { clearWorkspaceTabs, useWorkspaceTabs } from '../lib/workspaceTabs';
import { cn } from '../lib/utils';
import CommandPalette from './CommandPalette';
import GoStateIcon from './GoStateIcon';
import TechnicalDialog from './TechnicalDialog';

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

type RailMode = 'expanded' | 'compact' | 'zen';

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

  const [railMode, setRailMode] = useState<RailMode>('expanded');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const openMenuButton = useRef<HTMLButtonElement>(null);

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

  // Auto-compact rail on ADE studio routes (/editor, /scripts) below 1536px
  useEffect(() => {
    const isIdeRoute =
      location.pathname.endsWith('/editor') || location.pathname.startsWith('/scripts');
    if (isIdeRoute && typeof window !== 'undefined' && window.innerWidth < 1536) {
      setRailMode((prev) => (prev === 'expanded' ? 'compact' : prev));
    }
  }, [location.pathname]);

  const cycleRailMode = () => {
    setRailMode((prev) =>
      prev === 'expanded' ? 'compact' : prev === 'compact' ? 'zen' : 'expanded'
    );
  };

  // Global shortcuts: Ctrl+K (Palette) & Ctrl+B (Cycle rail 188px -> 52px -> 0px Zen)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setRailMode((prev) =>
          prev === 'expanded' ? 'compact' : prev === 'compact' ? 'zen' : 'expanded'
        );
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Workspace tabs (max 8 closable + pinned /dashboard, Alt+1..8)
  const { tabs, activePathname, switchTab, closeTab } = useWorkspaceTabs(user?.id);

  // Projects list for Top Context Bar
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
      navigateWithTransition(navigate, nextProjectId ? `/projects/${nextProjectId}` : '/projects');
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
    clearWorkspaceTabs(user?.id);
    logout();
    navigate('/login');
  };

  const adminUrl = resolveAdminUrl();
  const isAdmin = user?.role === 'admin';
  const compactRail = railMode === 'compact';

  const renderNavLink = (item: NavItem, inDrawer = false) => {
    if (item.adminOnly && !isAdmin) return null;
    const toTarget =
      item.projectScoped && activeProjectId
        ? {
            pathname: item.to,
            search: `?${new URLSearchParams({ projectId: activeProjectId }).toString()}`,
          }
        : item.to;

    const activeMatch = routeMatchesItem(location.pathname, item.to);
    const isIconOnly = !inDrawer && compactRail;

    return (
      <NavLink
        key={item.to}
        to={toTarget}
        aria-label={item.label}
        onClick={(e) => {
          e.preventDefault();
          if (inDrawer) setMobileOpen(false);
          navigateWithTransition(navigate, toTarget);
        }}
        title={isIconOnly ? item.label : undefined}
        className={({ isActive }) =>
          cn(
            'flex items-center gap-2 py-1.5 rounded-[4px] font-mono text-[12px] transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
            isIconOnly ? 'justify-center px-0 h-8 w-8 mx-auto' : 'px-2.5',
            !(isActive || activeMatch) && 'hover:bg-[var(--surface-3)] hover:text-[var(--ink)]'
          )
        }
        style={({ isActive }) =>
          isActive || activeMatch
            ? {
                background: 'var(--sidebar-active-bg)',
                color: 'var(--sidebar-active-text)',
                fontWeight: 600,
                borderLeft: isIconOnly ? undefined : '2px solid var(--brand)',
              }
            : { color: 'var(--muted-2)', borderLeft: isIconOnly ? undefined : '2px solid transparent' }
        }
      >
        {({ isActive }) => {
          const active = isActive || activeMatch;
          return (
            <>
              <item.Icon
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: active ? 'var(--brand)' : undefined }}
                aria-hidden={true}
              />
              {!isIconOnly && <span className="truncate flex-1">{item.label}</span>}
            </>
          );
        }}
      </NavLink>
    );
  };

  const railLabel =
    railMode === 'expanded'
      ? 'Recolher rail para compacto (Ctrl+B)'
      : railMode === 'compact'
        ? 'Ativar modo Zen 0px (Ctrl+B)'
        : 'Expandir rail lateral (Ctrl+B)';

  return (
    <div className="flex flex-col h-dvh w-full overflow-hidden bg-[var(--bg)] text-[var(--ink)]">
      {/* Desktop 2-Strip OS Cockpit Header (>= 768px) */}
      <header
        className="hidden md:flex flex-col shrink-0 border-b z-30"
        style={{
          background: 'var(--nav-bg)',
          borderColor: 'var(--hair)',
          backdropFilter: 'blur(12px)',
        }}
      >
        {/* Strip 1 (34px): Brand + Rail Toggle + Workspace Tabs */}
        <div
          className="flex items-center h-[34px] px-3 gap-2 border-b min-w-0"
          style={{ borderColor: 'var(--hair)' }}
        >
          <button
            type="button"
            onClick={cycleRailMode}
            aria-label={railLabel}
            title={railLabel}
            className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-[var(--surface-3)] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
            style={{ color: railMode === 'zen' ? 'var(--brand)' : 'var(--muted-2)' }}
          >
            <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
          </button>

          <Link
            to="/dashboard"
            onClick={(e) => {
              e.preventDefault();
              navigateWithTransition(navigate, '/dashboard');
            }}
            className="inline-flex items-center gap-2 shrink-0 pr-2 border-r focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] rounded"
            style={{ borderColor: 'var(--hair)' }}
          >
            <GoStateIcon size={20} />
            <span className="font-mono text-xs font-bold tracking-wider" style={{ color: 'var(--ink)' }}>
              GOSTATE <span style={{ color: 'var(--brand)' }}>_</span>
            </span>
          </Link>

          {/* Workspace Tabs (Pinned Dashboard + max 8 closable) */}
          <nav
            aria-label="Abas do workspace"
            className="flex items-center gap-0.5 flex-1 min-w-0 overflow-x-auto scrollbar-hide"
          >
            {tabs.map((tab, idx) => {
              const isActive = activePathname === tab.pathname;
              return (
                <div
                  key={tab.pathname}
                  className={cn(
                    'group flex items-center gap-1.5 h-[26px] px-2.5 rounded-[4px] font-mono text-[11px] shrink-0 transition-colors border',
                    isActive
                      ? 'border-[var(--hair)]'
                      : 'border-transparent hover:bg-[var(--surface-3)]'
                  )}
                  style={
                    isActive
                      ? {
                          background: 'var(--pane-solid)',
                          color: 'var(--ink)',
                          borderBottomColor: 'var(--brand)',
                        }
                      : { color: 'var(--muted)' }
                  }
                >
                  <button
                    type="button"
                    onClick={() => switchTab(tab)}
                    className="inline-flex items-center gap-1.5 cursor-pointer focus:outline-none"
                    title={`${tab.label} (Alt+${idx + 1})`}
                  >
                    <span className="text-[9px] opacity-60 tabular-nums">{idx + 1}</span>
                    <span className="truncate max-w-[130px]">{tab.label}</span>
                  </button>
                  {!tab.pinned && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        closeTab(tab.pathname);
                      }}
                      aria-label={`Fechar aba ${tab.label}`}
                      className="p-0.5 rounded opacity-60 hover:opacity-100 hover:bg-[var(--surface-3)] cursor-pointer"
                    >
                      <X className="w-3 h-3" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </nav>

          <span className="hidden xl:inline font-mono text-[10px] shrink-0" style={{ color: 'var(--muted)' }}>
            Ctrl+B rail · Alt+1..8 abas
          </span>
        </div>

        {/* Strip 2 (40px): Context Selector + Telemetry + Search + Theme + Admin + User/Logout */}
        <div className="flex items-center justify-between h-[40px] px-3 gap-2 min-w-0">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <FolderKanban
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: 'var(--brand)' }}
              aria-hidden="true"
            />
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

            {/* Pulse Pill */}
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
                  ? {
                      color: 'var(--cyan)',
                      background: 'color-mix(in srgb, var(--cyan) 10%, var(--pane-solid))',
                      borderColor: 'color-mix(in srgb, var(--cyan) 40%, var(--hair))',
                    }
                  : {
                      color: 'var(--muted-2)',
                      background: 'var(--deep)',
                      borderColor: 'var(--hair)',
                    }
              }
              title="Execuções em andamento"
            >
              <span className="relative flex h-2 w-2" aria-hidden="true">
                {activeRunsCount > 0 && (
                  <span
                    className="animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-75"
                    style={{ background: 'var(--cyan)' }}
                  />
                )}
                <span
                  className="relative inline-flex rounded-full h-2 w-2"
                  style={{ background: activeRunsCount > 0 ? 'var(--cyan)' : 'var(--muted)' }}
                />
              </span>
              <span>{activeRunsCount} AO VIVO</span>
            </Link>

            {/* Slots Pill */}
            <Link
              to="/agents"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/agents');
              }}
              className="inline-flex items-center gap-1.5 rounded-[4px] px-2 py-1 font-mono text-[11px] font-semibold border transition-colors hover:bg-[var(--surface-3)] tabular-nums shrink-0"
              style={{
                background: 'var(--deep)',
                borderColor: 'var(--hair)',
                color: fleetSlots.onlineCount > 0 ? 'var(--ink)' : 'var(--muted)',
              }}
              title={`Frota de agentes: ${fleetSlots.onlineCount} online, ${fleetSlots.used}/${fleetSlots.total} slots em uso`}
            >
              <Cpu
                className="w-3.5 h-3.5 shrink-0"
                style={{ color: fleetSlots.onlineCount > 0 ? 'var(--emerald)' : 'var(--muted)' }}
                aria-hidden="true"
              />
              <span>
                SLOTS {fleetSlots.used}/{fleetSlots.total}
              </span>
            </Link>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Command Palette Trigger */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              className="inline-flex items-center gap-2 rounded-[4px] border px-2.5 py-1 font-mono text-[11px] transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{
                background: 'var(--deep)',
                borderColor: 'var(--hair)',
                color: 'var(--muted-2)',
              }}
              aria-label="Abrir busca rápida (Ctrl+K)"
            >
              <Search className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span className="hidden lg:inline">Buscar...</span>
              <kbd
                className="rounded px-1 py-0.5 text-[10px] border"
                style={{
                  background: 'var(--pane-solid)',
                  borderColor: 'var(--hair)',
                  color: 'var(--muted)',
                }}
              >
                Ctrl+K
              </kbd>
            </button>

            {/* Theme Toggle (aria-label contains "tema") */}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
              title={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
              className="inline-flex items-center justify-center h-7 w-7 rounded-[4px] border transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              style={{
                background: 'var(--deep)',
                borderColor: 'var(--hair)',
                color: 'var(--ink)',
              }}
            >
              {theme === 'dark' ? (
                <Sun className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              ) : (
                <Moon className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              )}
            </button>

            {/* Admin Link */}
            {isAdmin && (
              <a
                href={adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono text-[11px] font-semibold transition-colors hover:bg-[var(--surface-3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                style={{
                  borderColor: 'var(--hair)',
                  color: 'var(--rose)',
                  background: 'var(--deep)',
                }}
                title="Abrir Torre Administrativa (:4001)"
              >
                <span>TORRE</span>
                <ExternalLink className="w-3 h-3 shrink-0" aria-hidden="true" />
              </a>
            )}

            {/* User Profile + Logout (always accessible even in 0px Zen mode) */}
            <Link
              to="/account"
              onClick={(e) => {
                e.preventDefault();
                navigateWithTransition(navigate, '/account');
              }}
              className="inline-flex items-center gap-1.5 rounded-[4px] border px-2 py-1 font-mono text-[11px] transition-colors hover:bg-[var(--surface-3)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] max-w-[160px]"
              style={{
                borderColor: 'var(--hair)',
                background: 'var(--deep)',
                color: 'var(--ink)',
              }}
              title={user?.email || 'Perfil & Tokens'}
            >
              <span
                className="w-4 h-4 rounded-[2px] flex items-center justify-center text-[10px] font-bold shrink-0"
                style={{ background: 'var(--primary-dim)', color: 'var(--brand)' }}
              >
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
              style={{
                background: 'var(--deep)',
                borderColor: 'var(--hair)',
                color: 'var(--brand)',
              }}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Single-Strip Header (< 768px, 44px) */}
      <header
        className="flex md:hidden items-center justify-between h-[44px] shrink-0 px-3 gap-2 border-b z-30"
        style={{
          background: 'var(--nav-bg)',
          borderColor: 'var(--hair)',
          backdropFilter: 'blur(12px)',
        }}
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
          <Link
            to="/dashboard"
            className="inline-flex items-center gap-1.5 min-w-0"
          >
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
            style={{
              background: 'var(--deep)',
              borderColor: 'var(--hair)',
              color: activeRunsCount > 0 ? 'var(--cyan)' : 'var(--muted-2)',
            }}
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
            {theme === 'dark' ? (
              <Sun className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
            ) : (
              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Body: Desktop Retractable Rail (188px | 52px | 0px Zen) + Main Stage */}
      <div className="flex flex-1 min-h-0 min-w-0">
        {railMode !== 'zen' && (
          <aside
            aria-label="Navegação principal"
            id="primary-navigation"
            className={cn(
              'hidden md:flex flex-col h-full border-r transition-all duration-150 ease-out motion-reduce:transition-none shrink-0',
              compactRail ? 'w-[52px]' : 'w-[188px]'
            )}
            style={{ background: 'var(--deep)', borderColor: 'var(--hair)' }}
          >
            <nav className="flex-1 px-2 py-3 space-y-4 overflow-y-auto">
              {NAV_GROUPS.map((group, idx) => {
                const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
                if (!visibleItems.length) return null;

                return (
                  <div key={group.id} className="space-y-1">
                    {compactRail ? (
                      idx > 0 && (
                        <div
                          role="separator"
                          className="my-2 mx-1.5 border-t"
                          style={{ borderColor: 'var(--hair)' }}
                        />
                      )
                    ) : (
                      <p className="oc-eyebrow px-2 mb-1.5">{group.title}</p>
                    )}
                    <div className="space-y-0.5">{visibleItems.map((item) => renderNavLink(item, false))}</div>
                  </div>
                );
              })}
            </nav>
          </aside>
        )}

        {/* Main Content Stage */}
        <main className="app-main min-w-0 flex-1 overflow-y-auto overflow-x-clip">
          <Outlet />
        </main>
      </div>

      {/* Mobile Navigation <dialog> Drawer */}
      <TechnicalDialog
        open={mobileOpen}
        onClose={() => {
          setMobileOpen(false);
          openMenuButton.current?.focus();
        }}
        title="Navegação goState"
        eyebrow="Cockpit Mobile"
        size="sm"
      >
        <div id="mobile-navigation-dialog" className="p-3 space-y-4">
          <div className="space-y-1.5 pb-3 border-b" style={{ borderColor: 'var(--hair)' }}>
            <label htmlFor="mobile-project-selector" className="oc-eyebrow">
              Projeto Ativo
            </label>
            <select
              id="mobile-project-selector"
              value={activeProjectId}
              onChange={(e) => {
                handleProjectSwitch(e.target.value);
                setMobileOpen(false);
              }}
              className="input text-xs"
            >
              <option value="">Todos os projetos</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                </option>
              ))}
            </select>
          </div>

          <nav className="space-y-4">
            {NAV_GROUPS.map((group) => {
              const visibleItems = group.items.filter((item) => !item.adminOnly || isAdmin);
              if (!visibleItems.length) return null;
              return (
                <div key={group.id} className="space-y-1">
                  <p className="oc-eyebrow px-2">{group.title}</p>
                  <div className="space-y-0.5">{visibleItems.map((item) => renderNavLink(item, true))}</div>
                </div>
              );
            })}
          </nav>

          <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--hair)' }}>
            {isAdmin && (
              <a
                href={adminUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary text-xs"
                style={{ color: 'var(--rose)' }}
              >
                <span>Torre Admin</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              onClick={() => {
                setMobileOpen(false);
                handleLogout();
              }}
              className="btn-secondary text-xs ml-auto"
              style={{ color: 'var(--brand)' }}
            >
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        </div>
      </TechnicalDialog>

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
