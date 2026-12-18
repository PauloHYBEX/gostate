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
  PlayCircle,
  Shield,
  Users,
  Webhook,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  Icon: LucideIcon;
  label: string;
  projectScoped?: boolean;
  adminOnly?: boolean;
  hideForViewer?: boolean;
}

export interface NavGroup {
  id: string;
  title: string;
  items: NavItem[];
}

export type RailMode = 'expanded' | 'compact' | 'zen';

export const NAV_GROUPS: NavGroup[] = [
  {
    id: 'command',
    title: 'Comando',
    items: [
      { to: '/dashboard', Icon: LayoutDashboard, label: 'Dashboard' },
      { to: '/projects', Icon: FolderKanban, label: 'Projetos' },
    ],
  },
  {
    id: 'catalog',
    title: 'Catálogo & QA',
    items: [
      { to: '/app/qa-hub', Icon: BookOpen, label: 'QA Hub' },
      { to: '/app/test-cases', Icon: ClipboardList, label: 'Casos de Teste', projectScoped: true },
      { to: '/app/test-collections', Icon: Layers, label: 'Coleções', projectScoped: true },
      { to: '/app/test-plans', Icon: Activity, label: 'Planos de Teste', projectScoped: true },
      { to: '/scripts', Icon: Code2, label: 'Scripts', projectScoped: true },
    ],
  },
  {
    id: 'execution',
    title: 'Execução & Tempo Real',
    items: [
      { to: '/executions', Icon: PlayCircle, label: 'Execuções', projectScoped: true },
      { to: '/app/evidence', Icon: ImageIcon, label: 'Evidências' },
      { to: '/app/containers', Icon: Box, label: 'Containers & Efêmeros', hideForViewer: true },
      { to: '/scheduler', Icon: CalendarClock, label: 'Agendamentos' },
      { to: '/agents', Icon: Cpu, label: 'Agentes' },
    ],
  },
  {
    id: 'analysis',
    title: 'Análise & DevOps',
    items: [
      { to: '/reports', Icon: BarChart3, label: 'Relatórios' },
      { to: '/app/cicd', Icon: GitBranch, label: 'CI/CD & Pipelines' },
      { to: '/app/environments', Icon: Globe2, label: 'Ambientes', projectScoped: true },
      { to: '/integrations', Icon: Webhook, label: 'Integrações' },
    ],
  },
  {
    id: 'governance',
    title: 'Governança',
    items: [
      { to: '/app/team', Icon: Users, label: 'Equipe do Projeto', projectScoped: true },
      { to: '/account', Icon: KeyRound, label: 'Perfil & Tokens' },
      { to: '/users', Icon: Users, label: 'Usuários', adminOnly: true },
      { to: '/app/audit', Icon: Shield, label: 'Auditoria', adminOnly: true },
    ],
  },
];

export const PULSE_EVENTS = [
  'pulse:update',
  'agent:capacity',
  'batch:update',
  'exec:created',
  'exec:finished',
  'agent:online',
  'agent:offline',
] as const;

export const PULSE_KEYS = [['pulse']] as const;

export function routeMatchesItem(pathname: string, itemTo: string): boolean {
  if (pathname === itemTo || pathname.startsWith(`${itemTo}/`)) return true;
  if (itemTo === '/app/test-cases' && pathname.startsWith('/suites/')) return true;
  if (itemTo === '/app/qa-hub' && pathname.endsWith('/catalog')) return true;
  return false;
}

export function resolveAdminUrl(): string {
  const configured = import.meta.env.VITE_ADMIN_URL;
  if (configured) return configured.replace(/\/$/, '');
  if (typeof window !== 'undefined') {
    const host = window.location.hostname || '127.0.0.1';
    const proto = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${proto}//${host}:4001`;
  }
  return '';
}
