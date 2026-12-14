import { useMemo, useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { compareQuestions, readQuestionRows } from '../../utils/questionSheet';
import { plural } from '../../utils/cx';
import { CheckItem } from '../modules/ColumnMenu';
import { FormDialog } from '../modules/FormDialog';
import { Button } from '../ui/Button';
import { FileDrop } from '../ui/FileDrop';

const TYPES = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const keyOf = (c) => c.id || c.text;

/**
 * Reads answers from an Excel file and shows what they change before anything is saved. `onImport` gets
 * { answers: [{ id, answer }], questions: [{ text, answer }] }.
 */
export function AnswersImportDialog({ meeting, onImport, onClose }) {
  const [file, setFile] = useState(null); // { name, rows }
  const [skip, setSkip] = useState(() => new Set());
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const found = useMemo(() => (file ? compareQuestions(meeting, file.rows) : null), [meeting, file]);

  const read = async (chosen) => {
    if (!chosen || busy) return;
    setBusy(true);
    setError('');
    try {
      const { readWorkbook } = await import('../../utils/xlsx');
      const rows = readQuestionRows(readWorkbook(new Uint8Array(await chosen.arrayBuffer())));
      setFile({ name: chosen.name, rows });
      // What you removed only comes back when you choose it.
      setSkip(new Set(compareQuestions(meeting, rows).changes.filter((c) => c.removed).map(keyOf)));
    } catch (err) {
      setFile(null);
      setError(err.message);
    }
    setBusy(false);
  };

  const changes = found?.changes || [];
  const chosen = changes.filter((c) => !skip.has(keyOf(c)));
  const toggle = (c) => {
    const next = new Set(skip);
    if (!next.delete(keyOf(c))) next.add(keyOf(c));
    setSkip(next);
  };
  const groups = [
    { title: 'New answers', list: changes.filter((c) => c.id && !c.old.trim()) },
    { title: 'Changed answers', list: changes.filter((c) => c.id && c.old.trim()) },
    { title: 'New questions', list: changes.filter((c) => !c.id && !c.removed) },
    { title: 'Removed from this meeting', list: changes.filter((c) => c.removed) },
  ].filter((g) => g.list.length);

  return (
    <FormDialog
      title="Import answers from Excel"
      size="lg"
      saveLabel="Import"
      ready={chosen.length > 0}
      onClose={onClose}
      onSave={() =>
        onImport({
          answers: chosen.filter((c) => c.id).map(({ id, answer }) => ({ id, answer })),
          questions: chosen.filter((c) => !c.id).map(({ text, answer }) => ({ text, answer })),
        })
      }
    >
      <FileDrop
        label="Excel file"
        icon={FileSpreadsheet}
        accept={TYPES}
        name={file?.name}
        hint="Needs a column named Question and one named Answer."
        choose="Choose Excel file"
        busy={busy}
        error={error}
        onFile={read}
      />

      {groups.map((g) => (
        <section key={g.title} className="word-part" aria-label={g.title}>
          <div className="word-part__head">
            <h3>{g.title}</h3>
            <span className="hint">
              {g.list.filter((c) => !skip.has(keyOf(c))).length} of {g.list.length} chosen
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                const next = new Set(skip);
                const none = g.list.every((c) => !skip.has(keyOf(c)));
                g.list.forEach((c) => (none ? next.add(keyOf(c)) : next.delete(keyOf(c))));
                setSkip(next);
              }}
            >
              {g.list.every((c) => !skip.has(keyOf(c))) ? 'Choose none' : 'Choose all'}
            </Button>
          </div>
          <div className="word-questions">
            {g.list.map((c) => (
              <CheckItem key={keyOf(c)} checked={!skip.has(keyOf(c))} onClick={() => toggle(c)}>
                <span className="word-question">
                  <span>{c.text}</span>
                  {c.answer && <span className="word-question__answer">{c.answer}</span>}
                  {c.old?.trim() && (
                    <span className="word-question__answer">
                      Now: <s>{c.old}</s>
                    </span>
                  )}
                </span>
              </CheckItem>
            ))}
          </div>
        </section>
      ))}

      {found && (
        <ul className="import-summary" aria-label="What stays the same">
          {!changes.length && <li>Nothing to import. This meeting already has everything in the file.</li>}
          {found.same > 0 && <li>{plural(found.same, 'question')} in the file {found.same === 1 ? 'changes' : 'change'} nothing.</li>}
          {found.tooLong > 0 && <li className="is-warning">{plural(found.tooLong, 'row')} left out, because the text is too long.</li>}
        </ul>
      )}
    </FormDialog>
  );
}
