import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { formatDate } from '@shared/formatters';
import { ephemeralRunPath } from '../ephemeral-environments/api';
import { statusBadgeClass, statusLabel } from '../../lib/utils';
import type { DashboardRun } from './DashboardKpiGrid';

export default function RecentRunsPanel({
  filteredActivity,
  projectQuerySuffix,
  qaSprintsCount,
  qaSpecsCount,
  qaRunsCount,
  qaEvidencesCount,
}: {
  filteredActivity: DashboardRun[];
  projectQuerySuffix: string;
  qaSprintsCount: number;
  qaSpecsCount: number;
  qaRunsCount: number;
  qaEvidencesCount: number;
}) {
  return (
    <div className="space-y-4 min-w-0">
      <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="activity-title">
        <header className="oc-pane-head">
          <span id="activity-title">[01] ATIVIDADE RECENTE</span>
          <Link to={`/executions${projectQuerySuffix}`} className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: 'var(--brand)' }}>
            VER TODAS
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        </header>

        {filteredActivity.length === 0 ? (
          <p className="p-5 text-sm" style={{ color: 'var(--muted-2)' }}>
            As primeiras rodadas aparecerão aqui assim que forem executadas.
          </p>
        ) : (
          <ul className="divide-y divide-[var(--hair)]">
            {filteredActivity.map((run) => (
              <li key={run.kind + run.id}>
                <Link
                  className="execution-history-link"
                  to={run.kind === 'ephemeral' ? ephemeralRunPath(run.projectId, run.id) : `/executions/${run.id}`}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-mono font-medium text-xs sm:text-sm" style={{ color: 'var(--ink)' }}>
                      {run.title}
                    </span>
                    <span className="block font-mono text-[11px] mt-0.5 tabular-nums" style={{ color: 'var(--muted)' }}>
                      {run.projectName} · {formatDate(run.createdAt)}
                    </span>
                  </span>
                  <span className={statusBadgeClass(run.status)}>
                    {run.status === 'preparing' ? 'Preparando' : run.status === 'blocked' ? 'Bloqueada' : statusLabel(run.status)}
                  </span>
                  <ArrowRight size={14} className="shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="oc-pane overflow-hidden" aria-labelledby="qa-hub-card-title">
        <header className="oc-pane-head">
          <span id="qa-hub-card-title">[02] ACERVO ESSENCE QA HUB</span>
          <span className="oc-role-badge" data-tone="amber">
            {qaSprintsCount || 0} SPRINTS
          </span>
        </header>

        <div className="p-4 space-y-3">
          <div className="grid grid-cols-3 border border-[var(--hair)] rounded-[4px] divide-x divide-[var(--hair)] text-center">
            <div className="p-2.5">
              <p className="font-mono text-lg font-bold tabular-nums">{qaSpecsCount || '—'}</p>
              <p className="oc-kicker">Specs</p>
            </div>
            <div className="p-2.5">
              <p className="font-mono text-lg font-bold tabular-nums">{qaRunsCount || '—'}</p>
              <p className="oc-kicker">Rodadas</p>
            </div>
            <div className="p-2.5">
              <p className="font-mono text-lg font-bold tabular-nums">{qaEvidencesCount || '—'}</p>
              <p className="oc-kicker">Evidências</p>
            </div>
          </div>

          <p className="prose-copy text-xs" style={{ color: 'var(--muted-2)' }}>
            Explore specs Playwright importadas, resultados de homologação, métricas de API e galeria de capturas.
          </p>

          <div className="flex flex-wrap gap-2">
            <Link to="/app/qa-hub" className="btn-primary text-xs flex-1">
              <Layers size={14} aria-hidden="true" />
              <span>Abrir QA Hub</span>
            </Link>
            <Link to="/app/evidence" className="btn-secondary text-xs">
              <span>Evidências</span>
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
