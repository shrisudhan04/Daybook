export const CALENDAR = [
  {
    id: 'calendar-views',
    module: 'calendar',
    title: 'Month, week and day',
    summary: 'See tasks, reminders and trips on their days, and move between months, weeks and days.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-18',
    video: 'v-calendar',
    keywords: ['month view', 'week view', 'day view', 'agenda', 'swipe', 'today', 'choose month'],
    purpose: [
      'The Calendar shows each task on its due date, coloured by priority (and red when overdue), with reminders and trips from your tickets. The day you pick shows its full list beside the month.',
      'The view you choose is kept on this device.',
    ],
    steps: {
      desktop: [
        { text: 'Open [[Calendar]] ({{C}}) and choose **Month**, **Week** or **Day**.', shot: 'calendar-d' },
        'Use the arrows to go back and forward, and [[Today]] to come back. Choose the month\'s name to jump to any month and year.',
        'Click a day to see its tasks, trips and reminders beside the month; [[Open day view]] shows it hour by hour.',
        'Click a task or reminder to open it.',
      ],
      phone: [
        { text: 'Open [[More]] › [[Calendar]].', shot: 'calendar-p' },
        'Swipe left for the next month, week or day, and right for the previous one.',
        'Tap a day to see its list below the month. On a phone the month shows tasks as thin coloured bars.',
      ],
    },
    shortcuts: [
      { keys: 'Swipe left / right', action: 'Next / previous month, week or day (phone)' },
      { keys: 'Arrows in the month chooser', action: 'One month (← →) or three months (↑ ↓); {{PageUp}} / {{PageDown}} a year' },
    ],
    related: ['calendar-plan', 'trip-reminders'],
  },
  {
    id: 'calendar-plan',
    module: 'calendar',
    title: 'Add and reschedule from the Calendar',
    summary: 'Add a task on a day or at an hour, and drag tasks to another day to reschedule them.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-18',
    keywords: ['drag task', 'reschedule', 'move task to another day', 'add task on day'],
    purpose: ['Every day in the Calendar can take a new task, and on a computer you can drag an open task to another day, or to an hour in Day view.'],
    steps: {
      desktop: [
        'Double-click a day, or choose the [[+]] in its corner ("Add task on …"), to add a task for that day.',
        'In Day view, choose the [[+]] at an hour to add a task at that time.',
        { text: 'Drag an open task to another day (or hour). A message confirms the move.', shot: 'calendar-drag-d' },
      ],
      phone: ['Tap a day, then [[Add]] in its list to add a task for that day.', 'To move a task, open it and change its **Due date**.'],
    },
    notes: ['Completed tasks can\'t be dragged.'],
    related: ['calendar-views', 'calendar-reminders', 'task-editor'],
  },
  {
    id: 'calendar-reminders',
    module: 'calendar',
    title: 'Repeating reminders in the Calendar',
    summary: 'Set a reminder on a day and let it come back every day, week, month or year.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-30',
    keywords: ['calendar reminder', 'every year', 'birthday', 'anniversary', 'every week', 'every day', 'repeat'],
    purpose: ['A reminder made in the Calendar is the same as one on the Reminders page. A repeating one shows on every day it rings, however far ahead you look.'],
    steps: {
      all: [
        'In the Calendar, choose a day and then [[New reminder]].',
        'Type what to remind you of and set the **Time**. The date is the day you chose.',
        'Choose **Repeat**: Every day, Select days, Every week, Every month or Every year.',
        'In **Remind me**, choose how long before that time to be reminded. The Calendar shows it at its own time.',
        'Choose [[Set reminder]].',
      ],
    },
    notes: [
      'For a birthday you can give the real date of birth with **Every year**: it starts with the next birthday.',
      'Changing or deleting a repeating reminder changes all its days.',
      'Tasks can repeat every year too: choose it under **Repeat**, or type "every year" in quick add.',
    ],
    related: ['reminders-page', 'calendar-plan', 'renewals'],
  },
];
