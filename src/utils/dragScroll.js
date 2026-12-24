/**
 * Dragging over the cells of a table, past its edge too, as in Excel: the table scrolls that way by itself, slowly just
 * past the edge and faster further away, and the drag reaches the cells that come into view. When the table can't scroll
 * any further, the page does.
 */
const NEAR = 28; // how close to the window's own edge counts as past it: the pointer can't always go further
const NEAR_PHONE = 90; // the bar at the bottom covers the edge there

/** Pixels a second, for a pointer `far` pixels past the edge. */
export const scrollSpeed = (far) => (far > 0 ? Math.min(600, 60 + far * 4) : 0);

/**
 * How far a point is past the edges of what shows of a table: [x, y], negative for left and up, 0 within it.
 * `view` is the part that shows { left, right, top, bottom }.
 */
export function pastEdge(x, y, view) {
  const past = (at, min, max) => (at < min ? at - min : at > max ? at - max : 0);
  return [past(x, view.left, view.right), past(y, view.top, view.bottom)];
}

function windowEdges() {
  const near = window.innerWidth <= 720 ? NEAR_PHONE : NEAR;
  return { left: NEAR, right: window.innerWidth - NEAR, top: near, bottom: window.innerHeight - near };
}

/** What shows of the table: inside its box, under its column names, and inside the window. */
function shownPart(box) {
  const r = box.getBoundingClientRect();
  const win = windowEdges();
  const head = box.querySelector('thead');
  const name = head?.querySelector('th');
  const under = name && getComputedStyle(name).position === 'sticky' ? name.getBoundingClientRect().bottom : r.top;
  return {
    left: Math.max(r.left, win.left),
    right: Math.min(r.left + box.clientWidth, win.right),
    top: Math.max(under, win.top),
    bottom: Math.min(r.top + box.clientHeight, win.bottom),
  };
}

const scrolls = (el, axis) => {
  const css = getComputedStyle(el);
  return /auto|scroll/.test(axis === 'x' ? css.overflowX : css.overflowY);
};

/** What scrolls, from the table outwards to the page. */
function scrollers(box, axis) {
  const list = [];
  for (let el = box; el && el !== document.body && el !== document.documentElement; el = el.parentElement) if (scrolls(el, axis)) list.push(el);
  list.push(document.scrollingElement);
  return list;
}

/** Scrolls `el` by `by` pixels; false when it is at its end already. */
function scrollOn(el, axis, by) {
  const key = axis === 'x' ? 'scrollLeft' : 'scrollTop';
  const before = el[key];
  el.scrollTo({ [axis === 'x' ? 'left' : 'top']: before + by, behavior: 'instant' });
  return el[key] !== before;
}

/** The cell a point stands for: the one under it, or the nearest one that shows when it is past the edge. */
function cellAt(box, x, y) {
  const cells = box.querySelectorAll('td[data-cell]');
  if (!cells.length) return null;
  const first = cells[0].getBoundingClientRect();
  const last = cells[cells.length - 1].getBoundingClientRect();
  const view = shownPart(box);
  const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
  const px = clamp(x, Math.max(view.left, first.left) + 2, Math.min(view.right, last.right) - 2);
  const py = clamp(y, Math.max(view.top, first.top) + 2, Math.min(view.bottom, last.bottom) - 2);
  // Something may lie over the edge (the phone's bar, a message): then the nearest cell beside it.
  for (const step of [0, 24, 48, 72, 96]) {
    const td = document.elementFromPoint(px, y > view.top ? py - step : py + step)?.closest?.('td[data-cell]');
    if (td && box.contains(td)) return td;
  }
  return null;
}

/**
 * Follows a drag that starts with the pointer event `e` in the table `box`: `onCell(row, column)` for each cell it
 * reaches, until the pointer is let go. Gives a function that ends it.
 */
export function followDrag(box, e, onCell) {
  const id = e.pointerId;
  const start = [e.clientX, e.clientY];
  let [x, y] = start;
  let moved = false; // a plain click near the edge scrolls nothing
  let frame = 0;
  let at = 0;
  const rest = { x: 0, y: 0 }; // parts of a pixel, kept for the next step

  const reach = () => {
    const td = cellAt(box, x, y);
    if (td) onCell(...td.dataset.cell.split(':').map(Number));
  };
  const tick = (now) => {
    const dt = Math.min(50, now - (at || now)) / 1000;
    at = now;
    const [px, py] = pastEdge(x, y, shownPart(box));
    let went = false;
    for (const [axis, far] of [['x', px], ['y', py]]) {
      if (!far) {
        rest[axis] = 0;
        continue;
      }
      rest[axis] += Math.sign(far) * scrollSpeed(Math.abs(far)) * dt;
      const by = Math.trunc(rest[axis]);
      if (!by) continue;
      rest[axis] -= by;
      for (const el of scrollers(box, axis)) {
        // The page only moves when the pointer is at the window's edge, not just past the table.
        if (el === document.scrollingElement && !pastEdge(x, y, windowEdges())[axis === 'x' ? 0 : 1]) break;
        if (scrollOn(el, axis, by)) {
          went = true;
          break;
        }
      }
    }
    if (went) reach();
    frame = requestAnimationFrame(tick);
  };
  const move = (ev) => {
    if (ev.pointerId !== id) return;
    x = ev.clientX;
    y = ev.clientY;
    if (!moved) {
      if (Math.abs(x - start[0]) < 4 && Math.abs(y - start[1]) < 4) return;
      moved = true;
      frame = requestAnimationFrame(tick);
    }
    reach();
  };
  const stop = (ev) => {
    if (ev?.pointerId !== undefined && ev.pointerId !== id) return;
    cancelAnimationFrame(frame);
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', stop);
    document.removeEventListener('pointercancel', stop);
    window.removeEventListener('blur', stop);
  };
  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', stop);
  document.addEventListener('pointercancel', stop);
  window.addEventListener('blur', stop);
  return stop;
}
