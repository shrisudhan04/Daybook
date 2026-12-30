import { useState } from 'react';
import { addMinutes, format, startOfMinute } from 'date-fns';
import { BellRing, Table2, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { saveReminder, validateReminder } from '../../services/reminderService';
import { restoreTask, softDeleteTask } from '../../services/taskService';
import { addDaysKey, formatTime, isDayKey, isTimeString, relativeDayInline, toLocalInput } from '../../utils/date';
import { dayFor, firstRing, REPEAT_OPTIONS, repeats, ringsAt, timeUntil, WEEKDAYS } from '../../utils/reminders';
import { isOpen } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { LIMITS } from '../../utils/validation';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';
import { AlarmToggle } from './AlarmToggle';

const inMinutes = (n) => {
  const [dueDate, dueTime] = toLocalInput(startOfMinute(addMinutes(new Date(), n))).split('T');
  return { dueDate, dueTime };
};
const QUICK = [
  { label: 'In 10 minutes', when: () => inMinutes(10) },
  { label: 'In 30 minutes', when: () => inMinutes(30) },
  { label: 'In 1 hour', when: () => inMinutes(60) },
  { label: 'Tomorrow 9:00 AM', when: (todayKey) => ({ dueDate: addDaysKey(todayKey, 1), dueTime: '09:00' }) },
];

/** The day to start from when changing one: a monthly one keeps the day it was set for, and one that has rung starts anew. */
function startDay(row) {
  if (row.recurrence === 'monthly') return row.repeatFrom || row.dueDate;
  return isOpen(row) || repeats(row) ? row.dueDate : dayFor(row.dueTime);
}

export async function deleteReminder(row, toast) {
  try {
    await softDeleteTask(row.id);
    toast.push({
      message: `"${row.title}" moved to trash.`,
      action: { label: 'Undo', onClick: () => restoreTask(row.id).catch((err) => toast.error(err.message)) },
    });
  } catch (err) {
    toast.error(err.message);
  }
}

/** The days of the week it rings on, in the order of your week. */
export function DayPicker({ days, onChange, error }) {
  const { settings } = usePlanner();
  const flip = (d) => onChange(days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort());
  return (
    <div className={cx('field', error && 'has-error')} role="group" aria-label="Days it rings on">
      <span className="field__label">Days</span>
      <div className="day-picker">
        {Array.from({ length: 7 }, (_, i) => (settings.weekStartsOn + i) % 7).map((d) => {
          const date = new Date(2023, 0, 1 + d); // 1 January 2023 was a Sunday.
          return (
            <button key={d} type="button" className={cx('day-picker__day', days.includes(d) && 'is-on')} aria-pressed={days.includes(d)} aria-label={format(date, 'EEEE')} onClick={() => flip(d)}>
              {format(date, 'EEE')}
            </button>
          );
        })}
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** Sets a reminder, or changes one. A new one can `start` with values and keep `extra` (the table row it is about). */
export function ReminderEditor({ reminder, start, extra, onClose }) {
  const navigate = useNavigate();
  const { tables } = usePlanner();
  const { todayKey, now } = useClock();
  const toast = useToast();
  const [draft, setDraft] = useState(() =>
    reminder
      ? { title: reminder.title, dueDate: startDay(reminder), dueTime: reminder.dueTime, recurrence: reminder.recurrence, repeatDays: reminder.repeatDays || [], alarm: !!reminder.reminder?.alarm }
      : { title: '', ...inMinutes(60), recurrence: 'none', repeatDays: [], alarm: !start, ...start },
  );
  // Until you pick a day, it follows the time, like a phone's alarm clock: today, or tomorrow once the time has passed.
  const [dayPicked, setDayPicked] = useState(reminder ? isOpen(reminder) : !!start);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };

  const complete = isDayKey(draft.dueDate) && isTimeString(draft.dueTime);
  const day = complete && firstRing(draft, now);
  const at = day && ringsAt({ ...draft, dueDate: day });

  const save = async (e) => {
    e.preventDefault();
    const found = validateReminder(draft);
    setErrors(found);
    if (Object.keys(found).length) return;
    setSaving(true);
    try {
      const saved = await saveReminder(reminder?.id, draft, extra);
      toast.success(`${draft.alarm ? 'Rings' : 'Reminds you'} in ${timeUntil(ringsAt(saved), new Date())}.`);
      onClose();
    } catch (err) {
      if (err.errors) setErrors(err.errors);
      else toast.error(err.message);
      setSaving(false);
    }
  };

  // Opened from the Reminders page or a notification: the row it is about is one click away.
  const table = !extra && reminder?.tableRow && tables.find((t) => t.id === reminder.tableRow.table);
  const openRow = () => {
    onClose();
    navigate(`/modules?${new URLSearchParams({ id: table.moduleId, table: table.id, row: reminder.tableRow.row })}`);
  };

  const remove = () => {
    onClose();
    deleteReminder(reminder, toast);
  };

  return (
    <Modal
      title={reminder ? 'Edit reminder' : 'New reminder'}
      onRequestClose={onClose}
      footer={
        <>
          {reminder && (
            <div className="modal__footer-start">
              <Button variant="ghost-danger" icon={Trash2} onClick={remove}>
                Delete
              </Button>
            </div>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="reminder-form" disabled={saving}>
            {reminder ? 'Save' : 'Set reminder'}
          </Button>
        </>
      }
    >
      <form id="reminder-form" className="task-form" onSubmit={save} noValidate>
        <Field label="Remind me to" error={errors.title}>
          <input
            className="input input--title"
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="e.g. Take the medicine"
            maxLength={LIMITS.taskTitle + 20}
            data-autofocus
          />
        </Field>
        <div className="reminder-quick">
          {QUICK.map((q) => (
            <Button key={q.label} size="sm" onClick={() => set(q.when(todayKey))}>
              {q.label}
            </Button>
          ))}
        </div>
        <div className="form-grid">
          <Field label="Time" error={errors.dueTime}>
            <DateInput type="time" value={draft.dueTime} onChange={(dueTime) => set({ dueTime, ...(!dayPicked && isTimeString(dueTime) ? { dueDate: dayFor(dueTime) } : {}) })} />
          </Field>
          <Field label={draft.recurrence === 'none' ? 'Date' : 'Starting'} error={errors.dueDate}>
            <DateInput value={draft.dueDate} onChange={(dueDate) => {
                set({ dueDate });
                setDayPicked(true);
              }} />
          </Field>
          <Field label="Repeat">
            <Select value={draft.recurrence} onChange={(recurrence) => set({ recurrence, ...(recurrence === 'days' && !draft.repeatDays.length ? { repeatDays: WEEKDAYS } : {}) })} options={REPEAT_OPTIONS} />
          </Field>
        </div>
        {draft.recurrence === 'days' && <DayPicker days={draft.repeatDays} onChange={(repeatDays) => set({ repeatDays })} error={errors.repeatDays} />}
        {table && (
          <Button size="sm" variant="ghost" icon={Table2} className="reminder-row" onClick={openRow}>
            Open the row in {table.title}
          </Button>
        )}
        <AlarmToggle on={draft.alarm} onChange={(alarm) => set({ alarm })} />
        {at && (
          <p className="reminder-preview">
            <BellRing size={14} aria-hidden />
            {draft.alarm ? 'The alarm will ring' : "You'll be reminded"} {relativeDayInline(day, todayKey)} at {formatTime(draft.dueTime)}, in {timeUntil(at, now)}.
          </p>
        )}
      </form>
    </Modal>
  );
}
