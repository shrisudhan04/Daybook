import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { formatMoment } from '../../utils/date';
import { Button, IconButton } from '../ui/Button';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';

/** What was noted on a cell, oldest first. */
export function CommentList({ comments, onRemove }) {
  const { todayKey } = useClock();
  return (
    <ul className="cell-comments">
      {comments.map((c) => (
        <li key={c.id}>
          <div className="cell-comments__top">
            {c.by && <b>{c.by}</b>}
            <time dateTime={c.at}>{formatMoment(new Date(c.at), todayKey)}</time>
            {onRemove && <IconButton icon={Trash2} size={15} label="Delete comment" onClick={() => onRemove(c)} />}
          </div>
          <p>{c.text}</p>
        </li>
      ))}
    </ul>
  );
}

/** The comments of one cell, with a new one to add. */
export function CommentDialog({ name, comments, onAdd, onRemove, onClose }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const add = async () => {
    if (!text.trim() || saving) return;
    setSaving(true);
    await onAdd(text.trim());
    onClose();
  };
  return (
    <Modal
      title={`Comments on ${name}`}
      onRequestClose={onClose}
      footer={
        <>
          <Button variant="close" onClick={onClose}>Close</Button>
          <Button variant="primary" disabled={!text.trim() || saving} onClick={add}>
            Add comment
          </Button>
        </>
      }
    >
      {comments.length > 0 && <CommentList comments={comments} onRemove={onRemove} />}
      <Field label={comments.length ? 'New comment' : 'Comment'} hint="The cell's own text stays as it is. Comments stay in Onedesk: they don't go to Excel.">
        <textarea
          className="input"
          data-autofocus
          rows={3}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) add();
          }}
        />
      </Field>
    </Modal>
  );
}
