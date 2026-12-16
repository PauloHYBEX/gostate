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
  AlertTriangle,
  Shield,
  Terminal,
  Eye,
} from 'lucide-react';
import { usersApi, AdminUser, UserRole } from '../api';
import TechnicalDialog from '../components/TechnicalDialog';
import { ToastBanner, ToastState } from '../components/Toast';

const ROLES: {
  value: UserRole;
  label: string;
  badgeTone: 'crimson' | 'emerald' | 'cyan';
  hint: string;
  icon: typeof Shield;
}[] = [
  {
    value: 'admin',
    label: 'Administrador',
    badgeTone: 'crimson',
    hint: 'Acesso total à Torre Admin, frota, usuários e IA',
    icon: Shield,
  },
  {
    value: 'tester',
    label: 'Testador',
    badgeTone: 'emerald',
    hint: 'Cria e executa casos, planos e suítes no Portal',
    icon: Terminal,
  },
  {
    value: 'viewer',
    label: 'Visualizador',
    badgeTone: 'cyan',
    hint: 'Somente leitura de relatórios, execuções e evidências',
    icon: Eye,
  },
];

function isUserActive(u: AdminUser): boolean {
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

function QuickUserDialog({
  open,
  initial,
  saving,
  onSave,
  onClose,
}: {
  open: boolean;
  initial?: AdminUser | null;
  saving: boolean;
  onSave: (data: { name: string; email: string; role: UserRole; password?: string }) => void;
  onClose: () => void;
}) {
  const isEdit = Boolean(initial);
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
    onSave({
      name: name.trim(),
      email: email.trim(),
      role,
      ...(password ? { password } : {}),
    });
  };

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      eyebrow={isEdit ? 'Edição de Conta' : 'Provisionamento Rápido'}
      title={isEdit ? `Editar ${initial?.name || initial?.email}` : 'Novo Usuário'}
      size="lg"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="quick-user-form" className="btn-primary" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>{isEdit ? 'Salvar alterações' : 'Criar usuário'}</span>
          </button>
        </>
      }
    >
      <form id="quick-user-form" onSubmit={handleSubmit} className="space-y-4 p-5">
        {/* Role presets */}
        <div>
          <span className="field-label mb-1">Perfil de Acesso (Preset)</span>
          <p className="field-hint mb-2">Selecione o papel operacional do usuário.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {ROLES.map((r) => {
              const Icon = r.icon;
              const selected = role === r.value;
              return (
                <button
                  key={r.value}
                  type="button"
                  onClick={() => setRole(r.value)}
                  className="flex flex-col items-start gap-1.5 rounded-[6px] border p-3 text-left transition-colors"
                  style={{
                    borderColor: selected ? 'var(--brand)' : 'var(--hair)',
                    background: selected ? 'var(--sidebar-active-bg)' : 'var(--deep)',
                  }}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <Icon
                      className="h-4 w-4"
                      style={{ color: selected ? 'var(--brand)' : 'var(--muted-2)' }}
                      aria-hidden="true"
                    />
                    <span className="oc-role-badge" data-tone={r.badgeTone}>
                      {r.value.toUpperCase()}
                    </span>
                  </div>
                  <span className="font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                    {r.label}
                  </span>
                  <span className="text-[11px] leading-snug" style={{ color: 'var(--muted-2)' }}>
                    {r.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="user-form-name" className="field-label mb-1">
              Nome completo
            </label>
            <input
              id="user-form-name"
              className="input"
              placeholder="Ex: Ana Paula Costa"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              required
            />
          </div>

          <div>
            <label htmlFor="user-form-email" className="field-label mb-1">
              E-mail corporativo
            </label>
            <input
              id="user-form-email"
              className="input font-mono"
              type="email"
              placeholder="ana.costa@gostate.dev"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isEdit}
              required
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="user-form-password" className="field-label mb-1">
              {isEdit ? 'Nova senha (opcional)' : 'Senha inicial'}
            </label>
            <p className="field-hint mb-1.5">
              {isEdit ? 'Deixe em branco para manter a senha atual.' : 'Mínimo de 6 caracteres.'}
            </p>
            <input
              id="user-form-password"
              className="input font-mono"
              type="password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required={!isEdit}
              minLength={password ? 6 : undefined}
            />
          </div>
        </div>

        {formError && (
          <div
            role="alert"
            className="flex items-center gap-2 rounded-[6px] border px-3 py-2 text-xs"
            style={{
              borderColor: 'color-mix(in srgb, var(--brand) 40%, var(--hair))',
              background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
              color: 'var(--brand)',
            }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </div>
        )}
      </form>
    </TechnicalDialog>
  );
}

function PasswordResetDialog({
  user,
  saving,
  onConfirm,
  onClose,
}: {
  user: AdminUser | null;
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
    <TechnicalDialog
      open={Boolean(user)}
      onClose={onClose}
      eyebrow="Segurança"
      title="Redefinir senha"
      size="sm"
      footer={
        <>
          <button type="button" className="btn-secondary" onClick={onClose}>
            Cancelar
          </button>
          <button type="submit" form="reset-pwd-form" className="btn-primary" disabled={saving}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            <span>Atualizar senha</span>
          </button>
        </>
      }
    >
      {user && (
        <form id="reset-pwd-form" onSubmit={submit} className="space-y-3 p-5">
          <p className="font-mono text-xs" style={{ color: 'var(--muted-2)' }}>
            Conta alvo: <strong style={{ color: 'var(--ink)' }}>{user.email}</strong>
          </p>
          <div>
            <label htmlFor="reset-pwd-new" className="field-label mb-1">
              Nova senha
            </label>
            <p className="field-hint mb-1">Mínimo 6 caracteres. Sessões ativas serão desconectadas.</p>
            <input
              id="reset-pwd-new"
              type="password"
              className="input font-mono"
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
              className="input font-mono"
              placeholder="••••••••"
              value={confirmPwd}
              onChange={(e) => setConfirmPwd(e.target.value)}
              required
            />
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium" style={{ color: 'var(--brand)' }}>
              {error}
            </p>
          )}
        </form>
      )}
    </TechnicalDialog>
  );
}

export default function UsersPage() {
  const qc = useQueryClient();
  const [dialogOpen, setDialogOpen] = useState(false);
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
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao criar usuário.', 'error'),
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
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao atualizar usuário.', 'error'),
  });

  const remove = useMutation({
    mutationFn: (id: string) => usersApi.remove(id),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin-users'] });
      qc.invalidateQueries({ queryKey: ['admin-overview'] });
      setConfirmDeactivate(null);
      notify('Usuário desativado com sucesso.', 'info');
    },
    onError: (e: any) => notify(e?.response?.data?.error || 'Erro ao desativar usuário.', 'error'),
  });

  return (
    <div className="admin-page">
      <ToastBanner toast={toast} onClose={() => setToast(null)} />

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

      {/* Header */}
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

      {/* 1px Telemetry Ribbon */}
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

      {/* Filters */}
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

      {/* Swiss Ledger List */}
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
        <div className="oc-pane p-12 text-center space-y-2">
          <Users className="mx-auto h-9 w-9" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          <p className="font-mono text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            Nenhum usuário encontrado
          </p>
          <p className="text-xs" style={{ color: 'var(--muted-2)' }}>
            Ajuste os filtros de busca ou cadastre um novo usuário.
          </p>
        </div>
      ) : (
        <div className="oc-ledger divide-y" style={{ borderColor: 'var(--hair)' }}>
          {filteredUsers.map((user) => {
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
                    onClick={() => update.mutate({ id: user.id, data: { active: !active } })}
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
                      setDialogOpen(true);
                    }}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </button>

                  <button
                    type="button"
                    className="btn-ghost !p-2 hover:!text-[var(--brand)]"
                    aria-label={`Desativar ${user.name || user.email}`}
                    title="Desativar usuário"
                    onClick={() => setConfirmDeactivate(user)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
