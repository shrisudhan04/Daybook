import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { format } from 'date-fns';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  BellRing, BookOpen, Check, ChevronsDownUp, ChevronsUpDown, Database, Download, History, Info, Keyboard, Mic, Monitor, Moon, Palette, Pencil, PictureInPicture2, Plus, RotateCcw, Smartphone, Sun, Tags, Trash2, Upload, User, Volume2, X,
} from 'lucide-react';
import { db } from '../db/database';
import { usePlanner } from '../context/plannerContextObject';
import { useClock } from '../context/ClockContext';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { Segmented } from '../components/ui/Segmented';
import { Button, IconButton } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { Select } from '../components/ui/Select';
import { MenuKeys } from '../components/settings/MenuKeys';
import { AlarmSound } from '../components/reminders/AlarmSound';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { CategoryDot, Panel, PanelFoldContext } from '../components/ui/misc';
import { usePanelFolds } from '../hooks/usePanelFolds';
import { MANUAL_URL, openManual } from '../utils/links';
import { addCategory, removeCategory, renameCategory, updateSettings } from '../services/settingsService';
import { downloadJson, exportBackup, importBackup } from '../services/backupService';
import { notificationPermission } from '../services/notificationService';
import {
  alarmsRing, alarmStatus, alertPermission, deliversInBackground, exactAlarmsAllowed, notifyNow, openAlarmScreenSettings, openExactAlarmSettings, platform,
  requestAlertPermission,
} from '../platform/alerts';
import { purgeTask, restoreTask } from '../services/taskService';
import { purgeNote, restoreNote } from '../services/noteService';
import { restoreRenewal } from '../services/renewalService';
import { restoreBill } from '../services/billService';
import { purgeEntry, restoreEntry } from '../services/moduleService';
import { purgeDocumentPart, restoreDocumentPart } from '../services/documentService';
import { cloudFiles } from '../sync/syncService';
import { Modal } from '../components/ui/Modal';
import { REMINDER_PRESETS } from '../utils/taskLogic';
import { WAKE_PHRASE } from '../utils/voice';
import { SyncPanel } from '../components/sync/SyncPanel';
import { PremiumPanel } from '../premium/PremiumPanel';
import { syncConfigured } from '../sync/supabase';
import { hasSmallWindow, useSmallWindowOpen } from '../hooks/useSmallWindow';
import { PhoneApp } from '../components/settings/PhoneApp';
import { hasHomeScreen, pinWidget } from '../platform/home';
import { RELEASES_PAGE } from '../platform/updates';

function voiceHint(status, on) {
  if (status === 'unsupported')
    return platform === 'web'
      ? 'This browser can’t listen for a wake phrase. Use Chrome or Edge; “Read today aloud” still works here.'
      : 'Listening for the wake phrase works in Chrome or Edge for now, not in this app. “Read today aloud” works here.';
  if (status === 'denied') return 'The microphone is blocked for this site. Allow it in the browser’s site settings, then switch this off and on.';
  if (status === 'error') return 'The speech service isn’t answering. Onedesk keeps retrying; check your connection.';
  if (status === 'speaking') return 'Speaking…';
  if (status === 'listening') return `On. Say “${WAKE_PHRASE}” any time Onedesk is open.`;
  if (on) return 'Starting the microphone…';
  return 'Off. Your browser will ask for the microphone when you switch this on.';
}
import { LIMITS } from '../utils/validation';
import { relativeDay, toDayKey } from '../utils/date';
import { noteTitle } from '../utils/notes';
import { meetingTitle } from '../utils/meetings';
import { plural } from '../utils/cx';

/** The widgets for a phone's home screen: [id, name, what it shows]. */
const WIDGETS = [
  ['today', 'Today widget', "See today's tasks on your home screen, tick them off and add new ones without opening Onedesk."],
  ['reminders', 'Next reminder widget', 'Your next reminder, and the ones after it when you make the widget taller.'],
  ['renewals', 'Renewals widget', 'What expires or renews, with the days left.'],
  ['log', 'Logbook widget', "Today's rows of your Logbook, with their status."],
];

const TRASH_KINDS = { task: 'Task', reminder: 'Reminder', note: 'Note', meeting: 'Meeting', module: 'Module', table: 'Table', folder: 'Folder', document: 'File', ticket: 'Ticket', renewal: 'Renewal', bill: 'Bill', trip: 'Trip' };
const isDocumentPart = (item) => item.kind === 'folder' || item.kind === 'document' || item.kind === 'ticket';
const isTaskRow = (item) => item.kind === 'task' || item.kind === 'reminder';
const isModulePart = (item) => item.kind === 'module' || item.kind === 'table';

const DEADLINE_WARNINGS = [
  { value: 0, label: "Don't warn me" },
  { value: 15, label: '15 minutes before' },
  { value: 30, label: '30 minutes before' },
  { value: 60, label: '1 hour before' },
  { value: 120, label: '2 hours before' },
];

/** Only where the side menu shows can its keys be changed: the Windows app and a browser on a computer. */
const onComputer = () => platform === 'electron' || (platform === 'web' && window.matchMedia('(min-width: 721px)').matches);

function NameField({ value }) {
  const toast = useToast();
  const [name, setName] = useState(value);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault();
    if (name.trim().length > LIMITS.name) return setError(`Keep it under ${LIMITS.name} characters.`);
    try {
      await updateSettings({ name: name.trim() });
      setError('');
      toast.success(name.trim() ? `Saved. Hello, ${name.trim()}.` : 'Name removed from the greeting.');
    } catch (err) {
      setError(err.message);
    }
    return undefined;
  };
  return (
    <form className="settings-row" onSubmit={save}>
      <Field
        label="Your name"
        hint="Used in the dashboard greeting."
        error={error}
        addon={
          <Button type="submit" variant="primary" disabled={name.trim() === value}>
            Save name
          </Button>
        }
      >
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} maxLength={LIMITS.name + 10} placeholder="What should Onedesk call you?" />
      </Field>
    </form>
  );
}

function CategoryRow({ category, usage }) {
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(category.name);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);

  const save = async (e) => {
    e.preventDefault();
    try {
      if (name.trim() !== category.name) await renameCategory(category.name, name);
      setEditing(false);
      setError('');
    } catch (err) {
      setError(err.message);
    }
  };
  const remove = async () => {
    try {
      await removeCategory(category.name);
      toast.push({ message: `Deleted the "${category.name}" category.` });
    } catch (err) {
      toast.error(err.message);
    }
    setConfirm(false);
  };

  return (
    <li className="category-row">
      <CategoryDot slot={category.slot} />
      {editing ? (
        <form className="category-row__form" onSubmit={save}>
          <input className="input input--sm" value={name} onChange={(e) => setName(e.target.value)} aria-label="Category name" autoFocus />
          <IconButton icon={Check} label="Save name" type="submit" />
          <IconButton icon={X} label="Cancel" className="btn--cancel" onClick={() => { setEditing(false); setName(category.name); setError(''); }} />
          {error && <p className="field__error">{error}</p>}
        </form>
      ) : (
        <>
          <span className="category-row__name">{category.name}</span>
          <span className="hint">{usage ? plural(usage, 'item') : 'Unused'}</span>
          <IconButton icon={Pencil} label={`Rename ${category.name}`} onClick={() => setEditing(true)} />
          <IconButton icon={Trash2} label={`Delete ${category.name}`} tone="danger" onClick={() => setConfirm(true)} />
        </>
      )}
      {confirm && (
        <ConfirmDialog
          title={`Delete "${category.name}"?`}
          message={usage ? `${plural(usage, 'task or note', 'tasks and notes')} will keep their content but lose this category.` : 'Nothing uses this category yet.'}
          confirmLabel="Delete category"
          onConfirm={remove}
          onCancel={() => setConfirm(false)}
        />
      )}
    </li>
  );
}

/** What Settings says about updates on this device. */
function updateHint(update) {
  if (!update.supported) return `Each version is listed on GitHub: ${RELEASES_PAGE.replace('https://', '')}`;
  switch (update.status) {
    case 'checking':
      return 'Looking for a newer version…';
    case 'current':
      return update.latest ? "You have the newest version." : 'No versions have been published yet.';
    case 'available':
      return `Onedesk ${update.latest.version} is ready to install.`;
    case 'downloading':
    case 'installing':
      return 'Updating…';
    case 'error':
      return update.error;
    default:
      return 'Onedesk checks for a new version when it opens.';
  }
}

/** The sections of Settings, in page order: each one opens and closes (an accordion), remembered on this device. */
const FOLDS = ['profile', 'sync', 'phone-app', 'appearance', 'notifications', 'small-window', 'home-screen', 'voice', 'categories', 'data', 'trash', 'about', 'shortcuts'];

export default function Settings() {
  const folds = usePanelFolds(FOLDS, ['profile']);
  const { settings, tasks, reminders, notes, voice, update } = usePlanner();
  const { todayKey } = useClock();
  const toast = useToast();
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [smallOpen, setSmallOpen] = useSmallWindowOpen();
  const [newCategory, setNewCategory] = useState('');
  const [categoryError, setCategoryError] = useState('');
  const [permission, setPermission] = useState(() => (platform === 'web' ? notificationPermission() : 'default'));
  const [exactAlarms, setExactAlarms] = useState(true);
  const [alarmScreen, setAlarmScreen] = useState(true);
  const hasAlarms = [...tasks, ...reminders].some((t) => t.reminder?.alarm && t.reminder.mode !== 'none');

  useEffect(() => {
    const check = () => {
      alertPermission().then(setPermission).catch(() => {});
      exactAlarmsAllowed().then(setExactAlarms).catch(() => {});
      alarmStatus().then((s) => setAlarmScreen(s.fullScreen)).catch(() => {});
    };
    check();
    // Coming back from the phone's settings screen.
    const visible = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', visible);
    return () => document.removeEventListener('visibilitychange', visible);
  }, []);
  const [pendingImport, setPendingImport] = useState(null);
  const [confirmEmpty, setConfirmEmpty] = useState(false);

  const trashedTasks = useLiveQuery(() => db.tasks.filter((t) => !!t.deletedAt).toArray(), []) || [];
  const trashedNotes = useLiveQuery(() => db.notes.filter((n) => !!n.deletedAt).toArray(), []) || [];
  const trash = [
    ...trashedTasks.map((t) => ({ kind: t.kind || 'task', id: t.id, title: t.title, deletedAt: t.deletedAt })),
    ...trashedNotes.map((n) => ({
      kind: n.kind || 'note',
      id: n.id,
      title: n.kind === 'meeting' ? meetingTitle(n) : noteTitle(n),
      deletedAt: n.deletedAt,
    })),
  ].sort((a, b) => b.deletedAt.localeCompare(a.deletedAt));
  // By the day things were deleted, newest first: [[day, items], …].
  const trashByDay = trash.reduce((days, item) => {
    const day = toDayKey(new Date(item.deletedAt));
    if (days.at(-1)?.[0] === day) days.at(-1)[1].push(item);
    else days.push([day, [item]]);
    return days;
  }, []);

  const set = (patch) => updateSettings(patch).catch((err) => toast.error(err.message));

  const toggleNotifications = async () => {
    if (settings.browserNotifications) return set({ browserNotifications: false });
    const result = await requestAlertPermission();
    setPermission(result);
    if (result === 'granted') {
      await set({ browserNotifications: true });
      toast.success('Notifications are on.');
    } else if (result === 'denied') {
      toast.error(
        platform === 'web'
          ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then try again.'
          : 'Notifications are turned off for Onedesk. Turn them on in your phone’s settings, then try again.',
      );
    }
    return undefined;
  };

  const testNotification = async () => {
    const shown = await notifyNow('Onedesk test notification', 'Reminders will look like this.').catch(() => false);
    if (!shown) toast.error('No notification was shown. Check that notifications are allowed for Onedesk.');
  };

  const add = async (e) => {
    e.preventDefault();
    try {
      await addCategory(newCategory);
      setNewCategory('');
      setCategoryError('');
    } catch (err) {
      setCategoryError(err.message);
    }
  };

  const doExport = async () => {
    try {
      const data = await exportBackup();
      if ((await downloadJson(data, `daybook-backup-${todayKey}.json`)) === false) return;
      toast.success(`Exported ${plural(data.tasks.length, 'task')} and ${plural(data.notes.length, 'note')}.`);
    } catch (err) {
      toast.error(`Export failed: ${err.message}`);
    }
  };

  const pickFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (data?.app !== 'daybook') throw new Error("This file isn't a Onedesk backup. Choose a file exported from Settings.");
      setPendingImport({ data, name: file.name });
    } catch (err) {
      toast.error(err instanceof SyntaxError ? 'That file is not valid JSON.' : err.message);
    }
  };

  const runImport = async (mode) => {
    try {
      const result = await importBackup(pendingImport.data, mode);
      toast.success(`Imported ${plural(result.tasks, 'task')} and ${plural(result.notes, 'note')}.`);
    } catch (err) {
      toast.error(err.message);
    }
    setPendingImport(null);
  };

  const restore = (item) =>
    (isTaskRow(item) ? restoreTask : isModulePart(item) ? restoreEntry : isDocumentPart(item) ? restoreDocumentPart : item.kind === 'renewal' ? restoreRenewal : item.kind === 'bill' ? restoreBill : restoreNote)(item.id)
      .then(() => toast.success(`Restored "${item.title}".`))
      .catch((err) => toast.error(err.message));
  const purge = (item) => (isTaskRow(item) ? purgeTask : isModulePart(item) ? purgeEntry : isDocumentPart(item) ? (id) => purgeDocumentPart(id, cloudFiles()) : purgeNote)(item.id).catch((err) => toast.error(err.message));
  const emptyTrash = async () => {
    try {
      await Promise.all(trash.map(purge));
      toast.push({ message: `Deleted ${plural(trash.length, 'item')} permanently.` });
    } catch (err) {
      toast.error(err.message);
    }
    setConfirmEmpty(false);
  };

  const usage = (name) => tasks.filter((t) => t.category === name).length + notes.filter((n) => n.category === name).length;

  return (
    <div className="page page--settings">
      <PageHeader
        title="Settings"
        actions={
          <Button size="sm" variant="ghost" icon={folds.anyOpen ? ChevronsDownUp : ChevronsUpDown} onClick={() => folds.setAll(!folds.anyOpen)}>
            {folds.anyOpen ? 'Close all' : 'Open all'}
          </Button>
        }
      />

      <PanelFoldContext.Provider value={folds}>
      <div className="settings">
        <Panel id="profile" title="Profile" icon={User} tone={1}>
          <NameField key={settings.name} value={settings.name} />
        </Panel>

        <SyncPanel />
        {syncConfigured && <PremiumPanel />}

        {platform === 'electron' && <PhoneApp />}

        <Panel id="appearance" title="Appearance and calendar" icon={Palette} tone={3}>
          <div className="settings-row">
            <div className="field">
              <span className="field__label">Theme</span>
              <Segmented
                label="Theme"
                value={settings.theme}
                onChange={(theme) => set({ theme })}
                options={[
                  { value: 'light', label: 'Light', icon: Sun },
                  { value: 'dark', label: 'Dark', icon: Moon },
                  { value: 'system', label: 'System', icon: Monitor },
                ]}
              />
            </div>
          </div>
          <div className="settings-row">
            <div className="field">
              <span className="field__label">Week starts on</span>
              <Segmented
                label="Week starts on"
                value={settings.weekStartsOn}
                onChange={(weekStartsOn) => set({ weekStartsOn })}
                options={[
                  { value: 1, label: 'Monday' },
                  { value: 0, label: 'Sunday' },
                  { value: 6, label: 'Saturday' },
                ]}
              />
            </div>
          </div>
        </Panel>

        <Panel id="notifications" title="Reminders and notifications" icon={BellRing} tone={4}>
          <div className="settings-row settings-row--split">
            <div>
              <p className="settings-row__title">{platform === 'web' ? 'Browser notifications' : 'Notifications'}</p>
              <p className="hint">
                {permission === 'unsupported' && 'This browser does not support notifications. Reminders still appear inside Onedesk.'}
                {permission === 'denied' &&
                  (platform === 'web'
                    ? 'Blocked for this site. Allow notifications in your browser’s site settings to use them.'
                    : 'Turned off for Onedesk in your phone’s settings.')}
                {permission === 'default' && 'You will be asked for permission when you switch this on.'}
                {permission === 'granted' &&
                  (settings.browserNotifications
                    ? deliversInBackground
                      ? 'On. Reminders and deadlines arrive as notifications even when Onedesk is closed.'
                      : 'On. Reminders and deadlines appear as system notifications while Onedesk is open.'
                    : 'Allowed, but switched off.')}
              </p>
            </div>
            <div className="settings-row__actions">
              {permission === 'granted' && settings.browserNotifications && (
                <Button size="sm" onClick={testNotification}>
                  Send a test
                </Button>
              )}
              <button
                type="button"
                role="switch"
                aria-checked={settings.browserNotifications && permission === 'granted'}
                className="switch"
                disabled={permission === 'unsupported' || permission === 'denied'}
                onClick={toggleNotifications}
                aria-label="Notifications"
              >
                <span className="switch__thumb" />
              </button>
            </div>
          </div>
          {platform === 'android' && settings.browserNotifications && !exactAlarms && (
            <div className="settings-row settings-row--split">
              <p className="hint">
                Android may deliver reminders a few minutes late until Onedesk is allowed to set exact alarms.
              </p>
              <Button size="sm" onClick={() => openExactAlarmSettings().catch((err) => toast.error(err.message))}>
                Allow exact timing
              </Button>
            </div>
          )}
          {platform === 'android' && settings.browserNotifications && hasAlarms && !alarmScreen && (
            <div className="settings-row settings-row--split">
              <p className="hint">
                Your alarms ring, but Android won't show the alarm screen over the lock screen until you allow full-screen
                notifications for Onedesk.
              </p>
              <Button size="sm" onClick={() => openAlarmScreenSettings().catch((err) => toast.error(err.message))}>
                Allow alarm screen
              </Button>
            </div>
          )}
          <div className="form-grid">
            <Field label="Warn me before a deadline" hint="For tasks with a due time.">
              <Select value={settings.deadlineWarningMin} onChange={(deadlineWarningMin) => set({ deadlineWarningMin })} options={DEADLINE_WARNINGS} />
            </Field>
            <Field label="Default reminder for new tasks" hint="Applied to new tasks that have a due date.">
              <Select
                value={settings.defaultReminder}
                onChange={(defaultReminder) => set({ defaultReminder })}
                options={REMINDER_PRESETS.filter((o) => o.value !== 'custom')}
              />
            </Field>
            {alarmsRing && <AlarmSound />}
          </div>
          <p className="hint">
            <BellRing size={12} aria-hidden />{' '}
            {platform === 'web'
              ? 'Reminders go off while Onedesk is open in a tab. Reminders missed while it was closed appear when you come back. Install the phone or Windows app to get them with Onedesk closed.'
              : platform === 'electron'
                ? 'Onedesk keeps running in the tray when you close its window, so reminders still arrive.'
                : 'Your phone delivers reminders on time even when Onedesk is closed.'}
          </p>
        </Panel>

        {hasSmallWindow && (
          <Panel id="small-window" title="Small window" icon={PictureInPicture2} tone={1}>
            <div className="settings-row settings-row--split">
              <div>
                <p className="settings-row__title">Keep today on top</p>
                <p className="hint">
                  Today's tasks and your next reminder in a corner of the screen while you work in other programs. Drag it by its top, and tick tasks off in it.
                </p>
              </div>
              <button type="button" role="switch" className="switch" aria-checked={smallOpen} aria-label="Small window" onClick={() => setSmallOpen(!smallOpen)}>
                <span className="switch__thumb" />
              </button>
            </div>
          </Panel>
        )}

        {hasHomeScreen && (
          <Panel id="home-screen" title="Home screen" icon={Smartphone} tone={1}>
            {WIDGETS.map(([id, name, about]) => (
              <div key={id} className="settings-row settings-row--split">
                <div>
                  <p className="settings-row__title">{name}</p>
                  <p className="hint">{about}</p>
                </div>
                <div className="settings-row__actions">
                  <Button
                    size="sm"
                    icon={Plus}
                    aria-label={`Add the ${name} to the home screen`}
                    onClick={() =>
                      pinWidget(id)
                        .then((asked) => !asked && toast.push({ message: 'Long-press your home screen, tap Widgets, then find Onedesk.', duration: 7000 }))
                        .catch((err) => toast.error(err.message))
                    }
                  >
                    Add
                  </Button>
                </div>
              </div>
            ))}
            <p className="hint">
              To save something from another app, tap Share there and choose Onedesk. When you select text, Add to Onedesk is in the menu too.
            </p>
          </Panel>
        )}

        <Panel id="voice" title="Voice assistant" icon={Mic} tone={2}>
          <div className="settings-row settings-row--split">
            <div>
              <p className="settings-row__title">Listen for “{WAKE_PHRASE}”</p>
              <p className="hint">{voiceHint(voice.status, settings.voiceAssistant)}</p>
            </div>
            <div className="settings-row__actions">
              <Button size="sm" icon={Volume2} onClick={voice.readToday}>
                Read today aloud
              </Button>
              <button
                type="button"
                role="switch"
                aria-checked={!!settings.voiceAssistant}
                className="switch"
                disabled={!voice.supported}
                onClick={() => set({ voiceAssistant: !settings.voiceAssistant })}
                aria-label={`Listen for ${WAKE_PHRASE}`}
              >
                <span className="switch__thumb" />
              </button>
            </div>
          </div>
          <ul className="hint voice-examples">
            <li>“{WAKE_PHRASE}” reads out what’s left today.</li>
            <li>“{WAKE_PHRASE}, add call the bank at 4 p.m.” adds a task for today.</li>
            <li>“{WAKE_PHRASE}, add submit report tomorrow high priority” works with days, times and priority.</li>
          </ul>
          <p className="hint">
            <Mic size={12} aria-hidden /> The microphone stays on while Onedesk is open. Chrome and Edge send what they hear
            to their own speech service to turn it into text; Onedesk keeps only the commands it acts on.
          </p>
        </Panel>

        <Panel id="categories" title="Categories" icon={Tags} tone={3}>
          <ul className="category-list">
            {settings.categories.map((c) => (
              <CategoryRow key={c.name} category={c} usage={usage(c.name)} />
            ))}
          </ul>
          <form className="settings-row" onSubmit={add}>
            <Field
              label="New category"
              error={categoryError}
              addon={
                <Button type="submit" icon={Plus} disabled={!newCategory.trim()}>
                  Add category
                </Button>
              }
            >
              <input
                className="input"
                value={newCategory}
                onChange={(e) => {
                  setNewCategory(e.target.value);
                  setCategoryError('');
                }}
                placeholder="e.g. Errands"
                maxLength={LIMITS.categoryName + 5}
              />
            </Field>
          </form>
        </Panel>

        <Panel id="data" title="Your data" icon={Database} tone={4}>
          <p className="hint">
            Everything is stored in this browser&apos;s IndexedDB database on this device, so it survives refreshes and restarts.
            Export a backup to move it to another browser or keep a copy.
          </p>
          <div className="settings-row settings-row--buttons">
            <Button icon={Download} onClick={doExport}>
              Export backup
            </Button>
            <Button icon={Upload} onClick={() => fileRef.current?.click()}>
              Import backup
            </Button>
            <Button icon={History} onClick={() => navigate('/history')}>
              Open history
            </Button>
            <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={pickFile} />
          </div>
        </Panel>

        <Panel
          id="trash"
          title="Trash" icon={Trash2} tone={1}
          action={
            trash.length > 0 ? (
              <Button size="sm" variant="ghost-danger" icon={Trash2} onClick={() => setConfirmEmpty(true)}>
                Empty trash
              </Button>
            ) : null
          }
        >
          {trash.length ? (
            trashByDay.map(([day, items]) => (
              <section key={day} className="trash-day" aria-label={`Deleted: ${relativeDay(day, todayKey)}`}>
                <h3 className="trash-day__name">
                  {relativeDay(day, todayKey)} <span>{plural(items.length, 'item')}</span>
                </h3>
                <ul className="trash-list">
                  {items.map((item) => (
                    <li key={`${item.kind}-${item.id}`} className="trash-item">
                      <span className="chip">{TRASH_KINDS[item.kind] || 'Note'}</span>
                      <span className="trash-item__title">{item.title}</span>
                      <span className="hint">{format(new Date(item.deletedAt), 'h:mm a')}</span>
                      <Button size="sm" icon={RotateCcw} onClick={() => restore(item)}>
                        Restore
                      </Button>
                      <IconButton icon={Trash2} label={`Delete "${item.title}" permanently`} tone="danger" onClick={() => purge(item)} />
                    </li>
                  ))}
                </ul>
              </section>
            ))
          ) : (
            <p className="hint">Deleted tasks and notes stay here until you remove them for good.</p>
          )}
        </Panel>

        <Panel id="about" title="About Onedesk" icon={Info} tone={2}>
          <div className="settings-row settings-row--split">
            <div>
              <p className="settings-row__title">User manual</p>
              <p className="hint">How to use every part of Onedesk, with pictures and short videos. Opens {MANUAL_URL.replace('https://', '')} in your browser.</p>
            </div>
            <div className="settings-row__actions">
              <Button size="sm" icon={BookOpen} onClick={() => openManual()}>
                Open the manual
              </Button>
            </div>
          </div>
          <div className="settings-row settings-row--split">
            <div>
              <p className="settings-row__title">Version {update.current}</p>
              <p className="hint">{updateHint(update)}</p>
            </div>
            {update.supported && (
              <div className="settings-row__actions">
                {update.status === 'available' ? (
                  <Button size="sm" variant="primary" icon={Download} onClick={update.show}>
                    Update to {update.latest.version}
                  </Button>
                ) : (
                  <Button size="sm" icon={RotateCcw} onClick={() => update.check()} disabled={update.status === 'checking'}>
                    {update.status === 'checking' ? 'Checking…' : 'Check for updates'}
                  </Button>
                )}
              </div>
            )}
          </div>
        </Panel>

        <Panel id="shortcuts" title="Keyboard shortcuts" icon={Keyboard} tone={3}>
          {onComputer() && <MenuKeys chosen={settings.shortcuts} />}
          <dl className="shortcuts">
            {!onComputer() && (
              <>
                <div><dt><kbd>T</kbd></dt><dd>Quick add a task</dd></div>
                <div><dt><kbd>N</kbd></dt><dd>Quick note</dd></div>
              </>
            )}
            <div><dt><kbd>Ctrl</kbd> <kbd>K</kbd></dt><dd>Open quick add from anywhere</dd></div>
            <div><dt><kbd>Ctrl</kbd> <kbd>Enter</kbd></dt><dd>Save the task or note you are writing</dd></div>
            <div><dt><kbd>Esc</kbd></dt><dd>Close a dialog</dd></div>
          </dl>
        </Panel>
      </div>
      </PanelFoldContext.Provider>

      {pendingImport && (
        <Modal
          title="Import this backup?"
          size="sm"
          onRequestClose={() => setPendingImport(null)}
          footer={
            <>
              <Button onClick={() => setPendingImport(null)}>Cancel</Button>
              <Button variant="danger" onClick={() => runImport('replace')}>
                Replace my data
              </Button>
              <Button variant="primary" onClick={() => runImport('merge')} data-autofocus>
                Merge into my data
              </Button>
            </>
          }
        >
          <p className="confirm__message">
            "{pendingImport.name}" has {plural(pendingImport.data.tasks.length, 'task')} and {plural(pendingImport.data.notes.length, 'note')}.
          </p>
          <p className="hint">Merge keeps your current data and adds or updates items from the file. Replace deletes everything here first.</p>
        </Modal>
      )}
      {confirmEmpty && (
        <ConfirmDialog
          title="Empty the trash?"
          message={`${plural(trash.length, 'item')} will be deleted permanently. This can't be undone.`}
          confirmLabel="Delete permanently"
          onConfirm={emptyTrash}
          onCancel={() => setConfirmEmpty(false)}
        />
      )}
    </div>
  );
}
