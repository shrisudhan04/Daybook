import { useState } from 'react';
import { FileDown, Share2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { canShare, safeFileName, saveFile, shareFile } from '../../platform/files';
import { plural } from '../../utils/cx';
import { IconButton } from '../ui/Button';
import { usableFilters, viewRows } from '../../utils/tableView';
import { requirePremium } from '../../premium/usePremium';
import { withResults } from '../../utils/formulas';

/**
 * A table as it is filtered: with a column filter saved on it (the Filtered by … chips), only the rows those filters
 * show; otherwise the table as it is. Every Excel export and share goes through this, so filters always apply.
 */
export function asFiltered(entry) {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(`daybook-table-view-${entry.id}`)) || {};
  } catch {
    // no saved view
  }
  if (!entry.table) return entry;
  // Formulas go out as what they work out to, worked out on the whole table.
  if (!usableFilters(entry.table, saved.filters).length) return { ...entry, table: withResults(entry.table) };
  return { ...entry, table: withResults(entry.table, viewRows(entry.table, { filters: saved.filters })) };
}
/** Pictures that are only on another device, or can't be read, aren't in the file. */
const left = (n) => `${plural(n, 'picture')} couldn’t be put in the file: ${n === 1 ? 'it isn’t' : 'they aren’t'} on this device yet.`;
const filteredAll = (tables) => tables.map(asFiltered);
const anyFiltered = (tables, shown) => shown.some((t, i) => t.table?.rows.length !== tables[i].table?.rows.length);

/** Saves tables as an Excel file named `name`, one sheet per table: the rows their filters show, or every row. */
export function ExportButton({ tables, name, label }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!requirePremium('excel')) return;
    setBusy(true);
    try {
      const { excelFileOf } = await import('../../services/excelPictures');
      const { file, missing } = await excelFileOf(filteredAll(tables));
      const saved = await saveFile(file, `${safeFileName(name)}.xlsx`);
      if (saved !== false) toast.success((anyFiltered(tables, filteredAll(tables)) ? `Exported ${plural(tables.length, 'table')} to Excel, with their filters applied.` : `Exported ${plural(tables.length, 'table')} to Excel.`));
      if (saved !== false && missing) toast.push({ message: left(missing) });
    } catch (err) {
      toast.error(`Export failed: ${err.message}`);
    }
    setBusy(false);
  };
  return (
    <IconButton tip icon={FileDown} size={18} label={label} aria-busy={busy} onClick={() => busy || save()} />
  );
}

/** Shares tables as an Excel file named `name` through the system's Share window, like ExportButton saves them. */
export function ShareExcelButton({ tables, name, label }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  if (!canShare()) return null;
  const share = async () => {
    if (!requirePremium('excel')) return;
    setBusy(true);
    try {
      const { excelFileOf } = await import('../../services/excelPictures');
      const { file, missing } = await excelFileOf(filteredAll(tables));
      await shareFile(file, `${safeFileName(name)}.xlsx`, name);
      if (missing) toast.push({ message: left(missing) });
    } catch (err) {
      toast.error(`Sharing failed: ${err.message}`);
    }
    setBusy(false);
  };
  return <IconButton tip icon={Share2} size={18} label={label} aria-busy={busy} onClick={() => busy || share()} />;
}

/** For menus: Export to Excel and Share as Excel as plain functions, with the same messages as the buttons. */
export function useExcelActions() {
  const toast = useToast();
  const exportTables = async (tables, name, done) => {
    if (!requirePremium('excel')) return;
    try {
      const { excelFileOf } = await import('../../services/excelPictures');
      const { file, missing } = await excelFileOf(filteredAll(tables));
      const saved = await saveFile(file, `${safeFileName(name)}.xlsx`);
      if (saved !== false) toast.success(done || `Exported ${plural(tables.length, 'table')} to Excel.`);
      if (saved !== false && missing) toast.push({ message: left(missing) });
    } catch (err) {
      toast.error(`Export failed: ${err.message}`);
    }
  };
  const shareTables = async (tables, name) => {
    if (!requirePremium('excel')) return;
    try {
      const { excelFileOf } = await import('../../services/excelPictures');
      const { file, missing } = await excelFileOf(filteredAll(tables));
      await shareFile(file, `${safeFileName(name)}.xlsx`, name);
      if (missing) toast.push({ message: left(missing) });
    } catch (err) {
      toast.error(`Sharing failed: ${err.message}`);
    }
  };
  return { exportTables, shareTables, canShare: canShare() };
}
