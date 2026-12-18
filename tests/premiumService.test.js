import { beforeAll } from 'vitest';

// A small stand-in for the browser's saved settings.
beforeAll(() => {
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
});

import { describe, expect, it, vi } from 'vitest';

const rpc = vi.fn();
vi.mock('../src/sync/supabase', () => ({ syncConfigured: true, supabase: () => ({ rpc }) }));
vi.mock('../src/sync/syncService', () => ({ getSyncState: () => ({ user: { id: 'u1', email: 'a@example.com' } }), subscribeSync: () => () => {} }));

const { formatPrice, getPremiumState, refreshPremium } = await import('../src/premium/premiumService');

describe('premium', () => {
  it('shows prices in rupees from paise', () => {
    expect(formatPrice(9900)).toBe('₹99');
    expect(formatPrice(99950)).toBe('₹999.50');
  });

  it('reads premium and admin from the cloud', async () => {
    rpc.mockResolvedValueOnce({ data: { premium: true, admin: true, status: null, plan: null, current_end: null }, error: null });
    await refreshPremium();
    expect(getPremiumState()).toMatchObject({ premium: true, admin: true, loading: false });
  });

  it('keeps the last answer when offline', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { message: 'Failed to fetch' } });
    await refreshPremium();
    expect(getPremiumState()).toMatchObject({ premium: true, admin: true });
  });

  it('a free account is locked', async () => {
    rpc.mockResolvedValueOnce({ data: { premium: false, admin: false, status: 'ended' }, error: null });
    await refreshPremium();
    expect(getPremiumState()).toMatchObject({ premium: false, admin: false, status: 'ended' });
  });

  it('stays open while the cloud has no premium set up', async () => {
    rpc.mockResolvedValueOnce({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.onedesk_my_premium' } });
    await refreshPremium();
    expect(getPremiumState()).toMatchObject({ premium: true, admin: false });
  });
});
