import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown, ArrowUp, Columns3, Heading, MoreHorizontal, Pencil, Plus, Search, SearchX, TableProperties, Trash2, X,
} from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import {
  addRow, bringBackRow, deleteEntry, moveRow, removeRow, restoreEntry, setCell, setSection,
} from '../../services/moduleService';
import { cellText, isSection, liveRows, mainColumn, progress, visibleRows } from '../../utils/tables';
import { cx, plural } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { EmptyState } from '../ui/misc';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';
import { ColumnsDialog } from './ColumnsDialog';
import { RenameDialog } from './ModuleDialogs';
import { StatusBar } from './StatusBar';

const PAGE = 150; // rows shown at a time
const LONG_TEXT = 80;
const EDIT_STATUSES = 'edit-statuses';

/** Text that turns into a field when you click it. Enter saves, Shift+Enter starts a new line, Escape cancels. */
function EditableText({ value, label, placeholder = '', startOpen = false, numeric = false, className, onSave }) {
  const [draft, setDraft] = useState(startOpen ? value : null);
  const cancelled = useRef(false);
  const open = () => {
    cancelled.current = false;
    setDraft(value);
  };
  if (draft === null) {
    return (
      <div
        role="button"
        tabIndex={0}
        className={cx('cell-text', !value && 'is-empty', className)}
        aria-label={`${label}: ${value || 'empty'}`}
        onClick={() => {
          if (window.getSelection().isCollapsed) open(); // selecting text to copy isn't a click
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== 'F2') return;
          e.preventDefault();
          open();
        }}
      >
        {value || placeholder}
      </div>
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
          e.target.blur();
        }
      }}
      onBlur={() => {
        setDraft(null);
        if (!cancelled.current && draft !== value) onSave(draft);
      }}
    />
  );
}

function StatusCell({ column, value, onSave, onEditStatuses }) {
  const option = column.options.find((o) => o.id === value);
  return (
    <Select
      className={cx('status-pick', option && `status--${option.color}`)}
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

function RowMenu({ label, items }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton ref={ref} icon={MoreHorizontal} label={label} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list" role="menu">
          {items.map(({ icon: Icon, label: text, onClick, danger, disabled }) => (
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
              <Icon size={14} aria-hidden />
              <span className="option__label">{text}</span>
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

/** One table of a module: its progress, search, and rows you can edit in place. */
export function TableView({ entry, onDeleted }) {
  const toast = useToast();
  const { id, table } = entry;
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(null);
  const [dialog, setDialog] = useState(null); // 'columns' | 'rename'
  const [added, setAdded] = useState(null); // the row just added: its first cell opens for typing
  const [limit, setLimit] = useState(PAGE);
  const addedRef = useRef(null);

  const summary = progress(table);
  const main = mainColumn(table);
  const all = liveRows(table);
  // Once the status you filter by is gone, show everything again.
  const filter = status === 'none' ? (summary.none ? 'none' : null) : summary.counts.some((c) => c.option.id === status) ? status : null;
  const shown = visibleRows(table, { query, status: filter });
  const filtered = !!query.trim() || !!filter;

  useEffect(() => {
    if (added) addedRef.current?.scrollIntoView({ block: 'nearest' });
  }, [added, shown.length]);

  const run = (promise) => promise.catch((err) => toast.error(err.message));
  const add = (options) =>
    run(
      addRow(id, options).then((row) => {
        setQuery('');
        setStatus(null);
        if (!options?.afterId && options?.afterId !== null) setLimit((n) => Math.max(n, all.length + 1));
        setAdded(row.id);
      }),
    );
  const remove = (row) =>
    run(
      removeRow(id, row.id).then(() =>
        toast.push({
          message: isSection(row) ? 'Heading deleted.' : 'Row deleted.',
          action: { label: 'Undo', onClick: () => run(bringBackRow(id, row.id)) },
        }),
      ),
    );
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
      { icon: Plus, label: 'Add row below', onClick: () => add({ afterId: row.id }) },
      { icon: Heading, label: 'Add heading above', onClick: () => add({ afterId: all[i - 1]?.id ?? null, section: '' }) },
      { icon: ArrowUp, label: 'Move up', disabled: i === 0, onClick: () => run(moveRow(id, row.id, -1)) },
      { icon: ArrowDown, label: 'Move down', disabled: i === all.length - 1, onClick: () => run(moveRow(id, row.id, 1)) },
      { icon: Trash2, label: isSection(row) ? 'Delete heading' : 'Delete row', danger: true, onClick: () => remove(row) },
    ];
  };

  // The first column you type into, for a row that was just added.
  const typed = table.columns.filter((c) => c.type === 'text' || c.type === 'number');
  const firstTyped = (typed.find((c) => c.type === 'text') || typed[0])?.id;

  // Columns with long texts get more room.
  const long = new Set(
    table.columns.filter((c) => c.type === 'text' && all.some((r) => !isSection(r) && (r.cells[c.id]?.length || 0) > LONG_TEXT)).map((c) => c.id),
  );

  const renderCell = (row, c) => {
    const value = row.cells[c.id];
    const save = (v) => run(setCell(id, row.id, c.id, v));
    if (c.type === 'status') return <StatusCell column={c} value={value} onSave={save} onEditStatuses={() => setDialog('columns')} />;
    if (c.type === 'date') return <DateInput className="cell-date" aria-label={c.name} value={value || ''} onChange={save} clearable />;
    return (
      <EditableText
        value={cellText(c, value)}
        label={c.name}
        numeric={c.type === 'number'}
        startOpen={added === row.id && c.id === firstTyped}
        onSave={save}
      />
    );
  };

  return (
    <section className="module-table" aria-label={entry.title}>
      <header className="module-table__head">
        <div className="module-table__text">
          <h2 className="module-table__title">{entry.title}</h2>
          {entry.subtitle && <p className="module-table__subtitle">{entry.subtitle}</p>}
        </div>
        <div className="module-table__actions">
          <Button size="sm" icon={Columns3} onClick={() => setDialog('columns')}>
            Columns and statuses
          </Button>
          <IconButton icon={Pencil} label="Edit table title" onClick={() => setDialog('rename')} />
          <IconButton icon={Trash2} tone="danger" label="Delete table" onClick={removeTable} />
        </div>
      </header>

      {summary.column && summary.total > 0 && (
        <div className="module-table__progress">
          <StatusBar counts={summary.counts} total={summary.total} />
          <div className="status-filter" role="group" aria-label={`Show by ${main.name}`}>
            <button type="button" className={cx('status-chip', !filter && 'is-active')} aria-pressed={!filter} onClick={() => setStatus(null)}>
              All <b>{summary.total}</b>
            </button>
            {summary.counts.map(({ option, count }) => (
              <button
                key={option.id}
                type="button"
                className={cx('status-chip', `status--${option.color}`, filter === option.id && 'is-active')}
                aria-pressed={filter === option.id}
                onClick={() => setStatus(filter === option.id ? null : option.id)}
              >
                <span className="status-dot" aria-hidden /> {option.label} <b>{count}</b>
              </button>
            ))}
            {summary.none > 0 && (
              <button type="button" className={cx('status-chip', filter === 'none' && 'is-active')} aria-pressed={filter === 'none'} onClick={() => setStatus(filter === 'none' ? null : 'none')}>
                Not set <b>{summary.none}</b>
              </button>
            )}
          </div>
        </div>
      )}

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
        <Button icon={Heading} onClick={() => add({ section: '' })}>
          Add heading
        </Button>
        <Button variant="primary" icon={Plus} onClick={() => add()}>
          Add row
        </Button>
      </div>

      {shown.length === 0 ? (
        <div className="module-table__none">
          {filtered ? (
            <EmptyState
              icon={SearchX}
              title="No rows match"
              compact
              action={
                <Button
                  size="sm"
                  onClick={() => {
                    setQuery('');
                    setStatus(null);
                  }}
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
        <div className="mtable-wrap">
          <table className="mtable">
            <thead>
              <tr>
                {table.columns.map((c) => (
                  <th key={c.id} scope="col" className={`is-${c.type}`}>
                    {c.name}
                  </th>
                ))}
                <th className="mtable__menu" aria-label="Row actions" />
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, limit).map((row) =>
                isSection(row) ? (
                  <tr key={row.id} className="mtable__section" ref={row.id === added ? addedRef : undefined}>
                    <th colSpan={table.columns.length} scope="colgroup">
                      <EditableText value={row.section} label="Heading" placeholder="Untitled heading" startOpen={added === row.id} onSave={(v) => run(setSection(id, row.id, v))} />
                    </th>
                    <td className="mtable__menu">
                      <RowMenu label="Heading actions" items={menuFor(row)} />
                    </td>
                  </tr>
                ) : (
                  <tr key={row.id} ref={row.id === added ? addedRef : undefined}>
                    {table.columns.map((c) => (
                      <td key={c.id} className={cx(`is-${c.type}`, long.has(c.id) && 'is-long')} data-label={c.name}>
                        {renderCell(row, c)}
                      </td>
                    ))}
                    <td className="mtable__menu">
                      <RowMenu label="Row actions" items={menuFor(row)} />
                    </td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
          {shown.length > limit && (
            <button type="button" className="mtable__more" onClick={() => setLimit(limit + PAGE)}>
              Show {plural(Math.min(PAGE, shown.length - limit), 'more row', 'more rows')} of {shown.length - limit}
            </button>
          )}
        </div>
      )}

      {dialog === 'columns' && <ColumnsDialog entry={entry} onClose={() => setDialog(null)} />}
      {dialog === 'rename' && <RenameDialog entry={entry} onClose={() => setDialog(null)} />}
    </section>
  );
}
