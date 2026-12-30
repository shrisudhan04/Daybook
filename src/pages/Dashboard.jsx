import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, BellRing, CalendarClock, Flag, Inbox, NotebookPen, PictureInPicture2, Pin, StickyNote } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { DayHero } from '../components/dashboard/DayHero';
import { DayTimeline } from '../components/dashboard/DayTimeline';
import { QuickAddTask } from '../components/tasks/QuickAddTask';
import { TaskRow } from '../components/tasks/TaskRow';
import { QuickNote } from '../components/notes/QuickNote';
import { ReminderButtons } from '../components/reminders/ReminderActions';
import { EmptyState, Panel } from '../components/ui/misc';
import { Button, IconButton } from '../components/ui/Button';
import { hasSmallWindow, useSmallWindowOpen } from '../hooks/useSmallWindow';
import { addDaysKey, formatMoment, relativeDayInline, toDayKey } from '../utils/date';
import { compareTasks, isOpen, nextReminderAt, summarize, todaysPlan } from '../utils/taskLogic';
import { cx } from '../utils/cx';
import { justFinishedAll } from '../utils/motion';
import { noteExcerpt, noteTitle } from '../utils/notes';
import { notificationPermission, requestNotificationPermission } from '../services/notificationService';
import { updateSettings } from '../services/settingsService';

const PRIORITY_LIMIT = 8;

export default function Dashboard() {
  const { tasks, reminders, notes, settings, loading, openTaskEditor, activeReminders } = usePlanner();
  const { now, todayKey } = useClock();
  const toast = useToast();
  const navigate = useNavigate();
  const [showDone, setShowDone] = useState(false);
  const [smallOpen, setSmallOpen] = useSmallWindowOpen();

  const plan = useMemo(() => todaysPlan(tasks, todayKey), [tasks, todayKey]);
  const summary = summarize(plan, now);
  // Counts how often the last task of the day was finished while this page was open.
  const day = { day: todayKey, pending: summary.pending, completed: summary.completed };
  const [seen, setSeen] = useState(day);
  const [celebrated, setCelebrated] = useState(0);
  if (Object.keys(day).some((k) => day[k] !== seen[k])) {
    setSeen(day);
    if (justFinishedAll(seen, day)) setCelebrated(celebrated + 1);
  }

  const openPlan = plan.filter(isOpen).sort((a, b) => compareTasks(a, b, 'priority'));
  const doneToday = plan.filter((t) => !isOpen(t)).sort((a, b) => b.completedAt.localeCompare(a.completedAt));

  const weekEnd = addDaysKey(todayKey, 7);
  const upcoming = tasks
    .filter((t) => isOpen(t) && t.dueDate > todayKey && t.dueDate <= weekEnd)
    .sort((a, b) => compareTasks(a, b, 'due'))
    .slice(0, 6);

  const activeIds = new Set(activeReminders.map((t) => t.id));
  const soon = [...tasks, ...reminders]
    .map((t) => ({ task: t, at: nextReminderAt(t) }))
    .filter(({ task, at }) => at && at > now && at - now < 48 * 3600000 && !activeIds.has(task.id))
    .sort((a, b) => a.at - b.at)
    .slice(0, 5);

  const recentNotes = [...notes]
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 3);

  const permission = notificationPermission();
  const enableNotifications = async () => {
    const result = await requestNotificationPermission();
    if (result === 'granted') {
      await updateSettings({ browserNotifications: true });
      toast.success('Browser notifications are on.');
    } else if (result === 'denied') {
      toast.error('Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.');
    }
  };

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  return (
    <div className="page page--dashboard">
      <DayHero now={now} name={settings.name} plan={plan} summary={summary} celebrated={celebrated} />
      <DayTimeline tasks={plan} now={now} todayKey={todayKey} categories={settings.categories} onOpen={openTaskEditor} />
      <QuickAddTask />

      <div className="dash-grid">
        <Panel
          id="priorities"
          title="Today's priorities"
          icon={Flag}
          className="dash-grid__main"
          action={
            <span className="panel-actions">
              {openPlan.length > PRIORITY_LIMIT && (
                <Link className="link" to="/tasks?view=today">
                  See all {openPlan.length}
                </Link>
              )}
              {hasSmallWindow && (
                <IconButton
                  icon={PictureInPicture2}
                  active={smallOpen}
                  aria-pressed={smallOpen}
                  label={smallOpen ? 'Close the small window' : 'Keep today on top of other programs'}
                  onClick={() => setSmallOpen(!smallOpen)}
                />
              )}
            </span>
          }
        >
          {openPlan.length ? (
            <ul className="task-list">
              {openPlan.slice(0, PRIORITY_LIMIT).map((t) => (
                <TaskRow key={t.id} task={t} showDate={t.dueDate !== todayKey} />
              ))}
            </ul>
          ) : (
            <EmptyState
              icon={plan.length ? undefined : Inbox}
              picture={
                plan.length > 0 && (
                  <span className={cx('sunrise', celebrated > 0 && 'is-waiting')} aria-hidden>
                    <span />
                  </span>
                )
              }
              title={plan.length ? 'All clear for today' : 'Nothing planned yet'}
              compact
            >
              {plan.length
                ? 'Every task planned for today is done.'
                : 'Add a task above, or press T anywhere to open quick add.'}
            </EmptyState>
          )}
          {doneToday.length > 0 && (
            <div className="done-today">
              <button type="button" className="link done-today__toggle" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)}>
                {showDone ? 'Hide' : 'Show'} {doneToday.length} completed today
              </button>
              {showDone && (
                <ul className="task-list">
                  {doneToday.map((t) => (
                    <TaskRow key={t.id} task={t} showDate={false} />
                  ))}
                </ul>
              )}
            </div>
          )}
        </Panel>

        <Panel id="reminders" title="Reminders" icon={Bell} tone={2} className="dash-grid__side">
          {activeReminders.length > 0 && (
            <ul className="reminder-list">
              {activeReminders.map((t) => (
                <li key={t.id} className="reminder-item is-active">
                  <BellRing size={16} className="reminder-item__icon" aria-hidden />
                  <div className="reminder-item__body">
                    <button type="button" className="reminder-item__title" onClick={() => openTaskEditor(t)}>
                      {t.title}
                    </button>
                    <span className="reminder-item__when">Went off {formatMoment(nextReminderAt(t), todayKey)}</span>
                    <ReminderButtons task={t} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {soon.length > 0 && (
            <ul className="reminder-list">
              {soon.map(({ task, at }) => (
                <li key={task.id} className="reminder-item">
                  <Bell size={16} className="reminder-item__icon" aria-hidden />
                  <div className="reminder-item__body">
                    <button type="button" className="reminder-item__title" onClick={() => openTaskEditor(task)}>
                      {task.title}
                    </button>
                    <span className="reminder-item__when">{formatMoment(at, todayKey)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!activeReminders.length && !soon.length && (
            <EmptyState icon={Bell} title="No reminders in the next two days" compact>
              Set one on the Reminders page, or in a task.
            </EmptyState>
          )}
          {permission === 'default' && (
            <div className="notice">
              <p>Get reminders even when this tab is in the background.</p>
              <Button size="sm" variant="primary" icon={BellRing} onClick={enableNotifications}>
                Turn on notifications
              </Button>
            </div>
          )}
          {permission === 'granted' && !settings.browserNotifications && (
            <div className="notice">
              <p>Browser notifications are allowed but switched off.</p>
              <Button size="sm" onClick={() => updateSettings({ browserNotifications: true })}>
                Switch on
              </Button>
            </div>
          )}
        </Panel>

        <Panel
          id="deadlines"
          title="Upcoming deadlines"
          icon={CalendarClock}
          tone={3}
          className="dash-grid__main"
          action={
            <Link className="link" to="/tasks?view=upcoming">
              All upcoming
            </Link>
          }
        >
          {upcoming.length ? (
            <ul className="task-list">
              {upcoming.map((t) => (
                <TaskRow key={t.id} task={t} />
              ))}
            </ul>
          ) : (
            <EmptyState icon={CalendarClock} title="Nothing due in the next 7 days" compact>
              Tasks with a due date this week show up here.
            </EmptyState>
          )}
        </Panel>

        <Panel id="quick-note" title="Quick note" icon={StickyNote} tone={4} className="dash-grid__side">
          <QuickNote />
          {recentNotes.length > 0 && (
            <ul className="mini-notes">
              {recentNotes.map((n) => (
                <li key={n.id}>
                  <button type="button" className="mini-note" onClick={() => navigate(`/notes?id=${n.id}`)}>
                    <span className="mini-note__title">
                      {n.pinned ? <Pin size={12} aria-label="Pinned" /> : <NotebookPen size={12} aria-hidden />}
                      {noteTitle(n)}
                    </span>
                    <span className="mini-note__meta">
                      Edited {relativeDayInline(toDayKey(new Date(n.updatedAt)), todayKey)}
                    </span>
                    {noteExcerpt(n, 80) && <span className="mini-note__excerpt">{noteExcerpt(n, 80)}</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
