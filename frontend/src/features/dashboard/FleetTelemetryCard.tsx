import { Link } from 'react-router-dom';
import { AlertTriangle, ArrowRight, CheckCircle2, TrendingUp, XCircle } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDuration } from '../../lib/utils';
import type { DashboardSummary } from './DashboardKpiGrid';

export interface TrendRow {
  day: string;
  Aprovadas: number;
  Falhas: number;
  Total: number;
}

export interface FlakyTestRow {
  id: string;
  title: string;
  score: number;
  total: number;
}

export default function FleetTelemetryCard({
  trendData,
  flakyTests,
  totals,
  avgDurationMs,
}: {
  trendData: TrendRow[];
  flakyTests: FlakyTestRow[];
  totals: DashboardSummary['executions'];
  avgDurationMs?: number | null;
}) {
  return (
    <div className="space-y-4 min-w-0">
      <section className="oc-pane overflow-hidden" aria-labelledby="trend-title">
        <header className="oc-pane-head">
          <span id="trend-title" className="inline-flex items-center gap-2">
            <TrendingUp className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
            [03] TENDÊNCIA DE EXECUÇÕES (7 DIAS)
          </span>
          <Link to="/reports" className="inline-flex items-center gap-1 text-[11px] hover:underline" style={{ color: 'var(--brand)' }}>
            RELATÓRIOS
            <ArrowRight size={12} aria-hidden="true" />
          </Link>
        </header>

        <div className="p-4">
          {trendData.length === 0 ? (
            <div className="h-52 rounded-[4px] border border-dashed flex items-center justify-center font-mono text-xs" style={{ borderColor: 'var(--hair)', color: 'var(--muted)' }}>
              Sem histórico suficiente nos últimos 7 dias.
            </div>
          ) : (
            <div className="h-56 w-full min-w-0">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                  <defs>
                    <linearGradient id="ocPassedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#22c55e" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#22c55e" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="ocFailedGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#ef4444" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="var(--hair)" vertical={false} />
                  <XAxis dataKey="day" tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={{ stroke: 'var(--hair)' }} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: 'var(--muted)', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: 'var(--pane-solid)',
                      borderColor: 'var(--hair)',
                      borderRadius: '6px',
                      color: 'var(--ink)',
                      fontSize: '12px',
                      fontFamily: 'var(--font-mono)',
                    }}
                  />
                  <Area type="monotone" dataKey="Aprovadas" stroke="#22c55e" strokeWidth={2} fill="url(#ocPassedGrad)" />
                  <Area type="monotone" dataKey="Falhas" stroke="#ef4444" strokeWidth={2} fill="url(#ocFailedGrad)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-2">
        <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="flaky-title">
          <header className="oc-pane-head">
            <span id="flaky-title" className="inline-flex items-center gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
              INSTABILIDADE
            </span>
            <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
              30D
            </span>
          </header>

          <div className="p-3.5">
            {flakyTests.length === 0 ? (
              <div className="flex items-center gap-2 text-xs font-mono" style={{ color: 'var(--muted-2)' }}>
                <CheckCircle2 className="w-4 h-4 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                <span>Nenhuma alternância instável detectada.</span>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--hair)]">
                {flakyTests.map((tc) => (
                  <li key={tc.id} className="py-2 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs font-medium truncate">{tc.title}</p>
                      <p className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
                        {tc.total} execuções
                      </p>
                    </div>
                    <span className="oc-role-badge tabular-nums" data-tone="amber">
                      {Math.round(tc.score * 100)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="oc-pane overflow-hidden cv-auto" aria-labelledby="outcomes-title">
          <header className="oc-pane-head">
            <span id="outcomes-title">DISTRIBUIÇÃO</span>
            <span className="font-mono text-[10px] tabular-nums" style={{ color: 'var(--muted)' }}>
              TOTAL {totals.total}
            </span>
          </header>

          <dl className="divide-y divide-[var(--hair)] px-3.5 py-1 font-mono text-xs">
            <div className="flex justify-between gap-3 py-2">
              <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                <CheckCircle2 className="w-3.5 h-3.5" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                Aprovadas
              </dt>
              <dd className="font-semibold tabular-nums" style={{ color: 'var(--emerald)' }}>{totals.passed}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2">
              <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                <XCircle className="w-3.5 h-3.5" style={{ color: 'var(--brand)' }} aria-hidden="true" />
                Com falha
              </dt>
              <dd className="font-semibold tabular-nums" style={{ color: 'var(--brand)' }}>{totals.failed}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2">
              <dt className="flex items-center gap-1.5" style={{ color: 'var(--muted-2)' }}>
                <AlertTriangle className="w-3.5 h-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                Bloqueadas
              </dt>
              <dd className="font-semibold tabular-nums" style={{ color: 'var(--amber)' }}>{totals.blocked}</dd>
            </div>
            <div className="flex justify-between gap-3 py-2">
              <dt style={{ color: 'var(--muted-2)' }}>Canceladas</dt>
              <dd className="font-semibold tabular-nums" style={{ color: 'var(--muted)' }}>{totals.cancelled}</dd>
            </div>
            {avgDurationMs ? (
              <div className="flex justify-between gap-3 py-2">
                <dt style={{ color: 'var(--muted-2)' }}>Duração média</dt>
                <dd className="font-semibold tabular-nums">{formatDuration(avgDurationMs)}</dd>
              </div>
            ) : null}
          </dl>
        </section>
      </div>
    </div>
  );
}
