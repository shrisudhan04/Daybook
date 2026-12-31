import { useRef, useState } from 'react';
import { Bus, FileText, Plane, Ticket, TrainFront, Trash2, Upload } from 'lucide-react';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import { useToast } from '../../context/ToastContext';
import { addTicket, readTicketFile, saveTicket } from '../../services/ticketService';
import { REMIND_CHOICES, TICKET_MODES, emptyTicket, remindAt } from '../../utils/tickets';
import { Select } from '../ui/Select';
import { AttendeeInput } from '../meetings/People';

export const MODE_ICONS = { bus: Bus, train: TrainFront, flight: Plane, other: Ticket };
export const TICKET_ACCEPT = 'application/pdf,image/*,.pdf,.txt,.html,.htm,.eml';

/**
 * Adds a ticket from its file (`file`, with the details read from it in `read`), or shows and changes one (`item`).
 * `read.found` is false when nothing could be read, so the details are typed in.
 */
/** What the ticket is for, by its kind: [label, example]. */
const OPERATOR = {
  bus: ['Bus operator or number', 'KSRTC'],
  train: ['Train number and name', '12007 Shatabdi Express'],
  flight: ['Flight number', '6E 5123'],
  other: ['Operator', ''],
};

/** "On Dec 30 at 9:10 PM", so the reminder's own time is plain to see. */
function reminderHint(form) {
  const at = remindAt(form);
  if (!at) return form.date ? 'No reminder for this trip.' : '';
  const day = new Date(`${at.date}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  const time = new Date(`${at.date}T${at.time}:00`).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
  const past = new Date(`${at.date}T${at.time}:00`) < new Date();
  return past ? `That time (${day}, ${time}) has gone, so there's no reminder.` : `Reminder on ${day} at ${time}${form.time ? '' : ' (no departure time, so from 9 AM)'}.`;
}

export function TicketDialog({ item, file: firstFile, read, people = [], onClose, onDelete }) {
  const toast = useToast();
  const isNew = !item;
  const [file, setFile] = useState(firstFile || null);
  const [found, setFound] = useState(read ? read.found : null);
  // A ticket saved before the reminder choice existed keeps ringing at departure.
  const [form, setForm] = useState(() => ({ ...emptyTicket(), ...(item?.ticket || read?.ticket), ...(item && !item.ticket?.remindBefore ? { remindBefore: '0' } : {}) }));
  const [saving, setSaving] = useState(false);
  const [reading, setReading] = useState(false);
  const input = useRef(null);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const ready = (!!form.from.trim() || !!form.to.trim()) && !!form.date && (!isNew || !!file);

  // Another file: its details replace the ones read from the first, where it has them.
  const choose = async (f) => {
    if (!f) return;
    setReading(true);
    try {
      const got = await readTicketFile(f);
      setFile(f);
      setFound(got.found);
      if (got.found) setForm((old) => ({ ...old, ...Object.fromEntries(Object.entries(got.ticket).filter(([k, v]) => (Array.isArray(v) ? v.length : v) && (k !== 'mode' || v !== 'other'))) }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReading(false);
    }
  };

  const save = async (e) => {
    e.preventDefault();
    if (!ready || saving) return;
    setSaving(true);
    try {
      if (isNew) await addTicket(file, form);
      else await saveTicket(item.id, form, file);
      toast.success(isNew ? (remindAt(form) ? 'Ticket saved. Its reminder is on the Reminders page.' : 'Ticket saved.') : 'Changes saved.');
      onClose();
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };

  const fileName = file?.name || item?.fileName || '';
  return (
    <Modal
      title={isNew ? 'Add a ticket' : 'Ticket'}
      onRequestClose={onClose}
      footer={
        <>
          {!isNew && (
            <Button variant="ghost" icon={Trash2} className="pw-delete" onClick={() => onDelete(item)}>
              Delete
            </Button>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="ticket-form" disabled={!ready || saving || reading}>
            {isNew ? 'Save ticket' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form id="ticket-form" className="module-form ticket-form" onSubmit={save} autoComplete="off">
        <div className="ticket-form__file">
          <FileText size={18} aria-hidden />
          <span className="ticket-form__name">{reading ? 'Reading the ticket…' : fileName || 'No file yet'}</span>
          <Button size="sm" icon={Upload} disabled={reading} onClick={() => input.current.click()}>
            {fileName ? 'Choose another' : 'Choose file'}
          </Button>
          <input
            ref={input}
            type="file"
            accept={TICKET_ACCEPT}
            hidden
            onChange={(e) => {
              choose(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </div>
        {found !== null && !reading && (
          <p className="ticket-form__note">{found ? 'Read from the ticket. Check the details below.' : "Couldn't read the details from this file. Fill them in below."}</p>
        )}
        <Segmented
          className="ticket-form__modes"
          label="Kind of ticket"
          value={form.mode}
          onChange={(mode) => set({ mode })}
          options={TICKET_MODES.map((m) => ({ ...m, icon: MODE_ICONS[m.value] }))}
        />
        <div className="ticket-form__pair">
          <Field label="From">
            <input className="input" value={form.from} maxLength={200} placeholder="Chennai" onChange={(e) => set({ from: e.target.value })} />
          </Field>
          <Field label="To">
            <input className="input" value={form.to} maxLength={200} placeholder="Bengaluru" onChange={(e) => set({ to: e.target.value })} />
          </Field>
        </div>
        <div className="ticket-form__pair">
          <Field label="Departure date">
            <DateInput value={form.date} onChange={(date) => set({ date })} />
          </Field>
          <Field label="Departure time">
            <DateInput type="time" value={form.time} clearable onChange={(time) => set({ time })} />
          </Field>
        </div>
        <div className="ticket-form__pair">
          <Field label="Arrival date">
            <DateInput value={form.endDate} clearable min={form.date || undefined} onChange={(endDate) => set({ endDate })} />
          </Field>
          <Field label="Arrival time">
            <DateInput type="time" value={form.endTime} clearable onChange={(endTime) => set({ endTime })} />
          </Field>
        </div>
        <Field label="Remind me" hint={reminderHint(form)}>
          <Select value={form.remindBefore || '0'} onChange={(remindBefore) => set({ remindBefore })} options={REMIND_CHOICES} aria-label="Remind me" />
        </Field>
        <Field label={form.mode === 'train' || form.mode === 'flight' ? 'Passengers' : 'Travellers'}>
          <AttendeeInput
            attendees={form.travellers || []}
            people={people}
            onChange={(travellers) => set({ travellers })}
            placeholder="Who is travelling? Type a name, then Enter"
            addLabel="Add someone"
            inputLabel="Add a traveller"
            picksLabel="People who travelled before"
          />
        </Field>
        <Field label={(OPERATOR[form.mode] || OPERATOR.other)[0]}>
          <input className="input" value={form.operator} maxLength={200} placeholder={(OPERATOR[form.mode] || OPERATOR.other)[1]} onChange={(e) => set({ operator: e.target.value })} />
        </Field>
        <div className="ticket-form__pair">
          <Field label="Seat">
            <input className="input" value={form.seat} maxLength={200} placeholder={form.mode === 'train' ? 'C4, 32' : ''} onChange={(e) => set({ seat: e.target.value })} />
          </Field>
          <Field label="PNR or booking number">
            <input className="input" value={form.pnr} maxLength={200} autoCapitalize="characters" spellCheck={false} onChange={(e) => set({ pnr: e.target.value })} />
          </Field>
        </div>
      </form>
    </Modal>
  );
}
