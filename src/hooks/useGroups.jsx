import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, FolderInput, FolderPlus, Inbox, Pencil, Pin, PinOff, Tag, Trash2 } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useToast } from '../context/ToastContext';
import { ActionsMenu } from '../components/ui/ActionsMenu';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Popup } from '../components/ui/Popup';
import { SectionBadge } from '../components/ui/misc';
import { addGroup, deleteGroup, GROUP_NAME_LIMIT, moveGroup, placeInGroup, putInGroup, renameGroup, setPinned } from '../services/groupService';
import { cx } from '../utils/cx';
import { MenuIcon } from '../components/ui/MenuIcon';

// Inside a category: pinned first, then the order you dragged them into (groupRank); items never placed keep the
// page's own order, ahead of the placed ones (so a new item shows at the top).
const ordered = (list) => {
  const placed = list.filter((x) => Number.isFinite(x.groupRank)).sort((a, b) => a.groupRank - b.groupRank);
  return [...list.filter((x) => !Number.isFinite(x.groupRank)), ...placed];
};
const pinnedFirst = (list) => {
  const all = ordered(list);
  return [...all.filter((x) => x.pinned), ...all.filter((x) => !x.pinned)];
};
const TONES = [1, 2, 3, 4];

/**
 * Categories and pins for one page's items (modules, the tables of a module, meetings).
 * Each category shows as a header like Meetings' "Upcoming": a small coloured badge and its name. Items are pinned to
 * the top of their category; they move between categories by dragging (computer) or from their menu (right-click,
 * or hold on a phone). `items` keep the order they come in, pinned first.
 */
export function useGroups(scope, items) {
  const { settings } = usePlanner();
  const toast = useToast();
  const groups = settings.groups?.[scope] || [];
  const known = new Set(groups.map((g) => g.id));
  const [drag, setDrag] = useState(null); // { id, title, x, y, over } while an item is dragged
  const dragging = drag?.id;
  const [menu, setMenu] = useState(null); // { item, x, y }
  const [ask, setAsk] = useState(null); // { kind: 'new' | 'rename', group?, item? }
  const [folded, setFolded] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(`groups-folded-${scope}`)) || {};
    } catch {
      return {};
    }
  });
  const hold = useRef({ timer: null, fired: false });
  const press = useRef(null); // the pressed item while the pointer is down

  const run = (promise, message) =>
    promise.then(
      () => message && toast.push({ message }),
      (err) => toast.error(err.message),
    );

  const sections = groups.map((group) => ({ group, items: pinnedFirst(items.filter((x) => x.groupId === group.id)) }));
  const rest = pinnedFirst(items.filter((x) => !known.has(x.groupId)));
  const toneOf = (group) => TONES[groups.indexOf(group) % TONES.length];

  const fold = (id) => {
    const next = { ...folded, [id]: !folded[id] };
    setFolded(next);
    localStorage.setItem(`groups-folded-${scope}`, JSON.stringify(next));
  };

  const moveTo = (item, groupId) => {
    if ((known.has(item.groupId) ? item.groupId : null) === (groupId || null)) return;
    const name = groupId ? groups.find((g) => g.id === groupId)?.name : 'Other';
    run(putInGroup(item.id, groupId), `Moved "${item.title || 'it'}" to ${name}.`);
  };
  /** Puts an item before or after another in a category (or last), in its category or moved from another. */
  const placeItem = (item, groupId, at) => {
    const list = (groupId ? sections.find((s) => s.group.id === groupId)?.items : rest) || [];
    const ids = list.map((x) => x.id).filter((id) => id !== item.id);
    let i = at ? ids.indexOf(at.id) + (at.after ? 1 : 0) : ids.length;
    if (i < 0) i = ids.length;
    ids.splice(i, 0, item.id);
    const before = list.map((x) => x.id);
    const sameGroup = (known.has(item.groupId) ? item.groupId : null) === (groupId || null);
    if (sameGroup && before.join() === ids.join()) return;
    const name = groupId ? groups.find((g) => g.id === groupId)?.name : 'Other';
    run(
      placeInGroup(item.id, groupId, ids, new Map(items.map((x) => [x.id, x]))),
      sameGroup ? null : `Moved "${item.title || 'it'}" to ${name}.`,
    );
  };
  const togglePin = (item) => run(setPinned(item.id, !item.pinned), item.pinned ? 'Unpinned.' : 'Pinned to the top of its category.');

  /** Props for a category's area (its header and list): an item let go over it moves into it. */
  const zone = (groupId, canOrder = true) => ({
    className: cx('group-zone', drag && drag.over === groupId && 'is-over', drag && 'is-dragging'),
    'data-group-zone': groupId ?? '',
    'data-group-order': canOrder ? '1' : '0',
  });

  // Dragging with the pointer (mouse, pen or finger), not the browser's drag and drop: that never starts on a phone
  // and is unreliable from a card that is a button. A mouse drags once it moves 6px; a finger holds first, and
  // letting go without moving opens the item's menu.
  const zoneAt = (x, y) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-group-zone]');
    return el ? el.getAttribute('data-group-zone') || null : undefined;
  };
  // Where in the category the item would go: before or after the item under the pointer (left/right half of a card
  // in a grid, top/bottom half of a row in a list). Null when the category keeps its own order or the pointer is
  // over no item (then it goes last).
  const placeAt = (x, y, selfId) => {
    const zoneEl = document.elementFromPoint(x, y)?.closest('[data-group-zone]');
    if (!zoneEl || zoneEl.getAttribute('data-group-order') !== '1') return null;
    const li = document.elementFromPoint(x, y)?.closest('[data-group-item]');
    if (!li || !zoneEl.contains(li)) return null;
    const id = li.getAttribute('data-group-item');
    if (id === selfId) return { id, after: false, self: true };
    const r = li.getBoundingClientRect();
    const wide = r.width > (li.parentElement?.getBoundingClientRect().width || r.width) * 0.7;
    return { id, after: wide ? y > r.top + r.height / 2 : x > r.left + r.width / 2, wide };
  };
  const startPress = (e, x) => {
    if (e.button !== 0 || e.target.closest('.group-pin, .module-card__tools, [data-popup]')) return;
    const touch = e.pointerType !== 'mouse';
    press.current = { item: x, x: e.clientX, y: e.clientY, touch, live: false, moved: false };
    hold.current.fired = false;
    clearTimeout(hold.current.timer);
    const begin = (px, py) => {
      press.current.live = true;
      setDrag({ id: x.id, title: x.title || 'Untitled', x: px, y: py, over: zoneAt(px, py) });
    };
    function end() {
      press.current = null;
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', cancel);
      document.removeEventListener('touchmove', noScroll);
    }
    function move(ev) {
      const p = press.current;
      if (!p) return;
      const far = Math.hypot(ev.clientX - p.x, ev.clientY - p.y) > 6;
      if (!p.live) {
        if (!far) return;
        if (p.touch) {
          clearTimeout(hold.current.timer); // moved before the hold ended: the page scrolls as usual
          end();
          return;
        }
        hold.current.fired = true;
        begin(ev.clientX, ev.clientY);
      }
      if (far) p.moved = true;
      setDrag((d) => d && { ...d, x: ev.clientX, y: ev.clientY, over: zoneAt(ev.clientX, ev.clientY), at: placeAt(ev.clientX, ev.clientY, d.id) });
    }
    function noScroll(ev) {
      if (press.current?.live && ev.cancelable) ev.preventDefault();
    }
    function up(ev) {
      const p = press.current;
      clearTimeout(hold.current.timer);
      end();
      if (!p?.live) return;
      setDrag(null);
      if (p.touch && !p.moved) {
        setMenu({ item: p.item, x: p.x, y: p.y });
        return;
      }
      const target = zoneAt(ev.clientX, ev.clientY);
      if (target === undefined) return;
      const at = placeAt(ev.clientX, ev.clientY, p.item.id);
      if (at?.self) return;
      const zoneEl = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-group-zone]');
      if (zoneEl?.getAttribute('data-group-order') !== '1') return moveTo(p.item, target);
      placeItem(p.item, target, at);
    }
    function cancel() {
      clearTimeout(hold.current.timer);
      end();
      setDrag(null);
    }
    if (touch) {
      hold.current.timer = setTimeout(() => {
        if (!press.current) return;
        hold.current.fired = true;
        navigator.vibrate?.(15);
        begin(press.current.x, press.current.y);
      }, 450);
    }
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', cancel);
    document.addEventListener('touchmove', noScroll, { passive: false });
  };

  /** Props for an item's <li>: drag it, right-click or hold it for its menu. */
  const item = (x) => ({
    className: cx(
      'grouped-item',
      x.pinned && 'is-pinned',
      dragging === x.id && 'is-dragged',
      drag?.at && !drag.at.self && drag.at.id === x.id && `is-drop-${drag.at.after ? 'after' : 'before'}${drag.at.wide ? '-row' : ''}`,
    ),
    'data-group-item': x.id,
    onPointerDown: (e) => startPress(e, x),
    onContextMenu: (e) => {
      e.preventDefault();
      if (e.nativeEvent.pointerType === 'touch' || press.current?.touch) return; // a held finger: its menu opens on letting go
      setMenu({ item: x, x: e.clientX, y: e.clientY });
    },
    onDragStart: (e) => e.preventDefault(), // no browser drag of the card's text or pictures
    onClickCapture: (e) => {
      if (!hold.current.fired) return;
      hold.current.fired = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  /** The pin in an item's corner: shown on hover, and always when it is pinned. */
  const pin = (x) => (
    <button
      type="button"
      className={cx('group-pin', x.pinned && 'is-on')}
      title={x.pinned ? 'Unpin' : 'Pin to the top'}
      aria-label={x.pinned ? `Unpin ${x.title || ''}` : `Pin ${x.title || ''}`}
      aria-pressed={!!x.pinned}
      onClick={(e) => {
        e.stopPropagation();
        togglePin(x);
      }}
    >
      <Pin size={13} aria-hidden />
    </button>
  );

  /** A category's header, like "Upcoming": badge, name, how many, and its … menu. `group` null is "Other". */
  const header = (group, count) => {
    const id = group?.id ?? 'other';
    return (
      <div className="group-head">
        <button type="button" className="task-group__label group-head__label" aria-expanded={!folded[id]} onClick={() => fold(id)}>
          <SectionBadge small icon={group ? Tag : Inbox} tone={group ? toneOf(group) : 4} />
          {group ? group.name : 'Other'}
          <span className="group-head__count">{count}</span>
          <ChevronDown size={14} aria-hidden className={cx('group-head__chev', folded[id] && 'is-folded')} />
        </button>
        {group && (
          <ActionsMenu
            label={`${group.name}: actions`}
            className="group-head__menu"
            items={[
              { icon: Pencil, label: 'Rename category', onClick: () => setAsk({ kind: 'rename', group }) },
              { icon: ArrowUp, label: 'Move up', disabled: groups.indexOf(group) === 0, onClick: () => run(moveGroup(scope, group.id, -1)) },
              { icon: ArrowDown, label: 'Move down', disabled: groups.indexOf(group) === groups.length - 1, onClick: () => run(moveGroup(scope, group.id, 1)) },
              '-',
              {
                icon: Trash2,
                label: 'Delete category',
                danger: true,
                onClick: () =>
                  run(
                    deleteGroup(scope, group.id, items.filter((x) => x.groupId === group.id).map((x) => x.id)),
                    `Deleted "${group.name}". What was in it is under Other.`,
                  ),
              },
            ]}
          />
        )}
      </div>
    );
  };

  const isFolded = (group) => !!folded[group?.id ?? 'other'];

  /** "New category", for the page's header or the end of the list. */
  const addButton = (
    <Button variant="ghost" size="sm" icon={FolderPlus} className="group-add" onClick={() => setAsk({ kind: 'new' })}>
      New category
    </Button>
  );

  const ui = (
    <>
      {drag && (
        <div className="group-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden>
          <FolderInput size={14} />
          <span className="group-ghost__title">{drag.title}</span>
          <span className="group-ghost__to">{drag.over === undefined ? 'Drop on a category' : drag.over ? groups.find((g) => g.id === drag.over)?.name : 'Other'}</span>
        </div>
      )}
      {menu && <ItemMenu menu={menu} groups={groups} onClose={() => setMenu(null)} onPin={togglePin} onMove={moveTo} onNew={(x) => setAsk({ kind: 'new', item: x })} />}
      {ask && (
        <NameDialog
          title={ask.kind === 'rename' ? 'Rename category' : 'New category'}
          initial={ask.group?.name || ''}
          onClose={() => setAsk(null)}
          onSave={async (name) => {
            if (ask.kind === 'rename') await renameGroup(scope, ask.group.id, name);
            else {
              const made = await addGroup(scope, name);
              if (ask.item) await putInGroup(ask.item.id, made.id);
            }
            setAsk(null);
          }}
        />
      )}
    </>
  );

  return { groups, sections, rest, has: groups.length > 0, zone, item, pin, header, isFolded, addButton, ui };
}

/** An item's menu: pin, and move to a category. */
function ItemMenu({ menu, groups, onClose, onPin, onMove, onNew }) {
  const anchor = useRef(null);
  const x = menu.item;
  const here = groups.some((g) => g.id === x.groupId) ? x.groupId : null;
  const pick = (fn) => () => {
    onClose();
    fn();
  };
  return (
    <>
      <span ref={anchor} className="cell-menu__anchor" style={{ left: menu.x, top: menu.y }} aria-hidden />
      <Popup anchor={anchor} onClose={onClose} className="cell-menu group-menu" role="menu">
        <button type="button" role="menuitem" className="cell-menu__item" onClick={pick(() => onPin(x))}>
          <MenuIcon icon={x.pinned ? PinOff : Pin} tone="pink" />
          <span>{x.pinned ? 'Unpin' : 'Pin to the top'}</span>
        </button>
        <hr className="cell-menu__line" />
        <div className="cell-menu__title">
          <FolderInput size={12} aria-hidden /> Move to
        </div>
        {groups.map((g) => (
          <button key={g.id} type="button" role="menuitemradio" aria-checked={here === g.id} className="cell-menu__item" onClick={pick(() => onMove(x, g.id))}>
            <MenuIcon icon={Tag} tone="blue" />
            <span>{g.name}</span>
            {here === g.id && <Check size={14} className="cell-menu__keys" aria-hidden />}
          </button>
        ))}
        <button type="button" role="menuitemradio" aria-checked={here === null} className="cell-menu__item" onClick={pick(() => onMove(x, null))}>
          <MenuIcon icon={Inbox} tone="grey" />
          <span>Other</span>
          {here === null && <Check size={14} className="cell-menu__keys" aria-hidden />}
        </button>
        <hr className="cell-menu__line" />
        <button type="button" role="menuitem" className="cell-menu__item" onClick={pick(() => onNew(x))}>
          <MenuIcon icon={FolderPlus} tone="green" />
          <span>New category…</span>
        </button>
      </Popup>
    </>
  );
}

function NameDialog({ title, initial, onSave, onClose }) {
  const [name, setName] = useState(initial);
  const [error, setError] = useState('');
  const save = () => onSave(name).catch((err) => setError(err.message));
  return (
    <Modal
      title={title}
      size="sm"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" onClick={save}>
            Save
          </Button>
        </>
      }
    >
      <label className="field">
        <span className="field__label">Name</span>
        <input
          className="input"
          value={name}
          maxLength={GROUP_NAME_LIMIT}
          autoFocus
          placeholder="For example: Exemption, Demotion, Personal"
          onChange={(e) => {
            setName(e.target.value);
            setError('');
          }}
          onKeyDown={(e) => e.key === 'Enter' && save()}
        />
        {error && <span className="field__error">{error}</span>}
      </label>
    </Modal>
  );
}

/**
 * The category sections of a page, cards or rows inside: each category with its header, then "Other" for the
 * rest (its header only once there are categories), then "New category". `render(item)` gives the item's <li>.
 */
export function GroupedLists({ g, render, listClass, emptyHint = 'Drag items here, or right-click one and choose Move to.', rest, restHeader = true }) {
  return (
    <div className="groups">
      {g.sections.map(({ group, items }) => (
        <section key={group.id} {...g.zone(group.id)}>
          {g.header(group, items.length)}
          {!g.isFolded(group) &&
            (items.length ? <ul className={listClass}>{items.map(render)}</ul> : <p className="group-empty">{emptyHint}</p>)}
        </section>
      ))}
      {(g.rest.length > 0 || g.has) && (
        <section {...g.zone(null, !rest)}>
          {g.has && restHeader && g.header(null, g.rest.length)}
          {!(g.has && restHeader && g.isFolded(null)) &&
            (rest ? rest(g.rest) : g.rest.length ? <ul className={listClass}>{g.rest.map(render)}</ul> : <p className="group-empty">{emptyHint}</p>)}
        </section>
      )}
      <div className="groups__foot">{g.addButton}</div>
      {g.ui}
    </div>
  );
}
