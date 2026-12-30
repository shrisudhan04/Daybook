import { useEffect, useMemo, useState } from 'react';
import { useToast } from '../../context/ToastContext';
import { importIntoTable, undoImport } from '../../services/moduleService';
import { importRows, keyColumns, suggestImport } from '../../utils/importRows';
import { isSection, liveRows } from '../../utils/tables';
import { plural } from '../../utils/cx';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { ExcelPicker } from './ExcelPicker';
import { FormDialog } from './FormDialog';

const list = (names) => names.map((n) => `"${n}"`).join(', ');

/** Brings the rows of one Excel sheet into this table, after showing what will change. `onImport` is called right before. */
export function ImportDialog({ entry, onImport, onClose }) {
  const toast = useToast();
  const { table } = entry;
  const [excel, setExcel] = useState(null);
  const [choice, setChoice] = useState(null); // { mode, key }; null for what suits the file
  const sheet = excel?.sheets.find((s) => s.include);
  const found = sheet?.found;
  const [pictures, setPictures] = useState(0); // in the chosen sheet
  useEffect(() => {
    let gone = false;
    setPictures(0);
    if (sheet)
      import('../../utils/xlsxPictures')
        .then(({ readPictures }) => !gone && setPictures(readPictures(sheet.bytes, sheet.sheet.name).filter((p) => p.r > found.headerRow).length))
        .catch(() => {});
    return () => {
      gone = true;
    };
  }, [sheet, found]);
  const keys = useMemo(() => (found ? keyColumns(table, found) : []), [table, found]);
  const how = useMemo(() => {
    if (!found) return null;
    const suggested = suggestImport(table, found);
    if (!choice) return suggested;
    const key = keys.some((k) => k.id === choice.key) ? choice.key : suggested.key;
    return { mode: choice.mode === 'update' && !key ? 'add' : choice.mode, key };
  }, [table, found, choice, keys]);
  const { summary, problem } = useMemo(() => {
    if (!found) return {};
    try {
      return { summary: importRows(table, found, how).summary };
    } catch (err) {
      return { problem: err.message };
    }
  }, [table, found, how]);

  const rows = liveRows(table).filter((r) => !isSection(r)).length;
  const changes = summary && (summary.added || summary.updated || summary.headings || summary.newColumns.length || pictures);
  const ready = !!summary && !!(changes || how.mode === 'replace');

  return (
    <FormDialog
      title={`Import Excel into "${entry.title}"`}
      size="lg"
      saveLabel={how?.mode === 'replace' ? 'Replace rows' : 'Import'}
      danger={how?.mode === 'replace' && rows > 0}
      ready={ready}
      onClose={onClose}
      onSave={async () => {
        onImport();
        const { before, summary: done, where } = await importIntoTable(entry.id, found, how);
        const { bringPictures } = await import('../../services/excelPictures');
        await bringPictures(entry.id, { bytes: sheet.bytes, sheetName: sheet.sheet.name, headerRow: found.headerRow, where }).catch(() => toast.error('The rows are in, but the pictures of the file couldn’t be read.'));
        toast.push({
          message: `Imported: ${plural(done.added, 'row')} added, ${done.updated} changed.`,
          action: { label: 'Undo', onClick: () => undoImport(entry.id, before).catch((err) => toast.error(err.message)) },
        });
      }}
    >
      <ExcelPicker single={entry.title} value={excel} onChange={setExcel} />
      {found && (
        <div className="form-grid">
          <Field label="What to do">
            <Select
              value={how.mode}
              options={[
                { value: 'update', label: 'Update matching rows, add new ones', disabled: !keys.length },
                { value: 'add', label: 'Add all rows at the end' },
                { value: 'replace', label: 'Replace all rows' },
              ]}
              onChange={(mode) => setChoice({ ...how, mode })}
            />
          </Field>
          {how.mode === 'update' && (
            <Field label="Rows match when they have the same">
              <Select value={how.key} options={keys.map((k) => ({ value: k.id, label: k.name }))} onChange={(key) => setChoice({ ...how, key })} />
            </Field>
          )}
        </div>
      )}
      {problem && (
        <p className="field__error" role="alert">
          {problem}
        </p>
      )}
      {summary && (
        <ul className="import-summary" aria-label="What will change">
          {how.mode === 'replace' && rows > 0 && <li className="is-warning">{plural(rows, 'row')} in this table will be replaced.</li>}
          <li>
            <b>{summary.added}</b> new {summary.added === 1 ? 'row' : 'rows'}
            {how.mode === 'update' && (
              <>
                , <b>{summary.updated}</b> changed
              </>
            )}
          </li>
          {summary.newColumns.length > 0 && <li>New columns: {list(summary.newColumns)}</li>}
          {summary.newStatuses.length > 0 && <li>New statuses: {list(summary.newStatuses)}</li>}
          {summary.misfits > 0 && <li className="is-warning">{plural(summary.misfits, 'value')} left out, because they don&apos;t fit a number or date column.</li>}
          {pictures > 0 && <li>{plural(pictures, 'picture')} in the file. Ones already in their cell aren&apos;t added twice.</li>}
          {how.mode === 'update' && <li>Empty cells in the file change nothing.</li>}
        </ul>
      )}
    </FormDialog>
  );
}
