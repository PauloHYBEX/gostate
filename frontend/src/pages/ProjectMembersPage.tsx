import { useState } from 'react';
import { extractApiError } from '@shared/formatters';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { projectMembersApi } from '../lib/api';
import { useAuth } from '../contexts/AuthContext';
import { Plus, Trash2, Loader2, Users, Shield, Eye, Pencil, RefreshCw, X } from 'lucide-react';
import { useToast } from '../components/Toast';
import TechnicalDialog from '@shared/components/TechnicalDialog';
import { formatDate } from '../lib/utils';

const ROLES = [
  { value: 'viewer', label: 'Visualizador', icon: Eye, tone: 'neutral' as const },
  { value: 'editor', label: 'Editor', icon: Pencil, tone: 'cyan' as const },
  { value: 'admin', label: 'Admin', icon: Shield, tone: 'emerald' as const },
] as const;

function RoleBadge({ role }: { role: string }) {
  const r = ROLES.find((x) => x.value === role) || ROLES[0];
  const Icon = r.icon;
  return (
    <span className="oc-role-badge" data-tone={r.tone}>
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
  interface ProjectMember {
    id: string;
    user_id: string;
    name: string;
    email: string;
    role: 'viewer' | 'editor' | 'admin';
    created_at?: string;
    invited_by_name?: string | null;
  }
  const [confirmRemoveMember, setConfirmRemoveMember] = useState<ProjectMember | null>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['project-members', projectId],
    queryFn: () => projectMembersApi.list(projectId!),
  });
  const members: ProjectMember[] = (data?.data?.members as ProjectMember[] | undefined) || [];

  const add = useMutation({
    mutationFn: () => projectMembersApi.add(projectId!, { email, role }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Membro adicionado');
      setEmail('');
      setRole('viewer');
      setShowForm(false);
    },
    onError: (e: unknown) => toast.error(extractApiError(e, 'Erro ao adicionar membro')),
  });

  const updateRole = useMutation({
    mutationFn: ({ memberId, newRole }: { memberId: string; newRole: string }) =>
      projectMembersApi.updateRole(projectId!, memberId, newRole),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Role atualizada');
    },
    onError: (e: unknown) => toast.error(extractApiError(e, 'Erro ao atualizar role')),
  });

  const remove = useMutation({
    mutationFn: (memberId: string) => projectMembersApi.remove(projectId!, memberId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['project-members', projectId] });
      toast.success('Membro removido');
    },
    onError: (e: unknown) => toast.error(extractApiError(e, 'Erro ao remover membro')),
  });

  const isAdmin = user?.role === 'admin';

  return (
    <div className="page-shell-wide page-transition">
      <header className="page-header">
        <div className="space-y-1 min-w-0">
          <span className="oc-eyebrow">Governança · Acessos</span>
          <h1>Equipe do projeto</h1>
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Gerencie quem pode consultar, editar casos ou administrar este projeto.
          </p>
        </div>
        {isAdmin && (
          <button type="button" className="btn-primary w-full sm:w-auto shrink-0" onClick={() => setShowForm((v) => !v)}>
            <Plus className="w-4 h-4" aria-hidden="true" /> Convidar
          </button>
        )}
      </header>

      {showForm && isAdmin && (
        <div className="oc-pane p-4 space-y-3">
          <div className="flex items-center justify-between">
            <p className="font-mono text-xs font-semibold uppercase tracking-wider">Convidar membro</p>
            <button
              type="button"
              className="btn-ghost p-1"
              onClick={() => {
                setShowForm(false);
                setEmail('');
                setRole('viewer');
              }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            className="input w-full text-sm"
            placeholder="E-mail do usuário cadastrado"
            type="email"
            value={email}
            autoFocus
            onChange={(e) => setEmail(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && email.trim()) add.mutate();
            }}
          />
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider mb-2" style={{ color: 'var(--muted)' }}>
              Nível de acesso
            </p>
            <div className="flex gap-2 flex-wrap">
              {ROLES.map((r) => {
                const Icon = r.icon;
                const active = r.value === role;
                return (
                  <button
                    key={r.value}
                    type="button"
                    onClick={() => setRole(r.value)}
                    className="flex items-center gap-1.5 font-mono text-xs px-3 py-1.5 rounded-[4px] border transition-colors cursor-pointer"
                    style={
                      active
                        ? { borderColor: 'var(--brand)', background: 'var(--primary-dim)', color: 'var(--ink)' }
                        : { color: 'var(--muted-2)', borderColor: 'var(--hair)', background: 'var(--deep)' }
                    }
                  >
                    <Icon className="w-3 h-3" />
                    <span className="font-medium">{r.label}</span>
                    <span className="opacity-70">
                      {r.value === 'viewer' ? '— leitura' : r.value === 'editor' ? '— editar TCs' : '— acesso total'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          {add.isError && (
            <p className="font-mono text-xs" style={{ color: 'var(--brand)' }}>
              {extractApiError(add.error, 'Erro ao convidar')}
            </p>
          )}
          <button
            type="button"
            className="btn-primary text-xs"
            disabled={!email.trim() || add.isPending}
            onClick={() => add.mutate()}
          >
            {add.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
            Convidar
          </button>
        </div>
      )}

      {isError ? (
        <div role="alert" className="oc-pane oc-alert-error" style={{ color: 'var(--brand)' }}>
          <span>Não foi possível consultar este módulo para o projeto selecionado.</span>
          <button type="button" className="btn-secondary min-h-8 py-1 px-2.5 text-xs" onClick={() => void refetch()}>
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" /> Tentar novamente
          </button>
        </div>
      ) : isLoading ? (
        <div className="oc-pane p-8 flex justify-center">
          <Loader2 className="w-5 h-5 animate-spin" style={{ color: 'var(--brand)' }} />
        </div>
      ) : members.length === 0 ? (
        <div className="oc-pane p-12 text-center space-y-2">
          <Users className="w-9 h-9 mx-auto" style={{ color: 'var(--muted)' }} />
          <p className="font-mono text-sm font-semibold">Nenhum membro adicionado</p>
          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Convide colaboradores para trabalhar neste projeto.
          </p>
          {isAdmin && (
            <button type="button" className="btn-primary mt-3 mx-auto" onClick={() => setShowForm(true)}>
              <Plus className="w-4 h-4" /> Convidar primeiro membro
            </button>
          )}
        </div>
      ) : (
        <div className="oc-ledger cv-auto">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left bg-[var(--deep)] font-mono text-[11px] uppercase tracking-wider" style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3">Usuário</th>
                  <th className="px-4 py-3 sm:w-40">Role</th>
                  <th className="hidden sm:table-cell px-4 py-3 w-40">Adicionado em</th>
                  {isAdmin && <th className="px-4 py-3 w-12" />}
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--hair)]">
                {members.map((m) => (
                  <tr key={m.id} className="hover:bg-[var(--deep)] transition-colors group">
                    <td className="px-4 py-3 min-w-0">
                      <p className="font-mono font-medium text-xs sm:text-sm break-words">{m.name}</p>
                      <p className="font-mono text-[11px] mt-0.5 break-all" style={{ color: 'var(--muted)' }}>{m.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      {isAdmin && m.user_id !== user?.id ? (
                        <select
                          aria-label={`Permissão de ${m.name}`}
                          className="input text-xs py-1 px-2"
                          value={m.role}
                          onChange={(e) => updateRole.mutate({ memberId: m.id, newRole: e.target.value })}
                        >
                          {ROLES.map((r) => (
                            <option key={r.value} value={r.value}>
                              {r.label}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <RoleBadge role={m.role} />
                      )}
                    </td>
                    <td className="hidden sm:table-cell px-4 py-3 font-mono text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
                      {formatDate(m.created_at)}
                      {m.invited_by_name && <p className="mt-0.5">por {m.invited_by_name}</p>}
                    </td>
                    {isAdmin && (
                      <td className="px-4 py-3">
                        {m.user_id !== user?.id && (
                          <button
                            type="button"
                            className="p-1.5 rounded opacity-70 sm:opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--surface-3)] hover:text-[var(--brand)] transition-all cursor-pointer"
                            style={{ color: 'var(--muted)' }}
                            onClick={() => setConfirmRemoveMember(m)}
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
      <TechnicalDialog
        open={Boolean(confirmRemoveMember)}
        onClose={() => setConfirmRemoveMember(null)}
        eyebrow="Equipe do Projeto"
        title="Remover membro"
        size="sm"
        footer={
          <>
            <button type="button" className="btn-secondary" onClick={() => setConfirmRemoveMember(null)}>
              Cancelar
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={remove.isPending}
              onClick={() => {
                if (!confirmRemoveMember) return;
                remove.mutate(confirmRemoveMember.id);
                setConfirmRemoveMember(null);
              }}
            >
              Confirmar Remoção
            </button>
          </>
        }
      >
        <div className="p-5">
          <p className="prose-copy text-sm" style={{ color: 'var(--muted-2)' }}>
            Deseja remover <strong style={{ color: 'var(--ink)' }}>{confirmRemoveMember?.name}</strong> deste projeto?
          </p>
        </div>
      </TechnicalDialog>
    </div>
  );
}
