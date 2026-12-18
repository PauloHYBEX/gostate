import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { isAxiosError } from 'axios';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowUpRight,
  ClipboardList,
  FolderKanban,
  Layers,
  Loader2,
  Plus,
  Wand2,
  X,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { projectsApi, suitesApi, testcasesApi } from '../lib/api';
import { navigateWithTransition } from '@shared/viewTransition';
import EssenceRoutinesPanel from '../features/qa-authoring/EssenceRoutinesDrawer';

type NamedRecord = { id: string; name: string };
type TestCaseSummary = {
  id: string;
  title: string;
  type: string;
  status: string;
};

const statusLabels: Record<string, string> = {
  active: 'Ativo',
  draft: 'Rascunho',
  archived: 'Arquivado',
};
const typeLabels: Record<string, string> = {
  web: 'Web',
  api: 'API',
  mobile: 'Mobile',
  mixed: 'Misto',
};

function editorPath(suiteId: string, caseId: string) {
  return `/suites/${encodeURIComponent(suiteId)}/testcases/${encodeURIComponent(caseId)}/editor`;
}

function searchableTitle(value: string) {
  return value.trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/\p{M}/gu, '');
}

function supportedFilter(value: string | null, options: Record<string, string>) {
  return value && Object.prototype.hasOwnProperty.call(options, value) ? value : '';
}

export default function TestCaseCatalogPage() {
  const { user } = useAuth();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [title, setTitle] = useState('');
  const [showRoutines, setShowRoutines] = useState(false);
  const projectId = params.get('projectId') ?? '';
  const suiteId = params.get('suiteId') ?? '';
  const search = params.get('q') ?? '';
  const type = supportedFilter(params.get('type'), typeLabels);
  const status = supportedFilter(params.get('status'), statusLabels);
  const titleQuery = searchableTitle(search);
  const hasFilters = Boolean(search || type || status);

  const updateParams = (updates: Record<string, string>, replace = false) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next, { replace });
  };

  const projects = useQuery({ queryKey: ['projects'], queryFn: projectsApi.list });
  const projectOptions: NamedRecord[] = projects.data?.data.projects ?? [];
  const onlyProject = projectOptions.length === 1 ? projectOptions[0].id : '';
  useEffect(() => {
    if (projectId || !onlyProject) return;
    const next = new URLSearchParams(params);
    next.set('projectId', onlyProject);
    setParams(next, { replace: true });
  }, [onlyProject, params, projectId, setParams]);
  const project = projects.isSuccess ? projectOptions.find((option) => option.id === projectId) : undefined;
  const suites = useQuery({
    queryKey: ['suites', projectId],
    queryFn: () => suitesApi.list(projectId),
    enabled: Boolean(project),
  });
  const suiteOptions: NamedRecord[] = suites.data?.data.suites ?? [];
  const suite = project && suites.isSuccess ? suiteOptions.find((option) => option.id === suiteId) : undefined;
  const cases = useQuery({
    queryKey: ['testcases', suiteId],
    queryFn: () => testcasesApi.list(suiteId),
    enabled: Boolean(suite),
  });
  const testCases: TestCaseSummary[] = cases.data?.data.test_cases ?? [];
  const visibleCases = testCases.filter(testCase =>
    (!titleQuery || searchableTitle(testCase.title).includes(titleQuery)) &&
    (!type || testCase.type === type) &&
    (!status || testCase.status === status)
  );
  const create = useMutation({
    mutationFn: (draft: { suiteId: string; title: string }) =>
      testcasesApi.create(draft.suiteId, { title: draft.title, status: 'draft', steps: [] }),
    onSuccess: (response, draft) => {
      void queryClient.invalidateQueries({ queryKey: ['testcases', draft.suiteId] });
      void queryClient.invalidateQueries({ queryKey: ['projects'] });
      navigateWithTransition(navigate, editorPath(draft.suiteId, response.data.test_case.id));
    },
  });

  const isLoadingList = projects.isPending || (Boolean(project) && suites.isPending) || (Boolean(suite) && cases.isPending);
  const isErrorList = projects.isError || (Boolean(project) && suites.isError) || (Boolean(suite) && cases.isError);

  const listStatus = (() => {
    if (projects.isPending) return 'Carregando projetos…';
    if (projects.isError) return 'Não foi possível carregar os projetos.';
    if (!projectOptions.length) return 'Nenhum projeto disponível.';
    if (!project) return projectId ? 'Projeto indisponível. Selecione um projeto.' : 'Selecione um projeto.';
    if (suites.isPending) return 'Carregando coleções…';
    if (suites.isError) return 'Não foi possível carregar as coleções.';
    if (!suiteOptions.length) return 'Este projeto ainda não tem coleções.';
    if (!suite) return suiteId ? 'Coleção indisponível. Selecione uma coleção.' : 'Selecione uma coleção.';
    if (cases.isPending) return 'Carregando casos de teste…';
    if (cases.isError) return 'Não foi possível carregar os casos.';
    if (!testCases.length) return 'Esta coleção ainda não tem casos.';
    if (!visibleCases.length) return 'Nenhum caso corresponde aos filtros.';
    return '';
  })();

  return (
    <div className="page-shell">
      {/* Proportional Header */}
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Planejamento · Catálogo
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text)]">
            Casos de teste
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Consulte casos por projeto e coleção ou inicie um novo rascunho direto para o editor.
          </p>
        </div>

        {suite && cases.isSuccess && (
          <div className="inline-flex items-center gap-2 self-start sm:self-auto rounded-md border border-[var(--border)] bg-[var(--surface-1)] px-3 py-1.5 text-xs font-medium text-[var(--text-muted)] shrink-0">
            <ClipboardList className="w-3.5 h-3.5 text-[var(--primary)]" aria-hidden="true" />
            <span role="status" aria-label="Contagem de casos">
              <strong className="font-semibold text-[var(--text)]">{visibleCases.length}</strong>
              {' de '}{testCases.length}{testCases.length === 1 ? ' caso' : ' casos'}
            </span>
          </div>
        )}
      </header>

      {/* Context & Filters Bar */}
      <section
        aria-label="Seleção de contexto"
        className="card p-4 sm:p-5 grid gap-4 sm:grid-cols-2"
      >
        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor="catalog-project"
            className="flex items-center gap-1.5 text-sm font-medium text-[var(--text)]"
          >
            <FolderKanban className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>Projeto</span>
          </label>
          <select
            id="catalog-project"
            className="input w-full cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            value={project?.id ?? ''}
            disabled={create.isPending}
            onChange={(event) => {
              create.reset();
              updateParams({ projectId: event.target.value, suiteId: '' });
            }}
          >
            {(projectOptions.length !== 1 || !projectId) && <option value="">Selecione um projeto</option>}
            {projectOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>

        <div className="min-w-0 space-y-1.5">
          <label
            htmlFor="catalog-suite"
            className="flex items-center gap-1.5 text-sm font-medium text-[var(--text)]"
          >
            <Layers className="w-3.5 h-3.5 text-[var(--text-muted)]" aria-hidden="true" />
            <span>Coleção</span>
          </label>
          <select
            id="catalog-suite"
            className="input w-full cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
            value={suite?.id ?? ''}
            disabled={!project || create.isPending}
            onChange={(event) => {
              create.reset();
              updateParams({ suiteId: event.target.value });
            }}
          >
            <option value="">Selecione uma coleção</option>
            {suiteOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </select>
        </div>
      </section>

      {suite && (
        <section aria-label="Filtros dos casos" className="card p-4 sm:p-5 space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="min-w-0 block text-sm" htmlFor="catalog-search">
              Buscar por título
              <input
                id="catalog-search"
                className="input mt-1 w-full"
                type="search"
                value={search}
                onChange={event => updateParams({ q: event.target.value }, true)}
              />
            </label>
            <label className="min-w-0 block text-sm" htmlFor="catalog-type">
              Tipo
              <select id="catalog-type" aria-label="Tipo" className="input mt-1 w-full" value={type} onChange={event => updateParams({ type: event.target.value }, true)}>
                <option value="">Todos os tipos</option>
                {Object.entries(typeLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            <label className="min-w-0 block text-sm" htmlFor="catalog-status">
              Situação
              <select id="catalog-status" aria-label="Situação" className="input mt-1 w-full" value={status} onChange={event => updateParams({ status: event.target.value }, true)}>
                <option value="">Todas as situações</option>
                {Object.entries(statusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
          </div>
          {hasFilters && (
            <button className="btn-ghost text-sm" onClick={() => updateParams({ q: '', type: '', status: '' }, true)}>
              Limpar filtros
            </button>
          )}
        </section>
      )}

      {/* Draft Creation Card */}
      {suite && user?.role !== 'viewer' && (
        <form
          className="card p-4 sm:p-5 space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (title.trim() && !create.isPending) {
              create.mutate({ suiteId: suite.id, title: title.trim() });
            }
          }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--border)]">
            <div className="space-y-0.5 min-w-0">
              <h2 className="text-sm font-semibold text-[var(--text)]">Novo rascunho de caso</h2>
              <p className="text-xs text-[var(--text-muted)]">
                O rascunho será aberto no editor com a Criação guiada QA disponível.
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2.5 py-1 text-xs text-[var(--text-muted)]">
              Coleção obrigatória:{' '}
              <strong className="font-semibold text-[var(--text)]">{suite.name}</strong>
            </span>
            <button
              type="button"
              onClick={() => setShowRoutines((v) => !v)}
              className="btn-secondary min-h-8 py-1 px-3 text-xs"
            >
              {showRoutines ? <X className="w-3.5 h-3.5" /> : <Wand2 className="w-3.5 h-3.5 text-[var(--primary)]" />}
              <span>{showRoutines ? 'Ocultar Rotinas Essence' : 'Gerar de Rotina Essence QA'}</span>
            </button>
          </div>

          {showRoutines && (
            <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)]/50 p-4">
              <EssenceRoutinesPanel
                projectId={projectId}
                suiteId={suite.id}
                saveToProject
                onGenerated={(res) => {
                  void queryClient.invalidateQueries({ queryKey: ['testcases', suite.id] });
                  if (res.test_case?.id) {
                    navigateWithTransition(navigate, editorPath(suite.id, res.test_case.id));
                  } else {
                    setShowRoutines(false);
                  }
                }}
              />
            </div>
          )}

          <div className="flex flex-col sm:flex-row sm:items-end gap-3">
            <div className="flex-1 min-w-0 space-y-1.5">
              <label
                htmlFor="catalog-new-case-title"
                className="block text-sm font-medium text-[var(--text)]"
              >
                Nome do novo caso
              </label>
              <input
                id="catalog-new-case-title"
                className="input w-full"
                required
                maxLength={200}
                placeholder="Ex.: Validar consulta de disponibilidade da API"
                value={title}
                disabled={create.isPending}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn-primary w-full sm:w-auto shrink-0"
              disabled={create.isPending || !title.trim()}
            >
              {create.isPending ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  <span>Criando rascunho…</span>
                </>
              ) : (
                <>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  <span>Criar rascunho e abrir editor</span>
                </>
              )}
            </button>
          </div>

          {create.isError && (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md border border-[var(--error)]/40 bg-[var(--error)]/10 px-3 py-2.5 text-xs sm:text-sm text-[var(--text)]"
            >
              <AlertTriangle className="w-4 h-4 mt-0.5 text-[var(--error)] shrink-0" aria-hidden="true" />
              <span>
                {isAxiosError(create.error) && create.error.response?.status === 403
                  ? 'Você não tem permissão para criar casos nesta coleção.'
                  : 'Não foi possível criar o caso. Confira o título e tente novamente.'}
              </span>
            </p>
          )}
        </form>
      )}

      {/* Results or Status State */}
      {listStatus ? (
        <div
          role={isErrorList ? 'alert' : 'status'}
          className={`rounded-lg border px-4 py-8 text-center flex flex-col items-center justify-center gap-2 ${
            isErrorList
              ? 'border-[var(--error)]/40 bg-[var(--error)]/10 text-[var(--text)]'
              : 'border-dashed border-[var(--border)] bg-[var(--surface-1)] text-[var(--text-muted)]'
          }`}
        >
          {isLoadingList ? (
            <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none text-[var(--primary)]" aria-hidden="true" />
          ) : isErrorList ? (
            <AlertTriangle className="w-5 h-5 text-[var(--error)]" aria-hidden="true" />
          ) : (
            <ClipboardList className="w-5 h-5 text-[var(--text-muted)]" aria-hidden="true" />
          )}
          <p className="text-sm font-medium">{listStatus}</p>
        </div>
      ) : (
        <section aria-label="Lista de casos da coleção" className="space-y-2.5">
          <ul aria-label="Casos da coleção" className="oc-ledger divide-y divide-[var(--border)]">
            {visibleCases.map((testCase) => (
              <li
                key={testCase.id}
                className="cv-auto px-4 py-3.5 transition-colors duration-150 motion-reduce:transition-none hover:bg-[var(--deep)]"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <Link
                      className="inline-flex items-center gap-1.5 text-sm sm:text-[15px] font-semibold text-[var(--text)] hover:text-[var(--primary)] transition-colors break-words focus:outline-none focus-visible:underline"
                      to={editorPath(suiteId, testCase.id)}
                    >
                      <span>{testCase.title}</span>
                      <ArrowUpRight className="w-3.5 h-3.5 shrink-0 opacity-60" aria-hidden="true" />
                    </Link>
                    <p className="text-xs text-[var(--text-muted)]">
                      {typeLabels[testCase.type] ?? testCase.type} ·{' '}
                      {statusLabels[testCase.status] ?? testCase.status}
                    </p>
                  </div>
                  <div className="hidden sm:flex items-center gap-1.5 shrink-0">
                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                      {typeLabels[testCase.type] ?? testCase.type}
                    </span>
                    <span className="rounded-md border border-[var(--border)] bg-[var(--surface-2)] px-2 py-0.5 text-[11px] font-medium text-[var(--text)]">
                      {statusLabels[testCase.status] ?? testCase.status}
                    </span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
