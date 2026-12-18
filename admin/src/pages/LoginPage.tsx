import { useEffect, useState } from 'react';
import { Loader2, AlertCircle, Sun, Moon, ArrowUpRight, Terminal, ShieldCheck } from 'lucide-react';
import { StarfieldBackdrop, extractApiError } from '@shared';
import { AdminUser, healthApi, loginAdmin, logoutAdmin, MAIN_PORTAL_URL } from '../api';
import { useTheme } from '../theme';
import GoStateLogo from '../components/GoStateLogo';

const ROTATING_PHRASES = [
  'orquestra frotas Kiri e VPS em paralelo',
  'provisiona containers efêmeros isolados',
  'calibra provedores de IA e rate limits',
];

export default function LoginPage({ onLogin }: { onLogin: (user: AdminUser) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [apiOnline, setApiOnline] = useState<boolean | null>(null);
  const { theme, toggleTheme } = useTheme();

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;
    const id = setInterval(() => {
      setPhraseIdx((i) => (i + 1) % ROTATING_PHRASES.length);
    }, 3200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    healthApi
      .get()
      .then((res) => {
        if (active) setApiOnline(res.data?.status === 'ok');
      })
      .catch(() => {
        if (active) setApiOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const { user } = await loginAdmin(email.trim(), password);
      if (user.role !== 'admin') {
        try {
          await logoutAdmin();
        } catch {
          // Ignore logout failure after rejected non-admin session
        }
        setError('Acesso restrito a contas com perfil Administrador.');
        return;
      }
      onLogin(user);
    } catch (err: unknown) {
      setError(extractApiError(err, 'Credenciais inválidas. Verifique e tente novamente.'));
    } finally {
      setLoading(false);
    }
  };

  const themeAriaLabel =
    theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro';

  return (
    <div
      className="relative flex min-h-dvh flex-col justify-between overflow-hidden"
      style={{ background: 'var(--bg)', color: 'var(--ink)' }}
    >
      <StarfieldBackdrop />

      <header
        className="relative z-10 border-b backdrop-blur-md"
        style={{ background: 'var(--nav-bg)', borderColor: 'var(--hair)' }}
      >
        <div className="mx-auto flex h-12 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex items-center gap-2.5">
            <GoStateLogo size={24} />
            <span className="font-mono text-xs font-semibold tracking-wider" style={{ color: 'var(--ink)' }}>
              GOSTATE <span style={{ color: 'var(--brand)' }}>//</span> TORRE{' '}
              <span className="inline-block animate-pulse motion-reduce:animate-none" style={{ color: 'var(--brand)' }}>
                _
              </span>
            </span>
          </div>

          <div className="flex items-center gap-2">
            <a href={MAIN_PORTAL_URL} className="btn-secondary !min-h-8 !px-2.5 text-[11px]">
              <span>Portal :5173</span>
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={themeAriaLabel}
              className="btn-secondary !min-h-8 !px-2.5 text-[11px]"
            >
              {theme === 'dark' ? (
                <>
                  <Sun className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                  <span>Claro</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                  <span>Escuro</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      <main className="relative z-10 mx-auto grid w-full max-w-6xl flex-1 grid-cols-1 items-center gap-8 px-4 py-8 sm:px-6 lg:grid-cols-12 lg:py-12">
        <section className="space-y-5 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="eyebrow">Torre de Controle Administrativa</span>
            <span
              className="status-pill"
              data-tone={apiOnline === false ? 'error' : apiOnline === true ? 'success' : 'neutral'}
            >
              <ShieldCheck className="h-3 w-3" aria-hidden="true" />
              <span>
                {apiOnline === true
                  ? 'ENGINE ONLINE'
                  : apiOnline === false
                    ? 'ENGINE OFFLINE'
                    : 'VERIFICANDO ENGINE'}
              </span>
            </span>
          </div>

          <h1
            className="font-mono font-semibold tracking-tight"
            style={{
              fontSize: 'clamp(1.625rem, 1.2rem + 2vw, 3rem)',
              lineHeight: 1.08,
              letterSpacing: '-0.03em',
              color: 'var(--ink)',
            }}
          >
            Você{' '}
            <span className="block sm:inline" style={{ color: 'var(--amber)' }}>
              {ROTATING_PHRASES[phraseIdx]}
            </span>
          </h1>

          <p className="prose-copy max-w-xl text-sm sm:text-base" style={{ color: 'var(--muted-2)' }}>
            Console dedicado para governança da frota, containers Docker/Kiri, validação assistida por IA,
            auditoria de segurança e tokens CI/CD.
          </p>

          <div className="oc-ribbon max-w-xl">
            <div>
              <p className="eyebrow">Topologia</p>
              <p className="mt-1 font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                TORRE :4001
              </p>
            </div>
            <div>
              <p className="eyebrow">Orquestração</p>
              <p className="mt-1 font-mono text-xs font-semibold" style={{ color: 'var(--cyan)' }}>
                Kiri · Docker · VPS
              </p>
            </div>
            <div>
              <p className="eyebrow">Acesso</p>
              <p className="mt-1 font-mono text-xs font-semibold" style={{ color: 'var(--brand)' }}>
                ROLE=ADMIN
              </p>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="oc-pane overflow-hidden">
            <div className="oc-pane-head">
              <div className="flex items-center gap-2">
                <span className="flex items-center gap-1.5" aria-hidden="true">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: '#ff5f57' }} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: '#febc2e' }} />
                  <span className="h-2.5 w-2.5 rounded-full" style={{ background: '#28c840' }} />
                </span>
                <span className="ml-1 font-mono text-[11px]" style={{ color: 'var(--ink)' }}>
                  AUTH // ADMIN_SESSION
                </span>
              </div>
              <span className="oc-role-badge" data-tone="crimson">
                RESTRITO
              </span>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4 p-5 sm:p-6">
              <div>
                <label htmlFor="admin-login-email" className="field-label mb-1">
                  E-mail administrativo
                </label>
                <p id="admin-login-email-hint" className="field-hint mb-1.5">
                  Conta com perfil administrador cadastrado no goState.
                </p>
                <input
                  id="admin-login-email"
                  aria-describedby="admin-login-email-hint"
                  aria-invalid={Boolean(error)}
                  className="input font-mono"
                  type="email"
                  autoComplete="email"
                  placeholder="admin@gostate.dev"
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
                  className="input font-mono"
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
                  className="flex items-start gap-2.5 rounded-[6px] border px-3 py-2.5 text-xs"
                  style={{
                    background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
                    borderColor: 'color-mix(in srgb, var(--brand) 38%, var(--hair))',
                    color: 'var(--brand)',
                  }}
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                className="btn-primary w-full !min-h-10"
                disabled={loading || !email.trim() || !password}
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Terminal className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{loading ? 'AUTENTICANDO...' : 'AUTENTICAR NA TORRE'}</span>
              </button>
            </form>
          </div>
        </section>
      </main>

      <footer
        className="relative z-10 border-t py-3 text-center font-mono text-[11px]"
        style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}
      >
        GOSTATE // TORRE DE CONTROLE · PORTA 4001 · ACESSO EXCLUSIVO ADMIN
      </footer>
    </div>
  );
}
