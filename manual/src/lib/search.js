import { plain } from './Rich';

const norm = (s) => plain(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
const words = (s) => norm(s).split(/[^a-z0-9+#]+/).filter(Boolean);

// Little words that say nothing about what a reader looks for.
const STOP = new Set('a an and are can do does for from how i in is it my of on or the to what when where why with you your'.split(' '));

/** Two words a slip of the finger apart: one letter added, dropped, changed or two swapped. */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a.length < 5) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.slice(i + 1) === b.slice(i + 1)) return true;
  if (a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i)) return true;
  return a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2);
}

/** Builds a searcher over entries { title, text, keywords, kind, path }. */
export function makeSearch(entries) {
  const docs = entries.map((e) => ({
    ...e,
    t: words(e.title),
    k: words((e.keywords || []).join(' ')),
    b: words(e.text),
    full: norm(`${e.title} ${e.text}`),
  }));
  const vocab = [...new Set(docs.flatMap((d) => [...d.t, ...d.k]))];

  return function search(query, limit = 12) {
    const q = words(query).filter((w) => !STOP.has(w));
    if (!q.length) return [];
    const phrase = norm(query).trim();
    // Each typed word, plus the known words it is probably a typo of.
    const sets = q.map((w) => [w, ...vocab.filter((v) => v !== w && near(w, v))]);
    const scored = [];
    for (const d of docs) {
      let score = 0;
      let all = true;
      for (const alts of sets) {
        let best = 0;
        for (const w of alts) {
          const exact = w === alts[0] ? 1 : 0.7;
          if (d.t.includes(w)) best = Math.max(best, 10 * exact);
          else if (d.t.some((x) => x.startsWith(w))) best = Math.max(best, 7 * exact);
          if (d.k.includes(w)) best = Math.max(best, 6 * exact);
          else if (d.k.some((x) => x.startsWith(w))) best = Math.max(best, 4 * exact);
          if (d.b.includes(w)) best = Math.max(best, 2 * exact);
          else if (w.length > 2 && d.b.some((x) => x.startsWith(w))) best = Math.max(best, 1.2 * exact);
        }
        if (!best) all = false;
        score += best;
      }
      if (!score) continue;
      if (!all) score *= 0.35; // every word found beats some words found
      if (phrase.length > 3 && d.full.includes(phrase)) score += 8;
      score *= d.weight || 1;
      scored.push({ ...d, score });
    }
    return scored.sort((a, b) => b.score - a.score).slice(0, limit);
  };
}

/** The part of the text around the first word searched for, for the result line. */
export function snippet(text, query, len = 120) {
  const t = plain(text);
  const q = words(query).find((w) => !STOP.has(w));
  const at = q ? norm(t).indexOf(q) : -1;
  if (at < 0 || t.length <= len) return t.length > len ? `${t.slice(0, len).trimEnd()}…` : t;
  const start = Math.max(0, at - 40);
  return `${start ? '…' : ''}${t.slice(start, start + len).trim()}${start + len < t.length ? '…' : ''}`;
}

/** Wraps the searched words in <mark> for the results list. */
export function highlight(text, query) {
  const q = words(query).filter((w) => !STOP.has(w) && w.length > 1);
  if (!q.length) return [text];
  const re = new RegExp(`(${q.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return String(text).split(re);
}
