export const PASSWORDS = [
  {
    id: 'vault-setup',
    module: 'passwords',
    title: 'Set up Passwords',
    summary: 'Choose a master password and keep your recovery key safe.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    video: 'v-passwords',
    keywords: ['master password', 'recovery key', 'set up vault', 'encryption', 'scrambled'],
    purpose: [
      'Your master password scrambles every login and ID before it is saved or synced, so the cloud and your backups only ever hold scrambled text.',
      'When you set it up, Onedesk shows a **recovery key** once. It is the only way back in if you forget the master password.',
    ],
    steps: {
      all: [
        { text: 'Open [[Passwords]] ({{P}}).', shot: 'vault-setup-d' },
        'Type a **Master password** of at least 10 characters, and the same again in **Type it again**. The bar under it rates how strong it is.',
        'Choose [[Set up Passwords]].',
        { text: 'Your recovery key appears. Choose [[Copy]] or [[Save as a file]] and keep it somewhere safe and private.', shot: 'recovery-key-d' },
        'Tick **I\'ve kept my recovery key somewhere safe** and choose [[Done]].',
      ],
    },
    warnings: [
      'If you forget your master password and lose the recovery key, nobody can get your passwords back.',
      'Already set up Passwords on another device? Don\'t set them up again: sign in to sync and unlock with the same master password.',
    ],
    issues: [
      {
        problem: 'The master password is too short',
        message: 'Use at least 10 characters.',
        fix: ['Choose a longer master password. A few unrelated words make a strong one that is easy to remember.'],
      },
      {
        problem: 'Passwords were already set up on another device',
        message: 'Passwords were set up on another device. Unlock them with that master password.',
        fix: ['Use the master password you chose on the other device.'],
      },
    ],
    related: ['vault-unlock', 'vault-logins', 'two-vaults'],
  },
  {
    id: 'vault-unlock',
    module: 'passwords',
    title: 'Lock, unlock and recover',
    summary: 'Unlock with your master password or fingerprint, set when it locks, and use the recovery key if you forget.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['unlock', 'lock', 'fingerprint', 'biometric', 'forgot master password', 'recovery key', 'auto lock', 'change master password'],
    purpose: [
      'Passwords lock by themselves after a few minutes without use (5 unless you change it), and when Onedesk has been in the background for a minute. Locking clears every opened login from memory.',
    ],
    steps: {
      desktop: [
        { text: 'On **Passwords are locked**, type your **Master password** and press {{Enter}} or [[Unlock]].', shot: 'vault-locked-d' },
        'To lock straight away: the [[⋯]] menu › [[Lock now]].',
        'To change when it locks: [[⋯]] › [[Password settings]] › **Lock after** (1 min, 5 min, 15 min or 1 hour).',
        'To change the master password: [[Password settings]] › **Master password** › [[Change]].',
      ],
      phone: [
        'Unlock with your fingerprint when the prompt opens, or tap [[Use master password]] and type it.',
        'To turn fingerprint unlock on: [[⋯]] › [[Password settings]] › [[Turn on]], type your master password once, then touch the sensor.',
      ],
    },
    extra: [
      {
        heading: 'Forgot your master password?',
        steps: [
          'On the locked screen, choose [[Forgot your master password?]].',
          'Type your **Recovery key** and a **New master password**.',
          'Choose [[Set new password]]. Passwords unlock with the new one.',
        ],
      },
    ],
    notes: ['Changing or recovering the master password turns fingerprint unlock off; turn it on again in Password settings.'],
    issues: [
      {
        problem: "That isn't your master password",
        message: "That isn't your master password.",
        fix: ['Check {{Caps Lock}} and try again.', 'If you have forgotten it, use [[Forgot your master password?]] with your recovery key.'],
      },
      {
        problem: 'Fingerprint unlock was turned off',
        message: 'Your fingerprints changed, so fingerprint unlock was turned off. Use your master password, then turn it on again.',
        cause: 'A fingerprint was added or removed on the phone, so the phone no longer trusts the old key.',
        fix: ['Unlock with your master password, then [[Password settings]] › [[Turn on]] again.'],
      },
      {
        problem: "The recovery key doesn't work",
        message: "That recovery key doesn't open these passwords. Check it and try again.",
        fix: ['Check every group of letters. The key is in the form XXXXX-XXXXX-XXXXX-XXXXX-XXXXX.'],
      },
    ],
    related: ['vault-setup', 'phone-autofill'],
  },
  {
    id: 'vault-logins',
    module: 'passwords',
    title: 'Logins and IDs',
    summary: 'Save logins and ID numbers, copy them, open the website, and spot weak or reused passwords.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['add login', 'username', 'copy password', 'ids', 'aadhaar', 'pan', 'passport', 'weak', 'reused'],
    purpose: [
      'The **Logins** tab keeps website logins; the **IDs** tab keeps ID numbers such as Aadhaar, PAN or a passport, scrambled the same way.',
      'A copied password clears from the clipboard after 30 seconds. The **Weak** and **Reused** filters show passwords worth changing.',
    ],
    steps: {
      all: [
        { text: 'Unlock Passwords and choose [[Add login]].', shot: 'vault-d' },
        'Fill in **Name**, **Website**, **Username or email** and **Password** (or [[Make a password]]), a **Folder** and **Notes** if you like. Choose [[Save login]].',
        'On a login\'s row: [[Copy username]], [[Copy password]], [[Open website]] and [[Edit]].',
        'Choose the **IDs** tab and [[Add ID]] for an ID number. The list shows only its last four characters until you choose [[Show number]].',
        'Search with "Search passwords". Choose **Weak** or **Reused** to see those logins.',
      ],
    },
    extra: [
      {
        heading: 'Make a strong password',
        list: [
          'In the login window choose [[Make a password]] (the wand).',
          'Set the **Length** (8 to 64) and which characters to use: A-Z, a-z, 0-9, !@#.',
          '[[Make another]] gives a new one; [[Use this password]] puts it in the login.',
        ],
      },
    ],
    notes: ['Deleting a login has [[Undo]] in the message.', 'On a phone, sharing a login asks which parts to send; the password and notes are not ticked unless you tick them.'],
    related: ['vault-folders', 'phone-autofill', 'browser-fill'],
  },
  {
    id: 'vault-folders',
    module: 'passwords',
    title: 'Password folders',
    summary: 'Sort logins and IDs into folders, starting with Personal and Commercial.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['folders', 'personal', 'commercial', 'organise passwords'],
    purpose: ['Folders work for both logins and IDs, and can go inside each other. Onedesk starts you with **Personal** and **Commercial**. Folder names are scrambled too.'],
    steps: {
      all: [
        'Choose [[⋯]] › [[New folder]], type a **Name** and choose [[Create folder]]. Inside a folder, the new one goes in it.',
        'Open a folder by choosing it; the path at the top ("All › …") takes you back.',
        'Move a login: change its **Folder**, or drag it onto a folder (on a computer).',
        'A folder\'s menu has [[Rename]] and [[Delete folder]].',
      ],
    },
    notes: ['Deleting a folder never deletes a password: what was in it moves up to the folder above.'],
    related: ['vault-logins'],
  },
  {
    id: 'vault-import-export',
    module: 'passwords',
    title: 'Import and export passwords',
    summary: 'Bring in the passwords file your browser exports, and save a scrambled backup.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['import passwords', 'csv', 'chrome passwords', 'bitwarden', 'lastpass', 'export passwords', 'backup'],
    purpose: [
      'Onedesk reads the CSV file exported by Chrome, Edge, Brave, Opera, Safari, Firefox, Bitwarden, 1Password and LastPass. Logins already saved are skipped.',
      '**Export (scrambled)** saves everything in a file that opens only with your current master password.',
    ],
    steps: {
      all: [
        'Export your passwords as a CSV file from your browser or password app.',
        'In Onedesk, choose [[⋯]] › [[Import passwords]] and pick the file.',
        'Delete the CSV file afterwards: anyone who opens it can read your passwords.',
        'For a backup: [[⋯]] › [[Export (scrambled)]].',
      ],
    },
    warnings: ['A browser\'s CSV export is not scrambled. Delete it as soon as the import is done.'],
    issues: [
      {
        problem: 'The file has no password column',
        message: 'This file has no password column. Export your passwords as a CSV file from your browser or password app.',
        fix: ["Export again from your browser's password settings, choosing CSV."],
      },
    ],
    related: ['vault-logins', 'two-vaults'],
  },
  {
    id: 'two-vaults',
    module: 'passwords',
    title: 'Logins from another device that won\'t open',
    summary: 'Move logins set up on another device, with another master password, into this vault.',
    platforms: ['desktop', 'phone'],
    updated: '2026-12-16',
    keywords: ['two vaults', "can't be opened", 'other device master password'],
    purpose: ['If Passwords were set up separately on two devices before they synced, the logins from one device have a different master password. Onedesk says how many "can\'t be opened here yet" and offers to move them across.'],
    steps: {
      all: [
        'Choose [[Open with that master password]] in the notice.',
        'Type the master password (or recovery key) you used on the other device.',
        'Choose [[Move logins]]. They are scrambled again with this vault\'s master password and open on every device.',
      ],
    },
    related: ['vault-setup', 'vault-import-export'],
  },
  {
    id: 'phone-autofill',
    module: 'passwords',
    title: 'Fill logins on your phone',
    summary: 'Let Onedesk fill your logins in Chrome and other apps on Android.',
    platforms: ['phone'],
    phoneLabel: 'Android app',
    updated: '2026-12-16',
    keywords: ['autofill', 'fill with onedesk', 'android autofill service', 'chrome autofill'],
    purpose: ['Once Onedesk is your phone\'s autofill service, tapping a username or password box shows **Fill with Onedesk**. After your fingerprint, face or screen lock, pick the login.'],
    steps: {
      phone: [
        'Open [[Passwords]] and unlock them. Under the notes at the top, choose [[Turn on]] next to "Fill your logins in Chrome and other apps."',
        'Android\'s autofill choice opens: choose **Onedesk**.',
        'In Chrome, also turn on **Settings › Autofill services › Autofill using another service**.',
        'In any app or website, tap the username box, then **Fill with Onedesk**, confirm it is you, and pick the login.',
      ],
    },
    notes: [
      'Logins added on another device can be filled after you open Passwords on the phone once.',
      'On a website only logins for that site are offered; in an app, those whose name matches the app (or all, when none match).',
      'Onedesk never saves logins typed in other apps: add them in Passwords.',
    ],
    issues: [
      {
        problem: 'Open Passwords in Onedesk once',
        message: 'Open Passwords in Onedesk once to fill logins.',
        cause: 'The phone keeps its copy of your logins for filling only after Passwords has been opened and unlocked with filling on.',
        fix: ['Open Onedesk › Passwords, unlock them, and try again.'],
      },
      {
        problem: 'No saved login can fill this',
        message: 'No saved login can fill this.',
        fix: ["Check the login's **Website** is the site you are on, or add a login for it."],
      },
    ],
    related: ['vault-unlock', 'browser-fill'],
  },
  {
    id: 'browser-fill',
    module: 'passwords',
    title: 'Fill logins in Chrome or Edge',
    summary: 'The Onedesk Fill add-on fills your logins in Chrome or Edge on the computer where the Windows app runs.',
    platforms: ['desktop'],
    desktopLabel: 'Windows app',
    updated: '2026-12-17',
    keywords: ['browser extension', 'add-on', 'chrome extension', 'edge', 'pair', 'onedesk fill'],
    purpose: [
      'The add-on talks only to Onedesk on the same computer, and only after you pair it with a one-time code. Onedesk has to be running.',
      'On a login page, click the username or password box and choose **Fill with Onedesk**.',
    ],
    steps: {
      desktop: [
        'In the Windows app open [[Passwords]] and choose [[Fill in your browser]], then [[Show the add-on folder]].',
        'In Chrome open **chrome://extensions** (in Edge **edge://extensions**), turn on **Developer mode**, choose **Load unpacked** and pick that folder.',
        'Back in Onedesk choose [[Get a code]].',
        'Click the Onedesk icon in the browser toolbar, type the code in **Code from Onedesk** and choose [[Pair]].',
        'On a login page, click the username box, choose **Fill with Onedesk** and pick the login.',
      ],
    },
    notes: ['A code works for 10 minutes. If Passwords are locked, Onedesk comes up and asks you to unlock them.', 'A login saved with https:// is never offered on an http:// page, and each site on shared hosting (such as github.io) is its own site.'],
    issues: [
      {
        problem: "Onedesk isn't running",
        message: "Onedesk isn't running on this computer. Open it, then try again.",
        fix: ['Start the Onedesk Windows app. It keeps running in the tray.'],
      },
      {
        problem: 'The code has run out',
        message: 'Get a new code in Onedesk: this one has run out.',
        fix: ['Choose [[Get a code]] again in Onedesk and type the new code within 10 minutes.'],
      },
    ],
    related: ['phone-autofill', 'vault-logins'],
  },
];
