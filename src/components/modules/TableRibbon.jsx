import { useRef, useState } from 'react';
import {
  AlignCenter, AlignLeft, AlignRight, AlignVerticalJustifyCenter, AlignVerticalJustifyEnd, AlignVerticalJustifyStart, ArrowDownAZ, ArrowUpAZ,
  ArrowUpDown, Banknote, Baseline, BetweenHorizontalEnd, BetweenHorizontalStart, BetweenVerticalEnd, BetweenVerticalStart, Bold, ChevronDown,
  ChevronUp, ClipboardPaste, ImagePlus, Columns3, Copy, DecimalsArrowLeft, DecimalsArrowRight, Eraser, Eye, FileUp, FilterX, Grid3x3, Heading, Italic,
  ListFilter, Maximize2, Minimize2, PaintBucket, Paintbrush, PaintRoller, PanelLeft, PanelTop, Percent, Plus, Redo2, RemoveFormatting, Replace,
  Scissors, Sheet, Sparkles, Square, Strikethrough, TableCellsMerge, TableCellsSplit, TableColumnsSplit, TableRowsSplit, Underline, Undo2, WrapText, ZoomIn, ZoomOut,
} from 'lucide-react';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';
import { cx } from '../../utils/cx';
import {
  allHave, clearStyles, CURRENCIES, decimalsOf, DEFAULT_SIZE, FILL_COLORS, fillRows, FONTS, FORMATS, SIZES, styleCells, styleOf, TEXT_COLORS,
} from '../../utils/cellStyle';
import { addColumns, addRows } from '../../utils/tableEdits';
import { isSection } from '../../utils/tables';
import { richEditing } from './RichCellEditor';
import { RUN_KEYS } from '../../utils/textRuns';

const PHONE = () => typeof window !== 'undefined' && window.matchMedia('(max-width: 720px)').matches;

const TABS = [
  { id: 'start', label: 'Start', icon: Sparkles, tone: 'blue' },
  { id: 'insert', label: 'Insert', icon: Plus, tone: 'green' },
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
function ColorTool({ icon: Icon, label, colors, value, disabled, onPick, tile, tone }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const swatch = value ? colors[value] : null;
  return (
    <>
      {tile ? (
        <Tile btnRef={ref} icon={Icon} label={label} tone={tone} disabled={disabled} onClick={() => setOpen(!open)} />
      ) : (
        <button ref={ref} type="button" className="rb-tool rb-tool--color" title={label} aria-label={label} disabled={disabled} onMouseDown={keep} onClick={() => setOpen(!open)}>
          <Icon size={16} aria-hidden />
          <span className="rb-swatch" style={{ background: swatch || 'var(--text-3)' }} />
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

/**
 * Excel's ribbon for a Onedesk table: Start (clipboard, font, alignment, numbers, row colour), Insert, Data and View.
 * `pick` is the table's selection (useTableSelection); everything here changes the table through it, so Ctrl+Z undoes it.
 */
export function TableRibbon({ entry, pick, rows, look, onLook, sorted, onSort, filtered, onClearFilters, onFilter, onFind, onColumns, onImport, onHeading, onSheet, full, onFull }) {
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
                      options={Object.entries(FONTS).map(([value, label]) => ({ value, label }))}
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
                    <Tool icon={Bold} label="Bold (Ctrl+B)" on={has('b')} disabled={none} onClick={() => toggle('b')} />
                    <Tool icon={Italic} label="Italic (Ctrl+I)" on={has('i')} disabled={none} onClick={() => toggle('i')} />
                    <Tool icon={Underline} label="Underline (Ctrl+U)" on={has('u')} disabled={none} onClick={() => toggle('u')} />
                    <Tool icon={Strikethrough} label="Strikethrough" on={has('s')} disabled={none} onClick={() => toggle('s')} />
                    <ColorTool icon={Baseline} label="Font colour" colors={TEXT_COLORS} value={style.color} disabled={none} onPick={(v) => set({ color: v })} />
                    <ColorTool icon={PaintBucket} label="Highlight (fill colour)" colors={FILL_COLORS} value={style.fill} disabled={none} onPick={(v) => set({ fill: v })} />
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
                <Tile icon={Heading} label="Heading" tone="green" onClick={onHeading} />
                <Tile icon={FileUp} label="Import Excel" tone="blue" onClick={onImport} />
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
                  <Line><Labeled icon={PanelLeft} label="First column" on={!!look.freezeCol} onClick={() => onLook({ freezeCol: !look.freezeCol })} /></Line>
                </Stack>
              </Group>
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
  const letter = (i) => {
    let s = '';
    for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
    return s;
  };
  const name = (r, c) => `${letter(c)}${r + 1}`;
  const sel = pick.picked;
  const active = pick.active;
  if (!active || !sel) {
    return (
      <div className="fx-bar is-idle" data-keeps-selection>
        <span className="fx-bar__name">—</span>
        <span className="fx-bar__fx">fx</span>
        <span className="fx-bar__hint">{PHONE() ? 'Tap a cell to select it.' : 'Click a cell to select it. Drag or Shift-click for more; right-click for actions.'}</span>
      </div>
    );
  }
  const row = rows[active[0]];
  const col = table.columns[active[1]];
  const r0 = rows.findIndex((x) => x.id === sel.rows[0]);
  const c0 = table.columns.findIndex((x) => x.id === sel.cols[0]);
  const many = sel.rows.length > 1 || sel.cols.length > 1;
  const label = many ? `${name(r0, c0)}:${name(r0 + sel.rows.length - 1, c0 + sel.cols.length - 1)}` : name(active[0], active[1]);
  const heading = isSection(row);
  const raw = heading ? row.section || '' : String(row.cells[col.id] ?? '');
  const editable = !heading && (col.type === 'text' || col.type === 'number');
  const shown = editable ? raw : col.type === 'status' ? col.options.find((o) => o.id === raw)?.label || '' : raw;
  return (
    <div className="fx-bar" data-keeps-selection>
      <span className="fx-bar__name">{label}</span>
      <span className="fx-bar__fx">fx</span>
      <input
        className="fx-bar__input"
        aria-label={`Content of ${label}`}
        value={draft ?? shown}
        readOnly={!editable}
        onChange={(e) => setDraft(e.target.value)}
        onFocus={() => {
          cancelled.current = false;
        }}
        onBlur={() => {
          if (!cancelled.current && draft !== null && draft !== raw) onSave(row.id, col.id, draft);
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
    </div>
  );
}
