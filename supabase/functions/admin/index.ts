// Onedesk admin actions that need Razorpay or Supabase's own account controls. Only the super admin may call it.
//   { action: 'payments', user_id }                     → fetches the account's payments from Razorpay into onedesk_payments
//   { action: 'payments_all' }                          → the same for every Onedesk subscription Razorpay has
//   { action: 'refund', payment_id, amount?, reason }   → refunds a payment (all of it, or `amount` paise)
//   { action: 'cancel_subscription', user_id, now }     → cancels the account's subscription, now or at the period end
//   { action: 'block', user_id, reason } / { action: 'unblock', user_id }
//   { action: 'delete_account', user_id }               → cancels any subscription, deletes the files and the account
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, cors, env, json, razorpay, ours } from '../_shared/razorpay.ts';

const BUCKET = 'onedesk-files';

async function log(action: string, email: string | null, details: unknown) {
  await admin().from('onedesk_admin_log').insert({ action, target_email: email, details });
}

/** Every file under a folder of the files bucket, however deep. */
async function filesUnder(folder: string): Promise<string[]> {
  const db = admin();
  const out: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await db.storage.from(BUCKET).list(folder, { limit: 1000, offset });
    if (error) throw new Error(error.message);
    for (const item of data ?? []) {
      const path = `${folder}/${item.name}`;
      if (item.id) out.push(path);
      else out.push(...(await filesUnder(path))); // a folder
    }
    if (!data || data.length < 1000) return out;
  }
}

/** Razorpay's payment, as a row of onedesk_payments. */
const paymentRow = (p: Record<string, any>, userId: string, email: string | null, subscriptionId: string | null) => ({
  id: p.id,
  user_id: userId,
  email: p.email || email,
  subscription_id: subscriptionId,
  amount: p.amount,
  refunded: p.amount_refunded ?? 0,
  status: p.status,
  method: p.method ?? null,
  created_at: new Date(p.created_at * 1000).toISOString(),
});

/** Every subscription in Razorpay that Onedesk made (its notes carry the account), page by page. */
async function allSubscriptions() {
  const out: Record<string, any>[] = [];
  for (let skip = 0; ; skip += 100) {
    const page = await razorpay(`/subscriptions?count=100&skip=${skip}`);
    out.push(...(page.items ?? []).filter((s: any) => s.notes?.user_id && ours(s.notes)));
    if (!page.items || page.items.length < 100) return out;
  }
}

/** Keeps each paid or failed payment of a subscription; returns how many. */
async function keepPayments(sub: string, userId: string | null, email: string | null) {
  const db = admin();
  let found = 0;
  // A deleted account's payments stay, without the account.
  const owner = userId && (await db.auth.admin.getUserById(userId)).data?.user ? userId : null;
  const invoices = await razorpay(`/invoices?subscription_id=${sub}&count=100`).catch(() => ({ items: [] }));
  for (const inv of invoices.items ?? []) {
    if (!inv.payment_id) continue;
    const p = await razorpay(`/payments/${inv.payment_id}`).catch(() => null);
    if (!p) continue;
    await db.from('onedesk_payments').upsert({ ...paymentRow(p, owner as string, email, sub), user_id: owner });
    found++;
  }
  return found;
}

/** Keeps the payments of Onedesk's one-time orders (all, or one account's); returns how many. */
async function keepOrderPayments(userId?: string) {
  const db = admin();
  let query = db.from('onedesk_orders').select('id, user_id');
  if (userId) query = query.eq('user_id', userId);
  const { data: orders } = await query;
  let found = 0;
  for (const o of orders ?? []) {
    const list = await razorpay(`/orders/${o.id}/payments`).catch(() => ({ items: [] }));
    for (const p of list.items ?? []) {
      await db.from('onedesk_payments').upsert({ ...paymentRow(p, o.user_id, null, null), user_id: o.user_id });
      // A paid order the app never confirmed (closed too soon, webhook missed): turn its Premium on now.
      if (p.status === 'captured') await db.rpc('onedesk_order_paid', { p_order: o.id, p_payment: p.id });
      found++;
    }
  }
  return found;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: who } = await asUser.auth.getUser();
    if (!who?.user) return json({ error: 'Sign in first.' }, 401);
    const { data: isAdmin } = await asUser.rpc('onedesk_is_admin');
    if (isAdmin !== true) return json({ error: 'Only the admin can do this.' }, 403);

    const body = await req.json();
    const db = admin();
    const target: string | undefined = body.user_id;
    const account = target ? (await db.auth.admin.getUserById(target)).data?.user : null;
    if (target && !account) return json({ error: 'There is no such account.' }, 404);
    const email = account?.email ?? null;
    const premium = target ? (await db.from('onedesk_premium').select('*').eq('user_id', target).maybeSingle()).data : null;

    if (body.action === 'payments') {
      // The subscriptions this account has had: the current one and any its payments came from.
      const { data: known } = await db.from('onedesk_payments').select('subscription_id').eq('user_id', target);
      const theirs = (await allSubscriptions()).filter((s) => s.notes.user_id === target).map((s) => s.id);
      const subs = new Set([premium?.razorpay_subscription_id, ...(known ?? []).map((k) => k.subscription_id), ...theirs].filter(Boolean));
      let found = 0;
      for (const sub of subs) found += await keepPayments(sub as string, target!, email);
      found += await keepOrderPayments(target);
      return json({ found });
    }

    if (body.action === 'payments_all') {
      const subs = await allSubscriptions();
      let found = 0;
      for (const sub of subs) found += await keepPayments(sub.id, sub.notes.user_id, sub.notes.email || null);
      found += await keepOrderPayments();
      await log('Payments fetched', null, { subscriptions: subs.length, found });
      return json({ found, subscriptions: subs.length });
    }

    if (body.action === 'refund') {
      const { data: row } = await db.from('onedesk_payments').select('*').eq('id', body.payment_id).maybeSingle();
      if (!row) return json({ error: 'There is no such payment.' }, 404);
      const left = row.amount - row.refunded;
      const amount = body.amount ? Math.round(Number(body.amount)) : left;
      if (!(amount > 0 && amount <= left)) return json({ error: 'Nothing left to refund on this payment.' }, 400);
      await razorpay(`/payments/${row.id}/refund`, { amount, notes: { reason: String(body.reason || '').slice(0, 200) } });
      const p = await razorpay(`/payments/${row.id}`);
      await db.from('onedesk_payments').update({ refunded: p.amount_refunded ?? row.refunded + amount, status: p.status }).eq('id', row.id);
      await log('Refund', row.email, { payment: row.id, amount, reason: body.reason || null });
      return json({ refunded: amount });
    }

    if (body.action === 'cancel_subscription') {
      const sub = premium?.razorpay_subscription_id;
      if (!sub || !['active', 'cancelling', 'pending'].includes(premium.status)) return json({ error: 'This account has no subscription to cancel.' }, 400);
      const now = !!body.now;
      const result = await razorpay(`/subscriptions/${sub}/cancel`, { cancel_at_cycle_end: now ? 0 : 1 });
      await db
        .from('onedesk_premium')
        .update(
          now
            ? { status: 'ended', current_end: new Date().toISOString(), updated_at: new Date().toISOString() }
            : {
                status: 'cancelling',
                current_end: result.current_end ? new Date(result.current_end * 1000).toISOString() : premium.current_end,
                updated_at: new Date().toISOString(),
              },
        )
        .eq('user_id', target);
      await log(now ? 'Subscription cancelled now' : 'Subscription set to end', email, { subscription: sub });
      return json({ ok: true });
    }

    if (body.action === 'block' || body.action === 'unblock') {
      if (target === who.user.id) return json({ error: "You can't block your own account." }, 400);
      const { error } = await db.auth.admin.updateUserById(target!, { ban_duration: body.action === 'block' ? '876000h' : 'none' });
      if (error) throw new Error(error.message);
      // Sign them out everywhere now (their open sessions can't be renewed); the database also stops serving them.
      if (body.action === 'block') {
        const { error: outError } = await db.rpc('onedesk_end_sessions', { target });
        if (outError) throw new Error(outError.message);
      }
      await log(body.action === 'block' ? 'Account blocked' : 'Account unblocked', email, body.reason ? { reason: body.reason } : null);
      return json({ ok: true });
    }

    if (body.action === 'delete_account') {
      if (target === who.user.id) return json({ error: "You can't delete your own account here." }, 400);
      if (premium?.razorpay_subscription_id && ['active', 'cancelling', 'pending'].includes(premium.status))
        await razorpay(`/subscriptions/${premium.razorpay_subscription_id}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null);
      const files = await filesUnder(target!);
      for (let i = 0; i < files.length; i += 100) {
        const { error } = await db.storage.from(BUCKET).remove(files.slice(i, i + 100));
        if (error) throw new Error(error.message);
      }
      await log('Account deleted', email, { files: files.length });
      const { error } = await db.auth.admin.deleteUser(target!);
      if (error) throw new Error(error.message);
      return json({ ok: true, files: files.length });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (error) {
    return json({ error: (error as Error).message }, 500);
  }
});
