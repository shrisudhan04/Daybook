import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, BedDouble, FileText, FileUp, ListChecks, MapPin, NotebookPen, Pencil, Phone, Plus, Ticket, Trash2, X } from 'lucide-react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db } from '../../db/database';
import { useClock } from '../../context/ClockContext';
import { useToast } from '../../context/ToastContext';
import { FILE_KIND_NAMES, fileKind, shownName } from '../../services/documentService';
import { restoreNote, softDeleteNote } from '../../services/noteService';
import { addPacking, addTripFiles, removePacking, returnPacking, saveTripNotes, setPacked, setTripDocuments, setTripTickets } from '../../services/tripService';
import { formatTime } from '../../utils/date';
import { journeyDay, shortDay, ticketTitle } from '../../utils/tickets';
import { BASICS, packed, ticketChoices, tripDates, tripTickets, tripWhen } from '../../utils/trips';
import { cx } from '../../utils/cx';
import { useOpenFile } from '../documents/useOpenFile';
import { PageHeader } from '../layout/PageHeader';
import { TicketRow } from '../tickets/TicketRow';
import { MODE_ICONS } from '../tickets/TicketDialog';
import { Button, IconButton } from '../ui/Button';
import { EmptyState, Panel } from '../ui/misc';
import { TaskCheck } from '../ui/TaskCheck';
import { HotelDialog, PickDialog, TripDialog } from './TripDialogs';

const byName = (a, b) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base', numeric: true });

function Hotel({ hotel }) {
  const times = [
    ['Check-in', hotel.inDate, hotel.inTime],
    ['Check-out', hotel.outDate, hotel.outTime],
  ].filter(([, day, time]) => day || time);
  return (
    <div className="trip-hotel">
      <p className="trip-hotel__name">{hotel.name}</p>
      {hotel.address && (
        <a className="link trip-hotel__line" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${hotel.name}, ${hotel.address}`)}`} target="_blank" rel="noreferrer" title="Show on the map">
          <MapPin size={14} aria-hidden />
          {hotel.address}
        </a>
      )}
      {hotel.phone && (
        <a className="link trip-hotel__line" href={`tel:${hotel.phone.replace(/[^+\d]/g, '')}`}>
          <Phone size={14} aria-hidden />
          {hotel.phone}
        </a>
      )}
      {(times.length > 0 || hotel.booking) && (
        <dl className="trip-hotel__facts">
          {times.map(([label, day, time]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{[day && shortDay(day), time && formatTime(time)].filter(Boolean).join(', ')}</dd>
            </div>
          ))}
          {hotel.booking && (
            <div>
              <dt>Booking number</dt>
              <dd className="trip-hotel__booking">{hotel.booking}</dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

function Packing({ note, last, run }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const items = note.trip.packing || [];
  const add = (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    run(addPacking(note.id, [text]).then(() => setText('')));
  };
  const remove = (item) =>
    run(
      removePacking(note.id, item.id).then(() =>
        toast.push({ message: `"${item.text}" removed.`, action: { label: 'Undo', onClick: () => run(returnPacking(note.id, item, items.indexOf(item))) } }),
      ),
    );
  return (
    <>
      {items.length > 0 && (
        <ul className="trip-packing">
          {items.map((i) => (
            <li key={i.id} className={cx(i.done && 'is-done')}>
              <TaskCheck square checked={i.done} label={`${i.text} packed`} onChange={() => run(setPacked(note.id, i.id, !i.done))} />
              <span className="trip-packing__text">{i.text}</span>
              <IconButton icon={X} size={14} label={`Remove ${i.text}`} onClick={() => remove(i)} />
            </li>
          ))}
        </ul>
      )}
      <form className="trip-packing__add" onSubmit={add}>
        <input className="input" value={text} maxLength={200} placeholder="Add something to pack" aria-label="Add something to pack" onChange={(e) => setText(e.target.value)} />
        <Button type="submit" icon={Plus} disabled={!text.trim()}>
          Add
        </Button>
      </form>
      {!items.length && (
        <div className="trip-packing__start">
          <Button size="sm" onClick={() => run(addPacking(note.id, BASICS))}>
            Add the basics
          </Button>
          {last && (
            <Button size="sm" onClick={() => run(addPacking(note.id, last.trip.packing.map((i) => i.text)))}>
              Same list as {last.trip.name}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

/** Notes save themselves a moment after typing, and at once when you leave the page. */
function Notes({ note, onError }) {
  const [text, setText] = useState(note.trip.notes || '');
  const typed = useRef(null); // what isn't saved yet
  const timer = useRef(null);
  const flush = useRef(null);
  flush.current = () => {
    clearTimeout(timer.current);
    if (typed.current === null) return;
    const value = typed.current;
    typed.current = null;
    saveTripNotes(note.id, value).catch(onError);
  };
  useEffect(() => {
    const save = () => flush.current();
    window.addEventListener('pagehide', save);
    return () => {
      window.removeEventListener('pagehide', save);
      save();
    };
  }, []);
  // Changed on another device while nothing is being typed here.
  useEffect(() => {
    if (typed.current === null) setText(note.trip.notes || '');
  }, [note.trip.notes]);
  return (
    <textarea
      className="input trip-notes"
      rows={7}
      value={text}
      maxLength={20000}
      aria-label="Notes"
      placeholder="Places to see, people to call…"
      onChange={(e) => {
        setText(e.target.value);
        typed.current = e.target.value;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => flush.current(), 700);
      }}
      onBlur={() => flush.current()}
    />
  );
}

/** Everything of one trip on a page: tickets, hotel, documents, packing list and notes. */
export function TripPage({ id, onBack }) {
  const toast = useToast();
  const { now, todayKey } = useClock();
  const notes = useLiveQuery(() => db.notes.filter((n) => ['trip', 'ticket', 'document', 'folder'].includes(n.kind) && !n.deletedAt).toArray(), []);
  const files = useOpenFile();
  const [dialog, setDialog] = useState(null); // 'trip' | 'hotel' | 'tickets' | 'documents'
  const [adding, setAdding] = useState(false);
  const input = useRef(null);
  if (!notes) return <div className="page page--loading" aria-busy="true" />;

  const back = (
    <button type="button" className="module-back" onClick={onBack}>
      <ArrowLeft size={16} aria-hidden /> All tickets
    </button>
  );
  const note = notes.find((n) => n.id === id && n.kind === 'trip');
  if (!note)
    return (
      <div className="page page--tickets">
        {back}
        <EmptyState title="This trip no longer exists" />
      </div>
    );
  const { trip } = note;
  const kind = (k) => notes.filter((n) => n.kind === k);
  const allTickets = kind('ticket');
  const tickets = tripTickets(trip, allTickets);
  const allFiles = kind('document').sort(byName);
  const documents = (trip.documents || []).map((d) => allFiles.find((f) => f.id === d)).filter(Boolean);
  const last = kind('trip')
    .filter((n) => n.id !== id && n.trip.packing?.length)
    .sort((a, b) => b.trip.from.localeCompare(a.trip.from))[0];
  const { done, all } = packed(trip);
  const fail = (err) => toast.error(err.message);
  const run = (promise) => promise.catch(fail);

  const upload = async (list) => {
    if (!list.length) return;
    setAdding(true);
    await run(addTripFiles(id, list));
    setAdding(false);
  };
  const remove = () =>
    run(
      softDeleteNote(id).then(() => {
        onBack();
        toast.push({ message: `"${trip.name}" moved to trash. Its tickets and files stay.`, action: { label: 'Undo', onClick: () => restoreNote(id).catch(fail) } });
      }),
    );

  return (
    <div className="page page--tickets">
      {back}
      <PageHeader
        title={trip.name}
        subtitle={`${tripDates(trip)} · ${tripWhen(trip, todayKey)}`}
        actions={
          <>
            <Button icon={Pencil} onClick={() => setDialog('trip')}>
              Edit
            </Button>
            <IconButton icon={Trash2} label="Delete trip" tone="danger" onClick={remove} />
          </>
        }
      />
      <div className="trip-grid">
        <div className="trip-grid__side">
          <Panel
            id="trip-tickets"
            title="Tickets"
            icon={Ticket}
            tone={1}
            action={
              <Button size="sm" icon={ListChecks} onClick={() => setDialog('tickets')}>
                Choose
              </Button>
            }
          >
            {tickets.length ? (
              <ul className="trip-list">
                {tickets.map((n) => (
                  <TicketRow key={n.id} note={n} day={journeyDay(n.ticket, now)} onOpen={files.open} />
                ))}
              </ul>
            ) : (
              <p className="hint">Tickets that leave between {tripDates(trip)} show here by themselves.</p>
            )}
          </Panel>
          <Panel
            id="trip-hotel"
            title="Hotel"
            icon={BedDouble}
            tone={2}
            action={
              <Button size="sm" icon={trip.hotel ? Pencil : Plus} onClick={() => setDialog('hotel')}>
                {trip.hotel ? 'Edit' : 'Add'}
              </Button>
            }
          >
            {trip.hotel ? <Hotel hotel={trip.hotel} /> : <p className="hint">Keep the address, check-in time and booking number here.</p>}
          </Panel>
          <Panel
            id="trip-documents"
            title="Documents"
            icon={FileText}
            tone={3}
            action={
              <span className="trip-actions">
                {allFiles.length > 0 && (
                  <Button size="sm" icon={ListChecks} onClick={() => setDialog('documents')}>
                    Choose
                  </Button>
                )}
                <Button size="sm" icon={FileUp} disabled={adding} onClick={() => input.current.click()}>
                  {adding ? 'Adding…' : 'Add files'}
                </Button>
              </span>
            }
          >
            {documents.length ? (
              <ul className="trip-files">
                {documents.map((d) => (
                  <li key={d.id}>
                    <button type="button" className="trip-files__open" onClick={() => files.open(d)}>
                      <FileText size={16} aria-hidden />
                      <span className="trip-files__name">{shownName(d.title)}</span>
                      <span className="trip-files__kind">{FILE_KIND_NAMES[fileKind(d)]}</span>
                    </button>
                    <IconButton icon={X} size={14} label={`Take ${shownName(d.title)} off this trip`} onClick={() => run(setTripDocuments(id, trip.documents.filter((x) => x !== d.id)))} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="hint">Visa, insurance, bookings: add files, or choose ones from Documents.</p>
            )}
            <input
              ref={input}
              type="file"
              multiple
              hidden
              onChange={(e) => {
                upload([...e.target.files]);
                e.target.value = '';
              }}
            />
          </Panel>
        </div>
        <div className="trip-grid__side">
          <Panel id="trip-packing" title="Packing list" icon={ListChecks} tone={4} action={all > 0 && <span className="trip-count">{done === all ? 'All packed' : `${done} of ${all} packed`}</span>}>
            <Packing note={note} last={last} run={run} />
          </Panel>
          <Panel id="trip-notes" title="Notes" icon={NotebookPen} tone={1}>
            <Notes note={note} onError={fail} />
          </Panel>
        </div>
      </div>
      {dialog === 'trip' && <TripDialog item={note} onClose={() => setDialog(null)} />}
      {dialog === 'hotel' && <HotelDialog note={note} onClose={() => setDialog(null)} />}
      {dialog === 'tickets' && (
        <PickDialog
          title="Tickets of this trip"
          empty="You have no tickets yet. Add one on the Tickets page."
          items={[...allTickets]
            .sort((a, b) => (b.ticket?.date || '').localeCompare(a.ticket?.date || ''))
            .map((n) => ({ id: n.id, name: ticketTitle(n.ticket), about: [shortDay(n.ticket?.date), n.ticket?.time && formatTime(n.ticket.time)].filter(Boolean).join(', '), icon: MODE_ICONS[n.ticket?.mode] || Ticket }))}
          picked={tickets.map((n) => n.id)}
          onSave={(picked) => setTripTickets(id, ticketChoices(trip, allTickets, picked))}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'documents' && (
        <PickDialog
          title="Documents of this trip"
          empty=""
          items={allFiles.map((f) => ({ id: f.id, name: shownName(f.title), about: notes.find((n) => n.id === f.folderId)?.title || FILE_KIND_NAMES[fileKind(f)], icon: FileText }))}
          picked={documents.map((d) => d.id)}
          onSave={(picked) => setTripDocuments(id, [...documents.map((d) => d.id).filter((d) => picked.has(d)), ...[...picked].filter((d) => !documents.some((x) => x.id === d))])}
          onClose={() => setDialog(null)}
        />
      )}
      {files.viewer([...tickets, ...documents])}
    </div>
  );
}
