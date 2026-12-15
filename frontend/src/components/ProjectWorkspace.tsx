import type { ComponentType } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createSearchParams, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { AlertTriangle, FolderKanban, Loader2 } from 'lucide-react';
import { projectsApi } from '../lib/api';

type ProjectOption = { id: string; name: string };

export const projectWorkspacePaths = {
  collections: '/app/test-collections',
  plans: '/app/test-plans',
  environments: '/app/environments',
  team: '/app/team',
} as const;

export function LegacyProjectWorkspace({ path }: { path: string }) {
  const { projectId = '' } = useParams();
  return (
    <Navigate
      replace
      to={{ pathname: path, search: createSearchParams({ projectId }).toString() }}
    />
  );
}

export function ProjectWorkspace({
  title,
  Page,
}: {
  title: string;
  Page: ComponentType<{ projectId: string }>;
}) {
  const [params, setParams] = useSearchParams();
  const projects = useQuery({ queryKey: ['projects'], queryFn: projectsApi.list });
  const options: ProjectOption[] = projects.data?.data.projects ?? [];
  const requestedId = params.get('projectId');
  const project = projects.isSuccess
    ? options.find((option) => option.id === requestedId)
    : undefined;

  return (
    <>
      <div className="max-w-7xl mx-auto w-full px-4 sm:px-8 pt-6 space-y-4">
        {!project && (
          <div className="space-y-1 pb-4 border-b border-[var(--border)]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
              Contexto de projeto
            </p>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text)]">
              {title}
            </h1>
          </div>
        )}

        <div className="card flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2">
          <label
            htmlFor="workspace-project"
            className="flex items-center gap-1.5 text-sm font-medium text-[var(--text)]"
          >
            <FolderKanban className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>Projeto</span>
          </label>
          <select
            id="workspace-project"
            className="input w-full sm:max-w-md cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            value={project?.id ?? ''}
            disabled={projects.isPending || projects.isError || options.length === 0}
            onChange={({ target }) =>
              setParams(target.value ? { projectId: target.value } : {})
            }
          >
            <option value="">Selecione um projeto</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>

          {projects.isPending && (
            <p
              role="status"
              className="flex items-center gap-2 text-xs text-[var(--text-muted)] pt-1"
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none text-[var(--primary)]" aria-hidden="true" />
              <span>Carregando projetos…</span>
            </p>
          )}
          {projects.isError && (
            <p
              role="alert"
              className="flex items-center gap-2 text-xs font-medium text-[var(--error)] pt-1"
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Não foi possível carregar os projetos.</span>
            </p>
          )}
          {projects.isSuccess && !project && (
            <p role="status" className="text-xs text-[var(--text-muted)] pt-1">
              {requestedId
                ? 'Projeto indisponível.'
                : options.length
                  ? 'Selecione um projeto para continuar.'
                  : 'Nenhum projeto disponível.'}
            </p>
          )}
        </div>
      </div>
      {project && <Page key={project.id} projectId={project.id} />}
    </>
  );
}
