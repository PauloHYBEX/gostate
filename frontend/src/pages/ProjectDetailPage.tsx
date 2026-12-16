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
      code: '01',
      title: 'Casos de Teste',
      description: 'Estúdio ADE guiado, fluxo visual e Playwright.',
      to: { pathname: '/app/test-cases', search },
      Icon: ClipboardList,
    },
    {
      code: '02',
      title: 'Suítes & Coleções',
      description: `${suitesCount} ${suitesCount === 1 ? 'suíte cadastrada' : 'suítes cadastradas'} neste projeto.`,
      to: { pathname: projectWorkspacePaths.collections, search },
      Icon: Layers,
    },
    {
      code: '03',
      title: 'Planos de Teste',
      description: 'Baterias completas com paralelismo configurável.',
      to: { pathname: projectWorkspacePaths.plans, search },
      Icon: Activity,
    },
    {
      code: '04',
      title: 'Execuções',
      description: 'Lista hairline, Multi-Watch 2×2 e trace viewer.',
      to: { pathname: '/executions', search },
      Icon: PlayCircle,
    },
    {
      code: '05',
      title: 'Ambientes',
      description: 'URLs base, variáveis de ambiente e perfis.',
      to: { pathname: projectWorkspacePaths.environments, search },
      Icon: Globe2,
    },
    {
      code: '06',
      title: 'Scripts IDE',
      description: 'Scripts Playwright dedicados vinculados ao projeto.',
      to: { pathname: '/scripts', search },
      Icon: Code2,
    },
    {
      code: '07',
      title: 'Equipe & Acessos',
      description: 'Controle os membros e papéis autorizados.',
      to: { pathname: projectWorkspacePaths.team, search },
      Icon: Users,
    },
    {
      code: '08',
      title: 'CI/CD & Evidências',
      description: 'Pipelines YAML/JUnit e galeria de screenshots.',
      to: { pathname: '/app/cicd', search },
      Icon: GitBranch,
    },
  ];

  return (
    <div className="page-shell-wide page-transition">
      <Link
        to="/projects"
        className="inline-flex items-center gap-1 font-mono text-xs uppercase tracking-wider transition-colors hover:text-[var(--brand)]"
        style={{ color: 'var(--muted)' }}
      >
        <ChevronLeft size={14} aria-hidden="true" />
        <span>Voltar para Projetos</span>
      </Link>

      {projectQuery.isPending && (
        <div role="status" className="oc-pane p-6 flex items-center gap-2 font-mono text-xs" style={{ color: 'var(--muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <span>CARREGANDO PROJETO...</span>
        </div>
      )}

      {projectQuery.isError && (
        <div role="alert" className="oc-pane p-6 flex items-center gap-2.5 font-mono text-xs" style={{ color: 'var(--brand)' }}>
          <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>Projeto indisponível ou sem permissão de acesso.</span>
        </div>
      )}

      {project && (
        <>
          <header className="page-header">
            <div className="min-w-0">
              <span className="oc-eyebrow mb-1.5">Contexto do Projeto</span>
              <h1>{project.name}</h1>
              {project.description && (
                <p className="prose-copy mt-1 break-words text-sm" style={{ color: 'var(--muted-2)' }}>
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
                  <Pencil size={14} aria-hidden="true" />
                  <span>Editar projeto</span>
                </button>
              )}
              <Link className="btn-primary" to={{ pathname: '/executions', search }}>
                <PlayCircle size={14} aria-hidden="true" />
                <span>Ver Execuções</span>
              </Link>
            </div>
          </header>

          {draft && (
            <form
              className="oc-pane grid gap-4 p-4 sm:p-5"
              onSubmit={(event) => {
                event.preventDefault();
                if (draft.name.trim()) {
                  update.mutate({ name: draft.name.trim(), description: draft.description.trim() });
                }
              }}
            >
              <div>
                <label htmlFor="edit-project-name" className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">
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
                <label htmlFor="edit-project-desc" className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5">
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
                <p role="alert" className="font-mono text-xs font-medium" style={{ color: 'var(--brand)' }}>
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

          <div className="flex flex-wrap items-center gap-2">
            <Link className="btn-secondary" to="/app/evidence">
              <ImageIcon size={14} aria-hidden="true" />
              <span>Centro de Evidências</span>
            </Link>
            {archiveQuery.data ? (
              <Link className="btn-secondary" to={`/projects/${projectId}/catalog`}>
                <BookOpen size={14} aria-hidden="true" />
                <span>Acervo QA do Projeto</span>
              </Link>
            ) : (
              <Link className="btn-secondary" to="/app/qa-hub">
                <BookOpen size={14} aria-hidden="true" />
                <span>Abrir QA Hub</span>
              </Link>
            )}
          </div>

          <section aria-labelledby="project-modules-title" className="space-y-3">
            <h2 id="project-modules-title" className="oc-eyebrow">
              Módulos do Projeto
            </h2>
            <div className="oc-mosaic grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 rounded-[6px] overflow-hidden border border-[var(--hair)]">
              {modules.map((mod) => (
                <Link
                  key={mod.title}
                  to={mod.to}
                  className="oc-mosaic-cell p-4 flex flex-col justify-between gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
                >
                  <div className="flex items-start gap-3">
                    <span className="section-icon">
                      <mod.Icon className="w-4 h-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <span className="font-mono text-[10px]" style={{ color: 'var(--muted)' }}>
                        [{mod.code}]
                      </span>
                      <h3 className="font-mono text-sm font-semibold mt-0.5" style={{ color: 'var(--ink)' }}>
                        {mod.title}
                      </h3>
                      <p className="prose-copy text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
                        {mod.description}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold" style={{ color: 'var(--brand)' }}>
                    <span>ACESSAR</span>
                    <ArrowRight size={12} aria-hidden="true" />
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
