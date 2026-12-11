/**
 * The Supabase side of sync: the client, sign-in by emailed code, and the
 * transport the sync engine pulls and pushes through.
 *
 * The project URL and publishable ("anon") key come from .env.local at build time
 * (VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY). Without them the app works exactly
 * as before, on this device only.
 */
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const syncConfigured = Boolean(url && key);

let client = null;
export function supabase() {
  if (!syncConfigured) return null;
  if (!client) {
    client = createClient(url, key, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'daybook-auth' },
    });
  }
  return client;
}

/** Emails a 6-digit sign-in code. Creates the account the first time. */
export async function sendSignInCode(email) {
  const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: true } });
  if (error) throw new Error(error.message);
}

export async function verifySignInCode(email, code) {
  const { data, error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw new Error(error.message);
  return data.session;
}

export async function signOut() {
  await supabase()?.auth.signOut();
}

const COLUMNS = 'kind,id,data,modified_at,deleted,server_updated_at';

export const supabaseTransport = {
  async pull(since, limit) {
    let query = supabase().from('daybook_records').select(COLUMNS).order('server_updated_at', { ascending: true }).limit(limit);
    if (since) query = query.gte('server_updated_at', since);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    return data;
  },
  async push(rows) {
    const { data, error } = await supabase().rpc('daybook_push', { rows });
    if (error) throw new Error(error.message);
    return data || [];
  },
};

/** Calls onChange whenever another device writes, while this one is open. Returns an unsubscribe function. */
export function watchRemoteChanges(userId, onChange) {
  const channel = supabase()
    .channel(`daybook-${userId}`)
    .on('postgres_changes', { event: '*', schema: 'public', table: 'daybook_records', filter: `user_id=eq.${userId}` }, onChange)
    .subscribe();
  return () => supabase().removeChannel(channel);
}
