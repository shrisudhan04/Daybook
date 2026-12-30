import { useRef, useState } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import { cellText, isSection, sameText, TABLE_LIMITS } from '../../utils/tables';
import { cx, plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { Select } from '../ui/Select';
import { PremiumBadge } from '../../premium/PremiumUI';
import { openUpgrade, useUnlocked } from '../../premium/usePremium';

const TYPES = '.xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const PREVIEW_ROWS = 6;

const plainName = (name) => name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
const isPlainSheetName = (name) => /^(sheet|table|feuil|tabelle)\s*\d*$/i.test(name.trim());

/** Reads an Excel file into { fileName, title, sheets }. The reader is loaded the first time it is needed. */
async function readExcel(file) {
  const [{ readWorkbook }, { sheetTable }] = await Promise.all([import('../../utils/xlsx'), import('../../utils/sheetTable')]);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const sheets = readWorkbook(bytes).flatMap((sheet) => {
    const found = sheetTable(sheet);
    return found ? [{ sheet, found, bytes, include: !sheet.hidden }] : [];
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

/** Several files as one: { fileName, title, sheets, problems }, with the files that can't be read in `problems`. */
async function readFiles(files) {
  const read = [];
  const problems = [];
  for (const file of files) {
    try {
      read.push(await readExcel(file));
    } catch (err) {
      problems.push(files.length > 1 ? `${file.name}: ${err.message}` : err.message);
    }
  }
  if (!read.length) throw new Error(problems.join(' '));
  return {
    title: read[0].title,
    fileName: read.map((f) => f.fileName).join(', '),
    sheets: read.flatMap((f, i) => f.sheets.map((s) => ({ ...s, key: `${i}/${s.sheet.name}`, name: read.length > 1 ? `${f.fileName}: ${s.sheet.name}` : s.sheet.name }))),
    problems,
  };
}

/** Brings the pictures of the file into the tables just added from it (`tables` as tablesFrom gave them). */
export async function picturesFrom(tables, added) {
  const made = tables.flatMap((t, i) => (t.from && added[i] ? [{ entry: added[i], ...t.from }] : []));
  if (made.length) await (await import('../../services/excelPictures')).bringNewPictures(made);
}

/** The tables to add, ready for moduleService. */
export async function tablesFrom(excel) {
  const { tableFromSheet } = await import('../../utils/sheetTable');
  return excel.sheets
    .filter((s) => s.include && s.found)
    .map((s) => ({ title: s.title.trim() || s.sheet.name, subtitle: s.subtitle, table: tableFromSheet(s.found), from: { bytes: s.bytes, sheetName: s.sheet.name, found: s.found } }));
}

export const tableCount = (excel) => excel?.sheets.filter((s) => s.include && s.found).length ?? 0;

/**
 * Choose Excel files, then check the tables found in them before anything is saved.
 * With `single`, the title of a table, you choose one file and one sheet of it instead.
 */
export function ExcelPicker(props) {
  const unlocked = useUnlocked('excel');
  if (!unlocked) return <ExcelLocked label={props.label ?? (props.single ? 'Excel file' : 'Excel files')} />;
  return <ExcelPickerOpen {...props} />;
}

/** For a free account: where the Excel drop box would be. */
function ExcelLocked({ label }) {
  return (
    <div className="excel">
      <span className="field__label">{label}</span>
      <div className="excel-locked">
        <PremiumBadge />
        <span>Importing Excel files is part of Premium.</span>
        <Button size="sm" onClick={() => openUpgrade('excel')}>
          Get Premium
        </Button>
      </div>
    </div>
  );
}

function ExcelPickerOpen({ value, onChange, single, label = single ? 'Excel file' : 'Excel files' }) {
  const input = useRef(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const read = async (list) => {
    const files = [...(list || [])].slice(0, single ? 1 : undefined);
    if (!files.length || busy) return;
    setBusy(true);
    setError('');
    try {
      const { problems, ...excel } = await readFiles(files);
      if (single) {
        const best = excel.sheets.find((s) => sameText(s.title, single) || sameText(s.sheet.name, single)) || excel.sheets.find((s) => s.include);
        excel.sheets = excel.sheets.map((s) => ({ ...s, include: s === best }));
      }
      onChange(excel);
      setError(problems.join(' '));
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
          read(e.dataTransfer.files);
        }}
      >
        <FileSpreadsheet size={22} aria-hidden />
        <p className="excel__name">{busy ? 'Reading…' : value ? value.fileName : single ? 'Columns with the same name are matched.' : 'Every sheet becomes a table. You can choose several files.'}</p>
        <Button size="sm" icon={Upload} disabled={busy} onClick={() => input.current.click()}>
          {value ? 'Choose again' : single ? 'Choose Excel file' : 'Choose Excel files'}
        </Button>
        <input
          ref={input}
          type="file"
          accept={TYPES}
          multiple={!single}
          hidden
          onChange={(e) => {
            read(e.target.files);
            e.target.value = '';
          }}
        />
      </div>
      {error && (
        <p className="field__error" role="alert">
          {error}
        </p>
      )}
      {single && value?.sheets.length > 1 && (
        <Field label="Sheet">
          <Select
            value={value.sheets.find((s) => s.include).key}
            options={value.sheets.map((s) => ({ value: s.key, label: s.name }))}
            onChange={(key) => onChange({ ...value, sheets: value.sheets.map((s) => ({ ...s, include: s.key === key })) })}
          />
        </Field>
      )}
      {value?.sheets.map(
        (s, i) =>
          (!single || s.include) && <SheetPreview key={s.key} item={s} many={!single && value.sheets.length > 1} titled={!single} onChange={(patch) => change(i, patch)} />,
      )}
    </div>
  );
}

function SheetPreview({ item, many, titled, onChange }) {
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
    <section className={cx('sheet', !include && 'is-off')} aria-label={item.name}>
      {many && (
        <div className="sheet__head">
          <span className="sheet__name">{item.name}</span>
          <button type="button" role="switch" className="switch" aria-checked={include} aria-label={`Add ${item.name}`} onClick={() => onChange({ include: !include })}>
            <span className="switch__thumb" />
          </button>
        </div>
      )}
      {include && (
        <>
          {titled && (
            <div className="form-grid">
              <Field label="Table title">
                <input className="input" value={item.title} maxLength={TABLE_LIMITS.title} onChange={(e) => onChange({ title: e.target.value })} />
              </Field>
              <Field label="Subtitle">
                <input className="input" value={item.subtitle} maxLength={TABLE_LIMITS.subtitle} placeholder="Optional" onChange={(e) => onChange({ subtitle: e.target.value })} />
              </Field>
            </div>
          )}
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
