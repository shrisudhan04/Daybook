import { Link } from '@tiptap/extension-link';
import { openLink } from '../../platform/files';

/** Links in the text editors. What you type straight after a link isn't part of it. */
export const EditorLink = Link.extend({ inclusive: false }).configure({ openOnClick: false, autolink: true, defaultProtocol: 'https' });

/**
 * A click or tap on a link in a text you can edit opens it in the browser. To change it, select its words (hold them on
 * a phone) and use the Link button. These go in the editor's `handleDOMEvents`.
 */
export function openLinksOnClick(onError) {
  let touch = false;
  const linkOf = (e) => e.target.closest?.('a[href]');
  return {
    pointerdown: (view, e) => {
      touch = e.pointerType === 'touch';
      return false;
    },
    // A tap would put the cursor there first, and bring up the phone's keyboard.
    mousedown: (view, e) => {
      if (!touch || !linkOf(e)) return false;
      e.preventDefault();
      return true;
    },
    click: (view, e) => {
      const link = linkOf(e);
      if (!link || e.shiftKey || (!touch && !window.getSelection().isCollapsed)) return false;
      e.preventDefault();
      openLink(link.getAttribute('href')).catch(onError);
      return true;
    },
  };
}
