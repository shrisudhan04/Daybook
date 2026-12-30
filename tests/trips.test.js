import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/database';
import { addPacking, removePacking, returnPacking, saveHotel, saveTrip, saveTripNotes, setPacked } from '../src/services/tripService';
import { packed, sortTrips, ticketChoices, tripTickets, tripWhen } from '../src/utils/trips';

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2030, 2, 4, 8, 0) });
  await Promise.all(db.tables.map((t) => t.clear()));
});
afterEach(() => vi.useRealTimers());

const ticket = (id, date, time = '09:00') => ({ id, ticket: { date, time } });
const trip = { from: '2030-03-10', to: '2030-03-14', tickets: {} };

describe('the tickets of a trip', () => {
  const all = [ticket('back', '2030-03-14'), ticket('go', '2030-03-10'), ticket('later', '2030-04-01'), ticket('early', '2030-03-10', '05:00')];

  it('takes those that leave between its dates, in order', () => {
    expect(tripTickets(trip, all).map((t) => t.id)).toEqual(['early', 'go', 'back']);
  });

  it('keeps what you chose otherwise, and nothing else', () => {
    const tickets = ticketChoices(trip, all, new Set(['go', 'early', 'later']));
    expect(tickets).toEqual({ back: false, later: true });
    expect(tripTickets({ ...trip, tickets }, all).map((t) => t.id)).toEqual(['early', 'go', 'later']);
  });
});

it('says where a trip stands and lists the ones to come first', () => {
  expect(['2030-03-01', '2030-03-09', '2030-03-12', '2030-03-15'].map((day) => tripWhen(trip, day))).toEqual(['in 9 days', 'tomorrow', 'now', 'yesterday']);
  const of = (id, from, to) => ({ id, trip: { from, to } });
  const list = [of('old', '2030-01-01', '2030-01-02'), of('next', '2030-05-01', '2030-05-02'), of('now', '2030-03-01', '2030-03-09'), of('older', '2029-01-01', '2029-01-02')];
  expect(sortTrips(list, '2030-03-04').map((t) => t.id)).toEqual(['now', 'next', 'old', 'older']);
});

it('keeps the hotel, the packing list and the notes', async () => {
  const { id } = await saveTrip(null, { name: 'Goa', from: '2030-03-10', to: '2030-03-14' });
  const read = async () => (await db.notes.get(id)).trip;
  await saveHotel(id, { name: 'Lake View', address: '', booking: 'BK-1', phone: '', inDate: '2030-03-10', inTime: '14:00', outDate: '2030-03-14', outTime: '' });
  await addPacking(id, ['Passport', 'Charger', 'Clothes']);
  const [first, second] = (await read()).packing;
  // Two quick changes at once: neither undoes the other.
  await Promise.all([setPacked(id, first.id, true), saveTripNotes(id, 'Book a taxi')]);
  await removePacking(id, second.id);
  expect(packed(await read())).toEqual({ done: 1, all: 2 });
  await returnPacking(id, second, 1);
  await returnPacking(id, second, 1);
  expect((await read()).packing.map((i) => i.text)).toEqual(['Passport', 'Charger', 'Clothes']);
  expect(await read()).toMatchObject({ name: 'Goa', notes: 'Book a taxi', hotel: { name: 'Lake View', booking: 'BK-1' } });
});

it('does not take an end before the start', async () => {
  await expect(saveTrip(null, { name: 'Goa', from: '2030-03-10', to: '2030-03-01' })).rejects.toMatchObject({ errors: { to: expect.any(String) } });
});
