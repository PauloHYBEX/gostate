import { useMemo, useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Users,
  Plus,
  Trash2,
  Pencil,
  Loader2,
  Search,
  KeyRound,
  UserCheck,
  UserX,
  X,
  AlertTriangle,
} from 'lucide-react';
import { usersApi, AdminUser, UserRole } from '../api';
import { ToastBanner, ToastState } from '../components/Toast';

const ROLES: { value: UserRole; label: string; hint: string }[] = [
  { value: 'admin', label: 'Administrador', hint: 'Acesso total à frota, usuários, logs e configurações' },
  { value: 'tester', label: 'Testador', hint: 'Cria e executa casos, planos e suítes de teste' },
  { value: 'viewer', label: 'Visualizador', hint: 'Acesso somente leitura a relatórios e execuções' },
];

function isUserActive(u: AdminUser): boolean {
  return u.active !== false && u.active !== 0;
}

function RoleBadge({ role }: { role: UserRole | string }) {
  const tone = role === 'admin' ? 'primary' : role === 'tester' ? 'success' : 'neutral';
  const label = role === 'admin' ? 'Admin' : role === 'tester' ? 'Testador' : 'Visualizador';
  return (
    <span className="status-pill" data-tone={tone}>
      {label}
    </span>
  );
}

function UserForm({
  initial,
  onSave,
  onCancel,
  saving,
  isEdit = false,
}: {
  initial?: AdminUser;
  onSave: (data: { name: string; email: string; role: UserRole; password?: string }) => void;
  onCancel: () => void;
  saving: boolean;
  isEdit?: boolean;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [email, setEmail] = useState(initial?.email || '');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>(initial?.role || 'tester');
  const [formError, setFormError] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    if (!name.trim()) {
      setFormError('Informe o nome completo.');
      return;
    }
    if (!isEdit && password.length < 6) {
      setFormError('A senha inicial deve ter pelo menos 6 caracteres.');
      return;
    }
    if (isEdit && password && password.length < 6) {
      setFormError('A nova senha deve ter pelo menos 6 caracteres.');
      return;
    }
    const payload: { name: string; email: string; role: UserRole; password?: string } = {
      name: name.trim(),
      email: email.trim(),
      role,
    };
    if (password) payload.password = password;
    onSave(payload);
  };

  return (
    <form onSubmit={handleSubmit} className="card p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="eyebrow">{isEdit ? 'Edição de conta' : 'Cadastro'}</span>
          <h2 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
            {isEdit ? `Editar ${initial?.name || initial?.email}` : 'Novo Usuário'}
          </h2>
        </div>
        <button
          type="button"
          onClick={onCancel}
          aria-label="Fechar formulário"
          className="btn-ghost !p-1.5"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label htmlFor="user-form-name" className="field-label mb-1">
            Nome completo
          </label>
          <p className="field-hint mb-1.5">Exibido nos logs de auditoria e execuções.</p>
          <input
            id="user-form-name"
            className="input"
            placeholder="Ex: Ana Paula Costa"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>

        <div>
          <label htmlFor="user-form-email" className="field-label mb-1">
            E-mail
          </label>
          <p className="field-hint mb-1.5">Usado para autenticação no portal.</p>
          <input
            id="user-form-email"
            className="input"
            type="email"
            placeholder="ana.costa@empresa.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={isEdit}
            required
          />
        </div>

        <div>
          <label htmlFor="user-form-password" className="field-label mb-1">
            {isEdit ? 'Nova senha (opcional)' : 'Senha inicial'}
          </label>
          <p className="field-hint mb-1.5">
            {isEdit ? 'Deixe em branco para manter a senha atual.' : 'Mínimo de 6 caracteres.'}
          </p>
          <input
            id="user-form-password"
            className="input"
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required={!isEdit}
            minLength={password ? 6 : undefined}
          />
        </div>

        <div>
          <label htmlFor="user-form-role" className="field-label mb-1">
            Perfil de acesso
          </label>
          <p className="field-hint mb-1.5">
            {ROLES.find((r) => r.value === role)?.hint}
          </p>
          <select
            id="user-form-role"
            className="input"
            value={role}
            onChange={(e) => setRole(e.target.value as UserRole)}
          >
            {ROLES.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {formError && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium"
          style={{
            background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
            color: 'var(--error)',
          }}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{formError}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
          <span>{isEdit ? 'Salvar alterações' : 'Criar usuário'}</span>
        </button>
        <button type="button" className="btn-secondary" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </form>
  );
}

function PasswordResetModal({
  user,
  saving,
  onConfirm,
  onClose,
}: {
  user: AdminUser;
  saving: boolean;
  onConfirm: (password: string) => void;
  onClose: () => void;
}) {
  const [password, setPassword] = useState('');
  const [confirmPwd, setConfirmPwd] = useState('');
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (password.length < 6) {
      setError('A senha deve ter pelo menos 6 caracteres.');
      return;
    }
    if (password !== confirmPwd) {
      setError('As senhas não conferem.');
      return;
    }
    onConfirm(password);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="reset-pwd-title"
        className="card w-full max-w-md p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="eyebrow">Segurança</span>
            <h2 id="reset-pwd-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Redefinir senha
            </h2>
            <p className="mt-0.5 text-xs" style={{ color: 'var(--text-muted)' }}>
              Conta: <span className="font-medium" style={{ color: 'var(--text)' }}>{user.email}</span>
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar modal" className="btn-ghost !p-1.5">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={submit} className="space-y-3">
          <div>
            <label htmlFor="reset-pwd-new" className="field-label mb-1">
              Nova senha
            </label>
            <p className="field-hint mb-1">Mínimo de 6 caracteres. Sessões ativas serão desconectadas.</p>
            <input
              id="reset-pwd-new"
              type="password"
              className="input"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              required
            />
          </div>
          <div>
            <label htmlFor="reset-pwd-confirm" className="field-label mb-1">
              Confirmar nova senha
            </label>
            <input
              id="reset-pwd-confirm"
              type="password"
              className="input"
              placeholder="••••••••"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-xs font-medium" style={{ color: 'var(--error)' }}>
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button type="button" className="btn-secondary" onClick={onClose}>
              Cancelar
            </button>
            <button type="submit" className="btn-primary" disabled={saving}>
              {saving && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>Atualizar senha</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function UsersPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [editingUser, setEditingUser] = useState<AdminUser | null>(null);
  const [resetPwdUser, setResetPwdUser] = useState<AdminUser | null>(null);
  const [confirmDeactivate, setConfirmDeactivate] = useState<AdminUser | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [toast, setToast] = useState<ToastState | null>(null);

  const notify = (message: string, tone: ToastState['tone'] = 'success') => {
    setToast({ message, tone });
    setTimeout(() => setToast(null), 3500);
  };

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
    return {
      total: users.length,
      active,
      inactive: users.length - active,
      admins,
    };
  }, [users]);

  const create = useMutation({
    mutationFn: (d: { name: string; email: string; role: UserRole; password?: string }) =>
      usersApi.create({ name: d.name, email: d.email, role: d.role, password: d.password || '' }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setShowForm(false);
      notify('Usuário criado com sucesso.');
    },
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao criar usuário.', 'error'),
  });

  const update = useMutation({
    mutationFn: ({ id, data: payload }: { id: string; data: Partial<AdminUser> & { password?: string; active?: boolean } }) =>
      usersApi.update(id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setEditingUser(null);
      setResetPwdUser(null);
      notify('Dados do usuário atualizados.');
    },
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao atualizar usuário.', 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      setConfirmDeactivate(null);
      notify('Usuário desativado com sucesso.', 'info');
    },
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao desativar usuário.', 'error'),
  });

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

      {resetPwdUser && (
        <PasswordResetModal
          user={resetPwdUser}
          saving={update.isPending}
          onConfirm={(pwd) => update.mutate({ id: resetPwdUser.id, data: { password: pwd } })}
          onClose={() => setResetPwdUser(null)}
        />
      )}

      {confirmDeactivate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
          onClick={() => setConfirmDeactivate(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deactivate-user-title"
            className="card w-full max-w-md p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg"
                style={{
                  background: 'color-mix(in srgb, var(--error) 14%, var(--surface-1))',
                  color: 'var(--error)',
                }}
              >
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 id="deactivate-user-title" className="text-base font-semibold" style={{ color: 'var(--text)' }}>
                  Desativar usuário
                </h2>
                <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
                  Tem certeza que deseja desativar{' '}
                  <strong style={{ color: 'var(--text)' }}>{confirmDeactivate.name || confirmDeactivate.email}</strong>?
                  A conta perderá acesso imediatamente e poderá ser reativada depois.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-secondary" onClick={() => setConfirmDeactivate(null)}>
                Cancelar
              </button>
              <button
                type="button"
                className="btn-danger"
                disabled={remove.isPending}
                onClick={() => remove.mutate(confirmDeactivate.id)}
              >
                {remove.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
                <span>Desativar conta</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <header className="page-header">
        <div>
          <span className="eyebrow">Governança & Acessos</span>
          <h1 className="mt-1 flex items-center gap-2.5">
            <Users className="h-5 w-5 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Usuários</span>
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--text-muted)' }}>
            Gerencie contas, perfis de permissão (Admin, Testador, Visualizador) e redefinição de senhas.
          </p>
        </div>

        <button
          type="button"
          className="btn-primary"
          onClick={() => {
            setShowForm((v) => !v);
            setEditingUser(null);
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Novo Usuário</span>
        </button>
      </header>

      {/* Summary metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card p-4">
          <p className="eyebrow">Total</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--text)' }}>
            {counts.total}
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Ativos</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--success)' }}>
            {counts.active}
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Administradores</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--primary)' }}>
            {counts.admins}
          </p>
        </div>
        <div className="card p-4">
          <p className="eyebrow">Inativos</p>
          <p className="mt-1 text-2xl font-bold tabular-nums" style={{ color: 'var(--text-muted)' }}>
            {counts.inactive}
          </p>
        </div>
      </div>

      {/* Create / Edit form */}
      {showForm && !editingUser && (
        <UserForm
          onSave={(d) => create.mutate(d)}
          onCancel={() => setShowForm(false)}
          saving={create.isPending}
        />
      )}

      {editingUser && (
        <UserForm
          initial={editingUser}
          isEdit
          onSave={(d) =>
            update.mutate({
              id: editingUser.id,
              data: { name: d.name, role: d.role, ...(d.password ? { password: d.password } : {}) },
            })
          }
          onCancel={() => setEditingUser(null)}
          saving={update.isPending}
        />
      )}

      {/* Search & Filters */}
      <div className="surface-bar grid grid-cols-1 gap-3 sm:grid-cols-4">
        <div className="relative sm:col-span-2">
          <label htmlFor="users-search" className="sr-only">
            Buscar usuário por nome ou e-mail
          </label>
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2"
            style={{ color: 'var(--text-muted)' }}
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

      {/* List */}
      {isLoading ? (
        <div className="card flex items-center justify-center gap-2 py-16 text-sm" style={{ color: 'var(--text-muted)' }}>
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          <span>Carregando usuários...</span>
        </div>
      ) : isError ? (
        <div role="alert" className="card flex flex-wrap items-center justify-between gap-3 p-5">
          <div className="flex items-center gap-2 text-sm" style={{ color: 'var(--error)' }}>
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Não foi possível carregar os usuários.</span>
          </div>
          <button type="button" className="btn-secondary" onClick={() => refetch()}>
            Tentar novamente
          </button>
        </div>
      ) : filteredUsers.length === 0 ? (
        <div className="card p-12 text-center space-y-2">
          <Users className="mx-auto h-9 w-9" style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
          <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Nenhum usuário encontrado
          </p>
          <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
            Ajuste os filtros de busca ou cadastre um novo usuário.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredUsers.map((user) => {
            const active = isUserActive(user);
            return (
              <div
                key={user.id}
                className="card p-4 transition-colors"
                style={{ opacity: active ? 1 : 0.72 }}
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex min-w-0 flex-1 items-center gap-3.5">
                    <div
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{
                        background:
                          user.role === 'admin'
                            ? 'var(--action)'
                            : user.role === 'tester'
                              ? '#0f766e'
                              : '#475569',
                      }}
                    >
                      {(user.name || user.email).charAt(0).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold" style={{ color: 'var(--text)' }}>
                          {user.name || 'Sem nome'}
                        </span>
                        <RoleBadge role={user.role} />
                        <span className="status-pill" data-tone={active ? 'success' : 'error'}>
                          {active ? 'Ativo' : 'Inativo'}
                        </span>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                        {user.email}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      className="btn-secondary !min-h-8 !px-2.5 text-xs"
                      onClick={() =>
                        update.mutate({ id: user.id, data: { active: !active } })
                      }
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
                      onClick={() => setResetPwdUser(user)}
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
                      onClick={() => {
                        setEditingUser(user);
                        setShowForm(false);
                      }}
                    >
                      <Pencil className="h-4 w-4" aria-hidden="true" />
                    </button>

                    <button
                      type="button"
                      className="btn-ghost !p-2 hover:!text-[var(--error)]"
                      aria-label={`Desativar ${user.name || user.email}`}
                      title="Desativar usuário"
                      onClick={() => setConfirmDeactivate(user)}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
