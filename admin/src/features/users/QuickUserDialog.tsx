import { useState } from 'react';
import { AlertTriangle, Eye, Loader2, Shield, Terminal } from 'lucide-react';
import { TechnicalDialog } from '@shared';
import { AdminUser, UserRole } from '../../api';

export const USER_ROLES: {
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

export interface QuickUserDialogProps {
  open: boolean;
  initial?: AdminUser | null;
  saving: boolean;
  onSave: (data: { name: string; email: string; role: UserRole; password?: string }) => void;
  onClose: () => void;
}

export function QuickUserDialog({
  open,
  initial,
  saving,
  onSave,
  onClose,
}: QuickUserDialogProps) {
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
        <div>
          <span className="field-label mb-1">Perfil de Acesso (Preset)</span>
          <p className="field-hint mb-2">Selecione o papel operacional do usuário.</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {USER_ROLES.map((r) => {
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
