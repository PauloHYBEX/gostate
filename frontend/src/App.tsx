import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import Layout from './components/Layout';
import {
  LegacyProjectWorkspace,
  ProjectWorkspace,
  projectWorkspacePaths,
} from './components/ProjectWorkspace';

const LoginPage = lazy(() => import('./pages/LoginPage'));
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const ProjectsPage = lazy(() => import('./pages/ProjectsPage'));
const ProjectDetailPage = lazy(() => import('./pages/ProjectDetailPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const ExecutionsPage = lazy(() => import('./pages/ExecutionsPage'));
const UsersPage = lazy(() => import('./pages/UsersPage'));
const SchedulerPage = lazy(() => import('./pages/SchedulerPage'));
const IntegrationsPage = lazy(() => import('./pages/IntegrationsPage'));
const ExecutionDetailPage = lazy(() => import('./pages/ExecutionDetailPage'));
const EphemeralExecutionDetail = lazy(
  () => import('./features/ephemeral-environments/EphemeralExecutionDetail')
);
const ScriptsPage = lazy(() => import('./pages/ScriptsPage'));
const TestCaseEditorPage = lazy(() => import('./pages/TestCaseEditorPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const AgentsPage = lazy(() => import('./pages/AgentsPage'));
const TestPlansPage = lazy(() => import('./pages/TestPlansPage'));
const EnvironmentsPage = lazy(() => import('./pages/EnvironmentsPage'));
const ProjectMembersPage = lazy(() => import('./pages/ProjectMembersPage'));
const AuditPage = lazy(() => import('./pages/AuditPage'));
const TestCaseCatalogPage = lazy(() => import('./pages/TestCaseCatalogPage'));
const CollectionsPage = lazy(() => import('./pages/CollectionsPage'));
const QaHubPage = lazy(() => import('./features/qa-hub/QaHubPage'));
const EvidenceCenterPage = lazy(() => import('./features/evidence/EvidenceCenterPage'));
const CicdPipelinesPage = lazy(() => import('./features/cicd/CicdPipelinesPage'));
const EphemeralContainersPage = lazy(
  () => import('./features/ephemeral-environments/EphemeralContainersPage')
);

function PageLoader() {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex min-h-[50dvh] w-full flex-col items-center justify-center gap-3 bg-[var(--bg)] p-6"
    >
      <div
        className="w-7 h-7 border-2 border-t-transparent rounded-full animate-spin motion-reduce:animate-none"
        style={{ borderColor: 'var(--brand)', borderTopColor: 'transparent' }}
      />
      <span className="font-mono text-[11px] uppercase tracking-[0.18em]" style={{ color: 'var(--muted)' }}>
        CARREGANDO MÓDULO...
      </span>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[var(--bg)]">
        <div
          className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin motion-reduce:animate-none"
          style={{ borderColor: 'var(--brand)', borderTopColor: 'transparent' }}
        />
      </div>
    );
  }
  if (!user) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function AppRoutes() {
  const { search } = useLocation();
  const { user } = useAuth();

  return (
    <Suspense fallback={<PageLoader />}>
      <Routes>
        <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Layout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/dashboard" replace />} />
          <Route path="dashboard" element={<DashboardPage />} />
          <Route path="projects" element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectDetailPage />} />
          <Route path="projects/:projectId/catalog" element={<QaHubPage />} />
          <Route path="app/qa-hub" element={<QaHubPage />} />
          <Route path="app/evidence" element={<EvidenceCenterPage />} />
          <Route
            path="app/containers"
            element={
              user?.role === 'admin' || user?.role === 'tester' ? (
                <EphemeralContainersPage />
              ) : (
                <p role="alert" className="p-6 font-mono text-xs" style={{ color: 'var(--brand)' }}>
                  Acesso aos containers e ambientes efêmeros restrito a testadores e administradores.
                </p>
              )
            }
          />
          <Route path="app/cicd" element={<CicdPipelinesPage />} />
          <Route path="app/test-cases" element={<TestCaseCatalogPage />} />
          <Route
            path={projectWorkspacePaths.collections}
            element={<ProjectWorkspace title="Coleções" Page={CollectionsPage} />}
          />
          <Route
            path={projectWorkspacePaths.plans}
            element={<ProjectWorkspace title="Planos de teste" Page={TestPlansPage} />}
          />
          <Route
            path={projectWorkspacePaths.environments}
            element={<ProjectWorkspace title="Ambientes" Page={EnvironmentsPage} />}
          />
          <Route
            path={projectWorkspacePaths.team}
            element={<ProjectWorkspace title="Equipe do projeto" Page={ProjectMembersPage} />}
          />
          <Route path="projects/:projectId/plans" element={<LegacyProjectWorkspace path={projectWorkspacePaths.plans} />} />
          <Route path="projects/:projectId/environments" element={<LegacyProjectWorkspace path={projectWorkspacePaths.environments} />} />
          <Route path="projects/:projectId/members" element={<LegacyProjectWorkspace path={projectWorkspacePaths.team} />} />
          <Route path="executions" element={<ExecutionsPage />} />
          <Route path="executions/:execId" element={<ExecutionDetailPage />} />
          <Route path="executions/ephemeral/:projectId/:runId" element={<EphemeralExecutionDetail />} />
          <Route path="suites/:suiteId/testcases/:tcId/editor" element={<TestCaseEditorPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="scheduler" element={<SchedulerPage />} />
          <Route path="agents" element={<AgentsPage />} />
          <Route path="integrations" element={<IntegrationsPage />} />
          <Route path="scripts" element={<ScriptsPage />} />
          <Route
            path="users"
            element={
              user?.role === 'admin' ? (
                <UsersPage />
              ) : (
                <p role="alert" className="p-6 font-mono text-xs" style={{ color: 'var(--brand)' }}>
                  Acesso à gestão de usuários restrito a administradores.
                </p>
              )
            }
          />
          <Route path="account" element={<ProfilePage />} />
          <Route path="profile" element={<Navigate replace to="/account" />} />
          <Route
            path="app/audit"
            element={
              user?.role === 'admin' ? (
                <AuditPage />
              ) : (
                <p role="alert" className="p-6 font-mono text-xs" style={{ color: 'var(--brand)' }}>
                  Acesso à auditoria restrito a administradores.
                </p>
              )
            }
          />
          <Route path="audit" element={<Navigate replace to={{ pathname: '/app/audit', search }} />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
