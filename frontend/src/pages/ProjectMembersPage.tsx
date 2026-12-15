import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectMembersApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Loader2, Users, Shield, Eye, Pencil, X } from 'lucide-react';
import { useToast } from '../components/Toast';
import { formatDate } from '../lib/utils';

const ROLES = [
  { value: 'viewer', label: 'Visualizador', icon: Eye, color: 'text-[var(--text-muted)]', bg: 'bg-[var(--surface-2)] border-[var(--border)]' },
  { value: 'editor', label: 'Editor', icon: Pencil, color: 'text-[var(--primary)]', bg: 'bg-[var(--primary)]/10 border-[var(--primary)]/30' },
  { value: 'admin', label: 'Admin', icon: Shield, color: 'text-[var(--success)]', bg: 'bg-[var(--success)]/10 border-[var(--success)]/30' },
] as const;

function RoleBadge({ role }: { role: string }) {
  const r = ROLES.find(x => x.value === role) || ROLES[0];
  const Icon = r.icon;
  return (
    <span className={`inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full border ${r.bg} ${r.color}`}>
      <Icon className="w-2.5 h-2.5" /> {r.label}
    </span>
  );
}

export default function ProjectMembersPage({ projectId }: { projectId: string }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { user } = useAuth();

  const [showForm, setShowForm] = useState(false);
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'viewer' | 'editor' | 'admin'>('viewer');

  const { data, isLoading, isError } = useQuery({
    queryKey: ['project-members', projectId],
    queryFn: () => projectMembersApi.list(projectId!),
  });
  const members: any[] = data?.data?.members || [];

  const add = useMutation({
    mutationFn: () => projectMembersApi.add(projectId!, { email, role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Membro adicionado');
      setEmail(''); setRole('viewer'); setShowForm(false);
    },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Erro ao adicionar membro'),
  });

  const updateRole = useMutation({
    mutationFn: ({ memberId, newRole }: { memberId: string; newRole: string }) =>
      projectMembersApi.updateRole(projectId!, memberId, newRole),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project-members', projectId] }); toast.success('Role atualizada'); },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Erro ao atualizar role'),
  });

  const remove = useMutation({
    mutationFn: (memberId: string) => projectMembersApi.remove(projectId!, memberId),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['project-members', projectId] }); toast.success('Membro removido'); },
    onError: (e: any) => toast.error(e?.response?.data?.error || 'Erro ao remover membro'),
  });

  const isAdmin = user?.role === 'admin';

  return (
    <div className="page-shell">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Administrativo · Acessos
          </p>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[var(--text)]">
            Equipe do projeto
          </h1>
          <p className="text-sm text-[var(--text-muted)] leading-relaxed">
            Gerencie quem pode consultar, editar casos ou administrar este projeto.
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowForm(v => !v)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Convidar
          </button>
        )}
      </header>

      {/* Invite form */}
      {showForm && isAdmin && (
        <div className="card p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold" style={{ color: 'var(--text)' }}>Convidar membro</p>
            <button className="btn-ghost p-1.5" onClick={() => { setShowForm(false); setEmail(''); setRole('viewer'); }}>
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            className="input w-full text-sm"
            placeholder="E-mail do usuário cadastrado"
            type="email"
            value={email}
            autoFocus
            onChange={e => setEmail(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && email.trim()) add.mutate(); }}
          />
          <div>
            <p className="text-xs mb-2" style={{ color: 'var(--text-muted)' }}>Nível de acesso</p>
            <div className="flex gap-2 flex-wrap">
              {ROLES.map(r => {
                const Icon = r.icon;
                return (
                  <button
                    key={r.value}
                    onClick={() => setRole(r.value)}
                    className={`flex items-center gap-1.5 text-xs px-3 py-1.5 rounded-lg border transition-colors ${r.value === role ? `${r.bg} ${r.color}` : ''}`}
                    style={r.value !== role ? { color: 'var(--text-muted)', borderColor: 'var(--border)', background: 'transparent' } : {}}
                  >
                    <Icon className="w-3 h-3" />
                    <span className="font-medium">{r.label}</span>
                    <span className="opacity-60">
                      {r.value === 'viewer' ? '— leitura' : r.value === 'editor' ? '— editar TCs' : '— acesso total'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {add.isError && (
            <p className="text-xs text-red-400">{(add.error as any)?.response?.data?.error || 'Erro ao convidar'}</p>
          )}
          <button
            className="btn-primary flex items-center gap-1.5 text-sm"
            disabled={!email.trim() || add.isPending}
            onClick={() => add.mutate()}
          >
            {add.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Convidar
          </button>
        </div>
      )}

      {/* Members list */}
      {isError ? <p role="alert">Não foi possível consultar este módulo para o projeto selecionado.</p> : isLoading ? (
        <div className="space-y-2">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="card p-4 h-16 animate-pulse" style={{ background: 'var(--surface-2)' }} />
          ))}
        </div>
      ) : members.length === 0 ? (
        <div className="card p-12 text-center">
          <Users className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--text-muted)' }} />
          <p className="font-medium" style={{ color: 'var(--text)' }}>Nenhum membro adicionado</p>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            Convide colaboradores para trabalhar neste projeto
          </p>
          {isAdmin && (
            <button className="btn-primary mt-4 text-sm flex items-center gap-2 mx-auto" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" /> Convidar primeiro membro
            </button>
          )}
        </div>
      ) : (
        <div className="card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left" style={{ borderColor: 'var(--border)' }}>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider" style={{ color: 'var(--text-muted)' }}>Usuário</th>
                  <th className="px-4 py-3 text-xs font-semibold uppercase tracking-wider sm:w-36" style={{ color: 'var(--text-muted)' }}>Role</th>
                  <th className="hidden sm:table-cell px-4 py-3 text-xs font-semibold uppercase tracking-wider w-36" style={{ color: 'var(--text-muted)' }}>Adicionado em</th>
                  {isAdmin && <th className="px-4 py-3 w-12" />}
                </tr>
              </thead>
              <tbody>
                {members.map((m: any) => (
                  <tr
                    key={m.id}
                    className="border-b last:border-0 transition-colors group"
                    style={{ borderColor: 'var(--border)' }}
                    onMouseEnter={e => (e.currentTarget.style.background = 'var(--surface-2)')}
                    onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                  >
                    <td className="px-4 py-3 min-w-0">
                      <p className="font-medium break-words" style={{ color: 'var(--text)' }}>{m.name}</p>
                      <p className="text-xs mt-0.5 break-all" style={{ color: 'var(--text-muted)' }}>{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin && m.user_id !== user?.id ? (
                        <select
                          aria-label={`Permissão de ${m.name}`}
                          className="input text-xs py-1 px-2"
                          value={m.role}
                          onChange={e => updateRole.mutate({ memberId: m.id, newRole: e.target.value })}
                        >
                          {ROLES.map(r => <option key={r.value} value={r.value}>{r.label}</option>)}
                        </select>
                      ) : (
                        <RoleBadge role={m.role} />
                      )}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 text-xs" style={{ color: 'var(--text-muted)' }}>
                      {formatDate(m.created_at)}
                      {m.invited_by_name && (
                        <p className="mt-0.5">por {m.invited_by_name}</p>
                      )}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        {m.user_id !== user?.id && (
                          <button
                            type="button"
                            className="p-1.5 rounded-md opacity-70 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--error)]/10 hover:text-[var(--error)] transition-all cursor-pointer"
                            style={{ color: 'var(--text-muted)' }}
                            onClick={() => { if (confirm(`Remover ${m.name}?`)) remove.mutate(m.id); }}
                            title="Remover membro"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

    </div>
  );
}
