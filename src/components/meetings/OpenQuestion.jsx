import { Circle } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { updateQuestion } from '../../services/meetingService';
import { cx } from '../../utils/cx';

/**
 * An open question in a list, looking like its card in the meeting: line breaks kept, and any
 * answer so far below it. The circle marks it answered; the rest opens it in its meeting.
 */
export function OpenQuestion({ meetingId, question: q, from, selected, onOpen }) {
  const toast = useToast();
  const set = (answered) => updateQuestion(meetingId, q.id, { answered }).catch((err) => toast.error(err.message));
  const markAnswered = async () => {
    if (await set(true)) {
      toast.push({ message: 'Marked as answered.', action: { label: 'Undo', onClick: () => set(false) } });
    }
  };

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
      <button type="button" className="open-card__body" onClick={onOpen}>
        <span className="open-card__text">{q.text.trim() || 'Untitled question'}</span>
        {q.answer?.trim() && <span className="open-card__answer">{q.answer.trim()}</span>}
        {from && <span className="open-card__from">{from}</span>}
      </button>
    </li>
  );
}
