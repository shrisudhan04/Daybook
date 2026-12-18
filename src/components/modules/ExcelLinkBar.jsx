import { useEffect, useState } from 'react';
import { Check, ExternalLink, FileSearch, FileSpreadsheet, FolderOpen, Link2, LogIn, RefreshCw, TriangleAlert, Unlink } from 'lucide-react';
import { Button, IconButton } from '../ui/Button';
import { check as checkOnline, unlinkOnline } from '../../services/onlineExcelService';
import { microsoftAccount, signInMicrosoft } from '../../platform/microsoft';
import { openLink } from '../../platform/files';
import { updateNote } from '../../services/noteService';
import { useToast } from '../../context/ToastContext';
import { thisDevice } from '../../services/documentService';
import { PremiumBadge } from '../../premium/PremiumUI';
import { openUpgrade, useUnlocked } from '../../premium/usePremium';
import { check, findOnThisPc, onlineLink, pathOnThisPc, unlinkExcel } from '../../services/excelLinkService';

const desktopExcel = typeof window !== 'undefined' ? window.daybookDesktop?.excel : undefined;

/**
 * Opens the linked file itself in Excel: on the PC in Excel there (a file on the PC, or one online through Excel's
 * own address), elsewhere an online file in the browser or the Excel app. Resolves with what went wrong, or ''.
 */
async function openInExcel(where) {
  if (!where) return 'Onedesk doesn’t know where this file is yet.';
  if (desktopExcel?.open) return (await desktopExcel.open(where)) || '';
  if (/^https:\/\//i.test(where)) {
    await openLink(where);
    return '';
  }
  return 'This file is on your PC. Open it there, or from Onedesk on that PC.';
}

/** "Copy link": puts the original file's address (online) or its full path (on the PC) on the clipboard. */
/**
 * Copy link: the file's online link (OneDrive or SharePoint), never a path on a PC. A file kept only on a PC has none:
 * the button says how to get one.
 */
function CopyLink({ entry, path }) {
  const toast = useToast();
  const [done, setDone] = useState(false);
  const [link, setLink] = useState(null);
  useEffect(() => {
    let live = true;
    onlineLink(entry, path).then((l) => live && setLink(l));
    return () => {
      live = false;
    };
  }, [entry, path]);
  useEffect(() => {
    if (!done) return undefined;
    const t = setTimeout(() => setDone(false), 1800);
    return () => clearTimeout(t);
  }, [done]);
  const copy = async () => {
    const where = link || (await onlineLink(entry, path));
    if (!where) {
      toast.push({
        message: 'This file is kept only on a PC, so it has no online link. Move it into your OneDrive folder (or open it from OneDrive or SharePoint), then Copy link gives its link.',
        duration: 8000,
      });
      return;
    }
    setLink(where);
    navigator.clipboard.writeText(where).then(
      () => {
        setDone(true);
        toast.push({ message: 'Online link to the Excel file copied.' });
      },
      () => toast.error('This window couldn’t use the clipboard.'),
    );
  };
  return (
    <Button size="sm" variant="ghost" icon={done ? Check : Link2} className="excel-bar__copy" title={link || 'Copy the online link'} onClick={copy}>
      {done ? 'Copied' : 'Copy link'}
    </Button>
  );
}

const since = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Above a table linked to an Excel file online: which file, which device keeps it up to date, sign-in when needed. */
function OnlineBar({ entry }) {
  const toast = useToast();
  const [here, setHere] = useState(false);
  const [account, setAccount] = useState(undefined);
  const [, tick] = useState(0);
  useEffect(() => {
    thisDevice().then((id) => setHere(id === entry.excel.device));
    microsoftAccount().then(setAccount);
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [entry.excel.device]);
  const { name, sheet, problem, syncedAt, online } = entry.excel;
  const signIn = () =>
    signInMicrosoft()
      .then((who) => {
        setAccount(who);
        checkOnline();
      })
      .catch((err) => toast.error(err.message));
  const unlink = () =>
    unlinkOnline(entry.id)
      .then(() => toast.push({ message: `"${entry.title}" is no longer linked to ${name}. The table stays as it is.` }))
      .catch((err) => toast.error(err.message));
  return (
    <div className="excel-bar">
      <FileSpreadsheet size={16} aria-hidden className="excel-bar__icon" />
      <p className="excel-bar__text">
        <strong>{name}</strong>
        {sheet && <span> · {sheet}</span>}
        <span className="excel-bar__how">
          {account === null
            ? ' · Online. Sign in with Microsoft to keep it up to date from this device too'
            : here
              ? ' · Online. Changes go both ways while Onedesk is open here'
              : ' · Online. Kept up to date by your other device; this one takes over when that one is closed'}
          {syncedAt && ` · Matched ${since(syncedAt)}`}
        </span>
        {problem && (
          <span className="excel-bar__problem">
            <TriangleAlert size={14} aria-hidden /> {problem}
          </span>
        )}
      </p>
      {account === null && <IconButton tip size={16} icon={LogIn} label="Sign in with Microsoft" onClick={signIn} />}
      {here && account && <IconButton tip size={16} icon={RefreshCw} label="Check the file now" onClick={() => checkOnline()} />}
      <CopyLink entry={entry} />
      <IconButton tip size={16} icon={ExternalLink} label="Open in Excel" onClick={() => openInExcel(online.url).then((p) => p && toast.error(p))} />
      <IconButton tip size={16} icon={Unlink} label="Unlink from the Excel file" onClick={unlink} />
    </div>
  );
}

/** The Onedesk panel's page: how to add it to Excel. */
export const EXCEL_PANEL_URL = 'https://shrisudhan04.github.io/Daybook/excel/';

/** Above a table linked through the Onedesk panel in Excel. Only the panel writes the file, so here it can only be unlinked. */
function PanelBar({ entry }) {
  const toast = useToast();
  const [, tick] = useState(0);
  const [path, setPath] = useState(null); // the workbook on this PC, once found (the Onedesk app on a PC only)
  useEffect(() => {
    const look = () => pathOnThisPc(entry).then(setPath);
    look();
    window.addEventListener('focus', look); // the file may have been deleted or moved meanwhile
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => {
      window.removeEventListener('focus', look);
      clearInterval(t);
    };
  }, [entry]);
  const gone = (problem) => {
    if (!problem) return;
    if (/isn't where it was/.test(problem)) {
      pathOnThisPc(entry).then(setPath);
      toast.push({ message: 'The Excel file was deleted or moved. Use Find on this PC to link it again.', duration: 7000 });
    } else toast.error(problem);
  };
  const find = () =>
    findOnThisPc(entry).then(
      (where) => {
        if (!where) return null;
        setPath(where);
        toast.success('Linked. Open in Excel and Show in folder use this file now.');
        return where;
      },
      (err) => toast.error(err.message),
    );
  const open = async () => {
    const web = /^https:/i.test(entry.excel.addin.url || '') ? entry.excel.addin.url : null;
    const where = path || (desktopExcel?.locate ? await find() : web);
    if (where) return openInExcel(where).then(gone);
    if (!desktopExcel?.locate) toast.push({ message: 'Open the workbook once in Excel with the Onedesk panel, so Onedesk learns where it is. Then this button opens it.', duration: 7000 });
    return null;
  };
  const { name, sheet, problem, syncedAt } = entry.excel;
  const unlink = () =>
    updateNote(entry.id, { excel: null })
      .then(() => toast.push({ message: `"${entry.title}" is no longer linked to ${name}. The table stays as it is.` }))
      .catch((err) => toast.error(err.message));
  return (
    <div className="excel-bar">
      <FileSpreadsheet size={16} aria-hidden className="excel-bar__icon" />
      <p className="excel-bar__text">
        <strong>{name}</strong>
        {sheet && <span> · {sheet}</span>}
        <span className="excel-bar__how">
          {' · Through the Onedesk panel in Excel: changes go both ways while the workbook is open with the panel'}
          {syncedAt && ` · Matched ${since(syncedAt)}`}
        </span>
        {problem && (
          <span className="excel-bar__problem">
            <TriangleAlert size={14} aria-hidden /> {problem}
          </span>
        )}
      </p>
      <CopyLink entry={entry} path={path} />
      <Button size="sm" variant="ghost" icon={ExternalLink} className="excel-bar__copy" onClick={open}>
        Open in Excel
      </Button>
      {path && desktopExcel?.reveal && <IconButton tip size={16} icon={FolderOpen} label="Show in folder" onClick={() => desktopExcel.reveal(path).then(gone)} />}
      {!path && desktopExcel?.locate && (
        <Button size="sm" variant="ghost" icon={FileSearch} className="excel-bar__copy" onClick={find}>
          Find on this PC
        </Button>
      )}
      <IconButton tip size={16} icon={Unlink} label="Unlink from the Excel file" onClick={unlink} />
    </div>
  );
}

/** Above a table linked to an Excel file: which file, whether they match, and a way to unlink. */
export function ExcelLinkBar({ entry }) {
  const unlocked = useUnlocked('excel');
  if (!unlocked)
    return (
      <div className="excel-bar excel-locked">
        <PremiumBadge />
        <span>This table is linked to Excel. Keeping it in step with the file needs Premium; the rows here stay yours.</span>
        <Button size="sm" onClick={() => openUpgrade('excel')}>
          Get Premium
        </Button>
      </div>
    );
  if (entry.excel.addin) return <PanelBar entry={entry} />;
  return entry.excel.online ? <OnlineBar entry={entry} /> : <PcBar entry={entry} />;
}

function PcBar({ entry }) {
  const toast = useToast();
  const [here, setHere] = useState(false);
  const [path, setPath] = useState(null);
  const [, tick] = useState(0);
  useEffect(() => {
    thisDevice().then((id) => setHere(id === entry.excel.device));
    const look = () => pathOnThisPc(entry).then(setPath);
    look();
    window.addEventListener('focus', look); // the file may have been deleted or moved meanwhile
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => {
      window.removeEventListener('focus', look);
      clearInterval(t);
    };
  }, [entry, entry.excel.device, entry.excel.path]);
  const gone = (problem) => {
    if (!problem) return;
    if (/isn't where it was/.test(problem)) {
      pathOnThisPc(entry).then(setPath);
      toast.push({ message: 'The Excel file was deleted or moved. Use Find on this PC to link it again.', duration: 7000 });
    } else toast.error(problem);
  };
  const find = () =>
    findOnThisPc(entry).then(
      (where) => where && (setPath(where), toast.success('Found. Open in Excel and Show in folder now use the file on this PC.')),
      (err) => toast.error(err.message),
    );
  const reveal = () => desktopExcel.reveal(path).then(gone);
  const { name, sheet, problem, syncedAt } = entry.excel;
  const unlink = () =>
    unlinkExcel(entry.id)
      .then(() => toast.push({ message: `"${entry.title}" is no longer linked to ${name}. The table stays as it is.` }))
      .catch((err) => toast.error(err.message));
  return (
    <div className="excel-bar">
      <FileSpreadsheet size={16} aria-hidden className="excel-bar__icon" />
      <p className="excel-bar__text">
        <strong>{name}</strong>
        {sheet && <span> · {sheet}</span>}
        <span className="excel-bar__how">
          {here
            ? ' · Changes go both ways while Onedesk runs on this PC'
            : ' · Linked on your PC: changes made here reach the file when Onedesk runs there'}
          {syncedAt && ` · Matched ${since(syncedAt)}`}
        </span>
        {problem && (
          <span className="excel-bar__problem">
            <TriangleAlert size={14} aria-hidden /> {problem}
          </span>
        )}
      </p>
      {here && <IconButton tip size={16} icon={RefreshCw} label="Check the file now" onClick={() => check()} />}
      <CopyLink entry={entry} path={path} />
      {path && (
        <Button size="sm" variant="ghost" icon={ExternalLink} className="excel-bar__copy" onClick={() => openInExcel(path).then(gone)}>
          Open in Excel
        </Button>
      )}
      {path && desktopExcel?.reveal && <IconButton tip size={16} icon={FolderOpen} label="Show in folder" onClick={reveal} />}
      {!path && desktopExcel?.locate && (
        <Button size="sm" variant="ghost" icon={FileSearch} className="excel-bar__copy" onClick={find}>
          Find on this PC
        </Button>
      )}
      <IconButton tip size={16} icon={Unlink} label="Unlink from the Excel file" onClick={unlink} />
    </div>
  );
}
