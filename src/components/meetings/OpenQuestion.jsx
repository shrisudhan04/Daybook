import { useState } from 'react';
import { Check, Circle, PencilLine } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { updateQuestion } from '../../services/meetingService';
import { cx } from '../../utils/cx';
import { answerOf } from '../../utils/meetings';
import { trimFormatted } from '../../utils/questionFormat';
import { Button } from '../ui/Button';
import { QuestionText, QuestionTextEditor } from './QuestionText';
import { WaitingFor } from './WaitingFor';

/** Writes the answer without leaving the list. What you type is kept as a note until you mark it answered. */
function QuickAnswer({ meetingId, question: q, onAnswered, onClose }) {
  const toast = useToast();
  const [value, setValue] = useState(() => answerOf(q));
  const [save, flush] = useDebouncedCallback(({ text, format }) => {
    updateQuestion(meetingId, q.id, { answer: text, answerFormat: format, answered: false }).catch((err) => toast.error(err.message));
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
      <QuestionTextEditor
        answer
        autoFocus
        className="question__answer"
        value={value}
        placeholder="Answer or outcome"
        label={`Answer: ${q.text || 'Untitled question'}`}
        onChange={(next) => {
          setValue(next);
          save(next);
        }}
        onKey={(e) => {
          const submit = e.key === 'Enter' && (e.ctrlKey || e.metaKey);
          if (submit && value.text.trim()) answered();
          else if (e.key === 'Escape') close();
          return submit || e.key === 'Escape';
        }}
      />
      <div className="quick-answer__actions">
        <Button variant="primary" size="sm" icon={Check} disabled={!value.text.trim()} onClick={answered} title="Ctrl + Enter">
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
          {!writing && q.answer?.trim() && (
            <span className="open-card__answer">
              <QuestionText question={trimFormatted(answerOf(q))} />
            </span>
          )}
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
