import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

/**
 * Resets scroll position of window, `<main>`, and any `[data-scroll-container]`
 * immediately on route `pathname` changes (fixes Footer links & page transitions).
 */
export function ScrollToTop() {
  const { pathname, hash } = useLocation();

  useEffect(() => {
    if (hash) {
      const target = document.getElementById(hash.slice(1));
      if (target) {
        target.scrollIntoView({ behavior: 'auto', block: 'start' });
        return;
      }
    }

    if (typeof window !== 'undefined') {
      window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
    }
    if (typeof document !== 'undefined') {
      document.documentElement.scrollTop = 0;
      document.body.scrollTop = 0;

      const mainEl = document.querySelector('main');
      if (mainEl && typeof mainEl.scrollTo === 'function') {
        mainEl.scrollTo({ top: 0, left: 0, behavior: 'auto' });
      }

      document.querySelectorAll<HTMLElement>('[data-scroll-container]').forEach((el) => {
        el.scrollTop = 0;
        el.scrollLeft = 0;
      });
    }
  }, [pathname, hash]);

  return null;
}
