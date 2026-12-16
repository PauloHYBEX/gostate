import { flushSync } from 'react-dom';
import type { NavigateFunction, NavigateOptions, To } from 'react-router-dom';

type DocumentWithTransition = Document & {
  startViewTransition?: (callback: () => void) => { finished: Promise<void> };
};

function focusMainHeadingIfSafe() {
  if (typeof document === 'undefined') return;
  if (document.querySelector('dialog[open], [role="dialog"]')) return;
  const heading = document.querySelector<HTMLElement>('main.app-main h1');
  if (!heading) return;
  if (!heading.hasAttribute('tabindex')) {
    heading.setAttribute('tabindex', '-1');
  }
  heading.focus({ preventScroll: true });
}

export function navigateWithTransition(
  navigate: NavigateFunction,
  to: To,
  options?: NavigateOptions
): void {
  if (typeof document === 'undefined') {
    navigate(to, options);
    return;
  }

  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
  const doc = document as DocumentWithTransition;

  if (reducedMotion || typeof doc.startViewTransition !== 'function') {
    navigate(to, options);
    requestAnimationFrame(focusMainHeadingIfSafe);
    return;
  }

  const mainEl = document.querySelector<HTMLElement>('main.app-main');
  if (mainEl) {
    mainEl.style.viewTransitionName = 'gostate-stage';
  }

  const transition = doc.startViewTransition(() => {
    flushSync(() => {
      navigate(to, options);
    });
  });

  transition.finished
    .catch(() => {})
    .finally(() => {
      if (mainEl) {
        mainEl.style.viewTransitionName = '';
      }
      focusMainHeadingIfSafe();
    });
}
