import { useEffect } from 'react';
import { App } from '@capacitor/app';
import { platform } from '../platform/alerts';

/**
 * Android's Back button: closes the open dropdown or dialog first (as Escape does), then goes back a page,
 * and on the first page puts Daybook in the background instead of closing it.
 */
export function useBackButton() {
  useEffect(() => {
    if (platform !== 'android') return undefined;
    const handle = App.addListener('backButton', ({ canGoBack }) => {
      const dialogs = document.querySelectorAll('[role="dialog"], [data-popup]');
      const top = dialogs[dialogs.length - 1];
      if (top) top.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      else if (canGoBack) window.history.back();
      else App.minimizeApp();
    });
    return () => {
      handle.then((h) => h.remove());
    };
  }, []);
}
