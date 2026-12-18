import { useState } from 'react';
import { FileDown, Share2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { canShare, safeFileName, saveFile, shareFile } from '../../platform/files';
import { plural } from '../../utils/cx';
import { IconButton } from '../ui/Button';

/** Saves tables as an Excel file named `name`, one sheet per table. Every row goes in, also when you are filtering. */
export function ExportButton({ tables, name, label }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { tablesExcelFile } = await import('../../services/excelExport');
      const saved = await saveFile(tablesExcelFile(tables), `${safeFileName(name)}.xlsx`);
      if (saved !== false) toast.success(done || `Exported ${plural(tables.length, 'table')} to Excel.`);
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
    setBusy(true);
    try {
      const { tablesExcelFile } = await import('../../services/excelExport');
      await shareFile(tablesExcelFile(tables), `${safeFileName(name)}.xlsx`, name);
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
    try {
      const { tablesExcelFile } = await import('../../services/excelExport');
      const saved = await saveFile(tablesExcelFile(tables), `${safeFileName(name)}.xlsx`);
      if (saved !== false) toast.success(`Exported ${plural(tables.length, 'table')} to Excel.`);
    } catch (err) {
      toast.error(`Export failed: ${err.message}`);
    }
  };
  const shareTables = async (tables, name) => {
    try {
      const { tablesExcelFile } = await import('../../services/excelExport');
      await shareFile(tablesExcelFile(tables), `${safeFileName(name)}.xlsx`, name);
    } catch (err) {
      toast.error(`Sharing failed: ${err.message}`);
    }
  };
  return { exportTables, shareTables, canShare: canShare() };
}
