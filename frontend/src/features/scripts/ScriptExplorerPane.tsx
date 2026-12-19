import { AlertTriangle, ChevronDown, Code2, FileCode, Loader2, RefreshCw } from 'lucide-react';
import { formatDate } from '../../lib/utils';
import type { ProjectItem, ScriptItem } from './types';

export interface ScriptExplorerPaneProps {
  scripts: ScriptItem[];
  projects: ProjectItem[];
  filterProject: string;
  onFilterProjectChange: (projectId: string) => void;
  selectedId?: string;
  onSelect: (script: ScriptItem) => void;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}

export function ScriptExplorerPane({
  scripts,
  projects,
  filterProject,
  onFilterProjectChange,
  selectedId,
  onSelect,
  isLoading,
  isError,
  onRetry,
}: ScriptExplorerPaneProps) {
  return (
    <div className="oc-pane flex flex-col max-h-72 lg:max-h-none overflow-hidden">
      <div className="oc-pane-head">
        <span>[01] EXPLORADOR</span>
        <span className="oc-role-badge" data-tone="amber">
          {scripts.length}
        </span>
      </div>

      {/* Filter by project */}
      <div className="px-3 py-2 border-b" style={{ borderColor: 'var(--border)' }}>
        <div className="relative">
          <select
            className="w-full bg-transparent text-xs border border-transparent focus:outline-none appearance-none cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
            value={filterProject}
            onChange={(e) => onFilterProjectChange(e.target.value)}
          >
            <option value="">Todos os projetos</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3 h-3 text-[var(--muted)] absolute right-0 top-0.5 pointer-events-none" />
        </div>
      </div>

      {/* Script list */}
      <div className="flex-1 overflow-y-auto">
        {isError ? (
          <div role="alert" className="p-4 space-y-2 text-xs font-mono" style={{ color: 'var(--brand)' }}>
            <p className="flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Erro ao carregar scripts.
            </p>
            <button type="button" className="btn-secondary min-h-7 py-1 px-2 text-[11px]" onClick={onRetry}>
              <RefreshCw className="w-3 h-3" aria-hidden="true" /> Tentar novamente
            </button>
          </div>
        ) : isLoading ? (
          <div className="flex justify-center py-8">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--muted)]" />
          </div>
        ) : scripts.length === 0 ? (
          <div className="p-6 text-center">
            <FileCode className="w-8 h-8 mx-auto mb-2" style={{ color: 'var(--text-muted)' }} />
            <p className="text-xs font-medium mb-1" style={{ color: 'var(--text)' }}>
              Nenhum script
            </p>
            <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Crie um script Playwright para executar testes customizados
            </p>
          </div>
        ) : (
          scripts.map((s) => (
            <button
              key={s.id}
              className={`w-full text-left px-3 py-2.5 border-b text-xs transition-colors ${
                selectedId === s.id
                  ? 'bg-[var(--primary)]/12 text-[var(--primary)] border-[var(--primary)]/30'
                  : 'hover:bg-[var(--deep)]'
              }`}
              style={{ borderColor: selectedId === s.id ? undefined : 'var(--border)' }}
              onClick={() => onSelect(s)}
            >
              <div className="flex items-center gap-2">
                <Code2 className="w-3 h-3 flex-shrink-0" />
                <span className="truncate font-mono">{s.filename}</span>
              </div>
              <p className="mt-0.5 text-xs pl-5" style={{ color: 'var(--text-muted)' }}>
                {formatDate(s.created_at)}
              </p>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
