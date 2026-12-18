/**
 * Problems people run into that are not about one feature. Problems that belong to one feature live in that
 * feature's `issues`; content/index.js adds them here under their module.
 */
export const ISSUES = [
  {
    id: 'install',
    title: 'Installing and updating',
    items: [
      {
        id: 'smartscreen',
        problem: 'Windows says "Windows protected your PC"',
        message: 'Microsoft Defender SmartScreen prevented an unrecognised app from starting.',
        cause: 'The Onedesk Setup file is not signed with a paid certificate, so Windows does not recognise it yet.',
        fix: ['Check the file came from the Onedesk releases page on GitHub.', 'Choose **More info**, then **Run anyway**.'],
        guide: 'installation',
        keywords: ['smartscreen', 'defender', 'unrecognised', 'blocked'],
      },
      {
        id: 'unknown-apps',
        problem: "Android won't install the APK",
        message: 'For your security, your phone is not allowed to install unknown apps from this source.',
        cause: 'Android only installs apps from outside the Play Store from apps you allow.',
        fix: ['Choose **Settings** in the message and switch on **Allow from this source** for your browser or Files app.', 'Go back and open the file again.'],
        guide: 'installation',
        keywords: ['apk', 'install blocked', 'unknown sources'],
      },
      {
        id: 'android-old',
        problem: 'The APK says the app is not compatible',
        cause: 'Onedesk needs Android 8.0 or newer.',
        fix: ['Check **Settings › About phone › Android version**. On an older phone, use Onedesk in a browser instead.'],
        guide: 'system-requirements',
        keywords: ['android version', 'not compatible', 'parse error'],
      },
    ],
  },
  {
    id: 'sync',
    title: 'Sign-in and sync',
    items: [
      {
        id: 'no-code-email',
        problem: 'The sign-in email does not arrive',
        cause: 'Emails can take a minute, or land in spam or junk.',
        fix: ['Wait a minute and check spam or junk.', 'Check the email address is typed right; choose [[Use another email]] to fix it.'],
        related: ['sign-in-sync'],
        keywords: ['code', 'email', 'sign in'],
      },
      {
        id: 'not-on-other-device',
        problem: 'A change does not show on my other device',
        cause: 'The device that made it has not synced yet (it was offline or closed), or the other device is signed in with another email.',
        fix: [
          'Open Onedesk on the device that made the change, online, and choose [[Settings]] › **Sync between devices** › [[Sync now]].',
          'Then choose [[Sync now]] on the other device.',
          'Check **Sync between devices** shows the same email on both.',
        ],
        related: ['sign-in-sync'],
        keywords: ['sync', 'missing', 'not updating'],
      },
    ],
  },
  {
    id: 'reminders-issues',
    title: 'Reminders and alarms',
    items: [
      {
        id: 'reminder-missed',
        problem: "A reminder didn't go off",
        cause: 'Notifications are off for Onedesk, the Windows app was quit from the tray, or (on Android) the phone stopped Onedesk to save battery.',
        fix: [
          'In [[Settings]] › **Reminders and notifications**, choose [[Send a test]]. If nothing shows, allow notifications for Onedesk.',
          'On Windows, keep Onedesk in the tray: close the window instead of choosing [[Quit Onedesk]], and switch on **Start with Windows**.',
          'On Android, allow **Alarms & reminders** ([[Allow exact timing]]), and set Onedesk\'s battery use to **Unrestricted**. Some phones also need **Auto-start** allowed.',
        ],
        related: ['notifications-settings', 'android-alarms'],
        keywords: ['missed', 'no notification', 'battery', 'did not ring'],
      },
    ],
  },
];
