import { useEffect, useRef, useState } from 'react';
import { Image as ImageIcon, Loader2 } from 'lucide-react';
import { api, API_BASE } from '../../lib/api';

const blobUrlCache = new Map<string, string>();

export function resolveApiUrl(url?: string | null): string {
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('http://') || url.startsWith('https://')) {
    return url;
  }
  return `${API_BASE}${url.startsWith('/') ? '' : '/'}${url}`;
}

function needsAuthFetch(url: string): boolean {
  if (!url) return false;
  if (url.startsWith('data:') || url.startsWith('blob:')) return false;
  if (url.includes('artifact_token=') || url.includes('media_token=')) return false;
  return url.startsWith(API_BASE) || url.startsWith('/api/');
}

export function useAuthMediaUrl(
  rawUrl?: string | null,
  enabled = true
): { src: string; loading: boolean; error: boolean } {
  const resolved = enabled ? resolveApiUrl(rawUrl) : '';
  const [src, setSrc] = useState<string>(() => {
    if (!resolved) return '';
    if (!needsAuthFetch(resolved)) return resolved;
    return blobUrlCache.get(resolved) || '';
  });
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(resolved && needsAuthFetch(resolved) && !blobUrlCache.has(resolved))
  );
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!resolved) {
      setSrc('');
      setLoading(false);
      setError(false);
      return;
    }
    if (!needsAuthFetch(resolved)) {
      setSrc(resolved);
      setLoading(false);
      setError(false);
      return;
    }
    const cached = blobUrlCache.get(resolved);
    if (cached) {
      setSrc(cached);
      setLoading(false);
      setError(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(false);

    const requestPath =
      API_BASE && resolved.startsWith(API_BASE) ? resolved.slice(API_BASE.length) : resolved;
    api
      .get<Blob>(requestPath, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        const objectUrl = URL.createObjectURL(res.data);
        if (blobUrlCache.size > 180) {
          const oldest = blobUrlCache.keys().next().value;
          if (oldest) {
            const oldUrl = blobUrlCache.get(oldest);
            if (oldUrl) URL.revokeObjectURL(oldUrl);
            blobUrlCache.delete(oldest);
          }
        }
        blobUrlCache.set(resolved, objectUrl);
        setSrc(objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [resolved]);

  return { src, loading, error };
}

export async function downloadAuthMedia(rawUrl: string, filename: string): Promise<void> {
  const resolved = resolveApiUrl(rawUrl);
  if (!resolved) return;
  if (!needsAuthFetch(resolved)) {
    const link = document.createElement('a');
    link.href = resolved;
    link.download = filename;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    link.click();
    return;
  }
  const requestPath =
    API_BASE && resolved.startsWith(API_BASE) ? resolved.slice(API_BASE.length) : resolved;
  const res = await api.get<Blob>(requestPath, { responseType: 'blob' });
  const objectUrl = URL.createObjectURL(res.data);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
}

export function AuthImage({
  src,
  alt,
  className = '',
  style,
  width = 640,
  height = 360,
  eager = false,
}: {
  src?: string | null;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
  width?: number;
  height?: number;
  eager?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [inView, setInView] = useState<boolean>(eager);

  useEffect(() => {
    if (eager || inView) return;
    const el = containerRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setInView(true);
          observer.disconnect();
        }
      },
      { rootMargin: '200px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [eager, inView]);

  const { src: resolvedSrc, loading, error } = useAuthMediaUrl(src, inView);

  if (!inView || loading) {
    return (
      <div
        ref={containerRef}
        className={`flex items-center justify-center bg-[var(--surface-2)] ${className}`}
        style={style}
      >
        <Loader2 className="w-5 h-5 animate-spin text-[var(--text-muted)]" aria-hidden="true" />
      </div>
    );
  }

  if (error || !resolvedSrc) {
    return (
      <div
        ref={containerRef}
        className={`flex flex-col items-center justify-center gap-1 bg-[var(--surface-2)] text-[var(--text-muted)] p-3 ${className}`}
        style={style}
      >
        <ImageIcon className="w-5 h-5 opacity-60" aria-hidden="true" />
        <span className="text-[11px] text-center truncate max-w-full">Imagem indisponível</span>
      </div>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={alt}
      width={width}
      height={height}
      className={className}
      style={style}
      loading="lazy"
      decoding="async"
    />
  );
}
