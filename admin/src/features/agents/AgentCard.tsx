import { useState, type CSSProperties } from 'react';
import {
  Activity,
  Check,
  Cpu,
  KeyRound,
  Loader2,
  PauseCircle,
  Pencil,
  PlayCircle,
  RefreshCw,
  Trash2,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { formatDateTime, timeSince } from '@shared';
import { AgentRecord, PatchAgentPayload } from '../../api';

function SlotMatrixBar({ active, total }: { active: number; total: number }) {
  const safeTotal = Math.max(1, total);
  const cells = Math.min(12, safeTotal);
  const filled = Math.round((Math.min(active, safeTotal) / safeTotal) * cells);
  const loadPct = Math.round((active / safeTotal) * 100);
  const color = loadPct >= 90 ? 'var(--amber)' : active > 0 ? 'var(--cyan)' : 'var(--muted)';
  return (
    <div
      className="oc-meter"
      role="progressbar"
      aria-label={`Slots ocupados: ${active} de ${total}`}
      aria-valuenow={active}
      aria-valuemin={0}
      aria-valuemax={total}
      style={{ '--meter-color': color } as CSSProperties}
    >
      {Array.from({ length: cells }, (_, i) => (
        <span key={i} className="oc-meter-cell" data-active={i < filled ? 'true' : 'false'} />
      ))}
    </div>
  );
}

export interface AgentCardProps {
  agent: AgentRecord;
  index: number;
  patchPending: boolean;
  checking: boolean;
  onPatch: (id: string, payload: PatchAgentPayload) => Promise<unknown>;
  onCheckStatus: (id: string) => void;
  onReconnect: (agent: AgentRecord) => void;
  onRequestDelete: (agent: AgentRecord) => void;
}

export function AgentCard({
  agent,
  index,
  patchPending,
  checking,
  onPatch,
  onCheckStatus,
  onReconnect,
  onRequestDelete,
}: AgentCardProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(agent.name);

  const maxC = Math.max(1, Number(agent.max_concurrent ?? agent.capabilities?.max_concurrent ?? 3));
  const activeSlots = Number(agent.active_slots ?? 0);
  const loadPct = Math.min(100, Math.round((activeSlots / maxC) * 100));
  const browsers = agent.capabilities?.browsers || ['chromium'];
  const metrics = agent.system_metrics || {};
  const isOnline = agent.status === 'online' || agent.status === 'busy';
  const statusTone =
    agent.status === 'online' ? 'success' : agent.status === 'busy' ? 'warning' : 'neutral';
  const statusLabel =
    agent.status === 'online' ? 'ONLINE' : agent.status === 'busy' ? 'CAPACIDADE MÁX.' : 'OFFLINE';

  const commitName = async () => {
    const trimmed = draftName.trim();
    if (!trimmed) return;
    await onPatch(agent.id, { name: trimmed });
    setEditing(false);
  };

  return (
    <article className="oc-pane overflow-hidden">
      <div className="oc-pane-head">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="font-mono text-[10px]" style={{ color: 'var(--muted)' }}>
            [{String(index + 1).padStart(2, '0')}]
          </span>
          {agent.status === 'busy' ? (
            <Activity className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--amber)' }} aria-hidden="true" />
          ) : agent.status === 'online' ? (
            <Wifi className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
          ) : (
            <WifiOff className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--muted)' }} aria-hidden="true" />
          )}

          {editing ? (
            <div className="flex flex-1 items-center gap-1">
              <input
                aria-label="Novo nome do agente"
                className="input !min-h-7 text-xs"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    void commitName();
                  } else if (e.key === 'Escape') {
                    setEditing(false);
                  }
                }}
                autoFocus
              />
              <button
                type="button"
                className="btn-primary !min-h-7 !px-2"
                disabled={!draftName.trim() || patchPending}
                onClick={() => void commitName()}
                aria-label="Salvar nome"
              >
                <Check className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="btn-ghost !min-h-7 !px-1.5"
                onClick={() => setEditing(false)}
                aria-label="Cancelar edição"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <div className="flex min-w-0 items-center gap-1">
              <h2 className="truncate font-mono text-xs font-semibold" style={{ color: 'var(--ink)' }}>
                {agent.name}
              </h2>
              <button
                type="button"
                className="btn-ghost !min-h-6 !p-1"
                aria-label={`Renomear ${agent.name}`}
                title="Renomear agente"
                onClick={() => {
                  setDraftName(agent.name);
                  setEditing(true);
                }}
              >
                <Pencil className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="oc-role-badge" data-tone={isOnline ? 'cyan' : 'amber'}>
            {(agent.host_type || 'docker').toUpperCase()}
          </span>
          <span className="status-pill" data-tone={statusTone}>
            {statusLabel}
          </span>
          {agent.draining && (
            <span className="status-pill" data-tone="warning">
              DRENO
            </span>
          )}
        </div>
      </div>

      <div className="space-y-4 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
          <span style={{ color: 'var(--muted-2)' }}>
            Heartbeat: {timeSince(agent.last_heartbeat, 'nunca conectado')}
            {agent.last_heartbeat ? ` (${formatDateTime(agent.last_heartbeat)})` : ''}
          </span>
          <span className="font-semibold tabular-nums" style={{ color: 'var(--cyan)' }}>
            {activeSlots} / {maxC} slots ({loadPct}%)
          </span>
        </div>

        <div
          className="flex items-center justify-between gap-3 rounded-[6px] border px-3 py-2.5"
          style={{ borderColor: 'var(--hair)', background: 'var(--deep)' }}
        >
          <span className="eyebrow">Carga</span>
          <SlotMatrixBar active={activeSlots} total={maxC} />
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="card-muted space-y-1 p-3 font-mono text-xs">
            <p className="eyebrow">Telemetria</p>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--muted)' }}>Plataforma</span>
              <span style={{ color: 'var(--ink)' }}>
                {metrics.platform || agent.capabilities?.os || '—'}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span style={{ color: 'var(--muted)' }}>RAM / CPU</span>
              <span className="tabular-nums" style={{ color: 'var(--ink)' }}>
                {metrics.memoryMb ? `${metrics.memoryMb} MB` : '—'}
                {typeof metrics.cpuLoad === 'number' ? ` · ${metrics.cpuLoad.toFixed(2)}` : ''}
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="shrink-0" style={{ color: 'var(--muted)' }}>Browsers</span>
              <span className="truncate text-right" style={{ color: 'var(--cyan)' }} title={browsers.join(', ')}>
                {browsers.join(', ')}
              </span>
            </div>
          </div>

          <div className="card-muted flex flex-col justify-between space-y-2 p-3">
            <div className="flex items-center justify-between">
              <span className="eyebrow">Paralelismo</span>
              <Cpu className="h-3.5 w-3.5" style={{ color: 'var(--muted)' }} aria-hidden="true" />
            </div>
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="btn-secondary !min-h-8 !w-9 !px-0 font-bold"
                disabled={maxC <= 1 || patchPending}
                onClick={() => void onPatch(agent.id, { max_concurrent: Math.max(1, maxC - 1) })}
                aria-label={`Reduzir slots de ${agent.name}`}
              >
                −
              </button>
              <span className="font-mono text-sm font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                {maxC}x
              </span>
              <button
                type="button"
                className="btn-secondary !min-h-8 !w-9 !px-0 font-bold"
                disabled={maxC >= 20 || patchPending}
                onClick={() => void onPatch(agent.id, { max_concurrent: Math.min(20, maxC + 1) })}
                aria-label={`Aumentar slots de ${agent.name}`}
              >
                +
              </button>
            </div>
            <p className="font-mono text-[10px]" style={{ color: 'var(--muted)' }}>
              Ajuste instantâneo (1–20 slots; respeita teto global de RAM)
            </p>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center justify-between gap-2 border-t pt-3"
          style={{ borderColor: 'var(--hair)' }}
        >
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              className="btn-secondary !min-h-8 !px-3 text-[11px]"
              disabled={patchPending}
              onClick={() => void onPatch(agent.id, { draining: !agent.draining })}
            >
              {agent.draining ? (
                <>
                  <PlayCircle className="h-3.5 w-3.5" style={{ color: 'var(--emerald)' }} aria-hidden="true" />
                  <span>Retomar fila</span>
                </>
              ) : (
                <>
                  <PauseCircle className="h-3.5 w-3.5" style={{ color: 'var(--amber)' }} aria-hidden="true" />
                  <span>Drenar nó</span>
                </>
              )}
            </button>

            <button
              type="button"
              className="btn-secondary !min-h-8 !px-3 text-[11px]"
              onClick={() => onReconnect(agent)}
            >
              <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Novo token / Conectar</span>
            </button>
          </div>

          <div className="flex items-center gap-1">
            <button
              type="button"
              className="btn-ghost !p-2"
              aria-label={`Verificar status de ${agent.name}`}
              title="Verificar heartbeat agora"
              disabled={checking}
              onClick={() => onCheckStatus(agent.id)}
            >
              {checking ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="btn-ghost !p-2 hover:!text-[var(--brand)]"
              aria-label={`Revogar ${agent.name}`}
              title="Revogar e remover"
              onClick={() => onRequestDelete(agent)}
            >
              <Trash2 className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
