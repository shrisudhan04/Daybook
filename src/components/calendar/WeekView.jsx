import { useState } from 'react';
import { eachDayOfInterval, endOfWeek, format, startOfWeek } from 'date-fns';
import { Plus } from 'lucide-react';
import { fromDayKey, toDayKey } from '../../utils/date';
import { cx } from '../../utils/cx';
import { CalendarReminder, CalendarTrip, CalendarTask, dropTarget } from './CalendarItems';

export function WeekView({ cursor, index, now, todayKey, weekStartsOn, onCreate, onOpen, onOpenDay, onDropTask }) {
  const [over, setOver] = useState(null);
  const date = fromDayKey(cursor);
  const days = eachDayOfInterval({ start: startOfWeek(date, { weekStartsOn }), end: endOfWeek(date, { weekStartsOn }) });

  return (
    <div className="week">
      {days.map((d) => {
        const key = toDayKey(d);
        const tasks = index.byDay.get(key) || [];
        const reminders = index.reminders.get(key) || [];
        return (
          <section
            key={key}
            className={cx('week__col', key === todayKey && 'is-today', key < todayKey && 'is-past', over === key && 'is-drop')}
            aria-label={format(d, 'EEEE, MMMM d')}
            {...dropTarget(onDropTask, setOver, key)}
          >
            <button type="button" className="week__head" onClick={() => onOpenDay(key)} title="Open day view">
              <span className="week__weekday">{format(d, 'EEE')}</span>
              <span className="week__date">{d.getDate()}</span>
            </button>
            <div className="week__items">
              {(index.trips?.get(key) || []).map((n) => (
                <CalendarTrip key={`t-${n.id}`} note={n} />
              ))}
              {tasks.map((t) => (
                <CalendarTask key={t.id} task={t} now={now} onOpen={onOpen} />
              ))}
              {reminders.map((r) => (
                <CalendarReminder key={`r-${r.task.id}`} item={r} onOpen={onOpen} />
              ))}
              {!tasks.length && !reminders.length && !index.trips?.get(key)?.length && <span className="week__empty">Free</span>}
            </div>
            <button type="button" className="week__add" onClick={() => onCreate(key)} aria-label={`Add task on ${format(d, 'MMMM d')}`}>
              <Plus size={14} aria-hidden />
              <span>Add</span>
            </button>
          </section>
        );
      })}
    </div>
  );
}
