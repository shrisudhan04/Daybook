// Onedesk premium, called by the app (signed in): start a subscription, confirm the payment, or stop renewing.
//   { action: 'subscribe', plan: 'monthly' | 'yearly', coupon?: 'CODE' } → { subscription_id, key_id, amount }
//   { action: 'verify', razorpay_payment_id, razorpay_subscription_id, razorpay_signature } → { status }
//   { action: 'cancel' } → { status }  (premium stays until the paid period ends)
//   { action: 'order', plan, coupon? } → { order_id, key_id, amount, currency }  (pay once: a month or a year, no renewal)
//   { action: 'verify_order', razorpay_order_id, razorpay_payment_id, razorpay_signature } → { until }
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, cors, env, hmacHex, json, razorpay, recordSubscription, sameText, APP } from '../_shared/razorpay.ts';

const PERIOD = { monthly: { period: 'monthly', count: 120 }, yearly: { period: 'yearly', count: 10 } } as const;

/** A percent coupon's code and the price after it, or an error message. */
async function priceWithCoupon(db: ReturnType<typeof admin>, userId: string, planId: string, base: number, given: unknown) {
  if (!given) return { amount: base, coupon: null as string | null };
  const code = String(given).trim().toUpperCase();
  const { data: c } = await db.from('onedesk_coupons').select('*').eq('code', code).maybeSingle();
  const { data: usedBefore } = await db.from('onedesk_coupon_uses').select('code').eq('code', code).eq('user_id', userId).maybeSingle();
  const problem = !c || !c.active
    ? "This code doesn't exist."
    : c.kind !== 'percent'
      ? 'This code gives free months: apply it without paying.'
      : c.expires_at && new Date(c.expires_at) < new Date()
        ? 'This code has expired.'
        : c.max_uses !== null && c.used >= c.max_uses
          ? 'This code has been used up.'
          : usedBefore
            ? 'You have already used this code.'
            : !c.plans.includes(planId)
              ? `This code isn't for the ${planId} plan.`
              : null;
  if (problem) return { error: problem };
  return { amount: Math.max(100, Math.round((base * (100 - c.value)) / 100)), coupon: code };
}

const premiumLeft = (mine: Record<string, any> | null, statuses: string[]) =>
  !!mine && statuses.includes(mine.status) && (!mine.current_end || new Date(mine.current_end) > new Date());

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    // Who is asking: the app sends the signed-in person's token.
    const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'), {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    });
    const { data: who } = await asUser.auth.getUser();
    const user = who?.user;
    if (!user) return json({ error: 'Sign in first.' }, 401);
    const body = await req.json();
    const db = admin();
    const { data: mine } = await db.from('onedesk_premium').select('*').eq('user_id', user.id).maybeSingle();
    const { data: settings } = await db.from('onedesk_settings').select('payment_modes').maybeSingle();
    const modes: string[] = settings?.payment_modes ?? ['once', 'subscription'];

    if (body.action === 'subscribe') {
      const id = body.plan as keyof typeof PERIOD;
      if (!PERIOD[id]) return json({ error: 'Choose monthly or yearly.' }, 400);
      if (!modes.includes('subscription')) return json({ error: 'Subscriptions are not offered right now: choose Pay once.' }, 400);
      if (premiumLeft(mine, ['active', 'cancelling', 'granted']))
        return json({ error: 'This account already has premium.' }, 409);
      if (premiumLeft(mine, ['paid']))
        return json({ error: `You have Premium until ${new Date(mine!.current_end).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}. Choose Pay once to add more time, or subscribe after it ends.` }, 409);
      // A checkout that looked failed may still have been paid (UPI often confirms late). Settle the last unfinished
      // subscription first: use it if it was paid, cancel it if not, so one account never ends up with two.
      if (mine?.status === 'pending' && mine.razorpay_subscription_id) {
        const old = await razorpay(`/subscriptions/${mine.razorpay_subscription_id}`).catch(() => null);
        if (old && (old.status === 'active' || (old.status === 'authenticated' && old.paid_count > 0))) {
          await recordSubscription(old, 'active', user.id);
          return json({ already: true });
        }
        if (old && ['created', 'authenticated', 'pending'].includes(old.status))
          await razorpay(`/subscriptions/${old.id}/cancel`, { cancel_at_cycle_end: 0 }).catch(() => null);
      }
      const { data: plan, error: planError } = await db.from('onedesk_plans').select('*').eq('id', id).single();
      if (planError) throw new Error(planError.message);
      if (!plan?.active) return json({ error: 'This plan is not offered right now.' }, 400);

      // A discount coupon lowers the price for as long as the subscription lasts.
      const priced = await priceWithCoupon(db, user.id, id, plan.amount, body.coupon);
      if ('error' in priced) return json({ error: priced.error }, 400);
      const { amount, coupon } = priced;

      // One Razorpay plan per period and price, made the first time it is needed.
      const { data: known } = await db.from('onedesk_rzp_plans').select('plan_id').eq('period', id).eq('amount', amount).maybeSingle();
      let planId = known?.plan_id;
      if (!planId) {
        const made = await razorpay('/plans', {
          period: PERIOD[id].period,
          interval: 1,
          item: { name: `Onedesk Premium (${plan.name})`, amount, currency: plan.currency },
        });
        planId = made.id;
        await db.from('onedesk_rzp_plans').upsert({ period: id, amount, plan_id: planId });
      }
      const sub = await razorpay('/subscriptions', {
        plan_id: planId,
        total_count: PERIOD[id].count,
        customer_notify: 1,
        notes: { app: APP, user_id: user.id, plan: id, email: user.email ?? '', coupon: coupon ?? '' },
      });
      const { error } = await db.from('onedesk_premium').upsert({
        user_id: user.id,
        status: 'pending',
        plan: id,
        razorpay_subscription_id: sub.id,
        current_end: null,
        coupon,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return json({ subscription_id: sub.id, key_id: env('RAZORPAY_KEY_ID'), amount });
    }

    if (body.action === 'verify') {
      const { razorpay_payment_id: payment, razorpay_subscription_id: subId, razorpay_signature: signature } = body;
      if (!payment || !subId || !signature || mine?.razorpay_subscription_id !== subId) return json({ error: 'This payment is not for this account.' }, 400);
      const expected = await hmacHex(env('RAZORPAY_KEY_SECRET'), `${payment}|${subId}`);
      if (!sameText(expected, String(signature))) return json({ error: 'The payment could not be confirmed.' }, 400);
      const sub = await razorpay(`/subscriptions/${subId}`);
      // Paid: premium starts now, even if Razorpay hasn't set the period end yet (the webhook fills it in).
      const status = await recordSubscription(sub, 'active', user.id);
      // A discount coupon counts as used once its subscription is paid.
      if (status && mine?.coupon) {
        const { error: useError } = await db.from('onedesk_coupon_uses').insert({ code: mine.coupon, user_id: user.id });
        if (!useError) {
          const { data: c } = await db.from('onedesk_coupons').select('used').eq('code', mine.coupon).maybeSingle();
          if (c) await db.from('onedesk_coupons').update({ used: c.used + 1 }).eq('code', mine.coupon);
        }
      }
      return json({ status });
    }

    if (body.action === 'order') {
      const id = body.plan as keyof typeof PERIOD;
      if (!PERIOD[id]) return json({ error: 'Choose monthly or yearly.' }, 400);
      if (!modes.includes('once')) return json({ error: 'Paying once is not offered right now.' }, 400);
      if (premiumLeft(mine, ['active'])) return json({ error: 'This account already pays for Premium with a subscription.' }, 409);
      if (mine?.status === 'granted' && !mine.current_end) return json({ error: 'This account already has Premium for good.' }, 409);
      const { data: plan, error: planError } = await db.from('onedesk_plans').select('*').eq('id', id).single();
      if (planError) throw new Error(planError.message);
      if (!plan?.active) return json({ error: 'This plan is not offered right now.' }, 400);
      const priced = await priceWithCoupon(db, user.id, id, plan.amount, body.coupon);
      if ('error' in priced) return json({ error: priced.error }, 400);
      const order = await razorpay('/orders', {
        amount: priced.amount,
        currency: plan.currency,
        receipt: `od-${user.id.slice(0, 8)}-${Date.now()}`,
        notes: { app: APP, user_id: user.id, plan: id, email: user.email ?? '', coupon: priced.coupon ?? '', kind: 'once' },
      });
      const { error } = await db.from('onedesk_orders').insert({ id: order.id, user_id: user.id, plan: id, amount: priced.amount, coupon: priced.coupon });
      if (error) throw new Error(error.message);
      return json({ order_id: order.id, key_id: env('RAZORPAY_KEY_ID'), amount: priced.amount, currency: plan.currency });
    }

    if (body.action === 'verify_order') {
      const { razorpay_order_id: orderId, razorpay_payment_id: payment, razorpay_signature: signature } = body;
      const { data: order } = await db.from('onedesk_orders').select('*').eq('id', orderId ?? '').maybeSingle();
      if (!payment || !signature || !order || order.user_id !== user.id) return json({ error: 'This payment is not for this account.' }, 400);
      const expected = await hmacHex(env('RAZORPAY_KEY_SECRET'), `${orderId}|${payment}`);
      if (!sameText(expected, String(signature))) return json({ error: 'The payment could not be confirmed.' }, 400);
      // Keep the payment for the admin, then turn Premium on (once per order, even if the webhook got there first).
      const p = await razorpay(`/payments/${payment}`).catch(() => null);
      if (p)
        await db.from('onedesk_payments').upsert({
          id: p.id,
          user_id: user.id,
          email: p.email || user.email || null,
          subscription_id: null,
          amount: p.amount,
          refunded: p.amount_refunded ?? 0,
          status: p.status,
          method: p.method ?? null,
          created_at: new Date(p.created_at * 1000).toISOString(),
        });
      const { data: until, error } = await db.rpc('onedesk_order_paid', { p_order: orderId, p_payment: payment });
      if (error) throw new Error(error.message);
      return json({ until });
    }

    if (body.action === 'cancel') {
      if (!mine?.razorpay_subscription_id || mine.status !== 'active') return json({ error: 'There is no subscription to stop.' }, 400);
      const sub = await razorpay(`/subscriptions/${mine.razorpay_subscription_id}/cancel`, { cancel_at_cycle_end: 1 });
      await db
        .from('onedesk_premium')
        .update({
          status: 'cancelling',
          current_end: sub.current_end ? new Date(sub.current_end * 1000).toISOString() : mine.current_end,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id);
      return json({ status: 'cancelling' });
    }

    return json({ error: 'Unknown action.' }, 400);
  } catch (error) {
    return json({ error: (error as Error).message }, 500);
  }
});
