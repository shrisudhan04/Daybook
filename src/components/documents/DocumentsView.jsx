import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronRight, Download, File, FileArchive, FileAudio, FileImage, FileSpreadsheet, FileText, FileType, FileVideo, Presentation, FileUp, Folder, FolderPlus, Link2, NotebookPen, Pencil, Search, Table2, Trash2, Users, X,
} from 'lucide-react';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { PageHeader } from '../layout/PageHeader';
import { Button, IconButton } from '../ui/Button';
import { EmptyState } from '../ui/misc';
import { Field } from '../ui/Field';
import { Modal } from '../ui/Modal';
import { FormDialog } from '../modules/FormDialog';
import {
  addFiles, createFolder, deleteDocumentPart, FILE_KIND_NAMES, fileKind, fileOf, fileSize, FOLDER_NAME_LIMIT, linkItems, renameFolder, restoreDocumentPart, unlinkItem,
} from '../../services/documentService';
import { saveFile, safeFileName } from '../../platform/files';
import { platform } from '../../platform/alerts';
import { noteTitle } from '../../utils/notes';
import { meetingTitle } from '../../utils/meetings';
import { cx, plural } from '../../utils/cx';

const FILE_ICONS = {
  image: FileImage, video: FileVideo, audio: FileAudio, pdf: FileType, sheet: FileSpreadsheet, slides: Presentation, word: FileText, zip: FileArchive, text: File, file: File,
};
const ITEM_ICONS = { note: NotebookPen, meeting: Users, table: Table2 };
const byName = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

function NameDialog({ title, saveLabel, start = '', onSave, onClose }) {
  const [name, setName] = useState(start);
  return (
    <FormDialog title={title} saveLabel={saveLabel} ready={!!name.trim()} onClose={onClose} onSave={() => onSave(name)}>
      <Field label="Name">
        <input
          className="input input--title"
          value={name}
          maxLength={FOLDER_NAME_LIMIT}
          placeholder="Project, service, year…"
          onChange={(e) => setName(e.target.value)}
          data-autofocus
        />
      </Field>
    </FormDialog>
  );
}

/** Picks notes, meetings and tables from all of Daybook to list in a folder. */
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
      title="Add from Daybook"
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
          <p className="hint">{everything.length ? 'Nothing matches the search.' : 'Daybook has no notes, meetings or tables yet.'}</p>
        )}
      </div>
    </Modal>
  );
}

/**
 * The Documents tab of Modules: folders in folders, like on a computer. A folder holds folders, files you
 * add, and Daybook's own notes, meetings and tables. `folderId` is the open folder, null at the top.
 */
export function DocumentsView({ folderId, onOpen, tabs }) {
  const { folders, documents, notes, meetings, tables, modules } = usePlanner();
  const toast = useToast();
  const navigate = useNavigate();
  const fileInput = useRef(null);
  const [dialog, setDialog] = useState(null); // 'folder' | 'rename' | 'pick'
  const [over, setOver] = useState(false);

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
  const liveIds = useMemo(() => new Set(live.map((f) => f.id)), [live]);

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

  const fail = (err) => toast.error(err.message);
  const withUndo = (message, id) =>
    toast.push({ message, action: { label: 'Undo', onClick: () => restoreDocumentPart(id).catch(fail) } });

  const add = async (list) => {
    if (!here || !list?.length) return;
    try {
      const added = await addFiles(here, list);
      toast.success(added.length === 1 ? `Added "${added[0].title}".` : `Added ${plural(added.length, 'file')}.`);
    } catch (err) {
      fail(err);
    }
  };

  const openFile = async (doc) => {
    try {
      const blob = await fileOf(doc);
      if (!blob) return toast.push({ message: 'This file was added on another device, so it is only kept there.' });
      const kind = fileKind(doc);
      if (platform === 'web' && (kind === 'pdf' || kind === 'image')) {
        const url = URL.createObjectURL(blob);
        window.open(url, '_blank', 'noopener');
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        return undefined;
      }
      const saved = await saveFile(blob, safeFileName(doc.title));
      if (saved) toast.success('Saved a copy.');
    } catch (err) {
      fail(err);
    }
    return undefined;
  };

  const removeFolder = async () => {
    try {
      await deleteDocumentPart(current.id);
      onOpen(current.parentId || null);
      withUndo(`Moved "${current.title}" and what is in it to trash.`, current.id);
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
        showSettingsLink={!current}
        title={current ? current.title : 'Modules'}
        subtitle={current ? countIn(current) : live.length ? plural(live.filter((f) => !f.parentId).length, 'folder') : 'Folders for your files and Daybook items'}
        actions={
          <>
            {current && <IconButton tip size={18} icon={Pencil} label="Rename folder" onClick={() => setDialog('rename')} />}
            {current && <IconButton tip size={18} icon={Trash2} tone="danger" label="Delete folder" onClick={removeFolder} />}
            {current && <IconButton tip size={18} icon={Link2} label="Add from Daybook" onClick={() => setDialog('pick')} />}
            {current && <IconButton tip size={18} icon={FileUp} label="Add files" onClick={() => fileInput.current.click()} />}
            <IconButton tip size={18} icon={FolderPlus} label="New folder" onClick={() => setDialog('folder')} />
          </>
        }
      />
      {!current && tabs}
      <nav className="docs-path" aria-label="Folder path">
        <button type="button" className={cx('docs-path__part', !current && 'is-here')} aria-current={!current ? 'location' : undefined} onClick={() => onOpen(null)}>
          Documents
        </button>
        {path.map((f) => (
          <span key={f.id} className="docs-path__step">
            <ChevronRight size={14} aria-hidden />
            <button type="button" className={cx('docs-path__part', f === current && 'is-here')} aria-current={f === current ? 'location' : undefined} onClick={() => onOpen(f.id)}>
              {f.title}
            </button>
          </span>
        ))}
      </nav>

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

      {empty ? (
        <div className="module-empty">
          <EmptyState
            icon={Folder}
            title={current ? 'This folder is empty' : 'No folders yet'}
            action={
              <>
                <Button icon={FolderPlus} onClick={() => setDialog('folder')}>
                  New folder
                </Button>
                {current && (
                  <>
                    {' '}
                    <Button icon={FileUp} onClick={() => fileInput.current.click()}>
                      Add files
                    </Button>{' '}
                    <Button icon={Link2} onClick={() => setDialog('pick')}>
                      Add from Daybook
                    </Button>
                  </>
                )}
              </>
            }
          >
            {current
              ? 'Make folders inside it, add files, or list notes, meetings and tables from Daybook. Files can also be dropped here.'
              : 'Make a folder, then folders inside it, as deep as you like. Each one holds files and Daybook items.'}
          </EmptyState>
        </div>
      ) : (
        <ul className="docs-list">
          {subfolders.map((f) => (
            <li key={f.id}>
              <button type="button" className="docs-row" onClick={() => onOpen(f.id)}>
                <span className="docs-row__icon docs-row__icon--solid docs-row__icon--folder">
                  <Folder size={20} aria-hidden />
                </span>
                <span className="docs-row__text">
                  <span className="docs-row__name">{f.title}</span>
                  <span className="docs-row__meta">{countIn(f)}</span>
                </span>
                <ChevronRight size={16} className="docs-row__go" aria-hidden />
              </button>
            </li>
          ))}
          {files.map((d) => {
            const kind = fileKind(d);
            const Icon = FILE_ICONS[kind];
            return (
              <li key={d.id} className="docs-item">
                <button type="button" className="docs-row" onClick={() => openFile(d)}>
                  <span className={`docs-row__icon docs-row__icon--solid docs-row__icon--${kind}`}>
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="docs-row__text">
                    <span className="docs-row__name">{d.title}</span>
                    <span className="docs-row__meta">{FILE_KIND_NAMES[kind]} · {fileSize(d.size)}</span>
                  </span>
                </button>
                <IconButton tip size={16} icon={Download} label={`Save a copy of ${d.title}`} onClick={() => openFile(d)} />
                <IconButton
                  tip
                  size={16}
                  icon={Trash2}
                  tone="danger"
                  label={`Delete ${d.title}`}
                  onClick={() =>
                    deleteDocumentPart(d.id)
                      .then(() => withUndo(`Moved "${d.title}" to trash.`, d.id))
                      .catch(fail)
                  }
                />
              </li>
            );
          })}
          {items.map((i) => {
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
      {current && files.some((d) => d.size != null) && (
        <p className="hint docs-note">Files are kept on the device they were added on. Your other devices show their names.</p>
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
