import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../src/db/database';
import { deleteBill, payBill, readAmount, restoreBill, saveBill, unpayBill } from '../src/services/billService';
import { dateAfter, dueLabel, dueTone, mergeBill, money, monthTotals, paidUp, payments, sumText } from '../src/utils/bills';

// Monday 4 March 2030, 8:00
const now = new Date(2030, 2, 4, 8, 0);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'], now });
  await Promise.all(db.tables.map((t) => t.clear()));
});
afterEach(() => vi.useRealTimers());

const draft = (over) => ({ name: 'Internet', amount: '2,499.50', currency: 'INR', date: '2030-03-10', repeat: 'monthly', remind: '1', time: '09:00', ...over });
const reminders = () => db.tasks.filter((t) => !!t.bill && !t.deletedAt).toArray();

describe('when a bill is due', () => {
  it('stays on the last day of shorter months only', () => {
    let bill = { date: '2030-01-31', from: '2030-01-31', repeat: 'monthly' };
    const dates = [];
    for (let i = 0; i < 4; i += 1) {
      bill = paidUp(bill);
      dates.push(bill.date);
    }
    expect(dates).toEqual(['2030-02-28', '2030-03-31', '2030-04-30', '2030-05-31']);
  });

  it('knows every repeat, and closes one that is paid once', () => {
    const next = (repeat) => dateAfter({ date: '2030-01-15', from: '2030-01-15', repeat });
    expect(['weekly', 'monthly', 'quarterly', 'halfyearly', 'yearly', 'none'].map(next)).toEqual([
      '2030-01-22', '2030-02-15', '2030-04-15', '2030-07-15', '2031-01-15', null,
    ]);
    expect(paidUp({ date: '2030-01-15', repeat: 'none' })).toMatchObject({ closed: true, date: '2030-01-15' });
  });

  it('says how long is left', () => {
    expect([-1, -3, 0, 1, 6].map(dueLabel)).toEqual(['1 day late', '3 days late', 'Today', 'Tomorrow', 'In 6 days']);
    expect([-1, 0, 3, 4].map(dueTone)).toEqual(['red', 'amber', 'amber', 'blue']);
  });
});

describe('amounts', () => {
  it('reads what is typed', () => {
    expect([readAmount('2,499.50'), readAmount(''), readAmount('0'), readAmount('abc'), readAmount('-5')]).toEqual([2499.5, null, 0, undefined, undefined]);
    expect(money(2499.5, 'INR')).toBe('₹2,499.50');
    expect(money(18000, 'INR')).toBe('₹18,000');
  });

  it('adds up the month: what is late, every week in it, and each currency by itself', () => {
    const at = new Date(2030, 2, 2, 10).toISOString();
    const bills = [
      { date: '2030-02-20', repeat: 'none', amount: 100, currency: 'INR' },
      { date: '2030-03-05', from: '2030-03-05', repeat: 'weekly', amount: 10, currency: 'INR' }, // 5, 12, 19 and 26 March
      { date: '2030-03-31', repeat: 'none', amount: 50, currency: 'AED' },
      { date: '2030-03-08', repeat: 'none', amount: null, currency: 'INR' },
      { date: '2030-04-01', from: '2030-03-01', repeat: 'monthly', amount: 900, currency: 'INR', paid: [{ id: 'p', date: '2030-03-01', amount: 900, currency: 'INR', at }] },
      { date: '2030-03-09', repeat: 'none', amount: 7, currency: 'INR', closed: true },
    ];
    const { left, paid, unknown } = monthTotals(bills, '2030-03-04');
    expect(Object.fromEntries(left)).toEqual({ INR: 140, AED: 50 });
    expect(sumText(paid)).toBe('₹900');
    expect(unknown).toBe(1);
  });
});

describe('saving and paying', () => {
  it('says what is missing', async () => {
    await expect(saveBill(null, draft({ name: ' ', amount: 'x', date: '' }))).rejects.toMatchObject({
      errors: { name: expect.any(String), amount: expect.any(String), date: expect.any(String) },
    });
  });

  it('moves on to the next date with its reminder, and Undo takes it back', async () => {
    const { id } = await saveBill(null, draft());
    expect(await reminders()).toMatchObject([{ dueDate: '2030-03-09', dueTime: '09:00', bill: id, title: 'Internet, ₹2,499.50, is due on Mar 10' }]);

    const { note, payment } = await payBill(id, undefined, '2030-03-10');
    expect(note.bill).toMatchObject({ date: '2030-04-10', paid: [{ date: '2030-03-10', amount: 2499.5 }] });
    expect(await reminders()).toMatchObject([{ dueDate: '2030-04-09' }]);
    expect(payments([note])).toHaveLength(1);

    await unpayBill(id, payment.id);
    expect((await db.notes.get(id)).bill).toMatchObject({ date: '2030-03-10', paid: [] });
    expect(await reminders()).toMatchObject([{ dueDate: '2030-03-09' }]);
  });

  it('pays a date once, however often it is pressed', async () => {
    const { id } = await saveBill(null, draft());
    await payBill(id, undefined, '2030-03-10');
    await expect(payBill(id, undefined, '2030-03-10')).rejects.toThrow('already marked');
    expect((await db.notes.get(id)).bill.paid).toHaveLength(1);
  });

  it('keeps the amount of a bill that differs each time', async () => {
    const { id } = await saveBill(null, draft({ amount: '' }));
    const { note } = await payBill(id, 1340, '2030-03-10');
    expect(note.bill).toMatchObject({ amount: null, paid: [{ amount: 1340 }] });
  });

  it('closes a bill paid once, and opens it again when it is set to repeat', async () => {
    const { id } = await saveBill(null, draft({ repeat: 'none' }));
    expect((await payBill(id)).note.bill.closed).toBe(true);
    expect(await reminders()).toEqual([]);
    expect((await saveBill(id, draft({ repeat: 'monthly' }))).bill).toMatchObject({ closed: false, date: '2030-04-10' });
  });

  it('loses its reminder in the trash and gets it back when restored', async () => {
    const { id } = await saveBill(null, draft());
    await deleteBill(id);
    expect(await reminders()).toEqual([]);
    await restoreBill(id);
    expect(await reminders()).toHaveLength(1);
  });
});

it('counts a payment marked on either of two devices once', () => {
  const pay = (id, date) => ({ id, date, amount: 5, currency: 'INR', at: `${date}T10:00:00.000Z` });
  const bill = { name: 'Rent', from: '2030-01-05', repeat: 'monthly', amount: 5, currency: 'INR' };
  const phone = { bill: { ...bill, date: '2030-03-05', paid: [pay('a', '2030-01-05'), pay('b', '2030-02-05')] } };
  const pc = { bill: { ...bill, name: 'House rent', date: '2030-02-05', paid: [pay('c', '2030-01-05')] } };
  const merged = mergeBill(pc, phone).bill;
  expect(merged).toMatchObject({ name: 'House rent', date: '2030-03-05' });
  expect(merged.paid.map((p) => p.date)).toEqual(['2030-01-05', '2030-02-05']);
});
