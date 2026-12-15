import { useState, useEffect, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Eye, EyeOff, Loader2, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import GoStateIcon from '../components/GoStateIcon';

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('gostate:theme') === 'light' ? 'light' : 'dark'
  );

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') {
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.add('dark');
    }
    localStorage.setItem('gostate:theme', theme);
  }, [theme]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err: any) {
      setError(err?.response?.data?.error || 'Credenciais inválidas. Verifique e-mail e senha.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="min-h-dvh flex flex-col items-center justify-center p-4 sm:p-6 relative"
      style={{ background: 'var(--bg)', color: 'var(--text)' }}
    >
      {/* Theme Toggle */}
      <button
        type="button"
        onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        aria-label={theme === 'dark' ? 'Ativar tema claro' : 'Ativar tema escuro'}
        className="absolute top-4 right-4 inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-[var(--surface-2)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        style={{ background: 'var(--surface-1)', borderColor: 'var(--border)', color: 'var(--text-muted)' }}
      >
        {theme === 'dark' ? (
          <>
            <Sun className="w-3.5 h-3.5" style={{ color: 'var(--warning)' }} aria-hidden="true" />
            <span>Claro</span>
          </>
        ) : (
          <>
            <Moon className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
            <span>Escuro</span>
          </>
        )}
      </button>

      <div className="w-full max-w-sm space-y-6">
        {/* Brand */}
        <div className="flex flex-col items-center text-center">
          <GoStateIcon size={56} className="mb-3" />
          <h1 className="text-2xl tracking-tight font-semibold" style={{ color: 'var(--text)' }}>
            go<span className="font-bold">State</span>
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--text-muted)' }}>
            Plataforma de Automação, Evidências & QA
          </p>
        </div>

        {/* Auth Card */}
        <div className="card p-6 sm:p-7 space-y-5">
          <div>
            <h2 className="text-base font-semibold" style={{ color: 'var(--text)' }}>
              Acessar plataforma
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--text-muted)' }}>
              Entre com sua conta para gerenciar suítes, execuções e pipelines.
            </p>
          </div>

          {error && (
            <div
              role="alert"
              className="flex items-start gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs font-medium"
              style={{
                background: 'color-mix(in srgb, var(--error) 12%, var(--surface-1))',
                borderColor: 'color-mix(in srgb, var(--error) 40%, var(--surface-1))',
                color: 'var(--error)',
              }}
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="login-email"
                className="block text-xs font-semibold mb-1.5"
                style={{ color: 'var(--text)' }}
              >
                E-mail
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  className="input pl-9"
                  placeholder="nome@empresa.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoFocus
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="login-password"
                className="block text-xs font-semibold mb-1.5"
                style={{ color: 'var(--text)' }}
              >
                Senha
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--text-muted)' }}
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPw ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input pl-9 pr-10"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPw((v) => !v)}
                  aria-label={showPw ? 'Ocultar senha' : 'Mostrar senha'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
                  style={{ color: 'var(--text-muted)' }}
                >
                  {showPw ? <EyeOff className="w-4 h-4" aria-hidden="true" /> : <Eye className="w-4 h-4" aria-hidden="true" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="btn-primary w-full justify-center mt-2"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
              <span>{loading ? 'Autenticando...' : 'Entrar'}</span>
            </button>
          </form>
        </div>

        <p className="flex items-center justify-center gap-1.5 text-xs" style={{ color: 'var(--text-muted)' }}>
          <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <span>goState · Execução paralela Playwright & Trace Viewer</span>
        </p>
      </div>
    </div>
  );
}
