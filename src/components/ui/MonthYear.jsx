import { useEffect, useRef, useState } from 'react';
import { addMonths, format } from 'date-fns';
import { ChevronDown } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { fromDayKey, toDayKey } from '../../utils/date';
import { cx } from '../../utils/cx';
import { Popup } from './Popup';

const YEARS_AROUND = 10;
const MONTHS = Array.from({ length: 12 }, (_, m) => format(new Date(2023, m, 1), 'MMM'));

/** The same day in another month, or that month's last day when it is shorter. */
const moveMonths = (key, n) => toDayKey(addMonths(fromDayKey(key), n));

/** The day the keyboard moves to while months are shown, or null for other keys. */
export function monthKey(e, day) {
  const n = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3, PageUp: -12, PageDown: 12 }[e.key];
  return n ? moveMonths(day, n) : null;
}

/** A scrolling column of choices with the chosen one in the middle. */
export function Column({ label, items, value, onPick }) {
  const ref = useRef(null);
  useEffect(() => {
    const list = ref.current;
    const on = list.querySelector('.is-selected');
    if (on) list.scrollTop = on.offsetTop - (list.clientHeight - on.offsetHeight) / 2;
  }, [value]);
  return (
    <div className="picker-column" ref={ref} role="group" aria-label={label}>
      {items.map((x) => (
        <button
          key={x.value}
          type="button"
          tabIndex={-1}
          className={cx('picker-cell', x.value === value && 'is-selected')}
          aria-pressed={x.value === value}
          onClick={() => onPick(x.value)}
        >
          {x.label}
        </button>
      ))}
    </div>
  );
}

/** The twelve months beside a list of years. `onPick(day, done)`: done once a month is chosen. */
export function MonthYear({ day, min, max, onPick }) {
  const { todayKey } = useClock();
  const [year, month] = day.split('-').map(Number);
  const thisYear = Number(todayKey.slice(0, 4));
  const first = Math.min(thisYear - YEARS_AROUND, year);
  const last = Math.max(thisYear + YEARS_AROUND, year);
  const years = Array.from({ length: last - first + 1 }, (_, i) => first + i).filter(
    (y) => (!min || y >= Number(min.slice(0, 4))) && (!max || y <= Number(max.slice(0, 4))),
  );
  return (
    <div className="picker-body">
      <div className="picker-months" role="group" aria-label="Month">
        {MONTHS.map((label, i) => {
          const key = `${day.slice(0, 4)}-${String(i + 1).padStart(2, '0')}`;
          return (
            <button
              key={label}
              type="button"
              tabIndex={-1}
              className={cx('picker-day', i + 1 === month && 'is-selected', key === todayKey.slice(0, 7) && 'is-today')}
              aria-pressed={i + 1 === month}
              disabled={(min && key < min.slice(0, 7)) || (max && key > max.slice(0, 7))}
              onClick={() => onPick(moveMonths(day, i + 1 - month), true)}
            >
              {label}
            </button>
          );
        })}
      </div>
      <Column
        label="Year"
        items={years.map((y) => ({ value: y, label: y }))}
        value={year}
        onPick={(y) => onPick(moveMonths(day, (y - year) * 12), false)}
      />
    </div>
  );
}

/** A heading that opens the month and year chooser. */
export function MonthYearButton({ day, onChange, children }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const onKey = (e) => {
    const next = monthKey(e, day);
    if (next) onChange(next);
    else if (e.key === 'Enter' || e.key === ' ') close();
    else {
      if (e.key === 'Tab') close();
      return false;
    }
    return true;
  };
  return (
    <>
      <button
        ref={ref}
        type="button"
        className="month-button"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Choose month and year"
        onClick={() => setOpen(!open)}
      >
        {children}
        <ChevronDown size={18} aria-hidden />
      </button>
      {open && (
        <Popup anchor={ref} onClose={close} onKey={onKey} className="popup--picker" role="dialog" aria-label="Choose month and year">
          <MonthYear
            day={day}
            onPick={(key, done) => {
              onChange(key);
              if (done) close();
            }}
          />
        </Popup>
      )}
    </>
  );
}
