import { ArrowRight, History } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { formatMoment } from '../../utils/date';
import { cellText } from '../../utils/tables';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** The status changes of a row, newest first. `about` is the row's own text, when it isn't shown elsewhere. */
export function RowLog({ row, column, about }) {
  const { todayKey } = useClock();
  const tone = (label) => `status--${column.options.find((o) => o.label === label)?.color || 'grey'}`;
  const chip = (label) => (
    <span className={`row-log__chip ${tone(label)}`}>
      <span className="status-dot" aria-hidden /> {label || 'Not set'}
    </span>
  );
  const log = [...(row.log || [])].reverse();
  return (
    <>
      <div className="row-log__top">
        {about && <p className="row-log__about">{about}</p>}
        <p className="row-log__now">
          <span>Now</span> {chip(cellText(column, row.cells[column.id]))}
        </p>
      </div>
      {log.length ? (
        <ol className="row-log">
          {log.map((l, i) => (
            <li key={`${l.at}-${i}`} className={tone(l.to)}>
              <span className="row-log__change">
                {l.from === undefined ? 'Added as' : <>{chip(l.from)} <ArrowRight size={14} role="img" aria-label="changed to" /></>} {chip(l.to)}
              </span>
              <time dateTime={l.at}>{formatMoment(new Date(l.at), todayKey)}</time>
            </li>
          ))}
        </ol>
      ) : (
        <div className="row-log__none">
          <History size={20} aria-hidden />
          <strong>No changes yet</strong>
          <span>The next time you change the status, it shows here.</span>
        </div>
      )}
    </>
  );
}

/** When a row's status changed. `about` is the row's own text; `column` the status column. */
export function RowHistoryDialog({ row, column, about, onClose }) {
  return (
    <Modal title={`${column.name} history`} size="sm" onRequestClose={onClose} footer={<Button variant="close" onClick={onClose}>Close</Button>}>
      <RowLog row={row} column={column} about={about} />
    </Modal>
  );
}
