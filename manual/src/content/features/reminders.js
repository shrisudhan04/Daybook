export const REMINDERS = [
  {
    id: 'reminders-page',
    module: 'reminders',
    title: 'Set a reminder or alarm',
    summary: 'Reminders for anything, once or repeating, that ring like an alarm clock or show as a notification.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-17',
    video: 'v-reminders',
    keywords: ['new reminder', 'alarm', 'repeat', 'every day', 'select days', 'medicine', 'wake up'],
    purpose: [
      'Reminders on the Reminders page are on their own, not part of a task. Each one has a switch to turn it on and off, and can repeat every day, on chosen days, every week or every month.',
      'With [[Ring as an alarm]] on, the Android and Windows apps ring until you stop or snooze it.',
    ],
    steps: {
      all: [
        { text: 'Open [[Reminders]] ({{R}}) and choose [[New reminder]].', shot: 'reminder-new-d' },
        'Type what to remind you of in **Remind me to**, for example "Take the medicine".',
        'Use [[In 10 minutes]], [[In 30 minutes]], [[In 1 hour]] or [[Tomorrow 9:00 AM]], or pick a **Time** and **Date**.',
        'Choose **Repeat**: Once, Every day, Select days (then tick the **Days**), Every week or Every month.',
        'Leave [[Ring as an alarm]] on for an alarm, or switch it off for a quiet notification.',
        'Choose [[Set reminder]]. The message says how long until it rings.',
      ],
    },
    extra: [
      {
        heading: 'On the Reminders page',
        list: [
          'Reminders are listed under **On** (soonest first) and **Off**. Upcoming trips from your tickets are under **Trips**.',
          'Flip a reminder\'s switch to turn it on or off; choose it to edit it.',
          'To delete one, right-click it (hold it on a phone) and choose the bin. The message has [[Undo]].',
        ],
      },
    ],
    shots: ['reminders-d', 'reminders-p'],
    issues: [
      {
        problem: 'This time has already passed',
        message: 'This time has already passed.',
        fix: ['Pick a later time, or a later date.'],
      },
      {
        problem: 'Select days has no days',
        message: 'Pick at least one day.',
        fix: ['Tick at least one day under **Days**, or choose another **Repeat**.'],
      },
    ],
    related: ['reminder-buttons', 'task-reminders', 'notifications-settings', 'android-alarms', 'windows-cards'],
  },
  {
    id: 'task-reminders',
    module: 'reminders',
    title: 'Reminders on tasks',
    summary: 'Be reminded before a task is due, and warned when a deadline is close.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-15',
    keywords: ['task reminder', 'before due', 'deadline warning', 'default reminder', 'due soon'],
    purpose: [
      'A task can remind you at its due time, 10 or 30 minutes, 1 hour or 1 day before, or at any date and time. [[Ring as an alarm]] makes it ring.',
      'Separately, Onedesk warns you when a timed task is due soon (1 hour before, unless you change it), with an [[Open]] button.',
    ],
    steps: {
      all: [
        'Open the task and choose a **Reminder**. The line under it says when you will be reminded.',
        'Switch on [[Ring as an alarm]] if it should ring.',
        'To give new tasks a reminder by themselves, choose it in [[Settings]] › **Default reminder for new tasks**.',
        'To change the deadline warning, use [[Settings]] › **Warn me before a deadline**.',
      ],
    },
    related: ['task-editor', 'reminders-page', 'notifications-settings'],
  },
  {
    id: 'reminder-buttons',
    module: 'reminders',
    title: 'Snooze, dismiss or finish a reminder',
    summary: 'What to do when a reminder goes off, wherever it shows.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-15',
    keywords: ['snooze', 'dismiss', 'done', 'reminder tray', 'went off'],
    purpose: ['A reminder that went off shows on the Dashboard, in the reminder tray at the bottom right, on the Reminders page, and as a notification, card or alarm from the apps. They all have the same buttons.'],
    steps: {
      all: [
        { text: 'Choose [[Snooze]] and pick 10 minutes, 30 minutes, 1 hour or Tomorrow at 9:00 AM.', shot: 'tray-d' },
        'Or choose [[Done]]: a task is completed; a one-time reminder switches off and a repeating one moves to its next time.',
        'For a task\'s reminder, [[Dismiss]] clears it without completing the task.',
      ],
    },
    related: ['reminders-page', 'windows-cards', 'android-alarms'],
  },
  {
    id: 'trip-reminders',
    module: 'reminders',
    title: 'Trip reminders',
    summary: 'Reminders made from your tickets, listed under Trips on the Reminders page.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-18',
    keywords: ['trip', 'ticket reminder', 'departure'],
    purpose: ['A ticket\'s reminder rings the time you chose before departure. Upcoming trips are listed under **Trips**; when a trip is over, its reminder is removed (the ticket stays).'],
    steps: {
      all: [
        'Open [[Reminders]]. Upcoming trips are under **Trips**, soonest first.',
        'Flip a trip\'s switch ("Remind me of …") to turn its reminder off or on.',
        'To delete a trip\'s reminder, right-click it (hold it on a phone) and choose the bin. The ticket stays.',
      ],
    },
    issues: [
      {
        problem: 'The time to remind you has passed',
        message: 'The time to remind you of this trip has passed.',
        cause: 'The reminder time before departure is already in the past, so turning it on would ring after you left.',
        fix: ['Nothing to do. To be reminded closer to departure, open the ticket and choose a shorter **Remind me**.'],
      },
    ],
    related: ['add-ticket', 'reminders-page'],
  },
];
