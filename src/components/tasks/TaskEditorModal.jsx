import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { addHours, startOfHour } from 'date-fns';
import { BellRing, ArrowUp, Bell, Check, Link2, NotebookPen, Plus, RotateCcw, Trash2, TriangleAlert, Users, X } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { createTask, setTaskDone, softDeleteTask, restoreTask, updateTask } from '../../services/taskService';
import { createNote, linkNoteToTask, unlinkNoteFromTask } from '../../services/noteService';
import { addDaysKey, formatMoment, toLocalInput } from '../../utils/date';
import { PRIORITIES, REMINDER_PRESETS, defaultReminderFor, reminderSelectValue, reminderTarget } from '../../utils/taskLogic';
import { RECURRENCE_OPTIONS } from '../../utils/recurrence';
import { LIMITS, validateTask } from '../../utils/validation';
import { noteTitle } from '../../utils/notes';
import { meetingTitle } from '../../utils/meetings';
import { cx, newId } from '../../utils/cx';
import { Modal } from '../ui/Modal';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { platform } from '../../platform/alerts';
import { Segmented } from '../ui/Segmented';
import { TaskCheck } from '../ui/TaskCheck';

const ALARM_HINT =
  platform === 'android'
    ? 'Rings with your alarm sound until you stop or snooze it, even on the lock screen.'
    : platform === 'electron'
      ? 'Rings on this computer until you dismiss it.'
      : 'Rings like an alarm in the Android and Windows apps. Here it shows as a normal reminder.';

function toDraft(task) {
  const r = task.reminder || { mode: 'none' };
  return {
    title: task.title,
    description: task.description || '',
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    priority: task.priority,
    category: task.category,
    subtasks: task.subtasks.map((s) => ({ ...s })),
    recurrence: task.recurrence || 'none',
    reminder:
      r.mode === 'custom'
        ? { mode: 'custom', customAt: toLocalInput(new Date(r.customAt)), alarm: !!r.alarm }
        : r.mode === 'offset'
          ? { mode: 'offset', offsetMin: r.offsetMin, alarm: !!r.alarm }
          : { mode: 'none' },
  };
}

function newDraft(defaults, settings, todayKey) {
  const dueDate = 'dueDate' in defaults ? defaults.dueDate : todayKey;
  return {
    title: defaults.title || '',
    description: defaults.description || '',
    dueDate,
    dueTime: defaults.dueTime || null,
    priority: defaults.priority || 'medium',
    category: defaults.category || null,
    subtasks: [],
    recurrence: defaults.recurrence || 'none',
    reminder: defaults.reminder || defaultReminderFor(settings, dueDate),
  };
}

const PRIORITY_OPTIONS = PRIORITIES.map((p) => ({ ...p, tone: p.value }));

export function TaskEditorModal({ task, defaults = {}, onClose }) {
  const { settings, notes, meetings } = usePlanner();
  const { todayKey, now } = useClock();
  const toast = useToast();
  const navigate = useNavigate();
  const formRef = useRef(null);

  const isEdit = !!task;
  const initial = useMemo(
    () => (task ? toDraft(task) : newDraft(defaults, settings, todayKey)),
    // The form starts from a snapshot; live updates to the task do not overwrite typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const [draft, setDraft] = useState(initial);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [newSubtask, setNewSubtask] = useState('');

  const dirty = JSON.stringify(draft) !== JSON.stringify(initial);

  const set = (patch) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => {
      const next = { ...e };
      for (const key of Object.keys(patch)) delete next[key];
      if ('dueDate' in patch) {
        delete next.recurrence;
        delete next.reminder;
        delete next.dueTime;
      }
      return next;
    });
  };

  const requestClose = () => (dirty ? setConfirmDiscard(true) : onClose());

  /** Validates and saves. Returns the saved task, or null if something needs fixing. */
  async function persist() {
    const found = validateTask(draft);
    setErrors(found);
    if (Object.keys(found).length) {
      requestAnimationFrame(() => formRef.current?.querySelector('[aria-invalid="true"]')?.focus());
      return null;
    }
    setSaving(true);
    try {
      return isEdit ? await updateTask(task.id, draft) : await createTask(draft);
    } catch (err) {
      if (err.errors) setErrors(err.errors);
      else toast.error(err.message || "Couldn't save the task.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function save(e) {
    e?.preventDefault();
    const saved = await persist();
    if (!saved) return;
    toast.success(isEdit ? 'Changes saved.' : `Added "${saved.title}".`);
    onClose();
  }

  async function toggleDone() {
    if (dirty && !(await persist())) return;
    try {
      const done = task.status !== 'done';
      await setTaskDone(task.id, done);
      toast.success(done ? `Completed "${draft.title.trim()}".` : `Reopened "${draft.title.trim()}".`);
      onClose();
    } catch (err) {
      toast.error(err.message);
    }
  }

  async function remove() {
    try {
      await softDeleteTask(task.id);
      onClose();
      toast.push({
        message: `"${task.title}" moved to trash.`,
        action: { label: 'Undo', onClick: () => restoreTask(task.id).catch((er) => toast.error(er.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  }

  // Subtasks
  const addSub = () => {
    const title = newSubtask.trim();
    if (!title) return;
    if (draft.subtasks.length >= LIMITS.subtasks) {
      setErrors((e) => ({ ...e, subtasks: `A task can have up to ${LIMITS.subtasks} subtasks.` }));
      return;
    }
    set({ subtasks: [...draft.subtasks, { id: newId(), title, done: false }] });
    setNewSubtask('');
  };
  const updateSub = (id, patch) => set({ subtasks: draft.subtasks.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const removeSub = (id) => set({ subtasks: draft.subtasks.filter((s) => s.id !== id) });
  const moveSub = (index, delta) => {
    const list = [...draft.subtasks];
    const target = index + delta;
    if (target < 0 || target >= list.length) return;
    [list[index], list[target]] = [list[target], list[index]];
    set({ subtasks: list });
  };

  // Reminder
  const onReminderChange = (value) => {
    if (value === 'none') set({ reminder: { mode: 'none' } });
    else if (value === 'custom') {
      const base = draft.dueDate
        ? reminderTarget({ dueDate: draft.dueDate, dueTime: draft.dueTime, reminder: { mode: 'offset', offsetMin: 0 } })
        : startOfHour(addHours(new Date(), 1));
      set({ reminder: { mode: 'custom', customAt: toLocalInput(base), alarm: !!draft.reminder.alarm } });
    } else set({ reminder: { mode: 'offset', offsetMin: Number(value), alarm: !!draft.reminder.alarm } });
  };
  const reminderPreview = reminderTarget({ dueDate: draft.dueDate, dueTime: draft.dueTime, reminder: draft.reminder });

  // Linked notes (stored on the notes, so they work from both sides)
  const linkedNotes = isEdit ? [...notes, ...meetings].filter((n) => n.linkedTaskIds?.includes(task.id)) : [];
  const linkableNotes = isEdit
    ? notes.filter((n) => !n.linkedTaskIds?.includes(task.id)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    : [];

  async function writeLinkedNote() {
    if (dirty && !(await persist())) return;
    try {
      const note = await createNote({ title: draft.title.trim(), linkedTaskIds: [task.id] });
      onClose();
      navigate(`/notes?id=${note.id}`);
    } catch (err) {
      toast.error(err.message);
    }
  }

  const openNote = (id) => {
    if (dirty) {
      setConfirmDiscard(true);
      return;
    }
    onClose();
    navigate(meetings.some((m) => m.id === id) ? `/meetings?id=${id}` : `/notes?id=${id}`);
  };

  const footer = (
    <>
      {isEdit && (
        <div className="modal__footer-start">
          <Button variant="ghost-danger" icon={Trash2} onClick={remove}>
            Delete
          </Button>
          <Button variant="ghost" icon={task.status === 'done' ? RotateCcw : Check} onClick={toggleDone}>
            {task.status === 'done' ? 'Mark as not done' : 'Mark complete'}
          </Button>
        </div>
      )}
      <Button onClick={requestClose}>Cancel</Button>
      <Button variant="primary" type="submit" form="task-form" disabled={saving}>
        {isEdit ? 'Save changes' : 'Add task'}
      </Button>
    </>
  );

  return (
    <Modal title={isEdit ? 'Edit task' : 'New task'} onRequestClose={requestClose} size="lg" footer={footer}>
      {confirmDiscard && (
        <div className="discard-bar" role="alert">
          <TriangleAlert size={16} aria-hidden />
          <span>You have unsaved changes.</span>
          <Button size="sm" onClick={() => setConfirmDiscard(false)}>
            Keep editing
          </Button>
          <Button size="sm" variant="danger" onClick={onClose}>
            Discard changes
          </Button>
        </div>
      )}
      <form
        id="task-form"
        ref={formRef}
        className="task-form"
        onSubmit={save}
        noValidate
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(e);
        }}
      >
        <Field label="Title" error={errors.title}>
          <input
            className="input input--title"
            value={draft.title}
            onChange={(e) => set({ title: e.target.value })}
            placeholder="What needs doing?"
            maxLength={LIMITS.taskTitle + 20}
            data-autofocus
          />
        </Field>

        <Field label="Description" error={errors.description}>
          <textarea
            className="input"
            rows={3}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            placeholder="Details, links, context"
          />
        </Field>

        <div className="form-grid">
          <Field label="Due date" error={errors.dueDate}>
            <input
              type="date"
              className="input"
              value={draft.dueDate || ''}
              onChange={(e) => set(e.target.value ? { dueDate: e.target.value } : { dueDate: null, dueTime: null })}
            />
          </Field>
          <Field label="Time" error={errors.dueTime} hint={draft.dueDate ? 'Optional' : 'Pick a date first'}>
            <input
              type="time"
              className="input"
              value={draft.dueTime || ''}
              disabled={!draft.dueDate}
              onChange={(e) => set({ dueTime: e.target.value || null })}
            />
          </Field>
        </div>
        <div className="date-shortcuts" role="group" aria-label="Date shortcuts">
          {[
            ['Today', todayKey],
            ['Tomorrow', addDaysKey(todayKey, 1)],
            ['Next week', addDaysKey(todayKey, 7)],
          ].map(([label, key]) => (
            <button
              key={label}
              type="button"
              className={cx('pill', draft.dueDate === key && 'is-active')}
              onClick={() => set({ dueDate: key })}
            >
              {label}
            </button>
          ))}
          <button type="button" className={cx('pill', !draft.dueDate && 'is-active')} onClick={() => set({ dueDate: null, dueTime: null })}>
            No date
          </button>
        </div>

        <div className="field">
          <span className="field__label" id="priority-label">
            Priority
          </span>
          <Segmented label="Priority" value={draft.priority} onChange={(v) => set({ priority: v })} options={PRIORITY_OPTIONS} />
          {errors.priority && <p className="field__error">{errors.priority}</p>}
        </div>

        <div className="form-grid">
          <Field label="Category">
            <select className="input" value={draft.category || ''} onChange={(e) => set({ category: e.target.value || null })}>
              <option value="">No category</option>
              {settings.categories.map((c) => (
                <option key={c.name} value={c.name}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Repeat" error={errors.recurrence}>
            <select className="input" value={draft.recurrence} onChange={(e) => set({ recurrence: e.target.value })}>
              {RECURRENCE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
        </div>

        <div className="form-grid">
          <Field label="Reminder" error={errors.reminder}>
            <select className="input" value={reminderSelectValue(draft.reminder)} onChange={(e) => onReminderChange(e.target.value)}>
              {REMINDER_PRESETS.map((o) => (
                <option key={o.value} value={o.value} disabled={!draft.dueDate && o.value !== 'none' && o.value !== 'custom'}>
                  {o.label}
                </option>
              ))}
            </select>
          </Field>
          {draft.reminder.mode === 'custom' && (
            <Field label="Remind me at">
              <input
                type="datetime-local"
                className="input"
                value={draft.reminder.customAt || ''}
                onChange={(e) => set({ reminder: { ...draft.reminder, mode: 'custom', customAt: e.target.value } })}
              />
            </Field>
          )}
        </div>
        {draft.reminder.mode !== 'none' && (
          <div className="alarm-toggle">
            <BellRing size={16} aria-hidden />
            <span className="alarm-toggle__text">
              <span className="alarm-toggle__title" id="alarm-label">Ring as an alarm</span>
              <span className="hint">{ALARM_HINT}</span>
            </span>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={!!draft.reminder.alarm}
              aria-labelledby="alarm-label"
              onClick={() => set({ reminder: { ...draft.reminder, alarm: !draft.reminder.alarm } })}
            >
              <span className="switch__thumb" />
            </button>
          </div>
        )}
        {reminderPreview && !errors.reminder && (
          <p className={cx('reminder-preview', reminderPreview < now && 'is-past')}>
            {draft.reminder.alarm ? <BellRing size={14} aria-hidden /> : <Bell size={14} aria-hidden />}
            {reminderPreview < now
              ? `That time has passed (${formatMoment(reminderPreview, todayKey)}), so the reminder will show as soon as you save.`
              : draft.reminder.alarm
                ? `The alarm will ring ${formatMoment(reminderPreview, todayKey)}.`
                : `You'll be reminded ${formatMoment(reminderPreview, todayKey)}.`}
          </p>
        )}

        <fieldset className="form-section">
          <legend>
            Subtasks
            {draft.subtasks.length > 0 && (
              <span className="form-section__count">
                {draft.subtasks.filter((s) => s.done).length}/{draft.subtasks.length} done
              </span>
            )}
          </legend>
          {draft.subtasks.length > 0 && (
            <ul className="subtask-editor">
              {draft.subtasks.map((s, i) => (
                <li key={s.id} className={cx('subtask-editor__item', s.done && 'is-done')}>
                  <TaskCheck square checked={s.done} label={`Subtask ${i + 1} done`} onChange={() => updateSub(s.id, { done: !s.done })} />
                  <input
                    className="input input--bare"
                    value={s.title}
                    aria-label={`Subtask ${i + 1}`}
                    onChange={(e) => updateSub(s.id, { title: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.altKey && e.key === 'ArrowUp') moveSub(i, -1);
                      if (e.altKey && e.key === 'ArrowDown') moveSub(i, 1);
                    }}
                  />
                  <span className="subtask-editor__order">
                    <IconButton icon={ArrowUp} label="Move up (Alt + Up)" size={14} onClick={() => moveSub(i, -1)} disabled={i === 0} />
                  </span>
                  <IconButton icon={X} label={`Remove subtask ${i + 1}`} size={14} onClick={() => removeSub(s.id)} />
                </li>
              ))}
            </ul>
          )}
          <div className="subtask-add">
            <input
              className="input"
              value={newSubtask}
              onChange={(e) => setNewSubtask(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.ctrlKey && !e.metaKey) {
                  e.preventDefault();
                  addSub();
                }
              }}
              placeholder="Add a subtask and press Enter"
              aria-label="New subtask"
            />
            <Button icon={Plus} onClick={addSub} disabled={!newSubtask.trim()}>
              Add
            </Button>
          </div>
          {errors.subtasks && <p className="field__error">{errors.subtasks}</p>}
        </fieldset>

        {isEdit && (
          <fieldset className="form-section">
            <legend>Linked notes</legend>
            {linkedNotes.length > 0 ? (
              <ul className="linked-list">
                {linkedNotes.map((n) => (
                  <li key={n.id}>
                    <button type="button" className="linked-list__open" onClick={() => openNote(n.id)}>
                      {n.kind === 'meeting' ? <Users size={14} aria-hidden /> : <NotebookPen size={14} aria-hidden />}
                      {n.kind === 'meeting' ? `Meeting: ${meetingTitle(n)}` : noteTitle(n)}
                    </button>
                    <IconButton
                      icon={X}
                      size={14}
                      label={`Unlink "${noteTitle(n)}"`}
                      onClick={() => unlinkNoteFromTask(n.id, task.id).catch((er) => toast.error(er.message))}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">No notes linked yet. Link one to keep meeting notes, research or drafts next to this task.</p>
            )}
            <div className="linked-actions">
              {linkableNotes.length > 0 && (
                <select
                  className="input"
                  value=""
                  aria-label="Link an existing note"
                  onChange={(e) => e.target.value && linkNoteToTask(e.target.value, task.id).catch((er) => toast.error(er.message))}
                >
                  <option value="">Link an existing note</option>
                  {linkableNotes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {noteTitle(n)}
                    </option>
                  ))}
                </select>
              )}
              <Button icon={Link2} onClick={writeLinkedNote}>
                Write a linked note
              </Button>
            </div>
          </fieldset>
        )}

        {isEdit && (
          <p className="task-form__meta">
            Added {formatMoment(new Date(task.createdAt), todayKey)}
            {task.completedAt && <> and completed {formatMoment(new Date(task.completedAt), todayKey)}</>}.
          </p>
        )}
      </form>
    </Modal>
  );
}
