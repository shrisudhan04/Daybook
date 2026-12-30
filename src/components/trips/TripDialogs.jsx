import { useState } from 'react';
import { Search } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { saveHotel, saveTrip } from '../../services/tripService';
import { emptyHotel } from '../../utils/trips';
import { Button } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';

/** A pop-up with a form: its draft, its errors and Save. */
function useForm(start, save, onClose) {
  const toast = useToast();
  const [draft, setDraft] = useState(start);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors({});
  };
  const submit = async (e) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await save(draft);
      onClose();
    } catch (err) {
      if (err.errors) setErrors(err.errors);
      else toast.error(err.message);
      setSaving(false);
    }
  };
  return { draft, set, errors, saving, submit };
}

/** Starts a trip, or changes its name and dates. */
export function TripDialog({ item, onClose, onSaved }) {
  const { draft, set, errors, saving, submit } = useForm({ name: '', from: '', to: '', ...item?.trip }, async (d) => onSaved?.(await saveTrip(item?.id, d)), onClose);
  return (
    <Modal
      title={item ? 'Trip' : 'New trip'}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="trip-form" disabled={saving}>
            {item ? 'Save changes' : 'Create trip'}
          </Button>
        </>
      }
    >
      <form id="trip-form" className="task-form" onSubmit={submit} noValidate autoComplete="off">
        <Field label="Name" error={errors.name}>
          <input className="input" value={draft.name} maxLength={100} placeholder="e.g. Family holiday" onChange={(e) => set({ name: e.target.value })} />
        </Field>
        <div className="ticket-form__pair">
          <Field label="First day" error={errors.from}>
            <DateInput value={draft.from} onChange={(from) => set(draft.to && draft.to < from ? { from, to: from } : { from })} />
          </Field>
          <Field label="Last day" error={errors.to}>
            <DateInput value={draft.to} min={draft.from || undefined} onChange={(to) => set({ to })} />
          </Field>
        </div>
        <p className="field__hint">Tickets that leave between these days are added by themselves.</p>
      </form>
    </Modal>
  );
}

/** Where you stay. */
export function HotelDialog({ note, onClose }) {
  const { draft, set, errors, saving, submit } = useForm({ ...emptyHotel(), inDate: note.trip.from, outDate: note.trip.to, ...note.trip.hotel }, (d) => saveHotel(note.id, d), onClose);
  const text = (key, label, props) => (
    <Field label={label} error={errors[key]}>
      <input className="input" value={draft[key]} maxLength={300} onChange={(e) => set({ [key]: e.target.value })} {...props} />
    </Field>
  );
  const day = (key, label, type) => (
    <Field label={label} error={errors[key]}>
      <DateInput type={type} clearable value={draft[key]} onChange={(value) => set({ [key]: value })} />
    </Field>
  );
  return (
    <Modal
      title="Hotel"
      onRequestClose={onClose}
      footer={
        <>
          {note.trip.hotel && (
            <div className="modal__footer-start">
              <Button variant="ghost-danger" onClick={() => saveHotel(note.id, null).then(onClose)}>
                Remove
              </Button>
            </div>
          )}
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="hotel-form" disabled={saving}>
            Save hotel
          </Button>
        </>
      }
    >
      <form id="hotel-form" className="task-form" onSubmit={submit} noValidate autoComplete="off">
        {text('name', 'Name')}
        {text('address', 'Address')}
        <div className="ticket-form__pair">
          {day('inDate', 'Check-in', 'date')}
          {day('inTime', 'Time', 'time')}
          {day('outDate', 'Check-out', 'date')}
          {day('outTime', 'Time', 'time')}
          {text('booking', 'Booking number')}
          {text('phone', 'Phone', { type: 'tel' })}
        </div>
      </form>
    </Modal>
  );
}

/** Ticks what belongs to the trip in a list with a search: `items` are { id, name, about, icon }. */
export function PickDialog({ title, empty, items, picked, onSave, onClose }) {
  const toast = useToast();
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(() => new Set(picked));
  const shown = items.filter((i) => `${i.name} ${i.about}`.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id) => {
    const next = new Set(chosen);
    if (!next.delete(id)) next.add(id);
    setChosen(next);
  };
  return (
    <Modal
      title={title}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!items.length} onClick={() => onSave(chosen).then(onClose, (err) => toast.error(err.message))}>
            Save
          </Button>
        </>
      }
    >
      <div className="docs-pick">
        {items.length > 6 && (
          <label className="notes-search">
            <Search size={16} aria-hidden />
            <input className="input input--bare" value={query} placeholder="Search" aria-label="Search" onChange={(e) => setQuery(e.target.value)} />
          </label>
        )}
        {shown.length ? (
          <ul className="docs-pick__list">
            {shown.map(({ id, name, about, icon: Icon }) => (
              <li key={id}>
                <label className="docs-pick__row">
                  <input type="checkbox" checked={chosen.has(id)} onChange={() => toggle(id)} />
                  <Icon size={18} aria-hidden />
                  <span className="docs-row__text">
                    <span className="docs-row__name">{name}</span>
                    <span className="docs-row__meta">{about}</span>
                  </span>
                </label>
              </li>
            ))}
          </ul>
        ) : (
          <p className="hint">{items.length ? 'Nothing matches the search.' : empty}</p>
        )}
      </div>
    </Modal>
  );
}
