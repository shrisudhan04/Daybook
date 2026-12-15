import { useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, FileUp, Pencil, Plus, Table2, Trash2 } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { NewModuleDialog, NewTableDialog, RenameDialog, UploadDialog } from '../components/modules/ModuleDialogs';
import { ExportButton } from '../components/modules/ExportButton';
import { ModuleSearch } from '../components/modules/ModuleSearch';
import { StatusBar } from '../components/modules/StatusBar';
import { TableView } from '../components/modules/TableView';
import { DocumentsView } from '../components/documents/DocumentsView';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { deleteEntry, restoreEntry } from '../services/moduleService';
import { moduleProgress, progress } from '../utils/tables';
import { cx, plural } from '../utils/cx';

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
  const { modules, tables, loading } = usePlanner();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const [dialog, setDialog] = useState(null); // 'module' | 'table' | 'upload' | 'rename'

  const tablesOf = useMemo(() => {
    const map = new Map(modules.map((m) => [m.id, []]));
    for (const t of [...tables].sort(byOrder)) map.get(t.moduleId)?.push(t);
    return map;
  }, [modules, tables]);
  const sorted = useMemo(() => [...modules].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [modules]);

  const everything = useMemo(() => sorted.map((m) => ({ module: m, tables: tablesOf.get(m.id) })), [sorted, tablesOf]);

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
              <IconButton tip icon={FileUp} size={18} label="Import Excel files as a new module" onClick={() => setDialog('module')} />
              {tables.length > 0 && sorted.some((m) => tablesOf.get(m.id).length) && (
                <ExportButton tables={sorted.flatMap((m) => tablesOf.get(m.id))} name="Daybook modules" label="Export all modules to Excel" />
              )}
              <IconButton tip icon={Plus} size={18} label="New module" onClick={() => setDialog('module')} />
            </>
          }
        />
        <ViewTabs documents={false} onPick={pickView} />
        {modules.length > 0 && <ModuleSearch modules={everything} placeholder="Search modules, tables and rows" onGo={goTo} />}
        {modules.length ? (
          <ul className="module-cards">
            {sorted.map((m) => {
              const own = tablesOf.get(m.id);
              const p = moduleProgress(own);
              return (
                <li key={m.id}>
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
                </li>
              );
            })}
          </ul>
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
              A module holds tables of anything you want to track. Import Excel files and Daybook builds the tables, or make one yourself.
            </EmptyState>
          </div>
        )}
        {dialog === 'module' && <NewModuleDialog onClose={close} onCreated={(m) => open(m.id)} />}
      </div>
    );
  }

  const own = tablesOf.get(selected.id);
  const current = own.find((t) => t.id === params.get('table'));
  const p = moduleProgress(own);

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

  return (
    <div className="page page--modules page--module">
      <button type="button" className="module-back" onClick={() => open(current && selected.id)}>
        <ArrowLeft size={16} aria-hidden /> {current ? 'All tables' : 'All modules'}
      </button>
      <PageHeader
        showSettingsLink={false}
        title={selected.title}
        subtitle={[selected.subtitle, p.total > 0 && `${p.done} of ${p.total} completed`].filter(Boolean).join(' · ')}
        actions={
          <>
            <IconButton tip size={18} icon={Pencil} label="Edit module title" onClick={() => setDialog('rename')} />
            <IconButton tip size={18} icon={Trash2} tone="danger" label="Delete module" onClick={removeModule} />
            <IconButton tip size={18} icon={FileUp} label="Import Excel files" onClick={() => setDialog('upload')} />
            {own.length > 0 && (
              <ExportButton tables={own} name={selected.title} label="Export all tables to Excel" />
            )}
            <IconButton tip size={18} icon={Plus} label="New table" onClick={() => setDialog('table')} />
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

      {current && own.length > 1 && (
        <nav className="module-tabs" aria-label="Tables">
          {own.map((t) => (
            <button key={t.id} type="button" className={cx('module-tab', t === current && 'is-active')} aria-current={t === current ? 'true' : undefined} onClick={() => open(selected.id, t.id)}>
              {t.title}
            </button>
          ))}
        </nav>
      )}

      {current ? (
        <TableView key={current.id} entry={current} goTo={{ id: params.get('row'), key: location.key }} onDeleted={() => setParams({ id: selected.id }, { replace: true })} />
      ) : own.length ? (
        <ul className="module-cards">
          {own.map((t) => {
            const s = progress(t.table);
            return (
              <li key={t.id}>
                <button type="button" className="module-card" onClick={() => open(selected.id, t.id)}>
                  <span className="module-card__title">{t.title}</span>
                  {t.subtitle && <span className="module-card__subtitle">{t.subtitle}</span>}
                  <span className="module-card__facts">
                    {plural(s.total, 'row')}, {plural(t.table.columns.length, 'column')}
                  </span>
                  {s.column && s.total > 0 && (
                    <span className="module-card__progress">
                      <StatusBar counts={s.counts} total={s.total} />
                      {s.done} of {s.total} completed
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="module-empty">
          <EmptyState
            icon={FileSpreadsheet}
            title="No tables yet"
            action={
              <>
                <Button icon={FileUp} onClick={() => setDialog('upload')}>
                  Import Excel files
                </Button>{' '}
                <Button icon={Plus} onClick={() => setDialog('table')}>
                  New table
                </Button>
              </>
            }
          >
            Import Excel files to build the tables from them, or make one yourself.
          </EmptyState>
        </div>
      )}

      {dialog === 'table' && <NewTableDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t.id)} />}
      {dialog === 'upload' && <UploadDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t?.id)} />}
      {dialog === 'rename' && <RenameDialog entry={selected} onClose={close} />}
    </div>
  );
}
