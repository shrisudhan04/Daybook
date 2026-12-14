import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { cellText, isSection, TABLE_LIMITS } from '../../utils/tables';
import { cx, plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';

const TYPES = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PREVIEW_ROWS = 6;

const plainName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
const isPlainSheetName = (name) => /^(sheet|table|feuil|tabelle)\s*\d*$/i.test(name.trim());

/** Reads an Excel file into { fileName, title, sheets }. The reader is loaded the first time it is needed. */
async function readExcel(file) {
  const [{ readWorkbook }, { sheetTable }] = await Promise.all([import('../../utils/xlsx'), import('../../utils/sheetTable')]);
  const sheets = readWorkbook(new Uint8Array(await file.arrayBuffer())).flatMap((sheet) => {
    const found = sheetTable(sheet);
    return found ? [{ sheet, found, include: !sheet.hidden }] : [];
  });
  if (!sheets.length) throw new Error('There is nothing in this file to make a table from.');
  if (!sheets.some((s) => s.include)) sheets.forEach((s) => (s.include = true));
  const title = plainName(file.name);
  return {
    fileName: file.name,
    title,
    sheets: sheets.map((s) => ({
      ...s,
      title: s.found.title || (isPlainSheetName(s.sheet.name) ? (sheets.length === 1 ? title : s.sheet.name) : s.sheet.name),
      subtitle: s.found.subtitle,
    })),
  };
}

/** The tables to add, ready for moduleService. */
export async function tablesFrom(excel) {
  const { tableFromSheet } = await import('../../utils/sheetTable');
  return excel.sheets
    .filter((s) => s.include && s.found)
    .map((s) => ({ title: s.title.trim() || s.sheet.name, subtitle: s.subtitle, table: tableFromSheet(s.found) }));
}

export const tableCount = (excel) => excel?.sheets.filter((s) => s.include && s.found).length ?? 0;

/** Choose an Excel file, then check the tables found in it before anything is saved. */
export function ExcelPicker({ value, onChange, label = 'Excel file' }) {
  const input = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const read = async (file) => {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    try {
      onChange(await readExcel(file));
    } catch (err) {
      onChange(null);
      setError(err.message);
    }
    setBusy(false);
  };
  const change = (i, patch) => onChange({ ...value, sheets: value.sheets.map((s, j) => (j === i ? { ...s, ...patch } : s)) });

  return (
    <div className="excel">
      <span className="field__label">{label}</span>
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
          read(e.dataTransfer.files?.[0]);
        }}
      >
        <FileSpreadsheet size={22} aria-hidden />
        <p className="excel__name">{busy ? 'Reading the file…' : value ? value.fileName : 'Every sheet becomes a table, with its own columns and rows.'}</p>
        <Button size="sm" icon={Upload} disabled={busy} onClick={() => input.current.click()}>
          {value ? 'Choose another' : 'Choose Excel file'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={TYPES}
          hidden
          onChange={(e) => {
            read(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {value?.sheets.map((s, i) => (
        <SheetPreview key={s.sheet.name} item={s} many={value.sheets.length > 1} onChange={(patch) => change(i, patch)} />
      ))}
    </div>
  );
}

function SheetPreview({ item, many, onChange }) {
  const { sheet, found, include } = item;
  const chooseHeader = async (row) => {
    const { sheetTable } = await import('../../utils/sheetTable');
    onChange({ found: sheetTable(sheet, { headerRow: row }), headerRow: row });
  };
  const headerRow = item.headerRow ?? found.headerRow;
  const headerOptions = [
    { value: -1, label: 'No headings in this sheet' },
    ...sheet.rows.slice(0, 40).flatMap((row, r) => {
      const text = (row || []).flatMap((c) => (c ? [c.text.replace(/\s+/g, ' ')] : [])).join(', ');
      return text ? [{ value: r, label: `Row ${r + 1}: ${text.length > 60 ? `${text.slice(0, 60)}…` : text}` }] : [];
    }),
  ];
  const headings = found ? found.rows.filter(isSection).length : 0;

  return (
    <section className={cx('sheet', !include && 'is-off')} aria-label={sheet.name}>
      {many && (
        <div className="sheet__head">
          <span className="sheet__name">{sheet.name}</span>
          <button type="button" role="switch" className="switch" aria-checked={include} aria-label={`Add ${sheet.name}`} onClick={() => onChange({ include: !include })}>
            <span className="switch__thumb" />
          </button>
        </div>
      )}
      {include && (
        <>
          <div className="form-grid">
            <Field label="Table title">
              <input className="input" value={item.title} maxLength={TABLE_LIMITS.title} onChange={(e) => onChange({ title: e.target.value })} />
            </Field>
            <Field label="Subtitle">
              <input className="input" value={item.subtitle} maxLength={TABLE_LIMITS.subtitle} placeholder="Optional" onChange={(e) => onChange({ subtitle: e.target.value })} />
            </Field>
          </div>
          <Field label="Column headings are in">
            <Select value={headerRow} options={headerOptions} onChange={chooseHeader} />
          </Field>
          {found ? (
            <>
              <p className="hint">
                {plural(found.count, 'row')}, {plural(found.columns.length, 'column')}
                {headings > 0 && `, ${plural(headings, 'section')}`}
                {found.left > 0 && `. Only the first ${TABLE_LIMITS.rows} rows are added`}
              </p>
              <div className="sheet__preview">
                <table>
                  <thead>
                    <tr>
                      {found.columns.map((c) => (
                        <th key={c.id}>{c.name}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {found.rows.slice(0, PREVIEW_ROWS).map((r, i) => (
                      <tr key={i}>
                        {isSection(r) ? (
                          <th colSpan={found.columns.length}>{r.section}</th>
                        ) : (
                          found.columns.map((c) => <td key={c.id}>{cellText(c, r.cells[c.id])}</td>)
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <p className="field__error">There are no rows below this one.</p>
          )}
        </>
      )}
    </section>
  );
}
