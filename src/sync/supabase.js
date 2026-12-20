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

/** Signs in with a password. Accounts made with a code have none until one is set (Settings, or Forgot password). */
export async function signInWithPassword(email, password) {
  const { data, error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
  if (error) throw new Error(error.message);
  return data.session;
}

/** Emails a code; `create` false only works for an email that already has an account. */
export async function sendCode(email, create = true) {
  const { error } = await supabase().auth.signInWithOtp({ email: email.trim(), options: { shouldCreateUser: create } });
  if (error) throw new Error(error.message);
}

/**
 * Signs in with the emailed code and, when one is given, saves the new password straight after: how a new account
 * gets its password and how a forgotten one is replaced (Onedesk takes no links from the email, so the code proves it).
 */
export async function verifyCodeAndSetPassword(email, code, password) {
  const session = await verifySignInCode(email, code);
  if (password) await setPassword(password);
  return session;
}

/** Sets or changes the signed-in account's password. */
export async function setPassword(password) {
  const { error } = await supabase().auth.updateUser({ password });
  if (error) throw new Error(error.message);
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

/**
 * The private file store for Documents (the onedesk-files bucket, supabase/schema.sql). Each account has its own
 * folder, named by its user id; the bucket's rules let nobody else read or write it.
 */
const BUCKET = 'onedesk-files';
async function ownFolder() {
  const { data } = await supabase().auth.getSession();
  const id = data.session?.user?.id;
  if (!id) throw new Error('Sign in to sync to keep files in the cloud.');
  return id;
}
export const supabaseFiles = {
  async upload(path, blob) {
    const folder = await ownFolder();
    const { error } = await supabase().storage.from(BUCKET).upload(`${folder}/${path}`, blob, { upsert: true, contentType: blob.type || 'application/octet-stream' });
    if (error) throw new Error(error.message);
  },
  /** The file, or null when the cloud doesn't have it. */
  async download(path) {
    const folder = await ownFolder();
    const { data, error } = await supabase().storage.from(BUCKET).download(`${folder}/${path}`);
    if (error) {
      if (/not.?found|404|object not found/i.test(`${error.message} ${error.statusCode || ''}`)) return null;
      throw new Error(error.message || 'The file could not be fetched from the cloud.');
    }
    return data;
  },
  /** Removes every version of a document's file. */
  async removeAll(id) {
    const folder = await ownFolder();
    const { data, error } = await supabase().storage.from(BUCKET).list(`${folder}/${id}`);
    if (error) throw new Error(error.message);
    if (data?.length) await supabase().storage.from(BUCKET).remove(data.map((f) => `${folder}/${id}/${f.name}`));
  },
};
