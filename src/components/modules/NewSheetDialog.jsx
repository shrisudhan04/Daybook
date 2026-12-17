import { useEffect, useState } from 'react';
import { FormDialog } from './FormDialog';
import { Field } from '../ui/Field';
import { Segmented } from '../ui/Segmented';
import { addSheetTab, newSheetProblem } from '../../services/newSheet';

/**
 * "+" on the sheet tabs of a linked Excel file: a new sheet, in Onedesk as a new tab and in the file itself.
 * `entry` is the tab open now; its columns can be copied.
 */
export function NewSheetDialog({ entry, onMade, onClose }) {
  const [name, setName] = useState('');
  const [columns, setColumns] = useState('same');
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let live = true;
    if (!name.trim()) setProblem('');
    else newSheetProblem(entry, name).then((p) => live && setProblem(p));
    return () => {
      live = false;
    };
  }, [entry, name]);
  const where = entry.excel.addin
    ? 'It is added to the workbook the next time it is open in Excel with the Onedesk panel.'
    : entry.excel.online
      ? 'It is added to the file online by the device that keeps it up to date.'
      : 'It is added to the file by Onedesk on the PC it is linked on.';
  return (
    <FormDialog
      title={`New sheet in ${entry.excel.name}`}
      saveLabel="Add sheet"
      size="sm"
      ready={!!name.trim() && !problem}
      onClose={onClose}
      onSave={async () => onMade(await addSheetTab(entry.id, name, { sameColumns: columns === 'same' }))}
    >
      <Field label="Sheet name" error={problem || undefined}>
        <input className="input" value={name} maxLength={31} placeholder="Sheet2" onChange={(e) => setName(e.target.value)} data-autofocus />
      </Field>
      <Field label="Columns">
        <Segmented
          label="Columns"
          value={columns}
          onChange={setColumns}
          options={[
            { value: 'same', label: `Same as ${entry.title}` },
            { value: 'fresh', label: 'Item, Status, Remarks' },
          ]}
        />
      </Field>
      <p className="hint">{where}</p>
    </FormDialog>
  );
}
