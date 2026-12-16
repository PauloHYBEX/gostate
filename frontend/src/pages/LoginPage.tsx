import { useEffect, useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  Terminal,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { api } from '../lib/api';
import GoStateIcon from '../components/GoStateIcon';
import StarfieldBackdrop from '../components/StarfieldBackdrop';

const ROTATOR_PHRASES = [
  'um lote efêmero isolado.',
  'uma rotina Essence em 1 clique.',
  'um seletor DOM ao vivo.',
];

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [phraseIdx, setPhraseIdx] = useState(0);
  const [apiHealthy, setApiHealthy] = useState<boolean | null>(null);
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

  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    if (reduced) return;
    const timer = setInterval(() => {
      setPhraseIdx((i) => (i + 1) % ROTATOR_PHRASES.length);
    }, 3200);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    api
      .get('/api/health')
      .then(() => setApiHealthy(true))
      .catch(() => setApiHealthy(false));
  }, []);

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
      className="min-h-dvh relative flex flex-col justify-between overflow-x-clip"
      style={{ background: 'var(--bg)', color: 'var(--ink)' }}
    >
      <StarfieldBackdrop />

      {/* Top Strip */}
      <header
        className="relative z-10 flex items-center justify-between px-4 sm:px-8 h-12 border-b"
        style={{ borderColor: 'var(--hair)', background: 'var(--nav-bg)', backdropFilter: 'blur(10px)' }}
      >
        <div className="flex items-center gap-2.5">
          <GoStateIcon size={24} />
          <span className="font-mono text-xs font-bold tracking-wider">
            GOSTATE <span style={{ color: 'var(--brand)' }}>_</span>
          </span>
          <span
            className="hidden sm:inline-flex items-center gap-1.5 ml-2 font-mono text-[10px] px-2 py-0.5 rounded-[4px] border"
            style={{
              borderColor: 'var(--hair)',
              background: 'var(--deep)',
              color: apiHealthy === false ? 'var(--brand)' : 'var(--emerald)',
            }}
          >
            <Activity className="w-3 h-3" aria-hidden="true" />
            {apiHealthy === null
              ? 'VERIFICANDO ENGINE'
              : apiHealthy
                ? 'ENGINE ONLINE'
                : 'ENGINE OFFLINE'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
          aria-label={theme === 'dark' ? 'Alternar tema para modo claro' : 'Alternar tema para modo escuro'}
          className="inline-flex items-center gap-1.5 rounded-[4px] border px-2.5 py-1 font-mono text-xs transition-colors hover:bg-[var(--surface-3)] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
          style={{ background: 'var(--deep)', borderColor: 'var(--hair)', color: 'var(--ink)' }}
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              <span>Claro</span>
            </>
          ) : (
            <>
              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              <span>Escuro</span>
            </>
          )}
        </button>
      </header>

      {/* Split Hero Auth Stage */}
      <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-8 py-8">
        <div className="w-full max-w-5xl grid gap-8 lg:grid-cols-[1.1fr_0.9fr] items-center">
          {/* Left Hero Stage */}
          <section className="space-y-5 min-w-0">
            <span className="oc-eyebrow">Overclock ADE Cockpit</span>
            <h1 className="fluid-h1 font-semibold" style={{ color: 'var(--ink)' }}>
              Você dispara
              <span className="block mt-1" style={{ color: 'var(--amber)' }}>
                {ROTATOR_PHRASES[phraseIdx]}
              </span>
            </h1>
            <p className="prose-copy text-sm sm:text-base max-w-xl" style={{ color: 'var(--muted-2)' }}>
              Estúdio visual de casos Playwright, inspeção real de seletores DOM, execuções paralelas em containers efêmeros com vídeo `.webm` ao vivo e acervo Essence QA sincronizado.
            </p>

            {/* Telemetry Strip Preview */}
            <div className="oc-ribbon max-w-xl">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Execução
                </p>
                <p className="font-mono text-sm font-semibold mt-1" style={{ color: 'var(--ink)' }}>
                  Multi-Watch 2×2
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Isolamento
                </p>
                <p className="font-mono text-sm font-semibold mt-1" style={{ color: 'var(--cyan)' }}>
                  Kiri / Docker TTL
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider" style={{ color: 'var(--muted)' }}>
                  Evidências
                </p>
                <p className="font-mono text-sm font-semibold mt-1" style={{ color: 'var(--emerald)' }}>
                  .webm + JUnit XML
                </p>
              </div>
            </div>
          </section>

          {/* Right Terminal Auth Pane */}
          <section
            aria-label="Autenticação do Portal"
            className="oc-pane overflow-hidden"
            style={{ background: 'var(--pane-solid)' }}
          >
            {/* Terminal Titlebar with traffic lights */}
            <div className="oc-pane-head">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#ff5f57' }} />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#febc2e' }} />
                  <span className="w-2.5 h-2.5 rounded-full" style={{ background: '#28c840' }} />
                </span>
                <span className="ml-1 font-mono text-xs tracking-wider" style={{ color: 'var(--ink)' }}>
                  GOSTATE <span style={{ color: 'var(--brand)' }}>_</span> AUTH
                </span>
              </div>
              <span className="oc-role-badge" data-tone="crimson">
                <Terminal className="w-3 h-3" aria-hidden="true" />
                PORTAL
              </span>
            </div>

            <div className="p-6 space-y-5">
              <div>
                <h2 className="font-mono text-base font-semibold" style={{ color: 'var(--ink)' }}>
                  Acessar plataforma
                </h2>
                <p className="prose-copy text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
                  Autentique-se para gerenciar suítes, containers efêmeros e pipelines.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-[6px] border px-3.5 py-2.5 text-xs font-medium"
                  style={{
                    background: 'color-mix(in srgb, var(--brand) 10%, var(--pane-solid))',
                    borderColor: 'color-mix(in srgb, var(--brand) 40%, var(--hair))',
                    color: 'var(--brand)',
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
                    className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                    style={{ color: 'var(--ink)' }}
                  >
                    E-mail
                  </label>
                  <div className="relative">
                    <Mail
                      className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--muted)' }}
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
                    className="block font-mono text-[11px] font-semibold uppercase tracking-wider mb-1.5"
                    style={{ color: 'var(--ink)' }}
                  >
                    Senha
                  </label>
                  <div className="relative">
                    <Lock
                      className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--muted)' }}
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
                      style={{ color: 'var(--muted-2)' }}
                    >
                      {showPw ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-primary w-full justify-center"
                >
                  {loading && (
                    <Loader2 className="w-4 h-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
                  )}
                  <span>{loading ? 'Autenticando...' : 'Entrar no Cockpit'}</span>
                </button>
              </form>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom Strip */}
      <footer
        className="relative z-10 px-4 sm:px-8 py-3 border-t flex items-center justify-between gap-2 font-mono text-[11px]"
        style={{ borderColor: 'var(--hair)', background: 'var(--nav-bg)', color: 'var(--muted)' }}
      >
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
          goState · Playwright & Ephemeral Container Runtime
        </span>
        <span>v4 · OVERCLOCK ADE</span>
      </footer>
    </div>
  );
}
