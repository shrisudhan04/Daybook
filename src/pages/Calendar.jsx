import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { addDays, addMonths, addWeeks, endOfMonth, endOfWeek, format, startOfMonth, startOfWeek } from 'date-fns';
import { Bell, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useNewKey } from '../hooks/useNewKey';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { MonthView } from '../components/calendar/MonthView';
import { WeekView } from '../components/calendar/WeekView';
import { DayView } from '../components/calendar/DayView';
import { CalendarReminder, CalendarTrip, indexByDay } from '../components/calendar/CalendarItems';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { TaskRow } from '../components/tasks/TaskRow';
import { Segmented } from '../components/ui/Segmented';
import { Button, IconButton } from '../components/ui/Button';
import { MonthYearButton } from '../components/ui/MonthYear';
import { EmptyState, SectionBadge } from '../components/ui/misc';
import { rescheduleTask } from '../services/taskService';
import { fromDayKey, fullDate, relativeDayInline, toDayKey } from '../utils/date';
import { useSwipe } from '../hooks/useSwipe';

const VIEWS = [
  { value: 'month', label: 'Month' },
  { value: 'week', label: 'Week' },
  { value: 'day', label: 'Day' },
];

function readSaved() {
  try {
    return localStorage.getItem('daybook-calendar-view') || 'month';
  } catch {
    return 'month';
  }
}

export default function Calendar() {
  const { tasks, reminders, settings, loading, openTaskEditor, openReminder } = usePlanner();
  // A reminder of its own opens in the reminder editor, a task's in the task editor.
  const openItem = (t) => (t?.kind === 'reminder' ? openReminder(t.id) : openTaskEditor(t));
  const { now, todayKey } = useClock();
  // On a computer the month and the day's list below it fill the window exactly: the space left under the toolbar.
  const fitRef = useRef(null);
  useLayoutEffect(() => {
    const fit = () => {
      const el = fitRef.current;
      if (el) el.style.setProperty('--cal-top', `${Math.round(el.getBoundingClientRect().top + window.scrollY)}px`);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  });
  const toast = useToast();
  const [view, setViewState] = useState(readSaved);
  const [cursor, setCursor] = useState(todayKey);
  const [selected, setSelected] = useState(todayKey);
  const weekStartsOn = settings.weekStartsOn;

  const tickets = useLiveQuery(() => db.notes.filter((n) => n.kind === 'ticket' && !n.deletedAt).toArray(), []);
  // Repeating reminders show on every day they ring in the weeks on screen, and on the day whose list is open.
  const range = useMemo(() => {
    const day = fromDayKey(cursor);
    const from = toDayKey(startOfWeek(startOfMonth(day), { weekStartsOn }));
    const to = toDayKey(addDays(endOfWeek(endOfMonth(day), { weekStartsOn }), 7));
    return { from: selected < from ? selected : from, to: selected > to ? selected : to };
  }, [cursor, selected, weekStartsOn]);
  const index = useMemo(() => indexByDay(tasks, reminders, tickets || [], range), [tasks, reminders, tickets, range]);

  const setView = (v) => {
    setViewState(v);
    try {
      localStorage.setItem('daybook-calendar-view', v);
    } catch {
      /* ignore */
    }
  };

  const step = (dir) => {
    const date = fromDayKey(cursor);
    const next = view === 'month' ? addMonths(date, dir) : view === 'week' ? addWeeks(date, dir) : addDays(date, dir);
    goTo(toDayKey(next));
  };
  const goTo = (key) => {
    setCursor(key);
    if (view === 'day') setSelected(key);
  };
  // Swiping sideways moves to the next or previous month (or week, or day).
  const swipe = useSwipe((dir) => step(dir));
  const goToday = () => {
    setCursor(todayKey);
    setSelected(todayKey);
  };

  const create = (dueDate, dueTime = null) => openTaskEditor(null, { dueDate, dueTime });

  // A reminder for a day starts at 9 AM; later today, an hour from now.
  const remind = (day) => openReminder(null, day === todayKey && now.getHours() >= 9 ? {} : { dueDate: day, dueTime: '09:00' });

  useNewKey(() => create(view === 'month' ? selected : cursor));

  const onDropTask = async (id, dueDate, dueTime) => {
    const task = tasks.find((t) => t.id === id);
    if (!task || (task.dueDate === dueDate && (dueTime === undefined || task.dueTime === dueTime))) return;
    try {
      await rescheduleTask(id, dueDate, dueTime);
      toast.success(`Moved "${task.title}" to ${relativeDayInline(dueDate, todayKey)}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const openDay = (key) => {
    setCursor(key);
    setSelected(key);
    setView('day');
  };

  const date = fromDayKey(cursor);
  const title =
    view === 'month'
      ? format(date, 'MMMM yyyy')
      : view === 'week'
        ? `${format(startOfWeek(date, { weekStartsOn }), 'MMM d')} to ${format(endOfWeek(date, { weekStartsOn }), 'MMM d, yyyy')}`
        : fullDate(cursor);

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const agendaTasks = index.byDay.get(selected) || [];
  const agendaReminders = index.reminders.get(selected) || [];
  const agendaTrips = index.trips.get(selected) || [];

  return (
    <div className="page page--calendar">
      <PageHeader
        title="Calendar"
        subtitle="Drag a task to another day to reschedule it. Double-click a day to add one."
        actions={
          <>
            <Button icon={Bell} onClick={() => remind(view === 'month' ? selected : cursor)}>
              New reminder
            </Button>
            <Button variant="primary" icon={Plus} onClick={() => create(view === 'month' ? selected : cursor)}>
              New task
            </Button>
          </>
        }
      />
      <div className="cal-toolbar">
        <div className="cal-toolbar__nav">
          <IconButton icon={ChevronLeft} label={`Previous ${view}`} onClick={() => step(-1)} />
          <IconButton icon={ChevronRight} label={`Next ${view}`} onClick={() => step(1)} />
          <Button size="sm" icon={CalendarDays} onClick={goToday}>
            Today
          </Button>
          <h2 className="cal-toolbar__title" aria-live="polite">
            <MonthYearButton day={cursor} onChange={goTo}>
              {title}
            </MonthYearButton>
          </h2>
        </div>
        <Segmented label="Calendar view" value={view} onChange={setView} options={VIEWS} />
      </div>

      <div className="cal-legend" aria-hidden>
        <span><i className="swatch swatch--high" />High</span>
        <span><i className="swatch swatch--medium" />Medium</span>
        <span><i className="swatch swatch--low" />Low</span>
        <span><i className="swatch swatch--overdue" />Overdue</span>
        <span><i className="swatch swatch--reminder" />Reminder</span>
      </div>

      {view === 'month' && (
        <div className="cal-month-layout" ref={fitRef}>
          <div ref={swipe} className="cal-swipe">
          <MonthView
            cursor={cursor}
            index={index}
            now={now}
            todayKey={todayKey}
            weekStartsOn={weekStartsOn}
            selected={selected}
            onSelect={setSelected}
            onCreate={create}
            onOpen={openItem}
            onDropTask={onDropTask}
          />
          </div>
          <aside className="agenda" aria-label={`Agenda for ${fullDate(selected)}`}>
            <header className="agenda__header">
              <h3>
                <SectionBadge icon={CalendarCheck} />
                {fullDate(selected)}
              </h3>
              <Button size="sm" icon={Plus} onClick={() => create(selected)}>
                Add
              </Button>
            </header>
            {agendaTrips.length > 0 && (
              <div className="agenda__trips">
                {agendaTrips.map((n) => (
                  <CalendarTrip key={n.id} note={n} />
                ))}
              </div>
            )}
            {agendaTasks.length ? (
              <ul className="task-list">
                {agendaTasks.map((t) => (
                  <TaskRow key={t.id} task={t} showDate={false} dense />
                ))}
              </ul>
            ) : (
              <EmptyState icon={CalendarDays} title="Nothing planned" compact>
                {selected < todayKey ? 'No tasks were due on this day.' : 'Add a task for this day.'}
              </EmptyState>
            )}
            {agendaReminders.length > 0 && (
              <div className="agenda__reminders">
                <h4 className="task-group__label">
                  <SectionBadge small icon={Bell} tone={2} />
                  Reminders
                </h4>
                {agendaReminders.map((r) => (
                  <CalendarReminder key={r.task.id} item={r} onOpen={openItem} />
                ))}
              </div>
            )}
            <Button size="sm" variant="ghost" onClick={() => openDay(selected)}>
              Open day view
            </Button>
          </aside>
        </div>
      )}
      {view === 'week' && (
        <div ref={swipe} className="cal-swipe">
        <WeekView
          cursor={cursor}
          index={index}
          now={now}
          todayKey={todayKey}
          weekStartsOn={weekStartsOn}
          onCreate={create}
          onOpen={openItem}
          onOpenDay={openDay}
          onDropTask={onDropTask}
        />
        </div>
      )}
      {view === 'day' && (
        <div ref={swipe} className="cal-swipe">
          <DayView dayKey={cursor} index={index} now={now} todayKey={todayKey} onCreate={create} onOpen={openItem} onDropTask={onDropTask} />
        </div>
      )}
    </div>
  );
}
