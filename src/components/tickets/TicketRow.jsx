import { ArrowRight, Pencil, Ticket } from 'lucide-react';
import { formatTime } from '../../utils/date';
import { TICKET_MODES, shortDay, ticketFacts, ticketTitle } from '../../utils/tickets';
import { cx } from '../../utils/cx';
import { IconButton } from '../ui/Button';
import { MODE_ICONS } from './TicketDialog';

export const SOON = { today: 'Today', tomorrow: 'Tomorrow' };

/** A ticket in a list: what it is, its route and when, and under them its train number, coach, seat and PNR. */
export function TicketRow({ note, day, onOpen, onEdit }) {
  const t = note.ticket || {};
  const Icon = MODE_ICONS[t.mode] || Ticket;
  const mode = TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket';
  const twoDays = t.endDate && t.endDate !== t.date;
  const times = [t.time, t.endTime].filter(Boolean).map(formatTime).join(' – ');
  const soon = SOON[day] && <span className={cx('trip-soon', `is-${day}`)}>{SOON[day]}</span>;
  const { name, facts } = ticketFacts(t);
  const second = [name, t.travellers?.join(', ')].filter(Boolean).join(' · ');
  return (
    <li className={cx('ticket-row', day === 'done' && 'is-past', SOON[day] && `is-${day}`)}>
      <button type="button" className="ticket-row__open" onClick={() => onOpen(note)}>
        <span className={cx('ticket-row__icon', `is-${t.mode || 'other'}`)} role="img" aria-label={mode}>
          <Icon size={20} aria-hidden />
        </span>
        <span className="ticket-row__text">
          <span className="ticket-row__route">
            {t.from || '…'}
            <ArrowRight size={14} aria-label="to" />
            {t.to || '…'}
          </span>
          {(soon || second) && (
            <span className="ticket-row__second">
              {soon}
              {second && <span className="ticket-row__about">{second}</span>}
            </span>
          )}
        </span>
        <span className="ticket-row__when">
          {/* On a phone the label stands here: the second line is this one. */}
          {soon && <span className="ticket-row__soon">{soon}</span>}
          <span className="ticket-row__day">
            {shortDay(t.date)}
            {twoDays && (
              <>
                <ArrowRight size={12} aria-label="to" />
                {shortDay(t.endDate)}
              </>
            )}
          </span>
          {times && <span className="ticket-row__time">{times}</span>}
        </span>
        {facts.length > 0 && (
          <span className="ticket-row__facts">
            {facts.map((f) => (
              <span key={f.id} className={`ticket-fact is-${f.id}`}>
                <span className="ticket-fact__label">{f.label}</span> <span className="ticket-fact__value">{f.value}</span>
              </span>
            ))}
          </span>
        )}
      </button>
      {onEdit && <IconButton icon={Pencil} label={`Edit ${ticketTitle(t)}`} onClick={() => onEdit(note)} />}
    </li>
  );
}
