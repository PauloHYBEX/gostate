import { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Loader2, Plus, Search, Users } from 'lucide-react';
import { TechnicalDialog, extractApiError } from '@shared';
import { AdminUser, UserRole, usersApi } from '../api';
import { useToast } from '../components/Toast';
import { QuickUserDialog } from '../features/users/QuickUserDialog';
import { PasswordResetDialog } from '../features/users/PasswordResetDialog';
import { isUserActive, UsersLedger } from '../features/users/UsersLedger';

export default function UsersPage() {
  const qc = useQueryClient();
  const { notify } = useToast();
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [resetPwdUser, setResetPwdUser] = useState<AdminUser | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<AdminUser | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['admin-users'],
    queryFn: () => usersApi.list(),
  });
  const users: AdminUser[] = data?.data?.users || [];

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      const matchSearch =
        !q ||
        (u.name || '').toLowerCase().includes(q) ||
        (u.email || '').toLowerCase().includes(q);
      const matchRole = roleFilter === 'all' || u.role === roleFilter;
      const active = isUserActive(u);
      const matchStatus =
        statusFilter === 'all' ||
        (statusFilter === 'active' && active) ||
        (statusFilter === 'inactive' && !active);
      return matchSearch && matchRole && matchStatus;
    });
  }, [users, search, roleFilter, statusFilter]);

  const counts = useMemo(() => {
    const active = users.filter(isUserActive).length;
    const admins = users.filter((u) => u.role === 'admin').length;
    return { total: users.length, active, inactive: users.length - active, admins };
  }, [users]);

  const create = useMutation({
    mutationFn: (d: { name: string; email: string; role: UserRole; password?: string }) =>
      usersApi.create({ name: d.name, email: d.email, role: d.role, password: d.password || '' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setDialogOpen(false);
      notify('Usuário criado com sucesso.');
    },
    onError: (err: unknown) => notify(extractApiError(err, 'Erro ao criar usuário.'), 'error'),
  });

  const update = useMutation({
    mutationFn: ({
      id,
      data: payload,
    }: {
      id: string;
      data: Partial<AdminUser> & { password?: string; active?: boolean };
    }) => usersApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setEditingUser(null);
      setDialogOpen(false);
      setResetPwdUser(null);
      notify('Dados do usuário atualizados.');
    },
    onError: (err: unknown) => notify(extractApiError(err, 'Erro ao atualizar usuário.'), 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setConfirmDeactivate(null);
      notify('Usuário desativado com sucesso.', 'info');
    },
    onError: (err: unknown) => notify(extractApiError(err, 'Erro ao desativar usuário.'), 'error'),
  });

  return (
    <div className="admin-page">
      <QuickUserDialog
        key={editingUser?.id || (dialogOpen ? 'new-open' : 'closed')}
        open={dialogOpen}
        initial={editingUser}
        saving={create.isPending || update.isPending}
        onSave={(d) => {
          if (editingUser) {
            update.mutate({
              id: editingUser.id,
              data: { name: d.name, role: d.role, ...(d.password ? { password: d.password } : {}) },
            });
          } else {
            create.mutate(d);
          }
        }}
        onClose={() => {
          setDialogOpen(false);
          setEditingUser(null);
        }}
      />

      <PasswordResetDialog
        key={resetPwdUser?.id || 'pwd-closed'}
        user={resetPwdUser}
        saving={update.isPending}
        onConfirm={(pwd) => resetPwdUser && update.mutate({ id: resetPwdUser.id, data: { password: pwd } })}
        onClose={() => setResetPwdUser(null)}
      />

      <TechnicalDialog
        open={Boolean(confirmDeactivate)}
        onClose={() => setConfirmDeactivate(null)}
        eyebrow="Confirmação"
        title="Desativar usuário"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDeactivate(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={remove.isPending}
              onClick={() => confirmDeactivate && remove.mutate(confirmDeactivate.id)}
            >
              {remove.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
              <span>Desativar conta</span>
            </button>
          </>
        }
      >
        {confirmDeactivate && (
          <div className="flex items-start gap-3 p-5">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <p className="text-sm leading-relaxed" style={{ color: 'var(--muted-2)' }}>
              Tem certeza que deseja desativar{' '}
              <strong style={{ color: 'var(--ink)' }}>
                {confirmDeactivate.name || confirmDeactivate.email}
              </strong>
              ? A conta perderá acesso imediatamente e poderá ser reativada depois.
            </p>
          </div>
        )}
      </TechnicalDialog>

      <header className="page-header">
        <div>
          <span className="eyebrow">Governança & Acessos · T5</span>
          <h1 className="mt-1.5 flex items-center gap-2.5">
            <Users className="h-5 w-5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            <span>Usuários & Permissões</span>
          </h1>
          <p className="prose-copy mt-1 text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie contas, perfis de acesso (Admin, Testador, Visualizador) e redefinição de senhas.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setEditingUser(null);
            setDialogOpen(true);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Novo Usuário</span>
        </button>
      </header>

      <div className="oc-ribbon">
        <div>
          <p className="eyebrow">Total de Contas</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {counts.total}
          </p>
        </div>
        <div>
          <p className="eyebrow">Ativos</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--emerald)' }}>
            {counts.active}
          </p>
        </div>
        <div>
          <p className="eyebrow">Administradores</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--brand)' }}>
            {counts.admins}
          </p>
        </div>
        <div>
          <p className="eyebrow">Inativos</p>
          <p className="mt-1 font-mono text-2xl font-bold tabular-nums" style={{ color: 'var(--muted)' }}>
            {counts.inactive}
          </p>
        </div>
      </div>

      <div className="surface-bar grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <label htmlFor="users-search" className="sr-only">
            Buscar usuário por nome ou e-mail
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--muted)' }}
            aria-hidden="true"
          />
          <input
            id="users-search"
            type="search"
            className="input !pl-9"
            placeholder="Buscar por nome ou e-mail..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        <div>
          <label htmlFor="users-role-filter" className="sr-only">
            Filtrar por perfil
          </label>
          <select
            id="users-role-filter"
            className="input"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
          >
            <option value="all">Todos os perfis</option>
            <option value="admin">Administrador</option>
            <option value="tester">Testador</option>
            <option value="viewer">Visualizador</option>
          </select>
        </div>

        <div>
          <label htmlFor="users-status-filter" className="sr-only">
            Filtrar por status
          </label>
          <select
            id="users-status-filter"
            className="input"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | 'active' | 'inactive')}
          >
            <option value="all">Todos os status</option>
            <option value="active">Somente ativos</option>
            <option value="inactive">Somente inativos</option>
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="oc-pane flex items-center justify-center gap-2 py-16 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          <span>CARREGANDO USUÁRIOS...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="oc-pane flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--brand)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível carregar os usuários.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="oc-pane space-y-3 p-12 text-center">
          <Users className="mx-auto h-9 w-9" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            Nenhum usuário encontrado
          </p>
          <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
            Ajuste os filtros de busca ou cadastre um novo usuário.
          </p>
          {(search || roleFilter !== 'all' || statusFilter !== 'all') && (
            <button
              type="button"
              className="btn-secondary !min-h-8 text-xs"
              onClick={() => {
                setSearch('');
                setRoleFilter('all');
                setStatusFilter('all');
              }}
            >
              Limpar filtros
            </button>
          )}
        </div>
      ) : (
        <UsersLedger
          users={filteredUsers}
          onToggleActive={(u, active) => update.mutate({ id: u.id, data: { active: !active } })}
          onResetPassword={setResetPwdUser}
          onEdit={(u) => {
            setEditingUser(u);
            setDialogOpen(true);
          }}
          onRequestDeactivate={setConfirmDeactivate}
        />
      )}
    </div>
  );
}
