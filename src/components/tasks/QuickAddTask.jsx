import { useMemo, useState } from 'react';
import { CalendarDays, Clock, Flag, Plus, Repeat, SlidersHorizontal } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { createTask } from '../../services/taskService';
import { parseQuickTask } from '../../utils/quickParse';
import { defaultReminderFor } from '../../utils/taskLogic';
import { formatTime, relativeDay, relativeDayInline } from '../../utils/date';
import { recurrenceLabel } from '../../utils/recurrence';
import { cx } from '../../utils/cx';
import { CategoryTag, Chip } from '../ui/misc';
import { IconButton } from '../ui/Button';

const PRIORITY_TEXT = { high: 'High', medium: 'Medium', low: 'Low' };

/**
 * One-line task entry. Shorthand in the text (dates, times, !priority, #category,
 * repeat words) is read out and shown as chips before the task is added.
 */
export function QuickAddTask({ defaultDate, autoFocus = false, onAdded, placeholder, large = false }) {
  const { settings, openTaskEditor } = usePlanner();
  const { todayKey } = useClock();
  const toast = useToast();
  const [text, setText] = useState('');
  const [error, setError] = useState('');

  const parsed = useMemo(
    () => parseQuickTask(text, { todayKey, categories: settings.categories }),
    [text, todayKey, settings.categories],
  );
  const dueDate = parsed.dueDate ?? (defaultDate === undefined ? todayKey : defaultDate);

  const draft = () => ({
    title: parsed.title,
    dueDate,
    dueTime: parsed.dueTime,
    priority: parsed.priority || 'medium',
    category: parsed.category,
    recurrence: parsed.recurrence || 'none',
    reminder: defaultReminderFor(settings, dueDate),
  });

  async function submit(e) {
    e.preventDefault();
    if (!parsed.title) {
      setError(text.trim() ? 'Add a few words saying what the task is.' : 'Type what you need to do.');
      return;
    }
    // Clear the field at once so the next task can be typed while this one saves.
    const submitted = text;
    const task = draft();
    setText('');
    setError('');
    try {
      await createTask(task);
      toast.success(`Added "${task.title}"${task.dueDate ? ` for ${relativeDayInline(task.dueDate, todayKey)}` : ''}.`);
      onAdded?.();
    } catch (err) {
      setText((current) => current || submitted);
      setError(err.message);
    }
  }

  function openDetails() {
    openTaskEditor(null, { ...draft(), title: parsed.title || text.trim() });
    setText('');
    setError('');
  }

  const hasChips = parsed.dueDate || parsed.dueTime || parsed.priority || parsed.category || parsed.recurrence;

  return (
    <form className={cx('quick-add', large && 'quick-add--large', error && 'has-error')} onSubmit={submit} noValidate>
      <div className="quick-add__row">
        <Plus size={18} className="quick-add__icon" aria-hidden />
        <input
          className="quick-add__input"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (error) setError('');
          }}
          placeholder={placeholder || 'Add a task, e.g. "Send invoice tomorrow 3pm !high #work"'}
          aria-label="New task"
          aria-invalid={!!error}
          aria-describedby={error ? 'quick-add-error' : undefined}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          maxLength={260}
        />
        <IconButton icon={SlidersHorizontal} label="Add with all details" onClick={openDetails} />
        <button type="submit" className="btn btn--primary btn--sm">
          <span>Add</span>
        </button>
      </div>
      {(hasChips || (text && dueDate)) && (
        <div className="quick-add__chips" aria-live="polite">
          <span className="quick-add__chips-label">Will be added</span>
          {dueDate ? (
            <Chip icon={CalendarDays}>{relativeDay(dueDate, todayKey)}</Chip>
          ) : (
            <Chip icon={CalendarDays}>No date</Chip>
          )}
          {parsed.dueTime && <Chip icon={Clock}>{formatTime(parsed.dueTime)}</Chip>}
          {parsed.priority && (
            <Chip icon={Flag} tone={`prio-${parsed.priority}`}>
              {PRIORITY_TEXT[parsed.priority]}
            </Chip>
          )}
          {parsed.category && <CategoryTag name={parsed.category} categories={settings.categories} />}
          {parsed.recurrence && <Chip icon={Repeat}>{recurrenceLabel(parsed.recurrence)}</Chip>}
        </div>
      )}
      {error && (
        <p className="field__error" id="quick-add-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
