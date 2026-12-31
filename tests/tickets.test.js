import { describe, expect, it } from 'vitest';
import { detailsToAdd, findDates, hasAll, lacksDetails, readTicket, shortPlace, ticketFacts, ticketsByMonth, ticketTitle } from '../src/utils/tickets';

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

// The words a scanned IRCTC ticket gives: headings in one line, what they head in the next.
const SCAN = `Electronic Reservation Slip (ERS)-Normal User
IRCTC
Booked From Boarding At To
SALEM JN (SA) KARUR (KRR) MGR CHENNAI CTL (MAS)
Start Date* 14-Feb-2027 Departure* N.A. Arrival* N.A.
PNR Train No./Name Class
4500000012 12999 / KRR MAS SF EXP SLEEPER CLASS (SL)
Quota Distance Booking Date
GENERAL (GN) 400 KM 02-Dec-2026 10:00:00 HRS
Passenger Details
# Name Age Gender Booking Status Current Status
1. ASHA RAO 34 F CNF/S5/14/LOWER CNF /S5/14/LOWER
A RE`;

describe('more kinds of tickets', () => {
  it('reads a scanned IRCTC ticket', () => {
    const t = readTicket(SCAN);
    expect(t).toMatchObject({ mode: 'train', from: 'Karur (KRR)', to: 'MGR Chennai CTL (MAS)', date: '2027-02-14', time: '', endDate: '', operator: 'KRR Mas SF Exp (12999)', seat: 'Coach S5, seat 14', pnr: '4500000012', travellers: ['Asha Rao'] });
    expect(hasAll(t)).toBe(true);
  });

  it('reads the railway SMS', () => {
    expect(readTicket('PNR:4500000012,TRN:12007,DOJ:01-01-27,CC,MAS-SBC,DP:06:00,ASHA RAO,C4 32,Fare:1200. IRCTC')).toMatchObject({
      mode: 'train', from: 'MAS', to: 'SBC', date: '2027-01-01', time: '06:00', operator: '12007', seat: 'Coach C4, seat 32', pnr: '4500000012', travellers: ['Asha Rao'],
    });
  });

  it('reads the seats beside bus passengers, and a state bus', () => {
    const red = readTicket('Chennai to Bengaluru\nFriday, January 1, 2027\nKPN Travels\nDeparture time 22:00\nPassenger Details (Age, Gender) Seat No.\nAsha Rao (34, FEMALE) L7\nRavi (31, MALE) L8\nTicket no: TT8YZ12345');
    expect(red).toMatchObject({ mode: 'bus', operator: 'KPN Travels', seat: 'Seat L7, L8', travellers: ['Asha Rao', 'Ravi'] });
    expect(readTicket('TNSTC\nPNR Number : T12345678\nDate of Journey : 01/01/2027\nSeat No. : 14, 15\nFrom : CHENNAI\nTo : MADURAI\nBus ID No.')).toMatchObject({ operator: 'TNSTC', seat: 'Seat 14, 15', pnr: 'T12345678' });
  });
});

describe('filling in a saved ticket', () => {
  const read = readTicket(SCAN);
  const saved = { ...read, operator: '', seat: '', pnr: '', travellers: [] };

  it('adds what is missing and corrects a heading', () => {
    expect(detailsToAdd(saved, read)).toEqual({ operator: read.operator, seat: read.seat, pnr: read.pnr, travellers: ['Asha Rao'] });
    expect(detailsToAdd({ ...read, operator: 'Class', pnr: 'TRAIN' }, read)).toEqual({ operator: read.operator, pnr: read.pnr });
  });

  it('keeps what was typed, and leaves a ticket of another day alone', () => {
    expect(detailsToAdd({ ...saved, seat: 'B1, 4' }, read)).not.toHaveProperty('seat');
    expect(detailsToAdd({ ...saved, date: '2027-02-15' }, read)).toBeNull();
    expect(detailsToAdd(read, read)).toBeNull();
    expect([lacksDetails(read), lacksDetails(saved)]).toEqual([false, true]);
  });
});

describe('the numbers under a ticket', () => {
  const show = (t) => {
    const { number, place, label } = ticketFacts(t);
    return [number, place, label];
  };
  const train = (seat, operator = '12007') => show({ mode: 'train', operator, seat });

  it('shows them for tickets that were read', () => {
    expect(show(readTicket(TRAIN))).toEqual(['12673', 'S4 · 32', 'Seat']);
    expect(show(readTicket(BUS))).toEqual(['Sample Travels', 'L7', 'Seat']);
  });

  it('understands what is typed', () => {
    expect(train('S2/27/UB', '12007 Shatabdi Express')).toEqual(['12007', 'S2 · 27', 'Upper']);
    expect(train('S1/17/lb')).toEqual(['12007', 'S1 · 17', 'Lower']);
    expect(train('S2, 27, Side upper')).toEqual(['12007', 'S2 · 27', 'Side upper']);
    expect(train('Coach B1, seat 7 (SL)')).toEqual(['12007', 'B1 · 7', 'Side lower']);
    expect(train('c4 32, 33')).toEqual(['12007', 'C4 · 32, 33', 'Seats']);
    expect(train('S2/27/UB, S2/28/MB')).toEqual(['12007', 'S2 · 27, 28', 'Seats']);
    expect(train('S4 32, S5 10')).toEqual(['12007', 'S4 32, S5 10', 'Seats']);
    expect(train('27')).toEqual(['12007', '27', 'Seat']);
    expect(train('WL 12', 'Shatabdi')).toEqual(['Shatabdi', 'WL 12', 'Seat']);
    expect(show({ mode: 'flight', operator: 'Indigo 6E 5123', seat: 'Seat 14A' })).toEqual(['6E 5123', '14A', 'Seat']);
    expect(show({ mode: 'bus', operator: 'KSRTC 1204', seat: '14' })).toEqual(['KSRTC 1204', '14', 'Seat']);
    expect(show({ mode: 'bus', seat: '51, 52' })).toEqual(['Bus', '51, 52', 'Seats']);
    expect(show({ mode: 'other' })).toEqual(['Other', '', '']);
  });

  it('leaves the station code out of the row', () => {
    expect([shortPlace('Chennai Central (MAS)'), shortPlace('Karur'), shortPlace('')]).toEqual(['Chennai Central', 'Karur', '']);
  });

  it('reads every seat, and the current one when it changed', () => {
    const rows = (...status) => readTicket(`Train No: 12007\nPNR 4521873390\n${status.map((s, i) => `${i + 1}. NAME 34 M ${s}`).join('\n')}`);
    expect(rows('CNF/S4/32/LOWER', 'CNF/S4/33/MIDDLE')).toMatchObject({ operator: '12007', seat: 'Coach S4, seat 32, 33' });
    expect(rows('RAC/S4/7 CNF/S5/40')).toMatchObject({ seat: 'Coach S5, seat 40' });
    expect(rows('CNF/S4/32', 'CNF/S5/10').seat).toBe('S4 32, S5 10');
  });

  it('reads the flight number', () => {
    expect(readTicket('IndiGo boarding pass\nFlight No: 6E-5123\nGate 4').operator).toBe('Indigo 6E 5123');
    expect(readTicket('Airline e-ticket\nFlight AI 502\nTerminal 2').operator).toBe('AI 502');
    expect(readTicket('IndiGo flight details\nTerminal 1').operator).toBe('Indigo');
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
