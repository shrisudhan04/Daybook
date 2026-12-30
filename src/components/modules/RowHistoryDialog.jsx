import { useClock } from '../../context/ClockContext';
import { formatMoment } from '../../utils/date';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

/** When a row's status changed, newest first. `about` is the row's own text; `column` the status column. */
export function RowHistoryDialog({ row, column, about, onClose }) {
  const { todayKey } = useClock();
  const word = (label) => {
    const option = column.options.find((o) => o.label === label);
    return <span className={`row-log__status status--${option?.color || 'grey'}`}>{label || 'Not set'}</span>;
  };
  const log = [...(row.log || [])].reverse();
  return (
    <Modal title={`${column.name} history`} size="sm" onRequestClose={onClose} footer={<Button onClick={onClose}>Close</Button>}>
      {about && <p className="row-log__about">{about}</p>}
      {log.length ? (
        <ol className="row-log">
          {log.map((l, i) => (
            <li key={`${l.at}-${i}`}>
              <time dateTime={l.at}>{formatMoment(new Date(l.at), todayKey)}</time>
              <span className="row-log__change">
                {l.from === undefined ? <>Added as {word(l.to)}</> : <>{word(l.from)} to {word(l.to)}</>}
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="hint">No changes yet. From now on, each change of {column.name} shows here with its day and time.</p>
      )}
    </Modal>
  );
}
