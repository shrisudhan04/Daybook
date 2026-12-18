import { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, ChevronDown, FolderInput, FolderPlus, Inbox, Pencil, Pin, PinOff, Tag, Trash2 } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useToast } from '../context/ToastContext';
import { ActionsMenu } from '../components/ui/ActionsMenu';
import { Button } from '../components/ui/Button';
import { Modal } from '../components/ui/Modal';
import { Popup } from '../components/ui/Popup';
import { SectionBadge } from '../components/ui/misc';
import { addGroup, deleteGroup, GROUP_NAME_LIMIT, moveGroup, putInGroup, renameGroup, setPinned } from '../services/groupService';
import { cx } from '../utils/cx';

const pinnedFirst = (list) => [...list.filter((x) => x.pinned), ...list.filter((x) => !x.pinned)];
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
  const [dragging, setDragging] = useState(null); // item id
  const [over, setOver] = useState(undefined); // group id (null: Other) under the item being dragged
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
  const togglePin = (item) => run(setPinned(item.id, !item.pinned), item.pinned ? 'Unpinned.' : 'Pinned to the top of its category.');

  /** Props for a category's area (its header and list): items dropped here move into it. */
  const zone = (groupId) => ({
    className: cx('group-zone', dragging && over === groupId && 'is-over', dragging && 'is-dragging'),
    onDragOver: (e) => {
      if (!dragging) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (over !== groupId) setOver(groupId);
    },
    onDrop: (e) => {
      if (!dragging) return;
      e.preventDefault();
      const item = items.find((x) => x.id === dragging);
      setDragging(null);
      setOver(undefined);
      if (item) moveTo(item, groupId);
    },
  });

  /** Props for an item's <li>: drag it, right-click or hold it for its menu. */
  const item = (x) => ({
    className: cx('grouped-item', x.pinned && 'is-pinned', dragging === x.id && 'is-dragged'),
    draggable: true,
    onDragStart: (e) => {
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', x.title || '');
      setDragging(x.id);
    },
    onDragEnd: () => {
      setDragging(null);
      setOver(undefined);
    },
    onContextMenu: (e) => {
      e.preventDefault();
      setMenu({ item: x, x: e.clientX, y: e.clientY });
    },
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      hold.current.fired = false;
      const { clientX, clientY } = e;
      clearTimeout(hold.current.timer);
      hold.current.timer = setTimeout(() => {
        hold.current.fired = true;
        navigator.vibrate?.(15);
        setMenu({ item: x, x: clientX, y: clientY });
      }, 500);
    },
    onPointerUp: () => clearTimeout(hold.current.timer),
    onPointerCancel: () => clearTimeout(hold.current.timer),
    onPointerMove: () => clearTimeout(hold.current.timer),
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
          {x.pinned ? <PinOff size={15} aria-hidden /> : <Pin size={15} aria-hidden />}
          <span>{x.pinned ? 'Unpin' : 'Pin to the top'}</span>
        </button>
        <hr className="cell-menu__line" />
        <div className="cell-menu__title">
          <FolderInput size={12} aria-hidden /> Move to
        </div>
        {groups.map((g) => (
          <button key={g.id} type="button" role="menuitemradio" aria-checked={here === g.id} className="cell-menu__item" onClick={pick(() => onMove(x, g.id))}>
            <Tag size={15} aria-hidden />
            <span>{g.name}</span>
            {here === g.id && <Check size={14} className="cell-menu__keys" aria-hidden />}
          </button>
        ))}
        <button type="button" role="menuitemradio" aria-checked={here === null} className="cell-menu__item" onClick={pick(() => onMove(x, null))}>
          <Inbox size={15} aria-hidden />
          <span>Other</span>
          {here === null && <Check size={14} className="cell-menu__keys" aria-hidden />}
        </button>
        <hr className="cell-menu__line" />
        <button type="button" role="menuitem" className="cell-menu__item" onClick={pick(() => onNew(x))}>
          <FolderPlus size={15} aria-hidden />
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
        <section {...g.zone(null)}>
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
