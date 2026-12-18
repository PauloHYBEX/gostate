import { useState, type RefObject } from 'react';
import { Camera, CircleDot, Download, FileVideo, Image as ImageIcon, Loader2 } from 'lucide-react';
import { formatDate } from '@shared/formatters';
import type { Execution, ExecutionArtifactDto, ExecutionCommentDto } from '../../../lib/api';
import { AuthImage, resolveApiUrl } from '../../shared/AuthImage';
import { formatTimeMs } from './executionMetrics';

export type MediaMode = 'auto' | 'live' | 'video' | 'screenshots';

export default function BroadcastMonitorPane({
  exec,
  execId,
  isActive,
  mediaMode,
  setMediaMode,
  resolvedMediaTab,
  liveFrame,
  liveFrameCount,
  streamFps,
  latestVideo,
  latestScreenshot,
  screenshotCount,
  liveVideoRef,
  timelineComments,
  onTimeUpdateMs,
}: {
  exec: Execution;
  execId: string;
  isActive: boolean;
  mediaMode: MediaMode;
  setMediaMode: (mode: MediaMode) => void;
  resolvedMediaTab: 'live' | 'video' | 'screenshots';
  liveFrame?: { execId: string; image: string };
  liveFrameCount: number;
  streamFps: number;
  latestVideo: ExecutionArtifactDto | null;
  latestScreenshot: ExecutionArtifactDto | null;
  screenshotCount: number;
  liveVideoRef: RefObject<HTMLVideoElement>;
  timelineComments: ExecutionCommentDto[];
  onTimeUpdateMs: (ms: number) => void;
}) {
  const [viewerPaused, setViewerPaused] = useState(false);
  const [activeCommentDot, setActiveCommentDot] = useState<string | null>(null);
  const videoDurationMs = liveVideoRef.current ? liveVideoRef.current.duration * 1000 : 0;
  const maxMs = videoDurationMs > 0 ? videoDurationMs : Math.max(...timelineComments.map((c) => c.timestamp_ms || 0), 1);

  return (
    <div className="oc-pane overflow-hidden">
      <div className="oc-pane-head">
        <div className="flex items-center gap-2 min-w-0">
          <span>[01] MONITOR CRT · TRANSMISSÃO</span>
          {(isActive || latestVideo) && (exec.video_enabled || latestVideo) && (
            <span className="inline-flex items-center gap-1 rounded border border-red-500/40 bg-red-500/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-red-500">
              <span className={`w-1.5 h-1.5 rounded-full bg-red-500 ${isActive ? 'animate-pulse' : ''}`} />
              {isActive ? 'REC .WEBM' : 'WEBM OK'}
            </span>
          )}
        </div>
      </div>

      <div className="p-3 space-y-3">
        <div className="oc-toolbar">
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Modo de mídia da execução">
            {(
              [
                { key: 'live', label: 'Ao Vivo', icon: CircleDot, badge: liveFrameCount > 0 ? (isActive ? `${streamFps} fps` : `${liveFrameCount}f`) : undefined },
                { key: 'video', label: 'Vídeo (.webm)', icon: FileVideo, badge: latestVideo ? '1' : '0' },
                { key: 'screenshots', label: 'Capturas', icon: Camera, badge: String(screenshotCount) },
              ] as const
            ).map(({ key, label, icon: Icon, badge }) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={resolvedMediaTab === key}
                onClick={() => setMediaMode(key)}
                className={`oc-chip-btn ${
                  resolvedMediaTab === key
                    ? 'border-[var(--primary)] bg-[var(--primary)]/12 text-[var(--primary)]'
                    : 'border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${key === 'live' && isActive ? 'animate-pulse' : ''}`} />
                <span>{label}</span>
                {badge !== undefined && <span className="font-mono text-[10px] opacity-80">{badge}</span>}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {resolvedMediaTab === 'video' && latestVideo && (
              <>
                <button
                  type="button"
                  className="btn-secondary min-h-7 py-1 px-2 text-xs"
                  onClick={() => {
                    const el = liveVideoRef.current;
                    if (!el) return;
                    if (el.paused) {
                      void el.play();
                      setViewerPaused(false);
                    } else {
                      el.pause();
                      setViewerPaused(true);
                    }
                  }}
                >
                  {viewerPaused ? 'Reproduzir' : 'Pausar'}
                </button>
                <a href={resolveApiUrl(latestVideo.url)} target="_blank" rel="noopener noreferrer" className="btn-secondary min-h-7 py-1 px-2 text-xs">
                  <Download className="w-3 h-3" /> .webm
                </a>
              </>
            )}
            {isActive && (
              <span className="text-xs text-[var(--primary)] flex items-center gap-1 font-medium">
                <CircleDot className="w-3 h-3 animate-pulse" /> Ao vivo
              </span>
            )}
          </div>
        </div>

        <div className="execution-screen rounded-md overflow-hidden bg-[#050505] border border-[var(--border)]">
          {resolvedMediaTab === 'live' ? (
            liveFrame && liveFrame.execId === execId ? (
              <img src={liveFrame.image} alt="Transmissão ao vivo do navegador" />
            ) : isActive ? (
              <div className="flex flex-col items-center justify-center p-6 text-[#9ca3af] text-sm gap-2">
                <Loader2 className="w-8 h-8 animate-spin text-[var(--primary)] opacity-80" />
                <span>Aguardando quadros em tempo real do navegador…</span>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-white text-sm gap-2 text-center">
                <FileVideo className="w-9 h-9 text-[var(--primary)] opacity-80" />
                <span>Transmissão ao vivo encerrada após conclusão da execução.</span>
                {latestVideo && (
                  <button type="button" onClick={() => setMediaMode('video')} className="btn-primary text-xs mt-1">
                    Assistir Vídeo Gravado (.webm)
                  </button>
                )}
              </div>
            )
          ) : resolvedMediaTab === 'video' ? (
            latestVideo ? (
              <video
                ref={liveVideoRef}
                src={resolveApiUrl(latestVideo.url)}
                controls
                preload="none"
                width={1280}
                height={720}
                onPlay={() => setViewerPaused(false)}
                onPause={() => setViewerPaused(true)}
                onTimeUpdate={(e) => onTimeUpdateMs(Math.round(e.currentTarget.currentTime * 1000))}
              />
            ) : (
              <div className="flex flex-col items-center justify-center p-6 text-[#9ca3af] text-sm gap-2 text-center">
                <FileVideo className="w-9 h-9 opacity-45" />
                <span>
                  {isActive
                    ? 'Vídeo .webm sendo gravado e consolidado ao final da execução.'
                    : exec.video_enabled
                      ? 'Nenhum vídeo .webm consolidado para esta execução.'
                      : 'Gravação de vídeo não foi habilitada nesta execução.'}
                </span>
              </div>
            )
          ) : latestScreenshot ? (
            <AuthImage src={latestScreenshot.url} alt={latestScreenshot.filename} />
          ) : (
            <div className="flex flex-col items-center justify-center p-6 text-[#9ca3af] text-sm gap-2">
              <ImageIcon className="w-10 h-10 opacity-40" />
              <span>Nenhuma captura disponível</span>
            </div>
          )}
        </div>

        {timelineComments.length > 0 && (
          <div className="relative mt-2 h-5">
            <div className="absolute inset-0 rounded-full bg-[var(--surface-2)]" />
            {timelineComments.map((comment) => {
              const pct = Math.min(100, Math.max(0, ((comment.timestamp_ms || 0) / maxMs) * 100));
              const isOpen = activeCommentDot === comment.id;
              return (
                <div key={comment.id} className="absolute top-1/2 -translate-y-1/2" style={{ left: `${pct}%` }}>
                  <button
                    type="button"
                    className="w-3.5 h-3.5 rounded-full border-2 border-[var(--cyan)] bg-[var(--cyan)] hover:scale-125 transition-transform z-10 relative"
                    title={comment.content}
                    onClick={() => setActiveCommentDot(isOpen ? null : comment.id)}
                  />
                  {isOpen && (
                    <div className="absolute bottom-5 left-1/2 -translate-x-1/2 z-20 w-52 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-2 text-xs text-[var(--text)]">
                      <div className="font-mono mb-1" style={{ color: 'var(--cyan)' }}>
                        {formatTimeMs(comment.timestamp_ms || 0)}
                      </div>
                      <p className="whitespace-pre-wrap">{comment.content}</p>
                      <div className="text-[10px] mt-1 text-[var(--text-muted)]">{comment.user_name || 'Usuário'}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--border)] text-xs text-[var(--text-muted)]">
          {Boolean(exec.video_enabled) && (
            <span className="oc-role-badge" data-tone="emerald">
              <FileVideo className="w-3 h-3" /> Vídeo ativado
            </span>
          )}
          {exec.screenshot_enabled !== 0 && (
            <span className="oc-role-badge" data-tone="cyan">
              <Camera className="w-3 h-3" /> Capturas ativadas
            </span>
          )}
          <span>Iniciado: {exec.started_at ? formatDate(exec.started_at) : '—'}</span>
          <span>· Concluído: {exec.finished_at ? formatDate(exec.finished_at) : '—'}</span>
        </div>
      </div>
    </div>
  );
}
