import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, Pencil, Plus, Table2, Trash2, Upload } from 'lucide-react';
import { usePlanner } from '../context/plannerContextObject';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { NewModuleDialog, NewTableDialog, RenameDialog, UploadDialog } from '../components/modules/ModuleDialogs';
import { TableView } from '../components/modules/TableView';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState } from '../components/ui/misc';
import { deleteEntry, restoreEntry } from '../services/moduleService';
import { moduleProgress } from '../utils/tables';
import { cx, plural } from '../utils/cx';

const byOrder = (a, b) => (a.order || 0) - (b.order || 0) || a.createdAt.localeCompare(b.createdAt);

export default function Modules() {
  const { modules, tables, loading } = usePlanner();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState(null); // 'module' | 'table' | 'upload' | 'rename'

  const tablesOf = useMemo(() => {
    const map = new Map(modules.map((m) => [m.id, []]));
    for (const t of [...tables].sort(byOrder)) map.get(t.moduleId)?.push(t);
    return map;
  }, [modules, tables]);
  const sorted = useMemo(() => [...modules].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), [modules]);

  if (loading) return <div className="page page--loading" aria-busy="true" />;

  const selected = modules.find((m) => m.id === params.get('id'));
  const open = (id, table) => setParams(id ? { id, ...(table ? { table } : {}) } : {}, { replace: !!table });
  const close = () => setDialog(null);

  if (!selected) {
    return (
      <div className="page page--modules">
        <PageHeader
          title="Modules"
          subtitle={modules.length ? plural(modules.length, 'module') : 'Your own tables, made by hand or from an Excel file'}
          actions={
            <Button variant="primary" icon={Plus} onClick={() => setDialog('module')}>
              New module
            </Button>
          }
        />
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
              A module holds tables of anything you want to track. Upload an Excel file and Daybook builds the table, or make one yourself.
            </EmptyState>
          </div>
        )}
        {dialog === 'module' && <NewModuleDialog onClose={close} onCreated={(m) => open(m.id)} />}
      </div>
    );
  }

  const own = tablesOf.get(selected.id);
  const current = own.find((t) => t.id === params.get('table')) || own[0];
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
      <button type="button" className="module-back" onClick={() => open(null)}>
        <ArrowLeft size={16} aria-hidden /> All modules
      </button>
      <PageHeader
        showSettingsLink={false}
        title={selected.title}
        subtitle={[selected.subtitle, p.total > 0 && `${p.done} of ${p.total} completed`].filter(Boolean).join(' · ')}
        actions={
          <>
            <IconButton icon={Pencil} label="Edit module title" onClick={() => setDialog('rename')} />
            <IconButton icon={Trash2} tone="danger" label="Delete module" onClick={removeModule} />
            <Button icon={Upload} onClick={() => setDialog('upload')}>
              Upload Excel
            </Button>
            <Button icon={Plus} onClick={() => setDialog('table')}>
              New table
            </Button>
          </>
        }
      />

      {own.length > 1 && (
        <nav className="module-tabs" aria-label="Tables">
          {own.map((t) => (
            <button key={t.id} type="button" className={cx('module-tab', t === current && 'is-active')} aria-current={t === current ? 'true' : undefined} onClick={() => open(selected.id, t.id)}>
              {t.title}
            </button>
          ))}
        </nav>
      )}

      {current ? (
        <TableView key={current.id} entry={current} onDeleted={() => setParams({ id: selected.id }, { replace: true })} />
      ) : (
        <div className="module-empty">
          <EmptyState icon={FileSpreadsheet} title="No tables yet">
            Upload an Excel file to build the whole table from it, or choose New table to make one yourself.
          </EmptyState>
        </div>
      )}

      {dialog === 'table' && <NewTableDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t.id)} />}
      {dialog === 'upload' && <UploadDialog moduleId={selected.id} onClose={close} onAdded={(t) => open(selected.id, t.id)} />}
      {dialog === 'rename' && <RenameDialog entry={selected} onClose={close} />}
    </div>
  );
}
