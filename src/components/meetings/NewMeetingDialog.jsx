import { useState } from 'react';
import { CalendarCheck, Handshake, History, MessagesSquare, Scale, Square, UsersRound } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { createMeeting, QUESTION_MAX } from '../../services/meetingService';
import { durationLabel, MEETING_TEMPLATES, nextHalfHour } from '../../utils/meetings';
import { addDaysKey } from '../../utils/date';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { AttendeeInput } from './People';

const ICONS = {
  blank: Square, 'one-to-one': MessagesSquare, team: UsersRound, client: Handshake, decision: Scale, review: History,
};
export const DURATIONS = [15, 30, 45, 60, 90];

const asText = (t) => t.questions.join('\n');

/** Everything a meeting needs in one short form. Only the date is required. */
export function NewMeetingDialog({ people, onClose, onCreated }) {
  const { now, todayKey } = useClock();
  const toast = useToast();
  const [template, setTemplate] = useState(MEETING_TEMPLATES[0]);
  const [form, setForm] = useState(() => ({
    title: '', date: todayKey, time: nextHalfHour(now) || '', duration: 30, attendees: [], questions: '',
  }));
  const [saving, setSaving] = useState(false);
  const set = (patch) => setForm((f) => ({ ...f, ...patch }));

  const pickTemplate = (t) => {
    // Swap in the new starting questions, but never over ones the user has written.
    setForm((f) => ({
      ...f,
      duration: t.duration,
      questions: !f.questions.trim() || f.questions === asText(template) ? asText(t) : f.questions,
    }));
    setTemplate(t);
  };

  const days = [
    { label: 'Today', date: todayKey },
    { label: 'Tomorrow', date: addDaysKey(todayKey, 1) },
    { label: 'In a week', date: addDaysKey(todayKey, 7) },
  ];
  const questions = form.questions.split('\n').map((q) => q.trim()).filter(Boolean);
  const tooLong = questions.some((q) => q.length > QUESTION_MAX);

  const submit = async (e) => {
    e.preventDefault();
    if (!form.date || tooLong || saving) return;
    setSaving(true);
    try {
      const m = await createMeeting({
        title: form.title.trim() || template.title,
        date: form.date,
        time: form.time || null,
        duration: form.duration,
        attendees: form.attendees,
        questions,
      });
      onCreated(m);
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };

  return (
    <Modal
      title="New meeting"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" type="submit" form="new-meeting" icon={CalendarCheck} disabled={!form.date || tooLong || saving}>
            Add meeting
          </Button>
        </>
      }
    >
      <form id="new-meeting" className="new-meeting" onSubmit={submit}>
        <Field label="What is it about?">
          <input
            className="input input--title"
            value={form.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder={template.title || 'Website redesign kick-off'}
            maxLength={200}
            data-autofocus
          />
        </Field>

        <div className="field" role="group" aria-labelledby="nm-kind">
          <span className="field__label" id="nm-kind">Start from</span>
          <div className="templates">
            {MEETING_TEMPLATES.map((t) => {
              const Icon = ICONS[t.id];
              return (
                <button
                  key={t.id}
                  type="button"
                  className={cx('template', t.id === template.id && 'is-active')}
                  aria-pressed={t.id === template.id}
                  onClick={() => pickTemplate(t)}
                >
                  <Icon size={18} aria-hidden />
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="field" role="group" aria-labelledby="nm-when">
          <span className="field__label" id="nm-when">When</span>
          <div className="pill-row">
            {days.map((d) => (
              <button
                key={d.label}
                type="button"
                className={cx('pill', form.date === d.date && 'is-active')}
                aria-pressed={form.date === d.date}
                onClick={() => set({ date: d.date })}
              >
                {d.label}
              </button>
            ))}
          </div>
          <div className="new-meeting__when">
            <input className="input" type="date" aria-label="Date" value={form.date} required onChange={(e) => set({ date: e.target.value })} />
            <input className="input" type="time" aria-label="Time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </div>
        </div>

        <div className="field" role="group" aria-labelledby="nm-long">
          <span className="field__label" id="nm-long">How long</span>
          <div className="pill-row">
            {DURATIONS.map((min) => (
              <button
                key={min}
                type="button"
                className={cx('pill', form.duration === min && 'is-active')}
                aria-pressed={form.duration === min}
                onClick={() => set({ duration: min })}
              >
                {durationLabel(min)}
              </button>
            ))}
          </div>
        </div>

        <div className="field" role="group" aria-labelledby="nm-who">
          <span className="field__label" id="nm-who">Who</span>
          <AttendeeInput attendees={form.attendees} people={people} onChange={(attendees) => set({ attendees })} quickPicks={5} />
        </div>

        <Field
          label="Questions to discuss"
          hint="One per line. You can add more later."
          error={tooLong ? `Keep each question under ${QUESTION_MAX} characters.` : ''}
        >
          <textarea
            className="input"
            rows={4}
            value={form.questions}
            onChange={(e) => set({ questions: e.target.value })}
            placeholder={'Who approves the final design?\nWhat is the launch date?'}
          />
        </Field>
      </form>
    </Modal>
  );
}
