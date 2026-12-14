import { useState } from 'react';
import { addTables, createModule, renameEntry } from '../../services/moduleService';
import { TABLE_LIMITS } from '../../utils/tables';
import { plural } from '../../utils/cx';
import { Field } from '../ui/Field';
import { ExcelPicker, tableCount, tablesFrom } from './ExcelPicker';
import { FormDialog } from './FormDialog';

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
  return (
    <FormDialog
      title="New table"
      saveLabel="Create table"
      ready={!!form.title.trim()}
      onClose={onClose}
      onSave={async () => onAdded((await addTables(moduleId, [form]))[0])}
    >
      <TitleFields value={form} onChange={setForm} example="Open points" />
      <p className="hint">It starts with the columns Item, Status and Remarks. You can change them afterwards.</p>
    </FormDialog>
  );
}

/** Title and subtitle of a module or table that already exists. */
export function RenameDialog({ entry, onClose }) {
  const [form, setForm] = useState({ title: entry.title, subtitle: entry.subtitle || '' });
  return (
    <FormDialog
      title={entry.kind === 'module' ? 'Edit module' : 'Edit table'}
      saveLabel="Save"
      ready={!!form.title.trim()}
      onClose={onClose}
      onSave={() => renameEntry(entry.id, form)}
    >
      <TitleFields value={form} onChange={setForm} />
    </FormDialog>
  );
}
