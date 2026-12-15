import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useParams, createSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ClipboardList,
  Code2,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  Layers,
  Loader2,
  Pencil,
  PlayCircle,
  Users,
} from 'lucide-react';
import { projectWorkspacePaths } from '../components/ProjectWorkspace';
import { useAuth } from '../contexts/AuthContext';
import { api, projectsApi, suitesApi } from '../lib/api';

export default function ProjectDetailPage() {
  const { projectId = '' } = useParams();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<{ name: string; description: string } | null>(null);

  const projectQuery = useQuery({
    queryKey: ['project', projectId],
    queryFn: () => projectsApi.get(projectId),
    enabled: Boolean(projectId),
  });
  const project = projectQuery.data?.data?.project;

  const suitesQuery = useQuery({
    queryKey: ['project-suites', projectId],
    queryFn: () => suitesApi.list(projectId),
    enabled: Boolean(project),
  });
  const suitesCount: number = suitesQuery.data?.data?.suites?.length ?? 0;

  const archiveQuery = useQuery({
    queryKey: ['qa-catalog-available', projectId],
    queryFn: async () =>
      (await api.head('/api/projects/' + encodeURIComponent(projectId) + '/qa-catalog')).status === 200,
    enabled: Boolean(project),
    retry: false,
  });

  const update = useMutation({
    mutationFn: (values: { name: string; description: string }) => projectsApi.update(projectId, values),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['project', projectId] }),
        queryClient.invalidateQueries({ queryKey: ['projects'] }),
        queryClient.invalidateQueries({ queryKey: ['dashboard'] }),
      ]);
      setDraft(null);
    },
  });

  const search = createSearchParams({ projectId }).toString();

  const modules = [
    {
      title: 'Casos de Teste',
      description: 'Editor guiado sem código, fluxo visual e Playwright.',
      to: { pathname: '/app/test-cases', search },
      Icon: ClipboardList,
    },
    {
      title: 'Suítes & Coleções',
      description: `${suitesCount} ${suitesCount === 1 ? 'suíte cadastrada' : 'suítes cadastradas'} neste projeto.`,
      to: { pathname: projectWorkspacePaths.collections, search },
      Icon: Layers,
    },
    {
      title: 'Planos de Teste',
      description: 'Execute baterias completas com paralelismo configurável.',
      to: { pathname: projectWorkspacePaths.plans, search },
      Icon: Activity,
    },
    {
      title: 'Execuções',
      description: 'Histórico, lotes em andamento, logs e trace viewer.',
      to: { pathname: '/executions', search },
      Icon: PlayCircle,
    },
    {
      title: 'Ambientes',
      description: 'URLs base, variáveis de ambiente e perfis de execução.',
      to: { pathname: projectWorkspacePaths.environments, search },
      Icon: Globe2,
    },
    {
      title: 'Scripts',
      description: 'Scripts Playwright dedicados vinculados ao projeto.',
      to: { pathname: '/scripts', search },
      Icon: Code2,
    },
    {
      title: 'Equipe & Acessos',
      description: 'Controle os membros e papéis autorizados no projeto.',
      to: { pathname: projectWorkspacePaths.team, search },
      Icon: Users,
    },
    {
      title: 'CI/CD & Evidências',
      description: 'Integre pipelines YAML/JUnit e revise screenshots.',
      to: { pathname: '/app/cicd', search },
      Icon: GitBranch,
    },
  ];

  return (
    <div className="page-shell page-transition">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1 text-sm font-medium transition-colors hover:text-[var(--primary)]"
        style={{ color: 'var(--text-muted)' }}
      >
        <ChevronLeft size={16} aria-hidden="true" />
        <span>Voltar para Projetos</span>
      </Link>

      {projectQuery.isPending && (
        <div role="status" className="card p-6 flex items-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>Carregando projeto...</span>
        </div>
      )}

      {projectQuery.isError && (
        <div role="alert" className="card p-6 flex items-center gap-2.5 text-sm" style={{ color: 'var(--error)' }}>
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Projeto indisponível ou sem permissão de acesso.</span>
        </div>
      )}

      {project && (
        <>
          <header className="page-header">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
                Contexto do Projeto
              </p>
              <h1 className="mt-0.5">{project.name}</h1>
              {project.description && (
                <p className="mt-1 break-words text-sm" style={{ color: 'var(--text-muted)' }}>
                  {project.description}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {user?.role !== 'viewer' && !draft && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    update.reset();
                    setDraft({ name: project.name, description: project.description ?? '' });
                  }}
                >
                  <Pencil size={15} aria-hidden="true" />
                  <span>Editar projeto</span>
                </button>
              )}
              <Link className="btn-primary" to={{ pathname: '/executions', search }}>
                <PlayCircle size={15} aria-hidden="true" />
                <span>Ver Execuções</span>
              </Link>
            </div>
          </header>

          {draft && (
            <form
              className="card grid gap-4 p-4 sm:p-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.name.trim()) {
                  update.mutate({ name: draft.name.trim(), description: draft.description.trim() });
                }
              }}
            >
              <div>
                <label htmlFor="edit-project-name" className="block text-xs font-semibold mb-1.5">
                  Nome do projeto
                </label>
                <input
                  id="edit-project-name"
                  className="input"
                  required
                  maxLength={100}
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
              </div>

              <div>
                <label htmlFor="edit-project-desc" className="block text-xs font-semibold mb-1.5">
                  Descrição
                </label>
                <textarea
                  id="edit-project-desc"
                  className="input resize-y"
                  rows={3}
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
              </div>

              {update.isError && (
                <p role="alert" className="text-sm font-medium" style={{ color: 'var(--error)' }}>
                  Não foi possível salvar as alterações do projeto.
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={update.isPending || !draft.name.trim()}
                >
                  {update.isPending ? 'Salvando...' : 'Salvar alterações'}
                </button>
                <button
                  type="button"
                  className="btn-secondary"
                  disabled={update.isPending}
                  onClick={() => setDraft(null)}
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}

          {/* Contextual Archive / Evidence quick callout if available */}
          <div className="flex flex-wrap items-center gap-2">
            <Link className="btn-secondary" to="/app/evidence">
              <ImageIcon size={15} aria-hidden="true" />
              <span>Centro de Evidências</span>
            </Link>
            {archiveQuery.data ? (
              <Link className="btn-secondary" to={`/projects/${projectId}/catalog`}>
                <BookOpen size={15} aria-hidden="true" />
                <span>Acervo QA do Projeto</span>
              </Link>
            ) : (
              <Link className="btn-secondary" to="/app/qa-hub">
                <BookOpen size={15} aria-hidden="true" />
                <span>Abrir QA Hub</span>
              </Link>
            )}
          </div>

          {/* Visible Module Grid — No hidden submenus */}
          <section aria-labelledby="project-modules-title" className="space-y-3">
            <h2 id="project-modules-title" className="text-sm font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
              Módulos do projeto
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {modules.map((mod) => (
                <Link
                  key={mod.title}
                  to={mod.to}
                  className="card p-4 flex flex-col justify-between gap-3 transition-colors hover:border-[var(--primary)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
                >
                  <div className="flex items-start gap-3">
                    <span className="section-icon h-9 w-9">
                      <mod.Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                        {mod.title}
                      </h3>
                      <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {mod.description}
                      </p>
                    </div>
                  </div>
                  <span
                    className="inline-flex items-center gap-1 text-xs font-semibold"
                    style={{ color: 'var(--primary)' }}
                  >
                    <span>Acessar</span>
                    <ArrowRight size={13} aria-hidden="true" />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
