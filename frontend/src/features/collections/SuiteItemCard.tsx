import { useState } from 'react';
import { createSearchParams, Link, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRightLeft,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Copy,
  Loader2,
  Pencil,
  Play,
  PlayCircle,
  Plus,
  Square,
  Trash2,
} from 'lucide-react';
import { formatDate } from '@shared/formatters';
import { testcasesApi } from '../../lib/api';
import { statusBadgeClass, statusLabel } from '../../lib/utils';

export interface Collection {
  id: string;
  name: string;
  description: string | null;
  order_index: number;
  tc_count: number;
}

interface TestCaseItem {
  id: string;
  title: string;
  tags?: string | string[] | null;
  priority?: string;
  last_exec_id?: string | null;
  last_exec_status?: string | null;
  last_exec_at?: string | null;
  exec_count?: number;
}

function parseTags(raw: string | string[] | null | undefined): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(String) : [];
  } catch {
    return [];
  }
}

export interface SuiteItemCardProps {
  suite: Collection;
  projectId: string;
  canWrite: boolean;
  open: boolean;
  onToggle: () => void;
  onDelete: () => void;
  onRename: (name: string) => void;
  showTcForm: boolean;
  onShowTcForm: () => void;
  tcTitle: string;
  onTcTitle: (value: string) => void;
  onCreateTc: () => void;
  onDeleteTc: (tcId: string) => void;
  onMoveTc: (tcId: string, targetSuiteId: string) => void;
  onDuplicateTc: (tcId: string, targetSuiteId?: string) => void;
  otherSuites: Collection[];
  onRunTc: (tcId: string, title: string) => void;
  onRunSuite: () => void;
  onEditTc: (tcId: string) => void;
  creating: boolean;
  tagFilter: string;
  searchFilter: string;
  bulkSelected: Set<string>;
  bulkSuiteCtx: string | null;
  onBulkToggle: (tcId: string, suiteId: string) => void;
}

export default function SuiteItemCard({
  suite,
  projectId,
  canWrite,
  open,
  onToggle,
  onDelete,
  onRename,
  showTcForm,
  onShowTcForm,
  tcTitle,
  onTcTitle,
  onCreateTc,
  onDeleteTc,
  onMoveTc,
  onDuplicateTc,
  otherSuites,
  onRunTc,
  onRunSuite,
  onEditTc,
  creating,
  tagFilter,
  searchFilter,
  bulkSelected,
  bulkSuiteCtx,
  onBulkToggle,
}: SuiteItemCardProps) {
  const navigate = useNavigate();
  const { data, isLoading, isError } = useQuery({
    queryKey: ['testcases', suite.id],
    queryFn: () => testcasesApi.list(suite.id),
    enabled: open,
  });

  const allTcs = (data?.data?.test_cases || []) as TestCaseItem[];
  const tcs = allTcs.filter((tc) => {
    const tags = parseTags(tc.tags);
    const matchesTag = !tagFilter || tags.some((t) => t.includes(tagFilter));
    const matchesSearch = !searchFilter || tc.title.toLowerCase().includes(searchFilter.toLowerCase());
    return matchesTag && matchesSearch;
  });
  const isFiltering = Boolean(tagFilter || searchFilter);
  const [editingName, setEditingName] = useState(false);
  const [nameVal, setNameVal] = useState(suite.name);

  const commitRename = () => {
    if (nameVal.trim() && nameVal.trim() !== suite.name) onRename(nameVal.trim());
    setEditingName(false);
  };

  return (
    <div>
      <div
        className="flex flex-wrap items-center gap-2 px-4 py-3 transition-colors group hover:bg-[var(--deep)] cursor-pointer"
        onClick={() => !editingName && onToggle()}
      >
        <button
          type="button"
          className="shrink-0"
          aria-label={`Casos de ${suite.name}`}
          aria-expanded={open}
          onClick={(e) => {
            e.stopPropagation();
            onToggle();
          }}
        >
          {open ? (
            <ChevronDown className="w-4 h-4" style={{ color: 'var(--muted)' }} />
          ) : (
            <ChevronRight className="w-4 h-4" style={{ color: 'var(--muted)' }} />
          )}
        </button>

        {editingName ? (
          <input
            className="input flex-1 text-sm py-0.5 px-2 h-7"
            value={nameVal}
            aria-label="Novo nome da coleção"
            maxLength={100}
            autoFocus
            onChange={(e) => setNameVal(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename();
              if (e.key === 'Escape') {
                setNameVal(suite.name);
                setEditingName(false);
              }
            }}
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <span className="font-mono font-semibold text-xs sm:text-sm flex-1 min-w-24 break-words">{suite.name}</span>
        )}

        <span className="oc-role-badge tabular-nums">
          {suite.tc_count || 0} {suite.tc_count === 1 ? 'caso' : 'casos'}
        </span>

        <Link
          className="font-mono text-xs font-semibold hover:underline"
          style={{ color: 'var(--cyan)' }}
          to={{ pathname: '/app/test-cases', search: createSearchParams({ projectId, suiteId: suite.id }).toString() }}
          aria-label={`Abrir catálogo de casos de ${suite.name}`}
          onClick={(event) => event.stopPropagation()}
        >
          Abrir catálogo
        </Link>

        {canWrite && (
          <>
            <button
              type="button"
              className="btn-ghost p-1.5"
              title="Renomear coleção"
              onClick={(e) => {
                e.stopPropagation();
                setEditingName(true);
                setNameVal(suite.name);
              }}
            >
              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--emerald)]"
              title="Executar coleção inteira"
              onClick={(e) => {
                e.stopPropagation();
                onRunSuite();
              }}
            >
              <PlayCircle className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--cyan)]"
              title="Adicionar caso"
              onClick={(e) => {
                e.stopPropagation();
                onShowTcForm();
              }}
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="btn-ghost p-1.5 hover:text-[var(--brand)]"
              title="Excluir coleção"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
            >
              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </>
        )}
      </div>

      {showTcForm && (
        <div className="px-4 pb-3 flex gap-2 border-t" style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}>
          <input
            className="input flex-1 mt-3"
            placeholder="Título do caso de teste *"
            value={tcTitle}
            onChange={(e) => onTcTitle(e.target.value)}
            autoFocus
          />
          <button type="button" className="btn-primary mt-3" disabled={!tcTitle.trim() || creating} onClick={onCreateTc}>
            {creating && <Loader2 className="w-3 h-3 animate-spin" />} Criar
          </button>
        </div>
      )}

      {open && (
        <div className="border-t divide-y divide-[var(--hair)]" style={{ borderColor: 'var(--hair)' }}>
          {isLoading ? (
            <p role="status" className="p-3 font-mono text-xs" style={{ color: 'var(--muted)' }}>
              Carregando casos…
            </p>
          ) : isError ? (
            <p role="alert" className="p-3 font-mono text-xs" style={{ color: 'var(--brand)' }}>
              Não foi possível carregar os casos.
            </p>
          ) : tcs.length === 0 ? (
            <p className="font-mono text-xs px-10 py-4" style={{ color: 'var(--muted)' }}>
              {isFiltering ? 'Nenhum resultado para este filtro' : 'Nenhum caso de teste nesta coleção'}
            </p>
          ) : (
            tcs.map((tc) => {
              const tags = parseTags(tc.tags);
              return (
                <div
                  key={tc.id}
                  className="flex flex-wrap items-center gap-2 px-4 sm:px-10 py-2.5 transition-colors group hover:bg-[var(--deep)]"
                >
                  {canWrite && (
                    <button
                      type="button"
                      className="shrink-0 p-0.5 rounded transition-colors cursor-pointer"
                      style={{
                        color: bulkSelected.has(tc.id) ? 'var(--brand)' : 'var(--muted)',
                        opacity: bulkSuiteCtx && bulkSuiteCtx !== suite.id ? 0.3 : 1,
                      }}
                      title={bulkSelected.has(tc.id) ? 'Desselecionar' : 'Selecionar para ação em massa'}
                      onClick={(e) => {
                        e.stopPropagation();
                        if (!bulkSuiteCtx || bulkSuiteCtx === suite.id) onBulkToggle(tc.id, suite.id);
                      }}
                    >
                      {bulkSelected.has(tc.id) ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                    </button>
                  )}

                  <span className="font-mono text-xs sm:text-sm truncate">{tc.title}</span>

                  {tags.length > 0 && (
                    <div className="hidden lg:flex items-center gap-1 shrink-0">
                      {tags.slice(0, 3).map((tag) => (
                        <span key={tag} className="oc-role-badge" data-tone={tagFilter === tag ? 'crimson' : 'cyan'}>
                          {tag}
                        </span>
                      ))}
                      {tags.length > 3 && (
                        <span className="font-mono text-xs" style={{ color: 'var(--muted)' }}>
                          +{tags.length - 3}
                        </span>
                      )}
                    </div>
                  )}

                  <span className="flex-1" />

                  {tc.last_exec_status ? (
                    <button
                      type="button"
                      className={`${statusBadgeClass(tc.last_exec_status)} shrink-0 hover:opacity-80 cursor-pointer`}
                      title={`Última execução: ${tc.last_exec_status}${tc.last_exec_at ? ' — ' + formatDate(tc.last_exec_at) : ''}`}
                      onClick={() => tc.last_exec_id && navigate(`/executions/${tc.last_exec_id}`)}
                    >
                      {statusLabel(tc.last_exec_status)}
                    </button>
                  ) : (
                    <span className="font-mono text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>
                      sem execução
                    </span>
                  )}

                  {Boolean(tc.exec_count && tc.exec_count > 0) && (
                    <span className="font-mono text-xs tabular-nums shrink-0" style={{ color: 'var(--muted)' }}>
                      {tc.exec_count}x
                    </span>
                  )}

                  <span className="font-mono text-[11px] capitalize shrink-0 hidden lg:block" style={{ color: 'var(--muted)' }}>
                    {tc.priority}
                  </span>

                  <button
                    type="button"
                    className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] transition-all cursor-pointer"
                    style={{ color: 'var(--muted)' }}
                    title="Editar"
                    onClick={() => onEditTc(tc.id)}
                  >
                    <Pencil className="w-3 h-3" />
                  </button>

                  {canWrite && (
                    <>
                      <button
                        type="button"
                        className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--emerald)] transition-all cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                        title="Executar"
                        onClick={() => onRunTc(tc.id, tc.title)}
                      >
                        <Play className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--cyan)] transition-all cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                        title="Duplicar caso de teste"
                        onClick={() => onDuplicateTc(tc.id)}
                      >
                        <Copy className="w-3 h-3" />
                      </button>
                      {otherSuites.length > 0 && (
                        <div className="relative group/move">
                          <button
                            type="button"
                            className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--amber)] transition-all cursor-pointer"
                            style={{ color: 'var(--muted)' }}
                            title="Mover para outra suíte"
                          >
                            <ArrowRightLeft className="w-3 h-3" />
                          </button>
                          <div className="oc-pane absolute right-0 top-full mt-0.5 hidden group-hover/move:block z-30 min-w-[160px] overflow-hidden">
                            <p className="px-3 py-1.5 oc-kicker border-b" style={{ borderColor: 'var(--hair)' }}>
                              Mover para
                            </p>
                            {otherSuites.map((s) => (
                              <button
                                key={s.id}
                                type="button"
                                className="w-full text-left px-3 py-2 font-mono text-xs hover:bg-[var(--deep)] transition-colors truncate cursor-pointer"
                                onClick={() => onMoveTc(tc.id, s.id)}
                              >
                                {s.name}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                      <button
                        type="button"
                        className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-[var(--surface-3)] hover:text-[var(--brand)] transition-all cursor-pointer"
                        style={{ color: 'var(--muted)' }}
                        title="Excluir caso"
                        onClick={() => onDeleteTc(tc.id)}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
