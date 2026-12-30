import { useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { removeRepeat, saveRepeat, setWaitDays } from '../../services/dailyRows';
import { setFillRows } from '../../services/moduleService';
import { plural } from '../../utils/cx';
import { repeatName } from '../../utils/logRules';
import { repeatLabel } from '../../utils/reminders';
import { dayColumn, fillsRows, numberColumn, repeatingColumns, subjectColumn } from '../../utils/rowTools';
import { mainColumn } from '../../utils/tables';
import { DayPicker } from '../reminders/ReminderEditor';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
const WAITS = [0, 1, 2, 3, 5, 7, 10, 14, 30];

/** One repeating row being written: what it says, its choices, and its days. */
function RepeatForm({ table, start, onSave, onCancel }) {
  const subject = subjectColumn(table);
  const main = mainColumn(table);
  const choices = table.columns.filter((c) => c.type === 'status' && c !== main);
  const [cells, setCells] = useState(start.cells || {});
  const [days, setDays] = useState(start.days || EVERY_DAY);
  const [error, setError] = useState('');
  const set = (id, value) => {
    setError('');
    setCells(({ [id]: _, ...rest }) => (value ? { ...rest, [id]: value } : rest));
  };
  return (
    <div className="log-repeat-form">
      <Field label={subject.name} error={error}>
        <textarea className="input" data-autofocus rows={2} placeholder="Daily call" value={cells[subject.id] || ''} onChange={(e) => set(subject.id, e.target.value)} />
      </Field>
      {choices.map((c) => (
        <Field key={c.id} label={c.name}>
          <Select value={cells[c.id] || ''} options={[{ value: '', label: 'Not set' }, ...c.options.map((o) => ({ value: o.id, label: o.label, dot: o.color }))]} onChange={(v) => set(c.id, v)} />
        </Field>
      ))}
      {repeatingColumns(table).map((c) => (
        <Field key={c.id} label={c.name}>
          <input className="input" value={cells[c.id] || ''} onChange={(e) => set(c.id, e.target.value)} />
        </Field>
      ))}
      <DayPicker days={days} onChange={setDays} />
      <div className="log-repeat-form__actions">
        <Button size="sm" onClick={onCancel}>
          Cancel
        </Button>
        <Button size="sm" variant="primary" disabled={!days.length} onClick={() => onSave({ id: start.id, cells, days }).catch((err) => setError(err.message))}>
          {start.id ? 'Save' : 'Add'}
        </Button>
      </div>
    </div>
  );
}

/** What a table does by itself as a daily log. `start` opens it on a new repeating row with these cells. */
export function LogSettingsDialog({ entry, start, onClose }) {
  const toast = useToast();
  const { id, table } = entry;
  const [editing, setEditing] = useState(start ? { cells: start } : null);
  const fills = fillsRows(entry);
  const subject = subjectColumn(table);
  const canFill = !!dayColumn(table) || !!numberColumn(table);
  const main = mainColumn(table);
  const repeats = entry.repeats || [];
  const fail = (err) => toast.error(err.message);
  return (
    <Modal title="Daily log" onRequestClose={onClose} footer={<Button variant="close" onClick={onClose}>Close</Button>}>
      <div className="log-settings">
        {canFill && (
          <section>
            <button type="button" role="switch" aria-checked={fills} className="work-switch log-settings__switch" onClick={() => setFillRows(id, !fills).catch(fail)}>
              <span>Fill in new rows</span>
              <span className="work-switch__track" aria-hidden />
            </button>
            <p className="hint">A new row starts with the next number, today's date, and the choices of the row before, such as the service.</p>
          </section>
        )}
        {subject && (
          <section>
            <h3>Repeating rows</h3>
            <p className="hint">Added on their days, the first time you open Onedesk that day.</p>
            {repeats.length > 0 && (
              <ul className="log-repeats">
                {repeats.map((r) => (
                  <li key={r.id}>
                    <span className="log-repeats__name">{repeatName(table, r)}</span>
                    <span className="log-repeats__days">{repeatLabel({ recurrence: 'days', repeatDays: r.days })}</span>
                    <IconButton icon={Pencil} size={15} label="Change this repeating row" onClick={() => setEditing({ ...r, key: r.id })} />
                    <IconButton icon={Trash2} size={15} label="Stop repeating this row" onClick={() => removeRepeat(id, r.id).then(() => toast.push({ message: 'It no longer repeats. The rows already added stay.' }), fail)} />
                  </li>
                ))}
              </ul>
            )}
            {editing ? (
              <RepeatForm
                key={editing.id || 'new'}
                table={table}
                start={editing}
                onCancel={() => setEditing(null)}
                onSave={async (repeat) => {
                  const { added } = await saveRepeat(id, repeat);
                  setEditing(null);
                  toast.success(added ? "Saved. Today's row is added." : 'Saved.');
                }}
              />
            ) : (
              <Button size="sm" icon={Plus} onClick={() => setEditing({})}>
                Add a repeating row
              </Button>
            )}
          </section>
        )}
        {main && (
          <section>
            <Field label="Waiting too long" hint="Rows that stay Waiting, Pending, On hold or Blocked this long are marked, and you get one reminder about them.">
              <Select
                value={String(entry.waitDays || 0)}
                options={WAITS.map((n) => ({ value: String(n), label: n ? `After ${plural(n, 'day')}` : 'Off' }))}
                onChange={(v) => setWaitDays(id, Number(v)).then(({ told }) => told && toast.push({ message: `${plural(told, 'row')} waiting too long. A reminder is set.` }), fail)}
              />
            </Field>
          </section>
        )}
      </div>
    </Modal>
  );
}
