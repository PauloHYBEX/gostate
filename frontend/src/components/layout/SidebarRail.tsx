import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { ExternalLink, LogOut } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { navigateWithTransition } from '@shared/viewTransition';
import { cn } from '../../lib/utils';
import { NAV_GROUPS, routeMatchesItem, type NavItem, type RailMode } from './navConfig';

function SidebarNavLink({
  item,
  activeProjectId,
  compactRail,
  inDrawer,
  onNavigateDrawer,
}: {
  item: NavItem;
  activeProjectId: string;
  compactRail: boolean;
  inDrawer: boolean;
  onNavigateDrawer: () => void;
}) {
  const navigate = useNavigate();
  const location = useLocation();
  const toTarget =
    item.projectScoped && activeProjectId
      ? { pathname: item.to, search: `?${new URLSearchParams({ projectId: activeProjectId }).toString()}` }
      : item.to;
  const activeMatch = routeMatchesItem(location.pathname, item.to);
  const isIconOnly = !inDrawer && compactRail;

  return (
    <NavLink
      to={toTarget}
      aria-label={item.label}
      onClick={(e) => {
        e.preventDefault();
        if (inDrawer) onNavigateDrawer();
        navigateWithTransition(navigate, toTarget);
      }}
      title={isIconOnly ? item.label : undefined}
      className={({ isActive }) =>
        cn(
          'flex items-center gap-2 py-1.5 rounded-[4px] font-mono text-[12px] transition-colors duration-150 motion-reduce:transition-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]',
          isIconOnly ? 'justify-center px-0 h-8 w-8 mx-auto' : 'px-2.5',
          !(isActive || activeMatch) && 'hover:bg-[var(--surface-3)] hover:text-[var(--ink)]'
        )
      }
      style={({ isActive }) =>
        isActive || activeMatch
          ? {
              background: 'var(--sidebar-active-bg)',
              color: 'var(--sidebar-active-text)',
              fontWeight: 600,
              borderLeft: isIconOnly ? undefined : '2px solid var(--brand)',
            }
          : { color: 'var(--muted-2)', borderLeft: isIconOnly ? undefined : '2px solid transparent' }
      }
    >
      {({ isActive }) => {
        const active = isActive || activeMatch;
        return (
          <>
            <item.Icon className="w-3.5 h-3.5 shrink-0" style={{ color: active ? 'var(--brand)' : undefined }} aria-hidden={true} />
            {!isIconOnly && <span className="truncate flex-1">{item.label}</span>}
          </>
        );
      }}
    </NavLink>
  );
}

export function SidebarRail({
  railMode,
  isAdmin,
  isViewer,
  activeProjectId,
}: {
  railMode: RailMode;
  isAdmin: boolean;
  isViewer: boolean;
  activeProjectId: string;
}) {
  if (railMode === 'zen') return null;
  const compactRail = railMode === 'compact';

  return (
    <aside
      aria-label="Navegação principal"
      id="primary-navigation"
      className={cn(
        'hidden md:flex flex-col h-full border-r transition-all duration-150 ease-out motion-reduce:transition-none shrink-0',
        compactRail ? 'w-[52px]' : 'w-[188px]'
      )}
      style={{ background: 'var(--deep)', borderColor: 'var(--hair)' }}
    >
      <nav className="flex-1 px-2 py-3 space-y-4 overflow-y-auto">
        {NAV_GROUPS.map((group, idx) => {
          const visibleItems = group.items.filter((item) => (!item.adminOnly || isAdmin) && (!item.hideForViewer || !isViewer));
          if (!visibleItems.length) return null;
          return (
            <div key={group.id} className="space-y-1">
              {compactRail ? (
                idx > 0 && <div role="separator" className="my-2 mx-1.5 border-t" style={{ borderColor: 'var(--hair)' }} />
              ) : (
                <p className="oc-eyebrow px-2 mb-1.5">{group.title}</p>
              )}
              <div className="space-y-0.5">
                {visibleItems.map((item) => (
                  <SidebarNavLink
                    key={item.to}
                    item={item}
                    activeProjectId={activeProjectId}
                    compactRail={compactRail}
                    inDrawer={false}
                    onNavigateDrawer={() => undefined}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </nav>
    </aside>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
  activeProjectId,
  projects,
  onProjectSwitch,
  isAdmin,
  isViewer,
  adminUrl,
  onLogout,
}: {
  open: boolean;
  onClose: () => void;
  activeProjectId: string;
  projects: Array<{ id: string; name: string }>;
  onProjectSwitch: (projectId: string) => void;
  isAdmin: boolean;
  isViewer: boolean;
  adminUrl: string;
  onLogout: () => void;
}) {
  return (
    <TechnicalDialog open={open} onClose={onClose} title="Navegação goState" eyebrow="Cockpit Mobile" size="sm">
      <div id="mobile-navigation-dialog" className="p-3 space-y-4">
        <div className="space-y-1.5 pb-3 border-b" style={{ borderColor: 'var(--hair)' }}>
          <label htmlFor="mobile-project-selector" className="oc-eyebrow">
            Projeto Ativo
          </label>
          <select
            id="mobile-project-selector"
            value={activeProjectId}
            onChange={(e) => {
              onProjectSwitch(e.target.value);
              onClose();
            }}
            className="input text-xs"
          >
            <option value="">Todos os projetos</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </div>

        <nav className="space-y-4">
          {NAV_GROUPS.map((group) => {
            const visibleItems = group.items.filter((item) => (!item.adminOnly || isAdmin) && (!item.hideForViewer || !isViewer));
            if (!visibleItems.length) return null;
            return (
              <div key={group.id} className="space-y-1">
                <p className="oc-eyebrow px-2">{group.title}</p>
                <div className="space-y-0.5">
                  {visibleItems.map((item) => (
                    <SidebarNavLink
                      key={item.to}
                      item={item}
                      activeProjectId={activeProjectId}
                      compactRail={false}
                      inDrawer
                      onNavigateDrawer={onClose}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>

        <div className="pt-3 border-t flex flex-wrap items-center justify-between gap-2" style={{ borderColor: 'var(--hair)' }}>
          {isAdmin && (
            <a href={adminUrl} target="_blank" rel="noopener noreferrer" className="btn-secondary text-xs" style={{ color: 'var(--rose)' }}>
              <span>Torre Admin</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              onClose();
              onLogout();
            }}
            className="btn-secondary text-xs ml-auto"
            style={{ color: 'var(--brand)' }}
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sair</span>
          </button>
        </div>
      </div>
    </TechnicalDialog>
  );
}
