import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Download, FileText, FileVideo, Image as ImageIcon } from 'lucide-react';
import type { ExecutionArtifactDto } from '../../../lib/api';
import { AuthImage, resolveApiUrl } from '../../shared/AuthImage';
import Lightbox, { isBugEvidence, type LightboxItem } from '../../shared/Lightbox';

function ArtifactRow({ artifact }: { artifact: ExecutionArtifactDto }) {
  const [expanded, setExpanded] = useState(false);
  const fullUrl = artifact.url ? resolveApiUrl(artifact.url) : null;
  const isVideo = artifact.type === 'video';

  return (
    <div className="card overflow-hidden">
      <div
        className="px-4 py-3 flex items-center gap-3 cursor-pointer hover:bg-[var(--surface-2)] transition-colors"
        onClick={() => fullUrl && setExpanded(!expanded)}
      >
        {isVideo ? (
          <FileVideo className="w-4 h-4 shrink-0" style={{ color: 'var(--cyan)' }} />
        ) : (
          <FileText className="w-4 h-4 text-[var(--text-muted)] shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate text-[var(--text)]">{artifact.filename}</p>
          <p className="text-xs text-[var(--text-muted)]">{artifact.type}</p>
        </div>
        {fullUrl && (
          <a
            href={fullUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-ghost py-1 px-2 flex items-center gap-1.5 text-xs"
            onClick={(e) => e.stopPropagation()}
          >
            <Download className="w-3 h-3" /> Baixar
          </a>
        )}
      </div>

      {expanded && fullUrl && isVideo && (
        <div className="border-t border-[var(--border)] p-3 bg-black">
          <video src={fullUrl} controls preload="none" width={1280} height={720} className="rounded-lg w-full max-h-[480px]" />
        </div>
      )}
    </div>
  );
}

export default function ArtifactsTab({ artifacts }: { artifacts: ExecutionArtifactDto[] }) {
  const [showReports, setShowReports] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);

  const videos = artifacts.filter((a) => a.type === 'video');
  const screenshots = artifacts.filter((a) => a.type === 'screenshot' && Boolean(a.url));
  const reports = artifacts.filter((a) => a.type !== 'video' && a.type !== 'screenshot');

  const lightboxItems: LightboxItem[] = useMemo(
    () =>
      screenshots.map((art) => ({
        id: art.id || art.filename,
        url: art.url || '',
        label: art.filename,
        filename: art.filename,
        isBug: isBugEvidence({ filename: art.filename }),
      })),
    [screenshots]
  );

  if (artifacts.length === 0) {
    return (
      <div className="card p-12 text-center">
        <ImageIcon className="w-10 h-10 text-[var(--text-muted)] mx-auto mb-3 opacity-50" />
        <p className="text-[var(--text)] font-medium text-sm">Nenhum artefato disponível</p>
        <p className="text-xs text-[var(--text-muted)] mt-1">Screenshots e vídeos aparecerão aqui após a execução</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {videos.map((art) => (
        <ArtifactRow key={art.id || art.filename} artifact={art} />
      ))}

      {screenshots.length > 0 && (
        <div>
          <p className="text-xs font-semibold text-[var(--text-muted)] uppercase tracking-wider mb-2">
            Capturas de Tela ({screenshots.length})
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
            {screenshots.map((art, idx) => (
              <button
                key={art.id || art.filename}
                type="button"
                className="relative rounded-lg overflow-hidden border border-[var(--border)] bg-[#050505] aspect-video cursor-pointer group hover:border-[var(--primary)] transition-all"
                onClick={() => {
                  setLightboxIndex(idx);
                  setLightboxOpen(true);
                }}
              >
                <AuthImage src={art.url} alt={art.filename} className="w-full h-full object-cover group-hover:opacity-85 transition-opacity" />
                <span className="absolute bottom-1.5 left-1.5 right-1.5 truncate rounded bg-[#050505]/85 px-1.5 py-0.5 font-mono text-[10px] text-white">
                  {art.filename}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {reports.length > 0 && (
        <div>
          <button
            type="button"
            className="flex items-center gap-2 text-xs text-[var(--text-muted)] hover:text-[var(--text)] py-1"
            onClick={() => setShowReports((v) => !v)}
          >
            {showReports ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
            Relatórios e logs técnicos ({reports.length})
          </button>
          {showReports && (
            <div className="space-y-1.5 mt-1.5">
              {reports.map((art) => (
                <ArtifactRow key={art.id || art.filename} artifact={art} />
              ))}
            </div>
          )}
        </div>
      )}

      <Lightbox items={lightboxItems} initialIndex={lightboxIndex} open={lightboxOpen} onClose={() => setLightboxOpen(false)} />
    </div>
  );
}
