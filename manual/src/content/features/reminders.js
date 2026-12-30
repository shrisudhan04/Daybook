export const REMINDERS = [
  {
    id: 'reminders-page',
    module: 'reminders',
    title: 'Set a reminder or alarm',
    summary: 'Reminders for anything, once or repeating, that ring like an alarm clock or show as a notification.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-30',
    video: 'v-reminders',
    keywords: ['new reminder', 'alarm', 'repeat', 'every day', 'every year', 'birthday', 'select days', 'medicine', 'wake up'],
    purpose: [
      'Reminders on the Reminders page are on their own, not part of a task. Each one has a switch to turn it on and off, and can repeat every day, on chosen days, every week, every month or every year.',
      'With [[Ring as an alarm]] on, the Android and Windows apps ring until you stop or snooze it.',
    ],
    steps: {
      all: [
        { text: 'Open [[Reminders]] ({{R}}) and choose [[New reminder]].', shot: 'reminder-new-d' },
        'Type what to remind you of in **Remind me to**, for example "Take the medicine".',
        'Use [[In 10 minutes]], [[In 30 minutes]], [[In 1 hour]] or [[Tomorrow 9:00 AM]], or pick a **Time** and **Date**.',
        'Choose **Repeat**: Once, Every day, Select days (then tick the **Days**), Every week, Every month or Every year.',
        'In **Remind me**, choose [[At the time]] or how long before it to be reminded: 5 minutes to 1 week, or [[Choose how long]] for your own number of minutes, hours, days or weeks.',
        'Leave [[Ring as an alarm]] on for an alarm, or switch it off for a quiet notification.',
        'Choose [[Set reminder]]. The message says how long until it rings.',
      ],
    },
    extra: [
      {
        heading: 'On the Reminders page',
        list: [
          'Reminders are listed under **On** (soonest first) and **Off**. Upcoming trips from your tickets are under **Trips**, and things that expire under **Renewals**.',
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
    related: ['renewals', 'bills', 'calendar-reminders', 'reminder-buttons', 'task-reminders', 'notifications-settings', 'android-alarms', 'windows-cards'],
  },
  {
    id: 'renewals',
    module: 'reminders',
    title: 'Renewals: passports, visas, insurance and subscriptions',
    summary: 'One list of everything that expires, with reminders 60, 30 and 7 days before.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-30',
    keywords: ['renewal', 'expiry', 'expires', 'passport', 'visa', 'insurance', 'subscription', 'licence', '60 days'],
    purpose: ['Renewals keeps the dates your documents and subscriptions run out in one list on the Reminders page, the soonest first, and reminds you in good time.'],
    steps: {
      all: [
        'Open [[Reminders]] ({{R}}) and choose [[New renewal]].',
        'Choose **What** it is and the date in **Expires on** (**Renews on** for a subscription). Add a **Name** to tell two apart, for example "Car insurance".',
        'Under **Remind me**, keep [[60 days before]], [[30 days before]] and [[7 days before]], or switch off the ones you don\'t need. For another day, type its number in **Other days before** and choose [[Add]]. **Time** is when the reminders come; the line below says the exact days.',
        'Choose [[Save renewal]].',
        'Once you have renewed it, choose it in the list and change the date. Its reminders are set again.',
      ],
    },
    extra: [
      {
        heading: 'Good to know',
        list: [
          'The badge shows how long is left: green, blue in the last 60 days, amber in the last 30, and red in the last 7 and once expired.',
          'The reminders come as notifications, at 9:00 AM unless you change the time, and show in the Calendar. Choosing one opens the renewal.',
          'To delete one, right-click it (hold it on a phone) and choose the bin. Its reminders go with it, and [[Undo]] brings both back.',
        ],
      },
    ],
    related: ['reminders-page', 'reminder-buttons', 'calendar-views'],
  },
  {
    id: 'bills',
    module: 'reminders',
    title: 'Bills: what to pay and when',
    summary: 'One list of your bills. Mark one paid and the next one appears, with a total for the month.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-30',
    keywords: ['bill', 'bills', 'pay', 'paid', 'rent', 'electricity', 'internet', 'amount', 'monthly', 'due', 'late', 'total'],
    purpose: ['Bills keeps what you have to pay on the Reminders page, the soonest first, and adds up what is left to pay and what you paid this month.'],
    steps: {
      all: [
        'Open [[Reminders]] ({{R}}) and choose [[New bill]].',
        'Say **What for**, type the **Amount** and pick the date in **Due on**. Leave the amount empty when it differs each time, as for electricity.',
        'Choose how it **Repeats**, from **Only once** to **Every year**, and when to be reminded under **Remind me**. Then choose [[Save bill]].',
        'Once you have paid it, choose [[Paid]] beside the bill. Its next date appears by itself. A bill without an amount asks what you paid first.',
      ],
    },
    extra: [
      {
        heading: 'Good to know',
        list: [
          'The badge is blue, amber in the last 3 days, and red once a bill is late.',
          'A bill of the 31st is due on the last day of shorter months, and on the 31st again after that.',
          'Bills in different currencies are added up separately.',
          'Choose [[Undo]] to take a payment back, or open the bill later and choose [[Not paid]] beside the last payment.',
          'To delete a bill, right-click it (hold it on a phone) and choose the bin, or open it and choose [[Delete]].',
        ],
      },
    ],
    notes: ['Onedesk only keeps the list and reminds you. It never pays anything.'],
    related: ['renewals', 'reminders-page', 'reminder-buttons'],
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
