import { Link, useNavigate } from 'react-router-dom';
import { PanelLeft, X } from 'lucide-react';
import { navigateWithTransition } from '@shared/viewTransition';
import type { WorkspaceTab } from '../../lib/workspaceTabs';
import { cn } from '../../lib/utils';
import GoStateIcon from '../GoStateIcon';
import type { RailMode } from './navConfig';

export default function WorkspaceTabsStrip({
  railMode,
  railLabel,
  onCycleRail,
  tabs,
  activePathname,
  onSwitchTab,
  onCloseTab,
}: {
  railMode: RailMode;
  railLabel: string;
  onCycleRail: () => void;
  tabs: WorkspaceTab[];
  activePathname: string;
  onSwitchTab: (tab: WorkspaceTab) => void;
  onCloseTab: (pathname: string) => void;
}) {
  const navigate = useNavigate();

  return (
    <div className="flex items-center h-[34px] px-3 gap-2 border-b min-w-0" style={{ borderColor: 'var(--hair)' }}>
      <button
        type="button"
        onClick={onCycleRail}
        aria-label={railLabel}
        title={railLabel}
        className="inline-flex items-center justify-center h-6 w-6 rounded hover:bg-[var(--surface-3)] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        style={{ color: railMode === 'zen' ? 'var(--brand)' : 'var(--muted-2)' }}
      >
        <PanelLeft className="w-3.5 h-3.5" aria-hidden="true" />
      </button>

      <Link
        to="/dashboard"
        onClick={(e) => {
          e.preventDefault();
          navigateWithTransition(navigate, '/dashboard');
        }}
        className="inline-flex items-center gap-2 shrink-0 pr-2 border-r focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)] rounded"
        style={{ borderColor: 'var(--hair)' }}
      >
        <GoStateIcon size={20} />
        <span className="font-mono text-xs font-bold tracking-wider" style={{ color: 'var(--ink)' }}>
          GOSTATE <span style={{ color: 'var(--brand)' }}>_</span>
        </span>
      </Link>

      <nav aria-label="Abas do workspace" className="flex items-center gap-0.5 flex-1 min-w-0 overflow-x-auto scrollbar-hide">
        {tabs.map((tab, idx) => {
          const isActive = activePathname === tab.pathname;
          return (
            <div
              key={tab.pathname}
              className={cn(
                'group flex items-center gap-1.5 h-[26px] px-2.5 rounded-[4px] font-mono text-[11px] shrink-0 transition-colors border',
                isActive ? 'border-[var(--hair)]' : 'border-transparent hover:bg-[var(--surface-3)]'
              )}
              style={
                isActive
                  ? { background: 'var(--pane-solid)', color: 'var(--ink)', borderBottomColor: 'var(--brand)' }
                  : { color: 'var(--muted)' }
              }
            >
              <button
                type="button"
                onClick={() => onSwitchTab(tab)}
                className="inline-flex items-center gap-1.5 cursor-pointer focus:outline-none"
                title={`${tab.label} (Alt+${idx + 1})`}
              >
                <span className="text-[9px] opacity-60 tabular-nums">{idx + 1}</span>
                <span className="truncate max-w-[130px]">{tab.label}</span>
              </button>
              {!tab.pinned && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCloseTab(tab.pathname);
                  }}
                  aria-label={`Fechar aba ${tab.label}`}
                  className="p-0.5 rounded opacity-60 hover:opacity-100 hover:bg-[var(--surface-3)] cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              )}
            </div>
          );
        })}
      </nav>

      <span className="hidden xl:inline font-mono text-[10px] shrink-0" style={{ color: 'var(--muted)' }}>
        Ctrl+B rail · Alt+1..8 abas
      </span>
    </div>
  );
}
