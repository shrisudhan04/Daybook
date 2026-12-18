import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowDownAZ, ArrowUp, ArrowUpZA, Check, ChevronDown, EyeOff, Filter, FilterX, ListRestart, Minus, PanelLeft } from 'lucide-react';
import { BLANK, conditionProblem, CONDITIONS, filterChoices, SORT_LABELS } from '../../utils/tableView';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';
import { MenuIcon } from '../ui/MenuIcon';

const MOST_SHOWN = 300;
const NO_CONDITION = 'none';

export function CheckItem({ checked, mixed = false, children, onClick }) {
  const Icon = mixed ? Minus : Check;
  return (
    <button type="button" role="checkbox" aria-checked={mixed ? 'mixed' : checked} className="check-item" onClick={onClick}>
      <span className={cx('check-item__box', (checked || mixed) && 'is-on')} aria-hidden>
        {(checked || mixed) && <Icon size={12} strokeWidth={3} />}
      </span>
      {children}
    </button>
  );
}

/** Sorting and filtering by one column, as in Excel's column menu. `onChange(view)` gets the new sort and filters. */
function SortFilterPanel({ table, column, view, onChange, onClose, onHide, frozen, onFreeze }) {
  const { sort, filters = {} } = view;
  const filter = filters[column.id]?.type === column.type ? filters[column.id] : null;
  const errorId = useId();
  const choices = useMemo(() => filterChoices(table, column, filters), [table, column, filters]);
  const start = useMemo(() => new Set(filter?.values || choices.map((c) => c.key)), [filter, choices]);
  const [op, setOp] = useState(filter?.op || NO_CONDITION);
  const [value, setValue] = useState(filter?.value || '');
  const [value2, setValue2] = useState(filter?.value2 || '');
  const [tried, setTried] = useState(false);
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState(start);

  const text = search.trim().toLowerCase();
  const name = (c) => c.label || '(Blanks)';
  const matching = (t) => choices.filter((c) => name(c).toLowerCase().includes(t));
  const listed = text ? matching(text) : choices;
  const on = listed.filter((c) => picked.has(c.key)).length;
  const problem = op === NO_CONDITION ? '' : conditionProblem(column, { op, value, value2 });

  const sortBy = (dir) => {
    onChange({ ...view, sort: dir && { column: column.id, dir } });
    onClose();
  };
  const filterBy = (next) => {
    const others = { ...filters };
    delete others[column.id];
    onChange({ ...view, filters: next ? { ...others, [column.id]: { type: column.type, ...next } } : others });
    onClose();
  };
  const apply = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (op !== NO_CONDITION) {
      if (problem) setTried(true);
      else filterBy({ op, value, ...(op === 'between' ? { value2 } : {}) });
    } else if (on) {
      const values = listed.filter((c) => picked.has(c.key)).map((c) => c.key);
      filterBy(values.length === choices.length ? null : { values });
    }
  };
  const toggle = (key) => {
    const next = new Set(picked);
    if (!next.delete(key)) next.add(key);
    setPicked(next);
  };
  const [up, down] = SORT_LABELS[column.type];
  const sorted = sort?.column === column.id ? sort.dir : null;
  const operand = (label, current, set) =>
    column.type === 'date' ? (
      <DateInput aria-label={label} value={current} onChange={set} clearable />
    ) : (
      <input
        className="input input--sm"
        aria-label={label}
        placeholder={column.type === 'number' ? 'Number' : 'Text'}
        inputMode={column.type === 'number' ? 'decimal' : undefined}
        value={current}
        aria-invalid={tried && !!problem}
        aria-describedby={tried && problem ? errorId : undefined}
        onChange={(e) => set(e.target.value)}
      />
    );

  return (
    <form className="column-menu" onSubmit={apply}>
      <div className="column-menu__group">
        <button type="button" className="option row-menu__item" aria-pressed={sorted === 'asc'} onClick={() => sortBy('asc')}>
          <MenuIcon icon={ArrowDownAZ} tone="teal" /> <span className="option__label">{up}</span>
          {sorted === 'asc' && <Check size={14} aria-hidden />}
        </button>
        <button type="button" className="option row-menu__item" aria-pressed={sorted === 'desc'} onClick={() => sortBy('desc')}>
          <MenuIcon icon={ArrowUpZA} tone="teal" /> <span className="option__label">{down}</span>
          {sorted === 'desc' && <Check size={14} aria-hidden />}
        </button>
        <button type="button" className="option row-menu__item" disabled={!sort} onClick={() => sortBy(null)}>
          <MenuIcon icon={ListRestart} tone="blue" /> <span className="option__label">Back to your own order</span>
        </button>
        <button type="button" className="option row-menu__item" disabled={!filter} onClick={() => filterBy(null)}>
          <MenuIcon icon={FilterX} tone="red" /> <span className="option__label">Clear this filter</span>
        </button>
        {onFreeze && (
          <button
            type="button"
            className="option row-menu__item"
            aria-pressed={!!frozen}
            onClick={() => {
              onFreeze();
              onClose();
            }}
          >
            <MenuIcon icon={PanelLeft} tone="violet" /> <span className="option__label">{frozen ? 'Unfreeze columns' : 'Freeze up to this column'}</span>
            {frozen && <Check size={14} aria-hidden />}
          </button>
        )}
        {onHide && (
          <button
            type="button"
            className="option row-menu__item"
            onClick={() => {
              onClose();
              onHide();
            }}
          >
            <MenuIcon icon={EyeOff} tone="orange" /> <span className="option__label">Hide this column</span>
          </button>
        )}
      </div>

      <div className="column-menu__filter">
        <Select
          className="input--sm"
          aria-label="Filter by"
          value={op}
          options={[{ value: NO_CONDITION, label: 'Filter by values' }, ...CONDITIONS[column.type]]}
          onChange={(v) => {
            setOp(v);
            setTried(false);
          }}
        />
        {op !== NO_CONDITION ? (
          <>
            {operand(op === 'between' ? 'From' : 'Compare with', value, setValue)}
            {op === 'between' && operand('To', value2, setValue2)}
            {tried && problem && (
              <p className="field__error" id={errorId} role="alert">
                {problem}
              </p>
            )}
          </>
        ) : (
          <>
            <input
              className="input input--sm"
              type="text"
              autoComplete="off"
              placeholder="Search values"
              aria-label="Search values"
              value={search}
              onChange={(e) => {
                const typed = e.target.value.trim().toLowerCase();
                setSearch(e.target.value);
                // As in Excel: searching selects what it finds, clearing the search goes back.
                setPicked(typed ? new Set(matching(typed).map((c) => c.key)) : start);
              }}
            />
            <div className="column-menu__values" role="group" aria-label={`Values in ${column.name}`}>
              {listed.length === 0 && <p className="hint">No matches</p>}
              {listed.length > 0 && (
                <CheckItem
                  checked={on === listed.length}
                  mixed={on > 0 && on < listed.length}
                  onClick={() => setPicked(on === listed.length ? new Set() : new Set(listed.map((c) => c.key)))}
                >
                  <span className="check-item__label">{text ? '(Select all search results)' : '(Select all)'}</span>
                </CheckItem>
              )}
              {listed.slice(0, MOST_SHOWN).map((c) => (
                <CheckItem key={c.key || BLANK} checked={picked.has(c.key)} onClick={() => toggle(c.key)}>
                  {c.color && <span className={cx('status-dot', `status--${c.color}`)} aria-hidden />}
                  <span className="check-item__label" title={c.label}>
                    {name(c)}
                  </span>
                </CheckItem>
              ))}
              {listed.length > MOST_SHOWN && <p className="hint">{listed.length - MOST_SHOWN} more. Search to find them.</p>}
            </div>
          </>
        )}
      </div>

      <div className="column-menu__foot">
        <Button size="sm" onClick={onClose}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" type="submit" disabled={op === NO_CONDITION && !on}>
          OK
        </Button>
      </div>
    </form>
  );
}

/** The arrow beside a column name; it shows when the column is sorted or filtered. */
export function ColumnMenu({ table, column, view, onChange, onHide, frozen, onFreeze }) {
  const ref = useRef(null);
  const panel = useRef(null);
  const [open, setOpen] = useState(false);
  const sorted = view.sort?.column === column.id ? view.sort.dir : null;
  const filtered = view.filters?.[column.id]?.type === column.type;
  const Icon = filtered ? Filter : sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ChevronDown;
  const state = [sorted && (sorted === 'asc' ? 'sorted ascending' : 'sorted descending'), filtered && 'filtered'].filter(Boolean).join(', ');

  useEffect(() => {
    if (!open) return undefined;
    const frame = requestAnimationFrame(() => panel.current?.querySelector('button')?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open]);
  const close = () => {
    setOpen(false);
    ref.current?.focus();
  };

  return (
    <>
      <button
        ref={ref}
        type="button"
        className={cx('mtable__filter', (sorted || filtered) && 'is-active')}
        aria-label={`Sort and filter ${column.name}${state ? ` (${state})` : ''}`}
        title="Sort and filter"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <Icon size={14} aria-hidden />
      </button>
      {open && (
        <Popup anchor={ref} onClose={close} className="column-popup" role="dialog" aria-label={`Sort and filter ${column.name}`}>
          {/* The popup keeps the focus on its field; here you type inside it. */}
          <div ref={panel} onMouseDown={(e) => e.stopPropagation()}>
            <SortFilterPanel table={table} column={column} view={view} onChange={onChange} onClose={close} onHide={onHide} frozen={frozen} onFreeze={onFreeze} />
          </div>
        </Popup>
      )}
    </>
  );
}

/** The same for the phone, where the column headings aren't shown: choose the column first. */
export function SortFilterDialog({ table, view, onChange, onClose }) {
  const [id, setId] = useState(view.sort?.column ?? table.columns[0].id);
  const column = table.columns.find((c) => c.id === id) || table.columns[0];
  return (
    <Modal title="Sort and filter" onRequestClose={onClose}>
      <Field label="Column">
        <Select value={column.id} options={table.columns.map((c) => ({ value: c.id, label: c.name }))} onChange={setId} />
      </Field>
      <SortFilterPanel key={column.id} table={table} column={column} view={view} onChange={onChange} onClose={onClose} />
    </Modal>
  );
}
