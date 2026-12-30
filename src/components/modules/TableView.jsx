import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarRange, ChevronDown, ChevronRight, Clock, Group, MessageSquareText, NotebookPen, PanelRightOpen, Repeat, ArrowDown, ArrowRight, ArrowUp, Bell, CalendarCheck, Kanban, Play, Square, Check, ClipboardCopy, History, Image as ImageIcon, Columns3, Eye, FileDown, FileUp, FilterX, Heading, ListFilter, Maximize2, Minimize2, MoreHorizontal, Pencil, Plus, Replace, Rows3, Search, SearchX, Share2, Sheet, Table2, TableProperties, Trash2, X, ChevronsDown, ChevronsUp } from 'lucide-react';
import { format } from 'date-fns';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { useNewKey } from '../../hooks/useNewKey';
import { ReminderEditor } from '../reminders/ReminderEditor';
import { RowHistoryDialog } from './RowHistoryDialog';
import { copyText } from '../../platform/vault';
import { dayColumn, numberColumn, rowsOfDay, subjectColumn, updateText } from '../../utils/rowTools';
import { addDaysKey, formatMoment, fromDayKey } from '../../utils/date';
import { isOpen, nextReminderAt } from '../../utils/taskLogic';
import { LIMITS } from '../../utils/validation';
import { useColumnResize } from '../../hooks/useColumnResize';
import { moveColumn, useColumnDrag } from '../../hooks/useColumnDrag';
import { useRowMotion } from '../../hooks/useRowMotion';
import {
  addRow, bringBackRow, deleteEntry, moveRow, removeRow, restoreEntry, setCell, setColumns, setColumnWidths, setSection, setWorkView,
  editTable,
} from '../../services/moduleService';
import { cellText, cleanValue, columnWidths, isSection, isWorkingStatus, liveRows, mainColumn, progress, tidy } from '../../utils/tables';
import { allRowCount, rowCount, SORT_LABELS, splitMatches, usableFilters, viewRows } from '../../utils/tableView';
import { cx, newId, plural } from '../../utils/cx';
import { afterAnimation, justCompletedTable, reducedMotion } from '../../utils/motion';
import { Button, IconButton } from '../ui/Button';
import { Confetti } from '../ui/Confetti';
import { CountUp } from '../ui/CountUp';
import { DateInput } from '../ui/DateInput';
import { EmptyState, SectionBadge } from '../ui/misc';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';
import { ColumnMenu, SortFilterDialog } from './ColumnMenu';
import { ColumnsDialog } from './ColumnsDialog';
import { useExcelActions } from './ExportButton';
import { ActionsMenu } from '../ui/ActionsMenu';
import { SheetGrid } from './SheetGrid';
import { useTableSelection } from './useTableSelection';
import { FormulaBar, TableRibbon, useTableLook } from './TableRibbon';
import { CellImageViewer } from './CellImageViewer';
import { storeImages, withImageReplaced, withoutImage } from '../../services/cellImageService';
import { startRowTimer, stopRowTimer, undoStop } from '../../services/logService';
import { running } from '../../utils/timeSpent';
import { TableBoard } from './TableBoard';
import { ChartsIcon, TableChartsDialog, TimerBar, TimeTotals } from './TableTools';
import { CommentDialog } from './CommentDialog';
import { GroupDialog } from './GroupDialog';
import { LogSettingsDialog } from './LogSettings';
import { RowPage } from './RowPage';
import { WeekReportDialog } from './WeekReport';
import { chartGroups } from '../../utils/tableChart';
import { repeatCells, waitingTooLong } from '../../utils/logRules';
import { canGroup, groupRows } from '../../utils/rowGroups';
import { Segmented } from '../ui/Segmented';
import { headingsToRows, mergeLayout, rowsToHeadings } from '../../utils/tableEdits';
import { evaluateTable, isFormula, withResults } from '../../utils/formulas';
import { ruleStyles } from '../../utils/highlightRules';
import { cssFor, formatShown, styleOf } from '../../utils/cellStyle';
import { FindReplace } from './FindReplace';
import { ImportDialog } from './ImportDialog';
import { ReplaceDialog } from './ReplaceDialog';
import { RenameDialog } from './ModuleDialogs';
import { StatusBar } from './StatusBar';
import { MenuIcon } from '../ui/MenuIcon';
import { RichCellEditor, richEditing, RichText } from './RichCellEditor';
import { LinkDialog } from './LinkDialog';
import { runsOf, withRuns } from '../../utils/textRuns';
import { linkPlace, linksIn, withLink } from '../../utils/textLinks';

const PAGE = 150; // rows shown at a time
const LONG_TEXT = 80;
const MENU_WIDTH = 40;
const EDIT_STATUSES = 'edit-statuses';

/** How you sort and filter a table. This device remembers it; the table itself keeps your own order. */
function useSavedView(id) {
  const key = `daybook-table-view-${id}`;
  const [view, setView] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(key)) || {};
    } catch {
      return {};
    }
  });
  const change = useCallback(
    (next) => {
      setView(next);
      try {
        if (next.sort || next.group || Object.keys(next.filters || {}).length) localStorage.setItem(key, JSON.stringify(next));
        else localStorage.removeItem(key);
      } catch {
        // It still works until you leave the page.
      }
    },
    [key],
  );
  return [view, change];
}

/**
 * Text that turns into a field for typing. Enter saves, Shift+Enter starts a new line, Escape cancels.
 * In a table the selection decides when it opens (`editing`, with `seed`: a key typed over the cell) and hears when
 * it closes (`onClose(enter)`); a heading opens on a click by itself.
 */
function EditableText({ value, shown, label, placeholder = '', startOpen = false, numeric = false, className, search, onSave, editing, seed = null, onClose, spans, onSaveRich, cell, onLink, at }) {
  const controlled = editing !== undefined;
  const [draft, setDraft] = useState(startOpen ? value : null);
  const cancelled = useRef(false);
  const entered = useRef(false);
  const open = (from = value) => {
    cancelled.current = false;
    entered.current = false;
    setDraft(from ?? '');
  };
  useEffect(() => {
    if (controlled && editing && draft === null) open(seed ?? value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);
  if (draft === null) {
    return (
      <div
        role="button"
        tabIndex={0}
        className={cx('cell-text', !value && 'is-empty', className)}
        aria-label={`${label}: ${value || 'empty'}`}
        onClick={() => {
          if (!controlled && window.getSelection().isCollapsed) open(); // selecting text to copy isn't a click
        }}
        onKeyDown={(e) => {
          if (controlled || (e.key !== 'Enter' && e.key !== 'F2')) return;
          e.preventDefault();
          open();
        }}
      >
        {onSaveRich && value && (shown ?? value) === value
          ? <RichText text={value} spans={spans} search={search} />
          : value && search
            ? splitMatches(value, search.find, search).map((p, i) => (p.match ? <mark key={i}>{p.text}</mark> : p.text))
            : (shown ?? value) || placeholder}
      </div>
    );
  }
  // Text cells: parts of the text can be styled while typing (RichCellEditor).
  if (onSaveRich && !numeric) {
    return (
      <RichCellEditor
        value={draft}
        spans={draft === value ? spans : null}
        label={label}
        className={className}
        cell={cell}
        onLink={onLink}
        at={at}
        onSave={(text, next) => onSaveRich(text, next)}
        onClose={(enter) => {
          setDraft(null);
          onClose?.(enter);
        }}
      />
    );
  }
  return (
    <textarea
      autoFocus
      rows={1}
      className={cx('cell-input', className)}
      aria-label={label}
      inputMode={numeric ? 'decimal' : undefined}
      value={draft}
      ref={(el) => {
        if (!el) return;
        el.style.height = 'auto';
        el.style.height = `${el.scrollHeight}px`;
      }}
      onFocus={(e) => e.target.setSelectionRange(e.target.value.length, e.target.value.length)}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing)) {
          e.preventDefault();
          e.stopPropagation();
          cancelled.current = e.key === 'Escape';
          entered.current = e.key === 'Enter';
          e.target.blur();
        }
      }}
      onBlur={() => {
        setDraft(null);
        if (!cancelled.current && draft !== value) onSave(draft);
        onClose?.(entered.current);
      }}
    />
  );
}

function StatusCell({ column, value, onSave, onEditStatuses }) {
  const option = column.options.find((o) => o.id === value);
  return (
    <Select
      className={cx('status-pick', option && `status--${option.color}`, option && !option.done && isWorkingStatus(option.label) && 'is-working')}
      aria-label={`${column.name}: ${option?.label || 'not set'}`}
      value={option?.id ?? null}
      placeholder="Choose"
      options={[
        ...column.options.map((o) => ({ value: o.id, label: o.label, dot: o.color })),
        ...(option ? [{ value: '', label: 'Clear' }] : []),
        { value: EDIT_STATUSES, label: 'Edit statuses…' },
      ]}
      onChange={(v) => (v === EDIT_STATUSES ? onEditStatuses() : onSave(v))}
    />
  );
}

/** A "⋯" button with a menu of actions: [{ icon, label, onClick, danger, disabled }]. */
const MOVE_TONES = { purple: 'violet', amber: 'orange', yellow: 'orange' }; // status colours as menu icon tones

export function RowMenu({ label, items }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton ref={ref} icon={MoreHorizontal} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list" role="menu">
          {items.map(({ icon: Icon, label: text, onClick, danger, disabled, tone }) => (
            <button
              key={text}
              type="button"
              role="menuitem"
              disabled={disabled}
              className={cx('option row-menu__item', danger && 'is-danger')}
              onClick={() => {
                setOpen(false);
                onClick();
              }}
            >
              <MenuIcon icon={Icon} label={text} danger={danger} tone={tone} />
              <span className="option__label">{text}</span>
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

/**
 * One table of a module: its progress, search, and rows you can edit in place.
 * `goTo` is { id, key }: the row to show, and a key that is new each time you go to one.
 */
export function TableView({ entry, goTo, onDeleted, onReplaced, full = false, onFull }) {
  const toast = useToast();
  const excel = useExcelActions();
  // Tables open in Onedesk's own look; the full spreadsheet (Univer) is one click away, remembered per device.
  const [asSheet, setAsSheet] = useState(() => localStorage.getItem('table-view') === 'sheet');
  const showAs = (sheet) => {
    setAsSheet(sheet);
    localStorage.setItem('table-view', sheet ? 'sheet' : 'classic');
  };
  const { id, table } = entry;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(null);
  const [onlyToday, setOnlyToday] = useState(false);
  const [remind, setRemind] = useState(null); // the row to set a reminder for
  const [history, setHistory] = useState(null); // the id of the row whose status history shows
  const [onlyLate, setOnlyLate] = useState(false); // only the rows waiting too long
  const [page, setPage] = useState(null); // the id of the row open as a page
  const [comment, setComment] = useState(null); // the cell whose comments are open: { rowId, colId }
  const [repeating, setRepeating] = useState(null); // the cells of a row to repeat
  const { reminders, settings } = usePlanner();
  const { todayKey } = useClock();
  const [view, setView] = useSavedView(id);
  const [finding, setFinding] = useState(null); // a new number each time Find is asked for
  const [foundCell, setFoundCell] = useState(null); // { rowId, columnId }
  const [sought, setSought] = useState(null); // what Find looks for: { find, matchCase, whole, column }
  const [dialog, setDialog] = useState(null); // 'columns' | 'rename' | 'view' | 'import' | 'charts' | 'hours'
  const [addingIn, setAddingIn] = useState(null); // the board's column a new row is being typed in
  const [topFolded, setTopFolded] = useState(() => localStorage.getItem('table-top-folded') === '1');
  const [added, setAdded] = useState(null); // the row just added: its first cell opens for typing
  const [limit, setLimit] = useState(PAGE);
  const [marked, setMarked] = useState(null); // the row you came for, lit up for a moment
  const [saved, setSaved] = useState(null); // the cell you just changed: { cell, n }, where n is new each time
  const [cheers, setCheers] = useState(0); // how often the table was completed
  const statusSetAt = useRef(0);
  const addedRef = useRef(null);
  const markedRef = useRef(null);
  const foundRef = useRef(null);

  const summary = progress(table);
  const main = mainColumn(table);
  const all = liveRows(table);
  // Once the status you filter by is gone, show everything again.
  const filter = status === 'none' ? (summary.none ? 'none' : null) : summary.counts.some((c) => c.option.id === status) ? status : null;
  const dateColumn = dayColumn(table);
  const todayCount = rowsOfDay(table, todayKey);
  const byDay = onlyToday && !!dateColumn;
  const dateId = dateColumn?.id;
  const late = useMemo(() => waitingTooLong(table, entry.waitDays, todayKey), [table, entry.waitDays, todayKey]);
  const byLate = onlyLate && late.size > 0;
  const shown = useMemo(
    () => viewRows(table, { query, status: filter, ...view, day: byDay ? { column: dateId, value: todayKey } : null, only: byLate ? late : null }),
    [table, query, filter, view, byDay, dateId, todayKey, byLate, late],
  );
  // Formulas: what each works out to; highlight rules: the colours they give (both from the whole table).
  const calc = useMemo(() => evaluateTable(table), [table]);
  const ruled = useMemo(() => ruleStyles(table, calc), [table, calc]);
  const textOf = (row, c) => {
    const value = row.cells[c.id];
    if (isFormula(value)) return calc.get(row.id, c.id)?.text ?? '';
    if (c.type === 'date' && value) return format(fromDayKey(value), 'd MMM yyyy');
    return cellText(c, value);
  };
  // The rows as laid out: under a heading for each status, service or week, when they are grouped.
  const grouped = view.group && canGroup(table, view.group) ? view.group : null;
  const groupName = grouped && (table.columns.find((c) => c.id === grouped)?.name || { day: 'Day', week: 'Week', month: 'Month' }[grouped]);
  const layOut = (rows, folded = view.folded) => (grouped ? groupRows(table, rows, grouped, { today: todayKey, weekStartsOn: settings.weekStartsOn, text: textOf, folded }) : rows);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const laid = useMemo(() => layOut(shown), [table, shown, grouped, view.folded, todayKey, settings.weekStartsOn, calc]);
  const foldGroup = (key) => setView({ ...view, folded: { ...view.folded, [key]: !view.folded?.[key] } });
  const motion = useRowMotion(laid, { slideIn: !goTo?.id });
  const filters = usableFilters(table, view.filters);
  const sorted = view.sort && table.columns.find((c) => c.id === view.sort.column);
  const filtered = !!query.trim() || !!filter || byDay || byLate || filters.length > 0;
  // Export and Share as Excel: only the rows the filter or search shows, when one is on; otherwise every row.
  const toExport = filtered ? { ...entry, table: withResults(table, shown) } : entry;
  const showAll = ({ keepToday = false } = {}) => {
    setQuery('');
    setStatus(null);
    if (!keepToday) setOnlyToday(false);
    setOnlyLate(false);
    if (view.filters || view.folded) setView({ ...view, filters: {}, folded: {} });
  };
  const clearFilter = (columnId) => setView({ ...view, filters: Object.fromEntries(Object.entries(view.filters).filter(([k]) => k !== columnId)) });

  useEffect(() => {
    if (added) addedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [added, shown.length]);

  // Going to a row: show all rows, far enough to include it, then scroll to it.
  useEffect(() => {
    if (!goTo?.id) return undefined;
    const i = layOut(viewRows(table, { sort: view.sort }), {}).findIndex((r) => r.id === goTo.id);
    if (i < 0) return undefined;
    showAll();
    setLimit((n) => Math.max(n, i + 1));
    setMarked(goTo.id);
    const timer = setTimeout(() => setMarked(null), 2600);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goTo?.id, goTo?.key]);
  useEffect(() => {
    if (marked) markedRef.current?.scrollIntoView({ block: 'center' });
  }, [marked, goTo?.key]);

  // Confetti once you mark the last row completed.
  const counted = useRef(summary);
  useEffect(() => {
    if (justCompletedTable(counted.current, summary) && Date.now() - statusSetAt.current < 3000) setCheers((n) => n + 1);
    counted.current = summary;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [summary.done, summary.total]);

  useEffect(() => {
    if (!saved) return undefined;
    const timer = setTimeout(() => setSaved(null), 1500);
    return () => clearTimeout(timer);
  }, [saved]);

  useEffect(() => {
    if (foundCell) foundRef.current?.scrollIntoView({ block: 'center', inline: 'nearest' });
  }, [foundCell]);

  // Ctrl+F and Ctrl+H, as in Excel.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.shiftKey || e.altKey || !['f', 'h'].includes(e.key.toLowerCase())) return;
      if (e.metaKey && e.key.toLowerCase() === 'h') return; // hides the window on a Mac
      if (document.body.classList.contains('has-modal') || document.querySelector('[data-popup]')) return;
      e.preventDefault();
      setFinding((n) => (n || 0) + 1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const showFound = (cell) => {
    if (grouped && view.folded) setView({ ...view, folded: {} });
    const i = layOut(shown, {}).findIndex((r) => r.id === cell.rowId);
    setLimit((n) => Math.max(n, i + 1));
    setFoundCell(cell);
  };
  const isFound = (row, columnId) => !!foundCell && foundCell.rowId === row.id && foundCell.columnId === columnId;

  const run = (promise) => promise.catch((err) => toast.error(err.message));
  // Excel's way of selecting and editing (useTableSelection): which cell is open for typing, and with what key.
  const visible = laid.slice(0, limit);
  const merges = mergeLayout(visible, table.columns); // merged cells as shown now
  const [editing, setEditing] = useState(null); // { rowId, colId, seed, at }
  const [look, setLook] = useTableLook(id);
  // Columns you hid on this device, and the columns that stay put when you scroll sideways (up to freezeAt).
  const hidden = useMemo(() => new Set((look.hidden || []).filter((h) => table.columns.some((c) => c.id === h))), [look.hidden, table.columns]);
  const hiddenAt = useMemo(() => new Set(table.columns.flatMap((c, i) => (hidden.has(c.id) ? [i] : []))), [hidden, table.columns]);
  const shownCols = table.columns.filter((c) => !hidden.has(c.id));
  // Find and replace looks only in the columns you can see.
  const findTable = useMemo(() => (hidden.size ? { ...table, columns: table.columns.filter((c) => !hidden.has(c.id)) } : table), [table, hidden]);
  const freezeTo = look.freezeTo ? table.columns.findIndex((c) => c.id === look.freezeTo) : look.freezeCol ? 0 : -1;
  const lastFrozen = table.columns.reduce((last, c, i) => (i <= freezeTo && !hidden.has(c.id) ? i : last), -1);
  const hideCols = (ids) => {
    const next = new Set([...hidden, ...ids]);
    if (table.columns.every((c) => next.has(c.id))) {
      toast.push({ message: 'Keep at least one column showing.' });
      return;
    }
    setLook({ hidden: [...next] });
  };
  const showCols = (ids) => setLook({ hidden: ids ? [...hidden].filter((h) => !ids.includes(h)) : [] });
  // Adding or changing a link: on the words selected in the cell being typed in, else as linkPlace says. Never on the comments next to it.
  const [linking, setLinking] = useState(null); // { rowId, colId, text, spans, range, shown, href, saved }
  const askLink = () => {
    const typing = richEditing.current?.cell ? richEditing.current : null;
    const at = typing?.cell || (pick.active && { rowId: visible[pick.active[0]]?.id, colId: table.columns[pick.active[1]]?.id });
    const row = at && table.rows.find((x) => x.id === at.rowId);
    const column = at && table.columns.find((x) => x.id === at.colId);
    if (!row || !column) {
      toast.push({ message: 'Choose the cell for the link first.' });
      return;
    }
    if (isSection(row) || column.type !== 'text' || isFormula(row.cells[column.id])) {
      toast.push({ message: 'Links go in text cells.' });
      return;
    }
    const kept = String(row.cells[column.id] ?? '');
    const { text, spans, range: words, caret } = typing ? typing.take() : { text: kept, spans: runsOf(row, column.id, kept) || [], range: null, caret: null };
    const range = words || linkPlace(text, spans, caret);
    const link = linksIn(text, spans).find((l) => l.from < range.to && l.to > range.from);
    setLinking({
      ...at,
      text,
      spans,
      range,
      shown: text.slice(range.from, range.to),
      href: link?.href || '',
      saved: spans.some((s) => s.link && s.from < range.to && s.to > range.from),
    });
  };
  const saveLink = (shown, href) => {
    const { rowId, colId, text, spans, range } = linking;
    const next = withLink(text, spans, range, shown, href);
    return pick.perform((t, now) => ({
      ...t,
      rows: t.rows.map((r) => (r.id === rowId ? withRuns({ ...r, cells: { ...r.cells, [colId]: next.text }, updatedAt: now }, colId, next.text, next.spans) : r)),
    }));
  };
  const pick = useTableSelection({
    entry,
    onLink: () => askLink(),
    onComment: (rowId, colId) => setComment({ rowId, colId }),
    rows: visible,
    hidden: hiddenAt,
    onHide: hideCols,
    onEdit: (rowId, colId, seed, at) => {
      const column = table.columns.find((c) => c.id === colId);
      if (column?.type === 'status' || column?.type === 'date') {
        // A status or date opens its own picker.
        const r = visible.findIndex((x) => x.id === rowId);
        const c = table.columns.indexOf(column);
        document.querySelector(`[data-table="${id}"] [data-cell="${r}:${c}"] button`)?.click();
        return;
      }
      setEditing({ rowId, colId, seed, at });
    },
    onError: (err) => toast.error(err.message),
    onDone: (message) => toast.push({ message }),
  });
  const showFormulas = !!look.showFormulas;
  // Ctrl+` shows the formulas in place of their results, as in Excel.
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key !== '`') return;
      if (!document.activeElement?.closest?.(`[data-table="${id}"]`)) return;
      e.preventDefault();
      setLook({ showFormulas: !look.showFormulas });
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id, look.showFormulas, setLook]);
  const [viewing, setViewing] = useState(null); // the pictures of a cell in the pop-up: { rowId, colId }
  const resize = useColumnResize(columnWidths(table.columns), (widths) => run(setColumnWidths(id, widths)), table.columns.map((c) => c.id));
  // Drag a heading to move its column, as in Excel; formulas, widths and freezing follow the column.
  const colDrag = useColumnDrag(
    resize.headRef,
    (from, over, after) => {
      const next = moveColumn(table.columns, from, over, after);
      if (next === table.columns) return;
      pick.clear();
      run(setColumns(id, next, table.main));
    },
  );
  // Where each frozen column sticks: the widths of the shown frozen columns before it.
  const [lefts, setLefts] = useState({});
  const hasRows = shown.length > 0;
  useLayoutEffect(() => {
    const row = resize.headRef.current;
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (lastFrozen < 0 || !row) {
      setLefts((l) => (same(l, {}) ? l : {}));
      return undefined;
    }
    const measure = () => {
      const next = {};
      let x = 0;
      for (const th of row.cells) {
        const i = Number(th.dataset.col);
        if (th.dataset.col === undefined || i > lastFrozen) continue;
        next[i] = x;
        x += th.offsetWidth;
      }
      setLefts((l) => (same(l, next) ? l : next));
    };
    measure();
    const watch = new ResizeObserver(measure);
    for (const th of row.cells) watch.observe(th);
    return () => watch.disconnect();
  }, [lastFrozen, hidden, table.columns, resize.widths, hasRows, look.zoom]);
  const shownColsTitle = `Show ${table.columns.filter((c) => hidden.has(c.id)).map((c) => c.name).join(', ')}`;
  const frozenProps = (i) =>
    lastFrozen >= 0 && i <= lastFrozen && lefts[i] !== undefined ? { className: cx('is-frozen', i === lastFrozen && 'is-frozen-edge'), left: lefts[i] } : null;
  // A merged cell spans only the columns still shown.
  const shownSpan = (ci, span) => {
    let n = 0;
    for (let i = ci; i < ci + span; i++) if (!hiddenAt.has(i)) n++;
    return n;
  };
  const rowRef = (row) => (row.id === marked ? markedRef : row.id === added ? addedRef : undefined);
  const add = (options) => {
    motion.expect('add');
    return run(
      addRow(id, options).then((row) => {
        showAll({ keepToday: !!row.cells && !!dateId && row.cells[dateId] === todayKey });
        if (!options?.afterId && options?.afterId !== null) setLimit((n) => Math.max(n, all.length + laid.length - shown.length + 2));
        setAdded(row.id);
      }),
    );
  };
  // Ctrl+N adds a row while a table is open.
  const work = !!entry.workView && !asSheet; // Work view: board, timer, hours and charts
  const asBoard = work && look.board !== false && !!main;
  useNewKey(asSheet ? null : () => (asBoard ? setAddingIn(main.options[0].id) : add()));

  const startTimer = (row) =>
    run(
      startRowTimer(id, row.id).then((stopped) => {
        if (stopped.length) toast.push({ message: `Started. The timer before it stopped at ${stopped[0].hours} h${stopped[0].id === id ? '' : ` in "${stopped[0].title}"`}.` });
      }),
    );
  const stopTimer = (row, drop = false) =>
    run(
      stopRowTimer(id, row.id, { drop }).then((done) => {
        if (done.hours === null) return;
        toast.push({
          message: drop ? 'Timer discarded.' : `Added ${done.hours} h to ${done.column.name}.${done.made && done.linked ? ` To have it in Excel too, add a column called ${done.column.name} there.` : ''}`,
          duration: done.made && done.linked ? 12000 : 7000,
          action: { label: 'Undo', onClick: () => run(undoStop(id, done)) },
        });
      }),
    );
  /** Moves a card of the board to another status. */
  const moveCard = (rowId, to) => {
    const from = table.rows.find((r) => r.id === rowId)?.cells[main.id];
    if (from === to) return undefined;
    statusSetAt.current = Date.now();
    pick.remember();
    return run(
      setCell(id, rowId, main.id, to).then(() =>
        toast.push({ message: `Moved to ${cellText(main, to) || 'Not set'}.`, action: { label: 'Undo', onClick: () => run(setCell(id, rowId, main.id, from ?? '')) } }),
      ),
    );
  };

  // A row's reminder is one of the Reminders page's own; the one still to come shows as a bell.
  const rowReminders = useMemo(
    () => new Map(reminders.filter((r) => r.tableRow?.table === id && isOpen(r)).map((r) => [r.tableRow.row, r])),
    [reminders, id],
  );
  const subject = subjectColumn(table);
  // What a row is about, in one line, or with its own `lines` (blank ones left out).
  const aboutRow = (row, lines = false) => {
    const text = String((subject && textOf(row, subject)) || table.columns.filter((c) => c.type === 'text' && c !== numbers).map((c) => textOf(row, c)).find(Boolean) || `Row ${(numbers && textOf(row, numbers)) || all.indexOf(row) + 1}`);
    return lines ? text.split('\n').map(tidy).filter(Boolean).join('\n') : tidy(text);
  };
  const copyUpdate = () => {
    const { text, count } = updateText({ title: entry.title, day: format(fromDayKey(todayKey), 'd MMM yyyy'), table, rows: shown, columns: shownCols, text: textOf, skip: byDay ? [dateId] : [] });
    if (!count) {
      toast.push({ message: byDay ? 'No rows of today to copy yet.' : 'No rows to copy.' });
      return undefined;
    }
    return copyText(text).then(
      () => toast.success(`Copied ${plural(count, 'row')}. Paste it in a message.`),
      () => toast.error("Couldn't copy. Click the page and try again."),
    );
  };
  /** Comments sit next to a cell's text, as { id, at, by, text }. */
  const changeComments = (rowId, colId, change, message) =>
    pick.perform(
      (t, now) => ({
        ...t,
        rows: t.rows.map((r) => {
          if (r.id !== rowId) return r;
          const { [colId]: mine = [], ...others } = r.comments || {};
          const next = change(mine, now);
          const comments = next.length ? { ...others, [colId]: next } : others;
          const { comments: _, ...rest } = r;
          return { ...rest, ...(Object.keys(comments).length ? { comments } : {}), updatedAt: now };
        }),
      }),
      message,
    );

  const move = (row, by) => {
    motion.expect('move');
    run(moveRow(id, row.id, by));
  };
  const bringBack = (row) => {
    motion.expect('add');
    run(bringBackRow(id, row.id));
  };
  const remove = (row) => {
    const fade = reducedMotion() ? null : motion.fadeOut(row.id);
    const go = () => {
      motion.expect('remove');
      run(
        removeRow(id, row.id).then(
          () =>
            toast.push({
              message: isSection(row) ? 'Heading deleted.' : 'Row deleted.',
              action: { label: 'Undo', onClick: () => bringBack(row) },
            }),
          (err) => {
            fade?.cancel(); // it is still there
            throw err;
          },
        ),
      );
    };
    if (fade) afterAnimation(140, go);
    else go();
  };
  const removeTable = () =>
    run(
      deleteEntry(id).then(() => {
        toast.push({ message: `Moved "${entry.title}" to trash.`, action: { label: 'Undo', onClick: () => run(restoreEntry(id)) } });
        onDeleted();
      }),
    );

  const menuFor = (row) => {
    const i = all.findIndex((r) => r.id === row.id);
    return [
      ...(isSection(row) ? [] : [{ icon: PanelRightOpen, label: 'Open row', onClick: () => setPage(row.id) }]),
      { icon: Plus, label: 'Add row below', onClick: () => add({ afterId: row.id }) },
      { icon: Heading, label: 'Add heading above', onClick: () => add({ afterId: all[i - 1]?.id ?? null, section: '' }) },
      isSection(row)
        ? { icon: Rows3, label: 'Turn back into a row', onClick: () => pick.perform((t, now) => headingsToRows(t, [row.id], now), 'Turned back into a row.') }
        : { icon: Heading, label: 'Turn into heading', onClick: () => pick.perform((t, now) => rowsToHeadings(t, [row.id], now), 'Row turned into a heading.') },
      ...(isSection(row)
        ? []
        : [
            ...(row.timer
              ? [{ icon: Square, label: 'Stop timer', tone: 'orange', onClick: () => stopTimer(row) }]
              : work
                ? [{ icon: Play, label: 'Start timer', tone: 'green', onClick: () => startTimer(row) }]
                : []),
            { icon: Bell, label: rowReminders.has(row.id) ? 'Change reminder' : 'Remind me', onClick: () => setRemind(row) },
            ...(subject ? [{ icon: Repeat, label: 'Repeat this row…', tone: 'teal', onClick: () => setRepeating(repeatCells(table, row)) }] : []),
            ...(main ? [{ icon: History, label: `${main.name} history`, onClick: () => setHistory(row.id) }] : []),
          ]),
      { icon: ArrowUp, label: 'Move up', disabled: !!sorted || !!grouped || i === 0, onClick: () => move(row, -1) },
      { icon: ArrowDown, label: 'Move down', disabled: !!sorted || !!grouped || i === all.length - 1, onClick: () => move(row, 1) },
      { icon: Trash2, label: isSection(row) ? 'Delete heading' : 'Delete row', danger: true, onClick: () => remove(row) },
    ];
  };

  // The first column you type into, for a row that was just added.
  const numbers = numberColumn(table); // fills itself in, so it isn't where typing starts
  const typed = table.columns.filter((c) => (c.type === 'text' && c.id !== numbers?.id) || c.type === 'number');
  const fresh = added && all.find((r) => r.id === added); // what filled itself in needs no typing
  const firstTyped = (typed.find((c) => c.type === 'text' && !fresh?.cells?.[c.id]) || typed[0])?.id;

  // Columns with long texts get more room.
  const long = new Set(
    table.columns.filter((c) => c.type === 'text' && all.some((r) => !isSection(r) && (r.cells[c.id]?.length || 0) > LONG_TEXT)).map((c) => c.id),
  );

  // Every match is marked: what Find looks for, or else what you search the table for.
  const search = sought?.find ? sought : query.trim() ? { find: query.replace(/\s+/g, ' ').trim() } : null;
  const searchIn = (columnId) => (search && (!search.column || search.column === columnId) ? search : undefined);
  const hasMatch = (row, c) => {
    const here = (c.type === 'status' || c.type === 'date') && searchIn(c.id);
    return !!here && splitMatches(cellText(c, row.cells[c.id]), here.find, here).some((p) => p.match);
  };

  /** A cell, ready to change. On the row's own page (`onPage`) a click opens it, whatever is selected in the table. */
  const renderCell = (row, c, onPage = false) => {
    const value = row.cells[c.id];
    const save = (v) => {
      pick.remember();
      if (c === main) statusSetAt.current = Date.now();
      run(setCell(id, row.id, c.id, v).then(() => setSaved((s) => ({ cell: `${row.id} ${c.id}`, n: (s?.n || 0) + 1 }))));
    };
    if (c.type === 'status') return <StatusCell column={c} value={value} onSave={save} onEditStatuses={() => setDialog('columns')} />;
    if (c.type === 'date') return <DateInput className="cell-date" aria-label={c.name} value={value || ''} onChange={save} clearable />;
    return (
      <EditableText
        value={cellText(c, value)}
        shown={
          isFormula(value)
            ? showFormulas
              ? value
              : formatShown(calc.get(row.id, c.id)?.text ?? '', styleOf(row, c.id))
            : formatShown(cellText(c, value), styleOf(row, c.id))
        }
        className={isFormula(value) ? cx('is-formula', calc.get(row.id, c.id)?.error && 'is-formula-error') : undefined}
        label={c.name}
        numeric={c.type === 'number'}
        startOpen={!onPage && added === row.id && c.id === firstTyped}
        search={searchIn(c.id)}
        onSave={save}
        cell={{ rowId: row.id, colId: c.id }}
        onLink={askLink}
        spans={c.type === 'text' ? runsOf(row, c.id, value) : null}
        onSaveRich={
          c.type === 'text'
            ? (text, spans) => {
                pick.remember();
                run(
                  editTable(id, (t) => {
                    const at = t.rows.find((r) => r.id === row.id);
                    if (!at) return t;
                    const cells = { ...at.cells };
                    if (text === '') delete cells[c.id];
                    else cells[c.id] = text;
                    const next = withRuns({ ...at, cells, updatedAt: new Date().toISOString() }, c.id, text, spans);
                    return { ...t, rows: t.rows.map((r) => (r === at ? next : r)) };
                  }).then(() => setSaved((sv) => ({ cell: `${row.id} ${c.id}`, n: (sv?.n || 0) + 1 }))),
                );
              }
            : undefined
        }
        editing={onPage ? undefined : editing?.rowId === row.id && editing?.colId === c.id}
        seed={editing?.rowId === row.id && editing?.colId === c.id ? editing.seed : null}
        at={editing?.rowId === row.id && editing?.colId === c.id ? editing.at : null}
        onClose={(enter) => {
          if (onPage) return;
          setEditing(null);
          if (enter) pick.move(1, 0, false);
          document.querySelector(`[data-table="${id}"] .mtable-wrap`)?.focus({ preventScroll: true });
        }}
      />
    );
  };

  // In full screen the top part (progress, ribbon, search, formula bar) can fold away, so the table gets the room.
  const foldTop = (v) => {
    setTopFolded(v);
    localStorage.setItem('table-top-folded', v ? '1' : '0');
  };

  const todayChip = dateColumn && (
    <button type="button" className={cx('status-chip', byDay && 'is-active')} aria-pressed={byDay} title={`Rows with today in ${dateColumn.name}`} onClick={() => setOnlyToday(!byDay)}>
      <CalendarCheck size={14} aria-hidden /> Today <CountUp value={todayCount} />
    </button>
  );
  const lateChip = late.size > 0 && (
    <button type="button" className={cx('status-chip status--amber', byLate && 'is-active')} aria-pressed={byLate} title={`Waiting for ${plural(entry.waitDays, 'day')} or longer`} onClick={() => setOnlyLate(!byLate)}>
      <Clock size={14} aria-hidden /> Waiting too long <CountUp value={late.size} />
    </button>
  );

  return (
    <section className={cx('module-table', full && topFolded && 'is-top-folded')} aria-label={entry.title} data-table={id}>
      <header className="module-table__head">
        <div className="module-table__text">
          <h2 className="module-table__title">
            <SectionBadge icon={Table2} />
            {entry.title}
          </h2>
          {entry.subtitle && <p className="module-table__subtitle">{entry.subtitle}</p>}
        </div>
        <div className="module-table__actions">
          {!asSheet && (
            <button
              type="button"
              role="switch"
              aria-checked={work}
              className="work-switch"
              title={work ? 'Back to the plain table' : 'Show this table as a board, with a timer, hours and charts'}
              onClick={() => {
                pick.clear();
                setAddingIn(null);
                if (!work) setLook({ board: true });
                run(setWorkView(id, !work));
              }}
            >
              <span>Work view</span>
              <span className="work-switch__track" aria-hidden />
            </button>
          )}
          {full && (
            <IconButton
              tip
              size={18}
              icon={topFolded ? ChevronsDown : ChevronsUp}
              label={topFolded ? 'Show the top part' : 'Fold the top part away'}
              aria-pressed={topFolded}
              onClick={() => foldTop(!topFolded)}
            />
          )}
          {onFull && <IconButton tip size={18} icon={full ? Minimize2 : Maximize2} label={full ? 'Leave full screen (Esc)' : 'Full screen'} onClick={() => onFull(!full)} />}
          <ActionsMenu
            items={[
              { icon: asSheet ? Rows3 : Sheet, label: asSheet ? 'Show as classic table' : 'Show as spreadsheet', onClick: () => showAs(!asSheet) },
              { icon: ChartsIcon, label: 'Charts', tone: 'blue', hidden: !work || !all.length, onClick: () => setDialog('charts') },
              '-',
              { icon: Columns3, label: 'Columns and statuses', onClick: () => setDialog('columns') },
              { icon: Replace, label: 'Find and replace (Ctrl+H)', hidden: !all.length, onClick: () => setFinding((n) => (n || 0) + 1) },
              { icon: Heading, label: 'Add heading', onClick: () => add({ section: '' }) },
              { icon: NotebookPen, label: 'Daily log…', tone: 'teal', hidden: asSheet || (!dateColumn && !numbers && !main), onClick: () => setDialog('log') },
              { icon: CalendarRange, label: 'Weekly report', tone: 'blue', hidden: !dateColumn || !all.length, onClick: () => setDialog('report') },
              '-',
              { icon: FileUp, label: 'Import Excel', onClick: () => setDialog('import') },
              { icon: FileDown, label: filtered ? 'Export the filtered rows to Excel' : 'Export to Excel', onClick: () => excel.exportTables([toExport], entry.title, filtered ? `Exported the ${plural(toExport.table.rows.filter((r) => !isSection(r)).length, 'row')} shown by the filter.` : null) },
              { icon: Share2, label: filtered ? 'Share the filtered rows as Excel' : 'Share as Excel', hidden: !excel.canShare, onClick: () => excel.shareTables([toExport], entry.title) },
              '-',
              { icon: Pencil, label: 'Rename table', onClick: () => setDialog('rename') },
              { icon: Trash2, label: 'Delete table', danger: true, onClick: removeTable },
            ]}
          />
        </div>
      </header>

      {/* A table without a status in use still has All and Today, once it has dates. */}
      {!(summary.used && summary.total > 0) && dateColumn && all.length > 0 && !asSheet && (
        <div className="module-table__progress">
          <div className="status-filter" role="group" aria-label="Show by day">
            <button type="button" className={cx('status-chip', !byDay && 'is-active')} aria-pressed={!byDay} onClick={() => setOnlyToday(false)}>
              All <CountUp value={summary.total} />
            </button>
            {todayChip}
          </div>
        </div>
      )}

      {summary.used && summary.total > 0 && (
        <div className="module-table__progress">
          <StatusBar counts={summary.counts} total={summary.total} />
          {/* In the spreadsheet, Data → Filter does this; the chips only filter the classic table. */}
          {!asSheet && (
          <div className="status-filter" role="group" aria-label={`Show by ${main.name}`}>
            <button type="button" className={cx('status-chip', !filter && !byDay && !byLate && 'is-active')} aria-pressed={!filter && !byDay && !byLate} onClick={() => { setStatus(null); setOnlyToday(false); setOnlyLate(false); }}>
              All <CountUp value={summary.total} />
            </button>
            {summary.counts.map(({ option, count }) => (
              <button
                key={option.id}
                type="button"
                className={cx('status-chip', `status--${option.color}`, filter === option.id && 'is-active')}
                aria-pressed={filter === option.id}
                onClick={() => setStatus(filter === option.id ? null : option.id)}
              >
                <span className="status-dot" aria-hidden /> {option.label} <CountUp value={count} />
              </button>
            ))}
            {summary.none > 0 && (
              <button type="button" className={cx('status-chip', filter === 'none' && 'is-active')} aria-pressed={filter === 'none'} onClick={() => setStatus(filter === 'none' ? null : 'none')}>
                Not set <CountUp value={summary.none} />
              </button>
            )}
            {todayChip}
            {lateChip}
          </div>
          )}
        </div>
      )}

      {asSheet ? (
        <SheetGrid entry={entry} />
      ) : (
        <>
      {!asBoard && <TableRibbon
        entry={entry}
        pick={pick}
        rows={visible}
        look={look}
        onLook={setLook}
        sorted={view.sort}
        onSort={(column, dir) => setView({ ...view, sort: { column, dir } })}
        filtered={filters.length > 0}
        onClearFilters={() => setView({ ...view, sort: null, filters: {} })}
        onFilter={() => setDialog('view')}
        onFind={() => setFinding((n) => (n || 0) + 1)}
        onColumns={() => setDialog('columns')}
        hidden={hidden}
        onHideCols={hideCols}
        onShowCols={showCols}
        freezeTo={freezeTo}
        onImport={() => setDialog('import')}
        onReplace={() => setDialog('replace')}
        onLink={askLink}
        onHeading={() => {
          const at = pick.active ? visible[pick.active[0]] : null;
          const i = at ? all.findIndex((x) => x.id === at.id) : -1;
          add(i >= 0 ? { afterId: all[i - 1]?.id ?? null, section: '' } : { section: '' });
        }}
        onSheet={() => showAs(true)}
        full={full}
        onFull={onFull}
      />}
      <TimerBar rows={running(table)} about={aboutRow} onStop={(row) => stopTimer(row)} onDrop={(row) => stopTimer(row, true)} />
      <div className="module-table__tools">
        {all.length > 0 && (
          <div className="notes-search module-table__search">
            <Search size={16} aria-hidden />
            <input className="input input--bare" type="search" placeholder="Search this table" aria-label="Search this table" value={query} onChange={(e) => setQuery(e.target.value)} />
            {query && (
              <button type="button" className="notes-search__clear" onClick={() => setQuery('')} aria-label="Clear search">
                <X size={14} aria-hidden />
              </button>
            )}
          </div>
        )}
        {all.length > 0 && (
          <>
            <IconButton tip size={18} icon={ListFilter} className="module-table__view" label="Sort and filter" onClick={() => setDialog('view')} />
            <Button icon={ClipboardCopy} className="btn--tinted status--teal" title="Copy the rows showing as a list, to paste in a message" onClick={copyUpdate}>
              Copy update
            </Button>
            {!asSheet && !asBoard && chartGroups(table).length > 0 && (
              <Button icon={Group} className="btn--tinted status--purple" title="Put the rows under headings, such as the status or the week" onClick={() => setDialog('group')}>
                Group
              </Button>
            )}
            {work && main && (
              <Segmented
                className="table-as"
                label="Show as"
                value={asBoard ? 'board' : 'table'}
                options={[{ value: 'table', label: 'Table', icon: Table2, colour: 'blue' }, { value: 'board', label: 'Board', icon: Kanban, colour: 'orange' }]}
                onChange={(v) => {
                  pick.clear();
                  setLook({ board: v === 'board' });
                }}
              />
            )}
          </>
        )}
        <Button variant="primary" icon={Plus} onClick={() => (asBoard && subject ? setAddingIn(main.options[0].id) : add())}>
          Add row
        </Button>
      </div>

      {work && <TimeTotals table={table} rows={shown} text={textOf} onOpen={() => setDialog('hours')} />}

      {(sorted || filtered || hidden.size > 0 || (grouped && !asBoard)) && (
        <div className="view-chips" role="group" aria-label="Sorting and filters in use">
          {grouped && !asBoard && (
            <button type="button" className="status-chip is-active" onClick={() => setView({ ...view, group: null, folded: {} })} aria-label={`Stop grouping by ${groupName}`}>
              Grouped by {groupName} <X size={12} aria-hidden />
            </button>
          )}
          {sorted && (
            <button type="button" className="status-chip is-active" onClick={() => setView({ ...view, sort: null })} aria-label={`Stop sorting by ${sorted.name}`}>
              {sorted.name}: {SORT_LABELS[sorted.type][view.sort.dir === 'desc' ? 1 : 0].replace('Sort ', '')} <X size={12} aria-hidden />
            </button>
          )}
          {filters.map(({ column }) => (
            <button key={column.id} type="button" className="status-chip is-active" onClick={() => clearFilter(column.id)} aria-label={`Clear the filter on ${column.name}`}>
              Filtered by {column.name} <X size={12} aria-hidden />
            </button>
          ))}
          {hidden.size > 0 && (
            <button type="button" className="status-chip is-active" onClick={() => showCols()} aria-label="Show the hidden columns" title={shownColsTitle}>
              {plural(hidden.size, 'column')} hidden <Eye size={12} aria-hidden />
            </button>
          )}
          {filtered && (
            <>
              <span className="view-chips__count" role="status">
                {rowCount(shown)} of {plural(allRowCount(table), 'row')}
              </span>
              <Button size="sm" variant="ghost" icon={FilterX} onClick={showAll}>
                Clear filters
              </Button>
            </>
          )}
        </div>
      )}

      {shown.length > 0 && !asBoard && (
        <FormulaBar
          table={table}
          rows={visible}
          pick={pick}
          onSave={(rowId, colId, v) => {
            pick.remember();
            run(setCell(id, rowId, colId, v));
          }}
        />
      )}
      {asBoard && all.length > 0 ? (
        <TableBoard
          table={table}
          column={main}
          rows={shown}
          only={filter}
          text={textOf}
          about={aboutRow}
          adding={addingIn}
          onAdding={setAddingIn}
          menu={(row) => <RowMenu label="Row actions" items={[...main.options.filter((o) => o.id !== row.cells[main.id]).map((o) => ({ icon: ArrowRight, label: `Move to ${o.label}`, tone: MOVE_TONES[o.color] || o.color, onClick: () => moveCard(row.id, o.id) })), ...menuFor(row).filter((x) => !['Move up', 'Move down', 'Add row below', 'Add heading above', 'Turn into heading'].includes(x.label))]} />}
          onMove={moveCard}
          onAdd={(status, value) => run(addRow(id, { cells: { [main.id]: status, [subject.id]: value } }))}
          onOpen={(rowId) => {
            setLook({ board: false });
            showAll();
            setLimit((n) => Math.max(n, layOut(viewRows(table, { sort: view.sort }), {}).findIndex((r) => r.id === rowId) + 1));
            setMarked(rowId);
            setTimeout(() => setMarked(null), 2600);
          }}
        />
      ) : shown.length === 0 ? (
        <div className="module-table__none">
          {filtered ? (
            <EmptyState
              icon={SearchX}
              title="No rows match"
              compact
              action={
                <Button
                  size="sm"
                  onClick={showAll}
                >
                  Show all rows
                </Button>
              }
            />
          ) : (
            <EmptyState icon={TableProperties} title="No rows yet" compact>
              Add the first row, or change the columns to what you want to track.
            </EmptyState>
          )}
        </div>
      ) : (
        <div
          className={cx('mtable-wrap', pick.selecting && 'is-selecting', pick.painting && 'is-painting', look.freezeHead && 'is-freeze-head', lastFrozen >= 0 && 'has-frozen', look.grid && 'has-grid')}
          style={look.zoom && look.zoom !== 100 ? { zoom: look.zoom / 100 } : undefined}
          {...pick.gridProps}
        >
          <table
            className={cx('mtable', resize.widths && 'is-sized')}
            style={resize.widths && { '--table-width': `${resize.widths.reduce((a, b, i) => (hiddenAt.has(i) ? a : a + b), MENU_WIDTH)}px` }}
          >
            {resize.widths && (
              <colgroup>
                {resize.widths.map((w, i) => (hiddenAt.has(i) ? null : <col key={table.columns[i]?.id ?? i} style={{ width: w }} />))}
                <col style={{ width: MENU_WIDTH }} />
              </colgroup>
            )}
            <thead>
              <tr ref={resize.headRef}>
                {table.columns.map((c, i) => hidden.has(c.id) ? null : (
                  <th key={c.id} data-col={i} data-id={c.id} scope="col" onPointerDown={(e) => colDrag.start(e, c.id)} className={cx(`is-${c.type}`, frozenProps(i)?.className, colDrag.drag?.id === c.id && 'is-dragged', colDrag.drag?.over === c.id && colDrag.drag.over !== colDrag.drag.id && (colDrag.drag.after ? 'is-drop-after' : 'is-drop-before'))} style={frozenProps(i) ? { left: frozenProps(i).left } : undefined} aria-sort={sorted === c ? (view.sort.dir === 'desc' ? 'descending' : 'ascending') : undefined}>
                    <span className="mtable__name">
                      <span {...pick.colHeadProps(i)}>{c.name}</span>
                      <ColumnMenu
                        table={table}
                        column={c}
                        view={view}
                        onChange={setView}
                        onHide={() => hideCols([c.id])}
                        frozen={freezeTo === i}
                        onFreeze={() => setLook({ freezeTo: freezeTo === i ? null : c.id, freezeCol: false })}
                      />
                    </span>
                    <span
                      role="separator"
                      aria-orientation="vertical"
                      aria-label={`Width of ${c.name}`}
                      tabIndex={0}
                      className="mtable__resize"
                      title="Drag to change the width. Double-click to reset all widths."
                      onPointerDown={(e) => resize.start(e, i)}
                      onKeyDown={(e) => resize.onKeyDown(e, i)}
                      onDoubleClick={() => run(setColumnWidths(id, null))}
                    />
                  </th>
                ))}
                <th className="mtable__menu" aria-label="Row actions" />
              </tr>
            </thead>
            <tbody ref={motion.ref}>
              {visible.map((row, r) =>
                row.group ? (
                  <tr key={row.id} data-row={row.id} className="mtable__section mtable__group">
                    <th colSpan={shownCols.length + 1} scope="colgroup">
                      <button type="button" className={cx('group-head', row.group.color && `status--${row.group.color}`)} aria-expanded={!row.group.folded} onClick={() => foldGroup(row.group.key)}>
                        {row.group.folded ? <ChevronRight size={16} aria-hidden /> : <ChevronDown size={16} aria-hidden />}
                        {row.group.color && <span className="status-dot" aria-hidden />}
                        <span>{row.section}</span>
                        <span className="group-head__count">
                          {plural(row.group.count, 'row')}
                          {row.group.hours > 0 && ` · ${row.group.hours} h`}
                        </span>
                      </button>
                    </th>
                  </tr>
                ) : isSection(row) ? (
                  <tr key={row.id} data-row={row.id} className={cx('mtable__section', row.id === marked && 'is-marked')} ref={rowRef(row)}>
                    <th colSpan={shownCols.length} scope="colgroup" className={isFound(row, null) ? 'is-found' : undefined} ref={isFound(row, null) ? foundRef : undefined}>
                      <EditableText value={row.section} label="Heading" placeholder="Untitled heading" startOpen={added === row.id} search={searchIn(null)} onSave={(v) => run(setSection(id, row.id, v))} />
                    </th>
                    <td {...pick.rowHeadProps(r)} className={cx('mtable__menu', pick.rowHeadProps(r).className)}>
                      <RowMenu label="Heading actions" items={menuFor(row)} />
                    </td>
                  </tr>
                ) : (
                  <tr key={row.id} data-row={row.id} className={cx(row.id === marked && 'is-marked', row.fill && 'has-fill')} ref={rowRef(row)}>
                    {table.columns.map((c, ci) => {
                      const merge = merges.get(`${r}:${ci}`);
                      if (merge === 'covered') return null;
                      const span = merge?.colSpan ? shownSpan(ci, merge.colSpan) : 1;
                      if (span === 0 || (!merge?.colSpan && hidden.has(c.id))) return null;
                      // A merged cell that runs past the frozen columns scrolls with the rest.
                      const fz = merge?.colSpan && ci + merge.colSpan - 1 > lastFrozen ? null : frozenProps(ci);
                      const cellCss = cssFor({ ...styleOf(row, c.id), ...ruled.get(`${row.id} ${c.id}`) }, row.fill);
                      // A frozen cell needs a solid ground under its (see-through) colour, or the cells scrolling under it show.
                      if (fz && cellCss?.background) cellCss.background = `linear-gradient(${cellCss.background}, ${cellCss.background}), var(--surface)`;
                      return (
                      <td key={c.id} {...pick.cellProps(r, ci)} rowSpan={merge?.rowSpan} colSpan={merge?.colSpan ? span : undefined} style={fz ? { ...cellCss, left: fz.left } : cellCss} className={cx(pick.cellProps(r, ci).className, fz?.className, merge && 'is-merged', `is-${c.type}`, long.has(c.id) && 'is-long', isFound(row, c.id) && 'is-found', saved?.cell === `${row.id} ${c.id}` && `is-saved is-saved--${saved.n % 2}`, hasMatch(row, c) && 'has-match')} ref={isFound(row, c.id) ? foundRef : undefined} data-label={c.name}>
                        {renderCell(row, c)}
                        {row.images?.[c.id]?.length > 0 && (
                          <button
                            type="button"
                            className="cell-img"
                            title={row.images[c.id].length === 1 ? `Open the picture: ${row.images[c.id][0].name}` : `Open the ${row.images[c.id].length} pictures`}
                            aria-label={row.images[c.id].length === 1 ? 'Open the picture' : `Open the ${row.images[c.id].length} pictures`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setViewing({ rowId: row.id, colId: c.id });
                            }}
                          >
                            <ImageIcon size={13} aria-hidden />
                            {row.images[c.id].length > 1 && <span>{row.images[c.id].length}</span>}
                          </button>
                        )}
                        {c === (subject || table.columns[0]) && rowReminders.has(row.id) && (
                          <button
                            type="button"
                            className={cx('cell-img cell-bell', row.images?.[c.id]?.length > 0 && 'is-beside')}
                            title={`Reminder: ${formatMoment(nextReminderAt(rowReminders.get(row.id)), todayKey)}`}
                            aria-label={`Reminder ${formatMoment(nextReminderAt(rowReminders.get(row.id)), todayKey)}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setRemind(row);
                            }}
                          >
                            <Bell size={13} aria-hidden />
                          </button>
                        )}
                        {c === main && late.has(row.id) && (
                          <span className="cell-wait" title={`Waiting for ${plural(late.get(row.id), 'day')}`}>
                            <Clock size={12} aria-hidden /> {plural(late.get(row.id), 'day')}
                          </span>
                        )}
                        {row.comments?.[c.id]?.length > 0 && (
                          <button
                            type="button"
                            className="cell-note"
                            title={row.comments[c.id].map((x) => (x.by ? `${x.by}: ${x.text}` : x.text)).join('\n')}
                            aria-label={`Open ${plural(row.comments[c.id].length, 'comment')} on ${c.name}`}
                            onPointerDown={(e) => e.stopPropagation()}
                            onDoubleClick={(e) => e.stopPropagation()}
                            onClick={(e) => {
                              e.stopPropagation();
                              setComment({ rowId: row.id, colId: c.id });
                            }}
                          />
                        )}
                        {pick.corner(r, ci)}
                        {c.type !== 'status' && saved?.cell === `${row.id} ${c.id}` && <Check key={saved.n} size={14} strokeWidth={3} className="saved-tick" aria-hidden />}
                      </td>
                      );
                    })}
                    <td {...pick.rowHeadProps(r)} className={cx('mtable__menu', pick.rowHeadProps(r).className)}>
                      <RowMenu label="Row actions" items={menuFor(row)} />
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {laid.length > limit && (
            <button type="button" className="mtable__more" onClick={() => setLimit(limit + PAGE)}>
              Show {plural(Math.min(PAGE, laid.length - limit), 'more row', 'more rows')} of {laid.length - limit}
            </button>
          )}
        </div>
      )}

        </>
      )}

      {pick.ui}
      {page && (() => {
        const order = laid.filter((r) => !isSection(r));
        const row = all.find((r) => r.id === page && !isSection(r));
        const place = order.findIndex((r) => r.id === page);
        if (!row) return null;
        return (
          <RowPage
            key={page}
            tableId={id}
            table={table}
            row={row}
            title={aboutRow(row)}
            main={main}
            field={(r, c) => renderCell(r, c, true)}
            place={Math.max(0, place)}
            count={Math.max(order.length, 1)}
            step={(by) => setPage(order[place + by]?.id ?? page)}
            onPicture={(image) => setViewing({ rowId: page, colId: image.colId, image: image.id })}
            onComment={(colId) => setComment({ rowId: page, colId })}
            onClose={() => setPage(null)}
          />
        );
      })()}
      {comment && (() => {
        const row = all.find((r) => r.id === comment.rowId);
        const column = table.columns.find((c) => c.id === comment.colId);
        if (!row || !column) return null;
        return (
          <CommentDialog
            name={column.name}
            comments={row.comments?.[column.id] || []}
            onAdd={(words) => changeComments(row.id, column.id, (list, now) => [...list, { id: newId(), at: now, ...(settings.name ? { by: settings.name } : {}), text: words }], 'Comment added.')}
            onRemove={(x) => changeComments(row.id, column.id, (list) => list.filter((y) => y.id !== x.id), 'Comment deleted. Ctrl+Z brings it back.')}
            onClose={() => {
              setComment(null);
              if (!page) setTimeout(pick.focusGrid, 0);
            }}
          />
        );
      })()}
      {(dialog === 'log' || repeating) && (
        <LogSettingsDialog
          entry={entry}
          start={repeating}
          onClose={() => {
            setDialog(null);
            setRepeating(null);
          }}
        />
      )}
      {dialog === 'report' && <WeekReportDialog title={entry.title} table={table} text={textOf} onClose={() => setDialog(null)} />}
      {dialog === 'group' && (
        <GroupDialog
          options={chartGroups(table)}
          value={grouped}
          status={main?.id}
          preview={(by) =>
            groupRows(table, all, by, { today: todayKey, weekStartsOn: settings.weekStartsOn, text: textOf })
              .filter((r) => r.group)
              .map((r) => ({ name: r.section, color: r.group.color }))
          }
          onPick={(by) => setView({ ...view, group: by, folded: {} })}
          onClose={() => setDialog(null)}
        />
      )}
      {viewing && (() => {
        const row = table.rows.find((x) => x.id === viewing.rowId);
        const column = table.columns.find((x) => x.id === viewing.colId);
        // Two or more in the row: all of them, the ones of the chosen cell first.
        const byColumn = [column, ...table.columns.filter((x) => x !== column)].flatMap((x) => (row?.images?.[x?.id] || []).map((image) => ({ ...image, colId: x.id, column: x.name })));
        const across = byColumn.length > 1 && new Set(byColumn.map((x) => x.colId)).size > 1;
        const images = across ? byColumn : byColumn.filter((x) => x.colId === viewing.colId).map((x) => ({ ...x, column: null }));
        return (
          <CellImageViewer
            tableId={id}
            images={images}
            start={viewing.image}
            onText={(image, words) => {
              // In the picture's own cell when that holds text, else in the row's main text.
              const to = table.columns.find((x) => x.id === image.colId && x.type === 'text') || subject;
              if (!to) return Promise.resolve(toast.push({ message: 'This table has no text column to put it in. Use Copy.' }));
              return pick.perform((t, now) => ({
                ...t,
                rows: t.rows.map((x) => {
                  if (x.id !== viewing.rowId) return x;
                  const before = String(x.cells[to.id] ?? '');
                  const next = before ? `${before}\n${words}` : words;
                  return withRuns({ ...x, cells: { ...x.cells, [to.id]: cleanValue(to, next) }, updatedAt: now }, to.id, next, runsOf(x, to.id, before));
                }),
              }), `Added to ${to.name}. Ctrl+Z takes it out again.`);
            }}
            title={across ? `${images.length} pictures in this row` : images.length > 1 ? `${column?.name || 'Cell'}: ${images.length} pictures` : column?.name || 'Picture'}
            onDraw={async (image, file) => {
              const [stored] = await storeImages(id, [file]);
              await pick.perform((t, now) => withImageReplaced(t, viewing.rowId, image.colId, image.id, stored, now), 'Drawing saved. Ctrl+Z brings the old picture back.');
            }}
            onRemove={(image) => pick.perform((t, now) => withoutImage(t, viewing.rowId, image.colId, image.id, now), 'Picture removed. Ctrl+Z brings it back.')}
            onClose={() => setViewing(null)}
          />
        );
      })()}
      {(dialog === 'charts' || dialog === 'hours') && (
        <TableChartsDialog table={table} rows={shown} filtered={filtered} text={textOf} hours={dialog === 'hours'} onClose={() => setDialog(null)} />
      )}
      {linking && (
        <LinkDialog
          text={linking.shown}
          href={linking.href}
          onSave={saveLink}
          onRemove={linking.saved ? () => saveLink(linking.shown, null) : null}
          onClose={() => {
            setLinking(null);
            setTimeout(pick.focusGrid, 0); // the menu it was opened from is gone; Ctrl+Z goes on in the table
          }}
        />
      )}
      {cheers > 0 && <Confetti key={cheers} screen />}
      {finding && (
        <FindReplace
          id={id}
          table={findTable}
          rows={shown}
          current={foundCell}
          onShow={showFound}
          onSearch={setSought}
          focusKey={finding}
          onClose={() => {
            setFinding(null);
            setFoundCell(null);
          }}
        />
      )}
      {remind && (
        <ReminderEditor
          reminder={rowReminders.get(remind.id)}
          start={{ title: aboutRow(remind).slice(0, LIMITS.taskTitle), dueDate: addDaysKey(todayKey, 1), dueTime: '09:00' }}
          extra={{ tableRow: { table: id, row: remind.id } }}
          onClose={() => setRemind(null)}
        />
      )}
      {history && main && all.some((r) => r.id === history) && (
        <RowHistoryDialog row={all.find((r) => r.id === history)} column={main} about={aboutRow(all.find((r) => r.id === history), true)} onClose={() => setHistory(null)} />
      )}
      {dialog === 'import' && <ImportDialog entry={entry} onImport={() => motion.expect('import')} onClose={() => setDialog(null)} />}
      {dialog === 'replace' && <ReplaceDialog moduleId={entry.moduleId} tables={[entry]} single onClose={() => setDialog(null)} onReplaced={(added) => onReplaced?.(added[0])} />}
      {dialog === 'view' && <SortFilterDialog table={table} view={view} onChange={setView} onClose={() => setDialog(null)} />}
      {dialog === 'columns' && <ColumnsDialog entry={entry} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && <RenameDialog entry={entry} onClose={() => setDialog(null)} />}
    </section>
  );
}
