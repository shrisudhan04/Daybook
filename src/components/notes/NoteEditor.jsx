import { useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, ListTodo, Loader, Pin, PinOff, Trash2, X } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { linkNoteToTask, restoreNote, softDeleteNote, togglePin, unlinkNoteFromTask, updateNote } from '../../services/noteService';
import { formatMoment } from '../../utils/date';
import { isOpen } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { RichTextEditor } from './RichTextEditor';
import { TagInput } from './TagInput';
import { IconButton } from '../ui/Button';

const STATUS = {
  saved: { icon: Check, text: 'Saved' },
  unsaved: { icon: Loader, text: 'Saving' },
  saving: { icon: Loader, text: 'Saving' },
  error: { icon: CircleAlert, text: "Couldn't save" },
};

/** Edits one note. Text saves itself 600 ms after you stop typing, and before you switch notes. */
export function NoteEditor({ note, allTags, onClose }) {
  const { settings, tasks, openTaskEditor } = usePlanner();
  const { todayKey } = useClock();
  const toast = useToast();
  const [title, setTitle] = useState(note.title);
  const [status, setStatus] = useState('saved');
  const [error, setError] = useState('');
  const pending = useRef({});

  const [scheduleSave, flush] = useDebouncedCallback(async () => {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;
    setStatus('saving');
    try {
      await updateNote(note.id, patch);
      setStatus('saved');
      setError('');
    } catch (err) {
      setStatus('error');
      setError(err.message);
      pending.current = { ...patch, ...pending.current };
    }
  }, 600);

  const queue = (patch) => {
    pending.current = { ...pending.current, ...patch };
    setStatus('unsaved');
    scheduleSave();
  };

  const saveNow = async (patch) => {
    try {
      await updateNote(note.id, patch);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async () => {
    flush();
    try {
      await softDeleteNote(note.id);
      onClose();
      toast.push({
        message: `"${note.title || 'Untitled note'}" moved to trash.`,
        action: { label: 'Undo', onClick: () => restoreNote(note.id).catch((e) => toast.error(e.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const linked = tasks.filter((t) => note.linkedTaskIds.includes(t.id));
  const linkable = tasks
    .filter((t) => !note.linkedTaskIds.includes(t.id))
    .sort((a, b) => Number(isOpen(b)) - Number(isOpen(a)) || b.createdAt.localeCompare(a.createdAt))
    .slice(0, 100);

  const s = STATUS[status];

  return (
    <article className="note-editor" aria-label="Note editor">
      <div className="note-editor__bar">
        <IconButton icon={ArrowLeft} label="Back to notes" className="mobile-only" onClick={() => { flush(); onClose(); }} />
        <span className={cx('save-status', `save-status--${status}`)} role="status" title={error || undefined}>
          <s.icon size={14} aria-hidden />
          {s.text}
          {status === 'error' && error ? `: ${error}` : ''}
        </span>
        <span className="note-editor__bar-actions">
          <IconButton
            icon={note.pinned ? PinOff : Pin}
            label={note.pinned ? 'Unpin note' : 'Pin note'}
            active={note.pinned}
            onClick={() => togglePin(note.id).catch((e) => toast.error(e.message))}
          />
          <IconButton icon={Trash2} label="Delete note" tone="danger" onClick={remove} />
        </span>
      </div>

      <input
        className="note-editor__title"
        value={title}
        onChange={(e) => {
          setTitle(e.target.value);
          queue({ title: e.target.value });
        }}
        onBlur={flush}
        placeholder="Untitled note"
        aria-label="Note title"
        maxLength={200}
      />

      <div className="note-editor__meta">
        <select
          className="input input--sm"
          value={note.category || ''}
          onChange={(e) => saveNow({ category: e.target.value || null })}
          aria-label="Note category"
        >
          <option value="">No category</option>
          {settings.categories.map((c) => (
            <option key={c.name} value={c.name}>
              {c.name}
            </option>
          ))}
        </select>
        <TagInput tags={note.tags} suggestions={allTags} onChange={(tags) => saveNow({ tags })} />
      </div>

      <div className="note-editor__links">
        <span className="note-editor__links-label">
          <ListTodo size={14} aria-hidden />
          Linked tasks
        </span>
        {linked.map((t) => (
          <span key={t.id} className={cx('link-chip', !isOpen(t) && 'is-done')}>
            <button type="button" onClick={() => { flush(); openTaskEditor(t); }}>
              {t.title}
            </button>
            <button type="button" aria-label={`Unlink task ${t.title}`} onClick={() => unlinkNoteFromTask(note.id, t.id)}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        {linkable.length > 0 && (
          <select
            className="input input--sm link-select"
            value=""
            aria-label="Link a task to this note"
            onChange={(e) => e.target.value && linkNoteToTask(note.id, e.target.value).catch((er) => toast.error(er.message))}
          >
            <option value="">Link a task</option>
            {linkable.map((t) => (
              <option key={t.id} value={t.id}>
                {isOpen(t) ? '' : 'Done: '}
                {t.title}
              </option>
            ))}
          </select>
        )}
      </div>

      <RichTextEditor content={note.content} onChange={(content, contentText) => queue({ content, contentText })} />

      <p className="note-editor__footer">
        Created {formatMoment(new Date(note.createdAt), todayKey)}. Last edited {formatMoment(new Date(note.updatedAt), todayKey)}.
      </p>
    </article>
  );
}
