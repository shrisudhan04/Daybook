/**
 * An in-memory stand-in for the Supabase table and its daybook_push function
 * (supabase/schema.sql), with the same rules: a row is only replaced by a newer
 * modified_at, refused rows come back, and every write gets a later server time.
 */
export function createFakeCloud() {
  const rows = new Map();
  let clock = Date.parse('2030-01-01T00:00:00.000Z');
  const serverTime = () => new Date((clock += 1000)).toISOString();
  const copy = (r) => JSON.parse(JSON.stringify(r));

  const transport = {
    online: true,
    async pull(since, limit) {
      if (!transport.online) throw new Error('offline');
      return [...rows.values()]
        .filter((r) => !since || r.server_updated_at >= since)
        .sort((a, b) => a.server_updated_at.localeCompare(b.server_updated_at))
        .slice(0, limit)
        .map(copy);
    },
    async push(batch) {
      if (!transport.online) throw new Error('offline');
      const rejected = [];
      for (const r of batch) {
        const key = `${r.kind}:${r.id}`;
        const current = rows.get(key);
        // Postgres keeps microseconds and writes +00:00; the client must cope with that.
        const modified = r.modified_at.replace('Z', '000+00:00');
        if (current && Date.parse(current.modified_at) > Date.parse(r.modified_at)) {
          rejected.push(copy(current));
        } else if (!current || Date.parse(current.modified_at) < Date.parse(r.modified_at)) {
          rows.set(key, { kind: r.kind, id: r.id, data: r.data, modified_at: modified, deleted: !!r.deleted, server_updated_at: serverTime() });
        }
      }
      return rejected;
    },
  };
  return { transport, rows };
}
