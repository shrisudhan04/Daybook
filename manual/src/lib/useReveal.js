import { useEffect } from 'react';

/** What rises into view as you scroll: cards, list rows, steps, FAQ and troubleshooting entries, home sections. */
const SELECTOR = ['.cards > *', '.list-card > li', '.steps > li', '.home-section', 'details.acc', '.gallery > *', '.dl'].join(',');

/**
 * Parts of the page below the window rise in the first time they scroll into view, each a little after the one
 * before. Content is never left hidden: what is on screen when the page opens is not touched, every scroll checks
 * positions itself (not only IntersectionObserver, which a hidden or background page may not run), and printing
 * shows everything. Runs again on every page (`key`); does nothing when the computer asks for less motion.
 */
export function useReveal(root, key) {
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const doc = document.documentElement;
    doc.classList.add('reveal-on');
    const waiting = new Set();
    const seen = new WeakSet();
    let observer = null;

    const show = (list) => {
      list.forEach((t, i) => {
        t.style.setProperty('--i', String(Math.min(i, 8)));
        t.classList.add('is-in');
        waiting.delete(t);
        observer?.unobserve(t);
      });
    };
    const check = () => {
      const bottom = window.innerHeight * 0.96;
      show([...waiting].filter((t) => t.getBoundingClientRect().top < bottom));
    };
    const showAll = () => show([...waiting]);

    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => show(entries.filter((e) => e.isIntersecting).map((e) => e.target)), {
        rootMargin: '0px 0px -4% 0px',
      });
    }

    const mark = () => {
      const fold = window.innerHeight;
      for (const t of el.querySelectorAll(SELECTOR)) {
        if (seen.has(t)) continue;
        seen.add(t);
        // Already on screen (or above it): leave it as it is.
        if (t.getBoundingClientRect().top < fold) continue;
        t.setAttribute('data-reveal', '');
        waiting.add(t);
        observer?.observe(t);
      }
    };
    mark();

    // A timer rather than an animation frame: frames don't run in a hidden page, timers do.
    let timer = 0;
    const onScroll = () => {
      if (timer) return;
      timer = window.setTimeout(() => {
        timer = 0;
        check();
      }, 60);
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    window.addEventListener('beforeprint', showAll);
    window.addEventListener('hashchange', check);
    // Lazy pages and opened sections add parts after the first paint.
    const watcher = new MutationObserver(mark);
    watcher.observe(el, { childList: true, subtree: true });
    return () => {
      observer?.disconnect();
      watcher.disconnect();
      window.clearTimeout(timer);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('beforeprint', showAll);
      window.removeEventListener('hashchange', check);
      showAll();
    };
  }, [root, key]);
}
