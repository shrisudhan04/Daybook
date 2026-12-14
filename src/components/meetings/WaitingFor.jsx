import { useState } from 'react';
import { Hourglass } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { setWaitingFor, WAITING_MAX } from '../../services/meetingService';
import { daysWaiting } from '../../utils/meetings';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Avatar } from './People';

const PICKS = 6;

/** Who a question is waiting for, and since when. Tap to choose someone or clear it. */
export function WaitingFor({ meetingId, question: q, people }) {
  const { todayKey } = useClock();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');

  const choose = (value) => {
    setOpen(false);
    setName('');
    setWaitingFor(meetingId, q.id, value).catch((err) => toast.error(err.message));
  };

  if (!open) {
    const days = q.waitingFor ? daysWaiting(q, todayKey) : 0;
    return (
      <button type="button" className={cx('link-chip-btn waiting-chip', q.waitingFor && 'is-waiting')} onClick={() => setOpen(true)}>
        <Hourglass size={12} aria-hidden />
        {q.waitingFor ? `Waiting for ${q.waitingFor}${days > 0 ? ` · ${days === 1 ? '1 day' : `${days} days`}` : ''}` : 'Waiting for…'}
      </button>
    );
  }

  const typed = name.trim().toLowerCase();
  const picks = people.filter((p) => p !== q.waitingFor && p.toLowerCase().includes(typed)).slice(0, PICKS);
  return (
    <form
      className="waiting-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim()) choose(name);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          setOpen(false);
        }
      }}
    >
      <div className="question-add">
        <input
          className="input input--sm"
          value={name}
          autoFocus
          maxLength={WAITING_MAX}
          onChange={(e) => setName(e.target.value)}
          placeholder="Who are you waiting for?"
          aria-label="Who are you waiting for?"
        />
        <Button type="submit" size="sm" disabled={!name.trim()}>
          Set
        </Button>
      </div>
      <div className="waiting-form__picks">
        {picks.map((p) => (
          <button key={p} type="button" className="filter-chip" onClick={() => choose(p)}>
            <Avatar name={p} size="xs" />
            {p}
          </button>
        ))}
        {q.waitingFor && (
          <Button variant="ghost" size="sm" onClick={() => choose(null)}>
            Not waiting any more
          </Button>
        )}
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
