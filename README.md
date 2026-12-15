# Onedesk

A daily planner, notebook and task tracker with reminders. One React app runs in four places:

| Where | How it's built | Reminders with Onedesk closed |
|---|---|---|
| Web browser | Vite | No: only while the tab is open |
| Android | Capacitor (`android/`) | Yes: scheduled with the phone's OS |
| iPhone | Capacitor (`ios/`), built on a Mac | Yes: scheduled with the phone's OS |
| Windows | Electron (`electron/`), `.exe` installer | Yes: Onedesk keeps running in the tray |

Everything is stored on the device first (IndexedDB through Dexie), so Onedesk works offline. Sign in on two devices and
the cloud copy (Supabase) keeps them in step.

## Contents

- [Run it](#run-it)
- [Set up cloud sync (Supabase)](#set-up-cloud-sync-supabase)
- [Android](#android)
- [Releases and in-app updates](#releases-and-in-app-updates)
- [iPhone (needs a Mac)](#iphone-needs-a-mac)
- [Windows app](#windows-app)
- [How reminders work](#how-reminders-work)
- [How sync works](#how-sync-works)
- [Meetings](#meetings)
- [Modules](#modules)
- ["Hey Sivi" voice assistant](#hey-sivi-voice-assistant)
- [Project layout](#project-layout)

## Run it

Needs Node.js 22 or later.

```
npm install
npm run dev        # http://localhost:5174
npm test           # Vitest: task logic, services, sync, reminders, voice
npm run build      # production web build in dist/
```

## Set up cloud sync (Supabase)

Without this step every build works on its own device only. With it, Settings → **Sync between devices** lets you sign in
with an emailed code.

1. **Create a project.** Sign up at [supabase.com](https://supabase.com) and create a project. The free plan is enough,
   but free projects pause after a week without use; open the dashboard to wake one up.
2. **Create the table.** In the project, open **SQL Editor**, paste all of [`supabase/schema.sql`](supabase/schema.sql)
   and run it. It is safe to run again.
3. **Send a code, not a link.** Under **Authentication → Email Templates**, edit both **Confirm signup** (used the first
   time an address signs in) and **Magic Link** (used after that) so they show the code, for example:
   ```html
   <h2>Your Onedesk sign-in code</h2>
   <p>Enter this code in Onedesk: <strong>{{ .Token }}</strong></p>
   ```
   Email sign-in is on by default (**Authentication → Sign In / Providers → Email**). Supabase's built-in mailer only
   sends a few emails an hour; for more, add your own SMTP server under **Authentication → Emails → SMTP Settings**.
4. **Connect the app.** In **Project Settings → API**, copy the project URL and the **anon / publishable** key into a
   new file `.env.local` (see [`.env.example`](.env.example)):
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJ...
   ```
   The publishable key is meant to ship inside the app; row-level security keeps each account to its own rows.
   **Never** put the `service_role` key in the app or in this repository.
5. **Rebuild** each app after changing `.env.local`: the values are compiled in.

## Android

Needs Android Studio (or the Android SDK) and JDK 21.

```
npm run android:sync       # web build + copy into android/
npm run android:open       # open in Android Studio, then press Run
# or build an installable APK from the command line:
npm run android:apk        # android/app/build/outputs/apk/debug/app-debug.apk
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

- Android Studio writes `android/local.properties` with your SDK path. For command-line builds, create it yourself:
  `sdk.dir=C\:\\Users\\<you>\\AppData\\Local\\Android\\Sdk`.
- **"Unable to establish loopback connection"** from Gradle means Java can't create its local sockets in your Temp
  folder. Point them somewhere else before building:
  ```powershell
  $env:JAVA_TOOL_OPTIONS = "-Djdk.net.unixdomain.tmpdir=$env:USERPROFILE\.gradle"
  ```
- In Onedesk, switch on **Settings → Reminders and notifications → Notifications** and allow them. On Android 12 and
  later, also tap **Allow exact timing** if Onedesk shows it. Otherwise Android may deliver reminders a few minutes late.
- For the Play Store, build a signed release (`Build → Generate Signed App Bundle` in Android Studio) and keep the
  keystore safe: every update must be signed with the same key.

## Releases and in-app updates

The phone app updates itself from this repository's GitHub Releases. When Onedesk opens (at most twice a day), and from
**Settings → About Onedesk → Check for updates**, it reads the latest release. If that release has a newer version and an
asset named `Daybook-android.apk`, Daybook offers it, downloads it from GitHub and hands it to Android to install. Your
tasks and notes stay as they are.

Before installing, Onedesk checks that the download is Onedesk, has a newer build number, and is signed with the same key
as the app on the phone. Anything else is refused. Android asks once to **allow Onedesk to install apps**, and confirms
each update. Google Play Protect may also offer to scan it. That's normal for apps from outside the Play Store.

**Once: make the release key.** Run this in your own terminal and choose the password yourself:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\android-release-key.ps1
```

It writes `%USERPROFILE%\.daybook\daybook-release.jks` and `signing.properties`, outside this repository. **Back
that folder up.** Without the key, no phone can update; every phone would have to uninstall Onedesk first, losing what
isn't synced. To keep the key elsewhere, point `DAYBOOK_SIGNING` at its `signing.properties`.

**Once: sign in the GitHub CLI.** Run `winget install GitHub.cli`, then `gh auth login`.

**Each release:**

```powershell
npm version patch --no-git-tag-version    # or minor / major
git commit -am "Onedesk 1.1.1"
git push
npm run release:android -- --notes "What changed"
```

The script refuses to publish uncommitted or unpushed work, or a version that is already released. It builds the signed
APK (`release/Daybook-android.apk`) and publishes it as release `v<version>`. If you built the Windows installer first
(`npm run desktop:build`), it attaches that too. Use `--no-publish` to build the signed APK without publishing.

The version comes from `package.json`. Android's build number is derived from it (1.2.3 → 10203), so every release
must raise the version.

Moving a phone from a debug build (`npm run android:apk`) to the release build needs one uninstall, because the keys
differ. Export a backup first (**Settings → Your data → Export backup**), then install the release APK and import the
backup.

## iPhone (needs a Mac)

The `ios/` project is in the repository. Building it needs a Mac with Xcode 16 or later, and an Apple ID (a paid Apple
Developer account to install for longer than a week or publish).

1. On the Mac, clone the repository, then `npm install`.
2. Copy `.env.local` over if you use sync.
3. `npm run ios:sync`. This builds the web app, copies it in and links the Swift packages. It has to run on the Mac:
   the links it creates can't be made on Windows.
4. `npm run ios:open` opens Xcode. Select the **App** target → **Signing & Capabilities**, choose your team, and change
   the bundle identifier (`app.daybook.planner`) if Apple says it is taken.
5. Plug in the iPhone, pick it as the run destination, press **Run**. The first time, trust the developer on the phone:
   **Settings → General → VPN & Device Management**.
6. In Onedesk, switch on notifications and allow them when iOS asks.

iOS keeps at most 64 scheduled notifications per app, so Onedesk schedules the next two weeks (at most 60 alerts) and
tops the list up each time it opens.

## Windows app

```
npm run desktop          # build and run the desktop app
npm run desktop:build    # installer: release/Onedesk Setup <version>.exe
```

- Closing the window hides Onedesk to the tray; reminders keep arriving. Quit from the tray icon's menu.
- The installed app starts with Windows (hidden in the tray). Turn that off from the tray menu, **Start with Windows**.
- Pressing **D** while the empty desktop is in front opens Onedesk. It doesn't react to D in any other window, and the
  tray menu turns it off (**Open with D on the desktop**). `electron/desktop-key.cs` does this.
- The installer isn't code-signed, so Windows SmartScreen warns on first run (**More info → Run anyway**). Signing
  needs a code-signing certificate; see electron-builder's `win.certificateFile` / Azure Trusted Signing options.
- To develop the desktop shell against the Vite dev server: `npm run dev`, then
  `npx electron . --dev-url=http://localhost:5174`.

## How reminders work

Tasks can have a reminder (at the due time, a set time before, or a custom moment) and, for tasks with a time, a
"due soon" warning (Settings → **Warn me before a deadline**).

- **In the app** (all platforms) a check every 10 seconds moves due reminders into the reminder tray, where they can be
  snoozed, dismissed or completed. Each reminder is marked as fired (`firedFor`) so it never repeats.
- **Web:** while the tab is open, reminders also appear as browser notifications.
- **Android and iPhone:** whenever tasks or settings change, the next two weeks of reminders and warnings are handed to
  the OS (`src/hooks/useAlertScheduler.js`, `src/platform/alerts.js`), which delivers them on time with Onedesk closed;
  tapping one opens the task. The iPhone uses `@capacitor/local-notifications`. Android uses Onedesk's own plugin
  (`android/.../alarm`), and Done and Snooze work there without opening Onedesk.
- **Windows:** the same schedule goes to the desktop app's background process, which saves it and checks it every 15
  seconds (`electron/main.cjs`). It keeps running in the tray and starts with Windows, so reminders arrive with no
  window open. They are Onedesk's own cards in the corner of the screen (`electron/cards.cjs`), not Windows
  notifications, and a task's card stays until you deal with it.

The cards look the same on both: the app's fonts and theme, a coloured edge for the priority, and Done, Snooze and Open.
Android frames the card itself and follows the phone's light or dark theme. `android/app/src/main/assets/fonts` holds
the app's two fonts (Onest and Fraunces, SIL Open Font License) for it.

On the phone and Windows apps the page itself never shows OS notifications, so nothing arrives twice.

## How sync works

The UI only ever reads the local database; sync runs in the background (`src/sync/`).

- **What syncs.** Tasks, notes, the history log and your synced settings: name, categories, week start, deadline
  warning, default reminder. Theme, the notification switch and "Hey Sivi" stay per device.
- **When.** On start; when the device comes back online or the app returns to the front; two seconds after any change;
  straight away when another device writes (Supabase Realtime); and every five minutes.
- **Tracking.** Every local write is stamped (`_mod`, a timestamp) and flagged `_dirty` until the cloud has it
  (`src/sync/tracking.js`). Offline changes just wait.
- **Conflicts.** When the same item changed on two devices before they synced, the later edit wins. On top of that:
  - reminder state from both sides is kept (fired, dismissed, snoozed), so a reminder dealt with on one device doesn't
    come back on the other;
  - a note edited on both keeps the losing text as a separate "(conflicted copy)" note;
  - settings merge field by field.

  The cloud also refuses to overwrite a newer row with an older one (`daybook_push` in `supabase/schema.sql`).
- **Trash and deletes.** Moving to trash and restoring sync like any edit. Deleting permanently (including emptying the
  trash) leaves a tombstone, so the other devices delete it too. An edit made after a delete wins and brings the item
  back.
- **Repeating tasks.** Completing one creates the next occurrence with an id built from the series and its date. Two
  devices that complete the same occurrence offline therefore make the same next task, not two.
- **Signing in.** What is already on the device is added to the account. Signing in to a different account sends this
  device's data to that account too. Signing out keeps everything on the device.

Tests for all of this run two simulated devices against an in-memory stand-in for Supabase: `tests/sync.test.js`.

## Meetings

A strip above the list shows what is on now or next. **New meeting** adds an empty meeting at once; **Use a template** is a
short form with ready-made starting questions.
**Start meeting** opens the meeting full screen: a clock, one question at a time, action items and minutes. Leaving that view
keeps the meeting running; **End meeting** shows a short summary and offers a follow-up for anything still open. Action items
are ordinary tasks linked to the meeting.

Questions and answers can be bold or not, italic, underlined and coloured. The plain text stays in `text` and `answer`;
the formatting is kept beside it in `format` and `answerFormat` (`src/utils/questionFormat.js`).

**Import Word** reads a `.docx` (`src/utils/docx.js`) into the open meeting, or into a new one from the Meetings page.
Lines such as "Date: 14-12-2026", "Time:" and "Attendees:" fill in the details. Questions it finds (a line ending in "?", a
list below a heading such as "Questions", or a table with a question column), with an "Answer:" below or beside them, can
be added to Questions to discuss, and the rest goes to the minutes. You see what
was found before anything is saved, and an import into a meeting can be undone.

**Export Excel** saves the questions with a column for the answers, and **Import Excel** reads them back
(`src/utils/questionSheet.js`). Questions are found by a hidden id, or else by their text, so the same file can be imported
again and again: new and changed answers are updated, and nothing is added twice. An empty answer changes nothing. Any
Excel file with a "Question" column works.

**Download Word** saves the unanswered questions as a `.docx`, or all of them with their answers when **Include answered** is
on (`src/services/meetingDocument.js`). On Android, files are saved through Onedesk's own plugin (`android/.../files`),
because browser downloads do nothing inside an Android app.

Open questions can be answered from the list, and marked as waiting for someone. The **Open questions** view filters by that
person and copies the list as text.

A meeting is a note with `kind: 'meeting'` (`src/utils/meetings.js`), so it syncs, backs up and goes to the trash like any
note. Meetings have no reminders of their own yet.

## Modules

A module has a title, a subtitle and any number of tables. **Upload Excel** builds a table from each sheet of an `.xlsx`
file, whatever its columns are: it finds the headings, a title above them, section headings, repeated headings and merged
cells, and shows the result before saving. Pictures, colours and formulas are not taken over, only the values. Tables can
also be made by hand, and every cell is edited in place.

**Export Excel** saves the open table; **Export all** saves every table of a module, or of all modules, with a sheet for
each (`src/services/excelExport.js`). Search suggests modules, tables and rows and goes to the one you choose. Drag the edge
of a column heading to change its width.

The arrow in a column heading sorts and filters like Excel (`src/utils/tableView.js`). Rows stay under their heading, your
own order is kept, and each device remembers its own sorting and filters. **Find and replace** (Ctrl+F or Ctrl+H) works on
the rows that are showing and can be undone.

**Import Excel** in a module or for a new one takes several files, and every sheet becomes a table. Inside a table it puts
the rows of one sheet into that table: it updates matching rows, adds rows, or replaces them all
(`src/utils/importRows.js`), shows what will change first, and can be undone.

**Columns and statuses** sets a table's own columns, and the name, colour and order of its statuses. A status marked Done
counts towards the progress bar.

Modules and tables are notes with `kind: 'module'` and `kind: 'table'` (`src/utils/tables.js`), so they sync, back up and go
to the trash without a change to the cloud database. Edits to different rows on two devices are both kept. A device with a
version before 1.7.0 shows them as ordinary notes, so update every device.

## "Hey Sivi" voice assistant

Settings → **Voice assistant**. Say "Hey Sivi" to hear what is left today, or "Hey Sivi, add call the bank at 4 p.m." to
add a task. Listening for the wake phrase uses the browser's speech recognition, so it works in Chrome and Edge, where
audio goes to the browser's own online speech service. It isn't available in the Android and Windows apps yet; **Read
today aloud** works everywhere.

## Project layout

```
src/
  db/database.js          IndexedDB schema and upgrades
  services/               tasks, notes, settings, history, backups
  sync/                   change tracking, merge rules, sync engine, Supabase client, background runner
  platform/alerts.js      notifications on web, Android/iOS and Windows behind one interface
  hooks/                  reminder engine, OS alert scheduler, voice assistant, ...
  utils/                  pure logic: dates, recurrence, quick-add parsing, alerts, voice
electron/                 Windows app: main process (tray, scheduler) and preload bridge
android/, ios/            Capacitor native projects
supabase/schema.sql       cloud table, security rules and push function
scripts/make-icons.mjs    renders the PNG icons (npm run icons)
tests/                    Vitest
```

## Dropdowns, dates and the alarm sound

Dropdowns, suggestions and date and time pickers are Onedesk's own (`src/components/ui/Select.jsx`, `DateInput.jsx`), so they follow
the theme on every device. Use them instead of `<select>`, `<datalist>` and date inputs.

**Settings → Alarm sound** chooses what alarms ring with. Each device has its own sounds, so the choice is not synced.
