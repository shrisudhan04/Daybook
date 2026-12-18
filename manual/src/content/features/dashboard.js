export const DASHBOARD = [
  {
    id: 'dashboard-today',
    module: 'dashboard',
    title: "Today's overview",
    summary: 'See how far through today you are, and jump to the tasks behind each number.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-15',
    keywords: ['progress', 'completed', 'overdue', 'greeting', 'stats', 'timeline'],
    purpose: [
      'The top of the Dashboard greets you and sums up the day: how many tasks are still to do and how many are past due, with a progress bar of today\'s tasks.',
      'Below it, four numbers (**Planned today**, **Completed**, **Pending** and **Overdue**) open the matching list in My Tasks. **Today\'s timeline** shows your timed tasks along the hours of the day, with a marker for now.',
    ],
    where: 'Menu › [[Dashboard]] ({{D}}), or [[Today]] in the phone\'s bottom bar. Onedesk opens on a new note; the Dashboard is one key away.',
    steps: {
      desktop: [
        { text: 'Press {{D}}, or choose [[Dashboard]] in the sidebar.', shot: 'dashboard-d' },
        'Read the line under the greeting: it says what is still to do today and what is past due.',
        'Choose a number, such as [[Overdue]], to open those tasks in My Tasks.',
        'Choose a task on **Today\'s timeline** to open it. Give a task a time and it appears on the line.',
      ],
      phone: [
        { text: 'Tap [[Today]] in the bottom bar.', shot: 'dashboard-p' },
        'The four numbers sit two to a row. Tap one to open those tasks.',
        "Slide **Today's timeline** sideways: it opens centred on the current time.",
      ],
    },
    notes: [
      'Finishing the last task of the day while the Dashboard is open sets off a little confetti.',
      'The greeting uses the name you set in [[Settings]] › **Profile**.',
    ],
    related: ['dashboard-panels', 'task-views', 'set-name'],
  },
  {
    id: 'dashboard-panels',
    module: 'dashboard',
    title: 'Priorities, reminders, deadlines and notes',
    summary: "The Dashboard's panels: today's top tasks, reminders that went off, what's due this week and your latest notes.",
    platforms: ['desktop', 'phone'],
    updated: '2026-12-15',
    keywords: ['priorities', 'upcoming deadlines', 'quick note', 'reminders panel'],
    purpose: [
      "Under the timeline, a quick add bar adds a task without leaving the Dashboard. Then come four panels:",
    ],
    extra: [
      {
        heading: 'The panels',
        list: [
          "**Today's priorities**: up to 8 open tasks for today, highest priority first, with [[See all]] when there are more. [[Show 3 completed today]] (with your number) shows what you finished.",
          '**Reminders**: reminders that went off, with [[Snooze]], [[Dismiss]] and [[Done]], and those due in the next 48 hours.',
          '**Upcoming deadlines**: open tasks due in the next 7 days; [[All upcoming]] opens the full list.',
          '**Quick note**: write a note on the spot, and open one of your three latest notes.',
        ],
      },
    ],
    steps: {
      all: [
        'Tick a task in **Today\'s priorities** to finish it, or choose its title to open it.',
        'When a reminder has gone off, choose [[Snooze]] to be reminded again later, or [[Done]].',
        'In a browser, choose [[Turn on notifications]] in the Reminders panel to get reminders while the tab is in the background.',
        'Type in **Quick note** and choose [[Save note]] (or press {{Ctrl+Enter}}).',
      ],
    },
    shots: ['dashboard-panels-d'],
    issues: [
      {
        problem: 'The Dashboard says notifications are blocked',
        message: 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.',
        cause: 'The browser was told not to allow notifications from Onedesk.',
        fix: ["Click the padlock or site icon beside the address in your browser, set **Notifications** to **Allow**, then reload the page."],
      },
    ],
    related: ['quick-add', 'reminder-buttons', 'quick-note'],
  },
];
