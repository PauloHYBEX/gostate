import { KeyRound, Pencil, Trash2, UserCheck, UserX } from 'lucide-react';
import { AdminUser, UserRole } from '../../api';

export function isUserActive(u: AdminUser): boolean {
  return u.active !== false && u.active !== 0;
}

function RoleBadge({ role }: { role: UserRole | string }) {
  const tone = role === 'admin' ? 'crimson' : role === 'tester' ? 'emerald' : 'cyan';
  const label = role === 'admin' ? 'ADMIN' : role === 'tester' ? 'TESTER' : 'VIEWER';
  return (
    <span className="oc-role-badge" data-tone={tone}>
      {label}
    </span>
  );
}

export interface UsersLedgerProps {
  users: AdminUser[];
  onToggleActive: (user: AdminUser, active: boolean) => void;
  onResetPassword: (user: AdminUser) => void;
  onEdit: (user: AdminUser) => void;
  onRequestDeactivate: (user: AdminUser) => void;
}

export function UsersLedger({
  users,
  onToggleActive,
  onResetPassword,
  onEdit,
  onRequestDeactivate,
}: UsersLedgerProps) {
  return (
    <div className="oc-ledger divide-y" style={{ borderColor: 'var(--hair)' }}>
      {users.map((user) => {
        const active = isUserActive(user);
        return (
          <div
            key={user.id}
            className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-colors hover:bg-[var(--deep)]"
            style={{ opacity: active ? 1 : 0.65, borderColor: 'var(--hair)' }}
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <div
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border font-mono text-xs font-bold"
                style={{
                  borderColor: user.role === 'admin' ? 'var(--brand)' : 'var(--hair)',
                  background: user.role === 'admin' ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                  color: user.role === 'admin' ? 'var(--brand)' : 'var(--ink)',
                }}
              >
                {(user.name || user.email).charAt(0).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="truncate font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                    {user.name || 'Sem nome'}
                  </span>
                  <RoleBadge role={user.role} />
                  <span className="status-pill" data-tone={active ? 'success' : 'error'}>
                    {active ? 'ATIVO' : 'INATIVO'}
                  </span>
                </div>
                <p className="mt-0.5 truncate font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
                  {user.email}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                className="btn-secondary !min-h-8 !px-2.5 text-[11px]"
                onClick={() => onToggleActive(user, active)}
                title={active ? 'Desativar conta' : 'Reativar conta'}
              >
                {active ? (
                  <>
                    <UserX className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Desativar</span>
                  </>
                ) : (
                  <>
                    <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Ativar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="btn-ghost !px-2.5 text-xs"
                onClick={() => onResetPassword(user)}
                title="Redefinir senha"
              >
                <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span className="hidden sm:inline">Senha</span>
              </button>

              <button
                type="button"
                className="btn-ghost !p-2"
                aria-label={`Editar ${user.name || user.email}`}
                title="Editar"
                onClick={() => onEdit(user)}
              >
                <Pencil className="h-4 w-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                className="btn-ghost !p-2 hover:!text-[var(--brand)]"
                aria-label={`Desativar ${user.name || user.email}`}
                title="Desativar usuário"
                onClick={() => onRequestDeactivate(user)}
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
