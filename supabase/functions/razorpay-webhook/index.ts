// Razorpay calls this when a subscription changes: paid, renewed, retrying, cancelled or finished. Deployed with
// --no-verify-jwt (Razorpay has no Supabase token); instead every call must carry Razorpay's signature.
import { admin, cors, env, hmacHex, json, razorpay, recordSubscription, sameText, APP, ours } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const expected = await hmacHex(env('RAZORPAY_WEBHOOK_SECRET'), raw);
  if (!sameText(expected, signature)) return json({ error: 'Bad signature.' }, 401);

  const event = JSON.parse(raw);

  // Pay once: an order was paid (also when the app was closed before it could confirm).
  if (event.event === 'order.paid') {
    const order = event?.payload?.order?.entity;
    const payment = event?.payload?.payment?.entity;
    if (!order?.id || order.notes?.kind !== 'once' || !ours(order.notes)) return json({ ignored: `order not from ${APP}` });
    try {
      const db = admin();
      if (payment?.id)
        await db.from('onedesk_payments').upsert({
          id: payment.id,
          user_id: order.notes?.user_id || null,
          email: payment.email || order.notes?.email || null,
          subscription_id: null,
          amount: payment.amount,
          refunded: payment.amount_refunded ?? 0,
          status: payment.status,
          method: payment.method ?? null,
          created_at: new Date((payment.created_at ?? Date.now() / 1000) * 1000).toISOString(),
        });
      const { data: until, error } = await db.rpc('onedesk_order_paid', { p_order: order.id, p_payment: payment?.id ?? null });
      if (error) throw new Error(error.message);
      return json({ ok: true, until });
    } catch (error) {
      return json({ error: (error as Error).message }, 500);
    }
  }

  const sub = event?.payload?.subscription?.entity;
  if (!sub?.id || !String(event.event).startsWith('subscription.')) return json({ ignored: event?.event ?? 'unknown' });
  if (!ours(sub.notes)) return json({ ignored: `subscription not from ${APP}` });
  // Only these change premium; others (created, authenticated, updated) leave it as it is.
  const status = ({
    'subscription.activated': 'active',
    'subscription.charged': 'active',
    'subscription.resumed': 'active',
    'subscription.pending': 'active', // a renewal payment failed and is being retried: keep premium meanwhile
    'subscription.halted': 'ended',
    'subscription.paused': 'ended',
    'subscription.cancelled': 'ended', // with cancel at cycle end, this comes when the paid period is over
    'subscription.completed': 'ended',
  } as Record<string, 'active' | 'ended'>)[event.event];
  if (!status) return json({ ignored: event.event });
  try {
    // Keep each payment that comes with the event (a charge, or a renewal that failed), for the admin.
    const payment = event?.payload?.payment?.entity;
    if (payment?.id) {
      const userId = sub.notes?.user_id || null;
      const { error: payError } = await admin().from('onedesk_payments').upsert({
        id: payment.id,
        user_id: userId,
        email: payment.email || sub.notes?.email || null,
        subscription_id: sub.id,
        amount: payment.amount,
        refunded: payment.amount_refunded ?? 0,
        status: payment.status,
        method: payment.method ?? null,
        created_at: new Date((payment.created_at ?? Date.now() / 1000) * 1000).toISOString(),
      });
      if (payError) console.error('payment not kept', payError.message);
    }
    const recorded = await recordSubscription(sub, status);
    const userId = sub.notes?.user_id;
    if (!recorded && status === 'active' && userId) {
      // Paid, but the account had moved on to a newer checkout (the first looked failed). If that account still has
      // no Premium, this paid one becomes its subscription and the newer, unpaid one is cancelled; otherwise this
      // one is a duplicate and is cancelled (its payment shows in Razorpay to refund).
      const db = admin();
      const { data: row } = await db.from('onedesk_premium').select('*').eq('user_id', userId).maybeSingle();
      const hasPremium = row && ['active', 'cancelling', 'granted'].includes(row.status) && (!row.current_end || new Date(row.current_end) > new Date());
      if (!hasPremium) {
        if (row?.razorpay_subscription_id && row.razorpay_subscription_id !== sub.id)
          await razorpay(`/subscriptions/${row.razorpay_subscription_id}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null);
        await db.from('onedesk_premium').upsert({
          user_id: userId,
          status: 'active',
          plan: sub.notes?.plan ?? row?.plan ?? null,
          razorpay_subscription_id: sub.id,
          current_end: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : null,
          updated_at: new Date().toISOString(),
        });
      } else if (row.razorpay_subscription_id !== sub.id) {
        await razorpay(`/subscriptions/${sub.id}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null);
      }
    }
    return json({ ok: true, status });
  } catch (error) {
    // Razorpay retries when the answer isn't 2xx.
    return json({ error: (error as Error).message }, 500);
  }
});
