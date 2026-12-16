import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, CalendarPlus, Check, CircleAlert, Copy, Download, FileSpreadsheet, FileUp, Loader, Maximize2, MessageCircleQuestion, Minimize2, NotebookPen, Pin, PinOff, Play, Plus, RotateCcw, Trash2,
  Users, X,
} from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { useDebouncedCallback } from '../../hooks/useDebouncedCallback';
import { useDragReorder } from '../../hooks/useDragReorder';
import { safeFileName, saveFile } from '../../platform/files';
import { questionsDocument, questionsToExport } from '../../services/meetingDocument';
import { getNote, restoreNote, softDeleteNote, togglePin, updateNote } from '../../services/noteService';
import {
  addQuestion, carryOverOpenQuestions, importIntoMeeting, moveQuestionTo, startMeeting, undoMeetingImport, updateMeetingDetails, ATTENDEES_MAX,
} from '../../services/meetingService';
import {
  activeQuestions, canStart, durationLabel, isRunning, knownPeople, meetingAsText, meetingDuration, meetingTitle, minutesTaken,
  questionCounts,
} from '../../utils/meetings';
import { addDaysKey, formatMoment, formatTime, fullDate, relativeDay } from '../../utils/date';
import { cx, plural } from '../../utils/cx';
import { RichTextEditor } from '../notes/RichTextEditor';
import { Button, IconButton } from '../ui/Button';
import { DateInput } from '../ui/DateInput';
import { Modal } from '../ui/Modal';
import { Select, SuggestInput } from '../ui/Select';
import { ActionItems, meetingTasks } from './ActionItems';
import { Confetti } from '../ui/Confetti';
import { SectionBadge } from '../ui/misc';
import { MeetingMode } from './MeetingMode';
import { DURATIONS } from './NewMeetingDialog';
import { QuestionCard } from './QuestionCard';
import { QuestionTextEditor } from './QuestionText';
import { AnswersImportDialog } from './AnswersImportDialog';
import { WordImportDialog } from './WordImportDialog';

const NO_TEXT = { text: '', format: null };

const STATUS = {
  saved: { icon: Check, text: 'Saved' },
  unsaved: { icon: Loader, text: 'Saving' },
  saving: { icon: Loader, text: 'Saving' },
  error: { icon: CircleAlert, text: "Couldn't save" },
};

export const meetingWhen = (m, todayKey) => {
  const date = m.meeting?.date;
  if (!date) return '';
  const day = relativeDay(date, todayKey);
  return m.meeting.time ? `${day}, ${formatTime(m.meeting.time)}` : day;
};

/** Attendee chips: Enter or comma adds a name, Backspace on an empty field removes the last. */
function AttendeeInput({ attendees, suggestions, onChange }) {
  const [value, setValue] = useState('');
  const add = (raw) => {
    const name = raw.trim();
    setValue('');
    if (!name || attendees.length >= ATTENDEES_MAX) return;
    if (attendees.some((a) => a.toLowerCase() === name.toLowerCase())) return;
    onChange([...attendees, name]);
  };
  return (
    <div className="tag-input attendee-input">
      <Users size={14} aria-hidden className="tag-input__icon" />
      {attendees.map((a) => (
        <span key={a} className="tag attendee">
          {a}
          <button type="button" aria-label={`Remove ${a}`} onClick={() => onChange(attendees.filter((x) => x !== a))}>
            <X size={12} aria-hidden />
          </button>
        </span>
      ))}
      <SuggestInput
        className="tag-input__field"
        value={value}
        suggestions={suggestions.filter((s) => !attendees.includes(s))}
        onPick={add}
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value.slice(0, -1)) : setValue(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            add(value);
          } else if (e.key === 'Backspace' && !value && attendees.length) {
            onChange(attendees.slice(0, -1));
          }
        }}
        onBlur={() => value && add(value)}
        placeholder={attendees.length ? 'Add someone' : 'Who is attending?'}
        aria-label="Add an attendee"
      />
    </div>
  );
}

/**
 * Edits one meeting: details, questions with their answers, action items and minutes.
 * With `running` it also shows the meeting full screen.
 */
export function MeetingEditor({ meeting: m, meetings, focusQuestionId, running, onRun, onClose, onOpenMeeting, full = false, onFull }) {
  const { now, todayKey } = useClock();
  const { tasks } = usePlanner();
  const toast = useToast();
  const [title, setTitle] = useState(m.title);
  const [status, setStatus] = useState('saved');
  const [error, setError] = useState('');
  const [draftQuestion, setDraftQuestion] = useState(NO_TEXT);
  const [followUp, setFollowUp] = useState(null); // { date, time } while the dialog is open
  const [includeAnswered, setIncludeAnswered] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [importing, setImporting] = useState(null); // 'word' or 'excel' while that dialog is open
  const [minutesKey, setMinutesKey] = useState(0); // a new key shows minutes that were changed outside the editor
  const pending = useRef({});
  const addRef = useRef(null);
  // The minutes as last typed, so the page and the full-screen view always hand over the latest text.
  const minutesRef = useRef(m.content);

  const [scheduleSave, flush] = useDebouncedCallback(async () => {
    const patch = pending.current;
    pending.current = {};
    if (!Object.keys(patch).length) return;
    setStatus('saving');
    try {
      await updateNote(m.id, patch);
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

  const run = (promise) => promise.catch((err) => toast.error(err.message));

  const saveDetails = (patch) => run(updateMeetingDetails(m.id, patch));

  const submitQuestion = async (e) => {
    e?.preventDefault();
    if (!draftQuestion.text.trim()) return;
    try {
      await addQuestion(m.id, draftQuestion.text, draftQuestion.format);
      addRef.current?.clear();
      addRef.current?.focus();
    } catch (err) {
      toast.error(err.message);
    }
  };

  const remove = async () => {
    flush();
    try {
      await softDeleteNote(m.id);
      onClose();
      toast.push({
        message: `"${meetingTitle(m)}" moved to trash.`,
        action: { label: 'Undo', onClick: () => run(restoreNote(m.id)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const copy = async () => {
    flush();
    try {
      await navigator.clipboard.writeText(meetingAsText(m, { formatDate: fullDate, tasks: meetingTasks(m, tasks) }));
      toast.success('Meeting copied as text.');
    } catch {
      toast.error("Couldn't copy to the clipboard.");
    }
  };

  const download = async (kind) => {
    flush();
    setDownloading(true);
    const excel = kind === 'excel';
    try {
      // Read it again: an answer typed a moment ago may only just have been saved.
      const latest = { ...((await getNote(m.id)) || m), title };
      if (!questionsToExport(latest, includeAnswered).length) {
        toast.push({ message: 'Every question is answered. Switch on Include answered to download them.' });
        return;
      }
      const name = `${meetingTitle(latest)} - ${includeAnswered ? 'questions and answers' : 'open questions'}`;
      if (excel) {
        const [{ tablesExcelFile }, { questionSheet }] = await Promise.all([import('../../services/excelExport'), import('../../utils/questionSheet')]);
        const sheet = questionSheet(latest, questionsToExport(latest, includeAnswered));
        const saved = await saveFile(tablesExcelFile([sheet]), `${safeFileName(name)}.xlsx`);
        if (saved) toast.success('Excel file saved. Write the answers in it, then use Import Excel.');
        return;
      }
      const saved = await saveFile(await questionsDocument(latest, { includeAnswered }), `${safeFileName(name)}.docx`);
      if (saved) toast.success('Word document saved.');
    } catch (err) {
      toast.error(`Couldn't make the ${excel ? 'Excel file' : 'Word document'}: ${err.message}`);
    } finally {
      setDownloading(false);
    }
  };

  const showSaved = (note) => {
    setTitle(note.title);
    minutesRef.current = note.content;
    setMinutesKey((k) => k + 1);
  };

  const importAnswers = async ({ answers, questions: found }) => {
    flush();
    const done = await importIntoMeeting(m.id, { answers, questions: found });
    const parts = [answers.length && plural(answers.length, 'answer'), found.length && plural(found.length, 'new question')].filter(Boolean);
    toast.push({
      message: `Imported ${parts.join(' and ')}.`,
      action: {
        label: 'Undo',
        onClick: () => {
          flush();
          run(undoMeetingImport(m.id, done));
        },
      },
    });
  };

  const importWord = async ({ title: newTitle, questions: found, content, contentText, ...details }) => {
    flush();
    const old = (await getNote(m.id)) || m;
    const keep = Boolean(old.contentText?.trim());
    const done = await importIntoMeeting(m.id, {
      ...details,
      questions: found,
      ...(newTitle ? { title: newTitle } : {}),
      ...(content ? { content: keep ? old.content + content : content, contentText: keep ? `${old.contentText}\n${contentText}` : contentText } : {}),
    });
    showSaved(done.after);
    toast.push({
      message: found.length ? `Word document imported with ${plural(found.length, 'question')}.` : 'Word document imported.',
      action: {
        label: 'Undo',
        onClick: () => {
          flush();
          run(undoMeetingImport(m.id, done).then(showSaved));
        },
      },
    });
  };

  const createFollowUp = async () => {
    flush();
    try {
      const next = await carryOverOpenQuestions(m.id, followUp);
      setFollowUp(null);
      onOpenMeeting(next.id);
      toast.success(counts.open ? `Follow-up meeting added with ${plural(counts.open, 'open question')}.` : 'Follow-up meeting added.');
    } catch (err) {
      toast.error(err.message);
    }
  };

  const questions = activeQuestions(m);
  const counts = questionCounts(m);
  const people = [...new Set([...(m.meeting.attendees || []), ...knownPeople(meetings)])];
  const reorder = useDragReorder((id, index) => run(moveQuestionTo(m.id, id, index)));

  // A short cheer when the last open question gets its answer, not when an answered meeting is opened.
  const allAnswered = counts.total > 0 && counts.answered === counts.total;
  const wasAnswered = useRef(allAnswered);
  const [cheer, setCheer] = useState(false);
  useEffect(() => {
    const justNow = allAnswered && !wasAnswered.current;
    wasAnswered.current = allAnswered;
    setCheer(justNow);
    if (!justNow) return undefined;
    const id = setTimeout(() => setCheer(false), 2000);
    return () => clearTimeout(id);
  }, [allAnswered]);
  const attendeeNames = [...new Set(meetings.flatMap((x) => x.meeting?.attendees || []))].sort((a, b) => a.localeCompare(b));
  const carriedLabel = (id) => {
    const target = meetings.find((x) => x.id === id);
    return target ? { id, label: `${meetingTitle(target)} (${meetingWhen(target, todayKey)})` } : null;
  };
  const s = STATUS[status];
  const inProgress = isRunning(m, now);
  const taken = minutesTaken(m);
  const duration = meetingDuration(m);
  const planFollowUp = () => {
    flush();
    setFollowUp({ date: addDaysKey(m.meeting.date || todayKey, 7), time: m.meeting.time || '' });
  };
  const openRun = () => {
    flush();
    onRun(m.id);
  };
  const minutes = (
    <RichTextEditor
      key={minutesKey}
      content={minutesRef.current}
      onChange={(content, contentText) => {
        minutesRef.current = content;
        queue({ content, contentText });
      }}
    />
  );
  const progress = counts.total ? Math.round((counts.answered / counts.total) * 100) : 0;

  return (
    <article className="note-editor meeting-editor" aria-label="Meeting editor">
      <div className="note-editor__bar">
        <IconButton icon={ArrowLeft} label="Back to meetings" onClick={() => { flush(); onClose(); }} />
        <span className={cx('save-status', `save-status--${status}`)} role="status" title={error || undefined}>
          <s.icon size={14} aria-hidden />
          {s.text}
          {status === 'error' && error ? `: ${error}` : ''}
        </span>
        <span className="note-editor__bar-actions">
          {onFull && <IconButton tip icon={full ? Minimize2 : Maximize2} label={full ? 'Leave full screen (Esc)' : 'Full screen'} onClick={() => onFull(!full)} />}
          <IconButton tip icon={FileUp} label="Import Word" onClick={() => setImporting('word')} />
          <IconButton icon={Copy} label="Copy as text" onClick={copy} />
          <IconButton
            icon={m.pinned ? PinOff : Pin}
            label={m.pinned ? 'Unpin meeting' : 'Pin meeting'}
            active={m.pinned}
            onClick={() => run(togglePin(m.id))}
          />
          <IconButton icon={Trash2} label="Delete meeting" tone="danger" onClick={remove} />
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
        placeholder="Untitled meeting"
        aria-label="Meeting title"
        maxLength={200}
      />

      <div className="meeting-details">
        <label className="meeting-details__field">
          <span>Date</span>
          <DateInput
            className="input--sm"
            value={m.meeting.date || ''}
            onChange={(date) => date && saveDetails({ date })}
          />
        </label>
        <label className="meeting-details__field">
          <span>Time</span>
          <DateInput
            className="input--sm"
            type="time"
            clearable
            value={m.meeting.time || ''}
            onChange={(time) => saveDetails({ time })}
          />
        </label>
        <AttendeeInput
          attendees={m.meeting.attendees || []}
          suggestions={attendeeNames}
          onChange={(attendees) => saveDetails({ attendees })}
        />
      </div>

      <div className="meeting-run">
        {(inProgress || canStart(m, now)) && (
          <Button variant={inProgress ? 'primary' : 'secondary'} size="sm" icon={Play} onClick={openRun}>
            {inProgress ? 'Back to the meeting' : 'Start meeting'}
          </Button>
        )}
        {m.meeting.endedAt && (
          <>
            <span className="meeting-finished">
              <Check size={14} aria-hidden />
              Finished{taken ? `, took ${durationLabel(taken)}` : ''}
            </span>
            <Button variant="ghost" size="sm" icon={RotateCcw} onClick={() => run(startMeeting(m.id).then(openRun))}>
              Carry on
            </Button>
          </>
        )}
        <label className="meeting-run__length">
          Planned length
          <Select
            className="input--sm"
            value={duration}
            onChange={(min) => saveDetails({ duration: min })}
            options={[...new Set([...DURATIONS, duration])].sort((a, b) => a - b).map((min) => ({ value: min, label: durationLabel(min) }))}
          />
        </label>
      </div>

      <section className="meeting-section" aria-labelledby={`questions-${m.id}`}>
        <header className="meeting-section__head">
          <h2 id={`questions-${m.id}`}>
            <SectionBadge icon={MessageCircleQuestion} />
            Questions to discuss
          </h2>
          {counts.total > 0 && (
            <span className={cx('meeting-progress', cheer && 'is-cheering')} aria-label={`${counts.answered} of ${counts.total} answered`}>
              {cheer && !running && <Confetti />}
              <span className="meeting-progress__bar" aria-hidden>
                <span style={{ width: `${progress}%` }} />
              </span>
              {counts.answered} of {counts.total} answered
            </span>
          )}
        </header>

        <div className="question-export">
          {questions.length > 0 && (
            <>
              <span className="question-export__toggle">
                <span id={`include-${m.id}`}>Include answered</span>
                <button
                  type="button"
                  role="switch"
                  className="switch"
                  aria-checked={includeAnswered}
                  aria-labelledby={`include-${m.id}`}
                  onClick={() => setIncludeAnswered(!includeAnswered)}
                >
                  <span className="switch__thumb" />
                </button>
              </span>
              <Button
                size="sm"
                icon={Download}
                disabled={downloading}
                onClick={() => download('word')}
                title={includeAnswered ? 'Every question with its answer' : 'Only the questions without an answer'}
              >
                Download Word
              </Button>
              <Button
                size="sm"
                icon={FileSpreadsheet}
                disabled={downloading}
                onClick={() => download('excel')}
                title={includeAnswered ? 'Every question with its answer' : 'Only the questions without an answer'}
              >
                Export Excel
              </Button>
            </>
          )}
          <Button size="sm" icon={FileUp} onClick={() => setImporting('excel')} title="Answers are matched to the questions, nothing is added twice">
            Import Excel
          </Button>
        </div>

        {questions.length > 0 ? (
          <ol className="questions" ref={reorder.listRef}>
            {questions.map((q, i) => (
              <QuestionCard
                key={q.id}
                meetingId={m.id}
                question={q}
                index={i}
                count={questions.length}
                carriedTo={q.carriedTo ? carriedLabel(q.carriedTo) : null}
                onOpenMeeting={(id) => {
                  flush();
                  onOpenMeeting(id);
                }}
                autoFocus={q.id === focusQuestionId}
                people={people}
                dragProps={reorder.itemProps(i)}
                onDragStart={(e) => reorder.start(e, q.id, i)}
              />
            ))}
          </ol>
        ) : (
          <p className="hint">Add the queries you want to raise. Write the answers in as you get them.</p>
        )}

        <form className="question-add" onSubmit={submitQuestion}>
          <QuestionTextEditor
            ref={addRef}
            className="input"
            value={NO_TEXT}
            onChange={setDraftQuestion}
            onEnter={submitQuestion}
            placeholder="Add a question to discuss"
            label="New question"
          />
          <Button type="submit" icon={Plus} disabled={!draftQuestion.text.trim()}>
            Add
          </Button>
        </form>

        {(counts.open > 0 || questions.length > 0) && (
          <div className="meeting-followup">
            <Button
              size="sm"
              icon={CalendarPlus}
              onClick={planFollowUp}
            >
              {counts.open ? `Follow-up meeting with ${plural(counts.open, 'open question')}` : 'Plan a follow-up meeting'}
            </Button>
          </div>
        )}
      </section>

      <section className="meeting-section" aria-label="Minutes">
        <header className="meeting-section__head">
          <h2>
            <SectionBadge icon={NotebookPen} tone={2} />
            Minutes
          </h2>
        </header>
        {!running && minutes}
      </section>

      <section className="meeting-section" aria-labelledby={`actions-${m.id}`}>
        <ActionItems meeting={m} headingId={`actions-${m.id}`} />
      </section>

      <p className="note-editor__footer">
        Created {formatMoment(new Date(m.createdAt), todayKey)}. Last edited {formatMoment(new Date(m.updatedAt), todayKey)}.
      </p>

      {running && (
        <MeetingMode
          meeting={m}
          minutes={minutes}
          onCopy={copy}
          onFollowUp={planFollowUp}
          onClose={() => {
            flush();
            onRun(null);
          }}
        />
      )}

      {importing === 'word' && <WordImportDialog meeting={{ ...m, title }} onImport={importWord} onClose={() => setImporting(null)} />}
      {importing === 'excel' && <AnswersImportDialog meeting={m} onImport={importAnswers} onClose={() => setImporting(null)} />}

      {followUp && (
        <Modal
          title="Plan a follow-up meeting"
          size="sm"
          onRequestClose={() => setFollowUp(null)}
          footer={
            <>
              <Button onClick={() => setFollowUp(null)}>Cancel</Button>
              <Button variant="primary" onClick={createFollowUp} disabled={!followUp.date}>
                Add meeting
              </Button>
            </>
          }
        >
          <p className="hint">
            {counts.open
              ? `The ${plural(counts.open, 'open question')} will move to the new meeting, along with the attendees.`
              : 'The attendees will be copied to the new meeting.'}
          </p>
          <div className="meeting-details">
            <label className="meeting-details__field">
              <span>Date</span>
              <DateInput
                value={followUp.date}
                data-autofocus
                onChange={(date) => setFollowUp({ ...followUp, date })}
              />
            </label>
            <label className="meeting-details__field">
              <span>Time</span>
              <DateInput
                type="time"
                clearable
                value={followUp.time}
                onChange={(time) => setFollowUp({ ...followUp, time })}
              />
            </label>
          </div>
        </Modal>
      )}
    </article>
  );
}
