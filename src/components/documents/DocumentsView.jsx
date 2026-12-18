import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Check, CheckCheck, ChevronRight, Download, ListChecks, File, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileType, FileVideo, Presentation, Replace, FileUp, Folder, FolderInput, FolderPlus, Link2, NotebookPen, Pencil, Search, Share2, Table2, Trash2, Users, X,
} from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../layout/PageHeader';
import { Button, IconButton } from '../ui/Button';
import { EmptyState } from '../ui/misc';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { FormDialog } from '../modules/FormDialog';
import { ConfirmDialog } from '../ui/ConfirmDialog';
import { RowMenu } from '../modules/TableView';
import { FileViewer, viewKind } from './FileViewer';
import { cloudFiles, getSyncState } from '../../sync/syncService';
import {
  addFiles, createFolder, deleteDocumentPart, FILE_KIND_NAMES, fileKind, fileOf, fileSize, FOLDER_NAME_LIMIT, linkItems, moveDocument, moveFolder, renameDocument, renameFolder, replaceDocument, restoreDocumentPart, shownName, unlinkItem,
} from '../../services/documentService';
import { canShare, openFile as openInApp, saveFile, safeFileName, shareFile, shareFiles } from '../../platform/files';
import { platform } from '../../platform/alerts';
import { noteTitle } from '../../utils/notes';
import { meetingTitle } from '../../utils/meetings';
import { cx, plural } from '../../utils/cx';
import { useHoldToSelect } from '../../hooks/useHoldToSelect';
import { ActionsMenu } from '../ui/ActionsMenu';

const MOVE_TYPE = 'application/x-onedesk-move';

const FILE_ICONS = {
  image: FileImage, video: FileVideo, audio: FileAudio, pdf: FileType, sheet: FileSpreadsheet, slides: Presentation, word: FileText, zip: FileArchive, text: File, file: File,
};
const ITEM_ICONS = { note: NotebookPen, meeting: Users, table: Table2 };
const byName = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

function NameDialog({ title, saveLabel, start = '', placeholder = 'Project, service, year…', limit = FOLDER_NAME_LIMIT, onSave, onClose }) {
  const [name, setName] = useState(start);
  return (
    <FormDialog title={title} saveLabel={saveLabel} ready={!!name.trim()} onClose={onClose} onSave={() => onSave(name)}>
      <Field label="Name">
        <input
          className="input input--title"
          value={name}
          maxLength={limit}
          placeholder={placeholder}
          onChange={(e) => setName(e.target.value)}
          data-autofocus
        />
      </Field>
    </FormDialog>
  );
}

/** Picks notes, meetings and tables from all of Onedesk to list in a folder. */
function PickItemsDialog({ everything, listed, onAdd, onClose }) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(() => new Set());
  const shown = everything.filter((i) => `${i.name} ${i.where}`.toLowerCase().includes(query.trim().toLowerCase()));
  const toggle = (id) =>
    setChosen((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    <Modal
      title="Add from Onedesk"
      size="lg"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={!chosen.size} onClick={() => onAdd([...chosen])}>
            {chosen.size ? `Add ${plural(chosen.size, 'item')}` : 'Add'}
          </Button>
        </>
      }
    >
      <div className="docs-pick">
        <label className="notes-search">
          <Search size={16} aria-hidden />
          <input className="input input--bare" value={query} placeholder="Search notes, meetings and tables" aria-label="Search notes, meetings and tables" onChange={(e) => setQuery(e.target.value)} data-autofocus />
        </label>
        {shown.length ? (
          <ul className="docs-pick__list">
            {shown.map((item) => {
              const Icon = ITEM_ICONS[item.type];
              const already = listed.has(item.id);
              return (
                <li key={item.id}>
                  <label className={cx('docs-pick__row', already && 'is-listed')}>
                    <input type="checkbox" checked={already || chosen.has(item.id)} disabled={already} onChange={() => toggle(item.id)} />
                    <Icon size={18} aria-hidden />
                    <span className="docs-row__text">
                      <span className="docs-row__name">{item.name}</span>
                      <span className="docs-row__meta">{already ? `${item.where} · Already in this folder` : item.where}</span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint">{everything.length ? 'Nothing matches the search.' : 'Onedesk has no notes, meetings or tables yet.'}</p>
        )}
      </div>
    </Modal>
  );
}

/**
 * Picks the folder the selected files go into: every folder, inside the ones they are in, as on a
 * computer. The folder they are in now can't be picked; a search finds one by name, with its path.
 */
function MoveDialog({ folders, from, count, onMove, onClose }) {
  const [query, setQuery] = useState('');
  const [chosen, setChosen] = useState(null);
  const tree = useMemo(() => {
    const out = [];
    const walk = (parentId, depth, trail, above) =>
      folders
        .filter((f) => (f.parentId || null) === parentId)
        .sort(byName)
        .forEach((f) => {
          const path = [...trail, f.title];
          const kids = folders.filter((x) => x.parentId === f.id).length;
          out.push({ folder: f, depth, path: path.join(' › '), above, kids });
          walk(f.id, depth + 1, path, [...above, f.id]);
        });
    walk(null, 0, [], []);
    return out;
  }, [folders]);
  // Folders fold like a computer's folder tree; the way to the folder the files are in now starts open.
  const [unfolded, setUnfolded] = useState(() => new Set(tree.find((t) => t.folder.id === from)?.above || []));
  const toggle = (id) =>
    setUnfolded((was) => {
      const next = new Set(was);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const q = query.trim().toLowerCase();
  const shown = q ? tree.filter((t) => t.folder.title.toLowerCase().includes(q)) : tree.filter((t) => t.above.every((id) => unfolded.has(id)));
  return (
    <Modal
      title={`Move ${plural(count, 'file')}`}
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={FolderInput} disabled={!chosen} onClick={() => onMove(chosen)}>
            {chosen ? `Move to ${chosen.title}` : 'Move'}
          </Button>
        </>
      }
    >
      <div className="docs-pick">
        <label className="notes-search">
          <Search size={16} aria-hidden />
          <input className="input input--bare" value={query} placeholder="Search folders" aria-label="Search folders" onChange={(e) => setQuery(e.target.value)} />
        </label>
        {shown.length ? (
          <ul className="docs-pick__list" role="radiogroup" aria-label="Folders">
            {shown.map(({ folder, depth, path, kids }) => {
              const isHere = folder.id === from;
              const open = unfolded.has(folder.id);
              return (
                <li key={folder.id} className="docs-move__item" style={q ? undefined : { paddingLeft: `${depth * 1.25}rem` }}>
                  {!q && (
                    <button
                      type="button"
                      className={cx('docs-move__fold', open && 'is-open')}
                      disabled={!kids}
                      aria-expanded={kids ? open : undefined}
                      aria-label={kids ? `${open ? 'Fold' : 'Open'} ${folder.title}` : undefined}
                      tabIndex={kids ? 0 : -1}
                      onClick={() => toggle(folder.id)}
                    >
                      {kids > 0 && <ChevronRight size={15} aria-hidden />}
                    </button>
                  )}
                  <label className={cx('docs-pick__row', 'docs-move__row', isHere && 'is-listed', chosen?.id === folder.id && 'is-chosen')}>
                    <input type="radio" name="move-to" checked={chosen?.id === folder.id} disabled={isHere} onChange={() => setChosen(folder)} />
                    <Folder size={18} aria-hidden />
                    <span className="docs-row__text">
                      <span className="docs-row__name">{folder.title}</span>
                      {(isHere || q) && <span className="docs-row__meta">{isHere ? 'They are in this folder now' : path}</span>}
                    </span>
                    {!q && kids > 0 && !open && <span className="docs-move__kids">{plural(kids, 'folder')}</span>}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint">No folder has "{query.trim()}" in its name.</p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The Documents tab of Modules: folders in folders, like on a computer. A folder holds folders, files you
 * add, and Onedesk's own notes, meetings and tables. `folderId` is the open folder, null at the top.
 */
export function DocumentsView({ folderId, onOpen, tabs }) {
  const { folders, documents, notes, meetings, tables, modules } = usePlanner();
  const toast = useToast();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const replaceInput = useRef(null);
  const [replacing, setReplacing] = useState(null); // the file a new one goes in place of
  const [renaming, setRenaming] = useState(null); // the file being renamed
  const [selectingIn, setSelectingIn] = useState(null); // the folder whose files are being selected
  const [picked, setPicked] = useState(() => new Set());
  const lastPicked = useRef(null); // for Shift-click: the file ticked last
  // A right click or a long press on a file starts selecting with that file ticked (or ticks it when already selecting).
  const holdProps = useHoldToSelect((id) => holdPick(id));
  const [fetching, setFetching] = useState(null); // the file being fetched from the cloud
  const [dialog, setDialog] = useState(null); // 'folder' | 'rename' | 'pick'
  const [over, setOver] = useState(false);
  const [dropOn, setDropOn] = useState(undefined); // the folder (or null for the top) a folder or file is dragged over
  const [query, setQuery] = useState('');
  const [sure, setSure] = useState(null); // a folder with things in it, waiting for a yes
  const [moving, setMoving] = useState(false); // the selected files' folder picker is open

  // A folder in a folder that went to the trash goes with it.
  const live = useMemo(() => {
    const byId = new Map(folders.map((f) => [f.id, f]));
    const ok = new Map();
    const check = (f, seen = new Set()) => {
      if (ok.has(f.id)) return ok.get(f.id);
      if (seen.has(f.id)) return false;
      seen.add(f.id);
      const parent = f.parentId && byId.get(f.parentId);
      const result = !f.parentId || (!!parent && check(parent, seen));
      ok.set(f.id, result);
      return result;
    };
    return folders.filter((f) => check(f));
  }, [folders]);

  const everything = useMemo(() => {
    const moduleName = new Map(modules.map((m) => [m.id, m.title]));
    return [
      ...notes.map((n) => ({ id: n.id, type: 'note', name: noteTitle(n), where: 'Note', go: `/notes?id=${n.id}` })),
      ...meetings.map((n) => ({ id: n.id, type: 'meeting', name: meetingTitle(n), where: 'Meeting', go: `/meetings?id=${n.id}` })),
      ...tables
        .filter((t) => moduleName.has(t.moduleId))
        .map((t) => ({ id: t.id, type: 'table', name: t.title, where: `Table in ${moduleName.get(t.moduleId)}`, go: `/modules?id=${t.moduleId}&table=${t.id}` })),
    ].sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }));
  }, [notes, meetings, tables, modules]);
  const itemById = useMemo(() => new Map(everything.map((i) => [i.id, i])), [everything]);

  const current = folderId ? live.find((f) => f.id === folderId) : null;
  const path = [];
  for (let f = current; f; f = live.find((p) => p.id === f.parentId)) path.unshift(f);
  const here = current?.id ?? null;
  const subfolders = live.filter((f) => (f.parentId || null) === here).sort(byName);
  const files = here ? documents.filter((d) => d.folderId === here).sort(byName) : [];
  const items = (current?.items || []).map((id) => itemById.get(id)).filter(Boolean);
  const listed = new Set(current?.items || []);
  const countIn = (f) => {
    const inner = live.filter((c) => c.parentId === f.id).length;
    const own = documents.filter((d) => d.folderId === f.id).length + (f.items || []).filter((id) => itemById.has(id)).length;
    return [inner && plural(inner, 'folder'), own && plural(own, 'item')].filter(Boolean).join(', ') || 'Empty';
  };

  const isEmpty = (f) => !live.some((c) => c.parentId === f.id) && !documents.some((d) => d.folderId === f.id) && !(f.items || []).some((id) => itemById.has(id));
  const open = (id) => {
    setQuery('');
    setSelectingIn(null);
    onOpen(id);
  };

  // Search looks only in the open folder (at the top: the top folders), by the names as shown.
  const q = query.trim().toLowerCase();
  const hit = (name) => !q || (name || '').toLowerCase().includes(q);
  const shownFolders = subfolders.filter((f) => hit(f.title));
  const shownFiles = files.filter((d) => hit(shownName(d.title)));
  const shownItems = items.filter((i) => hit(i.name));
  const nothingFound = !!q && !shownFolders.length && !shownFiles.length && !shownItems.length;

  const fail = (err) => toast.error(err.message);
  const withUndo = (message, id) =>
    toast.push({ message, action: { label: 'Undo', onClick: () => restoreDocumentPart(id).catch(fail) } });

  // Dragging a folder (or a file) onto a folder moves it in there; onto a part of the path, up to that folder.
  const dragging = (e) => e.dataTransfer.types.includes(MOVE_TYPE);
  // Files from the computer can be dropped onto a folder too: they are added into it.
  const droppingFiles = (e, targetId) => !!targetId && e.dataTransfer.types.includes('Files');
  const dragProps = (note) => ({
    draggable: !selecting,
    onDragStart: (e) => {
      e.dataTransfer.setData(MOVE_TYPE, JSON.stringify({ id: note.id, kind: note.kind }));
      e.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => setDropOn(undefined),
  });
  const dropProps = (targetId) => ({
    onDragOver: (e) => {
      const files = droppingFiles(e, targetId);
      if (!dragging(e) && !files) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = files ? 'copy' : 'move';
      setOver(false);
      if (dropOn !== targetId) setDropOn(targetId);
    },
    onDragLeave: (e) => !e.currentTarget.contains(e.relatedTarget) && setDropOn(undefined),
    onDrop: (e) => {
      if (droppingFiles(e, targetId) && e.dataTransfer.files?.length) {
        e.preventDefault();
        e.stopPropagation();
        setDropOn(undefined);
        addInto(targetId, [...e.dataTransfer.files]);
        return;
      }
      if (!dragging(e)) return;
      e.preventDefault();
      e.stopPropagation();
      setDropOn(undefined);
      moveInto(JSON.parse(e.dataTransfer.getData(MOVE_TYPE) || '{}'), targetId);
    },
  });
  const moveInto = async ({ id, kind }, targetId) => {
    const item = live.find((n) => n.id === id) || files.find((n) => n.id === id);
    if (!item || id === targetId) return;
    const target = targetId ? live.find((n) => n.id === targetId)?.title : 'Documents';
    const isFolder = kind === 'folder';
    if (!isFolder && !targetId) return; // a file always stays in a folder
    const from = isFolder ? item.parentId || null : item.folderId;
    try {
      const moved = isFolder ? await moveFolder(id, targetId) : await moveDocument(id, targetId);
      if (!moved) return;
      const name = isFolder ? item.title : shownName(item.title);
      toast.push({
        message: `Moved "${name}" to ${target}.`,
        action: { label: 'Undo', onClick: () => (isFolder ? moveFolder(id, from) : moveDocument(id, from)).catch(fail) },
      });
    } catch (err) {
      fail(err);
    }
  };

  const addInto = async (folderId, list) => {
    try {
      const added = await addFiles(folderId, list);
      const name = live.find((f) => f.id === folderId)?.title;
      toast.success(added.length === 1 ? `Added "${added[0].title}" to ${name}.` : `Added ${plural(added.length, 'file')} to ${name}.`);
    } catch (err) {
      fail(err);
    }
  };

  const add = async (list) => {
    if (!here || !list?.length) return;
    try {
      const added = await addFiles(here, list);
      toast.success(added.length === 1 ? `Added "${added[0].title}".` : `Added ${plural(added.length, 'file')}.`);
    } catch (err) {
      fail(err);
    }
  };

  // The file itself: the copy on this device, or fetched from the cloud when it was added on another one.
  const getFile = async (doc) => {
    setFetching(doc.id);
    try {
      const blob = await fileOf(doc, cloudFiles());
      if (blob) return blob;
      const { status } = getSyncState();
      toast.push({
        message:
          status === 'off' || status === 'signed-out'
            ? 'This file was added on another device. Sign in to sync in Settings to get it here too.'
            : "This file isn't in the cloud yet. Open Onedesk on the device it was added on, so it can send it.",
        duration: 6000,
      });
      return null;
    } finally {
      setFetching(null);
    }
  };

  // A tap shows the file in Onedesk's own viewer; other kinds open in the app for them.
  const [viewing, setViewing] = useState(null); // { doc, docs }
  // Keys, like a file window: Backspace goes up to the folder this one is in, Ctrl+N makes a new folder here.
  const keys = useRef(null);
  keys.current = { busy: !!viewing || !!dialog, current, open: () => setDialog('folder'), up: () => open(current?.parentId || null) };
  useEffect(() => {
    const onKey = (e) => {
      const k = keys.current;
      if (e.defaultPrevented || k.busy || e.altKey) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        k.open();
        return;
      }
      if (e.key !== 'Backspace' || e.ctrlKey || e.metaKey || !k.current) return;
      const t = e.target;
      if (t.closest?.('input, textarea, select, [role="dialog"]') || t.isContentEditable) return;
      e.preventDefault();
      k.up();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const showFile = (doc, docs) => (viewKind(doc) ? setViewing({ doc, docs: docs?.some((d) => d.id === doc.id) ? docs : [doc] }) : openFile(doc));

  // Opens the file in the app for it; when nothing here opens that kind of file, it is saved instead.
  const openFile = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (!blob) return undefined;
      if (await openInApp(blob, safeFileName(doc.title))) return undefined;
      const saved = await saveFile(blob, safeFileName(doc.title));
      if (saved) toast.success('Saved a copy.');
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  const saveCopy = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (!blob) return undefined;
      const saved = await saveFile(blob, safeFileName(doc.title));
      if (saved) toast.success('Saved a copy.');
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  // The system's own Share window: WhatsApp, Outlook, Teams, Nearby sharing...
  const shareDoc = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (!blob) return undefined;
      await shareFile(blob, safeFileName(doc.title), shownName(doc.title));
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  // An empty folder goes at once; one with things in it asks first. Both can be undone from the toast.
  const deleteFolder = async (f, asked = false) => {
    if (!asked && !isEmpty(f)) return setSure(f);
    setSure(null);
    try {
      await deleteDocumentPart(f.id);
      if (f.id === here) open(f.parentId || null);
      withUndo(asked ? `Moved "${f.title}" and what is in it to trash.` : `Moved "${f.title}" to trash.`, f.id);
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  const folderRow = (f, meta) => (
    <li key={f.id} className={cx('docs-item', dropOn === f.id && 'is-drop')} {...dragProps(f)} {...dropProps(f.id)}>
      <button type="button" className="docs-row" onClick={() => open(f.id)}>
        <span className="docs-row__icon docs-row__icon--solid docs-row__icon--folder">
          <Folder size={20} aria-hidden />
        </span>
        <span className="docs-row__text">
          <span className="docs-row__name">{f.title}</span>
          <span className="docs-row__meta">{meta}</span>
        </span>
      </button>
      <IconButton tip size={16} icon={Trash2} tone="danger" label={`Delete ${f.title}`} onClick={() => deleteFolder(f)} />
    </li>
  );

  const fileRow = (d, where) => {
    const kind = fileKind(d);
    const Icon = FILE_ICONS[kind];
    const name = shownName(d.title);
    const isPicked = selecting && picked.has(d.id);
    const actions = [
      ...(canShare() ? [{ icon: Share2, label: 'Share', tip: `Share ${name}`, onClick: () => shareDoc(d) }] : []),
      { icon: Pencil, label: 'Rename', tip: `Rename ${name}`, onClick: () => setRenaming(d) },
      {
        icon: Replace,
        label: 'Replace with another file',
        tip: `Replace ${name} with another file`,
        onClick: () => {
          setReplacing(d);
          replaceInput.current.click();
        },
      },
      { icon: Download, label: 'Save a copy', tip: `Save a copy of ${name}`, onClick: () => saveCopy(d) },
      {
        icon: Trash2,
        label: 'Delete',
        tip: `Delete ${name}`,
        danger: true,
        onClick: () =>
          deleteDocumentPart(d.id)
            .then(() => withUndo(`Moved "${name}" to trash.`, d.id))
            .catch(fail),
      },
    ];
    return (
      <li key={d.id} className={cx('docs-item', isPicked && 'is-picked')} {...dragProps(d)}>
        <button
          type="button"
          className="docs-row"
          aria-pressed={selecting ? isPicked : undefined}
          aria-label={selecting ? `Select ${name}` : undefined}
          onClick={(e) => (selecting ? (e.shiftKey ? pickRange(d.id) : pick(d.id)) : showFile(d, shownFiles))}
          {...holdProps(d.id)}
        >
          {selecting && (
            <span className="docs-check" aria-hidden>
              {isPicked && <Check size={14} strokeWidth={3} />}
            </span>
          )}
          <span className={`docs-row__icon docs-row__icon--solid docs-row__icon--${kind}`}>
            <Icon size={20} aria-hidden />
          </span>
          <span className="docs-row__text">
            <span className="docs-row__name">{name}</span>
            <span className="docs-row__meta">{fetching === d.id ? 'Getting it from the cloud…' : [FILE_KIND_NAMES[kind], fileSize(d.size), where].filter(Boolean).join(' · ')}</span>
          </span>
        </button>
        {!selecting && (
          <>
            {/* On a computer each action has its own button; on a phone they are in one menu. */}
            <span className="docs-actions">
              {actions.map((x) => (
                <IconButton key={x.label} tip size={16} icon={x.icon} tone={x.danger ? 'danger' : undefined} label={x.tip} onClick={x.onClick} />
              ))}
            </span>
            <span className="docs-menu">
              <RowMenu label={`Actions for ${name}`} items={actions} />
            </span>
          </>
        )}
      </li>
    );
  };

  // Selecting is for files only: folders and listed Onedesk items stay as they are.
  const selecting = !!here && selectingIn === here;
  const pickedFiles = files.filter((d) => picked.has(d.id));
  const allPicked = shownFiles.length > 0 && shownFiles.every((d) => picked.has(d.id));
  const startSelecting = () => {
    setPicked(new Set());
    setSelectingIn(here);
  };
  const holdPick = (id) => {
    if (!here) return;
    lastPicked.current = id;
    if (selecting) {
      setPicked((now) => new Set(now).add(id));
      return;
    }
    setPicked(new Set([id]));
    setSelectingIn(here);
  };
  const pickRange = (id) => {
    const ids = shownFiles.map((d) => d.id);
    const from = ids.indexOf(lastPicked.current);
    const to = ids.indexOf(id);
    if (from < 0 || to < 0) return pick(id);
    const [a, b] = from < to ? [from, to] : [to, from];
    setPicked((now) => {
      const next = new Set(now);
      ids.slice(a, b + 1).forEach((x) => next.add(x));
      return next;
    });
    lastPicked.current = id;
  };
  const pick = (id) => {
    lastPicked.current = id;
    return setPicked((now) => {
      const next = new Set(now);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };
  useEffect(() => {
    if (!selecting) return undefined;
    const onKey = (e) => {
      if (e.key !== 'Escape' || document.querySelector('[role="dialog"]')) return;
      setSelectingIn(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [selecting]);
  const pickAll = () => setPicked(allPicked ? new Set() : new Set(shownFiles.map((d) => d.id)));
  const deletePicked = async () => {
    const ids = pickedFiles.map((d) => d.id);
    if (!ids.length) return;
    try {
      for (const id of ids) await deleteDocumentPart(id);
      setSelectingIn(null);
      toast.push({
        message: ids.length === 1 ? `Moved "${shownName(pickedFiles[0].title)}" to trash.` : `Moved ${plural(ids.length, 'file')} to trash.`,
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              for (const id of ids) await restoreDocumentPart(id);
            } catch (err) {
              fail(err);
            }
          },
        },
      });
    } catch (err) {
      fail(err);
    }
  };

  // All selected files go to the Share window together.
  const sharePicked = async () => {
    if (!pickedFiles.length) return undefined;
    try {
      const list = [];
      for (const d of pickedFiles) {
        const blob = await getFile(d);
        if (!blob) return undefined; // the toast says why
        list.push({ blob, name: safeFileName(d.title) });
      }
      const title = list.length === 1 ? shownName(pickedFiles[0].title) : plural(list.length, 'file');
      if (await shareFiles(list, title)) setSelectingIn(null);
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  const movePicked = async (target) => {
    const moved = [];
    setMoving(false);
    try {
      for (const d of pickedFiles) if (await moveDocument(d.id, target.id)) moved.push({ id: d.id, from: d.folderId });
      setSelectingIn(null);
      if (!moved.length) return;
      toast.push({
        message: moved.length === 1 ? `Moved "${shownName(pickedFiles[0].title)}" to ${target.title}.` : `Moved ${plural(moved.length, 'file')} to ${target.title}.`,
        action: {
          label: 'Undo',
          onClick: async () => {
            try {
              for (const m of moved) await moveDocument(m.id, m.from);
            } catch (err) {
              fail(err);
            }
          },
        },
      });
    } catch (err) {
      fail(err);
    }
  };

  const empty = !subfolders.length && !files.length && !items.length;

  return (
    <div
      className={cx('docs', over && 'is-over')}
      onDragOver={(e) => {
        if (!here || !e.dataTransfer.types.includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
      onDrop={(e) => {
        if (!here) return;
        e.preventDefault();
        setOver(false);
        add([...e.dataTransfer.files]);
      }}
    >
      <PageHeader
        title={current ? current.title : 'Modules'}
        subtitle={current ? countIn(current) : live.length ? plural(live.filter((f) => !f.parentId).length, 'folder') : 'Folders for your files and Onedesk items'}
        actions={
          <>
            <ActionsMenu
              items={[
                { icon: FileUp, label: 'Add files', hidden: !current, onClick: () => fileInput.current.click() },
                { icon: Link2, label: 'Add from Onedesk', hidden: !current, onClick: () => setDialog('pick') },
                { icon: ListChecks, label: 'Select files', hidden: !current || !files.length, onClick: startSelecting },
                '-',
                { icon: Pencil, label: 'Rename folder', hidden: !current, onClick: () => setDialog('rename') },
                { icon: Trash2, label: 'Delete folder', danger: true, hidden: !current, onClick: () => deleteFolder(current) },
              ]}
            />
            <Button variant="primary" icon={FolderPlus} onClick={() => setDialog('folder')}>
              New folder
            </Button>
          </>
        }
      />
      {!current && tabs}
      <nav className="docs-path" aria-label="Folder path">
        <button type="button" className={cx('docs-path__part', !current && 'is-here', dropOn === null && 'is-drop')} aria-current={!current ? 'location' : undefined} onClick={() => open(null)} {...dropProps(null)}>
          Documents
        </button>
        {path.map((f) => (
          <span key={f.id} className="docs-path__step">
            <ChevronRight size={14} aria-hidden />
            <button type="button" className={cx('docs-path__part', f === current && 'is-here', dropOn === f.id && 'is-drop')} aria-current={f === current ? 'location' : undefined} onClick={() => open(f.id)} {...dropProps(f.id)}>
              {f.title}
            </button>
          </span>
        ))}
      </nav>
      <label className="notes-search docs-search">
        <Search size={16} aria-hidden />
        <input
          className="input input--bare"
          value={query}
          placeholder={current ? `Search in ${current.title}` : 'Search folders'}
          aria-label={current ? `Search in ${current.title}` : 'Search folders'}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === 'Escape' && setQuery('')}
        />
        {query && <IconButton size={14} icon={X} label="Clear search" onClick={() => setQuery('')} />}
      </label>

      <input
        ref={replaceInput}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.target.files[0];
          e.target.value = '';
          if (!file || !replacing) return;
          replaceDocument(replacing.id, file)
            .then(() => toast.success(`Replaced "${shownName(replacing.title)}".`))
            .catch(fail)
            .finally(() => setReplacing(null));
        }}
      />
      <input
        ref={fileInput}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          add([...e.target.files]);
          e.target.value = '';
        }}
      />

      {selecting && (
        <div className="docs-select-bar" role="toolbar" aria-label="Selected files">
          <label className="docs-select-all">
            <input type="checkbox" checked={allPicked} onChange={pickAll} />
            All files
          </label>
          <span className="docs-select-count" aria-live="polite">
            {pickedFiles.length ? `${plural(pickedFiles.length, 'file')} selected` : 'Tap files to select them'}
          </span>
          <span className="docs-select-actions">
            {canShare() && (
              <Button icon={Share2} disabled={!pickedFiles.length} onClick={sharePicked}>
                Share
              </Button>
            )}
            <Button icon={FolderInput} disabled={!pickedFiles.length} onClick={() => setMoving(true)}>
              Move
            </Button>
            <Button variant="danger" icon={Trash2} disabled={!pickedFiles.length} onClick={deletePicked}>
              Delete
            </Button>
            <Button onClick={() => setSelectingIn(null)}>Cancel</Button>
          </span>
        </div>
      )}
      {selecting && (
        /* On a phone: a small dark bar floating above the menu, icons only (each says what it does on hold). */
        <div className="docs-select-pill" role="toolbar" aria-label="Selected files" data-popup>
          <IconButton tip size={20} icon={X} label="Stop selecting" onClick={() => setSelectingIn(null)} />
          <span className="docs-select-pill__count" aria-live="polite">
            {pickedFiles.length}
          </span>
          <IconButton tip size={20} icon={CheckCheck} label={allPicked ? 'Untick all' : 'Select all'} aria-pressed={allPicked} onClick={pickAll} />
          {canShare() && <IconButton tip size={20} icon={Share2} label="Share" disabled={!pickedFiles.length} onClick={sharePicked} />}
          <IconButton tip size={20} icon={FolderInput} label="Move" disabled={!pickedFiles.length} onClick={() => setMoving(true)} />
          <IconButton tip size={20} icon={Trash2} tone="danger" label="Delete" disabled={!pickedFiles.length} onClick={deletePicked} />
        </div>
      )}
      {nothingFound ? (
        <div className="module-empty">
          <EmptyState icon={Search} title="Nothing found" compact>
            {current ? `Nothing in this folder has "${query.trim()}" in its name.` : `No folder has "${query.trim()}" in its name.`}
          </EmptyState>
        </div>
      ) : empty ? (
        <div className="module-empty">
          <EmptyState
            icon={Folder}
            title={current ? 'This folder is empty' : 'No folders yet'}
            action={
              <div className="docs-empty-actions">
                <Button icon={FolderPlus} onClick={() => setDialog('folder')}>
                  New folder
                </Button>
                {current && (
                  <Button icon={FileUp} onClick={() => fileInput.current.click()}>
                    Add files
                  </Button>
                )}
                {current && (
                  <Button icon={Link2} onClick={() => setDialog('pick')}>
                    Add from Onedesk
                  </Button>
                )}
              </div>
            }
          >
            {current
              ? 'Make folders inside it, add files, or list notes, meetings and tables from Onedesk. Files can also be dropped here.'
              : 'Make a folder, then folders inside it, as deep as you like. Each one holds files and Onedesk items.'}
          </EmptyState>
        </div>
      ) : (
        <ul className="docs-list">
          {shownFolders.map((f) => folderRow(f, countIn(f)))}
          {shownFiles.map((d) => fileRow(d))}
          {shownItems.map((i) => {
            const Icon = ITEM_ICONS[i.type];
            return (
              <li key={i.id} className="docs-item">
                <button type="button" className="docs-row" onClick={() => navigate(i.go)}>
                  <span className={`docs-row__icon docs-row__icon--solid docs-row__icon--${i.type}`}>
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="docs-row__text">
                    <span className="docs-row__name">{i.name}</span>
                    <span className="docs-row__meta">{i.where}</span>
                  </span>
                </button>
                <IconButton tip size={16} icon={X} label={`Take ${i.name} out of this folder`} onClick={() => unlinkItem(here, i.id).catch(fail)} />
              </li>
            );
          })}
        </ul>
      )}
      {!q && current && files.some((d) => d.size != null) && (
        <p className="hint docs-note">
          {getSyncState().user
            ? 'Files are kept in your cloud too, so your other devices can open them.'
            : 'Files are kept on the device they were added on. Sign in to sync in Settings to open them on your other devices too.'}
        </p>
      )}

      {sure && (
        <ConfirmDialog
          title={`Delete "${sure.title}"?`}
          message={`It has ${countIn(sure)} in it. Everything in it goes to the trash with the folder, and can be brought back from Settings.`}
          confirmLabel="Delete folder"
          onConfirm={() => deleteFolder(sure, true)}
          onCancel={() => setSure(null)}
        />
      )}
      {dialog === 'folder' && (
        <NameDialog
          title={current ? `New folder in ${current.title}` : 'New folder'}
          saveLabel="Create folder"
          onClose={() => setDialog(null)}
          onSave={async (name) => {
            await createFolder(name, here);
          }}
        />
      )}
      {renaming && (
        <NameDialog
          title="Rename file"
          saveLabel="Save"
          start={shownName(renaming.title)}
          placeholder="File name"
          limit={190}
          onClose={() => setRenaming(null)}
          onSave={(name) => renameDocument(renaming.id, name)}
        />
      )}
      {viewing && (
        <FileViewer
          doc={viewing.doc}
          docs={viewing.docs}
          getFile={getFile}
          onOpenElsewhere={openFile}
          onSave={saveCopy}
          onShare={canShare() ? shareDoc : undefined}
          onReplace={(d, blob) => replaceDocument(d.id, new globalThis.File([blob], d.title, { type: blob.type || d.fileType || '' }))}
          onClose={() => setViewing(null)}
        />
      )}
      {moving && selecting && pickedFiles.length > 0 && (
        <MoveDialog folders={live} from={here} count={pickedFiles.length} onMove={movePicked} onClose={() => setMoving(false)} />
      )}
      {dialog === 'rename' && current && (
        <NameDialog title="Rename folder" saveLabel="Save" start={current.title} onClose={() => setDialog(null)} onSave={(name) => renameFolder(current.id, name)} />
      )}
      {dialog === 'pick' && current && (
        <PickItemsDialog
          everything={everything}
          listed={listed}
          onClose={() => setDialog(null)}
          onAdd={(ids) =>
            linkItems(current.id, ids)
              .then(() => {
                setDialog(null);
                toast.success(`Added ${plural(ids.length, 'item')}.`);
              })
              .catch(fail)
          }
        />
      )}
    </div>
  );
}
