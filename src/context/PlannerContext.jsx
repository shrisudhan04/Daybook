import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { useClock } from './ClockContext';
import { useToast } from './ToastContext';
import { useSettings } from '../hooks/useSettings';
import { useTheme } from '../hooks/useTheme';
import { useNewKeyListener } from '../hooks/useNewKey';
import { useShortcuts } from '../hooks/useShortcuts';
import { useReminderEngine } from '../hooks/useReminderEngine';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { useAlertScheduler } from '../hooks/useAlertScheduler';
import { startExcelLinks } from '../services/excelLinkService';
import { startOnlineExcel } from '../services/onlineExcelService';
import { useHomeScreen } from '../hooks/useHomeScreen';
import { useSmallWindow } from '../hooks/useSmallWindow';
import { useOpenOnNewNote } from '../hooks/useOpenOnNewNote';
import { useBrowserFill } from '../hooks/useBrowserFill';
import { useBackButton } from '../hooks/useBackButton';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { rolloverTasks } from '../services/taskService';
import { updateSettings } from '../services/settingsService';
import { plural } from '../utils/cx';
import { isReminder } from '../utils/reminders';
import { MENU_SHORTCUTS, menuKeys } from '../utils/shortcuts';
import { TaskEditorModal } from '../components/tasks/TaskEditorModal';
import { QuickAddPalette } from '../components/tasks/QuickAddPalette';
import { ReminderEditor } from '../components/reminders/ReminderEditor';
import { RenewalDialog } from '../components/reminders/RenewalDialog';
import { BillDialog } from '../components/reminders/BillDialog';
import { ReminderTray } from '../components/reminders/ReminderTray';
import { ShareSheet } from '../components/share/ShareSheet';
import { UpdateDialog } from '../components/update/UpdateDialog';
import { PlannerContext } from './plannerContextObject';
import { startSync } from '../sync/syncService';



/**
 * App-wide state: live tasks and notes from IndexedDB, settings, the task editor,
 * the quick-add palette, reminders, and the daily rollover of unfinished tasks.
 */
export function PlannerProvider({ children }) {
  const settings = useSettings();
  const rows = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []);
  // The Reminders page's own reminders are stored with the tasks (utils/reminders.js) but are not tasks.
  const [tasks, reminders] = useMemo(() => (rows ? [rows.filter((r) => !isReminder(r)), rows.filter(isReminder)] : []), [rows]);
  const allNotes = useLiveQuery(() => db.notes.filter((n) => !n.deletedAt).toArray(), []);
  // Meetings, modules and their tables are stored as notes but shown on their own pages.
  const [notes, meetings, modules, tables, folders, documents] = useMemo(
    () => (allNotes ? [undefined, 'meeting', 'module', 'table', 'folder', 'document'].map((kind) => allNotes.filter((n) => (n.kind || undefined) === kind)) : []),
    [allNotes],
  );
  const { now, todayKey } = useClock();
  const toast = useToast();
  const navigate = useNavigate();

  const [editor, setEditor] = useState(null); // { taskId, defaults }
  const [quickAdd, setQuickAdd] = useState(null); // 'task' | 'note'

  useTheme(settings.theme);
  useBackButton();
  useOpenOnNewNote();
  useBrowserFill(toast);
  const update = useAppUpdate();

  useEffect(() => {
    startSync().catch((err) => toast.error(`Couldn't start sync: ${err.message}`));
    startExcelLinks();
    import('../services/addedStatusCleanup').then((m) => m.dropAddedStatus()).catch(() => {});
    startOnlineExcel();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A ticket's reminder goes once the trip is over: on opening, then every 10 minutes.
  useEffect(() => {
    const clear = () => import('../services/ticketService').then((m) => m.clearPastTripReminders()).catch(() => {});
    clear();
    const id = setInterval(clear, 10 * 60 * 1000);
    return () => clearInterval(id);
  }, []);

  // When the date changes (or on first open of a new day), unfinished tasks from
  // earlier days are flagged as carried over. They are never dropped.
  useEffect(() => {
    if (!settings.loaded) return;
    let cancelled = false;
    rolloverTasks(todayKey)
      .then((count) => {
        if (cancelled) return;
        if (count > 0) {
          toast.push({ message: `${plural(count, 'unfinished task')} from earlier carried over to Pending.`, duration: 6000 });
        }
        if (settings.lastRolloverDay !== todayKey) return updateSettings({ lastRolloverDay: todayKey });
        return null;
      })
      .catch((err) => toast.error(`Couldn't carry over unfinished tasks: ${err.message}`));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey, settings.loaded]);

  // Logs add the rows that repeat today, and look for rows waiting too long: on opening, and when the date changes.
  useEffect(() => {
    import('../services/dailyRows')
      .then((m) => m.runDay())
      .then((done) => {
        const added = done.filter((d) => d.added);
        if (added.length) toast.push({ message: `Added ${added.map((d) => `${plural(d.added, 'repeating row')} to "${d.title}"`).join(', ')}.`, duration: 6000 });
      })
      .catch((err) => toast.error(`Couldn't add the repeating rows: ${err.message}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  const openTaskEditor = useCallback((taskOrId = null, defaults = {}) => {
    const taskId = typeof taskOrId === 'string' ? taskOrId : taskOrId?.id ?? null;
    setQuickAdd(null);
    setEditor({ taskId, defaults, key: Date.now() });
  }, []);
  const openReminder = useCallback((id = null, start) => setEditor({ taskId: id, isReminder: true, start, key: Date.now() }), []);
  const closeTaskEditor = useCallback(() => setEditor(null), []);
  const openQuickAdd = useCallback((mode = 'task') => setQuickAdd(mode), []);

  const activeReminders = useReminderEngine(rows, settings, { onOpenTask: openTaskEditor, toast });
  const voice = useVoiceAssistant(tasks, settings, todayKey, toast);
  useAlertScheduler(rows, settings, { onOpenTask: openTaskEditor, toast });
  useSmallWindow(tasks, reminders, settings, todayKey, now);
  // The widget's + starts fresh: whatever editor was left open closes first.
  const quickAddFromWidget = useCallback(() => {
    setEditor(null);
    setQuickAdd('task');
  }, []);
  const [shared, clearShared] = useHomeScreen(tasks, settings, todayKey, { rows, notes: allNotes, openQuickAdd: quickAddFromWidget, openPage: navigate, toast });

  useNewKeyListener(() => openTaskEditor());
  const keys = menuKeys(settings.shortcuts);
  useShortcuts({
    ...Object.fromEntries(MENU_SHORTCUTS.filter((s) => keys[s.id]).map(({ id, to }) => [keys[id], () => (to ? navigate(to) : setQuickAdd(id))])),
    'mod+k': () => setQuickAdd((m) => m || 'task'),
    // Backspace is the Back button, on every page and tab, while nothing is being typed in.
    backspace: () => {
      if ((window.history.state?.idx ?? 0) > 0) navigate(-1);
    },
  });

  const value = useMemo(
    () => ({
      settings,
      tasks: tasks ?? [],
      reminders: reminders ?? [],
      notes: notes ?? [],
      meetings: meetings ?? [],
      modules: modules ?? [],
      tables: tables ?? [],
      folders: folders ?? [],
      documents: documents ?? [],
      loading: tasks === undefined || notes === undefined || !settings.loaded,
      openTaskEditor,
      openReminder,
      closeTaskEditor,
      openQuickAdd,
      activeReminders,
      voice,
      update,
    }),
    [settings, tasks, reminders, notes, meetings, modules, tables, folders, documents, openTaskEditor, openReminder, closeTaskEditor, openQuickAdd, activeReminders, voice, update],
  );

  // A card or notification only knows an id, so what it belongs to decides which editor opens.
  const editing = editor?.taskId ? (rows || []).find((t) => t.id === editor.taskId) : null;
  // One of a renewal's reminders opens the renewal, a bill's the bill: its date is what there is to change.
  const renewal = editing?.renewal && (allNotes || []).find((n) => n.id === editing.renewal);
  const bill = editing?.bill && (allNotes || []).find((n) => n.id === editing.bill);
  const forReminder = editing ? isReminder(editing) : editor?.isReminder;

  return (
    <PlannerContext.Provider value={value}>
      {children}
      {editor && (editor.taskId === null || editing) &&
        (renewal ? (
          <RenewalDialog key={editor.key} item={renewal} onClose={closeTaskEditor} />
        ) : bill ? (
          <BillDialog key={editor.key} item={bill} onClose={closeTaskEditor} />
        ) : forReminder ? (
          <ReminderEditor key={editor.key} reminder={editing} start={editor.start} onClose={closeTaskEditor} />
        ) : (
          <TaskEditorModal key={editor.key} task={editing} defaults={editor.defaults} onClose={closeTaskEditor} />
        ))}
      {quickAdd && <QuickAddPalette mode={quickAdd} onModeChange={setQuickAdd} onClose={() => setQuickAdd(null)} />}
      <ReminderTray reminders={activeReminders} />
      {update.offer && update.latest && <UpdateDialog update={update} />}
      {shared && <ShareSheet shared={shared} onClose={clearShared} openTaskEditor={openTaskEditor} toast={toast} />}
    </PlannerContext.Provider>
  );
}

