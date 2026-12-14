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

/**
 * What happened to the rows of a table between two maps of row id -> place: { added, glide }, or null when
 * the rows and their order are the same. Rows only glide for a small change, not when a filter was cleared too.
 */
export function rowChanges(before, after) {
  const was = [...before.keys()];
  const now = [...after.keys()];
  if (was.length === now.length && was.every((id, i) => id === now[i])) return null;
  const added = new Set(now.filter((id) => !before.has(id)));
  const gone = was.filter((id) => !after.has(id)).length;
  return { added, glide: added.size <= 1 && gone <= 1 };
}

/** The last open row of a table was just marked completed (not deleted). */
export const justCompletedTable = (before, after) =>
  after.total > 0 && before.total === after.total && before.done < before.total && after.done === after.total;
