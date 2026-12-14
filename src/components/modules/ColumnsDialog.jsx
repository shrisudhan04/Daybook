import { useRef, useState } from 'react';
import { AlignLeft, ArrowLeft, CalendarDays, Check, ChevronRight, GripVertical, Hash, Plus, Tag, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useReorder } from '../../hooks/useReorder';
import { lostByColumns, setColumns } from '../../services/moduleService';
import {
  cellText, COLORS, COLUMN_TYPES, defaultStatuses, isSection, liveRows, mainColumn, newColumn, newOption, optionsFrom, TABLE_LIMITS,
} from '../../utils/tables';
import { cx, plural } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Popup } from '../ui/Popup';
import { Select } from '../ui/Select';

const MOST_FROM_VALUES = 30;
const TYPES = {
  text: { icon: AlignLeft, tone: 'grey' },
  number: { icon: Hash, tone: 'blue' },
  date: { icon: CalendarDays, tone: 'orange' },
  status: { icon: Tag, tone: 'purple' },
};
const colorName = (c) => c[0].toUpperCase() + c.slice(1);

/** The dot of a status: click it to choose another colour. */
function ColorPicker({ value, label, onChange }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const step = (by) => onChange(COLORS[(COLORS.indexOf(value) + by + COLORS.length) % COLORS.length]);
  const onKey = (e) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') step(1);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') step(-1);
    else if (e.key === 'Enter' || e.key === ' ') setOpen(false);
    else {
      if (e.key === 'Tab') setOpen(false);
      return false;
    }
    return true;
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className={cx('color-dot', `status--${value}`)}
        aria-label={`Colour of ${label || 'this status'}: ${colorName(value)}`}
        aria-haspopup="true"
        aria-expanded={open}
        title="Change the colour"
        onClick={() => setOpen(!open)}
      />
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} onKey={onKey} className="swatches" role="radiogroup" aria-label="Colour">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              tabIndex={-1}
              aria-checked={c === value}
              aria-label={colorName(c)}
              title={colorName(c)}
              className={cx('color-dot', `status--${c}`, c === value && 'is-active')}
              onClick={() => {
                onChange(c);
                setOpen(false);
              }}
            >
              {c === value && <Check size={14} strokeWidth={3} aria-hidden />}
            </button>
          ))}
        </Popup>
      )}
    </>
  );
}

function Grip({ label, ...rest }) {
  return (
    <button type="button" className="grip" aria-label={`Move ${label}: drag, or use the up and down arrow keys`} title="Drag to move" {...rest}>
      <GripVertical size={16} aria-hidden />
    </button>
  );
}

/** The statuses of one column, with how they will look. */
function Statuses({ options, onChange }) {
  const { listRef, handle, dragging } = useReorder(options, onChange);
  const [added, setAdded] = useState(null);
  const change = (id, patch) => onChange(options.map((o) => (o.id === id ? { ...o, ...patch } : o)));
  const add = () => {
    const unused = COLORS.find((c) => !options.some((o) => o.color === c));
    const option = newOption('', unused);
    setAdded(option.id);
    onChange([...options, option]);
  };
  return (
    <>
      <div className="status-preview" aria-label="How the statuses look">
        <span className="status-preview__label">Looks like</span>
        {options.map((o) => (
          <span key={o.id} className={cx('status-tag', `status--${o.color}`)}>
            {o.done && <Check size={12} strokeWidth={3} aria-hidden />} {o.label || 'New status'}
          </span>
        ))}
      </div>
      <ul className="statuses" ref={listRef}>
        {options.map((o, k) => (
          <li key={o.id} className={cx('statuses__row', dragging === o.id && 'is-dragging')}>
            <Grip label={o.label || 'this status'} {...handle(k)} />
            <ColorPicker value={o.color} label={o.label} onChange={(color) => change(o.id, { color })} />
            <input
              className="input input--sm statuses__name"
              autoFocus={o.id === added}
              value={o.label}
              maxLength={TABLE_LIMITS.label}
              placeholder="Status name"
              aria-label={`Name of status ${k + 1}`}
              onChange={(e) => change(o.id, { label: e.target.value })}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.nativeEvent.isComposing) return;
                e.preventDefault(); // adds another instead of saving the dialog
                if (o.label.trim()) add();
              }}
            />
            <button
              type="button"
              className={cx('statuses__done', o.done && 'is-active')}
              aria-pressed={o.done}
              aria-label={`${o.label || 'This status'} counts as done`}
              title="Rows with this status count as completed"
              onClick={() => change(o.id, { done: !o.done })}
            >
              {o.done && <Check size={12} strokeWidth={3} aria-hidden />} {o.done ? 'Done' : 'Not done'}
            </button>
            <IconButton icon={Trash2} tone="danger" label="Remove status" disabled={options.length === 1} onClick={() => onChange(options.filter((x) => x !== o))} />
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" icon={Plus} className="columns__add" onClick={add}>
        Add status
      </Button>
    </>
  );
}

/**
 * A table's own columns, and the statuses and colours of its status columns. Nothing changes until Save.
 * The columns are on one side and the chosen one on the other; a phone shows one side at a time.
 */
export function ColumnsDialog({ entry, onClose }) {
  const toast = useToast();
  const [columns, setDraft] = useState(entry.table.columns);
  const [main, setMain] = useState(mainColumn(entry.table)?.id ?? null);
  const [saving, setSaving] = useState(false);
  const [chosen, setChosen] = useState(main ?? columns[0].id);
  const [detail, setDetail] = useState(false); // on a phone: the chosen column instead of the list
  const [added, setAdded] = useState(null);
  const { listRef, handle, dragging } = useReorder(columns, setDraft);

  const change = (id, patch) => setDraft((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  /** Turning a column into a status column makes a status of each value it already has. */
  const changeType = (column, type) => {
    if (type !== 'status' || column.options) return change(column.id, { type });
    const old = entry.table.columns.find((c) => c.id === column.id);
    const values = old ? liveRows(entry.table).filter((r) => !isSection(r)).map((r) => cellText(old, r.cells[old.id])) : [];
    const options = optionsFrom(values);
    return change(column.id, { type, options: options.length && options.length <= MOST_FROM_VALUES ? options : defaultStatuses() });
  };

  let lost = [];
  let problem = '';
  try {
    lost = lostByColumns(entry.table, columns, main);
  } catch (err) {
    problem = err.message;
  }
  const statusColumns = columns.filter((c) => c.type === 'status');

  const column = columns.find((c) => c.id === chosen) || columns[0];
  const choose = (id) => {
    setChosen(id);
    setDetail(true);
  };
  const addColumn = () => {
    const next = newColumn();
    setDraft([...columns, next]);
    setAdded(next.id);
    choose(next.id);
  };
  const removeColumn = () => {
    const i = columns.indexOf(column);
    setDraft(columns.filter((c) => c !== column));
    setChosen((columns[i + 1] || columns[i - 1]).id);
    setDetail(false);
  };

  const save = async (e) => {
    e.preventDefault();
    if (problem || saving) return;
    setSaving(true);
    try {
      await setColumns(entry.id, columns, main);
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };

  return (
    <Modal
      title="Columns and statuses"
      size="lg"
      onRequestClose={onClose}
      footer={
        <>
          {problem ? (
            <p className="field__error columns__note" role="alert">{problem}</p>
          ) : (
            lost.length > 0 && (
              <p className="field__error columns__note" role="alert">
                Saving empties {lost.map((l) => `${plural(l.count, 'cell')} in "${l.name}"`).join(', ')}.
              </p>
            )
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant={lost.length ? 'danger' : 'primary'} type="submit" form="columns-form" disabled={!!problem || saving}>
            {lost.length ? 'Save and empty them' : 'Save'}
          </Button>
        </>
      }
    >
      <form id="columns-form" className={cx('columns', detail && 'is-detail')} onSubmit={save}>
        <div className="columns__side">
          <ul className="columns__list" ref={listRef} aria-label="Columns">
            {columns.map((c, i) => {
              const { icon: Icon, tone } = TYPES[c.type];
              return (
                <li key={c.id} className={cx('column', c === column && 'is-active', dragging === c.id && 'is-dragging')}>
                  <Grip label={c.name || 'this column'} {...handle(i)} />
                  <button type="button" className="column__open" aria-current={c === column ? 'true' : undefined} onClick={() => choose(c.id)}>
                    <span className={cx('type-icon', `status--${tone}`)} aria-hidden>
                      <Icon size={16} />
                    </span>
                    <span className={cx('column__label', !c.name.trim() && 'is-empty')}>{c.name.trim() || 'New column'}</span>
                    <ChevronRight size={16} className="column__arrow" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
          <Button size="sm" variant="ghost" icon={Plus} className="columns__add" disabled={columns.length >= TABLE_LIMITS.columns} onClick={addColumn}>
            Add column
          </Button>
        </div>

        <section className="columns__detail" key={column.id} aria-label={column.name || 'New column'}>
          <button type="button" className="module-back columns__back" onClick={() => setDetail(false)}>
            <ArrowLeft size={16} aria-hidden /> All columns
          </button>
          <div className="columns__fields">
            <Field label="Column name">
              <input
                className="input"
                autoFocus={column.id === added}
                value={column.name}
                maxLength={TABLE_LIMITS.name}
                placeholder="Column name"
                onChange={(ev) => change(column.id, { name: ev.target.value })}
              />
            </Field>
            <Field label="Type">
              <Select value={column.type} options={COLUMN_TYPES} onChange={(type) => changeType(column, type)} />
            </Field>
          </div>
          {column.type === 'status' && (
            <>
              <Statuses options={column.options} onChange={(options) => change(column.id, { options })} />
              {statusColumns.length > 1 && (
                <Field label="Count progress from">
                  <Select
                    value={statusColumns.some((c) => c.id === main) ? main : statusColumns[0].id}
                    options={statusColumns.map((c) => ({ value: c.id, label: c.name || 'Unnamed column' }))}
                    onChange={setMain}
                  />
                </Field>
              )}
              <p className="hint">Rows with a status marked Done count as completed.</p>
            </>
          )}
          <Button size="sm" variant="ghost" icon={Trash2} className="columns__remove" disabled={columns.length === 1} onClick={removeColumn}>
            Remove this column
          </Button>
        </section>
      </form>
    </Modal>
  );
}
