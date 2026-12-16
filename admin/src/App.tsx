import { useState, useEffect } from 'react';
import {
  BrowserRouter,
  Routes,
  Route,
  Navigate,
  NavLink,
  useNavigate,
  useLocation,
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
  Sun,
  Moon,
  ExternalLink,
  Wifi,
} from 'lucide-react';
import { MAIN_PORTAL_URL, AdminUser } from './api';
import { disconnectSharedAdminSocket, useSocketConnected } from './lib/socket';
import { navigateWithTransition } from './lib/viewTransition';
import { useTheme } from './theme';
import GoStateLogo from './components/GoStateLogo';
import TechnicalDialog from './components/TechnicalDialog';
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

const NAV_ITEMS = [
  { to: '/dashboard', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/agents', icon: Bot, label: 'Agentes' },
  { to: '/containers', icon: Box, label: 'Containers' },
  { to: '/users', icon: Users, label: 'Usuários' },
  { to: '/artifacts', icon: Sliders, label: 'Operações & IA' },
  { to: '/logs', icon: ScrollText, label: 'Auditoria' },
  { to: '/api-tokens', icon: KeyRound, label: 'API Tokens' },
];

function TowerLayout({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = getUser();
  const { theme, toggleTheme } = useTheme();
  const socketConnected = useSocketConnected();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = () => {
    disconnectSharedAdminSocket();
    localStorage.removeItem('admin_token');
    localStorage.removeItem('admin_user');
    setDrawerOpen(false);
    navigate('/');
  };

  const handleNavClick = (e: React.MouseEvent<HTMLAnchorElement>, to: string) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    setDrawerOpen(false);
    if (location.pathname !== to) {
      navigateWithTransition(navigate, to);
    }
  };

  const themeAriaLabel =
    theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro';

  return (
    <div
      className="flex min-h-dvh flex-col"
      style={{ background: 'var(--bg)', color: 'var(--ink)' }}
    >
      {/* T5 Hardware Topbar (Desktop >= 1024px horizontal tabs, Mobile/Tablet < 1024px compact + dialog drawer) */}
      <header
        className="sticky top-0 z-30 border-b backdrop-blur-md"
        style={{ background: 'var(--nav-bg)', borderColor: 'var(--hair)' }}
      >
        {/* Strip 1: Tower identity + live status + global actions */}
        <div className="mx-auto flex h-11 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              aria-label="Abrir navegação da torre"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="btn-ghost !p-1.5 lg:hidden"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>

            <NavLink
              to="/dashboard"
              onClick={(e) => handleNavClick(e, '/dashboard')}
              className="flex min-w-0 items-center gap-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] rounded"
            >
              <GoStateLogo size={22} className="shrink-0" />
              <span className="truncate font-mono text-xs font-semibold tracking-wider" style={{ color: 'var(--ink)' }}>
                GOSTATE <span style={{ color: 'var(--brand)' }}>//</span> TORRE{' '}
                <span className="inline-block animate-pulse" style={{ color: 'var(--brand)' }}>
                  _
                </span>
              </span>
            </NavLink>

            <span className="oc-role-badge hidden sm:inline-flex" data-tone="rose">
              OPS
            </span>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <span
              className="status-pill hidden sm:inline-flex"
              data-tone={socketConnected ? 'success' : 'warning'}
              title={socketConnected ? 'WebSocket em tempo real conectado' : 'WebSocket desconectado'}
            >
              <Wifi className="h-3 w-3" aria-hidden="true" />
              <span>{socketConnected ? 'WS ON' : 'WS OFF'}</span>
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeAriaLabel}
              title={themeAriaLabel}
              className="btn-secondary !min-h-7 !px-2 text-[11px]"
            >
              {theme === 'dark' ? (
                <Sun className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              ) : (
                <Moon className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              )}
              <span className="hidden md:inline">{theme === 'dark' ? 'Claro' : 'Escuro'}</span>
            </button>

            <a
              href={MAIN_PORTAL_URL}
              aria-label="Abrir Portal Principal"
              className="btn-secondary !min-h-7 !px-2 text-[11px]"
            >
              <span className="hidden sm:inline">Portal :5173</span>
              <ExternalLink className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            </a>

            <div
              className="hidden items-center gap-2 rounded-[4px] border px-2 py-1 font-mono text-[11px] lg:flex"
              style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted-2)' }}
            >
              <span className="max-w-[140px] truncate" style={{ color: 'var(--ink)' }}>
                {user?.name || user?.email || 'Admin'}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sair do painel administrativo"
                title="Sair"
                className="rounded p-0.5 transition-colors hover:text-[var(--brand)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Strip 2: Horizontal route tabs (Desktop >= 1024px) */}
        <nav
          aria-label="Módulos administrativos"
          className="hidden border-t lg:block"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}
        >
          <div className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-6">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={(e) => handleNavClick(e, item.to)}
                  className={({ isActive }) =>
                    `relative inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] ${
                      isActive ? 'font-semibold' : 'border-transparent hover:text-[var(--ink)]'
                    }`
                  }
                  style={({ isActive }) =>
                    isActive
                      ? {
                          borderBottomColor: 'var(--brand)',
                          color: 'var(--ink)',
                          background: 'var(--pane-solid)',
                        }
                      : { color: 'var(--muted-2)' }
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: isActive ? 'var(--brand)' : 'currentColor' }}
                        aria-hidden="true"
                      />
                      <span>{item.label}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Mobile / Tablet Navigation Dialog Drawer (< 1024px) */}
      <TechnicalDialog
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        eyebrow="Torre de Controle"
        title="GOSTATE // TORRE _"
        size="sm"
        footer={
          <div className="flex w-full items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                {user?.name || 'Administrador'}
              </p>
              <p className="truncate font-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                {user?.email}
              </p>
            </div>
            <button type="button" className="btn-danger !min-h-8 text-xs" onClick={handleLogout}>
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Sair</span>
            </button>
          </div>
        }
      >
        <nav aria-label="Navegação móvel" className="space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={(e) => handleNavClick(e, item.to)}
                className="flex items-center gap-3 rounded-[6px] border px-3 py-2.5 font-mono text-xs font-medium transition-colors"
                style={({ isActive }) =>
                  isActive
                    ? {
                        borderColor: 'var(--brand)',
                        background: 'var(--sidebar-active-bg)',
                        color: 'var(--ink)',
                        fontWeight: 600,
                      }
                    : {
                        borderColor: 'transparent',
                        color: 'var(--muted-2)',
                      }
                }
              >
                {({ isActive }) => (
                  <>
                    <Icon
                      className="h-4 w-4 shrink-0"
                      style={{ color: isActive ? 'var(--brand)' : 'currentColor' }}
                      aria-hidden="true"
                    />
                    <span>{item.label}</span>
                  </>
                )}
              </NavLink>
            );
          })}

          <div className="border-t pt-2 mt-2" style={{ borderColor: 'var(--hair)' }}>
            <a
              href={MAIN_PORTAL_URL}
              className="flex items-center justify-between rounded-[6px] border px-3 py-2.5 font-mono text-xs font-semibold"
              style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--brand)' }}
            >
              <span>Abrir Portal Principal (:5173)</span>
              <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          </div>
        </nav>
      </TechnicalDialog>

      {/* Main Content */}
      <main className="app-main min-w-0 flex-1">
        {children}
      </main>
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
              <TowerLayout>
                <DashboardPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route
          path="/agents"
          element={
            <RequireAdmin>
              <TowerLayout>
                <AgentsPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route
          path="/containers"
          element={
            <RequireAdmin>
              <TowerLayout>
                <ContainersPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route
          path="/users"
          element={
            <RequireAdmin>
              <TowerLayout>
                <UsersPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route
          path="/artifacts"
          element={
            <RequireAdmin>
              <TowerLayout>
                <ArtifactsPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route path="/operations" element={<Navigate to="/artifacts" replace />} />
        <Route
          path="/logs"
          element={
            <RequireAdmin>
              <TowerLayout>
                <LogsPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route
          path="/api-tokens"
          element={
            <RequireAdmin>
              <TowerLayout>
                <ApiTokensPage />
              </TowerLayout>
            </RequireAdmin>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
