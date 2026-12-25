import { useEffect, useRef, useState } from 'react';

/**
 * Viewport-gating hook powered by IntersectionObserver.
 * Keeps offscreen Shop preview cards completely static (zero rAF/CSS animation cost until visible).
 */
export function useInViewport<T extends Element = HTMLDivElement>(
  options?: { rootMargin?: string; threshold?: number }
): { ref: React.RefObject<T>; inView: boolean } {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState<boolean>(() => typeof IntersectionObserver === 'undefined');

  const rootMargin = options?.rootMargin ?? '120px 0px';
  const threshold = options?.threshold ?? 0.05;

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) {
          setInView(entry.isIntersecting);
        }
      },
      { rootMargin, threshold }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, [rootMargin, threshold]);

  return { ref, inView };
}
