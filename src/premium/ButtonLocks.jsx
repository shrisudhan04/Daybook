import { useEffect, useRef, useState } from 'react';
import { Crown, GripVertical, Maximize2, Minimize2, MousePointerClick, Pause, Play, X } from 'lucide-react';
import { cx } from '../utils/cx';
import { useToast } from "../context/ToastContext";
import { adminLockButton } from "./premiumService";
import { openUpgrade, usePremium } from "./usePremium";

/*
 * Any button in Onedesk can need Premium. The admin picks them in the app (picking mode); each is kept as
 * "page::label", the page being the first part of the address and the label what the button says or is called.
 * For an account without Premium, a locked button shows a crown and opens the Premium pop-up instead.
 */

const CLICKABLE =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="radio"], [role="option"], [role="switch"], [role="checkbox"]';
// Never locked: what lets people pay, leave, close or reach the admin page.
const FREE_PLACES =
  ".upgrade, .pick-bar, .premium-lock, .announce, [data-premium-free]";
const FREE_LABELS = new Set([
  "Sign out",
  "Close",
  "Cancel",
  "Not now",
  "Get Premium",
  "Back",
  "OK",
  "Done",
]);
const FREE_PAGES = new Set(["admin", "settings"]);
const PICKING = "onedesk-picking-buttons";

const pageOf = () => window.location.pathname.split("/")[1] || "dashboard";

/** What a clickable says, as people see or hear it. */
function labelOf(el) {
  const text =
    el.getAttribute("aria-label") ||
    el.getAttribute("title") ||
    el.textContent ||
    "";
  return text.replace(/\s+/g, " ").trim().slice(0, 60);
}

/** The key of a clickable ("page::label"), or null when it can't be locked. */
export function buttonKey(el) {
  const page = pageOf();
  if (FREE_PAGES.has(page) || !/^[a-z-]+$/.test(page)) return null;
  if (el.closest(FREE_PLACES)) return null;
  const label = labelOf(el);
  if (!label || FREE_LABELS.has(label)) return null;
  // The side menu and the phone's bottom bar are on every page: their buttons count everywhere.
  return `${el.closest("nav, aside") ? "all" : page}::${label}`;
}

/** The clickable an event is on, if any. */
const clickableOf = (target) =>
  target instanceof Element ? target.closest(CLICKABLE) : null;

/** Shows "notes::Share" as "Notes › Share", and "all::Passwords" (the menu) as "Menu › Passwords". */
export const describeButton = (key) => {
  const [page, label] = key.split("::");
  if (page === "all") return `Menu › ${label}`;
  return `${page.charAt(0).toUpperCase()}${page
    .slice(1)
    .replace(/-/g, " ")} › ${label}`;
};

export function ButtonLocks() {
  const premium = usePremium();
  const toast = useToast();
  const [picking, setPicking] = useState(
    () => sessionStorage.getItem(PICKING) === "1"
  ); // only acts for the admin
  const [paused, setPaused] = useState(false);
  const [crowns, setCrowns] = useState([]);
  const locked = premium.lockedButtons || [];
  const enforce = !premium.premium && locked.length > 0;
  const choosing = premium.admin && picking && !paused;

  // Admin › Offers › Choose buttons in the app turns picking on.
  useEffect(() => {
    const start = () => {
      sessionStorage.setItem(PICKING, "1");
      setPaused(false);
      setPicking(true);
    };
    window.addEventListener("onedesk:pick-buttons", start);
    return () => window.removeEventListener("onedesk:pick-buttons", start);
  }, []);

  // Mark locked buttons (a crown for free accounts, a dashed outline while picking).
  useEffect(() => {
    if (!enforce && !(premium.admin && picking)) return undefined;
    const set = new Set(locked);
    let timer = 0;
    let frame = 0;
    let marked = [];
    // Crowns are drawn in a layer of their own over the page, at the top-right corner of each locked button that
    // can be seen (not scrolled away or under a pop-up), so no button's own look is touched.
    const place = () => {
      frame = 0;
      setCrowns(
        marked.flatMap((el) => {
          const r = el.getBoundingClientRect();
          if (!r.width || !r.height) return [];
          const x = Math.min(r.right - 4, r.left + r.width / 2 + 2);
          const at = document.elementFromPoint(
            Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1),
            Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1)
          );
          if (!at || !(el === at || el.contains(at))) return [];
          return [{ x: r.right > x ? r.right - 4 : x, y: r.top + 4 }];
        })
      );
    };
    const placeSoon = () => {
      if (!frame) frame = requestAnimationFrame(place);
    };
    const mark = () => {
      timer = 0;
      marked = [];
      document.querySelectorAll(CLICKABLE).forEach((el) => {
        const key = buttonKey(el);
        if (key && set.has(key)) {
          el.dataset.premiumLock = "";
          marked.push(el);
        } else if (el.dataset.premiumLock !== undefined)
          delete el.dataset.premiumLock;
      });
      place();
    };
    const soon = () => {
      if (!timer) timer = window.setTimeout(mark, 200);
    };
    mark();
    // Changes to the crowns themselves (or the bar) don't count, or they would keep setting each other off.
    const ours = (node) => (node instanceof Element ? node : node.parentElement)?.closest('.crown-layer, .pick-bar');
    const watch = new MutationObserver((records) => records.some((r) => !ours(r.target)) && soon());
    watch.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "style", "hidden"],
    });
    window.addEventListener("scroll", placeSoon, true);
    window.addEventListener("resize", placeSoon);
    window.addEventListener("popstate", soon);
    return () => {
      watch.disconnect();
      window.removeEventListener("scroll", placeSoon, true);
      window.removeEventListener("resize", placeSoon);
      window.removeEventListener("popstate", soon);
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
      setCrowns([]);
      document
        .querySelectorAll("[data-premium-lock]")
        .forEach((el) => delete el.dataset.premiumLock);
    };
  }, [enforce, picking, premium.admin, locked]);

  // A free account clicking a locked button gets the Premium pop-up instead.
  useEffect(() => {
    if (!enforce) return undefined;
    const set = new Set(locked);
    const stop = (e) => {
      const el = clickableOf(e.target);
      const key = el && buttonKey(el);
      if (!key || !set.has(key)) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type === "click") openUpgrade(`button:${key.split("::")[1]}`);
    };
    const kinds = [
      "pointerdown",
      "mousedown",
      "touchstart",
      "click",
      "dblclick",
      "contextmenu",
    ];
    kinds.forEach((k) =>
      document.addEventListener(k, stop, { capture: true, passive: false })
    );
    return () =>
      kinds.forEach((k) =>
        document.removeEventListener(k, stop, { capture: true })
      );
  }, [enforce, locked]);

  // Picking: a click locks or unlocks the button instead of doing what it does.
  useEffect(() => {
    if (!choosing) return undefined;
    document.body.classList.add("picking-buttons");
    const set = new Set(locked);
    const pick = async (e) => {
      if (e.target instanceof Element && e.target.closest(".pick-bar")) return;
      if (FREE_PAGES.has(pageOf())) return; // the Admin and Settings pages work as normal while picking
      const el = clickableOf(e.target);
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      if (e.type !== "click") return;
      const key = buttonKey(el);
      if (!key) {
        toast.push({
          tone: "info",
          message:
            "This one always stays free (it lets people pay, close, go back or sign out).",
        });
        return;
      }
      const lock = !set.has(key);
      try {
        await adminLockButton(key, lock);
        toast.success(
          `${describeButton(key)} ${
            lock ? "now needs Premium." : "is free again."
          }`
        );
      } catch (err) {
        toast.error(err.message);
      }
    };
    const kinds = [
      "pointerdown",
      "mousedown",
      "touchstart",
      "click",
      "dblclick",
      "contextmenu",
    ];
    kinds.forEach((k) =>
      document.addEventListener(k, pick, { capture: true, passive: false })
    );
    return () => {
      document.body.classList.remove("picking-buttons");
      kinds.forEach((k) =>
        document.removeEventListener(k, pick, { capture: true })
      );
    };
  }, [choosing, locked, toast]);

  const layer = crowns.length > 0 && (
    <div className="crown-layer" aria-hidden>
      {crowns.map((c, i) => (
        <span
          key={i}
          className="crown-layer__crown"
          style={{ left: c.x, top: c.y }}
        >
          <Crown size={9} strokeWidth={2.8} />
        </span>
      ))}
    </div>
  );
  if (!premium.admin || !picking) return layer || null;
  const stopPicking = () => {
    sessionStorage.removeItem(PICKING);
    setPicking(false);
  };
  return (
    <>
      {layer}
      <PickBar paused={paused} count={locked.length} onPause={() => setPaused((p) => !p)} onFinish={stopPicking} />
    </>
  );
}

const PLACE = 'onedesk-pick-bar-place';
const keepInside = ({ x, y }, el) => {
  const w = el?.offsetWidth || 300;
  const h = el?.offsetHeight || 56;
  const { clientWidth, clientHeight } = document.documentElement; // inside the scrollbar
  return { x: Math.min(Math.max(x, 8), clientWidth - w - 8), y: Math.min(Math.max(y, 8), clientHeight - h - 8) };
};

/** The picking bar: drag it anywhere by its empty parts, or fold it down to a small button. */
function PickBar({ paused, count, onPause, onFinish }) {
  const [place, setPlace] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(PLACE) || 'null');
    } catch {
      return null;
    }
  });
  const [small, setSmall] = useState(() => sessionStorage.getItem(`${PLACE}-small`) === '1');
  const [dragging, setDragging] = useState(false);
  const bar = useRef(null);

  // Stay on screen when the window gets smaller.
  useEffect(() => {
    if (!place) return undefined;
    const fit = () => setPlace((p) => p && keepInside(p, bar.current));
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [place]);

  const fold = (next) => {
    setSmall(next);
    sessionStorage.setItem(`${PLACE}-small`, next ? '1' : '0');
    // Keep it on screen once its size changes.
    requestAnimationFrame(() => setPlace((p) => p && keepInside(p, bar.current)));
  };

  const startDrag = (e) => {
    if (e.button !== 0 || e.target.closest('button:not(.pick-bar__grip)')) return;
    const r = bar.current.getBoundingClientRect();
    const dx = e.clientX - r.left;
    const dy = e.clientY - r.top;
    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    e.currentTarget.setPointerCapture(e.pointerId);
    const move = (ev) => {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return;
      moved = true;
      setDragging(true);
      setPlace(keepInside({ x: ev.clientX - dx, y: ev.clientY - dy }, bar.current));
    };
    const end = (ev) => {
      ev.currentTarget.removeEventListener('pointermove', move);
      ev.currentTarget.removeEventListener('pointerup', end);
      ev.currentTarget.removeEventListener('pointercancel', end);
      setDragging(false);
      setPlace((p) => {
        if (p) sessionStorage.setItem(PLACE, JSON.stringify(p));
        return p;
      });
      // A tap on the folded bar (no drag) opens it again.
      if (!moved && small) fold(false);
    };
    e.currentTarget.addEventListener('pointermove', move);
    e.currentTarget.addEventListener('pointerup', end);
    e.currentTarget.addEventListener('pointercancel', end);
  };

  // Arrow keys move it too, from the grip.
  const nudge = (e) => {
    const step = e.shiftKey ? 40 : 10;
    const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (!d) return;
    e.preventDefault();
    const r = bar.current.getBoundingClientRect();
    const next = keepInside({ x: r.left + d[0], y: r.top + d[1] }, bar.current);
    setPlace(next);
    sessionStorage.setItem(PLACE, JSON.stringify(next));
  };

  const style = place ? { left: place.x, top: place.y, bottom: 'auto', translate: 'none' } : undefined;
  return (
    <div
      ref={bar}
      className={cx('pick-bar', small && 'is-small', dragging && 'is-dragging', place && 'is-placed')}
      style={style}
      role="region"
      aria-label="Choosing Premium buttons"
      onPointerDown={startDrag}
    >
      <button type="button" className="pick-bar__grip" aria-label="Move this bar (or use the arrow keys)" title="Drag to move" onKeyDown={nudge}>
        <GripVertical size={16} aria-hidden />
      </button>
      <span className="pick-bar__icon">{paused ? <Pause size={16} aria-hidden /> : <MousePointerClick size={16} aria-hidden />}</span>
      {small ? (
        <span className="pick-bar__count">{count} locked</span>
      ) : (
        <>
          <p>
            {paused ? (
              'Paused: use Onedesk as normal to reach another page.'
            ) : (
              <>
                Click any button to make it need Premium <Crown size={13} aria-hidden /> or free again.
              </>
            )}
            <span className="hint"> {count} locked</span>
          </p>
          <button type="button" className="pick-bar__btn" onClick={onPause}>
            {paused ? <Play size={14} aria-hidden /> : <Pause size={14} aria-hidden />} {paused ? 'Pick' : 'Pause'}
          </button>
          <button type="button" className="pick-bar__btn pick-bar__btn--done" onClick={onFinish} aria-label="Stop choosing buttons">
            <X size={14} aria-hidden /> Finish
          </button>
        </>
      )}
      <button type="button" className="pick-bar__fold" onClick={() => fold(!small)} aria-label={small ? 'Open the bar' : 'Make the bar small'} title={small ? 'Open' : 'Make small'}>
        {small ? <Maximize2 size={14} aria-hidden /> : <Minimize2 size={14} aria-hidden />}
      </button>
    </div>
  );
}
