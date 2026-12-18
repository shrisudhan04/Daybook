// The prices on sale and the free trial, for the public Pricing page. Open to anyone (deployed with
// --no-verify-jwt): it only tells what the app's upgrade pop-up shows anyway.
import { admin, cors, json } from '../_shared/razorpay.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, OPTIONS' } });
  try {
    const db = admin();
    const [{ data: plans, error }, { data: settings }] = await Promise.all([
      db.from('onedesk_plans').select('id, name, amount, currency').eq('active', true).order('amount'),
      db.from('onedesk_settings').select('trial_days').maybeSingle(),
    ]);
    if (error) throw new Error(error.message);
    return new Response(JSON.stringify({ plans, trial_days: settings?.trial_days ?? 0 }), {
      headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=300' },
    });
  } catch (error) {
    return json({ error: (error as Error).message }, 500);
  }
});
