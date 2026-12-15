import { AlarmClock, AlarmClockOff, Bell, BellRing, Plus, Trash2 } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { AlarmNotice } from '../components/reminders/AlarmNotice';
import { ReminderButtons } from '../components/reminders/ReminderActions';
import { deleteReminder } from '../components/reminders/ReminderEditor';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState, Panel } from '../components/ui/misc';
import { setReminderOn } from '../services/reminderService';
import { formatMoment, formatTime, relativeDay, toDayKey } from '../utils/date';
import { repeatLabel, repeats, ringsAt, timeUntil } from '../utils/reminders';
import { isOpen, nextReminderAt } from '../utils/taskLogic';
import { cx } from '../utils/cx';

function ReminderRow({ row }) {
  const { openReminder } = usePlanner();
  const { now, todayKey } = useClock();
  const toast = useToast();
  const on = isOpen(row);
  const alarm = !!row.reminder?.alarm;
  const at = nextReminderAt(row);
  const ringing = on && at <= now;
  const Icon = alarm ? BellRing : Bell;

  const toggle = async () => {
    try {
      const saved = await setReminderOn(row.id, !on);
      if (!on) toast.success(`${alarm ? 'Rings' : 'Reminds you'} in ${timeUntil(ringsAt(saved), new Date())}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  let when = 'Off';
  if (ringing) when = `Went off ${formatMoment(at, todayKey)}`;
  else if (on) when = row.reminder.snoozedUntil ? `Snoozed until ${formatMoment(at, todayKey)}` : `${relativeDay(toDayKey(at), todayKey)}, in ${timeUntil(at, now)}`;
  if (repeats(row)) when += ` · ${repeatLabel(row)}`;

  return (
    <li className={cx('alarm-row', !on && 'is-off', ringing && 'is-ringing')}>
      <button type="button" className="alarm-row__open" onClick={() => openReminder(row.id)}>
        <span className="alarm-row__time">{formatTime(row.dueTime)}</span>
        <span className="alarm-row__text">
          <span className="alarm-row__title">{row.title}</span>
          <span className="alarm-row__when">
            <Icon size={12} role="img" aria-label={alarm ? 'Alarm' : 'Notification'} />
            {when}
          </span>
        </span>
      </button>
      {!on && <IconButton icon={Trash2} label={`Delete "${row.title}"`} tone="danger" onClick={() => deleteReminder(row, toast)} />}
      <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`${row.title}, ${formatTime(row.dueTime)}`} onClick={toggle}>
        <span className="switch__thumb" />
      </button>
      {ringing && <ReminderButtons task={row} />}
    </li>
  );
}

/** Reminders of their own, like the alarms in a clock app. Those of tasks stay with their tasks. */
export default function Reminders() {
  const { reminders, loading, openReminder } = usePlanner();
  const { now } = useClock();
  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const on = reminders.filter(isOpen).sort((a, b) => nextReminderAt(a) - nextReminderAt(b));
  const off = reminders.filter((r) => !isOpen(r)).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const next = on.find((r) => nextReminderAt(r) > now);
  const add = (
    <Button variant="primary" icon={Plus} onClick={() => openReminder()}>
      New reminder
    </Button>
  );
  const list = (rows) => (
    <ul className="alarm-list">
      {rows.map((r) => (
        <ReminderRow key={r.id} row={r} />
      ))}
    </ul>
  );

  return (
    <div className="page page--reminders">
      <PageHeader
        title="Reminders"
        subtitle={next ? `Next one in ${timeUntil(nextReminderAt(next), now)}` : 'Set an alarm for anything you want to remember'}
        actions={reminders.length > 0 && add}
      />
      <div className="reminders">
        <AlarmNotice />
        {!reminders.length && (
          <EmptyState icon={AlarmClock} title="No reminders yet" action={add}>
            Pick a time and Onedesk rings like an alarm clock.
          </EmptyState>
        )}
        {on.length > 0 && (
          <Panel id="reminders-on" title="On" icon={AlarmClock} tone={1}>
            {list(on)}
          </Panel>
        )}
        {off.length > 0 && (
          <Panel id="reminders-off" title="Off" icon={AlarmClockOff} tone={4}>
            {list(off)}
          </Panel>
        )}
      </div>
    </div>
  );
}
