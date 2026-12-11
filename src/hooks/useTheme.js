import { useEffect } from 'react';

const media = () => window.matchMedia('(prefers-color-scheme: dark)');

export const resolveTheme = (theme) => (theme === 'system' ? (media().matches ? 'dark' : 'light') : theme);

/** Applies light, dark or the system theme to <html> and remembers it for the next first paint. */
export function useTheme(theme) {
  useEffect(() => {
    const mq = media();
    const apply = () => {
      const resolved = resolveTheme(theme);
      document.documentElement.dataset.theme = resolved;
      document.documentElement.style.colorScheme = resolved;
    };
    apply();
    try {
      localStorage.setItem('daybook-theme', theme);
    } catch {
      /* storage can be unavailable in private modes */
    }
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
}
