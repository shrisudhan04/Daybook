import { ListTodo, StickyNote } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { Segmented } from '../ui/Segmented';
import { QuickAddTask } from './QuickAddTask';
import { QuickNote } from '../notes/QuickNote';

/** The global capture box, opened from anywhere with T (task), N (note) or Ctrl/Cmd + K. */
export function QuickAddPalette({ mode, onModeChange, onClose }) {
  return (
    <Modal title="Quick add" onRequestClose={onClose} size="md" className="palette">
      <div className="palette__mode">
        <Segmented
          label="What to add"
          value={mode}
          onChange={onModeChange}
          options={[
            { value: 'task', label: 'Task', icon: ListTodo },
            { value: 'note', label: 'Note', icon: StickyNote },
          ]}
        />
      </div>
      {mode === 'task' ? (
        <>
          <QuickAddTask key="task" autoFocus large onAdded={onClose} />
          <dl className="palette__help">
            <div><dt>Dates</dt><dd>today, tomorrow, friday, on tue, 2026-12-24</dd></div>
            <div><dt>Times</dt><dd>3pm, 9:30am, at 17:00</dd></div>
            <div><dt>Priority</dt><dd>!high, !medium, !low</dd></div>
            <div><dt>Category</dt><dd>#work, #personal</dd></div>
            <div><dt>Repeat</dt><dd>daily, weekly, monthly, yearly</dd></div>
          </dl>
        </>
      ) : (
        <QuickNote key="note" autoFocus rows={6} onSaved={onClose} />
      )}
    </Modal>
  );
}
