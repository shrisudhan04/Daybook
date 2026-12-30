import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Cloud, FileSpreadsheet, Laptop, Link2, PanelRight } from 'lucide-react';
import { addTables } from '../../services/moduleService';
import { canLinkExcel, chooseExcelFile, createLinkedTables } from '../../services/excelLinkService';
import { createOnlineTables, openOnlineFile } from '../../services/onlineExcelService';
import { linkName } from '../../services/documentService';
import { updateSettings } from '../../services/settingsService';
import { REDIRECTS, microsoftAccount, microsoftAppId, signInMicrosoft } from '../../platform/microsoft';
import { platform } from '../../platform/alerts';
import { openLink } from '../../platform/files';
import { requirePremium, useUnlocked } from '../../premium/usePremium';
import { PremiumBadge } from '../../premium/PremiumUI';
import { Button } from '../ui/Button';
import { Field } from '../ui/Field';
import { FormDialog } from './FormDialog';
import { LinkField, TitleFields } from './ModuleDialogs';
import { SheetSwitches } from './SheetSwitches';

/** The Onedesk panel's page: how to add it to Excel. */
const EXCEL_PANEL_URL = 'https://shrisudhan04.github.io/Daybook/excel/';

/** Where the file can be. All but 'link' keep a table and the file the same, which is part of Premium. */
const PLACES = [
  { value: 'file', icon: Laptop, tone: 'blue', label: 'On this PC', hint: 'Changes go both ways' },
  { value: 'panel', icon: PanelRight, tone: 'green', label: 'Already open in Excel', hint: 'Link it from inside Excel, with the Onedesk panel' },
  { value: 'online', icon: Cloud, tone: 'teal', label: 'In OneDrive or SharePoint', hint: 'Changes go both ways. Needs a Microsoft sign-in' },
  { value: 'link', icon: Link2, tone: 'violet', label: 'Just keep a link', hint: 'Opens the file, no table. Google Sheets too' },
];
/** On a phone or in the browser, files on a PC are out of reach: say where to link them. */
const AWAY = { label: 'On your PC', hint: 'Linked in the Onedesk app for Windows' };

const TITLES = { file: 'Link a file on this PC', panel: 'Link from inside Excel', online: 'Link a file in OneDrive or SharePoint', link: 'Keep a link' };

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
function OnlineFilePicker({ onPanel, file, onFile, sheets, onSheets, onTitle }) {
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
        <p className="hint">
          No Microsoft app ID?{' '}
          <button type="button" className="link-button" onClick={onPanel}>
            Link it from inside Excel
          </button>{' '}
          instead: nothing to set up at Microsoft.
        </p>
      )}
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

/** The first question: where the file is. */
function Places({ onPick }) {
  const premium = useUnlocked('excel');
  return (
    <ul className="excel-places">
      {PLACES.map((p) => {
        const { label, hint } = p.value === 'file' && !canLinkExcel() ? AWAY : p;
        return (
          <li key={p.value}>
            <button type="button" className="excel-place" aria-label={label} onClick={() => (p.value === 'link' || requirePremium('excel')) && onPick(p.value)}>
              <span className={`menu-ico menu-ico--${p.tone} excel-place__icon`} aria-hidden>
                <p.icon size={18} />
              </span>
              <span className="excel-place__text">
                <span className="excel-place__label">
                  {label} {!premium && p.value !== 'link' && <PremiumBadge compact />}
                </span>
                <span className="excel-place__hint">{hint}</span>
              </span>
              <ChevronRight size={16} aria-hidden className="excel-place__go" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/**
 * Links an Excel file to a module: first where the file is, then only what that needs. Each chosen sheet becomes a
 * table that changes together with the file; 'Just keep a link' makes a card that opens the file.
 */
export function LinkExcelDialog({ moduleId, moduleTitle, onClose, onAdded }) {
  const [place, setPlace] = useState(null);
  const [form, setForm] = useState({ title: '', subtitle: '' });
  const [link, setLink] = useState('');
  const [file, setFile] = useState(null);
  const [sheets, setSheets] = useState([]);
  const [problem, setProblem] = useState('');
  const named = useRef(''); // the title taken from the file: another file's replaces it, a typed one stays
  const body = useRef(null);

  // Each step starts on its first field or button, for the keyboard and screen readers.
  const shown = useRef(place);
  useEffect(() => {
    if (shown.current === place) return;
    shown.current = place;
    (body.current?.querySelector('input, button') || body.current)?.focus(); // the box itself while a step still loads
  }, [place]);

  const takeTitle = (title) => {
    setForm((f) => (!f.title.trim() || f.title === named.current ? { ...f, title } : f));
    named.current = title;
  };

  const choose = async () => {
    setProblem('');
    try {
      const picked = await chooseExcelFile();
      if (!picked) return;
      const visible = picked.sheets.filter((s) => !s.hidden);
      const chosen = (visible.length ? visible : picked.sheets).map((s) => s.name);
      const only = chosen.length === 1 && picked.sheets.find((s) => s.name === chosen[0]);
      setFile(picked);
      setSheets(chosen);
      takeTitle((only && only.found.title) || picked.name.replace(/\.[^.]+$/, ''));
    } catch (err) {
      setProblem(err.message);
    }
  };

  const go = (next) => {
    setPlace(next);
    setFile(null);
    setSheets([]);
    setProblem('');
    setForm({ title: '', subtitle: '' });
    named.current = '';
    if (next === 'file' && canLinkExcel()) choose();
  };

  const away = place === 'file' && !canLinkExcel();
  const syncs = (place === 'file' && !away) || place === 'online';
  const saves = syncs || place === 'link';

  const save = async () => {
    if (place === 'file') return onAdded((await createLinkedTables(moduleId, file, sheets, form))[0]);
    if (place === 'online') return onAdded((await createOnlineTables(moduleId, file, sheets, form))[0]);
    return onAdded((await addTables(moduleId, [{ ...form, title: form.title.trim() || linkName(link.trim()), link }]))[0]);
  };

  return (
    <FormDialog
      title={place ? (away ? 'Link a file on your PC' : TITLES[place]) : 'Where is your Excel file?'}
      saveLabel={saves ? (place === 'link' ? 'Add link' : sheets.length > 1 ? `Link ${sheets.length} sheets` : 'Link file') : null}
      ready={place === 'link' ? !!link.trim() : syncs && !!file && sheets.length > 0}
      onBack={place ? () => go(null) : undefined}
      onClose={onClose}
      onSave={save}
    >
      <div ref={body} tabIndex={-1} className="excel-step">
        {!place && <Places onPick={go} />}

        {away && (
          <ol className="excel-steps">
            <li>Open the Onedesk app on your Windows PC, signed in with the same account.</li>
            <li>
              Go to the module <strong>{moduleTitle}</strong> and choose <strong>Add › Link Excel file</strong>, then <strong>On this PC</strong>.
            </li>
            <li>The table shows here too. Changes made here reach the file when Onedesk runs on that PC.</li>
          </ol>
        )}

        {place === 'panel' && (
          <>
            <ol className="excel-steps">
              <li>
                Only the first time: add the Onedesk panel to Excel on a computer.{' '}
                <button type="button" className="link-button" onClick={() => openLink(EXCEL_PANEL_URL)}>
                  Show me how
                </button>
              </li>
              <li>
                In your workbook, press <strong>Onedesk</strong> on Excel’s Home tab.
              </li>
              <li>
                Choose <strong>Link sheets</strong>, then the module <strong>{moduleTitle}</strong>. The tables appear here.
              </li>
            </ol>
            <p className="hint">Changes go both ways while the workbook is open with the panel.</p>
          </>
        )}

        {place === 'file' && !away && (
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

        {place === 'online' && <OnlineFilePicker onPanel={() => go('panel')} file={file} onFile={setFile} sheets={sheets} onSheets={setSheets} onTitle={takeTitle} />}

        {place === 'link' && <LinkField value={link} onChange={setLink} />}

        {((syncs && file) || place === 'link') && <TitleFields value={form} onChange={setForm} example={place === 'link' ? 'Leave empty to use the file’s name' : 'Open points'} />}

        {place === 'file' && !away && (
          <p className="hint">Changes go both ways while Onedesk runs on this PC. A file in your OneDrive folder works too. A copy is kept before each change.</p>
        )}
        {place === 'online' && (
          <p className="hint">In Excel or OneDrive, use Share → Copy link. Changes go both ways within a minute, even while others have the file open.</p>
        )}
      </div>
    </FormDialog>
  );
}
