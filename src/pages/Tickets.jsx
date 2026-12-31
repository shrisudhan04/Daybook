import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownWideNarrow, ArrowUpNarrowWide, CalendarClock, ChevronDown, CircleCheck, Luggage, Plus, Ticket, Users } from 'lucide-react';
import { db } from '../db/database';
import { useClock } from '../context/ClockContext';
import { useNewKey } from '../hooks/useNewKey';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { useOpenFile } from '../components/documents/useOpenFile';
import { MODE_ICONS, TICKET_ACCEPT, TicketDialog } from '../components/tickets/TicketDialog';
import { SOON, TicketRow } from '../components/tickets/TicketRow';
import { TripDialog } from '../components/trips/TripDialogs';
import { TripPage } from '../components/trips/TripPage';
import { Button } from '../components/ui/Button';
import { EmptyState, SectionBadge } from '../components/ui/misc';
import { Segmented } from '../components/ui/Segmented';
import { deleteTicket, fillInTickets, readTicketFile, restoreTicketWithReminder } from '../services/ticketService';
import { TICKET_MODES, journeyDay, shortDay, ticketTitle, ticketsByMonth, travellersOf } from '../utils/tickets';
import { cloudFiles, getSyncState, subscribeSync } from '../sync/syncService';
import { Select } from '../components/ui/Select';
import { howFar, packed, sortTrips, tripDates, tripWhen } from '../utils/trips';
import { format } from 'date-fns';
import { cx } from '../utils/cx';

/** The trips in date order down a line, with today marked among them: dots, dates and routes only. */
function TripFlow({ tickets, now, todayKey, onOpen }) {
  const sorted = [...tickets].sort((a, b) => `${a.ticket.date}T${a.ticket.time}`.localeCompare(`${b.ticket.date}T${b.ticket.time}`));
  const at = sorted.findIndex((n) => journeyDay(n.ticket, now) !== 'done');
  const steps = sorted.map((n) => ({ note: n }));
  steps.splice(at === -1 ? steps.length : at, 0, { today: true });
  return (
    <aside className="trip-flow" aria-label="Your trips by date">
      <h2 className="trip-flow__title">Trips</h2>
      <ol className="trip-flow__steps">
        {steps.map((step) => {
          if (step.today)
            return (
              <li key="today" className="trip-flow__step is-today">
                <span className="trip-flow__dot" aria-hidden />
                <span className="trip-flow__date">Today</span>
              </li>
            );
          const n = step.note;
          const t = n.ticket;
          const day = journeyDay(t, now);
          return (
            <li key={n.id} className={cx('trip-flow__step', day === 'done' && 'is-past')}>
              <span className={cx('trip-flow__dot', `is-${t.mode || 'other'}`)} aria-hidden />
              <button type="button" className="trip-flow__open" onClick={() => onOpen(n)}>
                <span className="trip-flow__head">
                  <span className="trip-flow__date">{format(new Date(`${t.date}T12:00:00`), 'MMM d')}</span>
                  <span className={cx('trip-flow__far', SOON[day] && `trip-soon is-${day}`)}>{howFar(t.date, todayKey)}</span>
                </span>
                <span className="trip-flow__route">{ticketTitle(t)}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </aside>
  );
}

/** Journeys to come, or completed ones: a header with how many, which folds them away, then the tickets by month. */
function Journeys({ kind, tickets, order, now, folded, onFold, onOpen, onEdit }) {
  const done = kind === 'done';
  const label = done ? 'Completed' : 'Upcoming';
  return (
    <section className={cx('journeys', done && 'is-done')} aria-label={`${label} journeys`}>
      <div className="group-head">
        <button type="button" className="task-group__label group-head__label" aria-expanded={!folded} onClick={onFold}>
          <SectionBadge small icon={done ? CircleCheck : CalendarClock} tone={done ? 1 : 0} />
          {label}
          <span className="group-head__count">{tickets.length}</span>
          <ChevronDown size={14} aria-hidden className={cx('group-head__chev', folded && 'is-folded')} />
        </button>
      </div>
      {!folded && !tickets.length && <p className="tickets__none">No journeys coming up.</p>}
      {!folded &&
        ticketsByMonth(tickets, order).map((g) => (
          <div key={g.month} className="tickets__month" role="group" aria-label={g.label}>
            <h3 className="tickets__label">{g.label}</h3>
            <ul className="ticket-list">
              {g.tickets.map((n) => (
                <TicketRow key={n.id} note={n} day={journeyDay(n.ticket, now)} onOpen={onOpen} onEdit={onEdit} />
              ))}
            </ul>
          </div>
        ))}
    </section>
  );
}

/** The trips with a page of their own: name, dates and how the packing goes. */
function TripPages({ trips, todayKey, onOpen }) {
  return (
    <section className="journeys" aria-label="Trip pages">
      <div className="group-head">
        <h2 className="task-group__label group-head__label">
          <SectionBadge small icon={Luggage} tone={2} />
          Trip pages
          <span className="group-head__count">{trips.length}</span>
        </h2>
      </div>
      <ul className="ticket-list trip-pages">
        {trips.map((n) => {
          const { done, all } = packed(n.trip);
          const past = n.trip.to < todayKey;
          return (
            <li key={n.id} className={cx('ticket-row', past && 'is-past')}>
              <button type="button" className="ticket-row__open" onClick={() => onOpen(n.id)}>
                <span className="ticket-row__icon is-trip" aria-hidden>
                  <Luggage size={20} />
                </span>
                <span className="ticket-row__text">
                  <span className="ticket-row__route">{n.trip.name}</span>
                  <span className="ticket-row__about">{[tripWhen(n.trip, todayKey), !past && all > 0 && `${done} of ${all} packed`].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="ticket-row__when">
                  <span className="ticket-row__day">{tripDates(n.trip)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Bus and train tickets: added from the ticket's file, journeys to come before completed ones, by the month they travel in. */
const ORDER_KEY = 'onedesk-tickets-order';
const FOLD_KEY = 'onedesk-tickets-folded';

/** The page of one trip, or all tickets. */
export default function TicketsPage() {
  const [params, setParams] = useSearchParams();
  const trip = params.get('trip');
  if (trip) return <TripPage key={trip} id={trip} onBack={() => setParams({})} />;
  return <Tickets openTrip={(id) => setParams({ trip: id })} />;
}

function Tickets({ openTrip }) {
  const toast = useToast();
  const { now, todayKey } = useClock();
  const tickets = useLiveQuery(() => db.notes.filter((n) => n.kind === 'ticket' && !n.deletedAt).toArray(), []);
  const trips = useLiveQuery(() => db.notes.filter((n) => n.kind === 'trip' && !n.deletedAt && !!n.trip?.from).toArray(), []);
  const [newTrip, setNewTrip] = useState(false);
  const files = useOpenFile();
  const { open } = files;
  const [mode, setMode] = useState('all');
  // Latest or earliest trip first, kept for next time.
  const [order, setOrder] = useState(() => (globalThis.localStorage?.getItem(ORDER_KEY) === 'asc' ? 'asc' : 'desc'));
  const flipOrder = () => {
    const next = order === 'asc' ? 'desc' : 'asc';
    setOrder(next);
    globalThis.localStorage?.setItem(ORDER_KEY, next);
  };
  // Upcoming or Completed folded away, kept for next time: 'next', 'done' or both.
  const [folded, setFolded] = useState(() => (globalThis.localStorage?.getItem(FOLD_KEY) || '').split(' ').filter(Boolean));
  const fold = (kind) => {
    const next = folded.includes(kind) ? folded.filter((k) => k !== kind) : [...folded, kind];
    setFolded(next);
    globalThis.localStorage?.setItem(FOLD_KEY, next.join(' '));
  };
  // Tickets saved before Onedesk could read their train number, seat or PNR get them from their file.
  useEffect(() => {
    // Again once signed in: a ticket added on another device has its file in the cloud.
    let signedIn = null;
    const fill = () => {
      const now = !!getSyncState().user;
      if (now === signedIn) return;
      signedIn = now;
      fillInTickets(cloudFiles()).catch((err) => console.warn('Could not fill in the tickets', err));
    };
    fill();
    return subscribeSync(fill);
  }, []);
  const [dialog, setDialog] = useState(null); // { item } or { file, read }
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  useNewKey(dialog || files.viewing || newTrip || reading ? null : () => input.current?.click());

  const [who, setWho] = useState(''); // '' for everyone, or one traveller's name
  const people = useMemo(() => travellersOf(tickets || []), [tickets]);
  const travelling = (n) => !who || (n.ticket?.travellers || []).some((p) => p.toLowerCase() === who.toLowerCase());
  const shown = useMemo(
    () => (tickets || []).filter((n) => (mode === 'all' || (n.ticket?.mode || 'other') === mode) && travelling(n)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tickets, mode, who],
  );
  if (!tickets || !trips) return <div className="page page--loading" aria-busy="true" />;

  const used = TICKET_MODES.filter((m) => tickets.some((n) => (n.ticket?.mode || 'other') === m.value));
  const filters = [{ value: 'all', label: 'All', count: tickets.length }, ...TICKET_MODES.filter((m) => m.value === 'bus' || m.value === 'train' || used.includes(m)).map((m) => ({ ...m, icon: MODE_ICONS[m.value] }))];
  const isDone = (n) => journeyDay(n.ticket, now) === 'done';
  const journeys = [
    { kind: 'next', tickets: shown.filter((n) => !isDone(n)) },
    { kind: 'done', tickets: shown.filter(isDone) },
  ].filter((g) => g.kind === 'next' || g.tickets.length);
  const next = [...tickets].filter((n) => n.ticket?.date && !isDone(n)).sort((a, b) => `${a.ticket.date}${a.ticket.time}`.localeCompare(`${b.ticket.date}${b.ticket.time}`))[0];

  // Choosing or dropping the ticket's file reads it, then the form shows what was found.
  const upload = async (file) => {
    if (!file || reading) return;
    setReading(true);
    try {
      setDialog({ file, read: await readTicketFile(file) });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setReading(false);
    }
  };

  const remove = async (note) => {
    setDialog(null);
    try {
      await deleteTicket(note);
      toast.push({ message: `"${ticketTitle(note.ticket)}" moved to trash.`, action: { label: 'Undo', onClick: () => restoreTicketWithReminder(note).catch((err) => toast.error(err.message)) } });
    } catch (err) {
      toast.error(err.message);
    }
  };

  const add = (
    <Button variant="primary" icon={Plus} disabled={reading} onClick={() => input.current.click()}>
      {reading ? 'Reading…' : 'Add ticket'}
    </Button>
  );

  return (
    <div
      className={cx('page page--tickets', over && 'is-dropping')}
      onDragOver={(e) => {
        if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget) && setOver(false)}
      onDrop={(e) => {
        if (!e.dataTransfer?.files?.length) return;
        e.preventDefault();
        setOver(false);
        upload(e.dataTransfer.files[0]);
      }}
    >
      <PageHeader
        title="Tickets"
        subtitle={next ? `Next: ${ticketTitle(next.ticket)}, ${shortDay(next.ticket.date)}` : 'Keep your bus and train tickets in one place'}
        actions={
          <>
            <Button icon={Luggage} onClick={() => setNewTrip(true)}>
              New trip
            </Button>
            {add}
          </>
        }
      />
      <input
        ref={input}
        type="file"
        accept={TICKET_ACCEPT}
        hidden
        onChange={(e) => {
          upload(e.target.files[0]);
          e.target.value = '';
        }}
      />
      {!tickets.length && trips.length > 0 && <TripPages trips={sortTrips(trips, todayKey)} todayKey={todayKey} onOpen={openTrip} />}
      {!tickets.length ? (
        <EmptyState icon={Ticket} title="Add your first ticket" action={add}>
          Upload the ticket file, a PDF or a picture. Onedesk reads the details and adds a reminder to your Calendar.
        </EmptyState>
      ) : (
        <div className="tickets-layout">
        <TripFlow tickets={tickets.filter((n) => n.ticket?.date && travelling(n))} now={now} todayKey={todayKey} onOpen={open} />
        <div className="tickets">
          {trips.length > 0 && <TripPages trips={sortTrips(trips, todayKey)} todayKey={todayKey} onOpen={openTrip} />}
          <div className="tickets__bar">
            <Segmented label="Show" value={mode} onChange={setMode} options={filters} size="sm" />
            <span className="tickets__tools">
            {people.length > 0 && (
              <span className="tickets__who">
                <Users size={15} aria-hidden />
                <Select
                  className="input--sm"
                  value={who}
                  onChange={setWho}
                  aria-label="Traveller"
                  options={[{ value: '', label: 'Everyone' }, ...people.map((p) => ({ value: p, label: p }))]}
                />
              </span>
            )}
            <button type="button" className="tickets__sort" onClick={flipOrder} title="Change the date order" aria-label={`Date: ${order === 'asc' ? 'earliest' : 'latest'} first. Change the order`}>
              {order === 'asc' ? <ArrowUpNarrowWide size={15} aria-hidden /> : <ArrowDownWideNarrow size={15} aria-hidden />}
              {order === 'asc' ? 'Earliest first' : 'Latest first'}
            </button>
            </span>
          </div>
          {!shown.length && <p className="tickets__none">No {mode === 'all' ? '' : `${TICKET_MODES.find((m) => m.value === mode)?.label.toLowerCase()} `}tickets{who ? ` for ${who}` : ''} yet.</p>}
          {shown.length > 0 &&
            journeys.map((g) => (
              <Journeys key={g.kind} {...g} order={order} now={now} folded={folded.includes(g.kind)} onFold={() => fold(g.kind)} onOpen={open} onEdit={(item) => setDialog({ item })} />
            ))}
        </div>
        </div>
      )}
      {dialog && <TicketDialog key={dialog.item?.id || 'new'} item={dialog.item} file={dialog.file} read={dialog.read} people={people} onClose={() => setDialog(null)} onDelete={remove} />}
      {files.viewer(shown)}
      {newTrip && <TripDialog onClose={() => setNewTrip(false)} onSaved={(n) => openTrip(n.id)} />}
    </div>
  );
}
