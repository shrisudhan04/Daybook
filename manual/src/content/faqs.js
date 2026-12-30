export const FAQS = [
  {
    id: 'general',
    title: 'General',
    items: [
      {
        id: 'what-is-onedesk',
        q: 'What is Onedesk?',
        a: 'A personal planner for tasks, notes, meetings, tables, documents, passwords, a calendar, reminders and travel tickets, on Windows, Android and the web.',
        more: '/getting-started/introduction',
        keywords: ['about', 'daybook'],
      },
      {
        id: 'daybook',
        q: 'Is Onedesk the same app as Daybook?',
        a: 'Yes. Daybook was its earlier name. Backups made then still import, and their file names still start with daybook-backup.',
        keywords: ['rename', 'old name'],
      },
      {
        id: 'iphone',
        q: 'Is there an iPhone app?',
        a: 'No. Onedesk has a Windows app and an Android app. It also runs in a browser where it has been put on a website, but there reminders only show while its tab is open.',
        more: '/getting-started/system-requirements',
        keywords: ['ios', 'apple', 'mac'],
      },
      {
        id: 'offline',
        q: 'Does Onedesk work without the internet?',
        a: 'Yes. Everything is kept on the device first. Changes made offline sync when you are back online. Links to Excel files in OneDrive or SharePoint, the Excel panel and sending files to other devices need the internet.',
        keywords: ['offline', 'no internet'],
      },
    ],
  },
  {
    id: 'account',
    title: 'Account and sync',
    items: [
      {
        id: 'why-sign-in',
        q: 'Do I need an account?',
        a: 'Yes, you sign in with your email. Each sign-in sends you a code; there is no password to remember.',
        more: '/features/settings/sign-in-sync',
        keywords: ['register', 'sign up', 'login'],
      },
      {
        id: 'sync-time',
        q: 'How quickly do changes reach my other devices?',
        a: 'A moment after each change, and every few minutes while Onedesk is open. Choose [[Sync now]] in Settings to sync straight away.',
        more: '/features/settings/sign-in-sync',
        keywords: ['sync', 'other device', 'not showing'],
      },
      {
        id: 'per-device',
        q: 'Which settings are kept only on one device?',
        a: 'The theme, notifications, alarm sound, voice assistant, menu keys, hidden columns, table sorting and filters, and the table or spreadsheet view. Tasks, notes, categories and your name sync.',
        keywords: ['settings', 'device'],
      },
      {
        id: 'sign-out-data',
        q: 'What happens to my data when I sign out?',
        a: 'It stays in your account. Onedesk first sends your last changes, then empties the device. Signing in again brings everything back.',
        more: '/features/settings/sign-out',
        keywords: ['sign out', 'delete', 'lost'],
      },
    ],
  },
  {
    id: 'tasks-faq',
    title: 'Tasks and reminders',
    items: [
      {
        id: 'unfinished',
        q: 'What happens to tasks I did not finish?',
        a: 'They are never dropped. When the date changes they are marked Carried over and listed in Pending, and still show in Today. [[Move all to today]] moves them in one go.',
        more: '/features/tasks/pending-rollover',
        keywords: ['overdue', 'yesterday', 'rollover'],
      },
      {
        id: 'alarm-vs-notification',
        q: 'What is the difference between an alarm and a reminder?',
        a: 'With [[Ring as an alarm]] on, the Windows and Android apps ring until you stop or snooze it, and on Android it shows over the lock screen. Without it you get a quiet notification or card.',
        more: '/features/reminders/reminders-page',
        keywords: ['alarm', 'ring', 'sound'],
      },
      {
        id: 'reminder-when-closed',
        q: 'Do reminders arrive when Onedesk is closed?',
        a: 'On Android, yes: alarms are set with the phone. On Windows, while Onedesk runs in the tray (closing the window keeps it there). The web version can only remind you while its tab is open.',
        more: '/features/apps/windows-tray',
        keywords: ['closed', 'background', 'missed reminder'],
      },
      {
        id: 'subtask-limit',
        q: 'How many subtasks can a task have?',
        a: 'Up to 50.',
        keywords: ['subtasks', 'limit'],
      },
    ],
  },
  {
    id: 'tables-faq',
    title: 'Modules and tables',
    items: [
      {
        id: 'table-limits',
        q: 'How big can a table be?',
        a: 'Up to 2000 rows and 40 columns.',
        keywords: ['limit', 'rows', 'columns'],
      },
      {
        id: 'excel-needed',
        q: 'Do I need Excel?',
        a: 'No. Tables work on their own, import Excel files and export to Excel without it. Excel is only needed to open a linked file in Excel itself, or to use the Onedesk panel.',
        keywords: ['excel', 'office'],
      },
      {
        id: 'formulas-kept',
        q: 'Are formulas kept when I export?',
        a: 'An exported file holds the formulas\' results. A table linked to an Excel file writes real Excel formulas into the file.',
        more: '/features/modules/formulas',
        keywords: ['formulas', 'export'],
      },
      {
        id: 'hidden-columns-sync',
        q: 'Why are hidden columns showing on my other device?',
        a: 'Hidden columns are kept per device, so each device can show what suits its screen. Nothing is deleted.',
        more: '/features/modules/hide-freeze',
        keywords: ['hidden', 'columns', 'other device'],
      },
    ],
  },
  {
    id: 'security',
    title: 'Passwords and privacy',
    items: [
      {
        id: 'who-reads-passwords',
        q: 'Can anyone else read my passwords?',
        a: 'No. They are scrambled with your master password on your device before they are saved or synced. The cloud and backups only hold scrambled text.',
        more: '/features/passwords/vault-setup',
        keywords: ['security', 'encryption', 'safe'],
      },
      {
        id: 'forgot-master',
        q: 'I forgot my master password. What can I do?',
        a: 'Use [[Forgot your master password?]] with the recovery key you saved during setup. Without the recovery key, nobody can get them back.',
        more: '/features/passwords/vault-unlock',
        keywords: ['forgot', 'recovery'],
      },
      {
        id: 'files-cloud',
        q: 'Where are my documents kept?',
        a: 'On the device you added them on, and, when signed in, in your Onedesk cloud so your other devices can open them.',
        more: '/features/documents/documents-files',
        keywords: ['files', 'storage', 'cloud'],
      },
    ],
  },
];
