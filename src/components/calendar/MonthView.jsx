import { useLayoutEffect, useRef, useState } from 'react';
import { addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { Plus } from 'lucide-react';
import { fromDayKey, toDayKey } from '../../utils/date';
import { isOverdue } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { CalendarReminder, CalendarTrip, CalendarTask, dropTarget } from './CalendarItems';

const MAX_VISIBLE = 3;
const ITEM = 22; // an item and the gap under it, where the month fills the window (calendar.css)

/**
 * How many whole items a day has room for where the month fills the window (its rows share the height, so what
 * doesn't fit would be cut off); null where rows grow with what is in them.
 */
function useRoom(rows) {
  const grid = useRef(null);
  const [room, setRoom] = useState(null);
  useLayoutEffect(() => {
    const el = grid.current;
    const measure = () => {
      const cell = el.querySelector('.month__cell');
      if (!cell || getComputedStyle(cell).overflow !== 'hidden') return setRoom(null);
      const { paddingTop, paddingBottom } = getComputedStyle(cell);
      const free = el.clientHeight / rows - 1 - parseFloat(paddingTop) - parseFloat(paddingBottom) - 26 - 4;
      return setRoom(Math.max(1, Math.floor((free + 2) / ITEM)));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(el);
    return () => watch.disconnect();
  }, [rows]);
  return [grid, room];
}

export function MonthView({ cursor, index, now, todayKey, weekStartsOn, selected, onSelect, onCreate, onOpen, onDropTask }) {
  const [over, setOver] = useState(null);
  const month = fromDayKey(cursor);
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn }),
  });
  const [grid, fits] = useRoom(days.length / 7);
  const most = fits ?? MAX_VISIBLE;
  const weekdays = Array.from({ length: 7 }, (_, i) => format(addDays(startOfWeek(month, { weekStartsOn }), i), 'EEE'));

  return (
    <div className="month" role="grid" aria-label={format(month, 'MMMM yyyy')}>
      <div className="month__weekdays" role="row">
        {weekdays.map((d) => (
          <span key={d} role="columnheader" className="month__weekday">
            {d}
          </span>
        ))}
      </div>
      <div className="month__grid" ref={grid}>
        {days.map((date) => {
          const key = toDayKey(date);
          const tasks = index.byDay.get(key) || [];
          const reminders = index.reminders.get(key) || [];
          const trips = index.trips?.get(key) || [];
          const items = trips.length + tasks.length + reminders.length;
          const room = Math.max(0, most - trips.length);
          const hasOverdue = tasks.some((t) => isOverdue(t, now));
          const hasHigh = tasks.some((t) => t.priority === 'high' && t.status !== 'done');
          const more = items > most && (
            <button
              type="button"
              className="month__more"
              onClick={(e) => {
                e.stopPropagation();
                onSelect(key);
              }}
            >
              {items - most} more
            </button>
          );
          return (
            <div
              key={key}
              role="gridcell"
              tabIndex={0}
              aria-selected={selected === key}
              aria-label={`${format(date, 'EEEE, MMMM d')}: ${items ? `${tasks.length} tasks` : 'nothing planned'}`}
              className={cx(
                'month__cell',
                date.getMonth() !== month.getMonth() && 'is-outside',
                key === todayKey && 'is-today',
                selected === key && 'is-selected',
                hasOverdue && 'has-overdue',
                over === key && 'is-drop',
              )}
              onClick={() => onSelect(key)}
              onDoubleClick={() => onCreate(key)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') onSelect(key);
              }}
              {...dropTarget(onDropTask, setOver, key)}
            >
              <div className="month__cell-head">
                <span className="month__date">{date.getDate()}</span>
                {hasHigh && <span className="deadline-mark" title="High-priority deadline" />}
                {fits !== null && more}
                <button
                  type="button"
                  className="month__add"
                  aria-label={`Add task on ${format(date, 'MMMM d')}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onCreate(key);
                  }}
                >
                  <Plus size={14} aria-hidden />
                </button>
              </div>
              <div className="month__items">
                {trips.slice(0, most).map((n) => (
                  <CalendarTrip key={`t-${n.id}`} note={n} compact />
                ))}
                {tasks.slice(0, room).map((t) => (
                  <CalendarTask key={t.id} task={t} now={now} onOpen={onOpen} />
                ))}
                {tasks.length < room &&
                  reminders.slice(0, room - tasks.length).map((r) => <CalendarReminder key={`r-${r.task.id}`} item={r} onOpen={onOpen} />)}
                {fits === null && more}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
