import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Box,
  CheckCircle2,
  ExternalLink,
  FileVideo,
  Loader2,
  Pin,
  PinOff,
  Radio,
  XCircle,
} from 'lucide-react';
import { getSharedSocket } from '../../lib/socket';
import { formatDuration, statusLabel } from '../../lib/utils';
import type { Execution } from '../../lib/api';

type WatchExecution = Execution & { __pinned?: boolean };

export interface MultiWatchGridProps {
  executions: Execution[];
  pinnedIds: string[];
  onTogglePin: (execId: string) => void;
  onOpenExecution: (execId: string) => void;
}

export default function MultiWatchGrid({
  executions,
  pinnedIds,
  onTogglePin,
  onOpenExecution,
}: MultiWatchGridProps) {
  const [framesByExec, setFramesByExec] = useState<Record<string, { image: string; frameCount: number }>>({});
  const [stepsByExec, setStepsByExec] = useState<Record<string, string>>({});
  const [execCache, setExecCache] = useState<Record<string, Execution>>({});

  const pendingFramesRef = useRef<Record<string, string>>({});
  const rafRef = useRef<number | null>(null);
  const watchedRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!executions || executions.length === 0) return;
    setExecCache((prev) => {
      const next = { ...prev };
      for (const ex of executions) {
        if (ex?.id) next[ex.id] = ex;
      }
      return next;
    });
  }, [executions]);

  const slotItems = useMemo(() => {
    const selected: WatchExecution[] = [];
    const seen = new Set<string>();

    for (const id of pinnedIds) {
      if (selected.length >= 4) break;
      const found = executions.find((e) => e.id === id) || execCache[id];
      if (found) {
        selected.push({ ...found, __pinned: true });
        seen.add(id);
      }
    }

    for (const ex of executions) {
      if (selected.length >= 4) break;
      if (!seen.has(ex.id) && (ex.status === 'running' || ex.status === 'queued' || ex.status === 'paused')) {
        selected.push({ ...ex, __pinned: false });
        seen.add(ex.id);
      }
    }

    return selected;
  }, [executions, pinnedIds, execCache]);

  const slotIdsKey = slotItems.map((s) => s.id).join(',');

  useEffect(() => {
    const socket = getSharedSocket();
    if (!socket) return;

    const handleLive = (payload: { execId?: string; image?: string }) => {
      if (!payload?.execId || !payload?.image) return;
      if (!watchedRef.current.has(payload.execId)) return;
      pendingFramesRef.current[payload.execId] = payload.image;
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(() => {
          rafRef.current = null;
          const batch = pendingFramesRef.current;
          pendingFramesRef.current = {};
          const keys = Object.keys(batch);
          if (keys.length === 0) return;
          setFramesByExec((prev) => {
            const next = { ...prev };
            for (const id of keys) {
              next[id] = {
                image: batch[id],
                frameCount: (prev[id]?.frameCount || 0) + 1,
              };
            }
            return next;
          });
        });
      }
    };

    const handleStep = (payload: { execId?: string; name?: string }) => {
      const execId = payload?.execId;
      if (!execId || !watchedRef.current.has(execId)) return;
      if (payload.name) {
        setStepsByExec((prev) => ({ ...prev, [execId]: payload.name! }));
      }
    };

    const handleTerminal = (payload: { id?: string; execId?: string; status?: Execution['status'] }) => {
      const id = payload?.id || payload?.execId;
      if (!id || !watchedRef.current.has(id)) return;
      setExecCache((prev) => (prev[id] ? { ...prev, [id]: { ...prev[id], status: payload.status || prev[id].status } } : prev));
    };

    socket.on('exec:live', handleLive);
    socket.on('exec:step', handleStep);
    socket.on('exec:finished', handleTerminal);
    socket.on('exec:cancelled', handleTerminal);

    return () => {
      socket.off('exec:live', handleLive);
      socket.off('exec:step', handleStep);
      socket.off('exec:finished', handleTerminal);
      socket.off('exec:cancelled', handleTerminal);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      for (const id of watchedRef.current) {
        socket.emit('exec:unwatch', { execId: id });
      }
      watchedRef.current.clear();
    };
  }, []);

  useEffect(() => {
    const socket = getSharedSocket();
    if (!socket) return;

    const targetIds = new Set(slotIdsKey ? slotIdsKey.split(',').filter(Boolean).slice(0, 4) : []);

    const syncRooms = () => {
      if (document.hidden) {
        for (const id of watchedRef.current) {
          socket.emit('exec:unwatch', { execId: id });
        }
        watchedRef.current.clear();
        return;
      }
      for (const oldId of Array.from(watchedRef.current)) {
        if (!targetIds.has(oldId)) {
          socket.emit('exec:unwatch', { execId: oldId });
          watchedRef.current.delete(oldId);
        }
      }
      for (const nextId of targetIds) {
        if (!watchedRef.current.has(nextId)) {
          socket.emit('exec:watch', { execId: nextId, includeScript: false });
          watchedRef.current.add(nextId);
        }
      }
    };

    syncRooms();
    const onVisibility = () => syncRooms();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [slotIdsKey]);

  return (
    <section aria-label="Cockpit Multi-Watch 2x2" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-[var(--border)] bg-[var(--deep)] px-4 py-2.5 rounded-lg text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <Radio className="w-3.5 h-3.5 text-[var(--primary)] animate-pulse shrink-0" />
          <span className="font-mono font-bold uppercase tracking-wider text-[var(--text)]">
            Multi-Watch 2×2 · Stream Limitado (máx. 4 salas)
          </span>
        </div>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {slotItems.length}/4 monitores ativos · Fixe execuções na lista ou acompanhe ao vivo
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((slotIdx) => {
          const item = slotItems[slotIdx];
          if (!item) {
            return (
              <div
                key={`empty-${slotIdx}`}
                className="flex flex-col justify-between border border-[var(--border)] bg-[var(--deep)] rounded-lg overflow-hidden"
              >
                <div className="flex items-center justify-between px-3 py-2 border-b border-[var(--border)] text-[11px] font-mono text-[var(--text-muted)]">
                  <span>[0{slotIdx + 1}] CANAL LIVRE</span>
                  <span>IDLE</span>
                </div>
                <div className="aspect-video bg-[#050505] flex flex-col items-center justify-center gap-1.5 text-center p-4">
                  <Activity className="w-6 h-6 text-[#7b8494]" />
                  <p className="font-mono text-xs text-[#9ca3af]">Aguardando execução ativa ou fixada</p>
                  <p className="text-[11px] text-[#7b8494]">Use o botão Pin na lista para monitorar qualquer run aqui</p>
                </div>
              </div>
            );
          }

          const isActive = item.status === 'running' || item.status === 'queued' || item.status === 'paused';
          const frame = framesByExec[item.id];
          const stepName = stepsByExec[item.id];
          const isPassed = item.status === 'passed';
          const isFailed = item.status === 'failed' || item.status === 'error';

          return (
            <article
              key={item.id}
              className="flex flex-col border border-[var(--border)] bg-[var(--deep)] rounded-lg overflow-hidden"
            >
              {/* CRT Channel Header */}
              <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--border)] bg-[var(--surface-1)] text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <span className="font-mono text-[11px] font-bold text-[var(--text-muted)]">[0{slotIdx + 1}]</span>
                  <span className="font-semibold truncate text-[var(--text)]">
                    {item.tc_title || item.script_filename || `#${item.id.slice(0, 8)}`}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {item.ephemeral_name && (
                    <span className="hidden sm:inline-flex items-center gap-1 rounded border border-cyan-500/35 bg-cyan-500/10 px-1.5 py-0.5 font-mono text-[10px] text-cyan-600 dark:text-cyan-300">
                      <Box className="w-2.5 h-2.5" /> {item.ephemeral_name}
                    </span>
                  )}
                  {isActive ? (
                    <span className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-500">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" /> LIVE
                    </span>
                  ) : isPassed ? (
                    <span className="inline-flex items-center gap-1 rounded border border-emerald-500/40 bg-emerald-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--success)]">
                      <CheckCircle2 className="w-3 h-3" /> PASSED
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded border border-rose-500/40 bg-rose-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--error)]">
                      <XCircle className="w-3 h-3" /> {statusLabel(item.status).toUpperCase()}
                    </span>
                  )}

                  <button
                    type="button"
                    onClick={() => onTogglePin(item.id)}
                    className={`p-1 rounded transition-colors ${
                      item.__pinned ? 'text-[var(--primary)] bg-[var(--primary)]/12' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                    }`}
                    title={item.__pinned ? 'Desafixar monitor' : 'Fixar monitor'}
                    aria-label={item.__pinned ? 'Desafixar monitor' : 'Fixar monitor'}
                  >
                    {item.__pinned ? <PinOff className="w-3.5 h-3.5" /> : <Pin className="w-3.5 h-3.5" />}
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenExecution(item.id)}
                    className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text)]"
                    title="Abrir CRT completo"
                    aria-label="Abrir detalhes da execução"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Opaque #050505 CRT Stage — zero backdrop-filter over media */}
              <div className="relative aspect-video bg-[#050505] flex items-center justify-center overflow-hidden">
                {frame?.image ? (
                  <img
                    src={frame.image}
                    alt={`Stream ${item.tc_title || item.id}`}
                    className="w-full h-full object-contain"
                  />
                ) : isActive ? (
                  <div className="flex flex-col items-center gap-2 text-[#9ca3af] text-xs">
                    <Loader2 className="w-6 h-6 animate-spin text-red-500" />
                    <span className="font-mono">Conectando stream ao vivo…</span>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2 text-center p-4">
                    <FileVideo className={`w-7 h-7 ${isFailed ? 'text-rose-400' : 'text-emerald-400'}`} />
                    <p className="font-mono text-xs text-white">
                      Execução concluída ({statusLabel(item.status)})
                    </p>
                    <button
                      type="button"
                      onClick={() => onOpenExecution(item.id)}
                      className="btn-secondary min-h-7 py-1 px-2.5 text-xs"
                    >
                      Abrir CRT &amp; .webm
                    </button>
                  </div>
                )}

                {frame && (
                  <span className="absolute bottom-2 right-2 rounded bg-[#050505]/90 border border-white/15 px-1.5 py-0.5 font-mono text-[10px] text-white">
                    {frame.frameCount} frames
                  </span>
                )}
              </div>

              {/* Bottom Telemetry Strip */}
              <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-t border-[var(--border)] bg-[var(--deep)] text-[11px] font-mono text-[var(--text-muted)]">
                <span className="truncate">
                  {stepName || (item.agent_name ? `Agente: ${item.agent_name}` : `#${item.id.slice(0, 8)}`)}
                </span>
                <span className="shrink-0 tabular-nums">
                  {item.duration_ms ? formatDuration(item.duration_ms) : isActive ? 'ao vivo' : '—'}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
