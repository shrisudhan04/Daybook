import { useEffect, useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowDownAZ, ArrowUpAZ,
  ArrowUpDown, Banknote, Baseline, BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Bold, ChevronDown,
  ChevronUp, ClipboardPaste, ImagePlus, Columns3, Copy, DecimalsArrowLeft, DecimalsArrowRight, Eraser, Eye, EyeOff, FileUp, FilterX, Grid3x3, Heading, Italic, Link2,
  ListFilter, Maximize2, Minimize2, PaintBucket, Paintbrush, PaintRoller, PanelLeft, PanelTop, Percent, Plus, Redo2, RemoveFormatting, Replace,
  Braces, Calculator, CalendarDays, Hash, Highlighter, Search, Sigma, Split, SquareFunction, Type,
  Scissors, Sheet, Sparkles, Square, Strikethrough, TableCellsMerge, TableCellsSplit, TableColumnsSplit, TableRowsSplit, Underline, Undo2, WrapText, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';
import { cx } from '../../utils/cx';
import {
  allHave, clearStyles, CURRENCIES, decimalsOf, DEFAULT_SIZE, FILL_COLORS, fillRows, FONT_FAMILY, FONTS, FORMATS, SIZES, styleCells, styleOf, TEXT_COLORS,
} from '../../utils/cellStyle';
import { addColumns, addRows } from '../../utils/tableEdits';
import { isSection, liveRows } from '../../utils/tables';
import { cellName, columnLetter, FUNCTION_HELP, isFormula, valueOfText } from '../../utils/formulas';
import { newRule, RULE_OPS, withRules } from '../../utils/highlightRules';
import { formulaInput, formulaPick } from './formulaInput';
import { ManageRules, RULE_MENU, RuleDialog } from './HighlightRules';
import { richEditing, useSelectedText } from './RichCellEditor';
import { lookOf, RUN_KEYS, runsOf } from '../../utils/textRuns';

const PHONE = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;

const TABS = [
  { id: 'start', label: 'Start', icon: Sparkles, tone: 'blue' },
  { id: 'insert', label: 'Insert', icon: Plus, tone: 'green' },
  { id: 'formulas', label: 'Formulas', icon: SquareFunction, tone: 'violet' },
  { id: 'data', label: 'Data', icon: ArrowUpDown, tone: 'orange' },
  { id: 'view', label: 'View', icon: Eye, tone: 'teal' },
];

/** How this device shows a table: zoom, frozen header / first column, gridlines. */
export function useTableLook(id) {
  const key = `table-look-${id}`;
  const [look, setLook] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  });
  const change = (patch) => {
    const next = { ...look, ...patch };
    setLook(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Kept until you leave the page.
    }
  };
  return [look, change];
}

const keep = (e) => e.preventDefault(); // a click on the ribbon leaves the keyboard with the table

/** A small square tool button. */
function Tool({ icon: Icon, label, on, disabled, onClick, children, wide }) {
  return (
    <button
      type="button"
      className={cx('rb-tool', on && 'is-on', wide && 'rb-tool--wide')}
      title={label}
      aria-label={label}
      aria-pressed={on === undefined ? undefined : !!on}
      disabled={disabled}
      onMouseDown={keep}
      onClick={onClick}
    >
      {Icon && <Icon size={16} aria-hidden />}
      {children}
    </button>
  );
}

/** A big coloured tile with its name under it; spans both rows of a group. */
function Tile({ icon: Icon, label, tone, disabled, onClick, btnRef, on }) {
  return (
    <button ref={btnRef} type="button" className={cx('rb-tile', on && 'is-on')} disabled={disabled} onMouseDown={keep} onClick={onClick}>
      <span className={`rb-tile__icon tone--${tone}`}>
        <Icon size={18} aria-hidden />
      </span>
      <span className="rb-tile__label">{label}</span>
    </button>
  );
}

function Group({ name, children }) {
  return (
    <div className="rb-group" role="group" aria-label={name}>
      <div className="rb-group__body">{children}</div>
      <span className="rb-group__name">{name}</span>
    </div>
  );
}

const Stack = ({ children }) => <div className="rb-stack">{children}</div>;
const Line = ({ children }) => <div className="rb-line">{children}</div>;

/** A tool that opens a palette of colours; the bar under its icon shows the colour of the active cell. */
/** `tint` colours the icon itself too, for colours strong enough to read. */
function ColorTool({ icon: Icon, label, colors, value, disabled, onPick, tile, tone, tint }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const swatch = value ? colors[value] : null;
  return (
    <>
      {tile ? (
        <Tile btnRef={ref} icon={Icon} label={label} tone={tone} disabled={disabled} onClick={() => setOpen(!open)} />
      ) : (
        <button ref={ref} type="button" className="rb-tool rb-tool--color" title={label} aria-label={label} disabled={disabled} onMouseDown={keep} onClick={() => setOpen(!open)}>
          <Icon size={16} aria-hidden style={tint && swatch ? { color: swatch } : undefined} />
          <span className={cx('rb-swatch', !swatch && 'is-none')} style={{ background: swatch || 'var(--text-3)' }} />
        </button>
      )}
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="rb-palette" role="menu">
          <div className="rb-palette__grid">
            {Object.entries(colors).map(([name, css]) => (
              <button
                key={name}
                type="button"
                role="menuitem"
                className={cx('rb-palette__chip', value === name && 'is-on')}
                style={{ background: css }}
                title={name}
                aria-label={name}
                onClick={() => {
                  setOpen(false);
                  onPick(name);
                }}
              />
            ))}
          </div>
          <button
            type="button"
            role="menuitem"
            className="rb-palette__none"
            onClick={() => {
              setOpen(false);
              onPick(null);
            }}
          >
            No colour
          </button>
        </Popup>
      )}
    </>
  );
}

/** A tool with a short menu of choices. */
function MenuTool({ icon, label, items, disabled }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const Icon = icon;
  return (
    <>
      <button ref={ref} type="button" className="rb-tool" title={label} aria-label={label} disabled={disabled} onMouseDown={keep} onClick={() => setOpen(!open)}>
        <Icon size={16} aria-hidden />
      </button>
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list" role="menu">
          {items.map((x) => (
            <button
              key={x.label}
              type="button"
              role="menuitem"
              className="option"
              onClick={() => {
                setOpen(false);
                x.onClick();
              }}
            >
              <span className="option__label">{x.label}</span>
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

/** A tool with an icon and its name, for the Insert, Data and View tabs. */
function Labeled({ icon: Icon, label, on, disabled, onClick }) {
  return (
    <button type="button" className={cx('rb-labeled', on && 'is-on')} aria-pressed={on === undefined ? undefined : !!on} disabled={disabled} onMouseDown={keep} onClick={onClick}>
      <Icon size={16} aria-hidden />
      <span>{label}</span>
    </button>
  );
}

/** A tool with an icon and its name that opens a list (the Formulas tab's function groups). */
function LabeledMenu({ icon: Icon, label, items, disabled }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button ref={ref} type="button" className="rb-labeled" disabled={disabled} onMouseDown={keep} onClick={() => setOpen(!open)}>
        <Icon size={16} aria-hidden />
        <span>{label}</span>
        <ChevronDown size={12} aria-hidden className="rb-labeled__more" />
      </button>
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list fn-menu" role="menu">
          {items.map((x) => (
            <button
              key={x.label}
              type="button"
              role="menuitem"
              className="option fn-menu__item"
              onMouseDown={keep}
              onClick={() => {
                setOpen(false);
                x.onClick();
              }}
            >
              <span className="option__label">{x.label}</span>
              {x.hint && <span className="fn-menu__hint">{x.hint}</span>}
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

/** A big tile that opens a list. */
function MenuTile({ icon, label, tone, items, disabled }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tile btnRef={ref} icon={icon} label={label} tone={tone} disabled={disabled} onClick={() => setOpen(!open)} />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list fn-menu" role="menu">
          {items.map((x) => (
            <button
              key={x.label}
              type="button"
              role="menuitem"
              className="option fn-menu__item"
              onMouseDown={keep}
              onClick={() => {
                setOpen(false);
                x.onClick();
              }}
            >
              <span className="option__label">{x.label}</span>
              {x.hint && <span className="fn-menu__hint">{x.hint}</span>}
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

/** Highlight rules (Excel's conditional formatting): the menu of conditions, the rule dialog and the list of rules. */
/** Which columns show: one eye per column, as Excel's Hide and Unhide. */
function ShowColumnsTile({ table, hidden, onHide, onShow }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <Tile btnRef={ref} icon={Eye} label={hidden.size ? `${hidden.size} hidden` : 'Show columns'} tone="teal" on={hidden.size > 0} onClick={() => setOpen(!open)} />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list rules-menu cols-menu" role="menu">
          <div className="rules-menu__title">Columns to show</div>
          {table.columns.map((c) => {
            const on = !hidden.has(c.id);
            const Icon = on ? Eye : EyeOff;
            return (
              <button key={c.id} type="button" role="menuitemcheckbox" aria-checked={on} className="option cols-menu__item" onClick={() => (on ? onHide([c.id]) : onShow([c.id]))}>
                <Icon size={15} aria-hidden className="cols-menu__eye" />
                <span className="option__label">{c.name.trim() || 'Untitled column'}</span>
              </button>
            );
          })}
          <hr className="rules-menu__line" />
          <button type="button" role="menuitem" className="option" disabled={!hidden.size} onClick={() => onShow()}>
            <span className="option__label">Show all columns</span>
          </button>
        </Popup>
      )}
    </>
  );
}

function RulesTile({ table, pick, cols }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [managing, setManaging] = useState(false);
  const rules = table.rules || [];
  const firstCol = cols[0] || table.columns[0]?.id;
  const save = (list, message) => pick.perform((t, now) => withRules(t, list, now), message);
  const start = (op) => {
    setOpen(false);
    setEditing(newRule({ cols: [firstCol], op, a: RULE_OPS[op].count ? '10' : '' }));
  };
  const here = rules.filter((r) => r.cols.some((c) => cols.includes(c)));
  const colName = table.columns.find((c) => c.id === cols[0])?.name;
  return (
    <>
      <Tile btnRef={ref} icon={Highlighter} label="Highlight rules" tone="orange" on={rules.length > 0} onClick={() => setOpen(!open)} />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list rules-menu" role="menu">
          <div className="rules-menu__title">Colour the cells that are…</div>
          {RULE_MENU.map((group, gi) => (
            <div key={gi} className="rules-menu__group">
              {gi > 0 && <hr className="rules-menu__line" />}
              {group.map((op) => (
                <button key={op} type="button" role="menuitem" className="option" onClick={() => start(op)}>
                  <span className="option__label">
                    {RULE_OPS[op].label.replace('…', '')}
                    {RULE_OPS[op].args ? '…' : ''}
                  </span>
                </button>
              ))}
            </div>
          ))}
          <hr className="rules-menu__line" />
          <button
            type="button"
            role="menuitem"
            className="option"
            onClick={() => {
              setOpen(false);
              setManaging(true);
            }}
          >
            <span className="option__label">Manage rules…{rules.length ? ` (${rules.length})` : ''}</span>
          </button>
          {here.length > 0 && (
            <button
              type="button"
              role="menuitem"
              className="option"
              onClick={() => {
                setOpen(false);
                save(
                  rules.filter((r) => !here.includes(r)),
                  'Rules cleared from the column. Ctrl+Z brings them back.',
                );
              }}
            >
              <span className="option__label">Clear rules from {cols.length > 1 ? 'these columns' : `"${colName}"`}</span>
            </button>
          )}
          {rules.length > 0 && (
            <button
              type="button"
              role="menuitem"
              className="option"
              onClick={() => {
                setOpen(false);
                save([], 'All highlight rules cleared. Ctrl+Z brings them back.');
              }}
            >
              <span className="option__label">Clear all rules</span>
            </button>
          )}
        </Popup>
      )}
      {editing && (
        <RuleDialog
          table={table}
          rule={editing}
          onClose={() => setEditing(null)}
          onSave={(r) => {
            const known = rules.some((x) => x.id === r.id);
            save(known ? rules.map((x) => (x.id === r.id ? r : x)) : [...rules, r], known ? 'Rule saved.' : 'Rule added. Manage rules changes or removes it.');
            setEditing(null);
          }}
        />
      )}
      {managing && !editing && (
        <ManageRules
          table={table}
          onChange={(list) => save(list)}
          onEdit={(r) => setEditing(r)}
          onNew={() => setEditing(newRule({ cols: [firstCol] }))}
          onClose={() => setManaging(false)}
        />
      )}
    </>
  );
}

const AUTO = [
  ['SUM', 'Sum'],
  ['AVERAGE', 'Average'],
  ['COUNT', 'Count numbers'],
  ['MAX', 'Max'],
  ['MIN', 'Min'],
];
const putCell = (t, rowId, colId, value, now) => ({
  ...t,
  rows: t.rows.map((r) => (r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: value }, updatedAt: now } : r)),
});

/**
 * Excel's ribbon for a Onedesk table: Start (clipboard, font, alignment, numbers, row colour), Insert, Data and View.
 * `pick` is the table's selection (useTableSelection); everything here changes the table through it, so Ctrl+Z undoes it.
 */
export function TableRibbon({ entry, pick, rows, look, onLook, sorted, onSort, filtered, onClearFilters, onFilter, onFind, onColumns, onImport, onReplace, onLink, onHeading, onSheet, full, onFull, hidden = new Set(), onHideCols, onShowCols, freezeTo = -1 }) {
  const { table } = entry;
  const [tab, setTab] = useState(() => localStorage.getItem('ribbon-tab') || 'start');
  // Folded or open is kept apart for phones, where the ribbon starts folded so the table has the room.
  const foldKey = PHONE() ? 'ribbon-folded-phone' : 'ribbon-folded';
  const [folded, setFolded] = useState(() => (localStorage.getItem(foldKey) ?? (PHONE() ? '1' : '0')) === '1');
  const fold = (v) => {
    setFolded(v);
    localStorage.setItem(foldKey, v ? '1' : '0');
  };
  const choose = (id) => {
    setTab(id);
    localStorage.setItem('ribbon-tab', id);
    if (folded) fold(false);
  };

  const sel = pick.picked;
  const none = !sel;
  const activeRow = pick.active ? rows[pick.active[0]] : null;
  const activeCol = pick.active ? table.columns[pick.active[1]] : null;
  const style = activeRow && activeCol ? styleOf(activeRow, activeCol.id) : {};
  const text = activeRow && activeCol && !isSection(activeRow) ? String(activeRow.cells[activeCol.id] ?? '') : '';
  const has = (key, value = true) => !!sel && allHave(table, sel, key, value);
  // What the buttons show: the words selected in the open cell, or all the text of the selected cell.
  const words = useSelectedText();
  const shows = words ? lookOf(words.spans, words.length, words.from, words.to, style) : lookOf(activeRow && activeCol ? runsOf(activeRow, activeCol.id, text) || [] : [], text.length, 0, text.length, style);
  const noText = none && !(words && words.to > words.from); // selected words can be styled whatever the table has selected
  const isOn = (key) => (words ? !!shows[key] : has(key) || !!shows[key]);

  // While a cell is being typed in with part of its text selected, these style only that part.
  const runOnly = (keys) => keys.every((k) => RUN_KEYS.includes(k)) && richEditing.current?.hasRange();
  const set = (patch) => {
    if (runOnly(Object.keys(patch))) return richEditing.current.apply(patch);
    return sel && pick.perform((t, now) => styleCells(t, sel, patch, now));
  };
  const toggle = (key) => {
    if (runOnly([key])) return richEditing.current.toggle(key);
    return set({ [key]: has(key) ? null : true });
  };
  const align = (key, value) => set({ [key]: style[key] === value ? null : value });

  // Formulas tab
  const canFormula = !!activeRow && !!activeCol && !isSection(activeRow) && (activeCol.type === 'text' || activeCol.type === 'number');
  const insertFn = (fn) => formulaInput.current?.start(`=${fn}(`);
  const fnItems = (group) =>
    Object.entries(FUNCTION_HELP)
      .filter(([, h]) => h[0] === group)
      .map(([fn, [, syntax, what]]) => ({ label: syntax, hint: what, onClick: () => insertFn(fn) }));
  const usable = (colId) => ['text', 'number'].includes(table.columns.find((c) => c.id === colId)?.type);
  const letterOf = (colId) => columnLetter(table.columns.findIndex((c) => c.id === colId));
  /** AutoSum: one cell → over the numbers just above it; several → under each selected column. */
  const autoSum = (fn) => {
    if (!sel || !activeCol) return;
    const live = liveRows(table);
    const at = new Map(live.map((r, i) => [r.id, i]));
    if (!(sel.rows.length > 1 || sel.cols.length > 1)) {
      if (!canFormula) return;
      const r = at.get(activeRow.id);
      let top = r;
      while (top > 0) {
        const above = live[top - 1];
        const v = isSection(above) ? null : above.cells?.[activeCol.id];
        if (!(isFormula(v) || typeof valueOfText(v) === 'number')) break;
        top -= 1;
      }
      if (top === r) return insertFn(fn);
      const L = letterOf(activeCol.id);
      pick.perform((t, now) => putCell(t, activeRow.id, activeCol.id, `=${fn}(${L}${top + 1}:${L}${r})`, now), `${fn} added. Its formula is in the fx bar.`);
      return;
    }
    const spots = sel.rows.map((id) => at.get(id)).filter((i) => i !== undefined);
    const first = Math.min(...spots);
    const last = Math.max(...spots);
    const cols = sel.cols.filter(usable);
    if (!cols.length) return;
    pick.perform((t, now) => {
      let next = t;
      let target = live[last + 1];
      if (!target || isSection(target)) {
        const added = addRows(next, live[last].id, 1, now);
        next = added.table;
        target = { id: added.ids[0] };
      }
      for (const c of cols) next = putCell(next, target.id, c, `=${fn}(${letterOf(c)}${first + 1}:${letterOf(c)}${last + 1})`, now);
      return next;
    }, `${fn} added under the selection.`);
  };

  const insertRows = (below) =>
    sel &&
    pick.perform((t, now) => {
      const at = below ? sel.rows[sel.rows.length - 1] : rows[rows.findIndex((r) => r.id === sel.rows[0]) - 1]?.id ?? null;
      return addRows(t, at, sel.rows.length, now).table;
    });
  const insertCols = (right) =>
    sel &&
    pick.perform((t, now) => {
      const first = t.columns.findIndex((c) => c.id === sel.cols[0]);
      return addColumns(t, right ? first + sel.cols.length : first, sel.cols.length, now).table;
    });

  const zoom = look.zoom || 100;
  const setZoom = (z) => onLook({ zoom: Math.max(50, Math.min(200, z)) });

  return (
    <div className={cx('ribbon', folded && 'is-folded')} data-keeps-selection>
      <div className="ribbon__tabs" role="tablist" aria-label="Table tools">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={!folded && tab === t.id}
            className={cx('ribbon__tab', !folded && tab === t.id && 'is-on')}
            onMouseDown={keep}
            onClick={() => (tab === t.id && !folded ? fold(true) : choose(t.id))}
          >
            <span className={`ribbon__tab-icon tone--${t.tone}`}>
              <t.icon size={12} strokeWidth={2.5} aria-hidden />
            </span>
            {t.label}
          </button>
        ))}
        <span className="ribbon__spacer" />
        <button type="button" className="ribbon__fold" onMouseDown={keep} onClick={() => fold(!folded)} aria-expanded={!folded}>
          {folded ? <ChevronDown size={14} aria-hidden /> : <ChevronUp size={14} aria-hidden />}
          <span className="ribbon__fold-label">{folded ? 'Show tools' : 'Fold'}</span>
        </button>
      </div>

      {!folded && (
        <div className="ribbon__body" role="tabpanel">
          {tab === 'start' && (
            <>
              <Group name="Clipboard">
                <Tile icon={ClipboardPaste} label="Paste" tone="blue" disabled={none} onClick={() => pick.paste()} />
                <Stack>
                  <Line>
                    <Tool icon={Undo2} label="Undo (Ctrl+Z)" onClick={() => pick.undo()} />
                    <Tool icon={Redo2} label="Redo (Ctrl+Y)" onClick={() => pick.undo(true)} />
                    <Tool icon={Paintbrush} label="Format painter: copy this cell's look to the next cells you select" on={pick.painting} disabled={none && !pick.painting} onClick={() => pick.startPainting(pick.painting ? null : style)} />
                  </Line>
                  <Line>
                    <Tool icon={Scissors} label="Cut (Ctrl+X)" disabled={none} onClick={() => pick.copy(true)} />
                    <Tool icon={Copy} label="Copy (Ctrl+C)" disabled={none} onClick={() => pick.copy()} />
                    <Tool icon={Eraser} label="Clear contents (Del)" disabled={none} onClick={() => pick.clearCells()} />
                  </Line>
                </Stack>
              </Group>

              <Group name="Font">
                <Stack>
                  <Line>
                    <Select
                      className="rb-select rb-select--font"
                      aria-label="Font"
                      value={style.font || ''}
                      options={Object.entries(FONTS).map(([value, label]) => ({ value, label, font: FONT_FAMILY[value] }))}
                      onChange={(v) => {
                        set({ font: v || null });
                        pick.focusGrid();
                      }}
                      disabled={none}
                    />
                    <Select
                      className="rb-select rb-select--size"
                      aria-label="Font size"
                      value={String(style.size || DEFAULT_SIZE)}
                      options={SIZES.map((n) => ({ value: String(n), label: String(n) }))}
                      onChange={(v) => {
                        set({ size: Number(v) === DEFAULT_SIZE ? null : Number(v) });
                        pick.focusGrid();
                      }}
                      disabled={none}
                    />
                  </Line>
                  <Line>
                    <Tool icon={Bold} label="Bold (Ctrl+B)" on={isOn('b')} disabled={noText} onClick={() => toggle('b')} />
                    <Tool icon={Italic} label="Italic (Ctrl+I)" on={isOn('i')} disabled={noText} onClick={() => toggle('i')} />
                    <Tool icon={Underline} label="Underline (Ctrl+U)" on={isOn('u')} disabled={noText} onClick={() => toggle('u')} />
                    <Tool icon={Strikethrough} label="Strikethrough" on={isOn('s')} disabled={noText} onClick={() => toggle('s')} />
                    <ColorTool icon={Baseline} label="Font colour" colors={TEXT_COLORS} tint value={shows.color} disabled={noText} onPick={(v) => set({ color: v })} />
                    <ColorTool icon={PaintBucket} label="Highlight (fill colour)" colors={FILL_COLORS} value={shows.fill} disabled={noText} onPick={(v) => set({ fill: v })} />
                  </Line>
                </Stack>
              </Group>

              <Group name="Align">
                <Stack>
                  <Line>
                    <Tool icon={AlignLeft} label="Align left" on={style.align === 'left'} disabled={none} onClick={() => align('align', 'left')} />
                    <Tool icon={AlignCenter} label="Centre" on={style.align === 'center'} disabled={none} onClick={() => align('align', 'center')} />
                    <Tool icon={AlignRight} label="Align right" on={style.align === 'right'} disabled={none} onClick={() => align('align', 'right')} />
                    <Tool icon={WrapText} label="Keep on one line (no wrapping)" on={style.wrap === 'clip'} disabled={none} onClick={() => align('wrap', 'clip')} />
                  </Line>
                  <Line>
                    <Tool icon={AlignVerticalJustifyStart} label="Top" on={style.valign === 'top'} disabled={none} onClick={() => align('valign', 'top')} />
                    <Tool icon={AlignVerticalJustifyCenter} label="Middle" on={style.valign === 'middle'} disabled={none} onClick={() => align('valign', 'middle')} />
                    <Tool icon={AlignVerticalJustifyEnd} label="Bottom" on={style.valign === 'bottom'} disabled={none} onClick={() => align('valign', 'bottom')} />
                    <Tool icon={Square} label="Border around the cells" on={has('border')} disabled={none} onClick={() => toggle('border')} />
                    <Tool icon={pick.merged ? TableCellsSplit : TableCellsMerge} label={pick.merged ? 'Unmerge cells' : 'Merge cells'} on={pick.merged} disabled={!pick.merged && !(pick.picked && pick.picked.rows.length * pick.picked.cols.length > 1)} onClick={() => (pick.merged ? pick.unmerge() : pick.merge())} />
                  </Line>
                </Stack>
              </Group>

              <Group name="Number">
                <Stack>
                  <Line>
                    <Select
                      className="rb-select rb-select--format"
                      aria-label="Number format"
                      value={style.fmt || ''}
                      options={Object.entries(FORMATS).map(([value, label]) => ({ value, label }))}
                      onChange={(v) => {
                        set({ fmt: v || null });
                        pick.focusGrid();
                      }}
                      disabled={none}
                    />
                  </Line>
                  <Line>
                    <Tool icon={Percent} label="Percent" on={style.fmt === 'percent'} disabled={none} onClick={() => set({ fmt: style.fmt === 'percent' ? null : 'percent' })} />
                    <MenuTool
                      icon={Banknote}
                      label="Currency"
                      disabled={none}
                      items={CURRENCIES.map((cur) => ({ label: cur, onClick: () => set({ fmt: 'currency', cur }) }))}
                    />
                    <Tool icon={DecimalsArrowLeft} label="Fewer decimals" disabled={none} onClick={() => set({ dp: Math.max(0, decimalsOf(text, style) - 1) })} />
                    <Tool icon={DecimalsArrowRight} label="More decimals" disabled={none} onClick={() => set({ dp: Math.min(10, decimalsOf(text, style) + 1) })} />
                  </Line>
                </Stack>
              </Group>

              <Group name="Styles">
                <ColorTool tile icon={PaintRoller} label="Row colour" tone="pink" colors={FILL_COLORS} value={activeRow?.fill} disabled={none} onPick={(v) => sel && pick.perform((t, now) => fillRows(t, sel.rows, v, now))} />
                <Tile icon={RemoveFormatting} label="Clear formats" tone="grey" disabled={none} onClick={() => sel && pick.perform((t, now) => clearStyles(t, sel, now, pick.kind === 'rows'))} />
                <RulesTile table={table} pick={pick} cols={sel?.cols || (activeCol ? [activeCol.id] : [])} />
              </Group>
            </>
          )}

          {tab === 'insert' && (
            <>
              <Group name="Rows">
                <Stack>
                  <Line><Labeled icon={BetweenHorizontalStart} label="Row above" disabled={none} onClick={() => insertRows(false)} /></Line>
                  <Line><Labeled icon={BetweenHorizontalEnd} label="Row below" disabled={none} onClick={() => insertRows(true)} /></Line>
                </Stack>
              </Group>
              <Group name="Columns">
                <Stack>
                  <Line><Labeled icon={BetweenVerticalStart} label="Column left" disabled={none} onClick={() => insertCols(false)} /></Line>
                  <Line><Labeled icon={BetweenVerticalEnd} label="Column right" disabled={none} onClick={() => insertCols(true)} /></Line>
                </Stack>
              </Group>
              <Group name="Cells">
                <Stack>
                  <Line><Labeled icon={TableRowsSplit} label="Insert cells…" disabled={none} onClick={() => pick.askInsert()} /></Line>
                  <Line><Labeled icon={TableColumnsSplit} label="Delete cells…" disabled={none} onClick={() => pick.askDelete()} /></Line>
                </Stack>
              </Group>
              <Group name="Add">
                <Tile icon={ImagePlus} label="Picture" tone="violet" disabled={none} onClick={() => pick.chooseImages()} />
                <Tile icon={Link2} label="Link" tone="teal" onClick={onLink} />
                <Tile icon={Heading} label="Heading" tone="green" onClick={onHeading} />
                <Tile icon={FileUp} label="Import Excel" tone="blue" onClick={onImport} />
                {onReplace && <Tile icon={Replace} label="Replace with Excel" tone="orange" onClick={onReplace} />}
              </Group>
            </>
          )}

          {tab === 'formulas' && (
            <>
              <Group name="Function library">
                <MenuTile icon={Sigma} label="AutoSum" tone="violet" disabled={none} items={AUTO.map(([fn, label]) => ({ label, hint: `=${fn}(…)`, onClick: () => autoSum(fn) }))} />
                <Stack>
                  <Line>
                    <LabeledMenu icon={Calculator} label="Math" disabled={!canFormula} items={fnItems('Math')} />
                    <LabeledMenu icon={Split} label="Logical" disabled={!canFormula} items={fnItems('Logical')} />
                    <LabeledMenu icon={Type} label="Text" disabled={!canFormula} items={fnItems('Text')} />
                  </Line>
                  <Line>
                    <LabeledMenu icon={Hash} label="Count" disabled={!canFormula} items={fnItems('Count')} />
                    <LabeledMenu icon={Search} label="Lookup" disabled={!canFormula} items={fnItems('Lookup')} />
                    <LabeledMenu icon={CalendarDays} label="Date" disabled={!canFormula} items={fnItems('Date')} />
                  </Line>
                </Stack>
              </Group>
              <Group name="Formula auditing">
                <Stack>
                  <Line><Labeled icon={Braces} label="Show formulas" on={!!look.showFormulas} onClick={() => onLook({ showFormulas: !look.showFormulas })} /></Line>
                  <Line><span className="rb-hint">Ctrl + ` switches too</span></Line>
                </Stack>
              </Group>
              <Group name="How to">
                <Stack>
                  <Line><span className="rb-hint">Type = in a cell: =B2*C2, =SUM(B2:B9)</span></Line>
                  <Line><span className="rb-hint">In the fx bar, click cells to add them</span></Line>
                </Stack>
              </Group>
            </>
          )}

          {tab === 'data' && (
            <>
              <Group name="Sort">
                <Stack>
                  <Line><Labeled icon={ArrowDownAZ} label={activeCol ? `${activeCol.name}: A → Z` : 'Sort A → Z'} on={sorted?.column === activeCol?.id && sorted?.dir !== 'desc'} disabled={!activeCol} onClick={() => onSort(activeCol.id, 'asc')} /></Line>
                  <Line><Labeled icon={ArrowUpAZ} label={activeCol ? `${activeCol.name}: Z → A` : 'Sort Z → A'} on={sorted?.column === activeCol?.id && sorted?.dir === 'desc'} disabled={!activeCol} onClick={() => onSort(activeCol.id, 'desc')} /></Line>
                </Stack>
              </Group>
              <Group name="Filter">
                <Tile icon={ListFilter} label="Filter" tone="orange" onClick={onFilter} on={filtered} />
                <Stack>
                  <Line><Labeled icon={FilterX} label="Clear filters" disabled={!filtered && !sorted} onClick={onClearFilters} /></Line>
                  <Line><span className="rb-hint">{filtered ? 'Filtered' : 'All rows'}</span></Line>
                </Stack>
              </Group>
              <Group name="Find">
                <Tile icon={Replace} label="Find & replace" tone="violet" onClick={onFind} />
              </Group>
              <Group name="Table">
                <Tile icon={Columns3} label="Columns & statuses" tone="blue" onClick={onColumns} />
              </Group>
            </>
          )}

          {tab === 'view' && (
            <>
              <Group name="Freeze">
                <Stack>
                  <Line><Labeled icon={PanelTop} label="Header row" on={!!look.freezeHead} onClick={() => onLook({ freezeHead: !look.freezeHead })} /></Line>
                  <Line><Labeled icon={PanelLeft} label="First column" on={freezeTo === 0} onClick={() => onLook({ freezeCol: false, freezeTo: freezeTo === 0 ? null : table.columns[0]?.id })} /></Line>
                </Stack>
                <Tile
                  icon={Columns3}
                  tone="violet"
                  label={freezeTo > 0 ? `Up to ${table.columns[freezeTo].name}` : activeCol && pick.active[1] > 0 ? `Up to ${activeCol.name}` : 'Up to a column'}
                  on={freezeTo > 0}
                  disabled={freezeTo <= 0 && !(activeCol && pick.active[1] > 0)}
                  onClick={() => onLook({ freezeCol: false, freezeTo: freezeTo > 0 ? null : activeCol.id })}
                />
              </Group>
              {onHideCols && (
                <Group name="Columns">
                  <ShowColumnsTile table={table} hidden={hidden} onHide={onHideCols} onShow={onShowCols} />
                </Group>
              )}
              <Group name="Show">
                <Stack>
                  <Line><Labeled icon={Grid3x3} label="Gridlines" on={!!look.grid} onClick={() => onLook({ grid: !look.grid })} /></Line>
                  <Line><span className="rb-hint">Lines around every cell</span></Line>
                </Stack>
              </Group>
              <Group name="Zoom">
                <Stack>
                  <Line>
                    <Tool icon={ZoomOut} label="Zoom out" onClick={() => setZoom(zoom - 10)} />
                    <span className="rb-zoom" aria-live="polite">{zoom}%</span>
                    <Tool icon={ZoomIn} label="Zoom in" onClick={() => setZoom(zoom + 10)} />
                  </Line>
                  <Line>
                    <Tool wide label="Back to 100%" disabled={zoom === 100} onClick={() => setZoom(100)}>
                      100%
                    </Tool>
                  </Line>
                </Stack>
              </Group>
              <Group name="Window">
                {onFull && <Tile icon={full ? Minimize2 : Maximize2} label={full ? 'Leave full screen' : 'Full screen'} tone="teal" onClick={() => onFull(!full)} />}
                <Tile icon={Sheet} label="Spreadsheet" tone="violet" onClick={onSheet} />
              </Group>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** The bar above the table: which cell (A1, or A1:C3) and its content, which you can edit here too. */
export function FormulaBar({ table, rows, pick, onSave }) {
  const [draft, setDraft] = useState(null);
  const cancelled = useRef(false);
  const input = useRef(null);
  const lastRef = useRef(null); // the cell name a click put in last: { start, end, anchor }
  const live = liveRows(table);
  const rowNo = new Map(live.map((r, i) => [r.id, i]));
  // Names follow the table's own order (headings count), so sorting or filtering the view doesn't change them.
  const name = (r, c) => cellName(rowNo.get(rows[r]?.id) ?? r, c);
  const sel = pick.picked;
  const active = pick.active;
  const row = active ? rows[active[0]] : null;
  const col = active ? table.columns[active[1]] : null;
  const heading = row ? isSection(row) : false;
  const raw = !row ? '' : heading ? row.section || '' : String(row.cells[col.id] ?? '');
  const editable = !!row && !heading && (col.type === 'text' || col.type === 'number');
  const value = draft ?? raw;
  const typingFormula = editable && draft !== null && /^=/.test(draft);

  // Formulas tab: put "=SUM(" here and type on.
  useEffect(() => {
    const me = {
      start: (text) => {
        if (!editable) return;
        lastRef.current = null;
        setDraft(text);
        requestAnimationFrame(() => {
          const el = input.current;
          if (!el) return;
          el.focus({ preventScroll: true });
          el.setSelectionRange(text.length, text.length);
        });
      },
    };
    formulaInput.current = me;
    return () => {
      if (formulaInput.current === me) formulaInput.current = null;
    };
  });
  // While a formula is typed here, a click on a cell adds its name (Shift+click: a range), as in Excel.
  useEffect(() => {
    if (!typingFormula) return undefined;
    const pickCell = (r, c, shift) => {
      const el = input.current;
      const text = el?.value ?? draft;
      const ref = name(r, c);
      const last = lastRef.current;
      let start = el ? el.selectionStart : text.length;
      let end = el ? el.selectionEnd : text.length;
      let put = ref;
      if (last && start === last.end && end === last.end) {
        start = last.start; // another click changes the name just put in, as Excel does
        if (shift) put = `${last.anchor}:${ref}`;
      }
      const next = text.slice(0, start) + put + text.slice(end);
      lastRef.current = { start, end: start + put.length, anchor: shift && last ? last.anchor : ref };
      setDraft(next);
      requestAnimationFrame(() => {
        el?.focus({ preventScroll: true });
        el?.setSelectionRange(start + put.length, start + put.length);
      });
    };
    formulaPick.current = pickCell;
    return () => {
      if (formulaPick.current === pickCell) formulaPick.current = null;
    };
  });

  if (!active || !sel) {
    return (
      <div className="fx-bar is-idle" data-keeps-selection>
        <span className="fx-bar__name">—</span>
        <span className="fx-bar__fx">fx</span>
        <span className="fx-bar__hint">{PHONE() ? 'Tap a cell to select it.' : 'Click a cell to select it. Drag or Shift-click for more; right-click for actions. Type = for a formula.'}</span>
      </div>
    );
  }
  const r0 = rows.findIndex((x) => x.id === sel.rows[0]);
  const c0 = table.columns.findIndex((x) => x.id === sel.cols[0]);
  const many = sel.rows.length > 1 || sel.cols.length > 1;
  // Columns picked apart (Ctrl+click on their names) each get their own range: A1:A5, C1:C5.
  const colAt = sel.cols.map((id) => table.columns.findIndex((x) => x.id === id));
  const apart = colAt.some((c, i) => i > 0 && c !== colAt[i - 1] + 1);
  const r1 = r0 + sel.rows.length - 1;
  const label = apart
    ? colAt.map((c) => `${name(r0, c)}:${name(r1, c)}`).join(', ')
    : many
      ? `${name(r0, c0)}:${name(r1, c0 + sel.cols.length - 1)}`
      : name(active[0], active[1]);
  const shown = editable ? value : col.type === 'status' ? col.options.find((o) => o.id === raw)?.label || '' : raw;
  return (
    <div className={cx('fx-bar', typingFormula && 'is-formula')} data-keeps-selection>
      <span className="fx-bar__name">{label}</span>
      <span className="fx-bar__fx">fx</span>
      <input
        ref={input}
        className="fx-bar__input"
        aria-label={`Content of ${label}`}
        value={shown}
        readOnly={!editable}
        onChange={(e) => {
          lastRef.current = null;
          setDraft(e.target.value);
        }}
        onFocus={() => {
          cancelled.current = false;
        }}
        onBlur={() => {
          if (!cancelled.current && draft !== null && draft !== raw) onSave(row.id, col.id, draft);
          lastRef.current = null;
          setDraft(null);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            e.currentTarget.blur();
            pick.focusGrid();
          } else if (e.key === 'Escape') {
            cancelled.current = true;
            setDraft(null);
            pick.focusGrid();
          }
        }}
      />
      {typingFormula && <span className="fx-bar__tip">Click cells to add them · Enter to save</span>}
    </div>
  );
}
