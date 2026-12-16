import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Check, CircleAlert, ListTodo, Loader, Maximize2, Minimize2, PenLine, Pin, PinOff, Trash2, X } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { createNote, discardIfEmpty, linkNoteToTask, restoreNote, softDeleteNote, togglePin, unlinkNoteFromTask, updateNote } from '../../services/noteService';
import { formatMoment } from '../../utils/date';
import { isEmptyNote } from '../../utils/notes';
import { isOpen } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { RichTextEditor } from './RichTextEditor';
import { TagInput } from './TagInput';
import { IconButton } from '../ui/Button';
import { Select } from '../ui/Select';

const STATUS = {
  empty: { icon: PenLine, text: 'New note' },
  saved: { icon: Check, text: 'Saved' },
  unsaved: { icon: Loader, text: 'Saving' },
  saving: { icon: Loader, text: 'Saving' },
  error: { icon: CircleAlert, text: "Couldn't save" },
};

const onComputer = () => window.matchMedia('(pointer: fine)').matches;

/**
 * Edits one note. Text saves itself 600 ms after you stop typing, and before you switch notes.
 * A new note (isNew) is saved once it has a title or text, and goes away again if it is left empty.
 */
export function NoteEditor({ note: given, isNew, allTags, onClose, full = false, onFull }) {
  const { settings, tasks, openTaskEditor } = usePlanner();
  const { todayKey } = useClock();
  const toast = useToast();
  const [details, setDetails] = useState({}); // a new note's category, tags and so on, until it is saved
  const note = isNew ? { ...given, ...details } : given;
  const [title, setTitle] = useState(note.title);
  const [status, setStatus] = useState(isNew ? 'empty' : 'saved');
  const [error, setError] = useState('');
  const pending = useRef({});
  const startedHere = useRef(isNew);
  const unsaved = useRef(isNew);

  const [scheduleSave, flush] = useDebouncedCallback(async () => {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;
    const first = unsaved.current;
    if (first && isEmptyNote(patch)) {
      pending.current = patch;
      setStatus('empty');
      return;
    }
    setStatus('saving');
    try {
      unsaved.current = false; // what is typed while this saves is a change to the note
      await (first ? createNote({ ...note, ...patch }) : updateNote(note.id, patch));
      setStatus('saved');
      setError('');
    } catch (err) {
      unsaved.current = first;
      setStatus('error');
      setError(err.message);
      pending.current = { ...patch, ...pending.current };
    }
  }, 600);

  // Runs after the last save on the way out (useDebouncedCallback above).
  useEffect(
    () => () => {
      if (startedHere.current && !unsaved.current) discardIfEmpty(given.id).catch(() => {});
    },
    [given.id],
  );

  const queue = (patch) => {
    pending.current = { ...pending.current, ...patch };
    setStatus('unsaved');
    scheduleSave();
  };

  const saveNow = async (patch) => {
    if (unsaved.current) {
      setDetails((d) => ({ ...d, ...patch }));
      return;
    }
    try {
      await updateNote(note.id, patch);
    } catch (err) {
      toast.error(err.message);
    }
  };

  const pin = () => (unsaved.current ? saveNow({ pinned: !note.pinned }) : togglePin(note.id).catch((e) => toast.error(e.message)));
  const link = (id) =>
    unsaved.current ? saveNow({ linkedTaskIds: [...note.linkedTaskIds, id] }) : linkNoteToTask(note.id, id).catch((e) => toast.error(e.message));
  const unlink = (id) =>
    unsaved.current ? saveNow({ linkedTaskIds: note.linkedTaskIds.filter((t) => t !== id) }) : unlinkNoteFromTask(note.id, id);

  const remove = async () => {
    if (unsaved.current && isEmptyNote(pending.current)) {
      onClose();
      return;
    }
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
    // Esc leaves the note's text, so the menu keys work again.
    <article className="note-editor" aria-label="Note editor" onKeyDown={(e) => e.key === 'Escape' && !e.defaultPrevented && e.target.blur()}>
      <div className="note-editor__bar">
        <IconButton icon={ArrowLeft} label="Back to notes" className="mobile-only" onClick={() => { flush(); onClose(); }} />
        <span className={cx('save-status', `save-status--${status}`)} role="status" title={error || undefined}>
          <s.icon size={14} aria-hidden />
          {s.text}
          {status === 'error' && error ? `: ${error}` : ''}
        </span>
        <span className="note-editor__bar-actions">
          {onFull && <IconButton tip icon={full ? Minimize2 : Maximize2} label={full ? 'Leave full screen (Esc)' : 'Full screen'} onClick={() => onFull(!full)} />}
          <IconButton
            icon={note.pinned ? PinOff : Pin}
            label={note.pinned ? 'Unpin note' : 'Pin note'}
            active={note.pinned}
            onClick={pin}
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
        autoFocus={isNew && onComputer()}
        placeholder="Untitled note"
        aria-label="Note title"
        maxLength={200}
      />

      <div className="note-editor__meta">
        <Select
          className="input--sm"
          value={note.category || ''}
          onChange={(category) => saveNow({ category: category || null })}
          aria-label="Note category"
          options={[{ value: '', label: 'No category' }, ...settings.categories.map((c) => ({ value: c.name, label: c.name }))]}
        />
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
            <button type="button" aria-label={`Unlink task ${t.title}`} onClick={() => unlink(t.id)}>
              <X size={12} aria-hidden />
            </button>
          </span>
        ))}
        {linkable.length > 0 && (
          <Select
            className="input--sm link-select"
            value={null}
            placeholder="Link a task"
            aria-label="Link a task to this note"
            onChange={link}
            options={linkable.map((t) => ({ value: t.id, label: `${isOpen(t) ? '' : 'Done: '}${t.title}` }))}
          />
        )}
      </div>

      <RichTextEditor content={note.content} onChange={(content, contentText) => queue({ content, contentText })} />

      {note.createdAt && (
        <p className="note-editor__footer">
          Created {formatMoment(new Date(note.createdAt), todayKey)}. Last edited {formatMoment(new Date(note.updatedAt), todayKey)}.
        </p>
      )}
    </article>
  );
}
