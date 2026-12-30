/**
 * Pure rules for turning local rows into cloud rows and back, and for settling a
 * conflict: the same row changed on two devices before either had synced.
 *
 * The general rule is last writer wins, by `_mod`. On top of that:
 *  - tasks keep reminder state from both sides (fired / dismissed / snoozed), so a
 *    reminder dealt with on one device never comes back on the other;
 *  - notes keep the losing text as a "(conflicted copy)" note, so no writing is lost;
 *  - meetings merge their questions one by one (each keeps its latest edit);
 *  - module tables merge their rows the same way;
 *  - a bill marked as paid on either side counts as paid;
 *  - settings are merged field by field, and device-only fields never leave the device.
 */
import { mergeMeeting } from '../utils/meetings';
import { mergeBill } from '../utils/bills';
import { mergeTable } from '../utils/tables';
import { SYNCED_TABLES } from './tracking';

/** Settings that belong to one device and are never synced. */
export const DEVICE_ONLY_SETTINGS = ['theme', 'browserNotifications', 'voiceAssistant', 'lastRolloverDay', 'shortcuts'];

const LOCAL_FIELDS = ['_dirty', '_mod', '_syncedMod', '_sync'];

const strip = (row) => {
  const out = { ...row };
  for (const f of LOCAL_FIELDS) delete out[f];
  return out;
};

export const maxIso = (a, b) => (!a ? b || null : !b ? a : a > b ? a : b);

/** Comparable ISO form of a timestamp from either side (Postgres writes +00:00 and microseconds). */
export const normalizeTime = (t) => (t ? new Date(t).toISOString() : null);

function stable(value) {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .filter((k) => value[k] != null) // a missing field and an empty one are the same data
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}
export const sameData = (a, b) => stable(a) === stable(b);

function syncedSettings(value = {}) {
  const out = {};
  for (const [k, v] of Object.entries(value)) if (!DEVICE_ONLY_SETTINGS.includes(k)) out[k] = v;
  return out;
}

/** The cloud form of a local row. */
export function toRemote(table, row) {
  const kind = SYNCED_TABLES[table];
  if (table === 'settings') {
    return { kind, id: row.key, data: { value: syncedSettings(row.value) }, modified_at: row._mod, deleted: false };
  }
  return { kind, id: row.id, data: strip(row), modified_at: row._mod, deleted: false };
}

/** The local form of a cloud row, keeping whatever on this device is never synced. */
export function fromRemote(table, remote, local) {
  if (table === 'settings') {
    const deviceOnly = {};
    for (const k of DEVICE_ONLY_SETTINGS) if (local?.value && k in local.value) deviceOnly[k] = local.value[k];
    return { key: remote.id, value: { ...(remote.data?.value || {}), ...deviceOnly } };
  }
  return { ...strip(remote.data), id: remote.id };
}

const reminderConfig = (r) => stable({ mode: r?.mode, offsetMin: r?.offsetMin, customAt: r?.customAt });

/** Reminder state from both sides, when both still describe the same reminder. */
export function mergeReminder(winner, loser) {
  const a = winner || { mode: 'none' };
  const b = loser || { mode: 'none' };
  if (reminderConfig(a) !== reminderConfig(b)) return a;
  const dismissedAt = maxIso(a.dismissedAt, b.dismissedAt);
  const merged = { ...a, firedFor: maxIso(a.firedFor, b.firedFor), dismissedAt };
  merged.snoozedUntil = dismissedAt ? null : maxIso(a.snoozedUntil, b.snoozedUntil);
  for (const k of ['firedFor', 'dismissedAt', 'snoozedUntil']) if (merged[k] == null) delete merged[k];
  return merged;
}

function mergeTask(winner, loser) {
  // A reminder of its own (utils/reminders.js) starts clean each time it moves to another time.
  const moved = winner.kind === 'reminder' && (winner.dueDate !== loser.dueDate || winner.dueTime !== loser.dueTime);
  const merged = { ...winner, reminder: moved ? winner.reminder : mergeReminder(winner.reminder, loser.reminder) };
  if (winner.dueDate === loser.dueDate && winner.dueTime === loser.dueTime) {
    merged.deadlineNotifiedFor = maxIso(winner.deadlineNotifiedFor, loser.deadlineNotifiedFor);
  }
  // Both devices completed the same repeating task: both made the same next occurrence.
  if (!merged.spawnedNextId && loser.spawnedNextId && merged.status === 'done') merged.spawnedNextId = loser.spawnedNextId;
  return merged;
}

function mergeSettings(local, remote) {
  const lv = local.value || {};
  const rv = remote.data?.value || {};
  const lm = lv._fieldMods || {};
  const rm = rv._fieldMods || {};
  const value = {};
  const keys = new Set([...Object.keys(lv), ...Object.keys(rv)]);
  keys.delete('_fieldMods');
  for (const k of keys) {
    if (DEVICE_ONLY_SETTINGS.includes(k)) value[k] = lv[k];
    // A field nobody has stamped (a fresh device's defaults) yields to the cloud.
    else value[k] = (lm[k] || '') > (rm[k] || '') || !(k in rv) ? lv[k] : rv[k];
  }
  const fieldMods = { ...lm };
  for (const [k, t] of Object.entries(rm)) fieldMods[k] = maxIso(fieldMods[k], t);
  value._fieldMods = fieldMods;
  for (const k of Object.keys(value)) if (value[k] === undefined) delete value[k];
  return { key: local.key, value };
}

/**
 * Settles a row changed both here and in the cloud since the last sync.
 * Returns the row to keep, whether it differs from the cloud's (and so has to be
 * sent back), and any extra rows to add (a note's conflicted copy).
 */
export function resolveConflict(table, local, remote, { makeId, now = new Date().toISOString() } = {}) {
  const remoteMod = normalizeTime(remote.modified_at);
  const remoteRow = fromRemote(table, remote, local);
  const localWins = (local._mod || '') > (remoteMod || '');
  const extra = [];
  let row;

  if (table === 'tasks') {
    row = localWins ? mergeTask(strip(local), remoteRow) : mergeTask(remoteRow, strip(local));
  } else if (table === 'notes') {
    const winner = localWins ? strip(local) : remoteRow;
    const loser = localWins ? remoteRow : strip(local);
    const meeting = winner.kind === 'meeting';
    const module = ['module', 'table', 'folder', 'document', 'ticket', 'renewal', 'bill', 'trip'].includes(winner.kind);
    // A meeting merges its questions; only differing minutes need a copy. A note keeps the losing text as a copy.
    row = meeting ? mergeMeeting(winner, loser) : winner.kind === 'table' ? mergeTable(winner, loser) : winner.kind === 'bill' ? mergeBill(winner, loser) : winner;
    if (!module && (loser.content !== winner.content || (!meeting && loser.title !== winner.title))) {
      extra.push({
        ...loser,
        ...(meeting ? { meeting: { ...row.meeting, questions: [] } } : {}),
        id: makeId(),
        title: `${loser.title || (meeting ? 'Untitled meeting' : 'Untitled note')} (conflicted copy)`,
        pinned: false,
        createdAt: now,
        updatedAt: now,
      });
    }
  } else if (table === 'settings') {
    row = mergeSettings(local, remote);
  } else if (table === 'secrets') {
    row = localWins ? strip(local) : remoteRow; // scrambled: the newer one wins whole
  } else {
    row = remoteRow; // history entries never change
  }

  const push = !sameData(toRemote(table, { ...row, _mod: remoteMod }).data, remote.data);
  return { row, push, extra };
}
