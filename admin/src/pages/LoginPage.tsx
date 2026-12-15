import { useState } from 'react';
import { Loader2, AlertCircle, Sun, Moon, ArrowUpRight, Lock } from 'lucide-react';
import { authApi, MAIN_PORTAL_URL } from '../api';
import { useTheme } from '../theme';
import GoStateLogo from '../components/GoStateLogo';

export default function LoginPage({ onLogin }: { onLogin: () => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const { theme, toggleTheme } = useTheme();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await authApi.login(email.trim(), password);
      const { token, user } = res.data;
      if (user.role !== 'admin') {
        setError('Acesso restrito a contas com perfil Administrador.');
        return;
      }
      localStorage.setItem('admin_token', token);
      localStorage.setItem('admin_user', JSON.stringify(user));
      onLogin();
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Credenciais inválidas. Verifique e tente novamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="relative flex min-h-dvh flex-col justify-between p-4 sm:p-6"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      {/* Top utility bar */}
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <a
          href={MAIN_PORTAL_URL}
          className="btn-ghost text-xs sm:text-sm"
          style={{ color: 'var(--text-muted)' }}
        >
          <span>Voltar ao Portal Principal</span>
          <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
        </a>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label={theme === 'dark' ? 'Alternar para tema claro' : 'Alternar para tema escuro'}
          className="btn-secondary !min-h-9 !px-3 text-xs"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="h-3.5 w-3.5" style={{ color: 'var(--warning)' }} aria-hidden="true" />
              <span>Claro</span>
            </>
          ) : (
            <>
              <Moon className="h-3.5 w-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
              <span>Escuro</span>
            </>
          )}
        </button>
      </header>

      {/* Center login card */}
      <main className="mx-auto my-8 w-full max-w-md">
        <div className="card p-6 sm:p-8 space-y-6">
          <div className="flex flex-col items-center text-center">
            <GoStateLogo size={44} className="mb-4" />
            <span className="eyebrow">Central Administrativa</span>
            <h1 className="mt-1 text-xl font-semibold tracking-tight sm:text-2xl" style={{ color: 'var(--text)' }}>
              goState Admin
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-muted)' }}>
              Gerencie agentes, usuários, configurações globais e auditoria de segurança.
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate={false}>
            <div>
              <label htmlFor="admin-login-email" className="field-label mb-1">
                E-mail corporativo
              </label>
              <p id="admin-login-email-hint" className="field-hint mb-1.5">
                Informe uma conta com permissão de administrador.
              </p>
              <input
                id="admin-login-email"
                aria-describedby="admin-login-email-hint"
                aria-invalid={Boolean(error)}
                className="input"
                type="email"
                autoComplete="email"
                placeholder="admin@gostate.local"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoFocus
                required
              />
            </div>

            <div>
              <label htmlFor="admin-login-password" className="field-label mb-1">
                Senha
              </label>
              <input
                id="admin-login-password"
                aria-invalid={Boolean(error)}
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="••••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && (
              <div
                role="alert"
                className="flex items-start gap-2.5 rounded-lg px-3.5 py-2.5 text-sm"
                style={{
                  background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
                  border: '1px solid color-mix(in srgb, var(--error) 35%, var(--surface-1))',
                  color: 'var(--error)',
                }}
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              className="btn-primary w-full"
              disabled={loading || !email.trim() || !password}
            >
              {loading ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Lock className="h-4 w-4" aria-hidden="true" />
              )}
              <span>{loading ? 'Autenticando...' : 'Entrar no Admin'}</span>
            </button>
          </form>
        </div>
      </main>

      <footer className="text-center text-xs" style={{ color: 'var(--text-muted)' }}>
        goState Admin Portal · Acesso exclusivo para administradores
      </footer>
    </div>
  );
}
