import { flushSync } from 'react-dom';

type DocumentWithTransition = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

export interface ViewTransitionOptions {
  transitionName?: string;
  targetSelector?: string;
  onFinish?: () => void;
}

export type NavigateTarget =
  | string
  | {
      pathname?: string;
      search?: string;
      hash?: string;
    };

export function focusMainHeadingIfSafe(): void {
  if (typeof document === 'undefined') return;
  if (document.querySelector('dialog[open], [role="dialog"]')) return;
  const heading = document.querySelector<HTMLElement>('main.app-main h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) {
    heading.setAttribute('tabindex', '-1');
  }
  heading.focus({ preventScroll: true });
}

export function runViewTransition(
  callback: () => void,
  options?: ViewTransitionOptions
): void {
  if (typeof document === 'undefined') {
    callback();
    return;
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);
  const doc = document as DocumentWithTransition;

  if (reducedMotion || typeof doc.startViewTransition !== 'function') {
    callback();
    if (options?.onFinish) {
      requestAnimationFrame(options.onFinish);
    }
    return;
  }

  const targetSelector = options?.targetSelector ?? 'main.app-main';
  const transitionName = options?.transitionName ?? 'gostate-stage';
  const mainEl = targetSelector ? document.querySelector<HTMLElement>(targetSelector) : null;
  if (mainEl) {
    mainEl.style.viewTransitionName = transitionName;
  }

  const transition = doc.startViewTransition(() => {
    flushSync(callback);
  });

  transition.finished
    .catch(() => undefined)
    .finally(() => {
      if (mainEl) {
        mainEl.style.viewTransitionName = '';
      }
      options?.onFinish?.();
    });
}

export function navigateWithTransition<TOptions = Record<string, unknown>>(
  navigate: (to: NavigateTarget, options?: TOptions) => void,
  to: NavigateTarget,
  options?: TOptions
): void {
  runViewTransition(() => navigate(to, options), {
    onFinish: focusMainHeadingIfSafe,
  });
}
