import { useRef, useState } from 'react';
import { AlarmClock, Bell, BellRing, CalendarCheck, CalendarClock, CalendarDays, ChevronDown, History, Inbox, ListChecks, Repeat, RotateCcw, Trash2, CornerDownRight } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { restoreTask, setTaskDone, softDeleteTask, toggleSubtask, rescheduleTask } from '../../services/taskService';
import { formatDue, formatTime, relativeDayInline } from '../../utils/date';
import { isOverdue, nextReminderAt } from '../../utils/taskLogic';
import { recurrenceLabel } from '../../utils/recurrence';
import { cx } from '../../utils/cx';
import { afterAnimation, reducedMotion } from '../../utils/motion';
import { useLogOffer } from '../../hooks/useLogOffer';
import { TaskCheck } from '../ui/TaskCheck';
import { CategoryTag, Chip, SectionBadge } from '../ui/misc';
import { IconButton } from '../ui/Button';

const TICK_MS = 500; // shows the tick before a finished task leaves its list

const PRIORITY_LABEL = { high: 'High priority', medium: 'Medium priority', low: 'Low priority' };

export function useTaskActions() {
  const toast = useToast();
  const { todayKey } = useClock();
  const offerLog = useLogOffer();

  const toggleDone = async (task) => {
    try {
      const done = task.status !== 'done';
      const { spawned } = await setTaskDone(task.id, done);
      if (done) offerLog(task, spawned ? `Completed. Next one is set for ${relativeDayInline(spawned.dueDate, todayKey)}.` : null);
      return true;
    } catch (err) {
      toast.error(err.message);
      return false;
    }
  };

  const remove = async (task) => {
    try {
      await softDeleteTask(task.id);
      toast.push({
        message: `"${task.title}" moved to trash.`,
        action: { label: 'Undo', onClick: () => restoreTask(task.id).catch((e) => toast.error(e.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const moveToToday = async (task) => {
    try {
      await rescheduleTask(task.id, todayKey);
      toast.success(`"${task.title}" moved to today.`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  return { toggleDone, remove, moveToToday };
}

export function TaskRow({ task, showDate = true, showCategory = true, dense = false }) {
  const { openTaskEditor, settings } = usePlanner();
  const { now, todayKey } = useClock();
  const { toggleDone, remove, moveToToday } = useTaskActions();
  const toast = useToast();
  const [expanded, setExpanded] = useState(false);

  const [ticked, setTicked] = useState(false); // the tick shows before the task is saved as done
  const callOff = useRef(null);

  const done = task.status === 'done';
  if (done && ticked) setTicked(false);
  const finishing = ticked && !done;

  const onTick = () => {
    if (callOff.current) {
      callOff.current();
      callOff.current = null;
      setTicked(false);
    } else if (done || reducedMotion()) {
      toggleDone(task);
    } else if (!ticked) {
      setTicked(true);
      callOff.current = afterAnimation(TICK_MS, async () => {
        callOff.current = null;
        if (!(await toggleDone(task))) setTicked(false);
      });
    }
  };

  const overdue = isOverdue(task, now);
  const subDone = task.subtasks.filter((s) => s.done).length;
  const reminderAt = nextReminderAt(task);
  const fromEarlier = !done && task.dueDate && task.dueDate < todayKey;

  return (
    <li className={cx('task-row', done && 'is-done', finishing && 'is-finishing', overdue && 'is-overdue', dense && 'task-row--dense')}>
      <div className="task-row__line">
        <TaskCheck
          checked={done || finishing}
          priority={task.priority}
          onChange={onTick}
          label={done || finishing ? `Mark "${task.title}" as not done` : `Complete "${task.title}"`}
        />
        <button type="button" className="task-row__main" onClick={() => openTaskEditor(task)}>
          <span className="task-row__title">{task.title}</span>
          <span className="task-row__meta">
            {showDate && task.dueDate && (
              <span className={cx('meta', overdue && 'meta--danger')}>
                {overdue && <AlarmClock size={12} aria-hidden />}
                {overdue ? `Overdue: ${formatDue(task, todayKey)}` : formatDue(task, todayKey)}
              </span>
            )}
            {!showDate && task.dueTime && <span className={cx('meta', overdue && 'meta--danger')}>{formatTime(task.dueTime)}</span>}
            {showCategory && <CategoryTag name={task.category} categories={settings.categories} />}
            {task.subtasks.length > 0 && (
              <span className="meta">
                <ListChecks size={12} aria-hidden />
                {subDone}/{task.subtasks.length}
              </span>
            )}
            {task.recurrence !== 'none' && (
              <span className="meta" title={recurrenceLabel(task.recurrence)}>
                <Repeat size={12} aria-hidden />
                {recurrenceLabel(task.recurrence)}
              </span>
            )}
            {reminderAt && (
              <span className="meta" title={`${task.reminder.alarm ? 'Alarm' : 'Reminder'}: ${reminderAt.toLocaleString()}`}>
                {task.reminder.alarm ? <BellRing size={12} aria-hidden /> : <Bell size={12} aria-hidden />}
                <span className="sr-only">{task.reminder.alarm ? 'Has an alarm' : 'Has a reminder'}</span>
              </span>
            )}
            {fromEarlier && task.carriedOver && <Chip tone="warning">Carried over</Chip>}
          </span>
        </button>
        <span className={cx('prio-flag', `prio-flag--${task.priority}`)} title={PRIORITY_LABEL[task.priority]}>
          <span className="sr-only">{PRIORITY_LABEL[task.priority]}</span>
        </span>
        <div className="task-row__actions">
          {fromEarlier && (
            <IconButton icon={CornerDownRight} label="Move to today" onClick={() => moveToToday(task)} />
          )}
          {task.subtasks.length > 0 && (
            <IconButton
              icon={ChevronDown}
              label={expanded ? 'Hide subtasks' : 'Show subtasks'}
              aria-expanded={expanded}
              className={cx('chevron', expanded && 'is-open')}
              onClick={() => setExpanded((v) => !v)}
            />
          )}
          {done ? (
            <IconButton icon={RotateCcw} label="Mark as not done" onClick={() => toggleDone(task)} className="hide-sm" />
          ) : null}
          <IconButton icon={Trash2} label={`Delete "${task.title}"`} tone="danger" onClick={() => remove(task)} />
        </div>
      </div>
      {expanded && (
        <ul className="subtask-list">
          {task.subtasks.map((s) => (
            <li key={s.id} className={cx('subtask', s.done && 'is-done')}>
              <TaskCheck
                square
                checked={s.done}
                label={s.done ? `Mark subtask "${s.title}" as not done` : `Complete subtask "${s.title}"`}
                onChange={() => toggleSubtask(task.id, s.id).catch((e) => toast.error(e.message))}
              />
              <span>{s.title}</span>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}

const groupIcon = (key, todayKey) => {
  if (key === '0-carried') return History;
  if (key === '1-today' || key === todayKey) return CalendarCheck;
  if (key === '9999-99-99') return Inbox;
  return key < todayKey ? CalendarClock : CalendarDays;
};

export function TaskGroups({ groups, showDate = true, emptyState }) {
  const { todayKey } = useClock();
  if (!groups.length) return emptyState || null;
  return (
    <div className="task-groups">
      {groups.map((g, i) => (
        <section key={g.key} className="task-group" aria-label={g.label}>
          <h3 className="task-group__label">
            <SectionBadge small icon={groupIcon(g.key, todayKey)} tone={(i % 4) + 1} />
            {g.label}
            <span className="task-group__count">{g.tasks.length}</span>
          </h3>
          <ul className="task-list">
            {g.tasks.map((t) => (
              <TaskRow key={t.id} task={t} showDate={showDate} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
