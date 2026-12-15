import { useState } from 'react';
import { addTables, createModule, renameEntry } from '../../services/moduleService';
import { TABLE_LIMITS } from '../../utils/tables';
import { plural } from '../../utils/cx';
import { Field } from '../ui/Field';
import { ExcelPicker, tableCount, tablesFrom } from './ExcelPicker';
import { FormDialog } from './FormDialog';
import { Segmented } from '../ui/Segmented';
import { Select } from '../ui/Select';
import { Button } from '../ui/Button';
import { FileSpreadsheet } from 'lucide-react';
import { canLinkExcel, chooseExcelFile, createLinkedTable } from '../../services/excelLinkService';
import { linkName } from '../../services/documentService';

const TABLE_KINDS = [
  { value: 'table', label: 'Table' },
  { value: 'link', label: 'Online link' },
];

function LinkField({ value, onChange, autoFocus }) {
  return (
    <Field label="Link" hint="The share link of an Excel file in OneDrive or SharePoint, or of a Google Sheet. It opens where it lives, so it always shows the latest changes made online.">
      <input
        className="input"
        type="url"
        inputMode="url"
        value={value}
        placeholder="https://…"
        onChange={(e) => onChange(e.target.value)}
        {...(autoFocus ? { 'data-autofocus': true } : {})}
      />
    </Field>
  );
}

function TitleFields({ value, onChange, example }) {
  return (
    <>
      <Field label="Title">
        <input
          className="input input--title"
          value={value.title}
          maxLength={TABLE_LIMITS.title}
          placeholder={example}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          data-autofocus
        />
      </Field>
      <Field label="Subtitle">
        <input
          className="input"
          value={value.subtitle}
          maxLength={TABLE_LIMITS.subtitle}
          placeholder="Optional"
          onChange={(e) => onChange({ ...value, subtitle: e.target.value })}
        />
      </Field>
    </>
  );
}

/** A new module: a title and subtitle, and its tables straight away when you add an Excel file. */
export function NewModuleDialog({ onClose, onCreated }) {
  const [form, setForm] = useState({ title: '', subtitle: '' });
  const [excel, setExcel] = useState(null);
  const count = tableCount(excel);
  return (
    <FormDialog
      title="New module"
      size="lg"
      saveLabel={count ? `Create module with ${plural(count, 'table')}` : 'Create module'}
      ready={!!form.title.trim()}
      onClose={onClose}
      onSave={async () => {
        const tables = excel ? await tablesFrom(excel) : [];
        onCreated((await createModule({ ...form, tables })).module);
      }}
    >
      <TitleFields value={form} onChange={setForm} example="Website changes" />
      <ExcelPicker
        label="Start from Excel files (optional)"
        value={excel}
        onChange={(next) => {
          setExcel(next);
          if (next && !form.title.trim()) setForm((f) => ({ ...f, title: next.title }));
        }}
      />
    </FormDialog>
  );
}

/** Adds the tables of one or more Excel files to a module. */
export function UploadDialog({ moduleId, onClose, onAdded }) {
  const [excel, setExcel] = useState(null);
  const count = tableCount(excel);
  return (
    <FormDialog
      title="Import Excel files"
      size="lg"
      saveLabel={count > 1 ? `Add ${count} tables` : 'Add table'}
      ready={count > 0}
      onClose={onClose}
      onSave={async () => {
        const added = await addTables(moduleId, await tablesFrom(excel));
        onAdded(added.length === 1 ? added[0] : null);
      }}
    >
      <ExcelPicker value={excel} onChange={setExcel} />
    </FormDialog>
  );
}

export function NewTableDialog({ moduleId, onClose, onAdded }) {
  const [form, setForm] = useState({ title: '', subtitle: '' });
  const [kind, setKind] = useState('table');
  const [link, setLink] = useState('');
  const [file, setFile] = useState(null);
  const [sheet, setSheet] = useState('');
  const [problem, setProblem] = useState('');
  const online = kind === 'link';
  const linked = kind === 'file';
  const kinds = canLinkExcel() ? [...TABLE_KINDS, { value: 'file', label: 'Excel file on this PC' }] : TABLE_KINDS;

  const choose = async () => {
    setProblem('');
    try {
      const picked = await chooseExcelFile();
      if (!picked) return;
      const first = picked.sheets.find((s) => !s.hidden) || picked.sheets[0];
      setFile(picked);
      setSheet(first.name);
      setForm((f) => ({ ...f, title: f.title.trim() ? f.title : first.found.title || picked.name.replace(/\.[^.]+$/, '') }));
    } catch (err) {
      setProblem(err.message);
    }
  };

  return (
    <FormDialog
      title="New table"
      saveLabel={online ? 'Add link' : linked ? 'Link file' : 'Create table'}
      ready={online ? !!link.trim() : linked ? !!file && !!sheet : !!form.title.trim()}
      onClose={onClose}
      onSave={async () => {
        if (linked) return onAdded(await createLinkedTable(moduleId, file, sheet, form));
        const entry = online ? { ...form, title: form.title.trim() || linkName(link.trim()), link } : form;
        return onAdded((await addTables(moduleId, [entry]))[0]);
      }}
    >
      <Segmented label="Kind of table" value={kind} onChange={setKind} options={kinds} className="table-kind segmented--scroll" />
      {online && <LinkField value={link} onChange={setLink} />}
      {linked && (
        <>
          <Field label="Excel file" error={problem || undefined}>
            <div className="excel-pick">
              <Button icon={FileSpreadsheet} onClick={choose}>
                {file ? 'Choose another file' : 'Choose Excel file'}
              </Button>
              {file && <span className="excel-pick__name">{file.name}</span>}
            </div>
          </Field>
          {file && file.sheets.length > 1 && (
            <Field label="Sheet">
              <Select value={sheet} options={file.sheets.map((s) => ({ value: s.name, label: s.name }))} onChange={setSheet} />
            </Field>
          )}
        </>
      )}
      <TitleFields value={form} onChange={setForm} example={online ? 'Budget 2027' : 'Open points'} />
      <p className="hint">
        {online
          ? 'Leave the title empty to use the file’s name from the link.'
          : linked
            ? 'Pick the file in your OneDrive folder. Changes go both ways: made in Excel, they show here; made here, on your phone too, Onedesk writes them into the file while it runs on this PC. A copy of the file is kept before each change.'
            : 'It starts with the columns Item, Status and Remarks. You can change them afterwards.'}
      </p>
    </FormDialog>
  );
}

/** Title and subtitle of a module or table that already exists. */
export function RenameDialog({ entry, onClose }) {
  const [form, setForm] = useState({ title: entry.title, subtitle: entry.subtitle || '' });
  const [link, setLink] = useState(entry.link || '');
  return (
    <FormDialog
      title={entry.kind === 'module' ? 'Edit module' : entry.link ? 'Edit online table' : 'Edit table'}
      saveLabel="Save"
      ready={!!form.title.trim() && (!entry.link || !!link.trim())}
      onClose={onClose}
      onSave={() => renameEntry(entry.id, entry.link ? { ...form, link } : form)}
    >
      <TitleFields value={form} onChange={setForm} />
      {entry.link && <LinkField value={link} onChange={setLink} />}
    </FormDialog>
  );
}
