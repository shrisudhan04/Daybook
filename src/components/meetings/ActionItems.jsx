import { useMemo, useState } from 'react';
import { CalendarDays, Clock, ListTodo, Plus } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { addActionItem } from '../../services/meetingService';
import { setTaskDone } from '../../services/taskService';
import { parseQuickTask } from '../../utils/quickParse';
import { defaultReminderFor, isOpen } from '../../utils/taskLogic';
import { formatDue, formatTime, relativeDay } from '../../utils/date';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Chip, SectionBadge } from '../ui/misc';
import { useLogOffer } from '../../hooks/useLogOffer';
import { TaskCheck } from '../ui/TaskCheck';

/** The tasks linked to a meeting, in the order they were added. */
export const meetingTasks = (meeting, tasks) =>
  (meeting.linkedTaskIds || []).map((id) => tasks.find((t) => t.id === id)).filter(Boolean);

/** What people agreed to do: ordinary Onedesk tasks linked to the meeting. */
export function ActionItems({ meeting: m, headingId }) {
  const { tasks, settings, openTaskEditor } = usePlanner();
  const { todayKey } = useClock();
  const offerLog = useLogOffer();
  const toast = useToast();
  const [text, setText] = useState('');
  const items = meetingTasks(m, tasks);
  const parsed = useMemo(
    () => parseQuickTask(text, { todayKey, categories: settings.categories }),
    [text, todayKey, settings.categories],
  );

  const add = async (e) => {
    e.preventDefault();
    if (!parsed.title) return;
    const typed = text;
    setText('');
    try {
      await addActionItem(m.id, {
        title: parsed.title,
        dueDate: parsed.dueDate,
        dueTime: parsed.dueTime,
        priority: parsed.priority || 'medium',
        category: parsed.category,
        recurrence: parsed.recurrence || 'none',
        reminder: defaultReminderFor(settings, parsed.dueDate),
      });
    } catch (err) {
      setText((current) => current || typed);
      toast.error(err.message);
    }
  };

  return (
    <>
      <h2 id={headingId} className="meeting-section__title">
        <SectionBadge icon={ListTodo} tone={3} />
        Action items
      </h2>
      {items.length > 0 && (
        <ul className="action-items">
          {items.map((t) => (
            <li key={t.id} className={cx('action-item', !isOpen(t) && 'is-done')}>
              <TaskCheck
                checked={!isOpen(t)}
                label={`${isOpen(t) ? 'Complete' : 'Reopen'} ${t.title}`}
                onChange={() => setTaskDone(t.id, isOpen(t)).then(() => isOpen(t) && offerLog(t)).catch((err) => toast.error(err.message))}
              />
              <button type="button" className="action-item__title" onClick={() => openTaskEditor(t)}>
                {t.title}
              </button>
              {t.dueDate && <span className="action-item__due">{formatDue(t, todayKey)}</span>}
            </li>
          ))}
        </ul>
      )}
      <form className="question-add" onSubmit={add}>
        <input
          className="input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Send the quote tomorrow 3pm"
          aria-label="New action item"
          maxLength={260}
        />
        <Button type="submit" icon={Plus} disabled={!parsed.title}>
          Add
        </Button>
      </form>
      {parsed.dueDate ? (
        <p className="action-items__parsed" aria-live="polite">
          <Chip icon={CalendarDays}>{relativeDay(parsed.dueDate, todayKey)}</Chip>
          {parsed.dueTime && <Chip icon={Clock}>{formatTime(parsed.dueTime)}</Chip>}
        </p>
      ) : (
        !items.length && <p className="hint">These become tasks in My Tasks. Type a day or time to set when they are due.</p>
      )}
    </>
  );
}
