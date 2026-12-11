import { isDayKey, isTimeString } from './date';
import { PRIORITY_RANK } from './taskLogic';

export const LIMITS = {
  taskTitle: 200,
  taskDescription: 5000,
  subtasks: 50,
  noteTitle: 200,
  noteContent: 500000,
  tags: 20,
  tagLength: 30,
  categories: 12,
  categoryName: 24,
  name: 40,
};

export class ValidationError extends Error {
  constructor(errors) {
    super(Object.values(errors)[0] || 'Some fields need attention.');
    this.name = 'ValidationError';
    this.errors = errors;
  }
}

export function validateTask(draft) {
  const errors = {};
  const title = (draft.title || '').trim();
  if (!title) errors.title = 'Give the task a title.';
  else if (title.length > LIMITS.taskTitle) errors.title = `Keep the title under ${LIMITS.taskTitle} characters.`;

  if ((draft.description || '').length > LIMITS.taskDescription)
    errors.description = `Keep the description under ${LIMITS.taskDescription.toLocaleString()} characters.`;

  if (draft.dueDate && !isDayKey(draft.dueDate)) errors.dueDate = 'Enter a valid date.';
  if (draft.dueTime && !isTimeString(draft.dueTime)) errors.dueTime = 'Enter a valid time.';
  if (draft.dueTime && !draft.dueDate) errors.dueDate = 'Pick a date to go with the time.';

  if (!(draft.priority in PRIORITY_RANK)) errors.priority = 'Choose a priority.';

  if (draft.recurrence && draft.recurrence !== 'none' && !draft.dueDate)
    errors.recurrence = 'Repeating tasks need a due date to repeat from.';

  const reminder = draft.reminder || { mode: 'none' };
  if (reminder.mode === 'offset' && !draft.dueDate) errors.reminder = 'Add a due date, or pick a custom reminder time.';
  if (reminder.mode === 'custom') {
    const at = reminder.customAt ? new Date(reminder.customAt) : null;
    if (!at || Number.isNaN(at.getTime())) errors.reminder = 'Pick the date and time to be reminded.';
  }

  const subtasks = draft.subtasks || [];
  if (subtasks.length > LIMITS.subtasks) errors.subtasks = `A task can have up to ${LIMITS.subtasks} subtasks.`;
  else if (subtasks.some((s) => !(s.title || '').trim())) errors.subtasks = 'Every subtask needs a title.';

  return errors;
}

export function validateNote(note) {
  const errors = {};
  if ((note.title || '').length > LIMITS.noteTitle) errors.title = `Keep the title under ${LIMITS.noteTitle} characters.`;
  if ((note.content || '').length > LIMITS.noteContent) errors.content = 'This note is too long to save.';
  const tags = note.tags || [];
  if (tags.length > LIMITS.tags) errors.tags = `A note can have up to ${LIMITS.tags} tags.`;
  else if (tags.some((t) => !t.trim() || t.length > LIMITS.tagLength))
    errors.tags = `Tags must be 1 to ${LIMITS.tagLength} characters.`;
  return errors;
}

export function validateCategoryName(name, categories, current = null) {
  const value = (name || '').trim();
  if (!value) return 'Give the category a name.';
  if (value.length > LIMITS.categoryName) return `Keep it under ${LIMITS.categoryName} characters.`;
  if (/[#,]/.test(value)) return 'Category names cannot contain # or commas.';
  if (categories.some((c) => c.name.toLowerCase() === value.toLowerCase() && c.name !== current))
    return 'A category with this name already exists.';
  if (!current && categories.length >= LIMITS.categories) return `You can have up to ${LIMITS.categories} categories.`;
  return null;
}
