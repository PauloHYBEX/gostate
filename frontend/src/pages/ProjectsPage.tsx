import { useEffect, useMemo, useState } from 'react';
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
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { projectsApi } from '../lib/api';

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
  const canEdit = user?.role !== 'viewer';

  const [search, setSearch] = useState('');
  const [modal, setModal] = useState<{ mode: 'create' | 'edit'; project?: ProjectItem } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectItem | null>(null);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');

  const { data, isLoading, isError } = useQuery({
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

  useEffect(() => {
    if (!modal && !deleteTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setModal(null);
        setDeleteTarget(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [modal, deleteTarget]);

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
  const errMsg = ((create.error || update.error) as any)?.response?.data?.error;

  return (
    <div className="page-shell page-transition">
      <header className="page-header">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>
            Organização
          </p>
          <h1 className="mt-0.5">Projetos</h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Gerencie portfólios de testes, ambientes, suítes e equipes por produto.
          </p>
        </div>

        {canEdit && (
          <button type="button" className="btn-primary" onClick={openCreate}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>Novo Projeto</span>
          </button>
        )}
      </header>

      {/* Search bar */}
      {projects.length > 0 && (
        <div className="surface-bar flex flex-wrap items-center justify-between gap-3">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search
              className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              style={{ color: 'var(--text-muted)' }}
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
          <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {filtered.length} de {projects.length} {projects.length === 1 ? 'projeto' : 'projetos'}
          </span>
        </div>
      )}

      {isLoading ? (
        <div className="card p-10 flex items-center justify-center gap-2 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>Carregando projetos...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="card p-6 flex items-center gap-2.5 text-sm" style={{ color: 'var(--error)' }}>
          <AlertTriangle className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>Não foi possível carregar os projetos.</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="card p-12 text-center space-y-3">
          <FolderOpen className="w-10 h-10 mx-auto" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <p className="font-semibold" style={{ color: 'var(--text)' }}>
            Nenhum projeto cadastrado
          </p>
          <p className="text-sm max-w-md mx-auto" style={{ color: 'var(--text-muted)' }}>
            Crie seu primeiro projeto para organizar casos de teste, planos de regressão e execuções paralelas.
          </p>
          {canEdit && (
            <button type="button" className="btn-primary mx-auto" onClick={openCreate}>
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>Criar Projeto</span>
            </button>
          )}
        </div>
      ) : filtered.length === 0 ? (
        <div className="card p-8 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
          Nenhum projeto corresponde a "{search}".
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {filtered.map((project) => (
            <article
              key={project.id}
              className="card p-4 sm:p-5 flex flex-col justify-between gap-4 transition-colors hover:border-[var(--primary)]"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => navigate(`/projects/${project.id}`)}
                  className="flex items-start gap-3 min-w-0 flex-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] rounded-lg"
                >
                  <span className="section-icon mt-0.5">
                    <FolderKanban className="w-5 h-5" aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold text-base break-words" style={{ color: 'var(--text)' }}>
                      {project.name}
                    </span>
                    <span className="block text-xs mt-1 line-clamp-2" style={{ color: 'var(--text-muted)' }}>
                      {project.description || 'Sem descrição definida.'}
                    </span>
                  </span>
                </button>

                {canEdit && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      className="btn-ghost p-1.5"
                      aria-label={`Editar ${project.name}`}
                      onClick={() => openEdit(project)}
                      title="Editar projeto"
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="btn-ghost p-1.5 hover:text-[var(--error)]"
                      aria-label={`Excluir ${project.name}`}
                      onClick={() => setDeleteTarget(project)}
                      title="Excluir projeto"
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>

              <div
                className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t text-xs"
                style={{ borderColor: 'var(--border)' }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/app/test-cases?projectId=${encodeURIComponent(project.id)}`}
                    className="btn-secondary min-h-8 px-2.5 py-1 text-xs"
                  >
                    Casos de Teste
                  </Link>
                  <Link
                    to={`/executions?projectId=${encodeURIComponent(project.id)}`}
                    className="btn-secondary min-h-8 px-2.5 py-1 text-xs"
                  >
                    <PlayCircle size={13} aria-hidden="true" />
                    Execuções
                  </Link>
                </div>

                <Link
                  to={`/projects/${project.id}`}
                  className="inline-flex items-center gap-1 font-semibold hover:underline"
                  style={{ color: 'var(--primary)' }}
                >
                  <span>Abrir</span>
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label={modal.mode === 'create' ? 'Novo Projeto' : 'Editar Projeto'}
          onClick={() => setModal(null)}
        >
          <div
            className="card p-6 w-full max-w-md space-y-4"
            style={{ background: 'var(--surface-1)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
                {modal.mode === 'create' ? 'Novo Projeto' : 'Editar Projeto'}
              </h2>
              <button
                type="button"
                onClick={() => setModal(null)}
                aria-label="Fechar modal"
                className="btn-ghost p-1.5"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="project-modal-name"
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text)' }}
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
                  className="block text-xs font-semibold mb-1.5"
                  style={{ color: 'var(--text)' }}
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
            </div>

            {isMutationError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--error)' }}>
                {errMsg || 'Erro ao salvar o projeto.'}
              </p>
            )}

            <div className="flex gap-2 justify-end pt-1">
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
                <span>{modal.mode === 'create' ? 'Criar Projeto' : 'Salvar Alterações'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar exclusão de projeto"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="card p-6 w-full max-w-md space-y-4"
            style={{ background: 'var(--surface-1)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <span
                className="w-9 h-9 rounded-lg flex items-center justify-center shrink-0"
                style={{
                  background: 'color-mix(in srgb, var(--error) 14%, var(--surface-1))',
                  color: 'var(--error)',
                }}
              >
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-semibold">Excluir projeto?</h2>
                <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
                  Tem certeza que deseja excluir <strong style={{ color: 'var(--text)' }}>{deleteTarget.name}</strong>? Esta ação removerá suítes e casos vinculados.
                </p>
              </div>
            </div>

            {remove.isError && (
              <p role="alert" className="text-xs font-medium" style={{ color: 'var(--error)' }}>
                Não foi possível excluir o projeto.
              </p>
            )}

            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setDeleteTarget(null)}>
                Cancelar
              </button>
              <button
                type="button"
                disabled={remove.isPending}
                onClick={() => remove.mutate(deleteTarget.id)}
                className="inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-semibold text-white cursor-pointer disabled:opacity-50"
                style={{ background: '#b91c1c' }}
              >
                {remove.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />}
                <span>Excluir Projeto</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
