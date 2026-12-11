import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ListTodo, StickyNote } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { createNote } from '../../services/noteService';
import { noteFromPlainText } from '../../utils/notes';
import { noteTextFromShared, taskFromShared } from '../../utils/homeScreen';

/** Text shared to Daybook from another app: save it as a task (in the full editor) or as a note. */
export function ShareSheet({ shared, onClose, openTaskEditor, toast }) {
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const preview = noteTextFromShared(shared);

  const asTask = () => {
    onClose();
    openTaskEditor(null, taskFromShared(shared));
  };

  const asNote = async () => {
    setSaving(true);
    try {
      const note = await createNote(noteFromPlainText(preview));
      onClose();
      navigate(`/notes?id=${note.id}`);
      toast.success('Saved to Notes.');
    } catch (err) {
      setSaving(false);
      toast.error(err.message);
    }
  };

  return (
    <Modal title="Add to Daybook" onRequestClose={onClose} size="sm" className="share-sheet">
      <blockquote className="share-sheet__preview">{preview}</blockquote>
      <div className="share-sheet__choices">
        <button type="button" className="share-choice" onClick={asTask} data-autofocus>
          <ListTodo size={22} aria-hidden="true" />
          <span className="share-choice__label">Task</span>
          <span className="share-choice__hint">Pick a date, time and reminder</span>
        </button>
        <button type="button" className="share-choice" onClick={asNote} disabled={saving}>
          <StickyNote size={22} aria-hidden="true" />
          <span className="share-choice__label">Note</span>
          <span className="share-choice__hint">Keep the text in Notes</span>
        </button>
      </div>
    </Modal>
  );
}
