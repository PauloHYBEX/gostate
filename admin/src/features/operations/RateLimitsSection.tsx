import { useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { AdminOverview } from '../../api';

export interface RateLimitsSectionProps {
  overview?: AdminOverview;
}

export function RateLimitsSection({ overview }: RateLimitsSectionProps) {
  const qc = useQueryClient();
  const cacheHitRate = Number(overview?.cache?.hit_rate ?? 0);

  return (
    <section className="oc-pane overflow-hidden">
      <div className="oc-pane-head">
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
          <span>[05] RATE LIMITS & CACHE</span>
        </span>
      </div>

      <div className="space-y-3.5 p-4">
        <p className="text-xs leading-relaxed" style={{ color: 'var(--muted-2)' }}>
          Limites vigentes aplicados pelo backend para suportar campanhas paralelas sem sobrecarga.
        </p>

        <div
          className="divide-y rounded-[6px] border font-mono text-xs tabular-nums"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}
        >
          <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
            <span style={{ color: 'var(--muted-2)' }}>Autenticação (15 min)</span>
            <span className="font-bold" style={{ color: 'var(--ink)' }}>
              {overview?.rate_limits?.auth_max_15m ?? 10} req
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
            <span style={{ color: 'var(--muted-2)' }}>Mutações intensas (1 min)</span>
            <span className="font-bold" style={{ color: 'var(--ink)' }}>
              {overview?.rate_limits?.heavy_mutation_max_1m ?? 120} req
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
            <span style={{ color: 'var(--muted-2)' }}>Leituras API (1 min)</span>
            <span className="font-bold" style={{ color: 'var(--ink)' }}>
              {overview?.rate_limits?.read_max_1m ?? 600} req
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
            <span style={{ color: 'var(--muted-2)' }}>Bloqueios (429)</span>
            <span
              className="font-bold"
              style={{
                color: (overview?.rate_limits?.blocked_total ?? 0) > 0 ? 'var(--amber)' : 'var(--emerald)',
              }}
            >
              {overview?.rate_limits?.blocked_total ?? 0}
            </span>
          </div>
          <div className="flex items-center justify-between px-3 py-2.5" style={{ borderColor: 'var(--hair)' }}>
            <span style={{ color: 'var(--muted-2)' }}>Cache Hit-Rate</span>
            <span className="font-bold" style={{ color: 'var(--emerald)' }}>
              {cacheHitRate.toFixed(1)}% ({overview?.cache?.keys ?? 0} chaves)
            </span>
          </div>
        </div>

        <button
          type="button"
          className="btn-secondary w-full text-xs"
          onClick={() => {
            qc.invalidateQueries({ queryKey: ['admin-ai-config'] });
            qc.invalidateQueries({ queryKey: ['admin-overview'] });
          }}
        >
          Atualizar telemetria
        </button>
      </div>
    </section>
  );
}
