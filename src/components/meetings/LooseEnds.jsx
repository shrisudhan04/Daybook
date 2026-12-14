import { useState } from 'react';
import { ListTodo, MessageCircleQuestion } from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { setTaskDone } from '../../services/taskService';
import { activeQuestions, isOpenQuestion, knownPeople, meetingPhase, meetingTitle } from '../../utils/meetings';
import { isOpen } from '../../utils/taskLogic';
import { formatDue } from '../../utils/date';
import { Button } from '../ui/Button';
import { TaskCheck } from '../ui/TaskCheck';
import { meetingTasks } from './ActionItems';
import { OpenQuestion } from './OpenQuestion';

const SHOWN = 5;

/** The first few of a list, with a button for the rest. */
function useShown(list) {
  const [all, setAll] = useState(false);
  const button = list.length > SHOWN && (
    <Button variant="ghost" size="sm" className="show-more" aria-expanded={all} onClick={() => setAll(!all)}>
      {all ? 'Show fewer' : `Show ${list.length - SHOWN} more`}
    </Button>
  );
  return [all ? list : list.slice(0, SHOWN), button];
}

/** What meetings left behind: action items not done yet, and questions nobody answered. */
export function LooseEnds({ meetings, onOpen }) {
  const { tasks, openTaskEditor } = usePlanner();
  const { now, todayKey } = useClock();
  const toast = useToast();

  // A task can be linked to several meetings; show it once.
  const linked = meetings.flatMap((m) => meetingTasks(m, tasks)).filter(isOpen);
  const todo = [...new Map(linked.map((t) => [t.id, t])).values()].sort((a, b) =>
    (a.dueDate || '9999').localeCompare(b.dueDate || '9999'),
  );
  const unanswered = meetings
    .filter((m) => meetingPhase(m, now) === 'done')
    .sort((a, b) => (b.meeting.date || '').localeCompare(a.meeting.date || ''))
    .flatMap((m) => activeQuestions(m).filter(isOpenQuestion).map((q) => ({ m, q })));

  const [todoShown, todoMore] = useShown(todo);
  const [unansweredShown, unansweredMore] = useShown(unanswered);
  const people = knownPeople(meetings);

  if (!todo.length && !unanswered.length) return null;
  return (
    <div className="loose-ends">
      {todo.length > 0 && (
        <section aria-labelledby="loose-todo">
          <h2 id="loose-todo" className="meeting-section__title">
            <ListTodo size={18} aria-hidden />
            Still to do
          </h2>
          <ul className="action-items">
            {todoShown.map((t) => (
              <li key={t.id} className="action-item">
                <TaskCheck
                  checked={false}
                  label={`Complete ${t.title}`}
                  onChange={() => setTaskDone(t.id, true).catch((err) => toast.error(err.message))}
                />
                <button type="button" className="action-item__title" onClick={() => openTaskEditor(t)}>
                  {t.title}
                </button>
                {t.dueDate && <span className="action-item__due">{formatDue(t, todayKey)}</span>}
              </li>
            ))}
          </ul>
          {todoMore}
        </section>
      )}
      {unanswered.length > 0 && (
        <section aria-labelledby="loose-questions">
          <h2 id="loose-questions" className="meeting-section__title">
            <MessageCircleQuestion size={18} aria-hidden />
            Still unanswered
          </h2>
          <ul className="open-group__list">
            {unansweredShown.map(({ m, q }) => (
              <OpenQuestion
                key={q.id}
                meeting={m}
                question={q}
                people={people}
                from={meetingTitle(m)}
                onOpen={() => onOpen(m.id, q.id)}
              />
            ))}
          </ul>
          {unansweredMore}
        </section>
      )}
    </div>
  );
}
