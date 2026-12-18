import { useEffect, useMemo, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { FileSpreadsheet, LogOut, RefreshCw, TriangleAlert, Unlink } from 'lucide-react';
import { db } from '../db/database';
import { Button, IconButton } from '../components/ui/Button';
import { Field } from '../components/ui/Field';
import { Select } from '../components/ui/Select';
import { SheetSwitches } from '../components/modules/SheetSwitches';
import { SignInForm } from '../components/sync/SignInForm';
import { useSyncState } from '../components/sync/SyncPanel';
import { usePremium } from '../premium/usePremium';
import { isUnlocked, refreshPremium } from '../premium/premiumService';
import ClaimData from '../pages/ClaimData';
import { setHomePage, signOutAndClear, startSync } from '../sync/syncService';
import { dropAddedStatus } from '../services/addedStatusCleanup';
import { createModule } from '../services/moduleService';
import { createSheetTables, sheetsOf } from '../services/sheetLinks';
import { useTheme } from '../hooks/useTheme';
import { plural } from '../utils/cx';
import { ensureWorkbookId, followSavedName, inExcel, isThisWorkbook, savedName, workbookId, workbookLinks, workbookName, workbookSource } from './excelWorkbook';

/** While the workbook was never saved, Excel gives it no name: say so, so the tables don't get a made-up one. */
function UnsavedNote() {
  if (savedName()) return null;
  return (
    <p className="addin__note" role="note">
      This workbook has no name yet. Save it first (<strong>File → Save As</strong>), so Onedesk calls its tables by the file’s name. If you link it now, they take the name once you save.
    </p>
  );
}

const logo = `${import.meta.env.BASE_URL}icon-192.png`;
const NEW_MODULE = '__new__';

const since = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

function Card({ title, lead, children }) {
  return (
    <main className="sign-in addin">
      <section className="sign-in__card addin__card">
        <img className="sign-in__logo" src={logo} alt="" width="40" height="40" />
        <h1 className="sign-in__title sign-in__title--sm">{title}</h1>
        {lead && <p className="sign-in__lead">{lead}</p>}
        {children}
      </section>
    </main>
  );
}

/** Opened outside Excel: how to add the panel to Excel. */
function HowToAdd() {
  const manifest = `${import.meta.env.BASE_URL}manifest.xml`;
  return (
    <Card title="Onedesk for Excel" lead="A panel inside Excel that keeps sheets of a workbook and your Onedesk tables the same, both ways.">
      <ol className="addin__steps">
        <li>
          Download <a href={manifest} download="onedesk-excel.xml">the Onedesk add-in file</a>.
        </li>
        <li>Open your workbook in Excel on the web (office.com) or in Excel on the PC.</li>
        <li>
          Go to <strong>Home → Add-ins → More add-ins → My add-ins → Upload my add-in</strong> (in some versions: <strong>Insert → Add-ins</strong>), and choose the file.
        </li>
        <li>Press <strong>Onedesk</strong> on the Home tab, sign in with your Onedesk email, and link the sheets.</li>
      </ol>
      <p className="hint">After that, the panel opens by itself with that workbook. Changes go both ways while the workbook is open with the panel.</p>
    </Card>
  );
}

/** The workbook's linked sheets, and linking more. */
function Workbook({ email }) {
  const [id, setId] = useState(workbookId);
  const tables = useLiveQuery(() => db.notes.filter((n) => n.kind === 'table' && isThisWorkbook(n) && !n.deletedAt).toArray(), [id]) || [];
  const modules = useLiveQuery(() => db.notes.filter((n) => n.kind === 'module' && !n.deletedAt).toArray(), []) || [];
  const [file, setFile] = useState(null);
  const [chosen, setChosen] = useState([]);
  const [moduleId, setModuleId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [, tick] = useState(0);

  useEffect(() => {
    workbookSource.watch(() => workbookLinks.soon());
    // The panel keeps its own copy of the tables: the Status Onedesk once added goes here too before the first round,
    // so this copy can't bring it back.
    dropAddedStatus()
      .catch(() => {})
      .finally(() => workbookLinks.start());
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => {
      clearInterval(t);
      workbookLinks.stop();
    };
  }, []);

  useEffect(() => {
    if (tables.length) followSavedName(tables).catch(() => {});
  }, [tables]);

  const linkedNames = useMemo(() => new Set(tables.map((t) => t.excel.sheet)), [tables]);
  const moduleOf = (t) => modules.find((m) => m.id === t.moduleId)?.title || 'a module';
  const moduleOptions = useMemo(
    () => [...modules.sort((a, b) => a.title.localeCompare(b.title)).map((m) => ({ value: m.id, label: m.title })), { value: NEW_MODULE, label: 'New module…' }],
    [modules],
  );

  const run = (fn) => async () => {
    setBusy(true);
    setProblem('');
    try {
      await fn();
    } catch (err) {
      setProblem(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startLinking = run(async () => {
    const sheets = (await sheetsOf(workbookSource)).filter((s) => !linkedNames.has(s.name));
    if (!sheets.length) throw new Error('Every sheet with a table in it is linked already.');
    const name = workbookName();
    setFile({ name, sheets });
    setChosen(sheets.filter((s) => !s.hidden).map((s) => s.name));
    // Sheets linked later go where the workbook's first ones are; otherwise the module is chosen, not guessed.
    setModuleId(tables[0]?.moduleId || '');
    setNewTitle(name.replace(/\.[^.]+$/, ''));
  });

  const link = run(async () => {
    let target = moduleId;
    if (!target) throw new Error('Choose the module the tables go into.');
    if (target === NEW_MODULE) {
      if (!newTitle.trim()) throw new Error('Name the new module.');
      target = (await createModule({ title: newTitle.trim() })).module.id;
    }
    const workbook = await ensureWorkbookId();
    setId(workbook);
    const group = tables[0]?.excel.group;
    const made = await createSheetTables(target, file, chosen, { title: file.name.replace(/\.[^.]+$/, '') }, { addin: { workbook } });
    // Sheets linked later join the workbook's first ones as tabs.
    if (group) {
      const { updateNote } = await import('../services/noteService');
      const top = Math.max(...tables.map((t) => t.excel.order ?? 0));
      for (const [i, t] of made.entries()) await updateNote(t.id, { excel: { ...t.excel, group, order: top + 1 + i, label: tables[0].excel.label } });
    }
    setFile(null);
    workbookLinks.soon(200);
  });

  const unlinkAll = run(async () => {
    for (const t of tables) await workbookLinks.unlink(t.id);
  });

  const target = moduleId === NEW_MODULE ? newTitle.trim() : modules.find((m) => m.id === moduleId)?.title;
  if (file)
    return (
      <Card title="Link sheets" lead={`From ${savedName() ? file.name : 'this workbook'}. Each sheet you choose becomes a table in Onedesk.`}>
        <div className="addin__form">
          <UnsavedNote />
          <SheetSwitches file={file} value={chosen} onChange={setChosen} />
          <Field label="Into the module">
            <Select value={moduleId} options={moduleOptions} onChange={setModuleId} placeholder="Choose a module" />
          </Field>
          {moduleId === NEW_MODULE && (
            <Field label="New module's name">
              <input className="input" value={newTitle} onChange={(e) => setNewTitle(e.target.value)} />
            </Field>
          )}
          {chosen.length > 0 && target && (
            <p className="addin__summary" role="status">
              {chosen.length > 1 ? `${chosen.length} sheets` : chosen[0]} → {chosen.length > 1 ? 'new tables' : 'a new table'} in {moduleId === NEW_MODULE ? 'the new module' : 'the module'} <strong>{target}</strong>
            </p>
          )}
          {problem && <p className="field__error" role="alert">{problem}</p>}
          <Button variant="primary" disabled={busy || !chosen.length || !target} onClick={link}>
            {busy ? 'Linking…' : target ? `Link into ${target}` : 'Choose a module'}
          </Button>
          <Button disabled={busy} onClick={() => setFile(null)}>
            Back
          </Button>
        </div>
      </Card>
    );

  return (
    <Card
      title={tables.length ? 'Linked to Onedesk' : 'Onedesk for Excel'}
      lead={
        tables.length
          ? 'Keep this panel open: while it is, changes go both ways. Changes made in Onedesk meanwhile come in when it opens again.'
          : 'Link sheets of this workbook to tables in Onedesk. Changes then go both ways while this panel is open.'
      }
    >
      {tables.length > 0 && (
        <ul className="addin__tables">
          {tables
            .sort((a, b) => (a.excel.order ?? 0) - (b.excel.order ?? 0))
            .map((t) => (
              <li key={t.id} className="addin__table">
                <FileSpreadsheet size={16} aria-hidden />
                <span>
                  <strong>{t.excel.sheet}</strong>
                  <span className="hint">
                    {' '}
                    · {plural(t.table.rows.filter((r) => !r.deletedAt && !('section' in r && r.section)).length, 'row')} in {moduleOf(t)}
                    {t.excel.syncedAt && ` · matched ${since(t.excel.syncedAt)}`}
                  </span>
                  {t.excel.problem && (
                    <span className="excel-bar__problem">
                      <TriangleAlert size={14} aria-hidden /> {t.excel.problem}
                    </span>
                  )}
                </span>
              </li>
            ))}
        </ul>
      )}
      {problem && <p className="field__error" role="alert">{problem}</p>}
      <div className="addin__form">
        <UnsavedNote />
        <Button variant="primary" icon={FileSpreadsheet} disabled={busy} onClick={startLinking}>
          {tables.length ? 'Link more sheets' : 'Link sheets'}
        </Button>
        {tables.length > 0 && (
          <div className="addin__row">
            <IconButton tip size={16} icon={RefreshCw} label="Check now" onClick={() => workbookLinks.check()} />
            <IconButton tip size={16} icon={Unlink} label="Unlink this workbook (the tables stay in Onedesk)" onClick={unlinkAll} />
          </div>
        )}
      </div>
      <p className="hint addin__who">
        Onedesk: {email}
        <IconButton tip size={14} icon={LogOut} label="Sign out of Onedesk here" onClick={() => signOutAndClear().catch((err) => setProblem(err.message))} />
      </p>
    </Card>
  );
}

function SignedIn() {
  const sync = useSyncState();
  const premium = usePremium();
  if (!sync.ready) return <Card title="Onedesk" lead="Opening…" />;
  if (sync.claim) return <ClaimData claim={sync.claim} />;
  if (!sync.user)
    return (
      <Card title="Onedesk for Excel" lead="Sign in with your Onedesk email to link this workbook's sheets to your tables.">
        <SignInForm autoFocus />
      </Card>
    );
  if (!sync.lastSyncedAt) return <Card title="Onedesk" lead="Getting your modules…" />;
  if (premium.loading) return <Card title="Onedesk" lead="Opening…" />;
  if (!isUnlocked('excel', premium))
    return (
      <Card title="Onedesk for Excel" lead="Linking workbooks to your tables is part of Onedesk Premium.">
        <p className="hint">
          Get Premium in the Onedesk app, in Settings › Premium, signed in as {sync.user.email}. This panel opens as soon as it is on.
        </p>
        <Button size="sm" onClick={() => refreshPremium()}>
          I have Premium now
        </Button>
      </Card>
    );
  return <Workbook email={sync.user.email} />;
}

export default function Panel() {
  const [excel, setExcel] = useState(null);
  useTheme('system');
  useEffect(() => {
    inExcel().then((yes) => {
      setExcel(yes);
      if (!yes) return;
      setHomePage(window.location.pathname);
      startSync().catch(() => {});
    });
  }, []);
  if (excel === null) return <Card title="Onedesk" lead="Opening…" />;
  return excel ? <SignedIn /> : <HowToAdd />;
}
