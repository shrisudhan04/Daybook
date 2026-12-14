import { useState } from 'react';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { lostByColumns, setColumns } from '../../services/moduleService';
import {
  cellText, COLORS, COLUMN_TYPES, defaultStatuses, isSection, liveRows, mainColumn, newColumn, newOption, optionsFrom, TABLE_LIMITS,
} from '../../utils/tables';
import { cx, plural } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

const COLOR_OPTIONS = COLORS.map((c) => ({ value: c, label: c[0].toUpperCase() + c.slice(1), dot: c }));
const MOST_FROM_VALUES = 30;

const swap = (list, i, by) => {
  const next = [...list];
  [next[i], next[i + by]] = [next[i + by], next[i]];
  return next;
};

/** A table's own columns, and the statuses and colours of its status columns. Nothing changes until Save. */
export function ColumnsDialog({ entry, onClose }) {
  const toast = useToast();
  const [columns, setDraft] = useState(entry.table.columns);
  const [main, setMain] = useState(mainColumn(entry.table)?.id ?? null);
  const [saving, setSaving] = useState(false);

  const change = (id, patch) => setDraft((list) => list.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  const changeOption = (column, id, patch) =>
    change(column.id, { options: column.options.map((o) => (o.id === id ? { ...o, ...patch } : o)) });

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
      <form id="columns-form" className="columns" onSubmit={save}>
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
        <ul className="columns__list">
          {columns.map((c, i) => (
            <li key={c.id} className="column">
              <div className="column__row">
                <input
                  className="input column__name"
                  value={c.name}
                  maxLength={TABLE_LIMITS.name}
                  placeholder="Column name"
                  aria-label={`Name of column ${i + 1}`}
                  onChange={(e) => change(c.id, { name: e.target.value })}
                />
                <Select className="column__type" aria-label={`Type of column ${i + 1}`} value={c.type} options={COLUMN_TYPES} onChange={(type) => changeType(c, type)} />
                <span className="column__tools">
                  <IconButton icon={ArrowUp} label="Move column left" disabled={i === 0} onClick={() => setDraft(swap(columns, i, -1))} />
                  <IconButton icon={ArrowDown} label="Move column right" disabled={i === columns.length - 1} onClick={() => setDraft(swap(columns, i, 1))} />
                  <IconButton icon={Trash2} tone="danger" label="Remove column" disabled={columns.length === 1} onClick={() => setDraft(columns.filter((x) => x !== c))} />
                </span>
              </div>
              {c.type === 'status' && (
                <div className="statuses">
                  {c.options.map((o, k) => (
                    <div key={o.id} className="statuses__row">
                      <input
                        className="input input--sm statuses__name"
                        value={o.label}
                        maxLength={TABLE_LIMITS.label}
                        placeholder="Status name"
                        aria-label={`Name of status ${k + 1}`}
                        onChange={(e) => changeOption(c, o.id, { label: e.target.value })}
                      />
                      <Select className="input--sm statuses__color" aria-label={`Colour of ${o.label || 'this status'}`} value={o.color} options={COLOR_OPTIONS} onChange={(color) => changeOption(c, o.id, { color })} />
                      <button
                        type="button"
                        className={cx('pill statuses__done', o.done && 'is-active')}
                        aria-pressed={o.done}
                        aria-label={`${o.label || 'This status'} counts as done`}
                        title="Rows with this status count as completed"
                        onClick={() => changeOption(c, o.id, { done: !o.done })}
                      >
                        <Check size={12} aria-hidden style={o.done ? undefined : { visibility: 'hidden' }} /> Done
                      </button>
                      <span className="column__tools">
                        <IconButton icon={ArrowUp} label="Move status up" disabled={k === 0} onClick={() => change(c.id, { options: swap(c.options, k, -1) })} />
                        <IconButton icon={ArrowDown} label="Move status down" disabled={k === c.options.length - 1} onClick={() => change(c.id, { options: swap(c.options, k, 1) })} />
                        <IconButton icon={Trash2} tone="danger" label="Remove status" disabled={c.options.length === 1} onClick={() => change(c.id, { options: c.options.filter((x) => x !== o) })} />
                      </span>
                    </div>
                  ))}
                  <Button size="sm" variant="ghost" icon={Plus} onClick={() => change(c.id, { options: [...c.options, newOption()] })}>
                    Add status
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
        <Button icon={Plus} disabled={columns.length >= TABLE_LIMITS.columns} onClick={() => setDraft([...columns, newColumn()])}>
          Add column
        </Button>
      </form>
    </Modal>
  );
}
