/**
 * Premium: Meetings, Tickets and the Excel features need it. The cloud says who has it (supabase/schema.sql:
 * onedesk_my_premium); payments go through Razorpay via the `premium` server function. The super admin always has
 * premium and gets the Admin page.
 *
 * A build with no cloud set up has no accounts, so everything is open there. The last answer is kept on the device,
 * so premium keeps working offline.
 */
import { syncConfigured, supabase } from '../sync/supabase';
import { getSyncState, subscribeSync } from '../sync/syncService';

/** What premium unlocks, for the locked pages and the upgrade pop-up. */
export const PREMIUM_FEATURES = {
  meetings: { title: 'Meetings', text: 'Plan meetings with questions, run them in Meeting mode with a timer, keep the minutes and follow up.' },
  tickets: { title: 'Tickets', text: 'Keep train, bus and flight tickets, read from the PDF, with reminders before you travel.' },
  excel: { title: 'Excel', text: 'Import and export Excel files, keep tables linked to real Excel files both ways, and use the Excel panel.' },
};

const CACHE = 'onedesk-premium';
const open = { loading: false, premium: true, admin: false, status: null, plan: null, currentEnd: null, error: null };

let state = syncConfigured ? { ...open, premium: false, loading: true } : open;
const subscribers = new Set();
function set(patch) {
  state = { ...state, ...patch };
  subscribers.forEach((fn) => fn());
}
export const getPremiumState = () => state;
export function subscribePremium(fn) {
  subscribers.add(fn);
  return () => subscribers.delete(fn);
}

function cached(userId) {
  try {
    const saved = JSON.parse(localStorage.getItem(CACHE) || 'null');
    return saved?.userId === userId ? saved.value : null;
  } catch {
    return null;
  }
}

/** Asks the cloud again (after a payment, on start, and when Onedesk comes back to the front). */
export async function refreshPremium() {
  if (!syncConfigured) return state;
  const user = getSyncState().user;
  if (!user) {
    set({ ...open, premium: false, loading: false });
    return state;
  }
  const { data, error } = await supabase().rpc('onedesk_my_premium');
  if (error) {
    // The cloud has no premium yet (supabase/schema.sql's premium part not run): everything stays open, as before.
    if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) {
      set({ ...open, loading: false });
      return state;
    }
    // Offline: keep what this device last knew.
    set({ ...(cached(user.id) || { premium: false, admin: false }), loading: false, error: error.message });
    return state;
  }
  const value = {
    premium: !!data?.premium,
    admin: !!data?.admin,
    status: data?.status ?? null,
    plan: data?.plan ?? null,
    currentEnd: data?.current_end ?? null,
  };
  localStorage.setItem(CACHE, JSON.stringify({ userId: user.id, value }));
  set({ ...value, loading: false, error: null });
  return state;
}

/** Calls the premium server function. */
async function call(body) {
  const { data, error } = await supabase().functions.invoke('premium', { body });
  if (error) {
    let message = error.message;
    try {
      message = (await error.context?.json())?.error || message;
    } catch {
      /* keep the plain message */
    }
    throw new Error(message);
  }
  if (data?.error) throw new Error(data.error);
  return data;
}

/** The prices, as the admin set them. */
export async function loadPlans() {
  const { data, error } = await supabase().from('onedesk_plans').select('id, name, amount, currency, active').order('amount');
  if (error) throw new Error(error.message);
  return data;
}

const loadCheckout = () =>
  window.Razorpay
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = 'https://checkout.razorpay.com/v1/checkout.js';
        s.onload = resolve;
        s.onerror = () => reject(new Error("Razorpay's checkout couldn't load. Check the internet connection."));
        document.head.append(s);
      });

/**
 * Opens Razorpay's checkout for a plan. Resolves true once paid and confirmed, false if closed without paying.
 */
export async function buyPremium(planId) {
  const user = getSyncState().user;
  const [started] = await Promise.all([call({ action: 'subscribe', plan: planId }), loadCheckout()]);
  // The last checkout went through after all (UPI can confirm late): Premium is on, nothing more to pay.
  if (started.already) {
    await refreshPremium();
    return true;
  }
  const { subscription_id: subscriptionId, key_id: key } = started;
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key,
      subscription_id: subscriptionId,
      name: 'Onedesk',
      description: `Onedesk Premium, ${planId === 'yearly' ? 'yearly' : 'monthly'}`,
      prefill: { email: user?.email || '' },
      theme: { color: '#2f55d4' },
      handler: async (paid) => {
        try {
          await call({ action: 'verify', ...paid });
          await refreshPremium();
          resolve(true);
        } catch (error) {
          reject(error);
        }
      },
      modal: { ondismiss: () => resolve(false) },
    });
    checkout.on('payment.failed', (e) => reject(new Error(e?.error?.description || 'The payment failed.')));
    checkout.open();
  });
}

/** Stops renewing; premium stays until the paid period ends. */
export async function cancelPremium() {
  await call({ action: 'cancel' });
  return refreshPremium();
}

// ── Admin ──────────────────────────────────────────────────────────────────────

export async function adminAccounts() {
  const { data, error } = await supabase().rpc('onedesk_admin_accounts');
  if (error) throw new Error(error.message);
  return data;
}

export async function adminSetPremium(userId, give, until = null) {
  const { error } = await supabase().rpc('onedesk_admin_set_premium', { target: userId, give, until });
  if (error) throw new Error(error.message);
}

export async function adminSavePlan(id, patch) {
  const { error } = await supabase()
    .from('onedesk_plans')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

// Follow sign-in and sign-out, and look again when Onedesk comes back to the front.
if (syncConfigured) {
  let lastUser;
  subscribeSync(() => {
    const id = getSyncState().user?.id ?? null;
    if (id === lastUser) return;
    lastUser = id;
    const saved = id && cached(id);
    if (saved) set({ ...saved, loading: false });
    refreshPremium();
  });
  if (typeof document !== 'undefined')
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && getSyncState().user && refreshPremium());
}

/** A price in paise as text: 9900 → ₹99. */
export const formatPrice = (amount, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);
