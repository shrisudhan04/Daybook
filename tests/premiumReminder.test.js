import { describe, expect, it } from 'vitest';
import { premiumReminder } from '../src/premium/AccountNotices';

const now = Date.parse('2026-12-20T10:00:00Z');
const inDays = (d) => new Date(now + d * 864e5).toISOString();
const base = { loading: false, admin: false, premium: true, reminderDays: 7, autopayDays: 3, renewAmount: 9900, plan: 'monthly' };

describe('premiumReminder', () => {
  it('reminds a paid-once account within the days chosen', () => {
    expect(premiumReminder({ ...base, status: 'paid', currentEnd: inDays(5) }, now)?.kind).toBe('ending');
    expect(premiumReminder({ ...base, status: 'paid', currentEnd: inDays(10) }, now)).toBeNull();
  });
  it('reminds trials, stopped renewals and given time', () => {
    for (const status of ['trial', 'cancelling', 'granted']) expect(premiumReminder({ ...base, status, currentEnd: inDays(2) }, now)?.kind).toBe('ending');
  });
  it('warns of an AutoPay charge, with the amount', () => {
    const r = premiumReminder({ ...base, status: 'active', currentEnd: inDays(2) }, now);
    expect(r.kind).toBe('autopay');
    expect(r.text).toContain('99');
    expect(premiumReminder({ ...base, status: 'active', currentEnd: inDays(5) }, now)).toBeNull();
  });
  it('stays quiet when off, for admins, for Premium for good, and once ended', () => {
    expect(premiumReminder({ ...base, reminderDays: 0, status: 'paid', currentEnd: inDays(1) }, now)).toBeNull();
    expect(premiumReminder({ ...base, autopayDays: 0, status: 'active', currentEnd: inDays(1) }, now)).toBeNull();
    expect(premiumReminder({ ...base, admin: true, status: 'paid', currentEnd: inDays(1) }, now)).toBeNull();
    expect(premiumReminder({ ...base, status: 'granted', currentEnd: null }, now)).toBeNull();
    expect(premiumReminder({ ...base, status: 'paid', currentEnd: inDays(-1) }, now)).toBeNull();
  });
});
