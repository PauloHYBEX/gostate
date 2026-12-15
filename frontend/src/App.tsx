import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ToastProvider } from './components/Toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import LoginPage from './pages/LoginPage';
import Layout from './components/Layout';
import DashboardPage from './pages/DashboardPage';
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetailPage from './pages/ProjectDetailPage';
import ProfilePage from './pages/ProfilePage';
import ExecutionsPage from './pages/ExecutionsPage';
import UsersPage from './pages/UsersPage';
import SchedulerPage from './pages/SchedulerPage';
import IntegrationsPage from './pages/IntegrationsPage';
import ExecutionDetailPage from './pages/ExecutionDetailPage';
import EphemeralExecutionDetail from './features/ephemeral-environments/EphemeralExecutionDetail';
import ScriptsPage from './pages/ScriptsPage';
import TestCaseEditorPage from './pages/TestCaseEditorPage';
import ReportsPage from './pages/ReportsPage';
import AgentsPage from './pages/AgentsPage';
import TestPlansPage from './pages/TestPlansPage';
import EnvironmentsPage from './pages/EnvironmentsPage';
import ProjectMembersPage from './pages/ProjectMembersPage';
import AuditPage from './pages/AuditPage';
import TestCaseCatalogPage from './pages/TestCaseCatalogPage';
import CollectionsPage from './pages/CollectionsPage';
import QaHubPage from './features/qa-hub/QaHubPage';
import EvidenceCenterPage from './features/evidence/EvidenceCenterPage';
import CicdPipelinesPage from './features/cicd/CicdPipelinesPage';
import EphemeralContainersPage from './features/ephemeral-environments/EphemeralContainersPage';
import {
  LegacyProjectWorkspace,
  ProjectWorkspace,
  projectWorkspacePaths,
} from './components/ProjectWorkspace';

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { user, isLoading } = useAuth();
  if (isLoading) {
    return (
      <div className="flex h-dvh items-center justify-center bg-[var(--bg)]">
        <div
          className="w-8 h-8 border-2 border-t-transparent rounded-full animate-spin"
          style={{ borderColor: 'var(--primary)', borderTopColor: 'transparent' }}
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
        <Route path="app/containers" element={<EphemeralContainersPage />} />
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
        <Route path="users" element={<UsersPage />} />
        <Route path="account" element={<ProfilePage />} />
        <Route path="profile" element={<Navigate replace to="/account" />} />
        <Route
          path="app/audit"
          element={
            user?.role === 'admin' ? (
              <AuditPage />
            ) : (
              <p role="alert" className="p-6 text-sm" style={{ color: 'var(--error)' }}>
                Acesso à auditoria restrito a administradores.
              </p>
            )
          }
        />
        <Route path="audit" element={<Navigate replace to={{ pathname: '/app/audit', search }} />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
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
