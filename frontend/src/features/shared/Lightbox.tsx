import { useEffect, useState, useCallback } from 'react';
import {
  Bug,
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Maximize2,
  RotateCcw,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import TechnicalDialog from '../../components/TechnicalDialog';
import { downloadAuthMedia, useAuthMediaUrl } from './AuthImage';

export interface LightboxItem {
  id?: string;
  url: string;
  label?: string;
  filename?: string;
  sprint?: string;
  isBug?: boolean;
  subtitle?: string;
}

export function isBugEvidence(item: Partial<Pick<LightboxItem, 'isBug' | 'label' | 'filename' | 'url'>>): boolean {
  if (item.isBug) return true;
  const hay = `${item.label ?? ''} ${item.filename ?? ''} ${item.url ?? ''}`.toLowerCase();
  return hay.includes('(bug)') || /\bbug\b/.test(hay) || hay.includes('_bug_');
}

export default function Lightbox({
  items,
  initialIndex = 0,
  open,
  onClose,
}: {
  items: LightboxItem[];
  initialIndex?: number;
  open: boolean;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    if (open) {
      setIndex(Math.min(Math.max(0, initialIndex), Math.max(0, items.length - 1)));
      setZoom(1);
    }
  }, [open, initialIndex, items.length]);

  const current = items[index];
  const { src, loading, error } = useAuthMediaUrl(open ? current?.url : null);

  const prev = useCallback(() => {
    if (items.length <= 1) return;
    setIndex((i) => (i - 1 + items.length) % items.length);
    setZoom(1);
  }, [items.length]);

  const next = useCallback(() => {
    if (items.length <= 1) return;
    setIndex((i) => (i + 1) % items.length);
    setZoom(1);
  }, [items.length]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        prev();
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        next();
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))));
      } else if (e.key === '-') {
        e.preventDefault();
        setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))));
      } else if (e.key === '0') {
        e.preventDefault();
        setZoom(1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose, prev, next]);

  if (!current) return null;

  const bug = isBugEvidence(current);
  const displayName = current.label || current.filename || `Evidência ${index + 1}`;
  const downloadName = current.filename || `evidencia-${index + 1}.png`;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAuthMedia(current.url, downloadName);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <TechnicalDialog
      open={open}
      onClose={onClose}
      size="full"
      hideHeader
      ariaLabel={displayName}
      className="!max-w-[96vw] !bg-[#050505] !border-[var(--hair)] text-slate-100"
    >
      <div className="flex flex-col max-h-[calc(100dvh-3rem)] -m-5">
      {/* Top Bar */}
      <div
        className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 bg-[#050505] px-4 py-3"
      >
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <span className="rounded-md border border-slate-700 bg-slate-900 px-2 py-0.5 font-mono text-xs text-slate-300 tabular-nums">
            {index + 1} / {items.length}
          </span>
          {bug && (
            <span className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-500/15 px-2 py-0.5 text-xs font-semibold text-rose-300 shrink-0">
              <Bug className="w-3.5 h-3.5" aria-hidden="true" />
              Bug detectado
            </span>
          )}
          {current.sprint && (
            <span className="hidden sm:inline-flex rounded-md border border-sky-500/30 bg-sky-500/10 px-2 py-0.5 font-mono text-[11px] text-sky-300 shrink-0">
              {current.sprint}
            </span>
          )}
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-white">{displayName}</p>
            {(current.subtitle || current.filename) && (
              <p className="truncate font-mono text-[11px] text-slate-400">
                {current.subtitle || current.filename}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
            disabled={zoom <= 0.5}
            title="Diminuir zoom (-)"
            aria-label="Diminuir zoom"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <span className="min-w-[3.2rem] text-center font-mono text-xs text-slate-300 tabular-nums">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-200 hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
            disabled={zoom >= 3}
            title="Aumentar zoom (+)"
            aria-label="Aumentar zoom"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-200 hover:bg-slate-800 cursor-pointer"
            onClick={() => setZoom(1)}
            title="Ajustar (0)"
            aria-label="Resetar zoom"
          >
            {zoom === 1 ? <Maximize2 className="w-4 h-4" /> : <RotateCcw className="w-4 h-4" />}
          </button>
          <button
            type="button"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 cursor-pointer disabled:opacity-50"
            onClick={handleDownload}
            disabled={downloading}
            title="Baixar imagem"
          >
            {downloading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">Baixar</span>
          </button>
          <button
            type="button"
            className="rounded-lg border border-slate-700 bg-slate-900 p-2 text-slate-200 hover:bg-rose-500/20 hover:text-rose-200 cursor-pointer"
            onClick={onClose}
            aria-label="Fechar visualizador"
            title="Fechar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Main Viewport */}
      <div className="relative flex flex-1 items-center justify-center overflow-auto p-4 sm:p-8 bg-[#050505]">
        {items.length > 1 && (
          <button
            type="button"
            onClick={prev}
            aria-label="Imagem anterior"
            title="Anterior (←)"
            className="fixed left-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-slate-700 bg-slate-900/90 p-2.5 text-slate-100 shadow-lg hover:bg-slate-800 cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
        )}

        <div className="flex max-h-full max-w-full items-center justify-center overflow-auto">
          {loading ? (
            <div className="flex flex-col items-center gap-2 text-slate-400">
              <Loader2 className="w-8 h-8 animate-spin" />
              <span className="text-xs">Carregando evidência…</span>
            </div>
          ) : error || !src ? (
            <div className="rounded-xl border border-slate-800 bg-slate-900 p-8 text-center text-sm text-slate-400">
              Não foi possível carregar esta imagem.
            </div>
          ) : (
            <img
              src={src}
              alt={displayName}
              className="rounded-lg border border-slate-800 shadow-2xl transition-transform duration-150"
              style={{
                maxHeight: zoom === 1 ? '76vh' : 'none',
                maxWidth: zoom === 1 ? '90vw' : 'none',
                transform: `scale(${zoom})`,
                transformOrigin: 'center center',
              }}
            />
          )}
        </div>

        {items.length > 1 && (
          <button
            type="button"
            onClick={next}
            aria-label="Próxima imagem"
            title="Próxima (→)"
            className="fixed right-3 top-1/2 z-10 -translate-y-1/2 rounded-full border border-slate-700 bg-slate-900/90 p-2.5 text-slate-100 shadow-lg hover:bg-slate-800 cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Footer Hints */}
      <div
        className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 bg-[#050505] px-4 py-2 text-[11px] text-slate-400"
      >
        <span>Use as setas ← / → para navegar · +/- para zoom · Esc para fechar</span>
        {items.length > 1 && (
          <div className="flex items-center gap-1 overflow-x-auto max-w-full py-0.5">
            {items.slice(0, 18).map((item, idx) => (
              <button
                key={item.id || item.url || idx}
                type="button"
                onClick={() => { setIndex(idx); setZoom(1); }}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === index
                    ? 'w-6 bg-sky-400'
                    : isBugEvidence(item)
                      ? 'w-2 bg-rose-400/70 hover:bg-rose-400'
                      : 'w-2 bg-slate-600 hover:bg-slate-400'
                }`}
                aria-label={`Ir para evidência ${idx + 1}`}
              />
            ))}
            {items.length > 18 && <span className="ml-1 font-mono">+{items.length - 18}</span>}
          </div>
        )}
      </div>
      </div>
    </TechnicalDialog>
  );
}
