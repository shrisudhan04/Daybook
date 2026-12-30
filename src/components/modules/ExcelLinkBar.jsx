import { useEffect, useState } from 'react';
import { ExternalLink, FileClock, FileSearch, FileSpreadsheet, FolderOpen, Info, Link2, LogIn, RefreshCw, Unlink } from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { ActionsMenu } from '../ui/ActionsMenu';
import { Button } from '../ui/Button';
import { check as checkOnline, unlinkOnline } from '../../services/onlineExcelService';
import { microsoftAccount, signInMicrosoft } from '../../platform/microsoft';
import { openLink } from '../../platform/files';
import { updateNote } from '../../services/noteService';
import { useToast } from '../../context/ToastContext';
import { thisDevice } from '../../services/documentService';
import { PremiumBadge } from '../../premium/PremiumUI';
import { openUpgrade, useUnlocked } from '../../premium/usePremium';
import { check, findOnThisPc, onlineLink, pathOnThisPc, unlinkExcel } from '../../services/excelLinkService';
import { linkStatus } from '../../utils/linkStatus';
import { newsLine } from '../../utils/excelNews';
import { ExcelNewsDialog } from './TableTools';
import { cx } from '../../utils/cx';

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

/**
 * The file's online link (OneDrive or SharePoint; null when it has none) and what Copy link does with it: never a path
 * on a PC. A file kept only on a PC has no online link: it says how to get one.
 */
function useOnlineLink(entry, path) {
  const toast = useToast();
  const [link, setLink] = useState(null);
  useEffect(() => {
    let live = true;
    onlineLink(entry, path).then((l) => live && setLink(l));
    return () => {
      live = false;
    };
  }, [entry, path]);
  const copy = async () => {
    const where = link || (await onlineLink(entry, path));
    if (!where) {
      toast.push({
        message: 'This file is kept only on a PC, so it has no online link. Move it into your OneDrive folder (or open it from OneDrive or SharePoint), then Copy link gives its link.',
        duration: 8000,
      });
      return;
    }
    navigator.clipboard.writeText(where).then(
      () => toast.push({ message: 'Online link to the Excel file copied.' }),
      () => toast.error('This window couldn’t use the clipboard.'),
    );
  };
  return [link, copy];
}

/** Whether this device is the one that keeps the table and its file the same; null until known. */
function useHere(device) {
  const [here, setHere] = useState(null);
  useEffect(() => {
    thisDevice().then((id) => setHere(id === device));
  }, [device]);
  return here;
}

/** The file's place on this PC (null when it isn't found, undefined until known) and the ways to it. */
function useFileOnPc(entry) {
  const toast = useToast();
  const [path, setPath] = useState(undefined);
  useEffect(() => {
    const look = () => pathOnThisPc(entry).then(setPath);
    look();
    window.addEventListener('focus', look); // the file may have been deleted or moved meanwhile
    return () => window.removeEventListener('focus', look);
  }, [entry]);
  const gone = (problem) => {
    if (!problem) return;
    if (/isn't where it was/.test(problem)) {
      pathOnThisPc(entry).then(setPath);
      toast.push({ message: 'The Excel file was deleted or moved. Use Find file to link it again.', duration: 7000 });
    } else toast.error(problem);
  };
  const find = () =>
    findOnThisPc(entry).then(
      (where) => {
        if (!where) return null;
        setPath(where);
        toast.success('Found. Onedesk uses this file now.');
        return where;
      },
      (err) => toast.error(err.message),
    );
  return {
    path,
    gone,
    find: desktopExcel?.locate ? find : null,
    reveal: path && desktopExcel?.reveal ? () => desktopExcel.reveal(path).then(gone) : null,
  };
}

const since = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** The changes that came from the file since you last looked at them on this device. */
function useNews(entry) {
  const key = `excel-news-${entry.id}`;
  const [seen, setSeen] = useState(() => localStorage.getItem(key) || '');
  const news = entry.excel.news || [];
  return {
    news,
    fresh: news.filter((b) => b.at > seen),
    see: () => {
      const at = news[0]?.at || '';
      localStorage.setItem(key, at);
      setSeen(at);
    },
  };
}

/**
 * The bar every linked table has: the file's name, one status, the one thing to do about it (or Open in Excel), and
 * the rest in the menu. `how` says how this kind of link works, for the menu.
 */
function Bar({ entry, here, signedOut = false, fileGone = false, how, onOpen, onFind, onSignIn, onCheck, onCopy, onReveal, onUnlink }) {
  const toast = useToast();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, []);
  const { name, problem, syncedAt } = entry.excel;
  const { news, fresh, see } = useNews(entry);
  const [reading, setReading] = useState(false);
  const [, setParams] = useSearchParams();
  const read = () => {
    see();
    setReading(true);
  };
  const status = linkStatus({ problem, here, signedOut, fileGone, canFind: !!onFind, matched: since(syncedAt) });
  const unlink = () =>
    onUnlink()
      .then(() => toast.push({ message: `"${entry.title}" is no longer linked to ${name}. The table stays as it is.` }))
      .catch((err) => toast.error(err.message));
  const action =
    status.fix === 'find' && onFind
      ? { icon: FileSearch, label: 'Find file', onClick: onFind }
      : status.fix === 'sign-in' && onSignIn
        ? { icon: LogIn, label: 'Sign in', onClick: onSignIn }
        : status.fix !== 'find' && onOpen
          ? { icon: ExternalLink, label: 'Open in Excel', onClick: onOpen }
          : null;
  return (
    <div className="excel-bar">
      <FileSpreadsheet size={16} aria-hidden className="excel-bar__icon" />
      <strong className="excel-bar__name" title={name}>
        {name}
      </strong>
      {status.text && (
        <span className={cx('excel-bar__status', `is-${status.tone}`)} role="status">
          {status.text}
        </span>
      )}
      {entry.workView && fresh.length > 0 && (
        <button type="button" className="excel-bar__news" title="See what changed in Excel" onClick={read}>
          {newsLine(fresh)}
        </button>
      )}
      {action && (
        <Button size="sm" variant="ghost" icon={action.icon} className="excel-bar__action" onClick={action.onClick}>
          {action.label}
        </Button>
      )}
      <ActionsMenu
        label="Excel file options"
        className="excel-bar__more"
        items={[
          { icon: FileClock, label: 'What changed in Excel', tone: 'blue', hidden: !entry.workView, onClick: read },
          { icon: RefreshCw, label: 'Check now', hidden: !onCheck, onClick: () => onCheck() },
          { icon: LogIn, label: 'Sign in with Microsoft', hidden: !onSignIn || action?.onClick === onSignIn, onClick: () => onSignIn() },
          { icon: Link2, label: 'Copy link', onClick: onCopy },
          { icon: FolderOpen, label: 'Show in folder', hidden: !onReveal, onClick: () => onReveal() },
          { icon: FileSearch, label: 'Find on this PC', hidden: !onFind || action?.onClick === onFind, onClick: () => onFind() },
          {
            icon: Info,
            label: 'How this link works',
            tone: 'grey',
            onClick: () => toast.push({ message: `${how}${syncedAt ? ` Last matched ${since(syncedAt)}.` : ''}`, duration: 9000 }),
          },
          '-',
          { icon: Unlink, label: 'Unlink from the file', tone: 'red', onClick: unlink },
        ]}
      />
      {status.more && <p className="excel-bar__more-text">{status.more}</p>}
      {reading && (
        <ExcelNewsDialog
          name={name}
          news={news}
          onClose={() => setReading(false)}
          onRow={(row) => {
            setReading(false);
            setParams({ id: entry.moduleId, table: entry.id, row });
          }}
        />
      )}
    </div>
  );
}

/** A file online: any device signed in to Microsoft can keep it up to date, one at a time. */
function OnlineBar({ entry }) {
  const toast = useToast();
  const here = useHere(entry.excel.device);
  const [account, setAccount] = useState(undefined);
  const [, copy] = useOnlineLink(entry);
  useEffect(() => {
    microsoftAccount().then(setAccount);
  }, []);
  const signIn = () =>
    signInMicrosoft()
      .then((who) => {
        setAccount(who);
        checkOnline();
      })
      .catch((err) => toast.error(err.message));
  return (
    <Bar
      entry={entry}
      here={here}
      signedOut={account === null}
      how={
        here
          ? 'Changes go both ways while Onedesk is open here.'
          : 'Changes go both ways. Your other device keeps this table up to date; this one takes over when that one is closed, once it is signed in to Microsoft.'
      }
      onOpen={() => openInExcel(entry.excel.online.url).then((p) => p && toast.error(p))}
      onSignIn={account === null || entry.excel.problem ? signIn : null}
      onCheck={here && account ? checkOnline : null}
      onCopy={copy}
      onUnlink={() => unlinkOnline(entry.id)}
    />
  );
}

/** A workbook linked through the Onedesk panel in Excel. Only the panel writes the file. */
function PanelBar({ entry }) {
  const toast = useToast();
  const { path, gone, find, reveal } = useFileOnPc(entry);
  const [, copy] = useOnlineLink(entry, path);
  const open = async () => {
    const web = /^https:/i.test(entry.excel.addin.url || '') ? entry.excel.addin.url : null;
    const where = path || (find ? await find() : web);
    if (where) return openInExcel(where).then(gone);
    if (!find) toast.push({ message: 'Open the workbook once in Excel with the Onedesk panel, so Onedesk learns where it is. Then this button opens it.', duration: 7000 });
    return null;
  };
  return (
    <Bar
      entry={entry}
      here={false}
      how="Linked with the Onedesk panel in Excel: changes go both ways while the workbook is open with the panel."
      onOpen={open}
      onFind={path === null ? find : null}
      onCopy={copy}
      onReveal={reveal}
      onUnlink={() => updateNote(entry.id, { excel: null })}
    />
  );
}

/** A file on a PC, kept the same by the Onedesk app there. */
function PcBar({ entry }) {
  const here = useHere(entry.excel.device);
  const { path, gone, find, reveal } = useFileOnPc(entry);
  const [link, copy] = useOnlineLink(entry, path);
  // Away from the PC, a file in OneDrive still opens online.
  const where = path || (desktopExcel ? null : link);
  return (
    <Bar
      entry={entry}
      here={here}
      fileGone={here === true && path === null}
      how={
        here
          ? 'Changes go both ways while Onedesk runs on this PC.'
          : 'Linked on your PC: changes made here reach the file when Onedesk runs there.'
      }
      onOpen={where ? () => openInExcel(where).then(gone) : null}
      onFind={path === null || entry.excel.problem ? find : null}
      onCheck={here ? check : null}
      onCopy={copy}
      onReveal={reveal}
      onUnlink={() => unlinkExcel(entry.id)}
    />
  );
}

/** Above a table linked to an Excel file: which file, whether they match, and what to do when they don't. */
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
