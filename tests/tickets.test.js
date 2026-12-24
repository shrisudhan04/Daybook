import { describe, expect, it } from 'vitest';
import { findDates, readTicket, ticketsByMonth, ticketTitle } from '../src/utils/tickets';

const TRAIN = `Electronic Reservation Slip (ERS)
Booked From
CHENNAI CENTRAL (MAS)
Start Date* 30-Dec-2026
To
COIMBATORE JN (CBE)
PNR 4521873390
Train No./Name 12673/CHERAN EXP
Class SLEEPER CLASS (SL)
Quota GENERAL (GN)
Departure* 22:10 30-Dec-2026
Arrival* 05:35 31-Dec-2026
Booking Status CNF/S4/32/UPPER
Transaction ID: 100005551234 Date of Booking: 02-Dec-2026 10:11:12`;

const BUS = `redBus Ticket
Sample Travels
Bengaluru to Chennai
Journey Date: Wed, Dec 30, 2026
Boarding point: Majestic, Departure time 10:00 PM
Dropping point: Koyambedu, Arrival time 05:30 AM
Seat No: L7
Ticket No: TT8YZ12345
Booked on 01/12/2026`;

describe('reading a ticket', () => {
  it('reads a train ticket', () => {
    const t = readTicket(TRAIN);
    expect(t).toMatchObject({ mode: 'train', from: 'Chennai Central (MAS)', to: 'Coimbatore Jn (CBE)', date: '2026-12-30', time: '22:10', endDate: '2026-12-31', endTime: '05:35', pnr: '4521873390', seat: 'Coach S4, seat 32' });
    expect(t.operator).toBe('Cheran Exp (12673)');
  });

  it('reads a bus ticket, arriving the next day', () => {
    const t = readTicket(BUS);
    expect(t).toMatchObject({ mode: 'bus', from: 'Bengaluru', to: 'Chennai', date: '2026-12-30', time: '22:00', endDate: '2026-12-31', endTime: '05:30', seat: 'Seat L7', pnr: 'TT8YZ12345', operator: 'Sample Travels' });
  });

  it('leaves what it cannot find empty', () => {
    expect(readTicket('hello')).toMatchObject({ mode: 'other', from: '', date: '', pnr: '' });
  });

  it('finds dates written in different ways', () => {
    expect(findDates('30-Dec-2026, 2027-01-11, Jan 11, 2027, 05/01/2027').map((d) => d.key)).toEqual(['2026-12-30', '2027-01-11', '2027-01-11', '2027-01-05']);
  });
});

describe('the list', () => {
  const n = (id, date, time = '') => ({ id, createdAt: '2026-12-01T00:00:00Z', ticket: { date, time } });
  it('groups by month, latest first', () => {
    const groups = ticketsByMonth([n('a', '2026-12-30'), n('b', '2027-01-11'), n('c', '2026-12-20')]);
    expect(groups.map((g) => g.label)).toEqual(['January 2027', 'December 2026']);
    expect(groups[1].tickets.map((t) => t.id)).toEqual(['a', 'c']);
  });
  it('titles a ticket by its route', () => {
    expect(ticketTitle({ from: 'Chennai', to: 'Bengaluru' })).toBe('Chennai → Bengaluru');
  });
});

describe('ticket order', () => {
  it('sorts by date both ways', async () => {
    const { ticketsByMonth } = await import('../src/utils/tickets');
    const t = (date) => ({ createdAt: '2026-01-01T00:00:00Z', ticket: { date, time: '10:00' } });
    const list = [t('2026-12-30'), t('2027-01-11'), t('2026-12-16')];
    expect(ticketsByMonth(list).flatMap((g) => g.tickets.map((n) => n.ticket.date))).toEqual(['2027-01-11', '2026-12-30', '2026-12-16']);
    expect(ticketsByMonth(list, 'asc').flatMap((g) => g.tickets.map((n) => n.ticket.date))).toEqual(['2026-12-16', '2026-12-30', '2027-01-11']);
    expect(ticketsByMonth(list, 'asc').map((g) => g.label)).toEqual(['December 2026', 'January 2027']);
  });
});

describe('where a journey is', () => {
  it('is completed, today, tomorrow or later', async () => {
    const { journeyDay } = await import('../src/utils/tickets');
    const now = new Date('2026-12-31T14:00:00');
    const day = (date, time = '', endDate = '', endTime = '') => journeyDay({ date, time, endDate, endTime }, now);
    expect(day('2026-12-30', '21:00')).toBe('done');
    expect(day('2026-12-31', '06:00', '2026-12-31', '11:00')).toBe('done'); // arrived this morning
    expect(day('2026-12-31', '06:00')).toBe('today'); // left this morning, no arrival known
    expect(day('2026-12-31')).toBe('today');
    expect(day('2026-12-30', '21:00', '2026-12-31', '16:00')).toBe('today'); // still on the way
    expect(day('2027-01-01', '00:10')).toBe('tomorrow');
    expect(day('2027-01-02')).toBe('later');
    expect(day('')).toBe('later');
  });
});

describe('travellers', () => {
  it('reads passengers from a train ticket and a bus ticket', async () => {
    const { findTravellers, readTicket: read } = await import('../src/utils/tickets');
    const train = `PNR 4521873390\nPassenger Details\n# Name Age Gender Booking Status\n1. RAVI KUMAR 34 M CNF/S4/32/LOWER\n2. ANITHA RAVI 31 F CNF/S4/33/MIDDLE\nTransaction ID: 100005551234`;
    expect(read(train).travellers).toEqual(['Ravi Kumar', 'Anitha Ravi']);
    expect(findTravellers('Passenger Name: Mr. Arun Prakash  Age: 29')).toEqual(['Arun Prakash']);
    expect(findTravellers('Name Age Gender Seat\nPriya S 27 Female L7')).toEqual(['Priya S']);
    expect(findTravellers('Seat No: L7\nTicket No: TT8YZ12345')).toEqual([]);
  });

  it('lists every traveller once', async () => {
    const { travellersOf } = await import('../src/utils/tickets');
    expect(travellersOf([{ ticket: { travellers: ['Ravi', 'Anu'] } }, { ticket: { travellers: ['ravi'] } }, { ticket: {} }])).toEqual(['Anu', 'Ravi']);
  });
});
