import { useRef, useState } from 'react';
import { addDays, addMinutes, setHours, setMinutes, startOfDay } from 'date-fns';
import { AlarmClock, Check, ChevronDown, X } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { dismissReminder, setTaskDone, snoozeReminder } from '../../services/taskService';
import { isReminder } from '../../utils/reminders';
import { useLogOffer } from '../../hooks/useLogOffer';
import { Button } from '../ui/Button';
import { Popup } from '../ui/Popup';

const SNOOZE_OPTIONS = [
  { label: '10 minutes', at: () => addMinutes(new Date(), 10) },
  { label: '30 minutes', at: () => addMinutes(new Date(), 30) },
  { label: '1 hour', at: () => addMinutes(new Date(), 60) },
  { label: 'Tomorrow at 9:00 AM', at: () => setMinutes(setHours(startOfDay(addDays(new Date(), 1)), 9), 0) },
];

export function SnoozeMenu({ task, size = 'sm' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const toast = useToast();

  const snooze = async (option) => {
    setOpen(false);
    try {
      await snoozeReminder(task.id, option.at());
      toast.push({ message: `Snoozed "${task.title}" for ${option.label.toLowerCase().startsWith('tomorrow') ? 'until tomorrow morning' : option.label}.` });
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <span className="menu-anchor" ref={ref}>
      <Button size={size} icon={AlarmClock} onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}>
        Snooze
        <ChevronDown size={12} aria-hidden />
      </Button>
      {open && (
        <Popup anchor={ref} onClose={() => setOpen(false)} className="popup--list snooze-menu" role="menu">
          {SNOOZE_OPTIONS.map((o) => (
            <button key={o.label} type="button" role="menuitem" className="menu__item" onClick={() => snooze(o)}>
              {o.label}
            </button>
          ))}
        </Popup>
      )}
    </span>
  );
}

export function ReminderButtons({ task, size = 'sm' }) {
  const toast = useToast();
  const offerLog = useLogOffer();
  const run = (fn, message) => async () => {
    try {
      await fn();
      if (message) toast.push({ message });
    } catch (err) {
      toast.error(err.message);
    }
  };
  return (
    <div className="reminder-buttons">
      <SnoozeMenu task={task} size={size} />
      {!isReminder(task) && (
        <Button size={size} icon={X} onClick={run(() => dismissReminder(task.id), null)}>
          Dismiss
        </Button>
      )}
      <Button size={size} variant="primary" icon={Check} onClick={run(() => setTaskDone(task.id, true).then(() => !isReminder(task) && offerLog(task, `Completed "${task.title}".`)), null)}>
        Done
      </Button>
    </div>
  );
}
