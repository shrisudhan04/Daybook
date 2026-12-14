import { useState } from 'react';
import { Check, Circle, PencilLine } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { ANSWER_MAX, updateQuestion } from '../../services/meetingService';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { QuestionText } from './QuestionText';
import { WaitingFor } from './WaitingFor';

/** Writes the answer without leaving the list. What you type is kept as a note until you mark it answered. */
function QuickAnswer({ meetingId, question: q, onAnswered, onClose }) {
  const toast = useToast();
  const [value, setValue] = useState(q.answer || '');
  const [save, flush] = useDebouncedCallback((answer) => {
    updateQuestion(meetingId, q.id, { answer, answered: false }).catch((err) => toast.error(err.message));
  }, 500);

  const close = () => {
    flush();
    onClose();
  };
  const answered = () => {
    flush();
    onAnswered();
  };

  return (
    <div className="quick-answer">
      <textarea
        className="question__answer"
        rows={2}
        value={value}
        autoFocus
        maxLength={ANSWER_MAX}
        placeholder="Answer or outcome"
        aria-label={`Answer: ${q.text || 'Untitled question'}`}
        onChange={(e) => {
          setValue(e.target.value);
          save(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && value.trim()) {
            e.preventDefault();
            answered();
          } else if (e.key === 'Escape') {
            close();
          }
        }}
      />
      <div className="quick-answer__actions">
        <Button variant="primary" size="sm" icon={Check} disabled={!value.trim()} onClick={answered} title="Ctrl + Enter">
          Mark answered
        </Button>
        <Button size="sm" onClick={close}>
          Keep open
        </Button>
      </div>
    </div>
  );
}

/**
 * An open question in a list, looking like its card in the meeting: line breaks kept, and any
 * answer so far below it. The circle marks it answered; the text opens it in its meeting.
 */
export function OpenQuestion({ meeting, question: q, people, from, selected, onOpen }) {
  const toast = useToast();
  const [writing, setWriting] = useState(false);
  const meetingId = meeting.id;
  const set = (answered) => updateQuestion(meetingId, q.id, { answered }).catch((err) => toast.error(err.message));
  const markAnswered = async () => {
    if (await set(true)) {
      toast.push({ message: 'Marked as answered.', action: { label: 'Undo', onClick: () => set(false) } });
    }
  };
  const suggested = [...new Set([...(meeting.meeting?.attendees || []), ...people])];

  return (
    <li className={cx('question question--open open-card', selected && 'is-highlighted')}>
      <button
        type="button"
        className="question__status"
        onClick={markAnswered}
        aria-label={`Mark as answered: ${q.text || 'Untitled question'}`}
        title="Mark as answered"
      >
        <Circle size={20} aria-hidden />
      </button>
      <div className="open-card__main">
        <button type="button" className="open-card__body" onClick={onOpen}>
          <span className="open-card__text">
            <QuestionText question={q} />
          </span>
          {!writing && q.answer?.trim() && <span className="open-card__answer">{q.answer.trim()}</span>}
          {from && <span className="open-card__from">{from}</span>}
        </button>
        {writing && <QuickAnswer meetingId={meetingId} question={q} onAnswered={markAnswered} onClose={() => setWriting(false)} />}
        <div className="question__links">
          {!writing && (
            <button type="button" className="link-chip-btn" onClick={() => setWriting(true)}>
              <PencilLine size={12} aria-hidden />
              {q.answer?.trim() ? 'Edit answer' : 'Answer'}
            </button>
          )}
          <WaitingFor meetingId={meetingId} question={q} people={suggested} />
        </div>
      </div>
    </li>
  );
}
