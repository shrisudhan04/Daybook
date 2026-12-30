import { useCallback } from 'react';
import { useToast } from '../context/ToastContext';
import { isLogged, logTables, logTask, unlogTask } from '../services/logService';

const OFFER_MS = 9000;

/**
 * Gives offer(task, message): says the task is completed, and offers to add it to your log when you have one. With
 * more than one log, the message after adding can move it to the next. `message` null says nothing without a log.
 */
export function useLogOffer() {
  const toast = useToast();
  return useCallback(
    async (task, message = null) => {
      const logs = await logTables().catch(() => []);
      if (!logs.length || logs.some((l) => isLogged(l.table, task.id))) {
        if (message) toast.success(message);
        return;
      }
      const add = async (at) => {
        try {
          const log = logs[at];
          const row = await logTask(task, log.id);
          const undo = () => unlogTask(log.id, row.id).catch((err) => toast.error(err.message));
          const next = (at + 1) % logs.length;
          toast.success(`Added to "${log.title}".`, {
            duration: OFFER_MS,
            action: { label: 'Undo', onClick: undo },
            other: logs.length > 1 ? { label: `Use "${logs[next].title}"`, onClick: () => undo().then(() => add(next)) } : undefined,
          });
        } catch (err) {
          toast.error(err.message);
        }
      };
      toast.success(message || `Completed "${task.title}".`, { duration: OFFER_MS, action: { label: `Add to "${logs[0].title}"`, onClick: () => add(0) } });
    },
    [toast],
  );
}
