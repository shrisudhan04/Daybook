import { useState } from 'react';
import { FileSpreadsheet } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { ExcelPicker, picturesFrom, tableCount, tablesFrom } from './ExcelPicker';
import { SheetSwitches } from './SheetSwitches';
import { FormDialog } from './FormDialog';
import { canLinkExcel, chooseExcelFile } from '../../services/excelLinkService';
import { replaceWithExcel } from '../../services/replaceWithExcel';
import { requirePremium } from '../../premium/usePremium';

/**
 * Replaces tables with an Excel file, completely (columns, rows and formulas): one table (`tables` holds it, with
 * `single`) with one sheet, or every table of a module with the file's sheets, one table each. The old tables go to
 * the Trash and Undo brings them back. On the Windows app, tables that were linked to an Excel file are linked to the
 * new file from then on; the old file is left as it is.
 */
export function ReplaceDialog({ moduleId, moduleTitle, tables, single = false, onClose, onReplaced }) {
  const toast = useToast();
  const linkNew = canLinkExcel() && tables.some((t) => t.excel);
  const [excel, setExcel] = useState(null); // read in the browser or on the phone
  const [file, setFile] = useState(null); // chosen on this PC, to link
  const [sheets, setSheets] = useState([]);
  const [problem, setProblem] = useState('');
  const what = single ? `"${tables[0].title}"` : `the ${plural(tables.length, 'table')} of "${moduleTitle}"`;
  const count = linkNew ? sheets.length : tableCount(excel);

  const choose = async () => {
    setProblem('');
    if (!requirePremium('excel')) return;
    try {
      const picked = await chooseExcelFile();
      if (!picked) return;
      const shown = picked.sheets.filter((s) => !s.hidden);
      const names = (shown.length ? shown : picked.sheets).map((s) => s.name);
      setFile(picked);
      setSheets(single ? [picked.sheets.find((s) => s.name === tables[0].excel?.sheet)?.name || names[0]] : names);
    } catch (err) {
      setProblem(err.message);
    }
  };

  return (
    <FormDialog
      title={single ? `Replace "${tables[0].title}" with an Excel file` : `Replace all tables with an Excel file`}
      size="lg"
      danger
      saveLabel={single ? 'Replace table' : count > 1 ? `Replace with ${count} tables` : 'Replace with 1 table'}
      ready={count > 0}
      onClose={onClose}
      onSave={async () => {
        const from = linkNew ? { file, sheets } : { tables: await tablesFrom(excel) };
        const { added, undo } = await replaceWithExcel(
          moduleId,
          tables.map((t) => t.id),
          from,
        );
        if (from.tables) await picturesFrom(from.tables, added);
        toast.push({
          message: single ? `Replaced "${tables[0].title}" with the Excel file.` : `Replaced with ${plural(added.length, 'table')} from the Excel file.`,
          action: { label: 'Undo', onClick: () => undo().catch((err) => toast.error(err.message)) },
        });
        onReplaced?.(added);
      }}
    >
      <p className="hint">
        Everything in {what} is replaced by the file: its columns, rows and formulas.
        {single ? ' The table keeps its name and place.' : ' Each sheet becomes a table.'} The old {single ? 'table goes' : 'tables go'} to the Trash, so
        you can bring {single ? 'it' : 'them'} back.
        {linkNew && ' From now on the new tables stay in step with the new file; the old file on this PC is left as it is.'}
      </p>

      {linkNew ? (
        <>
          <Field label="Excel file on this PC" error={problem || undefined}>
            <div className="excel-pick">
              <Button icon={FileSpreadsheet} onClick={choose}>
                {file ? 'Choose another file' : 'Choose Excel file'}
              </Button>
              {file && <span className="excel-pick__name">{file.name}</span>}
            </div>
          </Field>
          {file && single && file.sheets.length > 1 && (
            <Field label="Sheet">
              <Select value={sheets[0]} options={file.sheets.map((s) => ({ value: s.name, label: s.name }))} onChange={(name) => setSheets([name])} />
            </Field>
          )}
          {file && !single && file.sheets.length > 1 && <SheetSwitches file={file} value={sheets} onChange={setSheets} />}
        </>
      ) : (
        <ExcelPicker single={single ? tables[0].title : undefined} label="Excel file" value={excel} onChange={setExcel} />
      )}
    </FormDialog>
  );
}
