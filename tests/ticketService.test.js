import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db } from '../src/db/database';
import { addTicket, deleteTicket, fillInTickets, readTicketFile, restoreTicketWithReminder, saveTicket } from '../src/services/ticketService';
import { createFolder, addFiles, fileOf, moveDocument, moveFolder, uploadPendingFiles } from '../src/services/documentService';
import { indexByDay } from '../src/components/calendar/CalendarItems';

const file = (name, text, type = 'text/plain') => new File([text], name, { type });
const later = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
};

beforeEach(async () => {
  await Promise.all(db.tables.map((t) => t.clear()));
});

describe('tickets', () => {
  it('reads a text ticket file', async () => {
    const { ticket, found } = await readTicketFile(file('t.txt', 'Sample Travels\nBengaluru to Chennai\nJourney Date: 30-Dec-2026 22:00\nSeat No: L7'));
    expect(found).toBe(true);
    expect(ticket).toMatchObject({ mode: 'bus', from: 'Bengaluru', to: 'Chennai', date: '2026-12-30', time: '22:00' });
    expect((await readTicketFile(file('p.png', 'x', 'image/png'))).found).toBe(false);
  });

  it('fills in tickets saved earlier from their file, once', async () => {
    const kept = {};
    globalThis.localStorage = { getItem: (k) => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
    try {
      const day = later(10);
      const [y, m, d] = day.split('-');
      const text = `IRCTC\nFrom: Chennai\nTo: Salem\nDate of Journey: ${d}/${m}/${y}\nTrain No: 12007\nPNR: 4500000012\n1. ASHA RAO 34 F CNF/C4/32`;
      const note = await addTicket(file('t.txt', text), { mode: 'train', from: 'Chennai', to: 'Salem', date: day, seat: 'B1, 4' });
      // Checked when it was added: left as it is.
      expect(await fillInTickets()).toBe(0);
      for (const k of Object.keys(kept)) delete kept[k];
      expect(await fillInTickets()).toBe(1);
      expect((await db.notes.get(note.id)).ticket).toMatchObject({ operator: '12007', seat: 'B1, 4', pnr: '4500000012', travellers: ['Asha Rao'] });
      expect(await fillInTickets()).toBe(0);
    } finally {
      delete globalThis.localStorage;
    }
  });

  it('keeps the file and adds a reminder that shows in the Calendar, not as a task', async () => {
    const day = later(10);
    const note = await addTicket(file('ticket.pdf', 'pdf', 'application/pdf'), { mode: 'train', from: 'Chennai', to: 'Coimbatore', date: day, time: '21:30' });
    expect(note).toMatchObject({ kind: 'ticket', title: 'Chennai → Coimbatore', fileName: 'ticket.pdf' });
    expect(await (await fileOf(note)).text()).toBe('pdf');
    const reminder = await db.tasks.get(note.reminderId);
    expect(reminder).toMatchObject({ kind: 'reminder', title: 'Train: Chennai → Coimbatore', dueDate: day, dueTime: '21:30' });
    const index = indexByDay([], [reminder]);
    expect(index.byDay.size).toBe(0);
    expect(index.reminders.get(day).map((r) => r.task.id)).toEqual([reminder.id]);
    // With its ticket, the Calendar shows the trip as text and not the reminder again.
    const withTicket = indexByDay([], [reminder], [await db.notes.get(note.id)]);
    expect(withTicket.trips.get(day).map((n) => n.id)).toEqual([note.id]);
    expect(withTicket.reminders.get(day)).toBeUndefined();
    expect(withTicket.byDay.size).toBe(0);

    // A changed time moves the same reminder.
    await saveTicket(note.id, { ...note.ticket, time: '22:15' });
    expect((await db.tasks.get(note.reminderId)).dueTime).toBe('22:15');
    expect(await db.tasks.filter((t) => t.kind === 'reminder').count()).toBe(1);

    // Deleting takes the reminder too; Undo brings both back.
    const saved = await db.notes.get(note.id);
    await deleteTicket(saved);
    expect((await db.tasks.get(note.reminderId)).deletedAt).toBeTruthy();
    await restoreTicketWithReminder(saved);
    expect((await db.notes.get(note.id)).deletedAt).toBeNull();
    expect((await db.tasks.get(note.reminderId)).deletedAt).toBeNull();
  });

  it('gives a trip already gone no reminder, and checks the details', async () => {
    const note = await addTicket(file('old.pdf', 'x', 'application/pdf'), { mode: 'bus', from: 'A', to: 'B', date: '2020-01-01', time: '10:00' });
    expect(note.reminderId).toBeUndefined();
    await expect(addTicket(file('x.pdf', 'x'), { from: '', to: '', date: '2027-01-01' })).rejects.toThrow('Add where the trip starts or ends.');
    await expect(addTicket(file('x.pdf', 'x'), { from: 'A', date: '' })).rejects.toThrow('Add the date of travel.');
  });

  it('sends ticket files to the cloud like Documents files', async () => {
    await addTicket(file('t.pdf', 'x', 'application/pdf'), { from: 'A', to: 'B', date: later(3) });
    const sent = [];
    expect(await uploadPendingFiles({ upload: async (path) => sent.push(path) })).toBe(1);
  });
});

describe('moving in Documents', () => {
  it('moves a folder into another, never into itself', async () => {
    const a = await createFolder('A');
    const b = await createFolder('B');
    const inA = await createFolder('Inside A', a.id);
    expect(await moveFolder(b.id, a.id)).toBe(true);
    expect((await db.notes.get(b.id)).parentId).toBe(a.id);
    expect(await moveFolder(b.id, a.id)).toBe(false);
    await expect(moveFolder(a.id, a.id)).rejects.toThrow("can't go into itself");
    await expect(moveFolder(a.id, inA.id)).rejects.toThrow("can't go into itself");
    expect(await moveFolder(b.id, null)).toBe(true);
    expect((await db.notes.get(b.id)).parentId).toBeNull();
  });

  it('moves a file into another folder', async () => {
    const a = await createFolder('A');
    const b = await createFolder('B');
    const [doc] = await addFiles(a.id, [file('x.txt', 'x')]);
    expect(await moveDocument(doc.id, b.id)).toBe(true);
    expect((await db.notes.get(doc.id)).folderId).toBe(b.id);
  });
});

describe('ticket reminder time', () => {
  it('rings the chosen time before departure, moves with it, and goes with No reminder', async () => {
    const day = later(10);
    const note = await addTicket(file('t.pdf', 'x', 'application/pdf'), { mode: 'bus', from: 'A', to: 'B', date: day, time: '06:00', remindBefore: '120' });
    expect(await db.tasks.get(note.reminderId)).toMatchObject({ dueDate: day, dueTime: '04:00' });
    // A day before, crossing midnight.
    await saveTicket(note.id, { ...note.ticket, remindBefore: '1440' });
    const r = await db.tasks.get(note.reminderId);
    expect(r.dueDate < day).toBe(true);
    expect(r.dueTime).toBe('06:00');
    // Earlier than midnight the same day.
    await saveTicket(note.id, { ...note.ticket, time: '01:00', remindBefore: '180' });
    expect((await db.tasks.get(note.reminderId)).dueTime).toBe('22:00');
    await saveTicket(note.id, { ...note.ticket, remindBefore: 'none' });
    expect((await db.tasks.get(note.reminderId)).deletedAt).toBeTruthy();
    // Back on: the reminder returns.
    await saveTicket(note.id, { ...note.ticket, remindBefore: '30' });
    const back = (await db.notes.get(note.id)).reminderId;
    expect(await db.tasks.get(back)).toMatchObject({ dueTime: '05:30', deletedAt: null });
  });
});

describe('reminders of finished trips', () => {
  it('removes the reminder for good once the trip is over, keeping the ticket', async () => {
    const { clearPastTripReminders } = await import('../src/services/ticketService');
    const { tripOver } = await import('../src/utils/tickets');
    const day = later(3);
    const note = await addTicket(file('t.pdf', 'x', 'application/pdf'), { mode: 'train', from: 'A', to: 'B', date: day, time: '20:00', endDate: later(4), endTime: '06:00', remindBefore: '60' });
    const id = note.reminderId;
    expect(await clearPastTripReminders()).toBe(0);
    expect(await db.tasks.get(id)).toBeTruthy();
    // On the train, after departure but before arrival: still there.
    expect(await clearPastTripReminders(new Date(`${later(4)}T05:00:00`))).toBe(0);
    // After arrival: gone, not in the trash, and the ticket stays.
    expect(await clearPastTripReminders(new Date(`${later(4)}T07:00:00`))).toBe(1);
    expect(await db.tasks.get(id)).toBeUndefined();
    expect(await db.tombstones.get(`task:${id}`)).toBeTruthy();
    const kept = await db.notes.get(note.id);
    expect(kept).toMatchObject({ kind: 'ticket', reminderId: null, deletedAt: null });
    expect(tripOver({ date: '2020-01-01' })).toBe(true);
    expect(tripOver({ date: later(1) })).toBe(false);
  });
});

describe('deleting a ticket reminder', () => {
  it('trashes the reminder, keeps the ticket on No reminder, and Undo brings both back', async () => {
    const { deleteTicketReminder, undoTicketReminderDelete } = await import('../src/services/ticketService');
    const note = await addTicket(file('t.pdf', 'x', 'application/pdf'), { mode: 'bus', from: 'A', to: 'B', date: later(5), time: '09:00', remindBefore: '60' });
    const undo = await deleteTicketReminder(note);
    expect((await db.tasks.get(note.reminderId)).deletedAt).toBeTruthy();
    const kept = await db.notes.get(note.id);
    expect(kept.deletedAt).toBeNull();
    expect(kept.ticket.remindBefore).toBe('none');
    // Saving the ticket again doesn't bring the reminder back.
    await saveTicket(note.id, kept.ticket);
    expect(await db.tasks.filter((t) => t.kind === 'reminder' && !t.deletedAt).count()).toBe(0);
    await undoTicketReminderDelete(undo);
    expect((await db.tasks.get(note.reminderId)).deletedAt).toBeNull();
    expect((await db.notes.get(note.id)).ticket.remindBefore).toBe('60');
  });
});
