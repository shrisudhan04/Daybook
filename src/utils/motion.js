/** True when the device asks for fewer animations. */
export const reducedMotion = () => Boolean(globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches);

/**
 * Runs `fn` once `ms` have passed, so an animation can finish first. If the app is put away
 * before then it runs at once, so nothing is lost. Returns a function that calls it off.
 */
export function afterAnimation(ms, fn) {
  let timer = null;
  const stop = () => {
    clearTimeout(timer);
    window.removeEventListener('pagehide', run);
    document.removeEventListener('visibilitychange', onHide);
  };
  function run() {
    stop();
    fn();
  }
  function onHide() {
    if (document.visibilityState === 'hidden') run();
  }
  timer = setTimeout(run, ms);
  window.addEventListener('pagehide', run);
  document.addEventListener('visibilitychange', onHide);
  return stop;
}

/** The last open task of the day was just finished (not deleted or moved away). */
export const justFinishedAll = (before, after) =>
  before.day === after.day && before.pending > 0 && after.pending === 0 && after.completed > before.completed;
