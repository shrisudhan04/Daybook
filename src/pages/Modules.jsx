import { useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, FileDown, FileSpreadsheet, FileUp, Pencil, Plus, Replace, Share2, Table2, Trash2 } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useFullScreen } from '../hooks/useFullScreen';
import { useNewKey } from '../hooks/useNewKey';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { NewModuleDialog, NewTableDialog, RenameDialog, UploadDialog } from '../components/modules/ModuleDialogs';
import { LinkExcelDialog } from '../components/modules/LinkExcelDialog';
import { ReplaceDialog } from '../components/modules/ReplaceDialog';
import { useExcelActions } from '../components/modules/ExportButton';
import { ActionsMenu } from '../components/ui/ActionsMenu';
import { ModuleSearch } from '../components/modules/ModuleSearch';
import { StatusBar } from '../components/modules/StatusBar';
import { TableView } from '../components/modules/TableView';
import { ExcelLinkBar } from '../components/modules/ExcelLinkBar';
import { NewSheetDialog, RenameSheetDialog } from '../components/modules/NewSheetDialog';
import { DocumentsView } from '../components/documents/DocumentsView';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { deleteEntry, restoreEntry } from '../services/moduleService';
import { moduleProgress, progress } from '../utils/tables';
import { nextSheetName, sheetName, sheetsTitle, sheetsWith } from '../utils/sheetGroups';
import { moveSheet } from '../services/newSheet';
import { useTabDrag } from '../hooks/useTabDrag';
import { FILE_KIND_NAMES, fileKind } from '../services/documentService';
import { cx, plural } from '../utils/cx';
import { GroupedLists, useGroups } from '../hooks/useGroups';
import { Popup } from '../components/ui/Popup';
import { MenuIcon } from '../components/ui/MenuIcon';

/** Modules and Documents, under the page title. */
const ViewTabs = ({ documents, onPick }) => (
  <nav className="module-tabs" aria-label="Modules or documents">
    <button type="button" className={cx('module-tab', !documents && 'is-active')} aria-current={!documents ? 'page' : undefined} onClick={() => onPick(false)}>
      Modules
    </button>
    <button type="button" className={cx('module-tab', documents && 'is-active')} aria-current={documents ? 'page' : undefined} onClick={() => onPick(true)}>
      Documents
    </button>
  </nav>
);

const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || a.createdAt.localeCompare(b.createdAt);

export default function Modules() {
  const excel = useExcelActions();
  const { modules, tables, loading } = usePlanner();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const [dialog, setDialog] = useState(null); // 'module' | 'table' | 'excel' | 'upload' | 'rename'
  const [tabMenu, setTabMenu] = useState(null); // { table, sheet, x, y }: right-click or hold on a sheet or table tab
  const tabHold = useRef({ timer: null, fired: false });
  // The sheet tabs: drag to reorder, right-click or hold for the menu.
  const sheetDrag = useTabDrag({
    onMove: (t, to) => moveSheet(t.id, to).catch((err) => toast.error(err.message)),
    onMenu: (t, x, y) => setTabMenu({ table: t, sheet: true, x, y }),
  });
  // A table can fill the whole window; it stays so while moving between its sheets and tables.
  const [full, setFull] = useFullScreen(!!params.get('table'));

  const tablesOf = useMemo(() => {
    const map = new Map(modules.map((m) => [m.id, []]));
    for (const t of [...tables].sort(byOrder)) map.get(t.moduleId)?.push(t);
    return map;
  }, [modules, tables]);
  const sorted = useMemo(() => [...modules].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [modules]);

  // Online tables only hold a link: searching, exporting and the table tabs are for tables kept in Onedesk.
  const everything = useMemo(() => sorted.map((m) => ({ module: m, tables: tablesOf.get(m.id).filter((t) => !t.link) })), [sorted, tablesOf]);

  // Categories and pins: for the modules, and for the table cards of the open module (sheets of one another are one card).
  const moduleGroups = useGroups('modules', sorted);
  const openId = params.get('id');
  const cardTables = useMemo(() => {
    const own = (openId && tablesOf.get(openId)) || [];
    return own.filter((t) => sheetsWith(t, own)[0] === t);
  }, [openId, tablesOf]);
  const tableGroups = useGroups(`tables:${openId}`, cardTables);

  // Ctrl+N: a table in the open module, else a module. Documents and an open table (a new row) have their own.
  const tableOpen = tables.some((t) => t.id === params.get('table') && t.moduleId === openId && !t.link);
  useNewKey(params.get('view') === 'documents' || tableOpen ? undefined : () => setDialog(modules.some((m) => m.id === openId) ? 'table' : 'module'));

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const pickView = (documents) => setParams(documents ? { view: 'documents' } : {});
  if (params.get('view') === 'documents') {
    return (
      <div className="page page--modules">
        <DocumentsView
          folderId={params.get('folder')}
          onOpen={(id) => setParams(id ? { view: 'documents', folder: id } : { view: 'documents' })}
          tabs={<ViewTabs documents onPick={pickView} />}
        />
      </div>
    );
  }

  const selected = modules.find((m) => m.id === params.get('id'));
  const open = (id, table, row) => setParams(id ? { id, ...(table ? { table } : {}), ...(row ? { row } : {}) } : {});
  const goTo = (found) => open(found.moduleId, found.tableId, found.rowId);
  const close = () => setDialog(null);

  if (!selected) {
    return (
      <div className="page page--modules">
        <PageHeader
          title="Modules"
          subtitle={modules.length ? plural(modules.length, 'module') : 'Your own tables, made by hand or from an Excel file'}
          actions={
            <>
              <ActionsMenu
                items={[
                  { icon: FileUp, label: 'Import Excel files as a new module', onClick: () => setDialog('module') },
                  {
                    icon: FileDown,
                    label: 'Export all modules to Excel',
                    hidden: !everything.some((e) => e.tables.length),
                    onClick: () => excel.exportTables(everything.flatMap((e) => e.tables), 'Onedesk modules'),
                  },
                ]}
              />
              <Button variant="primary" icon={Plus} onClick={() => setDialog('module')}>
                New module
              </Button>
            </>
          }
        />
        <ViewTabs documents={false} onPick={pickView} />
        {modules.length > 0 && <ModuleSearch modules={everything} placeholder="Search modules, tables and rows" onGo={goTo} />}
        {modules.length ? (
          <GroupedLists
            g={moduleGroups}
            listClass="module-cards"
            render={(m) => {
              const own = tablesOf.get(m.id);
              const p = moduleProgress(own);
              return (
                <li key={m.id} {...moduleGroups.item(m)}>
                  <button type="button" className="module-card" onClick={() => open(m.id)}>
                    <span className="module-card__title">{m.title}</span>
                    {m.subtitle && <span className="module-card__subtitle">{m.subtitle}</span>}
                    <span className="module-card__facts">
                      {plural(own.length, 'table')}, {plural(p.rows, 'row')}
                    </span>
                    {p.total > 0 && (
                      <span className="module-card__progress">
                        <span className="status-bar" aria-hidden>
                          <span className="status--green" style={{ width: `${(p.done / p.total) * 100}%` }} />
                        </span>
                        {p.done} of {p.total} completed
                      </span>
                    )}
                  </button>
                  {moduleGroups.pin(m)}
                </li>
              );
            }}
          />
        ) : (
          <div className="module-empty">
            <EmptyState
              icon={Table2}
              title="No modules yet"
              action={
                <Button icon={Plus} onClick={() => setDialog('module')}>
                  New module
                </Button>
              }
            >
              A module holds tables of anything you want to track. Import Excel files and Onedesk builds the tables, or make one yourself.
            </EmptyState>
          </div>
        )}
        {dialog === 'module' && <NewModuleDialog onClose={close} onCreated={(m) => open(m.id)} />}
      </div>
    );
  }

  const own = tablesOf.get(selected.id);
  const kept = own.filter((t) => !t.link);
  const current = kept.find((t) => t.id === params.get('table'));
  const p = moduleProgress(own);
  // Sheets of one another (of a linked Excel file, or added in Onedesk) show as one card and one tab, with the sheets
  // as tabs under the table.
  const sheetsOf = (t) => sheetsWith(t, kept);
  const isFile = (t) => sheetsOf(t).length > 1;
  const firstOfFile = (t) => sheetsOf(t)[0] === t;
  // Sheets added in Onedesk go by the name of the table they were added to.
  const fileTitle = (t) => (t.excel ? t.excel.label || t.excel.name.replace(/\.[^.]+$/, '') : sheetsTitle(sheetsOf(t)));
  const tabs = kept.filter((t) => !isFile(t) || firstOfFile(t));
  // The open table's sheets show as tabs under it, with + for a new sheet at the end; also when it has only one.
  const currentSheets = current ? sheetsOf(current) : null;

  const removeModule = async () => {
    try {
      await deleteEntry(selected.id);
      open(null);
      toast.push({
        message: `Moved "${selected.title}" to trash.`,
        action: { label: 'Undo', onClick: () => restoreEntry(selected.id).catch((err) => toast.error(err.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const removeTable = async (t) => {
    try {
      await deleteEntry(t.id);
      toast.push({
        message: `Moved "${t.title}" to trash.`,
        action: { label: 'Undo', onClick: () => restoreEntry(t.id).catch((err) => toast.error(err.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  // An online table opens where it lives (the Excel app on a phone, the browser on a computer), always up to date.
  const linkCard = (t) => {
    const kind = fileKind(t);
    return (
      <li key={t.id} {...tableGroups.item(t)} className={cx('module-card-wrap', tableGroups.item(t).className)}>
        <button type="button" className="module-card" onClick={() => window.open(t.link, '_blank', 'noopener')}>
          <span className="module-card__title">
            {t.title} <ExternalLink size={14} aria-hidden className="module-card__out" />
          </span>
          {t.subtitle && <span className="module-card__subtitle">{t.subtitle}</span>}
          <span className="module-card__facts">{kind === 'file' ? 'Online link' : `Online ${FILE_KIND_NAMES[kind]}`} · opens the latest version</span>
        </button>
        <span className="module-card__tools">
          <IconButton tip size={16} icon={Pencil} label={`Edit ${t.title}`} onClick={() => setDialog({ edit: t })} />
          <IconButton tip size={16} icon={Trash2} tone="danger" label={`Delete ${t.title}`} onClick={() => removeTable(t)} />
        </span>
        {tableGroups.pin(t)}
      </li>
    );
  };

  // Several sheets: one card, opening the first.
  const fileCard = (t) => {
    const sheets = sheetsOf(t).map((x) => progress(x.table));
    const total = sheets.reduce((n, x) => n + x.total, 0);
    const used = sheets.filter((x) => x.used);
    const done = used.reduce((n, x) => n + x.done, 0);
    const counted = used.reduce((n, x) => n + x.total, 0);
    return (
      <li key={t.id} {...tableGroups.item(t)}>
        <button type="button" className="module-card" onClick={() => open(selected.id, t.id)}>
          <span className="module-card__title">{fileTitle(t)}</span>
          <span className="module-card__facts">
            {plural(sheets.length, 'sheet')}, {plural(total, 'row')}
          </span>
          {t.excel && (
            <span className="module-card__linked" title={t.excel.name}>
              <FileSpreadsheet size={14} aria-hidden /> <span>{t.excel.name}</span>
            </span>
          )}
          {counted > 0 && (
            <span className="module-card__progress">
              <span className="status-bar" aria-hidden>
                <span className="status--green" style={{ width: `${(done / counted) * 100}%` }} />
              </span>
              {done} of {counted} completed
            </span>
          )}
        </button>
        {tableGroups.pin(t)}
      </li>
    );
  };

  /** Right-click (computer) or hold (phone) on a table tab: Rename, Delete. */
  const tabProps = (t) => ({
    onContextMenu: (e) => {
      e.preventDefault();
      setTabMenu({ table: t, sheet: !!t.excel, x: e.clientX, y: e.clientY });
    },
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse') return;
      tabHold.current.fired = false;
      const { clientX, clientY } = e;
      clearTimeout(tabHold.current.timer);
      tabHold.current.timer = setTimeout(() => {
        tabHold.current.fired = true;
        navigator.vibrate?.(15);
        setTabMenu({ table: t, sheet: !!t.excel, x: clientX, y: clientY });
      }, 500);
    },
    onPointerUp: () => clearTimeout(tabHold.current.timer),
    onPointerMove: (e) => Math.abs(e.movementX) + Math.abs(e.movementY) > 4 && clearTimeout(tabHold.current.timer),
    onPointerCancel: () => clearTimeout(tabHold.current.timer),
    onClickCapture: (e) => {
      if (!tabHold.current.fired) return;
      tabHold.current.fired = false;
      e.preventDefault();
      e.stopPropagation();
    },
  });

  /** The dialog that renames a tab: a sheet made here has a name of its own, others go by their title. */
  const renameTab = (t, sheet) => setDialog(sheet && !t.excel ? { sheet: t } : { edit: t });

  const deleteTab = async (t) => {
    const sheets = sheetsOf(t);
    const inFile = !!t.excel && !t.link;
    // Deleting the open one: go to the sheet beside it, or back to the module.
    if (current && sheets.length > 1 && current.id === t.id) {
      const i = sheets.indexOf(t);
      open(selected.id, (sheets[i + 1] || sheets[i - 1]).id);
    } else if (current?.id === t.id) open(selected.id);
    try {
      await deleteEntry(t.id);
      toast.push({
        message: inFile ? `Deleted the sheet "${t.title}". It stays in the Excel file.` : `Moved ${sheets.length > 1 ? `the sheet "${sheetName(t)}"` : `"${t.title}"`} to trash.`,
        action: { label: 'Undo', onClick: () => restoreEntry(t.id).catch((err) => toast.error(err.message)) },
      });
    } catch (err) {
      toast.error(err.message);
    }
  };

  return (
    <div className="page page--modules page--module">
      <button type="button" className="module-back" onClick={() => open(current && selected.id)}>
        <ArrowLeft size={16} aria-hidden /> {current ? 'All tables' : 'All modules'}
      </button>
      <PageHeader
        title={selected.title}
        subtitle={[selected.subtitle, p.total > 0 && `${p.done} of ${p.total} completed`].filter(Boolean).join(' · ')}
        actions={
          <>
            <ActionsMenu
              items={[
                { icon: Replace, label: 'Replace all tables with an Excel file', hidden: !kept.length, onClick: () => setDialog('replace') },
                { icon: FileDown, label: 'Export all tables to Excel', hidden: !kept.length, onClick: () => excel.exportTables(kept, selected.title) },
                { icon: Share2, label: 'Share all tables as Excel', hidden: !kept.length || !excel.canShare, onClick: () => excel.shareTables(kept, selected.title) },
                '-',
                { icon: Pencil, label: 'Rename module', onClick: () => setDialog('rename') },
                { icon: Trash2, label: 'Delete module', danger: true, onClick: removeModule },
              ]}
            />
            {own.length > 0 && (
              <ActionsMenu
                label="Add"
                button={Plus}
                items={[
                  { icon: Table2, label: 'New table', onClick: () => setDialog('table') },
                  { icon: FileSpreadsheet, label: 'Link Excel file', onClick: () => setDialog('excel') },
                  { icon: FileUp, label: 'Import Excel files', onClick: () => setDialog('upload') },
                ]}
              />
            )}
          </>
        }
      />

      {own.length > 0 && (
        <ModuleSearch
          key={`search-${current?.id}`}
          modules={current ? [everything.find((e) => e.module === selected), ...everything.filter((e) => e.module !== selected)] : everything.filter((e) => e.module === selected)}
          first={current?.id}
          placeholder={current ? 'Go to a module, table or row' : 'Search the tables and rows of this module'}
          onGo={goTo}
        />
      )}

      {current && tabs.length > 1 && (
        <nav className="module-tabs" aria-label="Tables">
          {tabs.map((t) => {
            const active = sheetsOf(t).includes(current);
            return (
              <button key={t.id} {...(isFile(t) ? {} : tabProps(t))} type="button" className={cx('module-tab', active && 'is-active')} aria-current={active ? 'true' : undefined} onClick={() => !active && open(selected.id, t.id)}>
                {isFile(t) ? fileTitle(t) : t.title}
              </button>
            );
          })}
        </nav>
      )}

      {current?.excel && <ExcelLinkBar entry={current} />}
      {current ? (
        <div className={cx('table-stage', full && 'is-full')}>
          <TableView
            key={current.id}
            entry={current}
            goTo={{ id: params.get('row'), key: location.key }}
            onDeleted={() => setParams({ id: selected.id }, { replace: true })}
            onReplaced={(t) => t && setParams({ id: selected.id, table: t.id }, { replace: true })}
            full={full}
            onFull={setFull}
          />
          {currentSheets && (
            <nav className="sheet-tabs" aria-label={`Sheets of ${current.excel?.name || fileTitle(current)}`}>
              {currentSheets.map((t) => (
                <button key={t.id} {...sheetDrag.tab(t, t.id)} onDoubleClick={() => renameTab(t, true)} type="button" className={cx('sheet-tab', t === current && 'is-active', sheetDrag.mark(t.id))} aria-current={t === current ? 'true' : undefined} onClick={() => open(selected.id, t.id)}>
                  {sheetName(t)}
                  {t.excel?.newSheet && <span className="sheet-tab__new" title="Not in the file yet" aria-label="(not in the file yet)" />}
                </button>
              ))}
              <IconButton size={16} icon={Plus} className="sheet-tab--add" label="New sheet" onClick={() => setDialog('sheet')} />
            </nav>
          )}
        </div>
      ) : own.length ? (
        <GroupedLists
          g={tableGroups}
          listClass="module-cards"
          render={(t) => {
            if (t.link) return linkCard(t);
            if (isFile(t)) return firstOfFile(t) ? fileCard(t) : null;
            const s = progress(t.table);
            return (
              <li key={t.id} {...tableGroups.item(t)}>
                <button type="button" className="module-card" onClick={() => open(selected.id, t.id)}>
                  <span className="module-card__title">{t.title}</span>
                  {t.subtitle && <span className="module-card__subtitle">{t.subtitle}</span>}
                  <span className="module-card__facts">
                    {plural(s.total, 'row')}, {plural(t.table.columns.length, 'column')}
                  </span>
                  {t.excel && (
                    <span className="module-card__linked" title={t.excel.name}>
                      <FileSpreadsheet size={14} aria-hidden /> <span>{t.excel.name}</span>
                    </span>
                  )}
                  {s.used && s.total > 0 && (
                    <span className="module-card__progress">
                      <StatusBar counts={s.counts} total={s.total} />
                      {s.done} of {s.total} completed
                    </span>
                  )}
                </button>
                {tableGroups.pin(t)}
              </li>
            );
          }}
        />
      ) : (
        <div className="module-empty">
          <EmptyState
            icon={FileSpreadsheet}
            title="No tables yet"
            action={
              <div className="module-empty__ways">
                <Button variant="ghost" size="sm" icon={FileSpreadsheet} onClick={() => setDialog('excel')}>
                  Link Excel file
                </Button>
                <Button variant="ghost" size="sm" icon={FileUp} onClick={() => setDialog('upload')}>
                  Import Excel files
                </Button>
                <Button variant="ghost" size="sm" icon={Plus} onClick={() => setDialog('table')}>
                  New table
                </Button>
              </div>
            }
          >
            Linked files stay the same as their table. Imported ones are copied once.
          </EmptyState>
        </div>
      )}

      {dialog === 'table' && <NewTableDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t.id)} />}
      {dialog === 'excel' && <LinkExcelDialog moduleId={selected.id} moduleTitle={selected.title} onClose={close} onAdded={(t) => !t.link && open(selected.id, t.id)} />}
      {dialog === 'replace' && <ReplaceDialog moduleId={selected.id} moduleTitle={selected.title} tables={kept} onClose={close} onReplaced={() => open(selected.id)} />}
      {dialog === 'upload' && <UploadDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t?.id)} />}
      {dialog === 'rename' && <RenameDialog entry={selected} onClose={close} />}
      {dialog === 'sheet' && current && (
        <NewSheetDialog
          entry={current}
          suggest={current.excel ? '' : nextSheetName(currentSheets)}
          onClose={close}
          onMade={(t) => {
            open(selected.id, t.id);
            toast.success(`Added the sheet "${t.title}".`);
          }}
        />
      )}
      {dialog?.edit && <RenameDialog entry={dialog.edit} onClose={close} />}
      {dialog?.sheet && <RenameSheetDialog entry={dialog.sheet} onClose={close} />}
      {tabMenu && (
        <TabMenu
          menu={tabMenu}
          alone={!isFile(tabMenu.table)}
          onClose={() => setTabMenu(null)}
          onRename={(t) => renameTab(t, tabMenu.sheet)}
          onDelete={deleteTab}
        />
      )}
    </div>
  );
}

/** The menu of a sheet or table tab, at the pointer. Deleting the only sheet (`alone`) of a table made here deletes the table. */
function TabMenu({ menu, alone, onClose, onRename, onDelete }) {
  const anchor = useRef(null);
  const t = menu.table;
  const { sheet } = menu;
  const pick = (fn) => () => {
    onClose();
    fn(t);
  };
  return (
    <>
      <span ref={anchor} className="cell-menu__anchor" style={{ left: menu.x, top: menu.y }} aria-hidden />
      <Popup anchor={anchor} onClose={onClose} className="cell-menu" role="menu">
        <div className="cell-menu__title">{sheet ? sheetName(t) : t.title}</div>
        <button type="button" role="menuitem" className="cell-menu__item" onClick={pick(onRename)}>
          <MenuIcon icon={Pencil} tone="orange" />
          <span>{sheet ? 'Rename sheet' : 'Rename table'}</span>
        </button>
        <button type="button" role="menuitem" className="cell-menu__item is-danger" onClick={pick(onDelete)}>
          <MenuIcon icon={Trash2} tone="red" />
          <span>{sheet && (t.excel || !alone) ? 'Delete sheet' : 'Delete table'}</span>
        </button>
      </Popup>
    </>
  );
}
