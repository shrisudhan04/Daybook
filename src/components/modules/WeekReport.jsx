import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, FileType2 } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { safeFileName, saveFile } from '../../platform/files';
import { addDaysKey } from '../../utils/date';
import { weekStart } from '../../utils/rowGroups';
import { dayName, reportLine, weekReport } from '../../utils/weekReport';
import { Button, IconButton } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** A week of a log: what is finished, in progress and waiting, to save as a PDF or a Word document. */
export function WeekReportDialog({ title, table, text, onClose }) {
  const toast = useToast();
  const { todayKey } = useClock();
  const { settings } = usePlanner();
  const thisWeek = weekStart(todayKey, settings.weekStartsOn);
  const [start, setStart] = useState(thisWeek);
  const [saving, setSaving] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const report = useMemo(() => weekReport(table, start, { text }), [table, start]);
  const save = async (kind) => {
    setSaving(true);
    try {
      const files = await import('../../services/weekReportFile');
      const blob = await (kind === 'pdf' ? files.reportPdf : files.reportWord)(title, report);
      const saved = await saveFile(blob, `${safeFileName(`${title}, week of ${report.name}`)}.${kind}`);
      if (saved) toast.success('Report saved.');
    } catch {
      toast.error("Couldn't make the report. Try again.");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Modal
      title="Weekly report"
      size="lg"
      onRequestClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          <Button icon={FileType2} disabled={!report.count || saving} onClick={() => save('docx')}>
            Word
          </Button>
          <Button variant="primary" icon={FileText} disabled={!report.count || saving} onClick={() => save('pdf')}>
            PDF
          </Button>
        </>
      }
    >
      <div className="week-report">
        <div className="week-report__week">
          <IconButton icon={ChevronLeft} label="Week before" onClick={() => setStart(addDaysKey(start, -7))} />
          <strong>
            {report.name}
            {start === thisWeek && <span> · This week</span>}
          </strong>
          <IconButton icon={ChevronRight} label="Week after" disabled={start >= thisWeek} onClick={() => setStart(addDaysKey(start, 7))} />
        </div>
        {report.count === 0 ? (
          <p className="hint">No rows with a date in this week.</p>
        ) : (
          <>
            <p className="week-report__line">{reportLine(report)}</p>
            {report.groups.map((g) => (
              <section key={g.name}>
                <h3>
                  {g.name} <span>{g.count}{g.hours > 0 && ` · ${g.hours} h`}</span>
                </h3>
                <ul>
                  {g.rows.map((r) => (
                    <li key={r.id}>
                      {r.about}
                      <span>{[dayName(r.day), ...r.facts, r.hours ? `${r.hours} h` : ''].filter(Boolean).join(' · ')}</span>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
