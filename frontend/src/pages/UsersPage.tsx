import { useState } from 'react';
import { extractApiError } from '@shared/formatters';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { usersApi, type JsonPayload } from '../lib/api';
import { formatDate } from '../lib/utils';
import { AlertTriangle, Plus, Trash2, Loader2, ShieldCheck, Eye, TestTube2, Pencil, RefreshCw, RotateCcw } from 'lucide-react';
import TechnicalDialog from '@shared/components/TechnicalDialog';

const ROLES = ['admin', 'tester', 'viewer'] as const;

export default function UsersPage() {
  const qc = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ name: '', email: '', password: '', role: 'tester' as (typeof ROLES)[number] });
  interface UserRecord {
    id: string;
    name: string;
    email: string;
    role: (typeof ROLES)[number];
    active: boolean | number;
    created_at: string;
  }
  const [editUser, setEditUser] = useState<UserRecord | null>(null);
  const [editForm, setEditForm] = useState({ name: '', role: 'tester' as (typeof ROLES)[number], password: '' });
  const [confirmDeactivate, setConfirmDeactivate] = useState<UserRecord | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['users'], queryFn: () => usersApi.list() });
  const users: UserRecord[] = (data?.data?.users as UserRecord[] | undefined) || [];

  const create = useMutation({
    mutationFn: () => usersApi.create(form),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setShowForm(false);
      setForm({ name: '', email: '', password: '', role: 'tester' });
    },
  });

  const update = useMutation({
    mutationFn: (payload: JsonPayload) => usersApi.update(editUser!.id, payload),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['users'] });
      setEditUser(null);
    },
  });

  const deactivate = useMutation({
    mutationFn: (id: string) => usersApi.update(id, { active: false }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  const reactivate = useMutation({
    mutationFn: (id: string) => usersApi.update(id, { active: true }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['users'] }),
  });

  const openEdit = (user: UserRecord) => {
    setEditUser(user);
    setEditForm({ name: user.name, role: user.role, password: '' });
  };

  const roleIcon = (role: string) => {
    if (role === 'admin') return <ShieldCheck className="w-3 h-3" />;
    if (role === 'tester') return <TestTube2 className="w-3 h-3" />;
    return <Eye className="w-3 h-3" />;
  };

  const roleTone = (role: string) => {
    if (role === 'admin') return 'rose';
    if (role === 'tester') return 'emerald';
    return 'neutral';
  };

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div>
          <span className="oc-eyebrow mb-1.5">Governança · Contas</span>
          <h1>Usuários</h1>
          <p className="font-mono text-xs mt-1 tabular-nums" style={{ color: 'var(--muted-2)' }}>
            {users.length} usuário{users.length !== 1 ? 's' : ''} cadastrado{users.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button type="button" className="btn-primary" onClick={() => setShowForm(!showForm)}>
          <Plus className="w-4 h-4" /> Novo Usuário
        </button>
      </header>

      {showForm && (
        <div className="oc-pane p-4 space-y-3">
          <h2 className="font-mono text-xs font-semibold uppercase tracking-wider">Novo Usuário</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input className="input" placeholder="Nome completo *" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <input className="input" type="email" placeholder="Email *" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
            <input className="input" type="password" placeholder="Senha *" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} />
            <select className="input" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value as (typeof ROLES)[number] }))}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-primary"
              disabled={!form.name || !form.email || !form.password || create.isPending}
              onClick={() => create.mutate()}
            >
              {create.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Criar
            </button>
            <button type="button" className="btn-secondary" onClick={() => setShowForm(false)}>
              Cancelar
            </button>
          </div>
          {create.isError && (
            <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
              {extractApiError(create.error, 'Erro ao criar usuário')}
            </p>
          )}
        </div>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)', borderColor: 'var(--brand)' }}>
          <span className="inline-flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
            Não foi possível carregar os usuários.
          </span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : (
        <div className="oc-ledger cv-auto">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3">Nome</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Perfil</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Criado em</th>
                  <th className="px-4 py-3 w-16"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hair)]">
                {users.map((user) => (
                  <tr key={user.id} className="hover:bg-[var(--deep)] transition-colors group">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="w-7 h-7 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold shrink-0"
                          style={{ background: 'var(--primary-dim)', color: 'var(--brand)' }}
                        >
                          {user.name.charAt(0).toUpperCase()}
                        </div>
                        <span className="font-mono text-xs sm:text-sm font-medium">{user.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs" style={{ color: 'var(--muted-2)' }}>{user.email}</td>
                    <td className="px-4 py-3">
                      <span className="oc-role-badge" data-tone={roleTone(user.role)}>
                        {roleIcon(user.role)}
                        {user.role}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span className="font-mono text-xs font-semibold" style={{ color: user.active ? 'var(--emerald)' : 'var(--muted)' }}>
                        {user.active ? '● ATIVO' : '○ INATIVO'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                      {formatDate(user.created_at)}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1.5 rounded hover:bg-[var(--surface-3)] transition-all cursor-pointer"
                          style={{ color: 'var(--muted)' }}
                          onClick={() => openEdit(user)}
                          title="Editar"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        {user.active ? (
                          <button
                            type="button"
                            className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1.5 rounded hover:bg-[var(--surface-3)] hover:text-[var(--brand)] transition-all cursor-pointer"
                            style={{ color: 'var(--muted)' }}
                            onClick={() => setConfirmDeactivate(user)}
                            title="Desativar"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="opacity-70 sm:opacity-0 group-hover:opacity-100 p-1.5 rounded hover:bg-[var(--surface-3)] hover:text-[var(--emerald)] transition-all cursor-pointer"
                            style={{ color: 'var(--muted)' }}
                            onClick={() => reactivate.mutate(user.id)}
                            title="Reativar"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <TechnicalDialog
        open={Boolean(editUser)}
        onClose={() => setEditUser(null)}
        eyebrow="Contas"
        title="Editar Usuário"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setEditUser(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={update.isPending}
              onClick={() => {
                const payload: JsonPayload = { name: editForm.name, role: editForm.role };
                if (editForm.password) payload.password = editForm.password;
                update.mutate(payload);
              }}
            >
              {update.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Salvar
            </button>
          </>
        }
      >
        <div className="p-5 space-y-3.5">
          <div>
            <label className="oc-label">Nome</label>
            <input className="input" value={editForm.name} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))} />
          </div>
          <div>
            <label className="oc-label">Perfil</label>
            <select className="input" value={editForm.role} onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value as (typeof ROLES)[number] }))}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {r.charAt(0).toUpperCase() + r.slice(1)}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="oc-label">
              Nova senha <span className="font-normal text-[var(--muted)]">(opcional)</span>
            </label>
            <input className="input" type="password" placeholder="••••••••" value={editForm.password} onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))} />
          </div>
          {update.isError && (
            <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
              {extractApiError(update.error, 'Erro ao atualizar usuário')}
            </p>
          )}
        </div>
      </TechnicalDialog>
      <TechnicalDialog
        open={Boolean(confirmDeactivate)}
        onClose={() => setConfirmDeactivate(null)}
        eyebrow="Governança · Contas"
        title="Desativar usuário"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmDeactivate(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={deactivate.isPending}
              onClick={() => {
                if (!confirmDeactivate) return;
                deactivate.mutate(confirmDeactivate.id);
                setConfirmDeactivate(null);
              }}
            >
              Confirmar Desativação
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja desativar o acesso de <strong style={{ color: 'var(--ink)' }}>{confirmDeactivate?.name}</strong>?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
