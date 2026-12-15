import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  BarChart3,
  BookOpen,
  Box,
  CalendarClock,
  ClipboardList,
  Code2,
  Cpu,
  FolderKanban,
  GitBranch,
  Globe2,
  Image as ImageIcon,
  KeyRound,
  Layers,
  LayoutDashboard,
  Loader2,
  Moon,
  PlayCircle,
  Search,
  Shield,
  SlidersHorizontal,
  Sun,
  Users,
  Webhook,
  X,
  type LucideIcon,
} from 'lucide-react';
import { projectsApi, searchApi, type SearchResultItem } from '../lib/api';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeProjectId?: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  isAdmin: boolean;
  adminUrl: string;
}

interface PaletteEntry {
  id: string;
  group: 'Navegação' | 'Projetos' | 'Casos de Teste' | 'Suítes' | 'QA Hub' | 'Ações';
  label: string;
  description?: string;
  keywords?: string;
  Icon: LucideIcon;
  onSelect: () => void;
}

function resolveSearchIcon(type: string): LucideIcon {
  switch (type) {
    case 'project':
      return FolderKanban;
    case 'suite':
      return Layers;
    case 'qa_spec':
      return BookOpen;
    case 'test_case':
    default:
      return ClipboardList;
  }
}

function resolveSearchGroup(type: string): PaletteEntry['group'] {
  switch (type) {
    case 'project':
      return 'Projetos';
    case 'suite':
      return 'Suítes';
    case 'qa_spec':
      return 'QA Hub';
    case 'test_case':
    default:
      return 'Casos de Teste';
  }
}

export default function CommandPalette({
  open,
  onClose,
  activeProjectId,
  theme,
  onToggleTheme,
  isAdmin,
  adminUrl,
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(query.trim());
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const projectsQuery = useQuery({
    queryKey: ['projects'],
    queryFn: projectsApi.list,
    enabled: open && debouncedQuery.length === 0,
    staleTime: 60_000,
  });

  const searchQuery = useQuery({
    queryKey: ['global-search', debouncedQuery, activeProjectId || 'all'],
    queryFn: async () => (await searchApi.query(debouncedQuery, activeProjectId || undefined, 20)).data,
    enabled: open && debouncedQuery.length > 0,
    staleTime: 15_000,
  });

  const projects: Array<{ id: string; name: string; description?: string }> =
    projectsQuery.data?.data?.projects ?? [];

  const staticEntries = useMemo<PaletteEntry[]>(() => {
    const projectQuery = activeProjectId ? `?projectId=${encodeURIComponent(activeProjectId)}` : '';
    const navEntries: PaletteEntry[] = [
      {
        id: 'nav-dashboard',
        group: 'Navegação',
        label: 'Dashboard Operacional',
        description: 'Visão em tempo real, KPIs e tendência',
        keywords: 'inicio home resumo kpis',
        Icon: LayoutDashboard,
        onSelect: () => navigate('/dashboard'),
      },
      {
        id: 'nav-qa-hub',
        group: 'Navegação',
        label: 'QA Hub (Acervo Playwright)',
        description: 'Sprints, specs, execuções históricas e evidências',
        keywords: 'qa hub catalogo essence specs sprints',
        Icon: BookOpen,
        onSelect: () => navigate('/app/qa-hub'),
      },
      {
        id: 'nav-executions',
        group: 'Navegação',
        label: 'Execuções & Lotes Paralelos',
        description: 'Rodadas em tempo real, filas e logs',
        keywords: 'executions runs batches trace',
        Icon: PlayCircle,
        onSelect: () => navigate(`/executions${projectQuery}`),
      },
      {
        id: 'nav-evidence',
        group: 'Navegação',
        label: 'Centro de Evidências',
        description: 'Galeria unificada de screenshots, vídeos e bugs',
        keywords: 'screenshots videos bugs gallery',
        Icon: ImageIcon,
        onSelect: () => navigate('/app/evidence'),
      },
      {
        id: 'nav-containers',
        group: 'Navegação',
        label: 'Containers & Efêmeros',
        description: 'Controle Kiri/Docker, imagens e execuções isoladas',
        keywords: 'containers docker kiri efemeros ephemeral images',
        Icon: Box,
        onSelect: () => navigate('/app/containers'),
      },
      {
        id: 'nav-cicd',
        group: 'Navegação',
        label: 'CI/CD & Pipelines',
        description: 'Gerador de workflows, JUnit XML e badges SVG',
        keywords: 'github actions gitlab jenkins pipeline yaml',
        Icon: GitBranch,
        onSelect: () => navigate('/app/cicd'),
      },
      {
        id: 'nav-test-cases',
        group: 'Navegação',
        label: 'Casos de Teste',
        description: 'Catálogo e estúdio guiado sem código',
        keywords: 'test cases editor studio',
        Icon: ClipboardList,
        onSelect: () => navigate(`/app/test-cases${projectQuery}`),
      },
      {
        id: 'nav-collections',
        group: 'Navegação',
        label: 'Coleções & Suítes',
        description: 'Organização de suítes de teste por projeto',
        keywords: 'suites collections',
        Icon: Layers,
        onSelect: () => navigate(`/app/test-collections${projectQuery}`),
      },
      {
        id: 'nav-plans',
        group: 'Navegação',
        label: 'Planos de Teste',
        description: 'Execução em lote com paralelismo configurável',
        keywords: 'test plans regressao',
        Icon: Activity,
        onSelect: () => navigate(`/app/test-plans${projectQuery}`),
      },
      {
        id: 'nav-scripts',
        group: 'Navegação',
        label: 'Scripts Playwright',
        description: 'Biblioteca de scripts customizados',
        keywords: 'scripts code playwright',
        Icon: Code2,
        onSelect: () => navigate('/scripts'),
      },
      {
        id: 'nav-scheduler',
        group: 'Navegação',
        label: 'Agendamentos (Cron)',
        description: 'Rotinas programadas de execução',
        keywords: 'cron schedule timer',
        Icon: CalendarClock,
        onSelect: () => navigate('/scheduler'),
      },
      {
        id: 'nav-agents',
        group: 'Navegação',
        label: 'Agentes & Frota',
        description: 'Capacidade de slots, workers Docker e VPS',
        keywords: 'agents workers slots docker vps',
        Icon: Cpu,
        onSelect: () => navigate('/agents'),
      },
      {
        id: 'nav-reports',
        group: 'Navegação',
        label: 'Relatórios & Métricas',
        description: 'Taxa de aprovação, latência e exportação',
        keywords: 'reports analytics metrics pdf',
        Icon: BarChart3,
        onSelect: () => navigate('/reports'),
      },
      {
        id: 'nav-environments',
        group: 'Navegação',
        label: 'Ambientes',
        description: 'URLs base, variáveis e segredos por projeto',
        keywords: 'environments env urls',
        Icon: Globe2,
        onSelect: () => navigate(`/app/environments${projectQuery}`),
      },
      {
        id: 'nav-integrations',
        group: 'Navegação',
        label: 'Integrações & Webhooks',
        description: 'Slack, Teams e notificações externas',
        keywords: 'webhooks slack integrations',
        Icon: Webhook,
        onSelect: () => navigate('/integrations'),
      },
      {
        id: 'nav-team',
        group: 'Navegação',
        label: 'Equipe do Projeto',
        description: 'Permissões por projeto',
        keywords: 'team members permissions',
        Icon: Users,
        onSelect: () => navigate(`/app/team${projectQuery}`),
      },
      {
        id: 'nav-account',
        group: 'Navegação',
        label: 'Meu Perfil & API Tokens',
        description: 'Gerenciar tokens pessoais para CI/CD e CLI',
        keywords: 'profile account tokens gst_',
        Icon: KeyRound,
        onSelect: () => navigate('/account'),
      },
    ];

    if (isAdmin) {
      navEntries.push(
        {
          id: 'nav-users',
          group: 'Navegação',
          label: 'Usuários da Plataforma',
          description: 'Gerenciamento de contas e papéis',
          keywords: 'users admin accounts',
          Icon: Users,
          onSelect: () => navigate('/users'),
        },
        {
          id: 'nav-audit',
          group: 'Navegação',
          label: 'Trilha de Auditoria',
          description: 'Eventos críticos e histórico administrativo',
          keywords: 'audit logs security',
          Icon: Shield,
          onSelect: () => navigate('/app/audit'),
        }
      );
    }

    const actionEntries: PaletteEntry[] = [
      {
        id: 'act-theme',
        group: 'Ações',
        label: theme === 'dark' ? 'Alternar para Tema Claro' : 'Alternar para Tema Escuro',
        description: 'Troca imediata de contraste da interface',
        keywords: 'tema dark light mode claro escuro',
        Icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => onToggleTheme(),
      },
    ];

    if (isAdmin) {
      actionEntries.push({
        id: 'act-admin',
        group: 'Ações',
        label: 'Abrir Portal Administrativo (:4001)',
        description: 'Console de infraestrutura, agentes e configurações globais',
        keywords: 'admin portal 4001 console infraestrutura',
        Icon: SlidersHorizontal,
        onSelect: () => {
          window.open(adminUrl, '_blank', 'noopener,noreferrer');
        },
      });
    }

    return [...actionEntries, ...navEntries];
  }, [activeProjectId, adminUrl, isAdmin, navigate, onToggleTheme, theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      const projectEntries: PaletteEntry[] = projects.slice(0, 8).map((project) => ({
        id: `proj-${project.id}`,
        group: 'Projetos',
        label: project.name,
        description: project.description || 'Abrir resumo e contexto do projeto',
        Icon: FolderKanban,
        onSelect: () => navigate(`/projects/${project.id}`),
      }));
      return [...staticEntries.slice(0, 12), ...projectEntries].slice(0, 18);
    }

    const matchingStatic = staticEntries.filter((item) => {
      const haystack = `${item.label} ${item.description ?? ''} ${item.keywords ?? ''} ${item.group}`.toLowerCase();
      return q.split(/\s+/).every((part) => haystack.includes(part));
    });

    const serverResults: SearchResultItem[] = searchQuery.data?.results ?? [];
    const serverEntries: PaletteEntry[] = serverResults.map((item) => ({
      id: `srv-${item.type}-${item.id}`,
      group: resolveSearchGroup(item.type),
      label: item.title,
      description: item.subtitle,
      Icon: resolveSearchIcon(item.type),
      onSelect: () => navigate(item.url),
    }));

    return [...serverEntries, ...matchingStatic].slice(0, 20);
  }, [navigate, projects, query, searchQuery.data?.results, staticEntries]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setDebouncedQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(0);
    }
  }, [filtered.length, selectedIndex]);

  if (!open) return null;

  const handleSelect = (entry: PaletteEntry) => {
    entry.onSelect();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[10vh] px-4 bg-black/60 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Paleta de comandos"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl rounded-xl border shadow-card overflow-hidden"
        style={{ background: 'var(--surface-1)', borderColor: 'var(--border)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search Input */}
        <div
          className="flex items-center gap-3 px-4 py-3 border-b"
          style={{ borderColor: 'var(--border)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--primary)' }} aria-hidden="true" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.preventDefault();
                onClose();
              } else if (e.key === 'ArrowDown') {
                e.preventDefault();
                setSelectedIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
              } else if (e.key === 'ArrowUp') {
                e.preventDefault();
                setSelectedIndex((prev) =>
                  filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
                );
              } else if (e.key === 'Enter' && filtered[selectedIndex]) {
                e.preventDefault();
                handleSelect(filtered[selectedIndex]);
              }
            }}
            placeholder="Ir para projeto, caso de teste, QA Hub, execução, container ou ação..."
            className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--text-muted)]"
            style={{ color: 'var(--text)' }}
          />
          {searchQuery.isFetching && debouncedQuery.length > 0 && (
            <Loader2
              className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none"
              style={{ color: 'var(--primary)' }}
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar paleta de comandos"
            className="p-1 rounded-md hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
            style={{ color: 'var(--text-muted)' }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[58vh] overflow-y-auto p-2 space-y-1">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
              {searchQuery.isFetching ? 'Buscando...' : `Nenhum destino encontrado para "${query}".`}
            </div>
          ) : (
            filtered.map((entry, idx) => {
              const active = idx === selectedIndex;
              return (
                <button
                  key={entry.id}
                  type="button"
                  onMouseEnter={() => setSelectedIndex(idx)}
                  onClick={() => handleSelect(entry)}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-left transition-colors cursor-pointer focus:outline-none"
                  style={
                    active
                      ? { background: 'var(--sidebar-active-bg)', color: 'var(--sidebar-active-text)' }
                      : { color: 'var(--text)' }
                  }
                >
                  <span
                    className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                    style={{
                      background: active ? 'var(--surface-1)' : 'var(--surface-2)',
                      color: active ? 'var(--primary)' : 'var(--text-muted)',
                    }}
                  >
                    <entry.Icon className="w-4 h-4" aria-hidden={true} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium truncate">{entry.label}</span>
                    {entry.description && (
                      <span
                        className="block text-xs truncate"
                        style={{
                          color: active ? 'var(--sidebar-active-text)' : 'var(--text-muted)',
                          opacity: active ? 0.85 : 1,
                        }}
                      >
                        {entry.description}
                      </span>
                    )}
                  </span>
                  <span
                    className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-md shrink-0"
                    style={{
                      background: 'var(--surface-2)',
                      color: 'var(--text-muted)',
                      border: '1px solid var(--border)',
                    }}
                  >
                    {entry.group}
                  </span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-4 py-2 border-t text-[11px]"
          style={{ borderColor: 'var(--border)', background: 'var(--surface-2)', color: 'var(--text-muted)' }}
        >
          <span>Use ↑ ↓ para navegar e Enter para abrir</span>
          <span className="font-mono">ESC para fechar</span>
        </div>
      </div>
    </div>
  );
}
