import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Info,
  Cloud,
  CloudOff,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  IdCard,
  Fingerprint,
  Folder,
  FolderPlus,
  KeyRound,
  LifeBuoy,
  Lock,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings2,
  Share2,
  ShieldCheck,
  Trash2,
  TriangleAlert,
  Upload,
  UserRound,
} from 'lucide-react';
import { db } from '../db/database';
import { useToast } from '../context/ToastContext';
import { useNewKey } from '../hooks/useNewKey';
import { PageHeader } from '../components/layout/PageHeader';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { Field } from '../components/ui/Field';
import { Modal } from '../components/ui/Modal';
import { Segmented } from '../components/ui/Segmented';
import { RowMenu } from '../components/modules/TableView';
import { ActionsMenu } from '../components/ui/ActionsMenu';
import { LoginDialog } from '../components/passwords/LoginDialog';
import { IdDialog } from '../components/passwords/IdDialog';
import { ShareSecretDialog } from '../components/passwords/ShareSecretDialog';
import { canShare } from '../platform/files';
import { AskDialog, PasswordInput, RecoveryKeyDialog, StrengthBar } from '../components/passwords/PasswordParts';
import {
  addLogins,
  adoptLogins,
  changeMasterPassword,
  deleteId,
  deleteLogin,
  deletePasswordFolder,
  movePasswordFolder,
  moveToFolder,
  openFolders,
  saveFolder,
  startFolders,
  exportVault,
  hiddenNumber,
  getVaultState,
  importVaultExport,
  isVaultExport,
  LOCK_CHOICES,
  lock,
  lockMinutes,
  MIN_MASTER_LENGTH,
  openIds,
  openLogins,
  rawKeyFor,
  recover,
  saveId,
  saveLogin,
  setLockMinutes,
  setUpVault,
  subscribeVault,
  unlock,
  unlockWithRawKey,
  vaultRecord,
} from '../services/passwordService';
import { getSyncState, syncNow } from '../sync/syncService';
import { useSyncState } from '../components/sync/SyncPanel';
import {
  blockScreenshots,
  canUseFingerprint,
  copySecret,
  copyText,
  fillStatus,
  fingerprintIsOn,
  keepLoginsForFilling,
  keyFromFingerprint,
  openFillSettings,
  stopFilling,
  turnOffFingerprint,
  turnOnFingerprint,
} from '../platform/vault';
import { saveFile } from '../platform/files';
import { isWeak, loginsFromCsv, reusedIds, siteLink, siteName } from '../utils/passwords';
import { cx, plural } from '../utils/cx';
import { FormDialog } from '../components/modules/FormDialog';

const MOVE_TYPE = 'application/x-onedesk-pw-move';

/** A folder's name, new or renamed. */
function FolderNameDialog({ title, saveLabel, initial = '', onSave, onClose }) {
  const [name, setName] = useState(initial);
  return (
    <FormDialog title={title} saveLabel={saveLabel} ready={!!name.trim()} onClose={onClose} onSave={() => onSave(name)}>
      <Field label="Name">
        <input className="input input--title" value={name} maxLength={80} placeholder="Banking" onChange={(e) => setName(e.target.value)} data-autofocus />
      </Field>
    </FormDialog>
  );
}

const useVault = () => useSyncExternalStore(subscribeVault, getVaultState);
const TILE_COLOURS = ['#185fa5', '#3b7d18', '#d85a30', '#7066d6', '#cc4677', '#2f8fb0', '#ba7517', '#0f6e56'];
const tileColour = (name = '') => TILE_COLOURS[[...name].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) % TILE_COLOURS.length];

/** Whether Passwords reach your other devices, in one line. */
function SyncLine() {
  const sync = useSyncState();
  if (sync.passwordsHeld) {
    return (
      <p className="hint pw-notice">
        <TriangleAlert size={14} aria-hidden /> Passwords stay on this device until the cloud is updated: run supabase/schema.sql again in Supabase.
      </p>
    );
  }
  if (!sync.configured || !sync.user) {
    return (
      <p className="hint pw-notice">
        <CloudOff size={14} aria-hidden /> Only on this device. Sign in to sync in Settings to have them on your other devices too.
      </p>
    );
  }
  return (
    <p className="hint pw-notice">
      <Cloud size={14} aria-hidden /> Synced, still scrambled, with your other devices.
    </p>
  );
}

/** On the phone: Onedesk filling logins in Chrome and other apps, and how to turn it on. */
function FillLine({ fill, onTurnOn }) {
  if (!fill.supported) return null;
  if (!fill.enabled) {
    return (
      <p className="hint pw-notice">
        <KeyRound size={14} aria-hidden /> Fill your logins in Chrome and other apps.{' '}
        <button type="button" className="link pw-gate__forgot" onClick={onTurnOn}>
          Turn on
        </button>
      </p>
    );
  }
  return (
    <p className="hint pw-notice">
      <KeyRound size={14} aria-hidden /> Fills your logins in Chrome and other apps: tap the username box, then Fill with Onedesk. In
      Chrome, also turn on Settings → Autofill services → Autofill using another service.
    </p>
  );
}

/** On Windows: the Onedesk Fill add-on for Chrome and Edge. */
function BrowserFillLine({ onSetUp }) {
  if (!window.daybookDesktop?.fill) return null;
  return (
    <p className="hint pw-notice">
      <KeyRound size={14} aria-hidden /> Fill your logins in Chrome or Edge.{' '}
      <button type="button" className="link pw-gate__forgot" onClick={onSetUp}>
        Fill in your browser
      </button>
    </p>
  );
}

/** Setting up the Onedesk Fill add-on, pairing it with a code, and unpairing. */
function BrowserFillDialog({ onClose }) {
  const toast = useToast();
  const bridge = window.daybookDesktop.fill;
  const [info, setInfo] = useState({ paired: [], problem: '' });
  const [code, setCode] = useState('');
  const refresh = () => bridge.info().then(setInfo);
  useEffect(() => {
    refresh();
    return bridge.onPaired(() => {
      setCode('');
      refresh();
      toast.success('Your browser is paired with Onedesk.');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const showFolder = async () => {
    const problem = await bridge.showAddOn();
    if (problem) toast.error(problem);
  };
  const unpairAll = async () => {
    await bridge.unpairAll();
    refresh();
    toast.push({ message: 'Every browser was unpaired.' });
  };
  return (
    <Modal title="Fill in your browser" onRequestClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="module-form">
        {info.problem && (
          <p className="hint pw-notice">
            <TriangleAlert size={14} aria-hidden /> Filling can't start: {info.problem}
          </p>
        )}
        <p className="hint">The Onedesk Fill add-on puts your logins into login pages in Chrome or Edge. Onedesk has to be running.</p>
        <ol className="pw-steps">
          <li>
            <Button variant="secondary" onClick={showFolder}>
              Show the add-on folder
            </Button>
          </li>
          <li>
            In the browser, open <b>chrome://extensions</b> (in Edge, <b>edge://extensions</b>), turn on <b>Developer mode</b>, choose{' '}
            <b>Load unpacked</b> and pick that folder.
          </li>
          <li>
            Click the Onedesk icon in the browser's toolbar and type this code:{' '}
            {code ? (
              <b className="pw-code">{code}</b>
            ) : (
              <button type="button" className="link pw-gate__forgot" onClick={() => bridge.newCode().then(setCode)}>
                Get a code
              </button>
            )}
          </li>
        </ol>
        <p className="hint">
          Then click a username or password box on a login page and choose Fill with Onedesk. When Passwords are locked, Onedesk asks you
          to unlock them first.
        </p>
        {info.paired.length > 0 && (
          <p className="hint">
            Paired: {info.paired.map((p) => p.browser).join(', ')}.{' '}
            <button type="button" className="link pw-gate__forgot" onClick={unpairAll}>
              Unpair all
            </button>
          </p>
        )}
      </div>
    </Modal>
  );
}

/** First visit: choose a master password. */
function SetUp({ onRecoveryKey }) {
  const toast = useToast();
  const [master, setMaster] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setError('');
    if (master.length < MIN_MASTER_LENGTH) return setError(`Use at least ${MIN_MASTER_LENGTH} characters.`);
    if (master !== again) return setError("The two passwords don't match.");
    setBusy(true);
    try {
      // Another device may have set Passwords up already: get that first, so there's one vault, not two.
      if (getSyncState().user) await syncNow();
      if (await vaultRecord()) {
        toast.push({ message: 'Passwords were set up on another device. Unlock them with that master password.' });
        return undefined;
      }
      onRecoveryKey(await setUpVault(master));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
    return undefined;
  };
  return (
    <div className="pw-gate">
      <span className="pw-gate__icon">
        <KeyRound size={26} aria-hidden />
      </span>
      <h2 className="pw-gate__title">Keep your passwords in Onedesk</h2>
      <p className="hint pw-gate__text">
        Choose a master password. It scrambles every login on this device, so the cloud and backups only ever hold
        scrambled text. If you forget it, nobody can get your passwords back without your recovery key.
      </p>
      <p className="hint pw-gate__text pw-gate__warn">
        <TriangleAlert size={14} aria-hidden /> Already set up Passwords on another device? Don't set them up again here:
        sign in to sync in Settings and they arrive, to unlock with the same master password.
      </p>
      <form className="pw-gate__form" onSubmit={submit}>
        <Field label="Master password">
          <PasswordInput value={master} autoComplete="new-password" onChange={setMaster} data-autofocus />
        </Field>
        <StrengthBar password={master} />
        <Field label="Type it again" error={error}>
          <PasswordInput value={again} autoComplete="new-password" onChange={setAgain} />
        </Field>
        <Button variant="primary" type="submit" disabled={busy || !master || !again}>
          {busy ? 'Setting up…' : 'Set up Passwords'}
        </Button>
      </form>
    </div>
  );
}

/** Locked: the master password, or the fingerprint on a phone where it's on. */
function Unlock({ fingerprint }) {
  const toast = useToast();
  const [master, setMaster] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const asked = useRef(false);

  const withFingerprint = async () => {
    try {
      const raw = await keyFromFingerprint();
      if (raw && !(await unlockWithRawKey(raw))) {
        await turnOffFingerprint();
        toast.push({ message: 'Fingerprint unlock was for an older master password, so it was turned off. Use your master password.' });
      }
    } catch (err) {
      toast.error(err.message);
    }
  };
  // Asks for the fingerprint straight away, once.
  useEffect(() => {
    if (fingerprint && !asked.current) {
      asked.current = true;
      withFingerprint();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fingerprint]);

  const submit = async (e) => {
    e.preventDefault();
    if (!master || busy) return;
    setBusy(true);
    setError('');
    try {
      if (!(await unlock(master))) setError("That isn't your master password.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="pw-gate">
      <span className="pw-gate__icon">
        <Lock size={26} aria-hidden />
      </span>
      <h2 className="pw-gate__title">Passwords are locked</h2>
      <form className="pw-gate__form" onSubmit={submit}>
        <Field label="Master password" error={error}>
          <PasswordInput value={master} autoComplete="current-password" onChange={setMaster} data-autofocus />
        </Field>
        <Button variant="primary" type="submit" disabled={busy || !master}>
          {busy ? 'Unlocking…' : 'Unlock'}
        </Button>
        {fingerprint && (
          <Button variant="ghost" icon={Fingerprint} onClick={withFingerprint}>
            Use fingerprint
          </Button>
        )}
        <button type="button" className="link pw-gate__forgot" onClick={() => setRecovering(true)}>
          Forgot your master password?
        </button>
      </form>
      <p className="hint pw-gate__text">Locks itself after {plural(lockMinutes(), 'minute')} without use.</p>
      {recovering && (
        <AskDialog
          title="Use your recovery key"
          saveLabel="Set new password"
          intro="Type the recovery key you kept when you set up Passwords, then choose a new master password."
          fields={[
            { name: 'recoveryKey', label: 'Recovery key', plain: true, placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX-XXXXX' },
            { name: 'next', label: 'New master password', newPassword: true },
          ]}
          onSave={async ({ recoveryKey, next }) => {
            await recover(recoveryKey, next);
            await turnOffFingerprint();
            toast.success('New master password set.');
          }}
          onClose={() => setRecovering(false)}
        />
      )}
    </div>
  );
}

/** Auto-lock time, fingerprint and master password. */
function SettingsDialog({ fingerprint, canFingerprint, onFingerprint, onChangeMaster, onClose }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState(lockMinutes());
  return (
    <Modal title="Password settings" onRequestClose={onClose} footer={<Button onClick={onClose}>Done</Button>}>
      <div className="module-form">
        <Field label="Lock after">
          <Segmented
            label="Lock after"
            value={minutes}
            onChange={(n) => {
              setMinutes(n);
              setLockMinutes(n);
            }}
            options={LOCK_CHOICES.map((n) => ({ value: n, label: n === 60 ? '1 hour' : `${n} min` }))}
          />
        </Field>
        <p className="hint pw-dialog-text">Passwords also lock when Onedesk has been in the background for a minute.</p>
        {canFingerprint && (
          <div className="pw-setting">
            <span>
              <Fingerprint size={16} aria-hidden /> Fingerprint unlock {fingerprint ? 'is on' : 'is off'}
            </span>
            <Button
              size="sm"
              onClick={() =>
                fingerprint
                  ? turnOffFingerprint()
                      .then(() => onFingerprint(false))
                      .then(() => toast.push({ message: 'Fingerprint unlock is off.' }))
                  : onFingerprint(true)
              }
            >
              {fingerprint ? 'Turn off' : 'Turn on'}
            </Button>
          </div>
        )}
        <div className="pw-setting">
          <span>
            <KeyRound size={16} aria-hidden /> Master password
          </span>
          <Button size="sm" onClick={onChangeMaster}>
            Change
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export default function Passwords() {
  const toast = useToast();
  const vault = useVault();
  // The notes over the list (sync, filling, logins from another vault) can be shrunk to one line; kept per device.
  const [notesShrunk, setNotesShrunk] = useState(() => localStorage.getItem('pw-notes-shrunk') === '1');
  const shrinkNotes = (on) => {
    setNotesShrunk(on);
    localStorage.setItem('pw-notes-shrunk', on ? '1' : '0');
  };
  const rows = useLiveQuery(() => db.secrets.toArray(), []);
  const hasVault = rows?.some((r) => r.kind === 'vault');
  const [opened, setOpened] = useState({ logins: [], ids: [], folders: [], unreadable: 0 });
  const [here, setHere] = useState(null); // the folder open, or null for All
  const [dropOn, setDropOn] = useState(undefined); // the folder (null: All) something is dragged over
  const [folderDialog, setFolderDialog] = useState(null); // { new: true } or the folder being renamed
  const [tab, setTab] = useState('logins'); // 'logins' | 'ids'
  const [editingId, setEditingId] = useState(null);
  const [sharing, setSharing] = useState(null);
  const [showing, setShowing] = useState(() => new Set()); // IDs whose full number is showing
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState('all');
  const [editing, setEditing] = useState(null);
  const [dialog, setDialog] = useState(null); // 'settings' | 'change' | 'fingerprint' | { importText }
  const [fingerprint, setFingerprint] = useState(false);
  const [canFingerprint, setCanFingerprint] = useState(false);
  const fileInput = useRef(null);
  // Shown once right after setting up; kept here because the page turns into the list underneath it.
  const [recoveryKey, setRecoveryKey] = useState(null);
  const recoveryDialog = recoveryKey && <RecoveryKeyDialog recoveryKey={recoveryKey} onDone={() => setRecoveryKey(null)} />;

  // No screenshots of this page on the phone, and no preview of it among recent apps.
  useEffect(() => {
    blockScreenshots(true);
    return () => blockScreenshots(false);
  }, []);
  useEffect(() => {
    canUseFingerprint().then(setCanFingerprint);
    fingerprintIsOn().then(setFingerprint);
  }, [vault.unlocked]);

  // Filling logins in other apps (phone): checked again when coming back from Android's settings.
  const [fill, setFill] = useState({ supported: false, enabled: false, saved: false });
  useEffect(() => {
    const check = () => fillStatus().then(setFill);
    check();
    const back = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  // Turned off in Android's settings: the logins kept for it go.
  useEffect(() => {
    if (fill.supported && !fill.enabled && fill.saved) stopFilling().then(() => setFill((f) => ({ ...f, saved: false })));
  }, [fill]);
  const turnOnFilling = async () => {
    try {
      const opened = await openFillSettings();
      if (opened === 'settings') {
        toast.push({ message: 'In Settings, find Passwords & autofill (or Autofill service) and choose Onedesk.', duration: 9000 });
      }
    } catch (err) {
      toast.error(err.message || "Couldn't open the phone's settings.");
    }
  };

  // Opened again whenever a login changes here or arrives from another device; forgotten when locked.
  useEffect(() => {
    if (!vault.unlocked) {
      setOpened({ logins: [], ids: [], folders: [], unreadable: 0 });
      setShowing(new Set());
      setHere(null);
      return undefined;
    }
    let live = true;
    Promise.all([openLogins(), openIds(), openFolders()])
      .then(([l, i, folders]) => {
        if (!live) return;
        setOpened({ logins: l.logins, ids: i.ids, folders, unreadable: l.unreadable + i.unreadable, ready: true });
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [vault.unlocked, rows]);
  // The logins, as they are now, kept behind the fingerprint for filling in other apps.
  useEffect(() => {
    if (!vault.unlocked || !fill.enabled || !opened.ready) return;
    keepLoginsForFilling(opened.logins)
      .then(() => setFill((f) => (f.saved ? f : { ...f, saved: true })))
      .catch((err) => toast.error(err.message || "Couldn't keep your logins for filling."));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vault.unlocked, fill.enabled, opened]);

  // Personal and Commercial, made once when the vault is first open.
  useEffect(() => {
    if (vault.unlocked) startFolders().catch(() => {});
  }, [vault.unlocked]);

  const { logins: allLogins, ids: allIds, unreadable } = opened;
  // A folder whose parent is gone (deleted on another device) shows at the top; so do logins whose folder is gone.
  const folderIds = new Set(opened.folders.map((f) => f.id));
  const folders = opened.folders.map((f) => ({ ...f, parentId: folderIds.has(f.parentId) ? f.parentId : null }));
  const inFolder = (item) => (folderIds.has(item.folderId) ? item.folderId : null);
  const current = folders.find((f) => f.id === here) || null;
  const path = [];
  for (let f = current; f; f = folders.find((p) => p.id === f.parentId)) path.unshift(f);
  const pathOf = (id) => {
    const names = [];
    for (let f = folders.find((x) => x.id === id); f; f = folders.find((p) => p.id === f.parentId)) names.unshift(f.name);
    return names.join(' › ');
  };
  const folderChoices = folders.map((f) => ({ value: f.id, label: pathOf(f.id) })).sort((a, b) => a.label.localeCompare(b.label));
  const logins = allLogins;
  const ids = allIds;
  const reused = useMemo(() => reusedIds(logins), [logins]);
  const weak = useMemo(() => new Set(logins.filter((l) => isWeak(l.password)).map((l) => l.id)), [logins]);
  const q = query.trim().toLowerCase();
  // Searching and the Weak/Reused filters look through every folder; otherwise only the open folder shows.
  const everywhere = !!q || filter !== 'all';
  const shown = logins.filter(
    (l) =>
      (everywhere || inFolder(l) === here) &&
      (filter === 'all' || (filter === 'weak' ? weak.has(l.id) : reused.has(l.id))) &&
      (!q || `${l.name} ${l.url} ${l.username}`.toLowerCase().includes(q)),
  );
  const subfolders = everywhere ? [] : folders.filter((f) => f.parentId === here);

  const moveInto = async ({ id, kind }, targetId) => {
    if (id === targetId) return;
    const target = targetId ? folders.find((f) => f.id === targetId)?.name : 'All';
    try {
      let moved;
      let name;
      if (kind === 'folder') {
        name = folders.find((f) => f.id === id)?.name;
        moved = await movePasswordFolder(id, targetId);
      } else {
        const item = (kind === 'id' ? ids : logins).find((x) => x.id === id);
        if (!item) return;
        name = item.name;
        moved = await moveToFolder(item, kind, targetId);
      }
      if (moved) toast.success(`Moved "${name}" to ${target}.`);
    } catch (err) {
      toast.error(err.message);
    }
  };
  const dragProps = (id, kind) => ({
    draggable: true,
    onDragStart: (e) => {
      e.dataTransfer.setData(MOVE_TYPE, JSON.stringify({ id, kind }));
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => setDropOn(undefined),
  });
  const dropProps = (targetId) => ({
    onDragOver: (e) => {
      if (!e.dataTransfer.types.includes(MOVE_TYPE)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'move';
      if (dropOn !== targetId) setDropOn(targetId);
    },
    onDragLeave: (e) => !e.currentTarget.contains(e.relatedTarget) && setDropOn(undefined),
    onDrop: (e) => {
      if (!e.dataTransfer.types.includes(MOVE_TYPE)) return;
      e.preventDefault();
      setDropOn(undefined);
      moveInto(JSON.parse(e.dataTransfer.getData(MOVE_TYPE) || '{}'), targetId);
    },
  });
  const removeFolder = async (f) => {
    try {
      const moved = await deletePasswordFolder(f.id);
      if (here && (here === f.id || path.some((p) => p.id === f.id))) setHere(f.parentId);
      const up = f.parentId ? folders.find((x) => x.id === f.parentId)?.name : 'All';
      toast.success(moved ? `Deleted "${f.name}". ${plural(moved, 'item')} in it moved to ${up}.` : `Deleted "${f.name}".`);
    } catch (err) {
      toast.error(err.message);
    }
  };

  useNewKey(!vault.unlocked || editing || editingId || dialog || folderDialog ? null : () => (tab === 'ids' ? setEditingId({ folderId: here }) : setEditing({ folderId: here })));

  // Backspace goes up a folder, like a file window.
  const upRef = useRef(null);
  upRef.current = { open: !!current && !editing && !editingId && !dialog && !folderDialog, up: () => setHere(current?.parentId || null) };
  useEffect(() => {
    const onKey = (e) => {
      if (e.defaultPrevented || e.key !== 'Backspace' || e.ctrlKey || e.metaKey || e.altKey || !upRef.current.open) return;
      const t = e.target;
      if (t.closest?.('input, textarea, select, [role="dialog"]') || t.isContentEditable) return;
      e.preventDefault();
      upRef.current.up();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const fail = (err) => toast.error(err.message);
  const copy = (text, secret) =>
    (secret ? copySecret(text) : copyText(text))
      .then(() => toast.push({ message: secret ? 'Copied the password. The clipboard clears in 30 seconds.' : 'Copied the username.' }))
      .catch(() => toast.error("Couldn't copy to the clipboard."));
  const remove = async (login) => {
    try {
      await deleteLogin(login.id);
      setEditing(null);
      toast.push({ message: `Deleted "${login.name}".`, action: { label: 'Undo', onClick: () => saveLogin(login).catch(fail) } });
    } catch (err) {
      fail(err);
    }
  };

  const removeId = async (item) => {
    try {
      await deleteId(item.id);
      setEditingId(null);
      toast.push({ message: `Deleted "${item.name}".`, action: { label: 'Undo', onClick: () => saveId(item).catch(fail) } });
    } catch (err) {
      fail(err);
    }
  };
  const copyNumber = (item) =>
    copySecret(item.number)
      .then(() => toast.push({ message: `Copied the ${item.name} number. The clipboard clears in 30 seconds.` }))
      .catch(() => toast.error("Couldn't copy to the clipboard."));
  const toggleShown = (id) =>
    setShowing((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const exportAll = async () => {
    try {
      const day = new Date().toISOString().slice(0, 10);
      const saved = await saveFile(new Blob([await exportVault()], { type: 'application/json' }), `Onedesk passwords ${day}.json`);
      if (saved) toast.success('Saved. The file is scrambled: it opens only with your current master password.');
    } catch (err) {
      fail(err);
    }
  };
  const importFile = async (file) => {
    if (!file) return;
    try {
      const text = await file.text();
      if (isVaultExport(text)) return setDialog({ importText: text });
      const added = await addLogins(loginsFromCsv(text));
      toast.success(
        `${added ? `Added ${plural(added, 'login')}.` : 'Nothing new to add.'} Now delete the file you imported: anyone who opens it can read your passwords.`,
        { duration: 10000 },
      );
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  const menu = [
    { icon: Upload, label: 'Import passwords', onClick: () => fileInput.current.click() },
    { icon: Download, label: 'Export (scrambled)', onClick: exportAll },
    { icon: Settings2, label: 'Password settings', onClick: () => setDialog('settings') },
  ];

  if (!rows) return <div className="page page--loading" aria-busy="true" />;
  if (!hasVault) {
    return (
      <div className="page page--passwords">
        <PageHeader title="Passwords" subtitle="Your logins, scrambled with a master password" />
        <SetUp onRecoveryKey={setRecoveryKey} />
        {recoveryDialog}
      </div>
    );
  }
  if (!vault.unlocked) {
    return (
      <div className="page page--passwords">
        <PageHeader title="Passwords" subtitle="Locked" />
        <Unlock fingerprint={canFingerprint && fingerprint} />
      </div>
    );
  }

  const row = (l) => {
    const site = siteName(l.url);
    const actions = [
      ...(l.username ? [{ icon: UserRound, label: 'Copy username', tip: `Copy username for ${l.name}`, onClick: () => copy(l.username, false) }] : []),
      ...(l.password ? [{ icon: Copy, label: 'Copy password', tip: `Copy password for ${l.name}`, onClick: () => copy(l.password, true) }] : []),
      ...(l.url ? [{ icon: ExternalLink, label: 'Open website', tip: `Open ${site}`, onClick: () => window.open(siteLink(l.url), '_blank', 'noopener') }] : []),
      ...(canShare() ? [{ icon: Share2, label: 'Share', tip: `Share ${l.name}`, onClick: () => setSharing({ item: l, kind: 'login' }) }] : []),
      { icon: Pencil, label: 'Edit', tip: `Edit ${l.name}`, onClick: () => setEditing(l) },
      { icon: Trash2, label: 'Delete', tip: `Delete ${l.name}`, danger: true, onClick: () => remove(l) },
    ];
    return (
      <li key={l.id} className="docs-item" {...dragProps(l.id, 'login')}>
        <button type="button" className="docs-row" onClick={() => setEditing(l)}>
          <span className="docs-row__icon docs-row__icon--solid pw-tile" style={{ '--tile': tileColour(l.name) }} aria-hidden>
            {(l.name || '?').trim().charAt(0).toUpperCase()}
          </span>
          <span className="docs-row__text">
            <span className="docs-row__name">{l.name}</span>
            <span className="docs-row__meta">
              {/* Only the name on a phone: the username and website show on a computer and in the login itself. */}
              <span className="pw-who">{[l.username, site !== l.name.toLowerCase() && site].filter(Boolean).join(' · ') || 'No username'}</span>
              {weak.has(l.id) && <span className="pw-pill">Weak</span>}
              {reused.has(l.id) && <span className="pw-pill">Reused</span>}
            </span>
          </span>
        </button>
        <span className="docs-actions">
          {actions.map((x) => (
            <IconButton key={x.label} tip size={16} icon={x.icon} tone={x.danger ? 'danger' : undefined} label={x.tip} onClick={x.onClick} />
          ))}
        </span>
        {/* On a phone, opening the website stays on the row, beside the menu with the rest. */}
        {l.url && (
          <span className="pw-open">
            <IconButton size={18} icon={ExternalLink} label={`Open ${site}`} onClick={() => window.open(siteLink(l.url), '_blank', 'noopener')} />
          </span>
        )}
        <span className="docs-menu">
          <RowMenu label={`Actions for ${l.name}`} items={actions} />
        </span>
      </li>
    );
  };

  const idRow = (item) => {
    const open = showing.has(item.id);
    const actions = [
      { icon: open ? EyeOff : Eye, label: open ? 'Hide number' : 'Show number', tip: `${open ? 'Hide' : 'Show'} the ${item.name} number`, onClick: () => toggleShown(item.id) },
      { icon: Copy, label: 'Copy number', tip: `Copy the ${item.name} number`, onClick: () => copyNumber(item) },
      ...(canShare() ? [{ icon: Share2, label: 'Share', tip: `Share ${item.name}`, onClick: () => setSharing({ item, kind: 'id' }) }] : []),
      { icon: Pencil, label: 'Edit', tip: `Edit ${item.name}`, onClick: () => setEditingId(item) },
      { icon: Trash2, label: 'Delete', tip: `Delete ${item.name}`, danger: true, onClick: () => removeId(item) },
    ];
    return (
      <li key={item.id} className="docs-item" {...dragProps(item.id, 'id')}>
        <button type="button" className="docs-row" onClick={() => setEditingId(item)}>
          <span className="docs-row__icon docs-row__icon--solid pw-tile pw-tile--id" aria-hidden>
            <IdCard size={20} />
          </span>
          <span className="docs-row__text">
            <span className="docs-row__name">{item.name}</span>
            <span className="docs-row__meta pw-number">{open ? item.number : hiddenNumber(item.number)}</span>
          </span>
        </button>
        <span className="docs-actions">
          {actions.map((x) => (
            <IconButton key={x.label} tip size={16} icon={x.icon} tone={x.danger ? 'danger' : undefined} label={x.tip} onClick={x.onClick} />
          ))}
        </span>
        <span className="docs-menu">
          <RowMenu label={`Actions for ${item.name}`} items={actions} />
        </span>
      </li>
    );
  };
  const shownIds = ids.filter((i) => (q ? `${i.name} ${i.notes}`.toLowerCase().includes(q) : inFolder(i) === here));

  // A folder: what is directly in it (folders, and this tab's logins or IDs), and what can be done with it.
  const folderRow = (f) => {
    const inside = folders.filter((x) => x.parentId === f.id).length;
    const items = (tab === 'ids' ? ids : logins).filter((x) => inFolder(x) === f.id).length;
    const meta = [inside && plural(inside, 'folder'), items && plural(items, tab === 'ids' ? 'ID' : 'login')].filter(Boolean).join(', ') || 'Empty';
    const actions = [
      { icon: Pencil, label: 'Rename', tip: `Rename ${f.name}`, onClick: () => setFolderDialog(f) },
      { icon: Trash2, label: 'Delete folder', tip: `Delete ${f.name}`, danger: true, onClick: () => removeFolder(f) },
    ];
    return (
      <li key={f.id} className={cx('docs-item', dropOn === f.id && 'is-drop')} {...dragProps(f.id, 'folder')} {...dropProps(f.id)}>
        <button type="button" className="docs-row" onClick={() => setHere(f.id)}>
          <span className="docs-row__icon docs-row__icon--solid docs-row__icon--folder" aria-hidden>
            <Folder size={20} />
          </span>
          <span className="docs-row__text">
            <span className="docs-row__name">{f.name}</span>
            <span className="docs-row__meta">{meta}</span>
          </span>
        </button>
        <span className="docs-actions">
          {actions.map((x) => (
            <IconButton key={x.label} tip size={16} icon={x.icon} tone={x.danger ? 'danger' : undefined} label={x.tip} onClick={x.onClick} />
          ))}
        </span>
        <span className="docs-menu">
          <RowMenu label={`Actions for ${f.name}`} items={actions} />
        </span>
      </li>
    );
  };
  const pathBar = (
    <nav className="docs-path" aria-label="Folder path">
      <button type="button" className={cx('docs-path__part', !current && 'is-here', dropOn === null && 'is-drop')} aria-current={!current ? 'location' : undefined} onClick={() => setHere(null)} {...dropProps(null)}>
        All
      </button>
      {path.map((f) => (
        <span key={f.id} className="docs-path__step">
          <ChevronRight size={14} aria-hidden />
          <button type="button" className={cx('docs-path__part', f === current && 'is-here', dropOn === f.id && 'is-drop')} aria-current={f === current ? 'location' : undefined} onClick={() => setHere(f.id)} {...dropProps(f.id)}>
            {f.name}
          </button>
        </span>
      ))}
    </nav>
  );

  const onIds = tab === 'ids';
  const addButton = onIds ? (
    <Button variant="primary" icon={Plus} onClick={() => setEditingId({ folderId: here })}>
      Add ID
    </Button>
  ) : (
    <Button variant="primary" icon={Plus} onClick={() => setEditing({ folderId: here })}>
      Add login
    </Button>
  );
  const warnings = weak.size + reused.size;

  return (
    <div className="page page--passwords">
      <PageHeader
        title="Passwords"
        subtitle={onIds ? (ids.length ? plural(ids.length, 'ID') : 'Unlocked') : logins.length ? plural(logins.length, 'login') : 'Unlocked'}
        actions={
          <>
            <ActionsMenu
              items={[
                { icon: FolderPlus, label: current ? `New folder in ${current.name}` : 'New folder', onClick: () => setFolderDialog({ new: true }) },
                { icon: Lock, label: 'Lock now', onClick: lock },
                '-',
                ...menu,
              ]}
            />
            {addButton}
          </>
        }
      />
      <div className="pw-page">
        <div className={cx('pw-notes', notesShrunk && 'is-shrunk')}>
          <IconButton
            tip
            size={16}
            icon={notesShrunk ? ChevronDown : ChevronUp}
            className="pw-notes__toggle"
            label={notesShrunk ? 'Show the notes' : 'Shrink the notes'}
            aria-expanded={!notesShrunk}
            onClick={() => shrinkNotes(!notesShrunk)}
          />
          {notesShrunk ? (
            <button type="button" className="hint pw-notes__folded" onClick={() => shrinkNotes(false)}>
              <Info size={14} aria-hidden /> Sync and filling notes
              {unreadable > 0 && (
                <span className="pw-notes__warn">
                  <TriangleAlert size={14} aria-hidden /> {plural(unreadable, 'item')} can't be opened here yet
                </span>
              )}
            </button>
          ) : (
            <div className="pw-notes__lines">
        <SyncLine />
        <FillLine fill={fill} onTurnOn={turnOnFilling} />
        <BrowserFillLine onSetUp={() => setDialog('browser')} />
        {unreadable > 0 && (
          <p className="hint pw-notice">
            <TriangleAlert size={14} aria-hidden /> {plural(unreadable, 'item')} came from Passwords set up separately on another
            device, with another master password, and can't be opened here yet.{' '}
            <button type="button" className="link pw-gate__forgot" onClick={() => setDialog('adopt')}>
              Open with that master password
            </button>
          </p>
        )}
            </div>
          )}
        </div>
        <Segmented
          label="Passwords or IDs"
          className="pw-tabs"
          value={tab}
          onChange={(v) => {
            setTab(v);
            setQuery('');
          }}
          options={[
            { value: 'logins', label: 'Logins', count: logins.length || null },
            { value: 'ids', label: 'IDs', count: ids.length || null },
          ]}
        />
        {!q && pathBar}
        {onIds ? (
          !ids.length && !subfolders.length && !current ? (
            <EmptyState icon={IdCard} title="Add your first ID" action={addButton}>
              Keep ID numbers like Aadhaar, PAN or your passport here, scrambled with your master password.
            </EmptyState>
          ) : (
            <>
              <label className="notes-search docs-search">
                <Search size={16} aria-hidden />
                <input className="input input--bare" value={query} placeholder="Search IDs" aria-label="Search IDs" onChange={(e) => setQuery(e.target.value)} />
              </label>
              {subfolders.length + shownIds.length ? (
                <ul className="docs-list">
                  {subfolders.map(folderRow)}
                  {shownIds.map(idRow)}
                </ul>
              ) : (
                <p className="hint">{q ? 'No IDs match.' : 'Nothing in this folder yet.'}</p>
              )}
            </>
          )
        ) : !logins.length && !subfolders.length && !current ? (
          <EmptyState
            icon={ShieldCheck}
            title="Add your first login"
            action={
              <div className="docs-empty-actions">
                {addButton}
                <Button icon={Upload} onClick={() => fileInput.current.click()}>
                  Import from a browser
                </Button>
              </div>
            }
          >
            Save logins one by one, or import the passwords file your browser or password app exports.
          </EmptyState>
        ) : (
          <>
            <label className="notes-search docs-search">
              <Search size={16} aria-hidden />
              <input className="input input--bare" value={query} placeholder="Search passwords" aria-label="Search passwords" onChange={(e) => setQuery(e.target.value)} />
            </label>
            {warnings > 0 && (
              <Segmented
                label="Show"
                size="sm"
                className="pw-filter"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: 'all', label: 'All', count: logins.length },
                  ...(weak.size ? [{ value: 'weak', label: 'Weak', count: weak.size }] : []),
                  ...(reused.size ? [{ value: 'reused', label: 'Reused', count: reused.size }] : []),
                ]}
              />
            )}
            {subfolders.length + shown.length ? (
              <ul className="docs-list">
                {subfolders.map(folderRow)}
                {shown.map(row)}
              </ul>
            ) : (
              <p className="hint">{everywhere ? 'No logins match.' : 'Nothing in this folder yet.'}</p>
            )}
          </>
        )}
      </div>

      <input
        ref={fileInput}
        type="file"
        accept=".csv,.json,text/csv,application/json"
        hidden
        onChange={(e) => {
          importFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {recoveryDialog}
      {editing && <LoginDialog login={editing} folders={folderChoices} onClose={() => setEditing(null)} onDelete={remove} />}
      {sharing && <ShareSecretDialog item={sharing.item} kind={sharing.kind} onClose={() => setSharing(null)} />}
      {editingId && <IdDialog item={editingId} folders={folderChoices} onClose={() => setEditingId(null)} onDelete={removeId} />}
      {folderDialog && (
        <FolderNameDialog
          title={folderDialog.new ? (current ? `New folder in ${current.name}` : 'New folder') : 'Rename folder'}
          saveLabel={folderDialog.new ? 'Create folder' : 'Rename'}
          initial={folderDialog.new ? '' : folderDialog.name}
          onSave={async (name) => {
            if (folderDialog.new) await saveFolder({ name, parentId: here });
            else await saveFolder({ ...folderDialog, name });
          }}
          onClose={() => setFolderDialog(null)}
        />
      )}
      {dialog === 'browser' && <BrowserFillDialog onClose={() => setDialog(null)} />}
      {dialog === 'settings' && (
        <SettingsDialog
          fingerprint={fingerprint}
          canFingerprint={canFingerprint}
          onFingerprint={(on) => (on ? setDialog('fingerprint') : setFingerprint(false))}
          onChangeMaster={() => setDialog('change')}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'change' && (
        <AskDialog
          title="Change master password"
          saveLabel="Change"
          fields={[
            { name: 'current', label: 'Current master password' },
            { name: 'next', label: 'New master password', newPassword: true },
          ]}
          onSave={async ({ current, next }) => {
            await changeMasterPassword(current, next);
            await turnOffFingerprint();
            setFingerprint(false);
            toast.success(fingerprint ? 'Master password changed. Turn fingerprint unlock on again in Password settings.' : 'Master password changed.');
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'fingerprint' && (
        <AskDialog
          title="Turn on fingerprint unlock"
          saveLabel="Continue"
          intro="Type your master password once. Then the phone asks for your fingerprint, and keeps the key to your passwords behind it."
          fields={[{ name: 'master', label: 'Master password' }]}
          onSave={async ({ master }) => {
            if (await turnOnFingerprint(await rawKeyFor(master))) {
              setFingerprint(true);
              toast.success('Fingerprint unlock is on.');
            }
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'adopt' && (
        <AskDialog
          title="Move the other device's logins here"
          saveLabel="Move logins"
          intro="Type the master password (or recovery key) you set up Passwords with on the other device. Its logins are then scrambled with this vault's master password, and open on every device."
          fields={[{ name: 'secret', label: "Other device's master password" }]}
          onSave={async ({ secret }) => {
            const moved = await adoptLogins(secret);
            toast.success(moved ? `Moved ${plural(moved, 'login')}.` : 'Nothing left to move.');
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.importText && (
        <AskDialog
          title="Import a Onedesk passwords file"
          saveLabel="Import"
          intro="This file is scrambled. Type the master password it was saved with."
          fields={[{ name: 'password', label: "File's master password" }]}
          onSave={async ({ password }) => {
            const added = await importVaultExport(dialog.importText, password);
            toast.success(added ? `Added ${plural(added, 'login')}.` : 'Nothing new to add.');
          }}
          onClose={() => setDialog(null)}
        />
      )}
      <p className="hint docs-note pw-foot">
        <LifeBuoy size={12} aria-hidden /> Logins and IDs are scrambled with your master password before they are saved or synced.
      </p>
    </div>
  );
}
