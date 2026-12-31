import { ArrowRight, ChevronDown, FileText, Pencil, Ticket } from 'lucide-react';
import { useState } from 'react';
import { usePhone } from '../../hooks/usePhone';
import { formatTime } from '../../utils/date';
import { TICKET_MODES, shortDay, shortPlace, ticketFacts, ticketTitle } from '../../utils/tickets';
import { cx } from '../../utils/cx';
import { Button, IconButton } from '../ui/Button';
import { MODE_ICONS } from './TicketDialog';

export const SOON = { today: 'Today', tomorrow: 'Tomorrow' };

/** "+1" for a trip that arrives the next day, or ''. */
const daysLater = (t) => {
  const days = t.endDate && t.date ? Math.round((new Date(`${t.endDate}T12:00:00`) - new Date(`${t.date}T12:00:00`)) / 864e5) : 0;
  return days > 0 ? `+${days}` : '';
};

const longDay = (key) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });

/**
 * A ticket on a phone: one short line, and a tap unfolds the rest. One is open at a time (they share a name); the trip
 * of today or tomorrow starts open.
 */
function TicketFold({ note, day, onOpen, onEdit }) {
  const t = note.ticket || {};
  const { number, name, place, label } = ticketFacts(t);
  const mode = TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket';
  const Icon = MODE_ICONS[t.mode] || Ticket;
  const [startsOpen] = useState(!!SOON[day]);
  const arrives = t.endTime || (t.endDate && t.endDate !== t.date);
  const facts = [
    [mode === 'Ticket' || mode === 'Other' ? 'With' : mode, number === mode ? '' : [number, name].filter(Boolean).join(' · ')],
    ['Seat', place && [place, /^seats?$/i.test(label) ? '' : label].filter(Boolean).join(' · ')],
    ['Leaves', t.date && [longDay(t.date), t.time && formatTime(t.time)].filter(Boolean).join(', ')],
    ['Arrives', arrives && [longDay(t.endDate || t.date), t.endTime && formatTime(t.endTime)].filter(Boolean).join(', ')],
    [t.mode === 'bus' ? 'Booking' : 'PNR', t.pnr],
    ['Travellers', t.travellers?.join(', ')],
  ].filter(([, value]) => value);
  return (
    <li className={cx('ticket-row is-fold', day === 'done' && 'is-past', SOON[day] && `is-${day}`)}>
      <details className={cx('ticket-fold is-pass', `is-${t.mode || 'other'}`)} name="tickets" open={startsOpen}>
        <summary className="ticket-fold__head">
          <span className="ticket-date">
            <span className="ticket-date__month">{t.date ? shortDay(t.date).split(' ')[0] : ''}</span>
            <span className="ticket-date__day">{t.date ? Number(t.date.slice(8)) : ''}</span>
          </span>
          <span className="ticket-fold__text">
            <span className="ticket-fold__route">
              {shortPlace(t.from) || '…'} <ArrowRight size={12} aria-label="to" /> {shortPlace(t.to) || '…'}
            </span>
            <span className="ticket-fold__sub">
              <Icon size={13} role="img" aria-label={mode} />
              <b>{number}</b>
              {t.time && <span>{formatTime(t.time)}</span>}
            </span>
          </span>
          {place && <span className="ticket-fold__seat">{place}</span>}
          <ChevronDown className="ticket-fold__chev" size={16} aria-hidden />
        </summary>
        <div className="ticket-fold__body">
          <dl className="ticket-fold__facts">
            {facts.map(([term, value]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
          <div className="ticket-fold__do">
            <Button size="sm" icon={FileText} onClick={() => onOpen(note)}>
              Open ticket
            </Button>
            {onEdit && (
              <Button size="sm" icon={Pencil} aria-label={`Edit ${ticketTitle(t)}`} onClick={() => onEdit(note)}>
                Edit
              </Button>
            )}
          </div>
        </div>
      </details>
    </li>
  );
}

/** A ticket in a list. */
export function TicketRow(props) {
  return usePhone() ? <TicketFold {...props} /> : <TicketPass {...props} />;
}

/** The day on a calendar leaf, the route, the train number with the times, and the coach and seat. */
function TicketPass({ note, day, onOpen, onEdit }) {
  const t = note.ticket || {};
  const Icon = MODE_ICONS[t.mode] || Ticket;
  const mode = TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket';
  const date = t.date && new Date(`${t.date}T12:00:00`);
  const part = (options) => date.toLocaleDateString(undefined, options);
  const later = daysLater(t);
  const { number, place, label } = ticketFacts(t);
  return (
    <li className={cx('ticket-row', day === 'done' && 'is-past', SOON[day] && `is-${day}`)}>
      <button type="button" className={cx('ticket-row__open is-pass', `is-${t.mode || 'other'}`)} onClick={() => onOpen(note)}>
        <span className="ticket-date">
          {date && (
            <>
              <span className="ticket-date__month">{part({ month: 'short' })}</span>
              <span className="ticket-date__day">{date.getDate()}</span>
              <span className="ticket-date__week">{part({ weekday: 'short' })}</span>
            </>
          )}
        </span>
        <span className="ticket-row__text">
          <span className="ticket-row__route">
            {shortPlace(t.from) || '…'}
            <ArrowRight size={14} aria-label="to" />
            {shortPlace(t.to) || '…'}
          </span>
          <span className="ticket-row__line">
            <span className="ticket-number">
              <Icon size={14} role="img" aria-label={mode} />
              {number}
            </span>
            {SOON[day] && <span className={cx('trip-soon', `is-${day}`)}>{SOON[day]}</span>}
            {t.time && (
              <span className="ticket-row__time">
                {[t.time, t.endTime].filter(Boolean).map(formatTime).join(' – ')}
                {later && t.endTime && <sup title={`Arrives ${shortDay(t.endDate)}`}>{later}</sup>}
              </span>
            )}
            {t.travellers?.length > 0 && <span className="ticket-row__about">{t.travellers.join(', ')}</span>}
          </span>
        </span>
        {place && (
          <span className="ticket-place">
            <span className="ticket-place__seat">{place}</span>
            <span className="ticket-place__label">{label}</span>
          </span>
        )}
      </button>
      {onEdit && <IconButton icon={Pencil} label={`Edit ${ticketTitle(t)}`} onClick={() => onEdit(note)} />}
    </li>
  );
}
