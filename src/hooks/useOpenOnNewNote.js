import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { newNotePath } from '../utils/notes';

const OPENED = 'daybook:opened';

/** Daybook opens on a new note. A refresh, or a link to another page, stays where it was. Runs before the first page shows. */
export function openOnNewNote() {
  const firstTime = !sessionStorage.getItem(OPENED);
  sessionStorage.setItem(OPENED, '1');
  if (firstTime && window.location.pathname === '/') window.history.replaceState(null, '', newNotePath());
}

/** The Windows app keeps running in the tray, so opening it again has to bring the new note up as well. */
export function useOpenOnNewNote() {
  const navigate = useNavigate();
  useEffect(
    () =>
      window.daybookDesktop?.onOpened?.(() => {
        // An open dialog may hold something unfinished, and a new note may be up already.
        if (document.querySelector('[role="dialog"]') || new URLSearchParams(window.location.search).has('new')) return;
        navigate(newNotePath());
      }),
    [navigate],
  );
}
