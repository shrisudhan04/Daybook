// Razorpay calls this when a subscription changes: paid, renewed, retrying, cancelled or finished. Deployed with
// --no-verify-jwt (Razorpay has no Supabase token); instead every call must carry Razorpay's signature.
import { cors, env, hmacHex, json, recordSubscription, sameText } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const raw = await req.text();
  const signature = req.headers.get('x-razorpay-signature') ?? '';
  const expected = await hmacHex(env('RAZORPAY_WEBHOOK_SECRET'), raw);
  if (!sameText(expected, signature)) return json({ error: 'Bad signature.' }, 401);

  const event = JSON.parse(raw);
  const sub = event?.payload?.subscription?.entity;
  if (!sub?.id || !String(event.event).startsWith('subscription.')) return json({ ignored: event?.event ?? 'unknown' });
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
    await recordSubscription(sub, status);
    return json({ ok: true, status });
  } catch (error) {
    // Razorpay retries when the answer isn't 2xx.
    return json({ error: (error as Error).message }, 500);
  }
});
