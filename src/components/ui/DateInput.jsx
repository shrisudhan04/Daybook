import { useRef, useState } from 'react';
import { addMonths, format, getDay, getDaysInMonth, startOfMonth } from 'date-fns';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Clock } from 'lucide-react';
import { useClock } from '../../context/ClockContext';
import { usePlanner } from '../../context/plannerContextObject';
import { addDaysKey, fromDayKey, fullDate, isDayKey, isTimeString, toDayKey } from '../../utils/date';
import { cx } from '../../utils/cx';
import { Button, IconButton } from './Button';
import { Column, MonthYear, monthKey } from './MonthYear';
import { Popup } from './Popup';

const pad = (n) => String(n).padStart(2, '0');
const HOUR_12 = new Intl.DateTimeFormat(undefined, { hour: 'numeric' }).resolvedOptions().hour12;
/** A phone would open its own date window; a mouse and keyboard can also type into the field. */
const byTouch = () => window.matchMedia('(pointer: coarse)').matches;

function Month({ day, cursor, todayKey, weekStartsOn, min, max, onMove, onPick, onTitle }) {
  const first = startOfMonth(fromDayKey(cursor));
  const blanks = (getDay(first) - weekStartsOn + 7) % 7;
  const days = Array.from({ length: getDaysInMonth(first) }, (_, i) => `${format(first, 'yyyy-MM')}-${pad(i + 1)}`);
  return (
    <div className="picker-month">
      <div className="picker-month__head">
        <IconButton icon={ChevronLeft} size={16} label="Previous month" onClick={() => onMove(toDayKey(addMonths(first, -1)))} />
        <button type="button" tabIndex={-1} className="month-button" title="Choose month and year" onClick={onTitle}>
          <span aria-live="polite">{format(first, 'MMMM yyyy')}</span>
          <ChevronDown size={14} aria-hidden />
        </button>
        <IconButton icon={ChevronRight} size={16} label="Next month" onClick={() => onMove(toDayKey(addMonths(first, 1)))} />
      </div>
      <div className="picker-month__grid">
        {Array.from({ length: 7 }, (_, i) => (
          // 1 January 2023 was a Sunday.
          <span key={i} className="picker-month__name" aria-hidden>
            {format(new Date(2023, 0, 1 + ((weekStartsOn + i) % 7)), 'EEEEEE')}
          </span>
        ))}
        {days.map((key, i) => (
          <button
            key={key}
            type="button"
            tabIndex={-1}
            style={i === 0 ? { gridColumnStart: blanks + 1 } : undefined}
            className={cx('picker-day', key === day && 'is-selected', key === todayKey && 'is-today', key === cursor && 'is-cursor')}
            aria-label={fullDate(key)}
            aria-pressed={key === day}
            disabled={(min && key < min) || (max && key > max)}
            onClick={() => onPick(key)}
          >
            {i + 1}
          </button>
        ))}
      </div>
    </div>
  );
}

const HOURS = Array.from({ length: HOUR_12 ? 12 : 24 }, (_, h) => ({ value: h, label: HOUR_12 ? String(h || 12) : pad(h) }));
const MINUTES = Array.from({ length: 60 }, (_, m) => ({ value: m, label: pad(m) }));
const HALVES = [{ value: 0, label: 'AM' }, { value: 1, label: 'PM' }];

function TimeOfDay({ time, onPick }) {
  const [h, min] = time ? time.split(':').map(Number) : [null, null];
  const set = (hour, minute) => onPick(`${pad(hour)}:${pad(minute)}`);
  const half = h === null ? null : Math.floor(h / 12);
  const hour = h === null ? 9 : h;
  return (
    <div className="picker-time">
      <Column
        label="Hour"
        items={HOURS}
        value={h === null ? null : HOUR_12 ? h % 12 : h}
        onPick={(v) => set(HOUR_12 ? v + 12 * (half ?? (v < 7 ? 1 : 0)) : v, min ?? 0)}
      />
      <Column label="Minute" items={MINUTES} value={min} onPick={(v) => set(hour, v)} />
      {HOUR_12 && <Column label="AM or PM" items={HALVES} value={half} onPick={(v) => set((hour % 12) + 12 * v, min ?? 0)} />}
    </div>
  );
}

/**
 * A date, time or datetime-local field with Daybook's own calendar and clock instead of the
 * system's. It can still be typed in. `onChange` gets the value, '' when cleared.
 */
export function DateInput({ type = 'date', value, onChange, clearable = false, className, min, max, disabled, ...rest }) {
  const { settings } = usePlanner();
  const { todayKey } = useClock();
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(todayKey);
  const [byMonth, setByMonth] = useState(false); // months and years instead of days

  const [datePart, timePart] = type === 'time' ? ['', value] : type === 'date' ? [value, ''] : (value || '').split('T');
  const day = isDayKey(datePart) ? datePart : '';
  const time = isTimeString(timePart?.slice(0, 5)) ? timePart.slice(0, 5) : '';
  const hasDate = type !== 'time';
  const hasTime = type !== 'date';
  const inRange = (key) => (min && key < min ? min : max && key > max ? max : key);

  const show = () => {
    if (disabled) return;
    setCursor(inRange(day || todayKey));
    setByMonth(false);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const pickDay = (key) => {
    setCursor(key);
    onChange(hasTime ? `${key}T${time || '09:00'}` : key);
    if (!hasTime) close();
  };
  const pickTime = (t) => onChange(hasDate ? `${day || todayKey}T${t}` : t);

  const onKey = (e) => {
    if (e.key === 'Tab') {
      close();
      return false;
    }
    if (byMonth) {
      const next = monthKey(e, cursor);
      if (next) setCursor(inRange(next));
      else if (e.key === 'Enter') setByMonth(false);
      else return false;
      return true;
    }
    if (e.key === 'Enter') {
      if (hasDate) pickDay(cursor);
      if (hasTime) close();
      return true;
    }
    if (!hasDate) return false; // the arrows change the time in the field itself
    const days = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
    const months = { PageUp: -1, PageDown: 1 }[e.key];
    if (days) setCursor(inRange(addDaysKey(cursor, days)));
    else if (months) setCursor(inRange(toDayKey(addMonths(fromDayKey(cursor), months))));
    else return false;
    return true;
  };

  return (
    <span className="picker">
      <input
        {...rest}
        ref={ref}
        type={type}
        className={cx('input', className)}
        value={value}
        min={min}
        max={max}
        disabled={disabled}
        onChange={(e) => {
          if (isDayKey(e.target.value.slice(0, 10))) setCursor(e.target.value.slice(0, 10));
          onChange(e.target.value);
        }}
        onClick={(e) => {
          if (!byTouch()) return;
          e.preventDefault();
          show();
        }}
        onKeyDown={(e) => {
          if (open || !((e.altKey && e.key === 'ArrowDown') || e.key === 'F4' || e.key === ' ')) return;
          e.preventDefault(); // these would open the system's picker
          show();
        }}
      />
      <button
        type="button"
        className="picker__open"
        tabIndex={-1}
        disabled={disabled}
        aria-label={type === 'time' ? 'Choose a time' : 'Choose a date'}
        onClick={() => {
          if (!byTouch()) ref.current.focus();
          if (open) close();
          else show();
        }}
      >
        {type === 'time' ? <Clock size={14} aria-hidden /> : <CalendarDays size={14} aria-hidden />}
      </button>
      {open && (
        <Popup
          anchor={ref}
          onClose={close}
          onKey={onKey}
          className="popup--picker"
          role="dialog"
          aria-label={type === 'time' ? 'Choose a time' : 'Choose a date'}
        >
          <div className="picker-body">
            {hasDate && byMonth && (
              <MonthYear
                day={cursor}
                min={min}
                max={max}
                onPick={(key, done) => {
                  setCursor(inRange(key));
                  if (done) setByMonth(false);
                }}
              />
            )}
            {hasDate && !byMonth && (
              <Month
                day={day}
                cursor={cursor}
                todayKey={todayKey}
                weekStartsOn={settings.weekStartsOn}
                min={min}
                max={max}
                onMove={setCursor}
                onPick={pickDay}
                onTitle={() => setByMonth(true)}
              />
            )}
            {hasTime && !byMonth && <TimeOfDay time={time} onPick={pickTime} />}
          </div>
          <div className="picker-foot">
            {clearable && value && (
              <Button size="sm" variant="ghost" onClick={() => { onChange(''); close(); }}>
                Clear
              </Button>
            )}
            {hasDate && !(max && todayKey > max) && !(min && todayKey < min) && (
              <Button size="sm" variant="ghost" onClick={() => pickDay(todayKey)}>
                Today
              </Button>
            )}
            {hasTime && (
              <Button size="sm" variant="primary" onClick={close}>
                Done
              </Button>
            )}
          </div>
        </Popup>
      )}
    </span>
  );
}
