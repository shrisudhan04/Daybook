import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CheckCircle2, Circle, CornerUpRight, GripVertical, ListTodo, Trash2 } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import {
  moveQuestion, questionToTask, removeQuestion, restoreQuestion, updateQuestion,
} from '../../services/meetingService';
import { isOpen } from '../../utils/taskLogic';
import { cx } from '../../utils/cx';
import { IconButton } from '../ui/Button';
import { WaitingFor } from './WaitingFor';

/**
 * One question and its answer. Typing saves itself after a pause; the field you
 * are typing in is never overwritten by a change arriving from another device.
 */
export function QuestionCard({ meetingId, question: q, index, count, carriedTo, onOpenMeeting, autoFocus, people, dragProps, onDragStart }) {
  const { tasks, openTaskEditor } = usePlanner();
  const toast = useToast();
  const [text, setText] = useState(q.text);
  const [answer, setAnswer] = useState(q.answer);
  const editing = useRef({ text: false, answer: false });
  const pending = useRef({});
  const cardRef = useRef(null);

  // Take edits from elsewhere (another device, the merge) unless that field is being typed in.
  useEffect(() => {
    if (!editing.current.text) setText(q.text);
  }, [q.text]);
  useEffect(() => {
    if (!editing.current.answer) setAnswer(q.answer);
  }, [q.answer]);

  useEffect(() => {
    if (autoFocus) cardRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [autoFocus]);

  const [scheduleSave, flush] = useDebouncedCallback(async () => {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;
    try {
      await updateQuestion(meetingId, q.id, patch);
    } catch (err) {
      toast.error(err.message);
    }
  }, 600);

  const queue = (patch) => {
    pending.current = { ...pending.current, ...patch };
    scheduleSave();
  };

  const run = (promise) => promise.catch((err) => toast.error(err.message));

  const toggleAnswered = () => {
    flush();
    run(updateQuestion(meetingId, q.id, { answered: !q.answered }));
  };

  const remove = () => {
    flush();
    run(
      removeQuestion(meetingId, q.id).then(() =>
        toast.push({
          message: 'Question removed.',
          action: { label: 'Undo', onClick: () => run(restoreQuestion(meetingId, q.id)) },
        }),
      ),
    );
  };

  const makeTask = () => {
    flush();
    run(
      questionToTask(meetingId, q.id).then((task) =>
        toast.push({ message: 'Follow-up task added.', action: { label: 'Open', onClick: () => openTaskEditor(task) } }),
      ),
    );
  };

  const task = q.taskId ? tasks.find((t) => t.id === q.taskId) : null;
  const state = q.answered ? 'answered' : q.carriedTo ? 'carried' : 'open';

  return (
    <li
      ref={cardRef}
      className={cx('question', `question--${state}`, autoFocus && 'is-highlighted', dragProps.className)}
      style={dragProps.style}
    >
      <button
        type="button"
        className="question__status"
        onClick={toggleAnswered}
        aria-pressed={q.answered}
        aria-label={q.answered ? 'Answered. Mark as open' : 'Open. Mark as answered'}
        title={q.answered ? 'Answered: click to reopen' : 'Mark as answered'}
      >
        {q.answered ? <CheckCircle2 size={20} aria-hidden /> : <Circle size={20} aria-hidden />}
      </button>

      <div className="question__body">
        <label className="sr-only" htmlFor={`q-${q.id}`}>
          Question {index + 1}
        </label>
        <textarea
          id={`q-${q.id}`}
          className="question__text"
          value={text}
          rows={1}
          placeholder="Question"
          onFocus={() => (editing.current.text = true)}
          onBlur={() => {
            editing.current.text = false;
            flush();
          }}
          onChange={(e) => {
            setText(e.target.value);
            queue({ text: e.target.value });
          }}
        />
        <label className="sr-only" htmlFor={`a-${q.id}`}>
          Answer to question {index + 1}
        </label>
        <textarea
          id={`a-${q.id}`}
          className="question__answer"
          value={answer}
          rows={1}
          placeholder="Answer or outcome"
          onFocus={() => (editing.current.answer = true)}
          onBlur={() => {
            editing.current.answer = false;
            flush();
          }}
          onChange={(e) => {
            setAnswer(e.target.value);
            queue({ answer: e.target.value });
          }}
        />

        {(carriedTo || q.carriedTo || task || state === 'open') && (
          <div className="question__links">
            {q.carriedTo && !q.answered && (
              <button
                type="button"
                className="link-chip-btn"
                onClick={() => carriedTo && onOpenMeeting(carriedTo.id)}
                disabled={!carriedTo}
              >
                <CornerUpRight size={12} aria-hidden />
                {carriedTo ? `Moved to ${carriedTo.label}` : 'Moved to a meeting that was deleted'}
              </button>
            )}
            {task && (
              <button type="button" className={cx('link-chip-btn', !isOpen(task) && 'is-done')} onClick={() => openTaskEditor(task)}>
                <ListTodo size={12} aria-hidden />
                {isOpen(task) ? 'Task' : 'Task done'}: {task.title}
              </button>
            )}
            {state === 'open' && <WaitingFor meetingId={meetingId} question={q} people={people} />}
          </div>
        )}
      </div>

      <div className="question__actions">
        {count > 1 && (
          // The arrows do the same from the keyboard.
          <span className="question__grip" title="Drag to reorder" aria-hidden onPointerDown={onDragStart}>
            <GripVertical size={16} />
          </span>
        )}
        <IconButton icon={ArrowUp} size={14} label="Move up" disabled={index === 0} onClick={() => run(moveQuestion(meetingId, q.id, -1))} />
        <IconButton
          icon={ArrowDown}
          size={14}
          label="Move down"
          disabled={index === count - 1}
          onClick={() => run(moveQuestion(meetingId, q.id, 1))}
        />
        {!task && <IconButton icon={ListTodo} size={14} label="Make a follow-up task" onClick={makeTask} />}
        <IconButton icon={Trash2} size={14} label="Remove question" tone="danger" onClick={remove} />
      </div>
    </li>
  );
}
