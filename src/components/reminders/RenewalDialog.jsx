import { useState } from 'react';
import { BookUser, CalendarSync, CreditCard, Plus, ShieldCheck, Stamp, Trash2 } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { deleteRenewal, restoreRenewal, saveRenewal } from '../../services/renewalService';
import { cx, plural } from '../../utils/cx';
import { formatTime, isDayKey, isTimeString } from '../../utils/date';
import { MAX_REMIND_DAYS, REMIND_DAYS, REMIND_TIME, RENEWAL_KINDS, isRemindDays, remindersToCome, renewalTitle, shortDate } from '../../utils/renewals';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Select } from '../ui/Select';

export const RENEWAL_ICONS = { passport: BookUser, visa: Stamp, insurance: ShieldCheck, subscription: CreditCard, other: CalendarSync };

const EXAMPLES = { passport: 'e.g. My passport', visa: 'e.g. Residence visa', insurance: 'e.g. Car insurance', subscription: 'e.g. Phone plan', other: 'e.g. Driving licence' };

export async function deleteRenewalWithUndo(note, toast) {
  try {
    await deleteRenewal(note.id);
    toast.push({
      message: `"${renewalTitle(note.renewal)}" moved to trash.`,
      action: { label: 'Undo', onClick: () => restoreRenewal(note.id).catch((err) => toast.error(err.message)) },
    });
  } catch (err) {
    toast.error(err.message);
  }
}

function remindHint(draft, now) {
  if (!isDayKey(draft.date) || !isTimeString(draft.time)) return '';
  if (!draft.remind.length) return 'No reminders. It still shows in the list.';
  const days = remindersToCome(draft, now);
  if (!days.length) return 'Those days have passed, so there are no reminders.';
  return `At ${formatTime(draft.time)} on ${days.map((d) => shortDate(d.date)).join(' and ').replace(/ and (?=.* and )/g, ', ')}.`;
}

/** Adds something that expires, or changes one. When it is renewed, its new date sets the reminders again. */
export function RenewalDialog({ item, onClose }) {
  const toast = useToast();
  const { now } = useClock();
  const [draft, setDraft] = useState(() => ({ kind: 'passport', name: '', date: '', remind: REMIND_DAYS, time: REMIND_TIME, ...item?.renewal }));
  // The days to choose from: 60, 30 and 7, and any you add.
  const [choices, setChoices] = useState(() => [...new Set([...REMIND_DAYS, ...draft.remind])].sort((a, b) => b - a));
  const [own, setOwn] = useState('');
  const ownDays = Number(own);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };
  const flip = (d) => set({ remind: draft.remind.includes(d) ? draft.remind.filter((x) => x !== d) : [...draft.remind, d] });

  const addOwn = () => {
    if (!isRemindDays(ownDays)) {
      setErrors({ own: `Pick 1 to ${MAX_REMIND_DAYS} days.` });
      return false;
    }
    setChoices((c) => [...new Set([...c, ownDays])].sort((a, b) => b - a));
    set({ remind: [...new Set([...draft.remind, ownDays])] });
    setOwn('');
    return true;
  };

  const save = async (e) => {
    e.preventDefault();
    if (saving) return;
    // A number typed but not added counts too.
    const typed = own.trim() !== '';
    if (typed && !addOwn()) return;
    setSaving(true);
    try {
      await saveRenewal(item?.id, typed ? { ...draft, remind: [...draft.remind, ownDays] } : draft);
      toast.success(item ? 'Changes saved.' : 'Renewal saved.');
      onClose();
    } catch (err) {
      if (err.errors) setErrors(err.errors);
      else toast.error(err.message);
      setSaving(false);
    }
  };

  return (
    <Modal
      title={item ? 'Renewal' : 'New renewal'}
      onRequestClose={onClose}
      footer={
        <>
          {item && (
            <div className="modal__footer-start">
              <Button
                variant="ghost-danger"
                icon={Trash2}
                onClick={() => {
                  onClose();
                  deleteRenewalWithUndo(item, toast);
                }}
              >
                Delete
              </Button>
            </div>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="renewal-form" disabled={saving}>
            {item ? 'Save changes' : 'Save renewal'}
          </Button>
        </>
      }
    >
      <form id="renewal-form" className="task-form" onSubmit={save} noValidate autoComplete="off">
        <div className="renewal-pair">
          <Field label="What">
            <Select value={draft.kind} onChange={(kind) => set({ kind })} options={RENEWAL_KINDS} aria-label="What" />
          </Field>
          <Field label={draft.kind === 'subscription' ? 'Renews on' : 'Expires on'} error={errors.date}>
            <DateInput value={draft.date} onChange={(date) => set({ date })} />
          </Field>
        </div>
        <Field label={draft.kind === 'other' ? 'Name' : 'Name (optional)'} error={errors.name}>
          <input className="input" value={draft.name} maxLength={100} placeholder={EXAMPLES[draft.kind]} onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="field" role="group" aria-label="Remind me">
          <span className="field__label">Remind me</span>
          <div className="day-picker renewal-days">
            {choices.map((d) => (
              <button key={d} type="button" className={cx('day-picker__day', draft.remind.includes(d) && 'is-on')} aria-pressed={draft.remind.includes(d)} onClick={() => flip(d)}>
                {plural(d, 'day')} before
              </button>
            ))}
          </div>
        </div>
        <div className="renewal-pair">
          <Field
            label="Other days before"
            error={errors.own}
            addon={
              <Button icon={Plus} disabled={!own.trim()} onClick={addOwn}>
                Add
              </Button>
            }
          >
            <input
              className="input"
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_REMIND_DAYS}
              value={own}
              placeholder="e.g. 14"
              onChange={(e) => {
                setOwn(e.target.value);
                setErrors({});
              }}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || !own.trim()) return;
                e.preventDefault();
                addOwn();
              }}
            />
          </Field>
          <Field label="Time" error={errors.time}>
            <DateInput type="time" value={draft.time} onChange={(time) => set({ time })} />
          </Field>
        </div>
        {remindHint(draft, now) && <p className="field__hint">{remindHint(draft, now)}</p>}
      </form>
    </Modal>
  );
}
