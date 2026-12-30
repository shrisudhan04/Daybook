import { useMemo, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { ArrowDownWideNarrow, ArrowRight, ArrowUpNarrowWide, CalendarClock, ChevronDown, CircleCheck, Pencil, Plus, Ticket, Users } from 'lucide-react';
import { db } from '../db/database';
import { useClock } from '../context/ClockContext';
import { useNewKey } from '../hooks/useNewKey';
import { useToast } from '../context/ToastContext';
import { PageHeader } from '../components/layout/PageHeader';
import { FileViewer, viewKind } from '../components/documents/FileViewer';
import { MODE_ICONS, TICKET_ACCEPT, TicketDialog } from '../components/tickets/TicketDialog';
import { Button, IconButton } from '../components/ui/Button';
import { EmptyState, SectionBadge } from '../components/ui/misc';
import { Segmented } from '../components/ui/Segmented';
import { fileOf } from '../services/documentService';
import { deleteTicket, readTicketFile, restoreTicketWithReminder } from '../services/ticketService';
import { cloudFiles, getSyncState } from '../sync/syncService';
import { openFile as openInApp, saveFile, safeFileName } from '../platform/files';
import { TICKET_MODES, journeyDay, shortDay, ticketTitle, ticketsByMonth, travellersOf } from '../utils/tickets';
import { Select } from '../components/ui/Select';
import { formatTime } from '../utils/date';
import { differenceInCalendarDays, format } from 'date-fns';
import { cx } from '../utils/cx';

// The viewer names a file by its title; a ticket's title is its route, so it is shown under the file's own name.
const asFile = (n) => ({ ...n, title: n.fileName || 'Ticket' });

const SOON = { today: 'Today', tomorrow: 'Tomorrow' };

function TicketRow({ note, day, onOpen, onEdit }) {
  const t = note.ticket || {};
  const Icon = MODE_ICONS[t.mode] || Ticket;
  const mode = TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket';
  const twoDays = t.endDate && t.endDate !== t.date;
  const times = [t.time, t.endTime].filter(Boolean).map(formatTime).join(' – ');
  const soon = SOON[day] && <span className={cx('trip-soon', `is-${day}`)}>{SOON[day]}</span>;
  const facts = [t.travellers?.length && t.travellers.join(', '), t.seat, t.pnr && `PNR ${t.pnr}`].filter(Boolean).join(' · ');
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
          {(soon || facts) && (
            <span className="ticket-row__second">
              {soon}
              {facts && <span className="ticket-row__facts">{facts}</span>}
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
      </button>
      <IconButton icon={Pencil} label={`Edit ${ticketTitle(t)}`} onClick={() => onEdit(note)} />
    </li>
  );
}

/** How far a day is from today: "today", "in 14 days", "3 days ago". */
function howFar(key, todayKey) {
  const n = differenceInCalendarDays(new Date(`${key}T12:00:00`), new Date(`${todayKey}T12:00:00`));
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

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

/** Bus and train tickets: added from the ticket's file, journeys to come before completed ones, by the month they travel in. */
const ORDER_KEY = 'onedesk-tickets-order';
const FOLD_KEY = 'onedesk-tickets-folded';

export default function Tickets() {
  const toast = useToast();
  const { now, todayKey } = useClock();
  const tickets = useLiveQuery(() => db.notes.filter((n) => n.kind === 'ticket' && !n.deletedAt).toArray(), []);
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
  const [dialog, setDialog] = useState(null); // { item } or { file, read }
  const [viewing, setViewing] = useState(null);
  const [reading, setReading] = useState(false);
  const [over, setOver] = useState(false);
  const input = useRef(null);
  useNewKey(dialog || viewing || reading ? null : () => input.current?.click());

  const [who, setWho] = useState(''); // '' for everyone, or one traveller's name
  const people = useMemo(() => travellersOf(tickets || []), [tickets]);
  const travelling = (n) => !who || (n.ticket?.travellers || []).some((p) => p.toLowerCase() === who.toLowerCase());
  const shown = useMemo(
    () => (tickets || []).filter((n) => (mode === 'all' || (n.ticket?.mode || 'other') === mode) && travelling(n)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tickets, mode, who],
  );
  if (!tickets) return <div className="page page--loading" aria-busy="true" />;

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

  const getFile = async (doc) => {
    const blob = await fileOf(doc, cloudFiles());
    if (blob) return blob;
    const { status } = getSyncState();
    toast.push({
      message: status === 'off' || status === 'signed-out' ? 'This ticket was added on another device. Sign in to sync in Settings to get it here too.' : "This ticket isn't in the cloud yet. Open Onedesk on the device it was added on.",
      duration: 6000,
    });
    return null;
  };
  const openElsewhere = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (!blob) return;
      if (await openInApp(blob, safeFileName(doc.title))) return;
      if (await saveFile(blob, safeFileName(doc.title))) toast.success('Saved a copy.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const saveCopy = async (doc) => {
    try {
      const blob = await getFile(doc);
      if (blob && (await saveFile(blob, safeFileName(doc.title)))) toast.success('Saved a copy.');
    } catch (err) {
      toast.error(err.message);
    }
  };
  const open = (note) => {
    const doc = asFile(note);
    if (viewKind(doc)) setViewing(doc);
    else openElsewhere(doc);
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
        actions={add}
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
      {!tickets.length ? (
        <EmptyState icon={Ticket} title="Add your first ticket" action={add}>
          Upload the ticket file, a PDF or a picture. Onedesk reads the details and adds a reminder to your Calendar.
        </EmptyState>
      ) : (
        <div className="tickets-layout">
        <TripFlow tickets={tickets.filter((n) => n.ticket?.date && travelling(n))} now={now} todayKey={todayKey} onOpen={open} />
        <div className="tickets">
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
      {viewing && (
        <FileViewer
          doc={viewing}
          docs={shown.map(asFile)}
          getFile={getFile}
          onOpenElsewhere={openElsewhere}
          onSave={saveCopy}
          onClose={() => setViewing(null)}
        />
      )}
    </div>
  );
}
