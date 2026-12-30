import { useEffect, useRef, useState } from 'react';
import { AlarmClock, AlarmClockOff, Bell, BellOff, BellRing, CalendarSync, Plus, Route, Trash2 } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { usePlanner } from '../context/plannerContextObject';
import { useNewKey } from '../hooks/useNewKey';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { AlarmNotice } from '../components/reminders/AlarmNotice';
import { ReminderButtons } from '../components/reminders/ReminderActions';
import { deleteReminder } from '../components/reminders/ReminderEditor';
import { RENEWAL_ICONS, RenewalDialog, deleteRenewalWithUndo } from '../components/reminders/RenewalDialog';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState, Panel } from '../components/ui/misc';
import { setReminderOn } from '../services/reminderService';
import { formatMoment, formatTime, relativeDay, relativeDayInline, toDayKey } from '../utils/date';
import { leadLabel, leadMinutes, repeatLabel, repeats, ringsAt, timeUntil } from '../utils/reminders';
import { isOpen, nextReminderAt } from '../utils/taskLogic';
import { cx } from '../utils/cx';
import { daysLeft, leftLabel, leftTone, renewalKind, renewalTitle, shortDate } from '../utils/renewals';
import { remindAt, tripOver } from '../utils/tickets';
import { deleteTicketReminder, undoTicketReminderDelete } from '../services/ticketService';

/**
 * Delete shows on a long press (phone) or a right click (computer), and hides again on a tap anywhere else.
 * The tap that ends a long press doesn't open the reminder.
 */
function useHoldToShow() {
  const [shown, setShown] = useState(false);
  const row = useRef(null);
  const timer = useRef(null);
  const held = useRef(false);
  useEffect(() => {
    if (!shown) return undefined;
    const away = (e) => !row.current?.contains(e.target) && setShown(false);
    const esc = (e) => e.key === 'Escape' && setShown(false);
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', away);
      document.removeEventListener('keydown', esc);
    };
  }, [shown]);
  useEffect(() => () => clearTimeout(timer.current), []);
  const stop = () => clearTimeout(timer.current);
  return {
    shown,
    rowProps: {
      ref: row,
      onContextMenu: (e) => {
        e.preventDefault();
        setShown(true);
      },
      onPointerDown: (e) => {
        if (e.pointerType === 'mouse') return;
        held.current = false;
        stop();
        timer.current = setTimeout(() => {
          held.current = true;
          setShown(true);
          navigator.vibrate?.(15);
        }, 500);
      },
      onPointerUp: stop,
      onPointerMove: stop,
      onPointerCancel: stop,
      onClickCapture: (e) => {
        if (!held.current) return;
        held.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}

function ReminderRow({ row }) {
  const { openReminder } = usePlanner();
  const hold = useHoldToShow();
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
  if (leadMinutes(row)) when = on && !ringing ? `${relativeDay(row.dueDate, todayKey)} · reminder ${formatMoment(at, todayKey)}` : `${when} · ${leadLabel(leadMinutes(row))} before`;
  if (repeats(row)) when += ` · ${repeatLabel(row)}`;

  return (
    <li className={cx('alarm-row', !on && 'is-off', ringing && 'is-ringing', hold.shown && 'is-holding')} {...hold.rowProps}>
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
      {hold.shown && <IconButton icon={Trash2} label={`Delete "${row.title}"`} tone="danger" className="alarm-row__delete" onClick={() => deleteReminder(row, toast)} />}
      <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`${row.title}, ${formatTime(row.dueTime)}`} onClick={toggle}>
        <span className="switch__thumb" />
      </button>
      {ringing && <ReminderButtons task={row} />}
    </li>
  );
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A ticket's trip: its time, the trip as a badge, the day, and the switch of its reminder when it has one. */
function TripRow({ note, reminder }) {
  const { todayKey } = useClock();
  const navigate = useNavigate();
  const toast = useToast();
  const hold = useHoldToShow();
  const removeReminder = async () => {
    try {
      const undo = await deleteTicketReminder(note);
      toast.push({
        message: `Reminder for ${[note.ticket.from, note.ticket.to].filter(Boolean).join(' → ')} moved to trash. The ticket stays.`,
        action: { label: 'Undo', onClick: () => undoTicketReminderDelete(undo).catch((err) => toast.error(err.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };
  const t = note.ticket;
  const on = !!reminder && isOpen(reminder);
  const route = [t.from, t.to].filter(Boolean).join(' → ');
  const toggle = async () => {
    try {
      if (!on) {
        // A trip's reminder rings before departure, never on another day.
        const at = remindAt(t);
        if (!at || new Date(`${at.date}T${at.time}`) <= new Date()) {
          toast.error("The time to remind you of this trip has passed.");
          return;
        }
        await setReminderOn(reminder.id, true, at.date);
        return;
      }
      await setReminderOn(reminder.id, false);
    } catch (err) {
      toast.error(err.message);
    }
  };
  const day = relativeDay(t.date, todayKey);
  const [, month, date] = t.date.split('-');
  const arrives = t.endDate && t.endDate !== t.date ? `arrives ${relativeDayInline(t.endDate, todayKey)}${t.endTime ? ` ${formatTime(t.endTime)}` : ''}` : t.endTime ? `arrives ${formatTime(t.endTime)}` : '';
  return (
    <li className={cx('alarm-row', !on && 'is-off', hold.shown && reminder && 'is-holding')} {...hold.rowProps}>
      <button type="button" className="alarm-row__open" onClick={() => navigate('/tickets')}>
        <span className="alarm-row__time">{t.time ? formatTime(t.time) : `${MONTHS[Number(month) - 1]} ${Number(date)}`}</span>
        <span className="alarm-row__text">
          <span className="alarm-row__title">{route}</span>
          <span className="alarm-row__when">
            {on ? <Bell size={12} role="img" aria-label="Notification" /> : <BellOff size={12} role="img" aria-label="No reminder" />}
            {[day, arrives].filter(Boolean).join(', ')}
            {on && reminder.dueTime && (reminder.dueDate !== t.date || reminder.dueTime !== t.time) && (
              <span className="trip-remind"> · reminder {reminder.dueDate !== t.date ? `${relativeDayInline(reminder.dueDate, todayKey)} ` : ''}{formatTime(reminder.dueTime)}</span>
            )}
          </span>
        </span>
      </button>
      {hold.shown && reminder && <IconButton icon={Trash2} label={`Delete the reminder for ${route}`} tone="danger" className="alarm-row__delete" onClick={removeReminder} />}
      {reminder && (
        <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`Remind me of ${route}`} onClick={toggle}>
          <span className="switch__thumb" />
        </button>
      )}
    </li>
  );
}

/** Something that expires: its date, what it is, the next reminder, and how long is left. */
function RenewalRow({ note, next, onOpen }) {
  const { now, todayKey } = useClock();
  const toast = useToast();
  const hold = useHoldToShow();
  const r = note.renewal;
  const left = daysLeft(r, todayKey);
  const Icon = RENEWAL_ICONS[r.kind] || RENEWAL_ICONS.other;
  const at = next && nextReminderAt(next);
  return (
    <li className={cx('alarm-row', hold.shown && 'is-holding')} {...hold.rowProps}>
      <button type="button" className="alarm-row__open" onClick={onOpen}>
        <span className={cx('renewal-icon', `status--${renewalKind(r.kind).tone}`)} aria-hidden>
          <Icon size={18} />
        </span>
        <span className="alarm-row__text">
          <span className="alarm-row__title">{renewalTitle(r)}</span>
          <span className="alarm-row__when">
            {[r.name && renewalKind(r.kind).label, shortDate(r.date), at && (at <= now ? 'reminder went off' : `reminder ${relativeDayInline(toDayKey(at), todayKey)}`)].filter(Boolean).join(' · ')}
          </span>
        </span>
      </button>
      <span className={cx('renewal-left', `status--${leftTone(left)}`)}>{leftLabel(left)}</span>
      {hold.shown && <IconButton icon={Trash2} label={`Delete "${renewalTitle(r)}"`} tone="danger" className="alarm-row__delete" onClick={() => deleteRenewalWithUndo(note, toast)} />}
    </li>
  );
}

/** Reminders of their own, like the alarms in a clock app. Those of tasks stay with their tasks. */
export default function Reminders() {
  const { reminders: all, loading, openReminder } = usePlanner();
  useNewKey(() => openReminder());
  const { now, todayKey } = useClock();
  const tickets = useLiveQuery(() => db.notes.filter((n) => n.kind === 'ticket' && !n.deletedAt).toArray(), []);
  const renewals = useLiveQuery(() => db.notes.filter((n) => n.kind === 'renewal' && !n.deletedAt).toArray(), []);
  const [renewal, setRenewal] = useState(null); // 'new', or the renewal being changed
  if (loading || !tickets || !renewals) return <div className="page page--loading" aria-busy="true" />;

  // Tickets show under Trips, with the switch of their reminder; their reminders aren't listed again below.
  const trips = tickets
    .filter((n) => n.ticket?.date && !tripOver(n.ticket, now))
    .sort((a, b) => `${a.ticket.date}T${a.ticket.time}`.localeCompare(`${b.ticket.date}T${b.ticket.time}`));
  const ofTicket = new Set(tickets.map((n) => n.reminderId).filter(Boolean));
  // A renewal's reminders show with it, not again below.
  const reminders = all.filter((r) => !ofTicket.has(r.id) && !r.renewal);
  const expiring = renewals.filter((n) => n.renewal?.date).sort((a, b) => a.renewal.date.localeCompare(b.renewal.date));
  const nextOf = (id) => all.filter((r) => r.renewal === id && isOpen(r)).sort((a, b) => nextReminderAt(a) - nextReminderAt(b))[0];
  const any = reminders.length > 0 || trips.length > 0 || expiring.length > 0;
  const on = reminders.filter(isOpen).sort((a, b) => nextReminderAt(a) - nextReminderAt(b));
  const off = reminders.filter((r) => !isOpen(r)).sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const next = on.find((r) => nextReminderAt(r) > now);
  const add = (
    <>
      <Button icon={CalendarSync} onClick={() => setRenewal('new')}>
        New renewal
      </Button>
      <Button variant="primary" icon={Plus} onClick={() => openReminder()}>
        New reminder
      </Button>
    </>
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
        actions={any && add}
      />
      <div className="reminders">
        <AlarmNotice />
        {trips.length > 0 && (
          <Panel id="reminders-trips" title="Trips" icon={Route} tone={2}>
            <ul className="alarm-list">
              {trips.map((n) => (
                <TripRow key={n.id} note={n} reminder={all.find((r) => r.id === n.reminderId)} />
              ))}
            </ul>
          </Panel>
        )}
        {expiring.length > 0 && (
          <Panel id="reminders-renewals" title="Renewals" icon={CalendarSync} tone={3}>
            <ul className="alarm-list">
              {expiring.map((n) => (
                <RenewalRow key={n.id} note={n} next={nextOf(n.id)} onOpen={() => setRenewal(n)} />
              ))}
            </ul>
          </Panel>
        )}
        {!any && (
          <EmptyState icon={AlarmClock} title="No reminders yet" action={<div className="empty__actions">{add}</div>}>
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
      {renewal && <RenewalDialog item={renewal === 'new' ? null : renewal} onClose={() => setRenewal(null)} />}
    </div>
  );
}
