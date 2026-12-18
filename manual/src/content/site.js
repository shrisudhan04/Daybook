/* global __APP_VERSION__ */
export const SITE = {
  name: 'Onedesk',
  version: typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '',
  platforms: 'Windows, Android and the web',
  intro:
    'Onedesk is your planner, notebook and organiser in one app: tasks and reminders, notes and meetings, Excel-like tables, documents, passwords and travel tickets. It runs on Windows, Android and in a browser, and keeps them all in step.',
  welcome:
    'This manual explains every part of Onedesk in plain steps, with screenshots and short videos. New to Onedesk? Start with Getting started. Looking for one thing? Search for it, or for the words of a message you saw.',
  desktopStart: 'desktop-tour',
  phoneStart: 'phone-tour',
  desktopManualIntro: 'Onedesk on Windows and in a computer browser: every feature, step by step, with keyboard shortcuts and troubleshooting.',
  phoneManualIntro: 'Onedesk on Android phones: every feature, step by step, with touch gestures, alarms, the home-screen widget and troubleshooting.',
  popularGuides: ['quick-add', 'task-editor', 'reminders-page', 'quick-note', 'sign-in-sync', 'tables-editing', 'formulas', 'excel-link', 'vault-setup', 'phone-autofill', 'add-ticket', 'documents-files'],
};

/** Shown under the search box before anything is typed, and on "nothing found". */
export const POPULAR = ['quick add', 'reminder', 'sync', 'master password', 'formula', 'hide column', 'Excel', 'alarm', 'widget', 'sign out'];

export const SUPPORT = {
  issues: 'https://github.com/shrisudhan04/Daybook/issues/new',
  releases: 'https://github.com/shrisudhan04/Daybook/releases',
  include: [
    'Which device: **Windows app**, **Android app** or a **browser** (and which browser).',
    'The Onedesk version: it is in [[Settings]] › **About Onedesk**.',
    'What you did, step by step, and what you expected to happen.',
    'The exact words of any message Onedesk showed. A screenshot helps.',
    "Never include a password, your master password, your recovery key or a sign-in code.",
  ],
};
