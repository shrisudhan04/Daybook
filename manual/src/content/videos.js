/** Video tutorials. The recordings (file, poster, duration) are made by `npm run capture` into generated/videos.json. */
export const VIDEOS = [
  { id: 'v-quick-add', title: 'Add tasks with quick add', description: 'Open quick add, write a task with its day, time and priority, and see how it is read.', module: 'tasks', feature: 'quick-add', level: 'Beginner', platform: 'desktop' },
  { id: 'v-task-editor', title: 'Create a task with all its details', description: 'Due date, priority, a reminder and subtasks in the task editor.', module: 'tasks', feature: 'task-editor', level: 'Beginner', platform: 'desktop' },
  { id: 'v-notes', title: 'Write and format a note', description: 'A new note with a heading, a checklist and tags, saved as you type.', module: 'notes', feature: 'notes-write', level: 'Beginner', platform: 'desktop' },
  { id: 'v-meetings', title: 'Plan a meeting from a template', description: 'Start a meeting from a template with its time, people and questions.', module: 'meetings', feature: 'meeting-new', level: 'Beginner', platform: 'desktop' },
  { id: 'v-meeting-mode', title: 'Run a meeting in Meeting mode', description: 'Go through the questions one at a time, write answers and end the meeting.', module: 'meetings', feature: 'meeting-mode', level: 'Intermediate', platform: 'desktop' },
  { id: 'v-tables-basics', title: 'Tables: select, type and fill', description: 'Make a table, type in cells, select a range and drag to fill.', module: 'modules', feature: 'tables-editing', level: 'Beginner', platform: 'desktop' },
  { id: 'v-formulas', title: 'Formulas and AutoSum', description: 'Write a formula, add a total with AutoSum and show the formulas.', module: 'modules', feature: 'formulas', level: 'Intermediate', platform: 'desktop' },
  { id: 'v-tables-view', title: 'Sort, filter, hide and freeze', description: 'Filter a column, hide a column and freeze the first columns.', module: 'modules', feature: 'sort-filter', level: 'Intermediate', platform: 'desktop' },
  { id: 'v-documents', title: 'Folders and files', description: 'Make a folder, open a file in the viewer and find words in it.', module: 'documents', feature: 'documents-folders', level: 'Beginner', platform: 'desktop' },
  { id: 'v-passwords', title: 'Set up Passwords and add a login', description: 'Choose a master password, keep the recovery key and save a login.', module: 'passwords', feature: 'vault-setup', level: 'Beginner', platform: 'desktop' },
  { id: 'v-calendar', title: 'Find your way around the Calendar', description: 'Month, week and day views, picking a day and adding a task on it.', module: 'calendar', feature: 'calendar-views', level: 'Beginner', platform: 'desktop' },
  { id: 'v-reminders', title: 'Set a repeating reminder', description: 'A reminder on chosen days, rung as an alarm.', module: 'reminders', feature: 'reminders-page', level: 'Beginner', platform: 'desktop' },
  { id: 'v-tickets', title: 'Add a travel ticket', description: 'Fill in a ticket, its travellers and when to be reminded.', module: 'tickets', feature: 'add-ticket', level: 'Beginner', platform: 'desktop' },
  { id: 'v-phone-tour', title: 'Onedesk on a phone', description: 'The bottom bar, quick add and the More menu on a phone.', module: 'dashboard', feature: 'dashboard-today', level: 'Beginner', platform: 'phone' },
];
