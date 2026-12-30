/**
 * Tooltips in the app's own font: a `title` anywhere in the app shows as `.tooltip` instead of the system's box.
 * While the mouse is on an element its title is taken off, so the system doesn't show its own too, and put back after.
 */
const WAIT = 450;
const GAP = 6;

export function appTooltips() {
  let on = null; // the element under the mouse whose title is taken off
  let text = '';
  let timer = 0;
  let box = null;

  const hide = () => {
    clearTimeout(timer);
    box?.remove();
    box = null;
  };
  const show = () => {
    hide();
    if (!on?.isConnected || !text.trim()) return;
    box = document.createElement('div');
    box.className = 'tooltip';
    box.setAttribute('aria-hidden', 'true'); // screen readers have the title itself
    box.textContent = text;
    document.body.append(box);
    const at = on.getBoundingClientRect();
    const { width, height } = box.getBoundingClientRect();
    const below = at.bottom + GAP + height <= window.innerHeight - GAP;
    box.style.left = `${Math.max(GAP, Math.min(window.innerWidth - width - GAP, at.left + at.width / 2 - width / 2))}px`;
    box.style.top = `${Math.max(GAP, below ? at.bottom + GAP : at.top - height - GAP)}px`;
  };
  // The app may give the element another title while the mouse is on it ("Copied", say).
  const watch = new MutationObserver(() => {
    if (!on?.hasAttribute('title')) return;
    text = on.getAttribute('title');
    on.removeAttribute('title');
    if (box) show();
  });
  const leave = () => {
    hide();
    watch.disconnect();
    if (on && !on.hasAttribute('title')) on.setAttribute('title', text);
    on = null;
  };

  document.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'touch') return;
    const next = e.target.closest?.('[title]');
    if (on?.contains(e.target) && !(next && on.contains(next))) return;
    leave();
    if (!next?.getAttribute('title')) return;
    on = next;
    text = next.getAttribute('title');
    next.removeAttribute('title');
    watch.observe(next, { attributes: true, attributeFilter: ['title'] });
    timer = setTimeout(show, WAIT);
  });
  document.documentElement.addEventListener('pointerleave', leave);
  window.addEventListener('blur', leave);
  for (const type of ['pointerdown', 'keydown', 'wheel']) window.addEventListener(type, hide, { capture: true, passive: true });
  window.addEventListener('scroll', hide, true);
}
