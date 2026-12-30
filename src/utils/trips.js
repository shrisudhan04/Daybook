import { differenceInCalendarDays } from 'date-fns';
import { fromDayKey } from './date';
import { shortDay } from './tickets';

/**
 * Trips: { name, from, to, hotel, packing, notes, tickets, documents, folderId }. A ticket that leaves between the
 * trip's dates is on its page by itself; `tickets` holds only what you chose otherwise, as { ticketId: true | false }.
 */
export const emptyHotel = () => ({ name: '', address: '', booking: '', phone: '', inDate: '', inTime: '', outDate: '', outTime: '' });
export const BASICS = ['Passport or ID', 'Tickets', 'Money and cards', 'Phone charger', 'Clothes', 'Toothbrush', 'Medicines'];

/** How far a day is from today: "today", "in 14 days", "3 days ago". */
export function howFar(key, todayKey) {
  const n = differenceInCalendarDays(fromDayKey(key), fromDayKey(todayKey));
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

const inDates = (trip, ticket) => !!ticket?.date && ticket.date >= trip.from && ticket.date <= trip.to;

/** The tickets of a trip in the order they leave. */
export const tripTickets = (trip, tickets) =>
  tickets
    .filter((n) => trip.tickets?.[n.id] ?? inDates(trip, n.ticket))
    .sort((a, b) => `${a.ticket?.date}T${a.ticket?.time}`.localeCompare(`${b.ticket?.date}T${b.ticket?.time}`));

/** What to keep of the tickets ticked in the list: only those that differ from what the dates say. */
export const ticketChoices = (trip, tickets, picked) =>
  Object.fromEntries(tickets.filter((n) => picked.has(n.id) !== inDates(trip, n.ticket)).map((n) => [n.id, picked.has(n.id)]));

export const tripDates = (trip) => (trip.to === trip.from ? shortDay(trip.from) : `${shortDay(trip.from)} – ${shortDay(trip.to)}`);

/** Where a trip stands: "in 5 days", "Now", "3 days ago". */
export function tripWhen(trip, todayKey) {
  if (trip.from > todayKey) return howFar(trip.from, todayKey);
  return trip.to >= todayKey ? 'now' : howFar(trip.to, todayKey);
}

export const packed = (trip) => ({ done: (trip.packing || []).filter((i) => i.done).length, all: (trip.packing || []).length });

/** Trips to come and going on first, the soonest first; then the past ones, the latest first. */
export function sortTrips(notes, todayKey) {
  const past = (n) => n.trip.to < todayKey;
  return [...notes].sort((a, b) => past(a) - past(b) || (past(a) ? b.trip.from.localeCompare(a.trip.from) : a.trip.from.localeCompare(b.trip.from)));
}
