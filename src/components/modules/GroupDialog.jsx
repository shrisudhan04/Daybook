import { CalendarDays, CalendarRange, Check, CircleCheckBig, Sun, Tag, X } from 'lucide-react';
import { cx, plural } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

const PERIODS = { day: [Sun, 'amber'], week: [CalendarRange, 'purple'], month: [CalendarDays, 'pink'] };
const COLUMNS = ['teal', 'orange', 'green', 'red']; // the columns after the status, in turn
const NAMES = 3; // how many of its groups a choice names; dates are long, so only the newest

/**
 * What to put the rows under headings by: a tile for each of `options` ({ value, label }), with the groups it gives.
 * `preview(value)` gives those as [{ name, color }]; choosing one applies it.
 */
export function GroupDialog({ options, value, status, preview, onPick, onClose }) {
  const pick = (by) => {
    onPick(by);
    onClose();
  };
  const columns = options.filter((o) => !PERIODS[o.value] && o.value !== status);
  const lookOf = (o) => PERIODS[o.value] || (o.value === status ? [CircleCheckBig, 'blue'] : [Tag, COLUMNS[columns.indexOf(o) % COLUMNS.length]]);
  return (
    <Modal
      title="Group rows"
      onRequestClose={onClose}
      footer={
        <>
          {value && (
            <Button icon={X} onClick={() => pick(null)}>
              Stop grouping
            </Button>
          )}
          <Button variant="close" onClick={onClose}>Close</Button>
        </>
      }
    >
      <div className="group-tiles" role="group" aria-label="Group rows by">
        {options.map((o) => {
          const [Icon, tone] = lookOf(o);
          const groups = preview(o.value);
          const named = groups.slice(0, PERIODS[o.value] ? 1 : NAMES);
          const more = groups.length - named.length;
          return (
            <button key={o.value} type="button" className={cx('group-tile', `status--${tone}`)} aria-pressed={value === o.value} data-autofocus={value === o.value || undefined} onClick={() => pick(o.value)}>
              <span className="group-tile__icon" aria-hidden>
                <Icon size={18} />
              </span>
              <span className="group-tile__name">{o.label}</span>
              <span className="group-tile__count">{plural(groups.length, 'group')}</span>
              {value === o.value && <Check size={18} className="group-tile__on" aria-hidden />}
              <span className="group-tile__groups">
                {named.map((g) => (
                  <span key={g.name} className={cx(g.color && `status--${g.color}`)}>
                    {g.color && <span className="status-dot" aria-hidden />}
                    <span>{g.name}</span>
                  </span>
                ))}
                {more > 0 && <span>+{more} more</span>}
              </span>
            </button>
          );
        })}
      </div>
      <p className="hint">This only changes how you see the table on this device. Your rows keep their order.</p>
    </Modal>
  );
}
