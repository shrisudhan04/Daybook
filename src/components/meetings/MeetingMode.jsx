import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CalendarPlus, Check, Copy, Flag, Minimize2, Plus, RotateCcw } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { addQuestion, endMeeting, startMeeting, updateQuestion } from '../../services/meetingService';
import { activeQuestions, durationLabel, meetingDuration, meetingTitle, minutesTaken, questionCounts } from '../../utils/meetings';
import { cx, plural } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';
import { usePlanner } from '../../context/plannerContextObject';
import { ActionItems, meetingTasks } from './ActionItems';
import { AvatarStack } from './People';
import { QuestionText, QuestionTextEditor } from './QuestionText';

const NO_TEXT = { text: '', format: null };

const pad = (n) => String(n).padStart(2, '0');

/** Time since the meeting started, against how long it was planned to take. */
function MeetingTimer({ startedAt, minutes }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const seconds = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
  const left = minutes - Math.floor(seconds / 60);
  const over = left <= 0;
  const h = Math.floor(seconds / 3600);
  const clock = `${h ? `${h}:` : ''}${h ? pad(Math.floor(seconds / 60) % 60) : Math.floor(seconds / 60)}:${pad(seconds % 60)}`;
  return (
    <div className={cx('meeting-timer', over && 'is-over', !over && left <= 5 && 'is-ending')}>
      <Ring value={seconds / (minutes * 60)} size={40} />
      <span>
        <strong role="timer">{clock}</strong>
        <small>{over ? `${durationLabel(Math.floor(seconds / 60) - minutes)} over` : `${durationLabel(left)} left`}</small>
      </span>
    </div>
  );
}

export function Ring({ value, size = 40, stroke = 4, children }) {
  const r = (size - stroke) / 2;
  const length = 2 * Math.PI * r;
  return (
    <span className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} className="ring__track" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          strokeWidth={stroke}
          className="ring__value"
          strokeDasharray={length}
          strokeDashoffset={length * (1 - Math.min(1, Math.max(0, value)))}
        />
      </svg>
      {children && <span className="ring__label">{children}</span>}
    </span>
  );
}

/** One question, large, with its answer. Saves itself while typing, like the editor. */
function FocusQuestion({ meetingId, question: q }) {
  const toast = useToast();
  const [answer, setAnswer] = useState(q.answer);
  const typing = useRef(false);
  useEffect(() => {
    if (!typing.current) setAnswer(q.answer);
  }, [q.answer]);
  const [save, flush] = useDebouncedCallback((value) => {
    updateQuestion(meetingId, q.id, { answer: value }).catch((err) => toast.error(err.message));
  }, 500);

  return (
    <>
      <p className="focus-question__text" id={`focus-${q.id}`}>
        <QuestionText question={q} />
      </p>
      <textarea
        className="input focus-question__answer"
        rows={4}
        value={answer}
        placeholder="Write the answer"
        aria-labelledby={`focus-${q.id}`}
        onFocus={() => (typing.current = true)}
        onBlur={() => {
          typing.current = false;
          flush();
        }}
        onChange={(e) => {
          setAnswer(e.target.value);
          save(e.target.value);
        }}
      />
    </>
  );
}

const CONFETTI = Array.from({ length: 16 }, (_, i) => i);

export const Confetti = () => (
  <span className="confetti" aria-hidden>
    {CONFETTI.map((i) => (
      <i key={i} style={{ '--i': i, '--c': `var(--cat-${(i % 8) + 1})` }} />
    ))}
  </span>
);

function WrapUp({ meeting: m, onCopy, onFollowUp, onResume, onClose }) {
  const { tasks } = usePlanner();
  const counts = questionCounts(m);
  const taken = minutesTaken(m);
  const actions = meetingTasks(m, tasks).length;
  const asked = counts.answered + counts.open; // not the ones moved to a later meeting
  const all = asked > 0 && !counts.open;
  return (
    <div className="wrap-up">
      {all && <Confetti />}
      {asked > 0 ? (
        <Ring value={counts.answered / asked} size={128} stroke={10}>
          {counts.answered}/{asked}
        </Ring>
      ) : (
        <Ring value={1} size={128} stroke={10}>
          <Check size={40} aria-hidden />
        </Ring>
      )}
      <h2>{all ? 'Every question answered' : counts.open ? `${plural(counts.open, 'question')} still open` : 'Meeting finished'}</h2>
      <p>
        {[taken && `Took ${durationLabel(taken)}`, actions > 0 && plural(actions, 'action item')].filter(Boolean).join(' · ')}
      </p>
      <div className="wrap-up__actions">
        {counts.open > 0 && (
          <Button variant="primary" icon={CalendarPlus} onClick={onFollowUp}>
            Plan a follow-up
          </Button>
        )}
        <Button icon={Copy} onClick={onCopy}>
          Copy summary
        </Button>
        <Button variant={counts.open ? 'secondary' : 'primary'} icon={Check} onClick={onClose}>
          Done
        </Button>
      </div>
      <Button variant="ghost" size="sm" icon={RotateCcw} onClick={onResume}>
        Not finished? Carry on
      </Button>
    </div>
  );
}

/**
 * The meeting, full screen: a clock, one question at a time, action items and
 * minutes beside it, and a short wrap-up when it ends. Leaving keeps it running.
 */
export function MeetingMode({ meeting: m, minutes, onCopy, onFollowUp, onClose }) {
  const toast = useToast();
  const questions = activeQuestions(m).filter((q) => q.answered || !q.carriedTo);
  const firstOpen = questions.findIndex((q) => !q.answered);
  const [step, setStep] = useState(firstOpen < 0 ? questions.length : firstOpen);
  const [extra, setExtra] = useState(NO_TEXT);
  const extraRef = useRef(null);
  const { startedAt, endedAt } = m.meeting;
  const run = (promise) => promise.catch((err) => toast.error(err.message));

  useEffect(() => {
    if (!startedAt) run(startMeeting(m.id));
    // Once, when the meeting opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const index = Math.min(step, questions.length);
  const q = questions[index];
  const counts = questionCounts(m);

  const addExtra = async (e) => {
    e?.preventDefault();
    if (!extra.text.trim()) return;
    try {
      await addQuestion(m.id, extra.text, extra.format);
      setExtra(NO_TEXT);
      extraRef.current?.clear(); // the new question takes this step's place
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <Modal title={meetingTitle(m)} hideHeader className="meeting-mode" onRequestClose={onClose}>
      <header className="meeting-mode__bar">
        {startedAt && !endedAt && <MeetingTimer startedAt={startedAt} minutes={meetingDuration(m)} />}
        <div className="meeting-mode__name">
          <strong>{meetingTitle(m)}</strong>
          <AvatarStack names={m.meeting.attendees} max={5} />
        </div>
        <IconButton icon={Minimize2} label={endedAt ? 'Close' : 'Leave this view (the meeting keeps running)'} onClick={onClose} />
        {!endedAt && (
          <Button icon={Flag} onClick={() => run(endMeeting(m.id))}>
            End meeting
          </Button>
        )}
      </header>

      {endedAt ? (
        <WrapUp meeting={m} onCopy={onCopy} onFollowUp={onFollowUp} onClose={onClose} onResume={() => run(startMeeting(m.id))} />
      ) : (
        <div className="meeting-mode__body">
          <section className="focus-question" aria-label="Questions">
            {questions.length > 0 && (
              <nav className="steps" aria-label="Go to a question">
                {questions.map((x, i) => (
                  <button
                    key={x.id}
                    type="button"
                    className={cx('step', x.answered && 'is-answered', i === index && 'is-current')}
                    aria-current={i === index ? 'step' : undefined}
                    aria-label={`Question ${i + 1}: ${x.text}${x.answered ? ' (answered)' : ''}`}
                    title={x.text}
                    onClick={() => setStep(i)}
                  >
                    {x.answered ? <Check size={13} strokeWidth={3} aria-hidden /> : i + 1}
                  </button>
                ))}
                <button
                  type="button"
                  className={cx('step', !q && 'is-current')}
                  aria-current={!q ? 'step' : undefined}
                  aria-label="Add another question"
                  title="Add another question"
                  onClick={() => setStep(questions.length)}
                >
                  <Plus size={14} aria-hidden />
                </button>
              </nav>
            )}

            {q ? (
              <div className="focus-question__card" key={q.id}>
                <FocusQuestion meetingId={m.id} question={q} />
                <div className="focus-question__nav">
                  <Button variant="ghost" icon={ArrowLeft} disabled={index === 0} onClick={() => setStep(index - 1)}>
                    Back
                  </Button>
                  <span className="focus-question__spacer" />
                  <Button
                    icon={q.answered ? RotateCcw : Check}
                    onClick={() => run(updateQuestion(m.id, q.id, { answered: !q.answered }))}
                  >
                    {q.answered ? 'Reopen' : 'Mark answered'}
                  </Button>
                  <Button variant="primary" icon={ArrowRight} onClick={() => setStep(index + 1)}>
                    Next
                  </Button>
                </div>
              </div>
            ) : (
              <div className="focus-question__card" key="extra">
                <p className="focus-question__text">{questions.length ? 'Anything else to raise?' : 'What do you want to ask?'}</p>
                <form className="question-add" onSubmit={addExtra}>
                  <QuestionTextEditor
                    ref={extraRef}
                    className="input"
                    value={NO_TEXT}
                    onChange={setExtra}
                    onEnter={addExtra}
                    placeholder="Add a question"
                    label="New question"
                  />
                  <Button type="submit" icon={Plus} disabled={!extra.text.trim()}>
                    Add
                  </Button>
                </form>
                {counts.total > 0 && (
                  <p className="hint">
                    {counts.open ? `${plural(counts.open, 'question')} still open.` : 'Every question has an answer.'} End the meeting
                    when you are ready.
                  </p>
                )}
              </div>
            )}
          </section>

          <aside className="meeting-mode__side">
            <section className="meeting-mode__panel" aria-labelledby={`mode-actions-${m.id}`}>
              <ActionItems meeting={m} headingId={`mode-actions-${m.id}`} />
            </section>
            <section className="meeting-mode__panel" aria-label="Minutes">
              <h2 className="meeting-section__title">Minutes</h2>
              {minutes}
            </section>
          </aside>
        </div>
      )}
    </Modal>
  );
}
