import { Link } from 'react-router-dom';
import { FolderPlus, ListChecks, PlayCircle, Sparkles } from 'lucide-react';

export interface DashboardProject {
  id: string;
  name: string;
  suites: number;
  cases: number;
  drafts: number;
}

export interface DashboardRun {
  id: string;
  projectId: string;
  projectName: string;
  status: string;
  title: string;
  createdAt: string;
  kind: 'standard' | 'ephemeral';
}

export interface DashboardSummary {
  projects: DashboardProject[];
  activity: DashboardRun[];
  archived: { projectId: string; reports: number; evidence: number }[];
  executions: {
    total: number;
    active: number;
    passed: number;
    failed: number;
    blocked: number;
    cancelled: number;
  };
}

export function QuickstartBar({ projectQuerySuffix }: { projectQuerySuffix: string }) {
  return (
    <section aria-label="Início rápido guiado" className="oc-pane overflow-hidden">
      <div className="oc-pane-head">
        <span className="inline-flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
          <span>INÍCIO RÁPIDO EM 3 PASSOS</span>
        </span>
        <span className="oc-role-badge" data-tone="amber">
          FLUXO SEM CÓDIGO
        </span>
      </div>

      <div className="grid md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-[var(--hair)]">
        <Link
          to="/projects"
          className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          <span
            className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
            style={{
              borderColor: 'color-mix(in srgb, var(--amber) 40%, var(--hair))',
              color: 'var(--amber)',
              background: 'color-mix(in srgb, var(--amber) 10%, var(--pane-solid))',
            }}
          >
            01
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
              <FolderPlus className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--brand)' }} aria-hidden="true" />
              Selecione ou crie um projeto
            </span>
            <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
              Organize suítes, ambientes e permissões por produto.
            </span>
          </span>
        </Link>

        <Link
          to={`/app/test-cases${projectQuerySuffix}`}
          className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          <span
            className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
            style={{
              borderColor: 'color-mix(in srgb, var(--cyan) 40%, var(--hair))',
              color: 'var(--cyan)',
              background: 'color-mix(in srgb, var(--cyan) 10%, var(--pane-solid))',
            }}
          >
            02
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
              <ListChecks className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--cyan)' }} aria-hidden="true" />
              Monte um caso guiado ou importe specs
            </span>
            <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
              Use rotinas Essence QA ou o inspetor de seletores ao vivo.
            </span>
          </span>
        </Link>

        <Link
          to={`/executions${projectQuerySuffix}`}
          className="flex items-start gap-3 p-3.5 transition-colors hover:bg-[var(--deep)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--brand)]"
        >
          <span
            className="w-6 h-6 rounded-[4px] flex items-center justify-center font-mono text-xs font-bold tabular-nums shrink-0 border"
            style={{
              borderColor: 'color-mix(in srgb, var(--emerald) 40%, var(--hair))',
              color: 'var(--emerald)',
              background: 'color-mix(in srgb, var(--emerald) 10%, var(--pane-solid))',
            }}
          >
            03
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 font-mono text-xs font-semibold">
              <PlayCircle className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
              Dispare em paralelo e revise vídeos
            </span>
            <span className="prose-copy block text-xs mt-1" style={{ color: 'var(--muted-2)' }}>
              Multi-Watch 2×2, latência (ms) e gravações .webm.
            </span>
          </span>
        </Link>
      </div>
    </section>
  );
}

export default function DashboardKpiGrid({
  passRate,
  totals,
  avgApiLatencyMs,
  totalCases,
  totalDrafts,
  usedSlots,
  totalSlots,
  onlineAgentsCount,
  totalAgentsCount,
}: {
  passRate: number;
  totals: DashboardSummary['executions'];
  avgApiLatencyMs: number;
  totalCases: number;
  totalDrafts: number;
  usedSlots: number;
  totalSlots: number;
  onlineAgentsCount: number;
  totalAgentsCount: number;
}) {
  return (
    <section aria-label="Indicadores principais" className="oc-ribbon">
      <div>
        <p className="oc-eyebrow">Taxa de Aprovação</p>
        <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--emerald)' }}>
          {passRate}%
        </p>
        <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
          {totals.passed} aprovadas · {totals.failed} falhas
        </p>
      </div>

      <div>
        <p className="oc-eyebrow">Latência Média</p>
        <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--cyan)' }}>
          {avgApiLatencyMs > 0 ? `${avgApiLatencyMs}ms` : '—'}
        </p>
        <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
          Endpoints &amp; passos recentes
        </p>
      </div>

      <div>
        <p className="oc-eyebrow">Execuções &amp; Casos</p>
        <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--ink)' }}>
          {totals.total}
        </p>
        <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
          {totals.active} ativas · {totalCases} casos ({totalDrafts} rasc.)
        </p>
      </div>

      <div>
        <p className="oc-eyebrow">Capacidade da Frota</p>
        <p className="font-mono text-2xl sm:text-3xl font-semibold tabular-nums mt-2" style={{ color: 'var(--ink)' }}>
          {usedSlots}/{totalSlots}
        </p>
        <p className="font-mono text-[11px] tabular-nums mt-1" style={{ color: 'var(--muted)' }}>
          {onlineAgentsCount} de {totalAgentsCount} agentes online
        </p>
      </div>
    </section>
  );
}
