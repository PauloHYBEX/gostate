import { useEffect, useRef } from 'react';

interface Star {
  x: number;
  y: number;
  r: number;
  baseAlpha: number;
  phase: number;
  speed: number;
  tint: 'ink' | 'crimson' | 'amber';
}

export default function StarfieldBackdrop({ className = '' }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    let rafId = 0;
    let visible = true;
    let inViewport = true;
    let width = 0;
    let height = 0;
    let stars: Star[] = [];

    const buildStars = (w: number, h: number) => {
      const count = Math.min(110, Math.max(42, Math.floor((w * h) / 18000)));
      stars = Array.from({ length: count }, (_, idx) => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: idx % 11 === 0 ? 1.5 : idx % 3 === 0 ? 1.1 : 0.75,
        baseAlpha: 0.16 + Math.random() * 0.45,
        phase: Math.random() * Math.PI * 2,
        speed: 0.4 + Math.random() * 0.8,
        tint: idx % 19 === 0 ? 'crimson' : idx % 23 === 0 ? 'amber' : 'ink',
      }));
    };

    const resize = () => {
      const parent = canvas.parentElement;
      const w = parent ? parent.clientWidth : window.innerWidth;
      const h = parent ? parent.clientHeight : window.innerHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = w;
      height = h;
      canvas.width = Math.max(1, Math.floor(w * dpr));
      canvas.height = Math.max(1, Math.floor(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars(w, h);
    };

    const drawFrame = (timeSec: number) => {
      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      ctx.clearRect(0, 0, width, height);

      // Subtle architectural grid dots
      const step = 48;
      ctx.fillStyle = isLight ? 'rgba(9, 9, 11, 0.06)' : 'rgba(255, 255, 255, 0.04)';
      for (let gx = step; gx < width; gx += step) {
        for (let gy = step; gy < height; gy += step) {
          ctx.fillRect(gx, gy, 1, 1);
        }
      }

      for (const s of stars) {
        const pulse = reducedMotion ? 1 : 0.65 + 0.35 * Math.sin(timeSec * s.speed + s.phase);
        const alpha = s.baseAlpha * pulse * (isLight ? 0.55 : 1);
        if (s.tint === 'crimson') {
          ctx.fillStyle = isLight
            ? `rgba(185, 28, 28, ${alpha.toFixed(3)})`
            : `rgba(239, 68, 68, ${alpha.toFixed(3)})`;
        } else if (s.tint === 'amber') {
          ctx.fillStyle = isLight
            ? `rgba(146, 64, 14, ${alpha.toFixed(3)})`
            : `rgba(251, 191, 36, ${alpha.toFixed(3)})`;
        } else {
          ctx.fillStyle = isLight
            ? `rgba(9, 9, 11, ${(alpha * 0.45).toFixed(3)})`
            : `rgba(255, 255, 255, ${alpha.toFixed(3)})`;
        }
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const tick = (now: number) => {
      if (!visible || !inViewport) {
        rafId = 0;
        return;
      }
      drawFrame(now * 0.001);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(tick);
      }
    };

    const startOrRenderOnce = () => {
      if (rafId) cancelAnimationFrame(rafId);
      if (reducedMotion) {
        drawFrame(0);
      } else if (visible && inViewport) {
        rafId = requestAnimationFrame(tick);
      }
    };

    resize();
    startOrRenderOnce();

    const observer = new IntersectionObserver(
      (entries) => {
        inViewport = Boolean(entries[0]?.isIntersecting);
        if (inViewport) startOrRenderOnce();
      },
      { threshold: 0.05 }
    );
    observer.observe(canvas);

    const onVisibility = () => {
      visible = document.visibilityState === 'visible';
      if (visible) startOrRenderOnce();
    };
    const onResize = () => {
      resize();
      startOrRenderOnce();
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('resize', onResize);

    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('resize', onResize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 ${className}`}
    />
  );
}
