import { useState, useEffect, useRef } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
  useNavigate,
} from 'react-router-dom';
import {
  LayoutDashboard,
  Bot,
  Box,
  Users,
  Sliders,
  ScrollText,
  KeyRound,
  LogOut,
  Menu,
  ChevronRight,
  X,
  Sun,
  Moon,
  ExternalLink,
} from 'lucide-react';
import { MAIN_PORTAL_URL, AdminUser } from './api';
import { disconnectSharedAdminSocket } from './lib/socket';
import { useTheme } from './theme';
import GoStateLogo from './components/GoStateLogo';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import AgentsPage from './pages/AgentsPage';
import ContainersPage from './pages/ContainersPage';
import UsersPage from './pages/UsersPage';
import ArtifactsPage from './pages/ArtifactsPage';
import LogsPage from './pages/LogsPage';
import ApiTokensPage from './pages/ApiTokensPage';

function getUser(): AdminUser | null {
  try {
    return JSON.parse(localStorage.getItem('admin_user') || 'null');
  } catch {
    return null;
  }
}

function RequireAdmin({ children }: { children: React.ReactNode }) {
  const token = localStorage.getItem('admin_token');
  const user = getUser();
  if (!token || !user || user.role !== 'admin') {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

function cn(...classes: Array<string | undefined | false | null>) {
  return classes.filter(Boolean).join(' ');
}

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/agents', icon: Bot, label: 'Agentes & Frota' },
  { to: '/containers', icon: Box, label: 'Containers & Efêmeros' },
  { to: '/users', icon: Users, label: 'Usuários' },
  { to: '/artifacts', icon: Sliders, label: 'Operações & Config' },
  { to: '/logs', icon: ScrollText, label: 'Auditoria' },
  { to: '/api-tokens', icon: KeyRound, label: 'API Tokens' },
];

function Layout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const user = getUser();
  const { theme, toggleTheme } = useTheme();
  const [desktopCollapsed, setDesktopCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const openMenuBtnRef = useRef<HTMLButtonElement>(null);
  const closeMenuBtnRef = useRef<HTMLButtonElement>(null);

  const collapsed = desktopCollapsed && !mobileOpen;

  useEffect(() => {
    if (!mobileOpen) return;
    closeMenuBtnRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMobileOpen(false);
        openMenuBtnRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileOpen]);

  const handleLogout = () => {
    disconnectSharedAdminSocket();
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    navigate('/');
  };

  return (
    <div
      className="flex h-dvh overflow-hidden"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 z-20 bg-slate-950/60 md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        id="admin-primary-nav"
        aria-label="Navegação administrativa"
        className={cn(
          'fixed inset-y-0 left-0 z-30 flex h-full flex-shrink-0 flex-col border-r transition-all duration-200 ease-out motion-reduce:transition-none md:relative',
          mobileOpen ? 'flex' : 'hidden md:flex',
          collapsed ? 'w-14' : 'w-60'
        )}
        style={{ background: 'var(--surface-1)', borderColor: 'var(--border)' }}
      >
        {/* Brand bar */}
        <div
          className={cn(
            'flex h-14 flex-shrink-0 items-center border-b px-3',
            collapsed ? 'justify-center' : 'gap-2.5'
          )}
          style={{ borderColor: 'var(--border)' }}
        >
          {!collapsed && <GoStateLogo size={28} className="shrink-0" />}
          {!collapsed && (
            <div className="min-w-0 flex-1">
              <span className="block truncate text-[15px] tracking-tight" style={{ color: 'var(--text)' }}>
                go<span className="font-bold">State</span>
              </span>
              <span
                className="block text-[10px] font-semibold uppercase tracking-wider leading-none"
                style={{ color: 'var(--primary)' }}
              >
                Admin
              </span>
            </div>
          )}

          <button
            ref={closeMenuBtnRef}
            type="button"
            aria-label="Fechar menu"
            onClick={() => {
              setMobileOpen(false);
              openMenuBtnRef.current?.focus();
            }}
            className="btn-ghost !p-1.5 md:hidden"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label={collapsed ? 'Expandir barra lateral' : 'Recolher barra lateral'}
            aria-expanded={!collapsed}
            onClick={() => setDesktopCollapsed((v) => !v)}
            className="hidden md:inline-flex items-center justify-center rounded-md p-1.5 transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
            style={{ color: 'var(--text-muted)' }}
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Navigation links */}
        <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-3">
          {!collapsed && (
            <p className="eyebrow px-2.5 pb-1">
              Administração
            </p>
          )}
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                aria-label={item.label}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-2.5 rounded-lg py-2 text-[13px] transition-colors duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]',
                    collapsed ? 'justify-center px-0' : 'px-3',
                    !isActive && 'hover:bg-[var(--surface-3)] hover:text-[var(--text)]'
                  )
                }
                style={({ isActive }) =>
                  isActive
                    ? {
                        background: 'var(--sidebar-active-bg)',
                        color: 'var(--sidebar-active-text)',
                        fontWeight: 600,
                      }
                    : { color: 'var(--text-muted)' }
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{ color: isActive ? 'var(--primary)' : 'currentColor' }}
                      aria-hidden="true"
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        {/* Footer: Portal link, User card, Theme toggle, Logout */}
        <div className="space-y-1.5 border-t p-2.5" style={{ borderColor: 'var(--border)' }}>
          <a
            href={MAIN_PORTAL_URL}
            title={collapsed ? 'Ir para Portal Principal' : undefined}
            aria-label="Ir para Portal Principal"
            className={cn(
              'flex items-center gap-2.5 rounded-lg py-2 text-[13px] font-medium transition-colors hover:bg-[var(--surface-3)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]',
              collapsed ? 'mx-auto h-10 w-10 justify-center px-0' : 'w-full px-3'
            )}
            style={{ color: 'var(--primary)' }}
          >
            <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span className="truncate">Portal Principal</span>}
          </a>

          {!collapsed && (
            <div className="rounded-lg px-2.5 py-2" style={{ background: 'var(--surface-2)' }}>
              <p className="truncate text-xs font-semibold" style={{ color: 'var(--text)' }}>
                {user?.name || 'Administrador'}
              </p>
              <p className="mt-0.5 truncate font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
                {user?.email}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            aria-label={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
            className={cn(
              'flex items-center gap-2.5 rounded-lg py-2 text-[13px] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]',
              collapsed ? 'mx-auto h-10 w-10 justify-center px-0' : 'w-full px-3'
            )}
            style={{ color: 'var(--text-muted)' }}
          >
            {theme === 'dark' ? (
              <Sun className="h-4 w-4 shrink-0" style={{ color: 'var(--warning)' }} aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            )}
            {!collapsed && <span>{theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}</span>}
          </button>

          <button
            type="button"
            onClick={handleLogout}
            title="Sair"
            aria-label="Sair do painel administrativo"
            className={cn(
              'flex items-center gap-2.5 rounded-lg py-2 text-[13px] transition-colors hover:bg-[var(--surface-3)] hover:text-[var(--error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--error)]',
              collapsed ? 'mx-auto h-10 w-10 justify-center px-0' : 'w-full px-3'
            )}
            style={{ color: 'var(--text-muted)' }}
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            {!collapsed && <span>Sair</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Top Bar */}
        <header
          className="flex h-14 shrink-0 items-center justify-between gap-3 border-b px-3 md:hidden"
          style={{ background: 'var(--surface-1)', borderColor: 'var(--border)' }}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              ref={openMenuBtnRef}
              type="button"
              aria-label="Abrir menu"
              aria-controls="admin-primary-nav"
              aria-expanded={mobileOpen}
              onClick={() => setMobileOpen(true)}
              className="btn-ghost !p-2"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <GoStateLogo size={26} className="shrink-0" />
            <span className="truncate text-sm font-semibold" style={{ color: 'var(--text)' }}>
              goState <span style={{ color: 'var(--primary)' }}>Admin</span>
            </span>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Tema Claro' : 'Tema Escuro'}
              className="btn-ghost !p-2"
            >
              {theme === 'dark' ? (
                <Sun className="h-4 w-4" style={{ color: 'var(--warning)' }} aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              )}
            </button>
            <a
              href={MAIN_PORTAL_URL}
              aria-label="Ir para Portal Principal"
              className="btn-ghost !p-2"
              style={{ color: 'var(--primary)' }}
            >
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </header>

        <main
          className="min-w-0 flex-1 overflow-y-auto page-transition"
          style={{ background: 'var(--bg)' }}
        >
          {children}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('admin_token'));

  useEffect(() => {
    const onStorage = () => setToken(localStorage.getItem('admin_token'));
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <Routes>
        <Route
          path="/"
          element={
            token && getUser()?.role === 'admin' ? (
              <Navigate to="/dashboard" replace />
            ) : (
              <LoginPage onLogin={() => setToken(localStorage.getItem('admin_token'))} />
            )
          }
        />
        <Route
          path="/dashboard"
          element={
            <RequireAdmin>
              <Layout>
                <DashboardPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route
          path="/agents"
          element={
            <RequireAdmin>
              <Layout>
                <AgentsPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route
          path="/containers"
          element={
            <RequireAdmin>
              <Layout>
                <ContainersPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route
          path="/users"
          element={
            <RequireAdmin>
              <Layout>
                <UsersPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route
          path="/artifacts"
          element={
            <RequireAdmin>
              <Layout>
                <ArtifactsPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route path="/operations" element={<Navigate to="/artifacts" replace />} />
        <Route
          path="/logs"
          element={
            <RequireAdmin>
              <Layout>
                <LogsPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route
          path="/api-tokens"
          element={
            <RequireAdmin>
              <Layout>
                <ApiTokensPage />
              </Layout>
            </RequireAdmin>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
