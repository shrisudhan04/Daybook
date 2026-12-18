import { useEffect } from 'react';

/** Sets the browser tab title and description for the page (search engines and shared links read them). */
export function useTitle(title, description) {
  useEffect(() => {
    document.title = title ? `${title} · Onedesk User Manual` : 'Onedesk User Manual';
    const meta = document.querySelector('meta[name="description"]');
    if (meta && description) meta.setAttribute('content', description);
  }, [title, description]);
}
