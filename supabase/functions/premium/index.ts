// Onedesk premium, called by the app (signed in): start a subscription, confirm the payment, or stop renewing.
//   { action: 'subscribe', plan: 'monthly' | 'yearly' } → { subscription_id, key_id }
//   { action: 'verify', razorpay_payment_id, razorpay_subscription_id, razorpay_signature } → { status }
//   { action: 'cancel' } → { status }  (premium stays until the paid period ends)
import { createClient } from 'npm:@supabase/supabase-js@2';
import { admin, cors, env, hmacHex, json, razorpay, recordSubscription, sameText } from '../_shared/razorpay.ts';

const PERIOD = { monthly: { period: 'monthly', count: 120 }, yearly: { period: 'yearly', count: 10 } } as const;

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

    if (body.action === 'subscribe') {
      const id = body.plan as keyof typeof PERIOD;
      if (!PERIOD[id]) return json({ error: 'Choose monthly or yearly.' }, 400);
      if (mine && ['active', 'cancelling', 'granted'].includes(mine.status) && (!mine.current_end || new Date(mine.current_end) > new Date()))
        return json({ error: 'This account already has premium.' }, 409);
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

      // A Razorpay plan per price: when the admin changes the price, the next subscription gets a new plan.
      let planId = plan.razorpay_plan_id;
      if (!planId || plan.razorpay_plan_amount !== plan.amount) {
        const made = await razorpay('/plans', {
          period: PERIOD[id].period,
          interval: 1,
          item: { name: `Onedesk Premium (${plan.name})`, amount: plan.amount, currency: plan.currency },
        });
        planId = made.id;
        await db.from('onedesk_plans').update({ razorpay_plan_id: planId, razorpay_plan_amount: plan.amount }).eq('id', id);
      }
      const sub = await razorpay('/subscriptions', {
        plan_id: planId,
        total_count: PERIOD[id].count,
        customer_notify: 1,
        notes: { user_id: user.id, plan: id, email: user.email ?? '' },
      });
      const { error } = await db.from('onedesk_premium').upsert({
        user_id: user.id,
        status: 'pending',
        plan: id,
        razorpay_subscription_id: sub.id,
        current_end: null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw new Error(error.message);
      return json({ subscription_id: sub.id, key_id: env('RAZORPAY_KEY_ID') });
    }

    if (body.action === 'verify') {
      const { razorpay_payment_id: payment, razorpay_subscription_id: subId, razorpay_signature: signature } = body;
      if (!payment || !subId || !signature || mine?.razorpay_subscription_id !== subId) return json({ error: 'This payment is not for this account.' }, 400);
      const expected = await hmacHex(env('RAZORPAY_KEY_SECRET'), `${payment}|${subId}`);
      if (!sameText(expected, String(signature))) return json({ error: 'The payment could not be confirmed.' }, 400);
      const sub = await razorpay(`/subscriptions/${subId}`);
      // Paid: premium starts now, even if Razorpay hasn't set the period end yet (the webhook fills it in).
      const status = await recordSubscription(sub, 'active', user.id);
      return json({ status });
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
