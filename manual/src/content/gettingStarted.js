/**
 * The Getting started pages, in order. Each section can have: body (paragraphs), list, table { head, rows },
 * steps, callouts [{ kind, title, text }] and shots (screenshot ids). `platform` keeps a page out of the other PDF.
 */
export const GETTING_STARTED = [
  {
    id: 'introduction',
    title: 'Introduction',
    icon: 'book',
    summary: 'What Onedesk is, what it can do and how this manual is organised.',
    keywords: ['about', 'overview', 'what is onedesk'],
    sections: [
      {
        heading: 'What Onedesk is',
        body: [
          'Onedesk is a personal planner that keeps the things you organise in one place: your tasks and reminders, notes and meetings, tables of anything you track, your files, your passwords and your travel tickets.',
          'Everything is kept on your device first, so Onedesk works without the internet. When you sign in, your account keeps every device in step: a task added on your phone shows on your computer a moment later.',
        ],
        shots: ['dashboard-d'],
      },
      {
        heading: 'What you can do with it',
        table: {
          head: ['Part', 'What it is for'],
          rows: [
            ['(Dashboard)(/features/dashboard)', "Today's progress, timeline, priorities, reminders and deadlines"],
            ['(My Tasks)(/features/tasks)', 'Tasks with dates, priorities, subtasks, repeats and reminders'],
            ['(Notes)(/features/notes)', 'Formatted notes with checklists, tags and links to tasks'],
            ['(Meetings)(/features/meetings)', 'Questions to raise, answers, minutes, action items and follow-ups'],
            ['(Modules and tables)(/features/modules)', 'Excel-like tables, with formulas and links to Excel files'],
            ['(Documents)(/features/documents)', 'Folders of files, a viewer and Word editing'],
            ['(Passwords)(/features/passwords)', 'Logins and ID numbers, scrambled with a master password'],
            ['(Calendar)(/features/calendar)', 'Month, week and day views of tasks, reminders and trips'],
            ['(Reminders and alarms)(/features/reminders)', 'Reminders that ring like an alarm clock'],
            ['(Tickets)(/features/tickets)', 'Bus, train and flight tickets with reminders before you leave'],
            ['(Settings and account)(/features/settings)', 'Sync, notifications, categories, backups and the trash'],
          ],
        },
      },
      {
        heading: 'How this manual is organised',
        list: [
          '**Getting started** (these pages): what you need, how to install Onedesk and how to set it up.',
          '**Application features**: a guide for each feature, with steps for computers and for phones, screenshots, notes and fixes for common problems. Choose [[Computer]] or [[Phone]] above the steps to see yours.',
          '**Video tutorials**: short captioned recordings of each workflow.',
          '**Download center**: the Desktop and Mobile manuals as PDFs, and each guide on its own.',
          '**FAQ**, **Troubleshooting** and **Contact support** for when something does not go as expected.',
        ],
        callouts: [
          {
            kind: 'tip',
            text: 'In this manual, words in a blue box such as [[New task]] are the names of buttons and menu items exactly as Onedesk shows them. Keys look like {{Ctrl+K}}.',
          },
        ],
      },
    ],
  },
  {
    id: 'system-requirements',
    title: 'System requirements',
    icon: 'desktop',
    summary: 'The computers, phones and browsers Onedesk runs on.',
    keywords: ['requirements', 'android version', 'windows version', 'browser', 'supported'],
    sections: [
      {
        heading: 'Where Onedesk runs',
        table: {
          head: ['Where', 'What you need', 'Reminders with Onedesk closed'],
          rows: [
            ['**Windows app**', 'Windows 10 or 11, 64-bit', 'Yes: Onedesk keeps running in the tray'],
            ['**Android app**', 'Android 8.0 or later', 'Yes: the phone delivers them'],
            ['**Web browser**', 'A current Chrome, Edge, Firefox or Safari', 'No: only while the Onedesk tab is open'],
          ],
        },
      },
      {
        heading: 'Things that need more',
        list: [
          '**Syncing between devices** needs an internet connection and an email address to sign in with.',
          '**The voice assistant** ("Hey Sivi") listens only in Chrome or Edge, and needs a microphone.',
          "**Sharing** files from the Windows app needs Windows 10 or 11 (it uses Windows' Share window).",
          '**Fingerprint unlock** and **filling logins in other apps** need an Android phone with a fingerprint or face unlock.',
          '**The Chrome/Edge add-on** for filling logins works with the Windows app, which has to be running.',
          '**Excel links**: a link to a file on your PC needs the Windows app; the Onedesk panel needs Excel on the web or Excel for Windows.',
        ],
      },
      {
        heading: 'Storage and file limits',
        list: [
          'Files in Documents and ticket files: up to 25 MB each.',
          'Pictures in table cells: up to 15 MB each.',
          'A table: up to 2000 rows and 40 columns.',
        ],
      },
    ],
  },
  {
    id: 'installation',
    title: 'Installation and access',
    icon: 'download',
    summary: 'Install the Windows app and the Android app, and where to find new versions.',
    keywords: ['install', 'download', 'apk', 'setup exe', 'smartscreen', 'unknown apps'],
    sections: [
      {
        heading: 'Where to get Onedesk',
        body: ["Every version of Onedesk is published on its (releases page)(https://github.com/shrisudhan04/Daybook/releases). The newest one is at the top. Under **Assets** you'll find the two installers:"],
        list: ['**Onedesk.Setup.<version>.exe**: the Windows app.', '**Daybook-android.apk**: the Android app.'],
      },
      {
        heading: 'Install on Windows',
        steps: [
          'Open the (releases page)(https://github.com/shrisudhan04/Daybook/releases) and download **Onedesk.Setup.<version>.exe** from the newest release.',
          'Open the downloaded file. Onedesk installs for your Windows user and starts by itself. It adds a desktop shortcut and a Start menu item called **Onedesk**.',
          'If Windows shows **Windows protected your PC**, choose [[More info]], then [[Run anyway]]. Windows shows this for apps that are not signed with a paid certificate.',
          'Onedesk opens. It also starts with Windows from now on, hidden in the tray, so your reminders arrive. You can change that from the tray icon.',
        ],
        callouts: [{ kind: 'note', text: "To update, install the newer Setup file the same way. Your data stays where it is." }],
      },
      {
        heading: 'Install on Android',
        steps: [
          'On the phone, open the (releases page)(https://github.com/shrisudhan04/Daybook/releases) and download **Daybook-android.apk**. On the Windows app you can also scan the QR code in [[Settings]] › **Get the phone app**.',
          'Open the downloaded file. If Android asks, allow your browser or Files app to **install unknown apps**, then go back.',
          'Choose [[Install]]. Onedesk appears in your app list.',
          'Open Onedesk and allow notifications when it asks, so reminders can reach you.',
        ],
        callouts: [{ kind: 'tip', text: 'After that, the Android app tells you when a new version is ready and updates itself: see (App updates on Android)(/features/apps/android-updates).' }],
        shots: ['tour-p'],
      },
      {
        heading: 'In a browser',
        body: [
          'Onedesk also runs in a web browser when it is put on a website. It works the same, with one difference: reminders only show while the Onedesk tab is open, and they do not ring. For alarms, use the Windows or Android app.',
        ],
      },
    ],
  },
  {
    id: 'first-time-setup',
    title: 'First-time setup',
    icon: 'start',
    summary: 'Sign in, say what Onedesk should call you, turn on notifications and pick your categories.',
    keywords: ['first time', 'sign in', 'setup', 'start', 'onboarding'],
    sections: [
      {
        heading: '1. Sign in',
        body: ["When Onedesk is connected to the cloud, it asks you to sign in before anything else. There is no password: you get a code by email."],
        steps: [
          'Type your email address in **Email** and choose [[Email me a code]].',
          'Open the email, copy the code, type it in the code box and choose [[Sign in]].',
          'Use the **same email** on your phone and your computer. A new email makes a new, empty account.',
        ],
        callouts: [
          {
            kind: 'note',
            title: 'Is this your data?',
            text: 'If the device already had tasks or notes before you signed in, Onedesk asks whether they are yours. Choose [[Yes, add them to my account]] to keep them, or [[No, they aren\'t mine]] to remove them from this device.',
          },
        ],
      },
      {
        heading: '2. Tell Onedesk your name',
        steps: ['Open [[Settings]] (key {{S}}).', 'Under **Profile**, type your name in **Your name** and choose [[Save name]]. The Dashboard now greets you by name.'],
      },
      {
        heading: '3. Turn on notifications',
        steps: [
          'In [[Settings]] › **Reminders and notifications**, switch **Notifications** on and allow them when your device asks.',
          'Choose [[Send a test]] to see what a reminder looks like.',
          'On Android, also choose [[Allow exact timing]] and [[Allow alarm screen]] if Onedesk shows them, so alarms ring on time and over the lock screen.',
        ],
        shots: ['settings-notify-d'],
      },
      {
        heading: '4. Check your categories and calendar',
        list: [
          'Onedesk starts with five categories: Work, Personal, Learning, Projects and Health. Rename, delete or add your own under [[Settings]] › **Categories** (up to 12).',
          'Choose the day your week starts on under **Appearance and calendar** › **Week starts on**, and Light, Dark or System under **Theme**.',
        ],
      },
      {
        heading: '5. Add your first task',
        steps: [
          'Press {{T}} anywhere (or the round [[+]] on a phone).',
          'Type what you need to do, for example **Send invoice tomorrow 3pm !high**, and choose [[Add]].',
          'It shows on the Dashboard and in My Tasks. Read (Quick add)(/features/tasks/quick-add) for everything quick add understands.',
        ],
      },
    ],
  },
  {
    id: 'desktop-tour',
    title: 'A tour on a computer',
    icon: 'desktop',
    platform: 'desktop',
    summary: 'The sidebar, the single-key shortcuts and how Onedesk behaves on Windows.',
    keywords: ['sidebar', 'menu', 'navigation', 'windows', 'tray'],
    sections: [
      {
        heading: 'The sidebar',
        body: [
          'The sidebar on the left lists every part of Onedesk, with the key that opens it. [[New task]] and [[Quick note]] at the top open quick add.',
          'The button beside the name **Onedesk** folds the sidebar down to icons; hover an icon to see its name. At the bottom, [[Dark theme]] / [[Light theme]] switches the colours.',
        ],
        shots: ['tour-d'],
      },
      {
        heading: 'Keys that save time',
        list: [
          'One key opens each page: {{D}} Dashboard, {{K}} My Tasks, {{O}} Notes, {{M}} Meetings, {{U}} Modules, {{P}} Passwords, {{C}} Calendar, {{R}} Reminders, {{I}} Tickets, {{S}} Settings.',
          '{{T}} adds a task and {{N}} a note from anywhere; {{Ctrl+K}} works even while you type.',
          '{{Backspace}} goes back a page; {{Esc}} closes a dialog.',
          'See every shortcut on the (Keyboard shortcuts)(/shortcuts) page.',
        ],
      },
      {
        heading: 'Onedesk on Windows',
        list: [
          'Closing the window does not quit Onedesk: it keeps running in the tray (by the clock) so reminders still arrive. Right-click the tray icon to quit.',
          'Reminders show as small cards at the bottom right of the screen with [[Done]], [[Snooze 10 min]] and [[Open]].',
          'Press {{D}} on the empty desktop to bring Onedesk up.',
        ],
        callouts: [{ kind: 'tip', text: 'Read (The Windows tray)(/features/apps/windows-tray) and (Reminder cards on Windows)(/features/apps/windows-cards).' }],
      },
    ],
  },
  {
    id: 'phone-tour',
    title: 'A tour on a phone',
    icon: 'phone',
    platform: 'phone',
    summary: 'The bottom bar, the More menu, and the touch gestures Onedesk uses.',
    keywords: ['bottom bar', 'more', 'mobile', 'gestures', 'android'],
    sections: [
      {
        heading: 'The bottom bar',
        body: [
          'At the bottom of the screen: [[Today]] (the Dashboard), [[Tasks]], the round [[+]] that adds a task, [[Modules]] and [[More]].',
          '[[More]] opens a row of the other pages: Notes, Meetings, Passwords, Calendar, Reminders, Tickets and Settings. Slide it sideways to see them all.',
        ],
        shots: ['tour-p', 'more-p'],
      },
      {
        heading: 'Touch gestures',
        list: [
          '**Long press** does what right-click does on a computer: on a reminder it shows the delete button, on a file it starts selecting, on a card it opens its menu, on a table cell it opens the cell menu.',
          '**Swipe** left or right on the Calendar to go to the next or previous month, week or day.',
          '**Pinch** or **double-tap** to zoom a picture, PDF or Word file.',
          "The phone's **Back** button closes what is open first, then goes back a page.",
        ],
      },
      {
        heading: 'Only on the phone',
        list: [
          'A (Today widget)(/features/apps/android-widget) for your home screen.',
          'Alarms that ring over the lock screen: (Alarms on Android)(/features/apps/android-alarms).',
          'Share text from any app into Onedesk: (Share to Onedesk)(/features/apps/share-to-onedesk).',
          'Fill logins in Chrome and other apps: (Fill logins on your phone)(/features/passwords/phone-autofill).',
        ],
      },
    ],
  },
];
