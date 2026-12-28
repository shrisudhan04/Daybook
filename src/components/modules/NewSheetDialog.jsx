import { useEffect, useState } from 'react';
import { FormDialog } from './FormDialog';
import { Field } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { addSheetTab, newSheetProblem, renameSheet } from '../../services/newSheet';
import { sheetName } from '../../utils/sheetGroups';

/** The name of a sheet, and why it can't be that. */
function useSheetName(entry, start, except) {
  const [name, setName] = useState(start);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    if (!name.trim()) setProblem('');
    else newSheetProblem(entry, name, except).then((p) => live && setProblem(p));
    return () => {
      live = false;
    };
  }, [entry, name, except]);
  const field = (
    <Field label="Sheet name" error={problem || undefined}>
      <input
        className="input"
        value={name}
        maxLength={31}
        placeholder="Sheet2"
        onChange={(e) => setName(e.target.value)}
        onFocus={(e) => e.target.select()}
        data-autofocus
      />
    </Field>
  );
  return { name, ready: !!name.trim() && !problem, field };
}

/** Renames the tab of a table made in Onedesk. */
export function RenameSheetDialog({ entry, onClose }) {
  const { name, ready, field } = useSheetName(entry, sheetName(entry), entry.id);
  return (
    <FormDialog title="Rename sheet" saveLabel="Save" size="sm" ready={ready} onClose={onClose} onSave={() => renameSheet(entry.id, name)}>
      {field}
    </FormDialog>
  );
}

/**
 * "+" beside the sheet tabs under a table: a new sheet as a new tab, and for a linked Excel file in the file itself too.
 * `entry` is the tab open now; its columns can be copied. `suggest` is the name to start with.
 */
export function NewSheetDialog({ entry, suggest = '', onMade, onClose }) {
  const { name, ready, field } = useSheetName(entry, suggest);
  const [columns, setColumns] = useState('same');
  const where = !entry.excel
    ? 'It opens as a tab under the table.'
    : entry.excel.addin
      ? 'It is added to the workbook the next time it is open in Excel with the Onedesk panel.'
      : entry.excel.online
        ? 'It is added to the file online by the device that keeps it up to date.'
        : 'It is added to the file by Onedesk on the PC it is linked on.';
  return (
    <FormDialog
      title={entry.excel ? `New sheet in ${entry.excel.name}` : 'New sheet'}
      saveLabel="Add sheet"
      size="sm"
      ready={ready}
      onClose={onClose}
      onSave={async () => onMade(await addSheetTab(entry.id, name, { sameColumns: columns === 'same' }))}
    >
      {field}
      <Field label="Columns">
        <Segmented
          label="Columns"
          value={columns}
          onChange={setColumns}
          options={[
            { value: 'same', label: `Same as ${sheetName(entry)}` },
            { value: 'fresh', label: 'Item, Status, Remarks' },
          ]}
        />
      </Field>
      <p className="hint">{where}</p>
    </FormDialog>
  );
}
