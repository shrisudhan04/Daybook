import { useEffect, useState } from 'react';
import { addTables, createModule, renameEntry } from '../../services/moduleService';
import { TABLE_LIMITS } from '../../utils/tables';
import { plural } from '../../utils/cx';
import { Field } from '../ui/Field';
import { ExcelPicker, tableCount, tablesFrom } from './ExcelPicker';
import { FormDialog } from './FormDialog';
import { Segmented } from '../ui/Segmented';
import { Button } from '../ui/Button';
import { FileSpreadsheet } from 'lucide-react';
import { canLinkExcel, chooseExcelFile, createLinkedTables } from '../../services/excelLinkService';
import { cx } from '../../utils/cx';
import { linkName } from '../../services/documentService';
import { createOnlineTables, openOnlineFile } from '../../services/onlineExcelService';
import { REDIRECTS, microsoftAccount, microsoftAppId, signInMicrosoft } from '../../platform/microsoft';
import { updateSettings } from '../../services/settingsService';
import { platform } from '../../platform/alerts';

const TABLE_KINDS = [
  { value: 'table', label: 'Table' },
  { value: 'link', label: 'Online link' },
  { value: 'online', label: 'Excel online' },
];

/** Switches to choose which sheets of a file become tables. */
function SheetSwitches({ file, value, onChange }) {
  return (
    <Field label="Sheets to link">
      <ul className="excel-sheets">
        {file.sheets.map((s) => {
          const on = value.includes(s.name);
          const flip = () => onChange(on ? value.filter((n) => n !== s.name) : file.sheets.map((x) => x.name).filter((n) => n === s.name || value.includes(n)));
          return (
            <li key={s.name} className={cx('excel-sheets__row', !on && 'is-off')}>
              <span className="excel-sheets__name">
                {s.name}
                <span className="excel-sheets__facts"> · {plural(s.found.lines.filter((l) => !('section' in l)).length, 'row')}</span>
              </span>
              <button type="button" role="switch" className="switch" aria-checked={on} aria-label={`Link ${s.name}`} onClick={flip}>
                <span className="switch__thumb" />
              </button>
            </li>
          );
        })}
      </ul>
    </Field>
  );
}

/** The steps for a Microsoft app ID, which Onedesk needs to reach Excel files online. */
function AppIdSteps() {
  return (
    <details className="ms-steps">
      <summary>How to get one (about 5 minutes, free)</summary>
      <ol>
        <li>Open portal.azure.com, sign in, and go to <strong>App registrations → New registration</strong>.</li>
        <li>Name it Onedesk. Under who can use it, choose <strong>Accounts in any organizational directory and personal Microsoft accounts</strong>. Register.</li>
        <li>
          In <strong>Authentication → Add a platform → Mobile and desktop applications</strong>, add these two addresses:{' '}
          <code>{REDIRECTS.windows}</code> and <code>{REDIRECTS.android}</code>.
        </li>
        {platform === 'web' && (
          <li>
            For this web version, also add the platform <strong>Single-page application</strong> with <code>{REDIRECTS.web}</code>.
          </li>
        )}
        <li>In <strong>API permissions → Add a permission → Microsoft Graph → Delegated</strong>, add <strong>Files.ReadWrite.All</strong>.</li>
        <li>Copy the <strong>Application (client) ID</strong> from Overview and paste it here.</li>
      </ol>
    </details>
  );
}

/** Linking an Excel file online: the app ID once, a Microsoft sign-in once per device, then the file's link. */
function OnlineFilePicker({ file, onFile, sheets, onSheets, onTitle }) {
  const [link, setLink] = useState('');
  const [appId, setAppId] = useState(null);
  const [typedId, setTypedId] = useState('');
  const [account, setAccount] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    microsoftAppId().then(setAppId);
    microsoftAccount().then(setAccount);
  }, []);

  const open = async () => {
    setProblem('');
    setBusy(true);
    try {
      if (!appId) {
        const id = typedId.trim();
        if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('The app ID looks like 1a2b3c4d-… (36 letters, numbers and dashes).');
        await updateSettings({ msAppId: id });
        setAppId(id);
      }
      if (!account) setAccount(await signInMicrosoft());
      let opened;
      try {
        opened = await openOnlineFile(link);
      } catch (err) {
        if (err.code !== 'ms-sign-in') throw err;
        setAccount(await signInMicrosoft());
        opened = await openOnlineFile(link);
      }
      const shown = opened.sheets.filter((s) => !s.hidden);
      const chosen = (shown.length ? shown : opened.sheets).map((s) => s.name);
      onFile(opened);
      onSheets(chosen);
      const only = chosen.length === 1 && opened.sheets.find((s) => s.name === chosen[0]);
      onTitle((only && only.found.title) || opened.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  if (appId === null) return null;
  return (
    <>
      {!appId && (
        <Field label="Microsoft app ID" hint="Needed once, for all your devices: it lets Onedesk ask Microsoft for your files.">
          <input className="input" value={typedId} placeholder="1a2b3c4d-…" onChange={(e) => setTypedId(e.target.value)} />
          <AppIdSteps />
        </Field>
      )}
      <Field label="Share link of the Excel file" error={problem || undefined}>
        <div className="excel-pick">
          <input
            className="input"
            type="url"
            inputMode="url"
            value={link}
            placeholder="https://…sharepoint.com/… or https://1drv.ms/…"
            onChange={(e) => setLink(e.target.value)}
            data-autofocus
          />
          <Button icon={FileSpreadsheet} disabled={busy || !link.trim() || (!appId && !typedId.trim())} onClick={open}>
            {busy ? 'Opening…' : file ? 'Open again' : 'Open file'}
          </Button>
        </div>
      </Field>
      {account && (
        <p className="hint">
          Microsoft: {account.email || account.name}
          {file && <> · <strong>{file.name}</strong></>}
        </p>
      )}
      {file && file.sheets.length > 1 && <SheetSwitches file={file} value={sheets} onChange={onSheets} />}
    </>
  );
}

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
  const [sheets, setSheets] = useState([]);
  const [problem, setProblem] = useState('');
  const online = kind === 'link';
  const linked = kind === 'file';
  const cloud = kind === 'online';
  const kinds = canLinkExcel() ? [...TABLE_KINDS, { value: 'file', label: 'Excel file on this PC' }] : TABLE_KINDS;

  const choose = async () => {
    setProblem('');
    try {
      const picked = await chooseExcelFile();
      if (!picked) return;
      const shown = picked.sheets.filter((s) => !s.hidden);
      const chosen = (shown.length ? shown : picked.sheets).map((s) => s.name);
      setFile(picked);
      setSheets(chosen);
      const only = chosen.length === 1 && picked.sheets.find((s) => s.name === chosen[0]);
      setForm((f) => ({ ...f, title: f.title.trim() ? f.title : (only && only.found.title) || picked.name.replace(/\.[^.]+$/, '') }));
    } catch (err) {
      setProblem(err.message);
    }
  };

  return (
    <FormDialog
      title="New table"
      saveLabel={online ? 'Add link' : linked || cloud ? (sheets.length > 1 ? `Link ${sheets.length} sheets` : 'Link file') : 'Create table'}
      ready={online ? !!link.trim() : linked || cloud ? !!file && sheets.length > 0 : !!form.title.trim()}
      onClose={onClose}
      onSave={async () => {
        if (linked) return onAdded((await createLinkedTables(moduleId, file, sheets, form))[0]);
        if (cloud) return onAdded((await createOnlineTables(moduleId, file, sheets, form))[0]);
        const entry = online ? { ...form, title: form.title.trim() || linkName(link.trim()), link } : form;
        return onAdded((await addTables(moduleId, [entry]))[0]);
      }}
    >
      <Segmented
        label="Kind of table"
        value={kind}
        onChange={(next) => {
          if ((next === 'online') !== cloud || (next === 'file') !== linked) {
            setFile(null);
            setSheets([]);
          }
          setKind(next);
        }}
        options={kinds}
        className="table-kind segmented--scroll"
      />
      {cloud && (
        <OnlineFilePicker
          file={file}
          onFile={setFile}
          sheets={sheets}
          onSheets={setSheets}
          onTitle={(title) => setForm((f) => ({ ...f, title: f.title.trim() ? f.title : title }))}
        />
      )}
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
          {file && file.sheets.length > 1 && <SheetSwitches file={file} value={sheets} onChange={setSheets} />}
        </>
      )}
      <TitleFields value={form} onChange={setForm} example={online ? 'Budget 2027' : 'Open points'} />
      <p className="hint">
        {online
          ? 'Leave the title empty to use the file’s name from the link. It only opens the file; for a table that changes with it, choose Excel online.'
          : cloud
            ? (sheets.length > 1 ? 'Each sheet becomes a table, with the sheets as tabs under it, as in Excel. ' : '') +
              'Use the link from Share → Copy link in Excel or OneDrive. Changes go both ways, even while others have the file open: made in Excel, they show here within a minute; made here, they go into the file. Nothing is kept on this device.'
            : linked
            ? (sheets.length > 1 ? 'Each sheet becomes a table, with the sheets as tabs under it, as in Excel. ' : '') + 'Pick the file in your OneDrive folder. Changes go both ways: made in Excel, they show here; made here, on your phone too, Onedesk writes them into the file while it runs on this PC. A copy of the file is kept before each change.'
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
