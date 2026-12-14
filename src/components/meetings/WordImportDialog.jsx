import { useRef, useState } from 'react';
import { FileText, Upload } from 'lucide-react';
import { activeQuestions } from '../../utils/meetings';
import { formatTime, fullDate } from '../../utils/date';
import { LIMITS } from '../../utils/validation';
import { cx, plural } from '../../utils/cx';
import { CheckItem } from '../modules/ColumnMenu';
import { FormDialog } from '../modules/FormDialog';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';

const TYPES = '.docx,.docm,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const sameWords = (text) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const fileTitle = (name) => name.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim();

/**
 * Reads a Word document and shows what it will add before anything is saved. `onImport` gets
 * { title, date, time, attendees, questions, content, contentText }. Without a `meeting` it is for a new one.
 */
export function WordImportDialog({ meeting, onImport, onClose }) {
  const input = useRef(null);
  const [file, setFile] = useState(null); // { name, doc, reader, title, chosen: Set of places in doc.questions, skip: Set of details left out }
  const [withMinutes, setWithMinutes] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const needsTitle = !meeting?.title?.trim();

  const read = async (chosenFile) => {
    if (!chosenFile || busy) return;
    setBusy(true);
    setError('');
    try {
      // Only loaded when it is needed.
      const reader = await import('../../utils/docx');
      const doc = reader.readDocument(new Uint8Array(await chosenFile.arrayBuffer()));
      const there = new Set(meeting ? activeQuestions(meeting).map((q) => sameWords(q.text)) : []);
      setFile({
        name: chosenFile.name,
        doc,
        reader,
        title: (doc.title || fileTitle(chosenFile.name)).slice(0, LIMITS.noteTitle),
        skip: new Set(),
        chosen: new Set(doc.questions.flatMap((q, i) => (there.has(sameWords(q.text)) ? [] : [i]))),
      });
    } catch (err) {
      setFile(null);
      setError(err.message);
    }
    setBusy(false);
  };

  const all = file?.doc.questions || [];
  const questions = all.filter((_, i) => file.chosen.has(i));
  const minutes = file ? file.reader.minutesOf(file.doc, { questions, withoutTitle: needsTitle }) : null;
  const hasMinutes = Boolean(minutes?.contentText.trim());
  const details = [
    { key: 'date', label: 'Date', value: file?.doc.details.date, shown: file?.doc.details.date && fullDate(file.doc.details.date) },
    { key: 'time', label: 'Time', value: file?.doc.details.time, shown: file?.doc.details.time && formatTime(file.doc.details.time) },
    { key: 'attendees', label: 'Attendees', value: file?.doc.details.attendees, shown: file?.doc.details.attendees.join(', ') },
  ].filter((d) => d.shown);
  const chosenDetails = details.filter((d) => !file.skip.has(d.key));
  const toggleDetail = (key) => {
    const skip = new Set(file.skip);
    if (!skip.delete(key)) skip.add(key);
    setFile({ ...file, skip });
  };
  const choose = (chosen) => setFile({ ...file, chosen });
  const toggle = (i) => {
    const chosen = new Set(file.chosen);
    if (!chosen.delete(i)) chosen.add(i);
    choose(chosen);
  };

  return (
    <FormDialog
      title={meeting ? 'Import Word into this meeting' : 'Import Word as a new meeting'}
      size="lg"
      saveLabel="Import"
      ready={Boolean(file) && (questions.length > 0 || chosenDetails.length > 0 || (withMinutes && hasMinutes))}
      onClose={onClose}
      onSave={() =>
        onImport({
          ...(needsTitle ? { title: file.title.trim() } : {}),
          ...Object.fromEntries(chosenDetails.map((d) => [d.key, d.value])),
          questions: questions.map(({ text, answer }) => ({ text, answer })),
          ...(withMinutes && hasMinutes ? minutes : {}),
        })
      }
    >
      <div className="excel">
        <span className="field__label">Word document</span>
        <div
          className={cx('excel__drop', over && 'is-over')}
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setOver(false);
            read(e.dataTransfer.files[0]);
          }}
        >
          <FileText size={22} aria-hidden />
          <p className="excel__name">{busy ? 'Reading…' : file ? file.name : 'Finds the date, attendees, questions, answers and minutes.'}</p>
          <Button size="sm" icon={Upload} disabled={busy} onClick={() => input.current.click()}>
            {file ? 'Choose again' : 'Choose Word file'}
          </Button>
          <input
            ref={input}
            type="file"
            accept={TYPES}
            hidden
            onChange={(e) => {
              read(e.target.files[0]);
              e.target.value = '';
            }}
          />
        </div>
        {error && (
          <p className="field__error" role="alert">
            {error}
          </p>
        )}
      </div>

      {file && needsTitle && (
        <Field label="Meeting title">
          <input className="input" value={file.title} maxLength={LIMITS.noteTitle} onChange={(e) => setFile({ ...file, title: e.target.value })} />
        </Field>
      )}

      {details.length > 0 && (
        <section className="word-part" aria-label="Details">
          <div className="word-part__head">
            <h3>Details</h3>
          </div>
          <div className="word-questions">
            {details.map((d) => (
              <CheckItem key={d.key} checked={!file.skip.has(d.key)} onClick={() => toggleDetail(d.key)}>
                <span className="word-question">
                  <span>
                    <b>{d.label}:</b> {d.shown}
                  </span>
                </span>
              </CheckItem>
            ))}
          </div>
        </section>
      )}

      {file && all.length > 0 && (
        <section className="word-part" aria-label="Questions to discuss">
          <div className="word-part__head">
            <h3>Questions to discuss</h3>
            <span className="hint">
              {questions.length} of {plural(all.length, 'question')} chosen
            </span>
            <Button size="sm" variant="ghost" onClick={() => choose(new Set(questions.length === all.length ? [] : all.map((_, i) => i)))}>
              {questions.length === all.length ? 'Choose none' : 'Choose all'}
            </Button>
          </div>
          <div className="word-questions">
            {all.map((q, i) => (
              <CheckItem key={i} checked={file.chosen.has(i)} onClick={() => toggle(i)}>
                <span className="word-question">
                  <span>{q.text}</span>
                  {q.answer && <span className="word-question__answer">{q.answer}</span>}
                </span>
              </CheckItem>
            ))}
          </div>
          <p className="hint">Questions you don&apos;t choose stay in the minutes.</p>
        </section>
      )}

      {file && hasMinutes && (
        <section className="word-part" aria-label="Minutes">
          <div className="word-part__head">
            <h3 id="word-minutes">{meeting?.contentText?.trim() ? 'Add below the minutes' : 'Minutes'}</h3>
            <button
              type="button"
              role="switch"
              className="switch"
              aria-checked={withMinutes}
              aria-labelledby="word-minutes"
              onClick={() => setWithMinutes(!withMinutes)}
            >
              <span className="switch__thumb" />
            </button>
          </div>
          {/* Made by utils/docx.js from escaped text. */}
          {withMinutes && <div className="prose word-minutes" dangerouslySetInnerHTML={{ __html: minutes.content }} />}
        </section>
      )}

      {file?.doc.pictures > 0 && <p className="hint">{plural(file.doc.pictures, 'picture')} in the document can&apos;t be imported.</p>}
    </FormDialog>
  );
}
