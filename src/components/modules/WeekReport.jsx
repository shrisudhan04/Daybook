import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, FileText, FileType2 } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { usePlanner } from '../../context/plannerContextObject';
import { useToast } from '../../context/ToastContext';
import { safeFileName, saveFile } from '../../platform/files';
import { cx, plural } from '../../utils/cx';
import { addDaysKey } from '../../utils/date';
import { weekStart } from '../../utils/rowGroups';
import { dayParts, factsOf, weekReport } from '../../utils/weekReport';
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
          <Button variant="close" onClick={onClose}>Close</Button>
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
          <div>
            <strong>{report.name}</strong>
            <span>
              {start === thisWeek ? 'This week, ' : ''}
              {plural(report.count, 'row')}
            </span>
          </div>
          <IconButton icon={ChevronRight} label="Week after" disabled={start >= thisWeek} onClick={() => setStart(addDaysKey(start, 7))} />
        </div>
        {report.count === 0 ? (
          <p className="week-report__none">No rows with a date in this week.</p>
        ) : (
          <>
            <ul className="week-report__sums">
              {report.groups.map((g) => (
                <li key={g.name} className={`status--${g.tone}`}>
                  <b>{g.count}</b> {g.name}
                </li>
              ))}
              {report.hours > 0 && (
                <li className="is-hours">
                  <b>{report.hours}</b> Hours
                </li>
              )}
            </ul>
            <div className="week-report__bar" aria-hidden>
              {report.groups.map((g) => (
                <span key={g.name} className={`status--${g.tone}`} style={{ flexGrow: g.count }} />
              ))}
            </div>
            {report.groups.map((g) => (
              <section key={g.name} className={`status--${g.tone}`}>
                <h3>
                  <span className="status-dot" aria-hidden /> {g.name} <span className="week-report__count">{g.count}</span>
                  {g.hours > 0 && <span className="week-report__hours">{g.hours} h</span>}
                </h3>
                <ul>
                  {g.rows.map((r, i) => {
                    const day = dayParts(r, g.rows[i - 1]);
                    const { chips, lines } = factsOf(r);
                    return (
                      <li key={r.id} className={cx(day && i > 0 && 'is-new-day')}>
                        <div className="week-report__day">
                          {day && (
                            <>
                              <b>{day[0]}</b> {day[1]}
                            </>
                          )}
                        </div>
                        <div className="week-report__row">
                          <p>{r.about}</p>
                          {lines.map(([name, value]) => (
                            <p key={name} className="week-report__long">
                              <b>{name}</b> {value}
                            </p>
                          ))}
                          {chips.length > 0 && (
                            <div className="week-report__chips">
                              {chips.map(([name, value]) => (
                                <span key={name}>
                                  {name} <b>{value}</b>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
