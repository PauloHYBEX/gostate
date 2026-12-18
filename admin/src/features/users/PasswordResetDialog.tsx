import { useState } from 'react';
import { Loader2 } from 'lucide-react';
import { TechnicalDialog } from '@shared';
import { AdminUser } from '../../api';

export interface PasswordResetDialogProps {
  user: AdminUser | null;
  saving: boolean;
  onConfirm: (password: string) => void;
  onClose: () => void;
}

export function PasswordResetDialog({
  user,
  saving,
  onConfirm,
  onClose,
}: PasswordResetDialogProps) {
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
