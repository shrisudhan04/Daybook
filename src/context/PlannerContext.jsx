import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../db/database';
import { useClock } from './ClockContext';
import { useToast } from './ToastContext';
import { useSettings } from '../hooks/useSettings';
import { useTheme } from '../hooks/useTheme';
import { useShortcuts } from '../hooks/useShortcuts';
import { useReminderEngine } from '../hooks/useReminderEngine';
import { useVoiceAssistant } from '../hooks/useVoiceAssistant';
import { useAlertScheduler } from '../hooks/useAlertScheduler';
import { useHomeScreen } from '../hooks/useHomeScreen';
import { useOpenOnNewNote } from '../hooks/useOpenOnNewNote';
import { useBackButton } from '../hooks/useBackButton';
import { useAppUpdate } from '../hooks/useAppUpdate';
import { rolloverTasks } from '../services/taskService';
import { updateSettings } from '../services/settingsService';
import { plural } from '../utils/cx';
import { MENU_SHORTCUTS, menuKeys } from '../utils/shortcuts';
import { TaskEditorModal } from '../components/tasks/TaskEditorModal';
import { QuickAddPalette } from '../components/tasks/QuickAddPalette';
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
  const tasks = useLiveQuery(() => db.tasks.filter((t) => !t.deletedAt).toArray(), []);
  const allNotes = useLiveQuery(() => db.notes.filter((n) => !n.deletedAt).toArray(), []);
  // Meetings, modules and their tables are stored as notes but shown on their own pages.
  const [notes, meetings, modules, tables] = useMemo(
    () => (allNotes ? [undefined, 'meeting', 'module', 'table'].map((kind) => allNotes.filter((n) => (n.kind || undefined) === kind)) : []),
    [allNotes],
  );
  const { todayKey } = useClock();
  const toast = useToast();
  const navigate = useNavigate();

  const [editor, setEditor] = useState(null); // { taskId, defaults }
  const [quickAdd, setQuickAdd] = useState(null); // 'task' | 'note'

  useTheme(settings.theme);
  useBackButton();
  useOpenOnNewNote();
  const update = useAppUpdate();

  useEffect(() => {
    startSync().catch((err) => toast.error(`Couldn't start sync: ${err.message}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  const openTaskEditor = useCallback((taskOrId = null, defaults = {}) => {
    const taskId = typeof taskOrId === 'string' ? taskOrId : taskOrId?.id ?? null;
    setQuickAdd(null);
    setEditor({ taskId, defaults, key: Date.now() });
  }, []);
  const closeTaskEditor = useCallback(() => setEditor(null), []);
  const openQuickAdd = useCallback((mode = 'task') => setQuickAdd(mode), []);

  const activeReminders = useReminderEngine(tasks, settings, { onOpenTask: openTaskEditor, toast });
  const voice = useVoiceAssistant(tasks, settings, todayKey, toast);
  useAlertScheduler(tasks, settings, { onOpenTask: openTaskEditor, toast });
  // The widget's + starts fresh: whatever editor was left open closes first.
  const quickAddFromWidget = useCallback(() => {
    setEditor(null);
    setQuickAdd('task');
  }, []);
  const [shared, clearShared] = useHomeScreen(tasks, settings, todayKey, { openQuickAdd: quickAddFromWidget, toast });

  const keys = menuKeys(settings.shortcuts);
  useShortcuts({
    ...Object.fromEntries(MENU_SHORTCUTS.filter((s) => keys[s.id]).map(({ id, to }) => [keys[id], () => (to ? navigate(to) : setQuickAdd(id))])),
    'mod+k': () => setQuickAdd((m) => m || 'task'),
  });

  const value = useMemo(
    () => ({
      settings,
      tasks: tasks ?? [],
      notes: notes ?? [],
      meetings: meetings ?? [],
      modules: modules ?? [],
      tables: tables ?? [],
      loading: tasks === undefined || notes === undefined || !settings.loaded,
      openTaskEditor,
      closeTaskEditor,
      openQuickAdd,
      activeReminders,
      voice,
      update,
    }),
    [settings, tasks, notes, meetings, modules, tables, openTaskEditor, closeTaskEditor, openQuickAdd, activeReminders, voice, update],
  );

  const editingTask = editor?.taskId ? (tasks || []).find((t) => t.id === editor.taskId) : null;

  return (
    <PlannerContext.Provider value={value}>
      {children}
      {editor && (editor.taskId === null || editingTask) && (
        <TaskEditorModal key={editor.key} task={editingTask} defaults={editor.defaults} onClose={closeTaskEditor} />
      )}
      {quickAdd && <QuickAddPalette mode={quickAdd} onModeChange={setQuickAdd} onClose={() => setQuickAdd(null)} />}
      <ReminderTray reminders={activeReminders} />
      {update.offer && update.latest && <UpdateDialog update={update} />}
      {shared && <ShareSheet shared={shared} onClose={clearShared} openTaskEditor={openTaskEditor} toast={toast} />}
    </PlannerContext.Provider>
  );
}

