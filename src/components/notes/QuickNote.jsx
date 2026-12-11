import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useToast } from '../../context/ToastContext';
import { createNote } from '../../services/noteService';
import { noteFromPlainText } from '../../utils/notes';
import { Button } from '../ui/Button';

/** Plain-text capture. First line becomes the title; "- " lines become bullets, "[ ] " lines a checklist. */
export function QuickNote({ autoFocus = false, onSaved, rows = 4 }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const navigate = useNavigate();

  async function save(e) {
    e?.preventDefault();
    if (busy) return;
    if (!text.trim()) {
      setError('Write something first.');
      return;
    }
    setBusy(true);
    try {
      const note = await createNote(noteFromPlainText(text));
      setText('');
      setError('');
      toast.success('Note saved.', { action: { label: 'Open', onClick: () => navigate(`/notes?id=${note.id}`) } });
      onSaved?.(note);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="quick-note" onSubmit={save} noValidate>
      <textarea
        className="input quick-note__input"
        rows={rows}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          if (error) setError('');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) save(e);
        }}
        placeholder={'Jot it down. The first line becomes the title.\n- bullet\n[ ] checklist item'}
        aria-label="Quick note"
        aria-invalid={!!error}
        autoFocus={autoFocus}
        data-autofocus={autoFocus || undefined}
      />
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      <div className="quick-note__footer">
        <span className="hint">Ctrl + Enter to save</span>
        <Button type="submit" variant="primary" size="sm" disabled={busy}>
          Save note
        </Button>
      </div>
    </form>
  );
}
