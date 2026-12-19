// Shared by the premium and razorpay-webhook functions: Razorpay's API, signatures, and the service client.
// Secrets (set with `supabase secrets set`, never in the app): RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET,
// RAZORPAY_WEBHOOK_SECRET. SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are given to every function by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

/**
 * The app these functions belong to. One Razorpay account takes payments for more than one app, and every webhook
 * gets every app's events, so each payment carries its app in its notes. Payments from before this have none:
 * they are Onedesk's.
 */
export const APP = 'onedesk';
export const ours = (notes?: Record<string, string> | null) => (notes?.app ? notes.app === APP : APP === 'onedesk');

export const env = (name: string) => {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`The ${name} secret is not set on the Supabase project.`);
  return value;
};

/** A client with the service key: it can write the premium table, which devices can only read. */
export const admin = () => createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

/** Calls Razorpay's REST API with the key pair. */
export async function razorpay(path: string, body?: unknown) {
  const auth = btoa(`${env('RAZORPAY_KEY_ID')}:${env('RAZORPAY_KEY_SECRET')}`);
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data?.error?.description || `Razorpay answered ${response.status}`);
  return data;
}

/** HMAC-SHA256 of `message` with `secret`, as hex: how Razorpay signs payments and webhooks. */
export async function hmacHex(secret: string, message: string) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings in constant time. */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Writes a Razorpay subscription's state to the premium table: 'active' (paid, or a renewal being retried) or 'ended'. */
export async function recordSubscription(
  sub: { id: string; current_end?: number | null; notes?: Record<string, string> },
  status: 'active' | 'ended',
  userId?: string,
) {
  const row: Record<string, unknown> = { status, razorpay_subscription_id: sub.id, updated_at: new Date().toISOString() };
  if (sub.current_end) row.current_end = new Date(sub.current_end * 1000).toISOString();
  if (status === 'ended') row.current_end = new Date().toISOString();
  const db = admin();
  const who = userId || sub.notes?.user_id;
  const { data, error } = who
    ? await db.from('onedesk_premium').update(row).eq('user_id', who).eq('razorpay_subscription_id', sub.id).select('user_id')
    : await db.from('onedesk_premium').update(row).eq('razorpay_subscription_id', sub.id).select('user_id');
  if (error) throw new Error(error.message);
  return data?.length ? status : null; // null: no account follows this subscription
}

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
