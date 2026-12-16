import { useEffect, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Plus } from 'lucide-react';
import { cx } from '../../utils/cx';
import { CalendarReminder, CalendarTrip, CalendarTask, dropTarget } from './CalendarItems';

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const pad = (n) => String(n).padStart(2, '0');

/** Hour-by-hour plan for one day. Click an hour to add a task at that time; drag tasks between hours. */
export function DayView({ dayKey, index, now, todayKey, onCreate, onOpen, onDropTask }) {
  const [over, setOver] = useState(null);
  const scrollRef = useRef(null);
  const tasks = index.byDay.get(dayKey) || [];
  const reminders = index.reminders.get(dayKey) || [];
  const trips = index.trips?.get(dayKey) || [];
  const tripsByHour = (h) => trips.filter((n) => n.ticket.time && Number(n.ticket.time.slice(0, 2)) === h);
  const untimed = tasks.filter((t) => !t.dueTime);
  const byHour = (h) => tasks.filter((t) => t.dueTime && Number(t.dueTime.slice(0, 2)) === h);
  const remindersByHour = (h) => reminders.filter((r) => r.at.getHours() === h);
  const isToday = dayKey === todayKey;

  useEffect(() => {
    const first = tasks.filter((t) => t.dueTime).map((t) => Number(t.dueTime.slice(0, 2)));
    const target = isToday ? Math.max(0, now.getHours() - 1) : first.length ? Math.min(...first) : 8;
    const row = scrollRef.current?.querySelector(`[data-hour="${target}"]`);
    if (row) scrollRef.current.scrollTop = row.offsetTop - 8;
    // only when the day changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const dropOnHour = (id, hourKey) => onDropTask(id, dayKey, hourKey === 'allday' ? null : `${pad(hourKey)}:00`);

  return (
    <div className="day">
      <section className={cx('day__allday', over === 'allday' && 'is-drop')} aria-label="No set time" {...dropTarget(dropOnHour, setOver, 'allday')}>
        <span className="day__allday-label">Any time</span>
        <div className="day__allday-items">
          {trips.filter((n) => !n.ticket.time).map((n) => (
            <CalendarTrip key={`t-${n.id}`} note={n} />
          ))}
          {untimed.map((t) => (
            <CalendarTask key={t.id} task={t} now={now} onOpen={onOpen} />
          ))}
          {!untimed.length && !trips.some((n) => !n.ticket.time) && <span className="week__empty">No untimed tasks</span>}
        </div>
        <button type="button" className="btn btn--ghost btn--sm" onClick={() => onCreate(dayKey, null)}>
          <Plus size={14} aria-hidden />
          <span>Add</span>
        </button>
      </section>
      <div className="day__hours" ref={scrollRef}>
        {HOURS.map((h) => {
          const items = byHour(h);
          const rem = remindersByHour(h);
          const nowHere = isToday && now.getHours() === h;
          return (
            <div
              key={h}
              data-hour={h}
              className={cx('day__hour', over === h && 'is-drop', isToday && h < now.getHours() && 'is-past')}
              {...dropTarget(dropOnHour, setOver, h)}
            >
              <span className="day__hour-label">{format(new Date(2000, 0, 1, h), 'h a')}</span>
              <div className="day__hour-slot">
                {nowHere && <span className="day__now" style={{ top: `${(now.getMinutes() / 60) * 100}%` }} aria-label={`Now, ${format(now, 'h:mm a')}`} />}
                {tripsByHour(h).map((n) => (
                  <CalendarTrip key={`t-${n.id}`} note={n} />
                ))}
                {items.map((t) => (
                  <CalendarTask key={t.id} task={t} now={now} onOpen={onOpen} />
                ))}
                {rem.map((r) => (
                  <CalendarReminder key={`r-${r.task.id}`} item={r} onOpen={onOpen} />
                ))}
                <button type="button" className="day__hour-add" onClick={() => onCreate(dayKey, `${pad(h)}:00`)} aria-label={`Add task at ${format(new Date(2000, 0, 1, h), 'h a')}`}>
                  <Plus size={14} aria-hidden />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
