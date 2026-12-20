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
import { platform } from '../platform/alerts';

/** What premium unlocks, for the locked pages and the upgrade pop-up. */
export const PREMIUM_FEATURES = {
  meetings: { title: 'Meetings', text: 'Plan meetings with questions, run them in Meeting mode with a timer, keep the minutes and follow up.' },
  tickets: { title: 'Tickets', text: 'Keep train, bus and flight tickets, read from the PDF, with reminders before you travel.' },
  excel: { title: 'Excel', text: 'Import and export Excel files, keep tables linked to real Excel files both ways, and use the Excel panel.' },
};

/** What every account has, Premium or not: for the "Free and Premium" list. */
export const FREE_FEATURES = [
  { key: 'tasks', title: 'Tasks', text: 'Type a task in one line; the day, time and priority are read from it.' },
  { key: 'calendar', title: 'Calendar', text: 'Month, week and day views; drag a task to another day.' },
  { key: 'notes', title: 'Notes', text: 'Headings, checklists and pictures, pinned and tagged.' },
  { key: 'modules', title: 'Modules', text: 'Excel-like tables with formulas, and Documents for your files.' },
  { key: 'passwords', title: 'Passwords', text: 'A locked vault for your logins.' },
  { key: 'reminders', title: 'Reminders', text: 'Reminders and alarms that ring in time.' },
  { key: 'dashboard', title: 'Dashboard', text: 'Your day at a glance.' },
  { key: 'sync', title: 'Every device', text: 'Computer, phone and browser, kept in step.' },
];

const CACHE = 'onedesk-premium';
/** The features that need Premium until the admin changes it (Admin › Offers). */
export const DEFAULT_LOCKED = ['meetings', 'tickets', 'excel'];
const open = { loading: false, premium: true, admin: false, status: null, plan: null, currentEnd: null, locked: [], lockedButtons: [], paymentModes: ['once', 'subscription'], reminderDays: 0, autopayDays: 0, renewAmount: null, blocked: false, error: null };

let state = syncConfigured ? { ...open, premium: false, loading: true, locked: DEFAULT_LOCKED } : open;
const subscribers = new Set();
function set(patch) {
  state = { ...state, ...patch };
  subscribers.forEach((fn) => fn());
}
export const getPremiumState = () => state;
/** True when this account can use a feature: Premium, or the feature isn't one that needs it. */
export const isUnlocked = (feature, st = state) => st.premium || !(st.locked || []).includes(feature);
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
    set({ ...open, premium: false, loading: false, locked: DEFAULT_LOCKED });
    return state;
  }
  const { data, error } = await supabase().rpc('onedesk_my_premium');
  touchDevice();
  if (error) {
    // The cloud has no premium yet (supabase/schema.sql's premium part not run): everything stays open, as before.
    if (error.code === 'PGRST202' || /could not find the function/i.test(error.message || '')) {
      set({ ...open, loading: false });
      return state;
    }
    // Offline: keep what this device last knew.
    set({ ...(cached(user.id) || { premium: false, admin: false, locked: DEFAULT_LOCKED }), loading: false, error: error.message });
    return state;
  }
  const value = {
    premium: !!data?.premium,
    admin: !!data?.admin,
    status: data?.status ?? null,
    plan: data?.plan ?? null,
    currentEnd: data?.current_end ?? null,
    locked: Array.isArray(data?.locked) ? data.locked : DEFAULT_LOCKED,
    lockedButtons: Array.isArray(data?.locked_buttons) ? data.locked_buttons : [],
    reminderDays: Number.isFinite(data?.reminder_days) ? data.reminder_days : 7,
    autopayDays: Number.isFinite(data?.autopay_days) ? data.autopay_days : 3,
    renewAmount: data?.renew_amount ?? null,
    paymentModes: Array.isArray(data?.payment_modes) && data.payment_modes.length ? data.payment_modes : ['once', 'subscription'],
    blocked: !!data?.blocked,
  };
  localStorage.setItem(CACHE, JSON.stringify({ userId: user.id, value }));
  set({ ...value, loading: false, error: null });
  return state;
}

// Which kinds of device this account uses (web, Windows, Android, Excel panel), for the admin; once per start.
let touched = false;
let devicePlatform = ['web', 'electron', 'android', 'ios'].includes(platform) ? platform : 'web';
/** The Excel panel calls this, so it shows as its own device. */
export const setDevicePlatform = (name) => {
  devicePlatform = name;
};
function touchDevice() {
  if (touched) return;
  touched = true;
  const version = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '';
  Promise.resolve()
    .then(() => supabase().rpc('onedesk_touch_device', { p_platform: devicePlatform, p_version: version }))
    .catch(() => {});
}

/** Calls a server function (premium or admin). */
async function call(body, name = 'premium') {
  const { data, error } = await supabase().functions.invoke(name, { body });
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
export async function buyPremium(planId, coupon = null) {
  const user = getSyncState().user;
  const [started] = await Promise.all([call({ action: 'subscribe', plan: planId, coupon }), loadCheckout()]);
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
      // In the Android app: show the UPI apps (GPay, PhonePe, Paytm…); android/…/PaymentLinks.java opens them.
      ...(platform === 'android' ? { webview_intent: true } : {}),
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

/**
 * Pay once: a month or a year of Premium with one ordinary payment, no renewal. Paying again adds the time on.
 * Resolves true when paid, false when the checkout was closed.
 */
export async function buyOnce(planId, coupon = null) {
  const user = getSyncState().user;
  const [order] = await Promise.all([call({ action: 'order', plan: planId, coupon }), loadCheckout()]);
  return new Promise((resolve, reject) => {
    const checkout = new window.Razorpay({
      key: order.key_id,
      order_id: order.order_id,
      amount: order.amount,
      currency: order.currency,
      name: 'Onedesk',
      description: `Onedesk Premium for a ${planId === 'yearly' ? 'year' : 'month'}, paid once`,
      prefill: { email: user?.email || '' },
      theme: { color: '#2f55d4' },
      // In the Android app: show the UPI apps (GPay, PhonePe, Paytm…); android/…/PaymentLinks.java opens them.
      ...(platform === 'android' ? { webview_intent: true } : {}),
      handler: async (paid) => {
        try {
          await call({ action: 'verify_order', ...paid });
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

// ── Coupons and announcements ──────────────────────────────────────────────────

const rpc = async (name, args) => {
  const { data, error } = await supabase().rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

/** What a coupon gives: { code, kind: 'percent' | 'months', value, plans }, or throws why not. */
export const checkCoupon = (code) => rpc('onedesk_check_coupon', { p_code: code.trim() });

/** A free-months coupon: turns Premium on. */
export async function redeemCoupon(code) {
  const result = await rpc('onedesk_redeem_coupon', { p_code: code.trim() });
  await refreshPremium();
  return result;
}

/** A price after a percent coupon, as the server works it out. */
export const discounted = (amount, percent) => Math.max(100, Math.round((amount * (100 - percent)) / 100));

/** The announcements for this account (the admin writes them). */
export async function loadAnnouncements() {
  if (!syncConfigured || !getSyncState().user) return [];
  const { data, error } = await supabase().rpc('onedesk_my_announcements');
  return error ? [] : data || [];
}

// ── Admin ──────────────────────────────────────────────────────────────────────

export const adminSummary = () => rpc('onedesk_admin_summary');
export const adminAccount = (userId) => rpc('onedesk_admin_account', { target: userId });
export const adminSettings = () => rpc('onedesk_admin_settings');
export const adminActivity = () => rpc('onedesk_admin_activity');
export const adminSaveSettings = (trialDays, premiumFeatures) =>
  rpc('onedesk_admin_save_settings', { p_trial_days: trialDays, p_premium_features: premiumFeatures });
export const adminSaveCoupon = (c) =>
  rpc('onedesk_admin_save_coupon', {
    p_code: c.code,
    p_kind: c.kind,
    p_value: c.value,
    p_plans: c.plans,
    p_max_uses: c.max_uses ?? null,
    p_expires_at: c.expires_at ?? null,
    p_active: c.active,
  });
/** Lock or unlock one button ("page::label"); returns every locked button. */
export async function adminLockButton(key, lock) {
  const list = await rpc('onedesk_admin_lock_button', { p_button: key, p_lock: lock });
  set({ lockedButtons: list || [] });
  return list || [];
}
/** How many days before Premium ends, and before an AutoPay renewal, accounts are reminded (0: never). */
export async function adminReminderDays(reminderDays, autopayDays) {
  await rpc('onedesk_admin_reminder_days', { p_reminder_days: reminderDays, p_autopay_days: autopayDays });
  set({ reminderDays, autopayDays });
}

/** Which ways to pay are offered: 'once', 'subscription' or both. */
export async function adminPaymentModes(modes) {
  await rpc('onedesk_admin_payment_modes', { p_modes: modes });
  set({ paymentModes: modes });
}
export const adminDeleteCoupon = (code) => rpc('onedesk_admin_delete_coupon', { p_code: code });
export const adminSaveAnnouncement = (a) =>
  rpc('onedesk_admin_save_announcement', { p_id: a.id ?? null, p_message: a.message, p_link: a.link || '', p_audience: a.audience, p_active: a.active });
export const adminDeleteAnnouncement = (id) => rpc('onedesk_admin_delete_announcement', { p_id: id });
/** Razorpay and account actions: payments, refund, cancel_subscription, block, unblock, delete_account. */
export const adminAction = (action, body = {}) => call({ action, ...body }, 'admin');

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
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && getSyncState().user && refreshPremium());
    // While open, look again every few minutes: a block or a change the admin makes shows without a restart.
    setInterval(() => document.visibilityState === 'visible' && getSyncState().user && refreshPremium(), 5 * 60 * 1000);
  }
}

/** A price in paise as text: 9900 → ₹99. */
export const formatPrice = (amount, currency = 'INR') =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency, maximumFractionDigits: amount % 100 ? 2 : 0 }).format(amount / 100);
