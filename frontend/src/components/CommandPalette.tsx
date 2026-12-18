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
import { navigateWithTransition } from '@shared/viewTransition';
import TechnicalDialog from '@shared/components/TechnicalDialog';

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  activeProjectId?: string;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  isAdmin: boolean;
  isViewer?: boolean;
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
  isViewer = false,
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
    const go = (to: string) => navigateWithTransition(navigate, to);

    const navEntries: PaletteEntry[] = [
      {
        id: 'nav-dashboard',
        group: 'Navegação',
        label: 'Dashboard Operacional',
        description: 'Fita de telemetria e atividade em tempo real',
        keywords: 'inicio home resumo kpis',
        Icon: LayoutDashboard,
        onSelect: () => go('/dashboard'),
      },
      {
        id: 'nav-qa-hub',
        group: 'Navegação',
        label: 'QA Hub (Acervo Playwright)',
        description: 'Mosaico de sprints, specs e evidências',
        keywords: 'qa hub catalogo essence specs sprints',
        Icon: BookOpen,
        onSelect: () => go('/app/qa-hub'),
      },
      {
        id: 'nav-executions',
        group: 'Navegação',
        label: 'Execuções & Multi-Watch 2×2',
        description: 'Lista hairline, lotes paralelos e streams ao vivo',
        keywords: 'executions runs batches trace multiwatch',
        Icon: PlayCircle,
        onSelect: () => go(`/executions${projectQuery}`),
      },
      {
        id: 'nav-evidence',
        group: 'Navegação',
        label: 'Centro de Evidências',
        description: 'Galeria unificada de screenshots, vídeos .webm e bugs',
        keywords: 'screenshots videos bugs gallery',
        Icon: ImageIcon,
        onSelect: () => go('/app/evidence'),
      },
      ...(!isViewer
        ? [
            {
              id: 'nav-containers',
              group: 'Navegação' as const,
              label: 'Containers & Efêmeros',
              description: 'Controle Kiri/Docker, imagens e execuções isoladas',
              keywords: 'containers docker kiri efemeros ephemeral images',
              Icon: Box,
              onSelect: () => go('/app/containers'),
            },
          ]
        : []),
      {
        id: 'nav-cicd',
        group: 'Navegação',
        label: 'CI/CD & Pipelines',
        description: 'Gerador de workflows, JUnit XML e badges SVG',
        keywords: 'github actions gitlab jenkins pipeline yaml',
        Icon: GitBranch,
        onSelect: () => go('/app/cicd'),
      },
      {
        id: 'nav-test-cases',
        group: 'Navegação',
        label: 'Casos de Teste',
        description: 'Catálogo e estúdio ADE sem código',
        keywords: 'test cases editor studio',
        Icon: ClipboardList,
        onSelect: () => go(`/app/test-cases${projectQuery}`),
      },
      {
        id: 'nav-collections',
        group: 'Navegação',
        label: 'Coleções & Suítes',
        description: 'Organização de suítes de teste por projeto',
        keywords: 'suites collections',
        Icon: Layers,
        onSelect: () => go(`/app/test-collections${projectQuery}`),
      },
      {
        id: 'nav-plans',
        group: 'Navegação',
        label: 'Planos de Teste',
        description: 'Execução em lote com paralelismo configurável',
        keywords: 'test plans regressao',
        Icon: Activity,
        onSelect: () => go(`/app/test-plans${projectQuery}`),
      },
      {
        id: 'nav-scripts',
        group: 'Navegação',
        label: 'Scripts ADE',
        description: 'Biblioteca de scripts Playwright customizados',
        keywords: 'scripts code playwright',
        Icon: Code2,
        onSelect: () => go('/scripts'),
      },
      {
        id: 'nav-scheduler',
        group: 'Navegação',
        label: 'Agendamentos (Cron)',
        description: 'Rotinas programadas de execução',
        keywords: 'cron schedule timer',
        Icon: CalendarClock,
        onSelect: () => go('/scheduler'),
      },
      {
        id: 'nav-agents',
        group: 'Navegação',
        label: 'Agentes & Frota',
        description: 'Capacidade de slots, workers Docker e VPS',
        keywords: 'agents workers slots docker vps',
        Icon: Cpu,
        onSelect: () => go('/agents'),
      },
      {
        id: 'nav-reports',
        group: 'Navegação',
        label: 'Relatórios & Métricas',
        description: 'Taxa de aprovação, latência e exportação',
        keywords: 'reports analytics metrics pdf',
        Icon: BarChart3,
        onSelect: () => go('/reports'),
      },
      {
        id: 'nav-environments',
        group: 'Navegação',
        label: 'Ambientes',
        description: 'URLs base, variáveis e segredos por projeto',
        keywords: 'environments env urls',
        Icon: Globe2,
        onSelect: () => go(`/app/environments${projectQuery}`),
      },
      {
        id: 'nav-integrations',
        group: 'Navegação',
        label: 'Integrações & Webhooks',
        description: 'Slack, Teams e notificações externas',
        keywords: 'webhooks slack integrations',
        Icon: Webhook,
        onSelect: () => go('/integrations'),
      },
      {
        id: 'nav-team',
        group: 'Navegação',
        label: 'Equipe do Projeto',
        description: 'Permissões por projeto',
        keywords: 'team members permissions',
        Icon: Users,
        onSelect: () => go(`/app/team${projectQuery}`),
      },
      {
        id: 'nav-account',
        group: 'Navegação',
        label: 'Meu Perfil & API Tokens',
        description: 'Gerenciar tokens pessoais para CI/CD e CLI',
        keywords: 'profile account tokens gst_',
        Icon: KeyRound,
        onSelect: () => go('/account'),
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
          onSelect: () => go('/users'),
        },
        {
          id: 'nav-audit',
          group: 'Navegação',
          label: 'Trilha de Auditoria',
          description: 'Eventos críticos e histórico administrativo',
          keywords: 'audit logs security',
          Icon: Shield,
          onSelect: () => go('/app/audit'),
        }
      );
    }

    const actionEntries: PaletteEntry[] = [
      {
        id: 'act-theme',
        group: 'Ações',
        label: theme === 'dark' ? 'Alternar para Tema Claro' : 'Alternar para Tema Escuro',
        description: 'Troca imediata de contraste (Obsidian / Swiss Light)',
        keywords: 'tema dark light mode claro escuro',
        Icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => onToggleTheme(),
      },
    ];

    if (isAdmin) {
      actionEntries.push({
        id: 'act-admin',
        group: 'Ações',
        label: 'Abrir Torre Administrativa (:4001)',
        description: 'Console de infraestrutura, agentes e IA',
        keywords: 'admin portal 4001 torre console infraestrutura',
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
        onSelect: () => navigateWithTransition(navigate, `/projects/${project.id}`),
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
      onSelect: () => navigateWithTransition(navigate, item.url),
    }));

    return [...serverEntries, ...matchingStatic].slice(0, 20);
  }, [navigate, projects, query, searchQuery.data?.results, staticEntries]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setDebouncedQuery('');
      setSelectedIndex(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  useEffect(() => {
    if (selectedIndex >= filtered.length) {
      setSelectedIndex(0);
    }
  }, [filtered.length, selectedIndex]);

  const handleSelect = (entry: PaletteEntry) => {
    entry.onSelect();
    onClose();
  };

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      ariaLabel="Paleta de comandos"
      size="lg"
      hideHeader
    >
      <div className="flex flex-col">
        {/* Search Input */}
        <div
          className="flex items-center gap-3 px-4 py-3 border-b"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}
        >
          <Search className="w-4 h-4 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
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
            className="flex-1 bg-transparent font-mono text-xs sm:text-sm outline-none placeholder:text-[var(--muted)]"
            style={{ color: 'var(--ink)' }}
          />
          {searchQuery.isFetching && debouncedQuery.length > 0 && (
            <Loader2
              className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none"
              style={{ color: 'var(--brand)' }}
              aria-hidden="true"
            />
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar paleta de comandos"
            className="p-1 rounded hover:bg-[var(--surface-3)] transition-colors cursor-pointer"
            style={{ color: 'var(--muted-2)' }}
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Results */}
        <div className="max-h-[56vh] overflow-y-auto divide-y divide-[var(--hair)]">
          {filtered.length === 0 ? (
            <div className="py-10 text-center font-mono text-xs" style={{ color: 'var(--muted)' }}>
              {searchQuery.isFetching ? 'BUSCANDO...' : `Nenhum destino encontrado para "${query}".`}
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
                  className="w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors cursor-pointer focus:outline-none"
                  style={
                    active
                      ? {
                          background: 'var(--sidebar-active-bg)',
                          color: 'var(--sidebar-active-text)',
                          borderLeft: '2px solid var(--brand)',
                        }
                      : { color: 'var(--ink)', borderLeft: '2px solid transparent' }
                  }
                >
                  <entry.Icon
                    className="w-4 h-4 shrink-0"
                    style={{ color: active ? 'var(--brand)' : 'var(--muted)' }}
                    aria-hidden={true}
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block font-mono text-xs sm:text-sm font-medium truncate">
                      {entry.label}
                    </span>
                    {entry.description && (
                      <span
                        className="block text-xs truncate mt-0.5"
                        style={{ color: 'var(--muted-2)' }}
                      >
                        {entry.description}
                      </span>
                    )}
                  </span>
                  <span className="oc-role-badge shrink-0">{entry.group}</span>
                </button>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-4 py-2 border-t font-mono text-[10px] uppercase tracking-wider"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)', color: 'var(--muted)' }}
        >
          <span>↑ ↓ navegar · Enter abrir</span>
          <span>ESC fechar</span>
        </div>
      </div>
    </TechnicalDialog>
  );
}
