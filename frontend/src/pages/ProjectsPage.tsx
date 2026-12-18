import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ChevronRight,
  FolderKanban,
  FolderOpen,
  Loader2,
  Pencil,
  PlayCircle,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { projectsApi } from '../lib/api';
import { navigateWithTransition } from '@shared/viewTransition';
import { extractApiError } from '@shared/formatters';
import TechnicalDialog from '@shared/components/TechnicalDialog';

interface ProjectItem {
  id: string;
  name: string;
  description?: string | null;
  created_at?: string;
}

export default function ProjectsPage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; project?: ProjectItem } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['projects'],
    queryFn: () => projectsApi.list(),
  });

  const projects: ProjectItem[] = data?.data?.projects ?? [];

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return projects;
    return projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description || '').toLowerCase().includes(q)
    );
  }, [projects, search]);

  const openCreate = () => {
    setName('');
    setDesc('');
    setModal({ mode: 'create' });
  };

  const openEdit = (p: ProjectItem) => {
    setName(p.name);
    setDesc(p.description || '');
    setModal({ mode: 'edit', project: p });
  };

  const create = useMutation({
    mutationFn: () => projectsApi.create({ name: name.trim(), description: desc.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setModal(null);
    },
  });

  const update = useMutation({
    mutationFn: () =>
      projectsApi.update(modal!.project!.id, { name: name.trim(), description: desc.trim() }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setModal(null);
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => projectsApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['projects'] });
      qc.invalidateQueries({ queryKey: ['dashboard'] });
      setDeleteTarget(null);
    },
  });

  const handleSubmit = () => {
    if (!name.trim()) return;
    if (modal?.mode === 'create') create.mutate();
    else update.mutate();
  };

  const isPending = create.isPending || update.isPending;
  const isMutationError = create.isError || update.isError;
  const mutationError = create.error || update.error;
  const errMsg = mutationError ? extractApiError(mutationError, 'Erro ao salvar projeto') : undefined;

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="min-w-0">
          <span className="oc-eyebrow mb-1.5">Portfólio</span>
          <h1>Projetos</h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie suítes de testes, ambientes, rotinas e acessos por aplicação.
          </p>
        </div>

        {isAdmin && (
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Novo Projeto</span>
          </button>
        )}
      </header>

      {projects.length > 0 && (
        <div className="surface-bar flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--muted)' }}
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filtrar projetos por nome ou descrição..."
              aria-label="Filtrar projetos"
              className="input pl-9"
            />
          </div>
          <span className="font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
            {filtered.length} / {projects.length} PROJETOS
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="oc-pane p-10 flex items-center justify-center gap-2 font-mono text-xs" style={{ color: 'var(--muted)' }}>
          <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <span>CARREGANDO PROJETOS...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="oc-pane p-6 flex flex-wrap items-center justify-between gap-3 font-mono text-xs" style={{ color: 'var(--brand)' }}>
          <span className="inline-flex items-center gap-2.5">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível carregar os projetos.</span>
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : projects.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-3">
          <FolderOpen className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            Nenhum projeto cadastrado
          </p>
          <p className="prose-copy text-xs max-w-md mx-auto" style={{ color: 'var(--muted-2)' }}>
            Crie seu primeiro projeto para organizar casos de teste, planos de regressão e execuções paralelas.
          </p>
          {isAdmin && (
            <button type="button" className="btn-primary mx-auto" onClick={openCreate}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Criar Projeto</span>
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="oc-pane p-8 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
          Nenhum projeto corresponde a "{search}".
        </div>
      ) : (
        <div className="oc-mosaic grid-cols-1 md:grid-cols-2 rounded-[6px] overflow-hidden border border-[var(--hair)] cv-auto">
          {filtered.map((project, idx) => (
            <article
              key={project.id}
              className="oc-mosaic-cell p-4 sm:p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigateWithTransition(navigate, `/projects/${project.id}`)}
                  className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] rounded-[4px]"
                >
                  <span className="section-icon mt-0.5">
                    <FolderKanban className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-[10px] uppercase tracking-wider mb-0.5" style={{ color: 'var(--muted)' }}>
                      PRJ-{String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="block font-mono font-semibold text-sm sm:text-base break-words" style={{ color: 'var(--ink)' }}>
                      {project.name}
                    </span>
                    <span className="prose-copy block text-xs mt-1 line-clamp-2" style={{ color: 'var(--muted-2)' }}>
                      {project.description || 'Sem descrição definida.'}
                    </span>
                  </span>
                </button>

                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      className="btn-ghost p-1.5"
                      aria-label={`Editar ${project.name}`}
                      onClick={() => openEdit(project)}
                      title="Editar projeto"
                    >
                      <Pencil size={14} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-1.5 hover:text-[var(--brand)]"
                      aria-label={`Excluir ${project.name}`}
                      onClick={() => setDeleteTarget(project)}
                      title="Excluir projeto"
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs"
                style={{ borderColor: 'var(--hair)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/app/test-cases?projectId=${encodeURIComponent(project.id)}`}
                    className="btn-secondary min-h-8 px-2.5 py-1 text-[11px]"
                  >
                    Casos de Teste
                  </Link>
                  <Link
                    to={`/executions?projectId=${encodeURIComponent(project.id)}`}
                    className="btn-secondary min-h-8 px-2.5 py-1 text-[11px]"
                  >
                    <PlayCircle size={12} aria-hidden="true" />
                    Execuções
                  </Link>
                </div>

                <Link
                  to={`/projects/${project.id}`}
                  className="inline-flex items-center gap-1 font-mono text-xs font-semibold hover:underline"
                  style={{ color: 'var(--brand)' }}
                >
                  <span>ABRIR</span>
                  <ChevronRight size={13} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Dialog */}
      <TechnicalDialog
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        eyebrow="Portfólio"
        title={modal?.mode === 'create' ? 'Novo Projeto' : 'Editar Projeto'}
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setModal(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={!name.trim() || isPending}
              onClick={handleSubmit}
            >
              {isPending && <Loader2 className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              <span>{modal?.mode === 'create' ? 'Criar Projeto' : 'Salvar Alterações'}</span>
            </button>
          </>
        }
      >
        <div className="p-5 space-y-3.5">
          <div>
            <label
              htmlFor="project-modal-name"
              className="oc-label"
              style={{ color: 'var(--ink)' }}
            >
              Nome do projeto
            </label>
            <input
              id="project-modal-name"
              className="input"
              placeholder="Ex: Portal Essence B2B"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onKeyDown={(e) => e.key === 'Enter' && name.trim() && handleSubmit()}
            />
          </div>
          <div>
            <label
              htmlFor="project-modal-desc"
              className="oc-label"
              style={{ color: 'var(--ink)' }}
            >
              Descrição (opcional)
            </label>
            <textarea
              id="project-modal-desc"
              className="input resize-none"
              rows={3}
              placeholder="Escopo funcional ou aplicação alvo"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
            />
          </div>
          {isMutationError && (
            <p role="alert" className="font-mono text-xs font-medium" style={{ color: 'var(--brand)' }}>
              {errMsg || 'Erro ao salvar o projeto.'}
            </p>
          )}
        </div>
      </TechnicalDialog>

      {/* Confirm Delete Dialog */}
      <TechnicalDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        eyebrow="Ação Destrutiva"
        title="Excluir projeto"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
              Cancelar
            </button>
            <button
              type="button"
              disabled={remove.isPending}
              onClick={() => deleteTarget && remove.mutate(deleteTarget.id)}
              className="btn-primary"
            >
              {remove.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
              <span>Confirmar Exclusão</span>
            </button>
          </>
        }
      >
        <div className="p-5 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          <div className="min-w-0 space-y-2">
            <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
              Tem certeza que deseja excluir <strong style={{ color: 'var(--ink)' }}>{deleteTarget?.name}</strong>? Esta ação removerá suítes e casos vinculados.
            </p>
            {remove.isError && (
              <p role="alert" className="font-mono text-xs font-medium" style={{ color: 'var(--brand)' }}>
                Não foi possível excluir o projeto.
              </p>
            )}
          </div>
        </div>
      </TechnicalDialog>
    </div>
  );
}
