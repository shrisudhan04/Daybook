import { useEffect, useState } from 'react';
import { FileSpreadsheet, RefreshCw, TriangleAlert, Unlink } from 'lucide-react';
import { IconButton } from '../ui/Button';
import { useToast } from '../../context/ToastContext';
import { thisDevice } from '../../services/documentService';
import { check, unlinkExcel } from '../../services/excelLinkService';

const since = (iso) => {
  if (!iso) return '';
  const min = Math.round((Date.now() - Date.parse(iso)) / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} h ago` : new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
};

/** Above a table linked to an Excel file: which file, whether they match, and a way to unlink. */
export function ExcelLinkBar({ entry }) {
  const toast = useToast();
  const [here, setHere] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => {
    thisDevice().then((id) => setHere(id === entry.excel.device));
    const t = setInterval(() => tick((n) => n + 1), 30000);
    return () => clearInterval(t);
  }, [entry.excel.device]);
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
      <IconButton tip size={16} icon={Unlink} label="Unlink from the Excel file" onClick={unlink} />
    </div>
  );
}
