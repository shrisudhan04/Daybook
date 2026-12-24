/*
 * Tickets: what the Tickets page knows about a bus or train ticket, and how it reads one from the ticket's text.
 * Reading is a best guess from words found on common tickets; the form shows what it found, to correct.
 */

export const TICKET_MODES = [
  { value: 'bus', label: 'Bus' },
  { value: 'train', label: 'Train' },
  { value: 'flight', label: 'Flight' },
  { value: 'other', label: 'Other' },
];

export const emptyTicket = () => ({ mode: 'bus', from: '', to: '', date: '', time: '', endDate: '', endTime: '', operator: '', seat: '', pnr: '', travellers: [], remindBefore: '60' });

/** How long before departure a ticket's reminder rings, in minutes; 'none' for no reminder. */
export const REMIND_CHOICES = [
  { value: '0', label: 'At departure' },
  { value: '15', label: '15 minutes before' },
  { value: '30', label: '30 minutes before' },
  { value: '60', label: '1 hour before' },
  { value: '120', label: '2 hours before' },
  { value: '180', label: '3 hours before' },
  { value: '360', label: '6 hours before' },
  { value: '720', label: '12 hours before' },
  { value: '1440', label: '1 day before' },
  { value: '2880', label: '2 days before' },
  { value: 'none', label: 'No reminder' },
];

/**
 * When the ticket's reminder rings: { date, time } that long before departure (9 AM on the day when the ticket has
 * no time), or null for no reminder. Tickets saved before this choice existed (no value) ring at departure.
 */
export function remindAt(t) {
  if (!t?.date || t.remindBefore === 'none') return null;
  const before = Number(t.remindBefore) || 0;
  const at = new Date(`${t.date}T${t.time || '09:00'}:00`);
  at.setMinutes(at.getMinutes() - before);
  return { date: `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`, time: `${pad(at.getHours())}:${pad(at.getMinutes())}` };
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?';
const pad = (n) => String(n).padStart(2, '0');
const year = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
const monthOf = (m) => MONTHS.indexOf(m.toLowerCase().slice(0, 3)) + 1;

function dayKey(y, m, d) {
  if (!(m >= 1 && m <= 12 && d >= 1 && d <= 31 && y >= 2000 && y < 2100)) return null;
  if (new Date(y, m - 1, d).getDate() !== d) return null; // no 31 February
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Every date in the text, with where it is: 30-Dec-2026, 30 Dec 2026, Dec 30, 2026, 2026-12-30, 30/12/2026. */
export function findDates(text) {
  const found = [];
  const add = (index, length, key) => key && !found.some((f) => index < f.index + f.length && f.index < index + length) && found.push({ index, length, key });
  const each = (re, make) => {
    for (const m of text.matchAll(re)) add(m.index, m[0].length, make(m));
  };
  each(new RegExp(`\\b(\\d{4})-(\\d{2})-(\\d{2})\\b`, 'g'), (m) => dayKey(+m[1], +m[2], +m[3]));
  each(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.,]*${MONTH}[\\s\\-/.,']*(\\d{4}|\\d{2})\\b`, 'gi'), (m) => dayKey(year(m[3]), monthOf(m[2]), +m[1]));
  each(new RegExp(`\\b${MONTH}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, 'gi'), (m) => dayKey(+m[3], monthOf(m[1]), +m[2]));
  each(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})\b/g, (m) => dayKey(year(m[3]), +m[2], +m[1]));
  return found.sort((a, b) => a.index - b.index);
}

/** Every time in the text: 21:30, 9.30 PM, 06:00 hrs. */
export function findTimes(text) {
  const out = [];
  for (const m of text.matchAll(/\b([01]?\d|2[0-3])[:.]([0-5]\d)(?::[0-5]\d)?\s*(am|pm|a\.m\.|p\.m\.|hrs?)?(?![\d/.-]*\d)/gi)) {
    let h = Number(m[1]);
    const ampm = (m[3] || '').toLowerCase().replace(/\./g, '');
    if (ampm === 'pm' && h < 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    out.push({ index: m.index, length: m[0].length, time: `${pad(h)}:${m[2]}` });
  }
  return out;
}

const BOOKED = /(book|transaction|issued|generated|printed|payment|invoice)/i;
const DEPART = /(departure|depart|dep\.?|boarding|start(?:s|ing)?|journey date|date of journey|travel date|scheduled)/i;
const ARRIVE = /(arrival|arrive|arr\.?|dropping|reach(?:es|ing)?|drop)/i;

const titleCase = (s) =>
  s
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[A-Za-z][A-Za-z']*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .replace(/\(([a-z]+)\)/gi, (_, c) => `(${c.toUpperCase()})`);

const cleanPlace = (s) => {
  const v = (s || '').replace(/[:\-–—|,]+$/, '').replace(/\s+/g, ' ').trim();
  if (v.length < 2 || v.length > 40 || /\d{3,}/.test(v) || /^(date|time|seat|pnr|bus|train)\b/i.test(v)) return '';
  return v === v.toUpperCase() || v === v.toLowerCase() ? titleCase(v) : v;
};

/** Bus, train or flight, from the words on the ticket. */
export function guessMode(text) {
  const score = (re) => (text.match(re) || []).length;
  const train = score(/\b(irctc|railways?|coach|berth|train\s*(?:no|name|number)|express|exp\b|superfast|shatabdi|rajdhani|vande bharat|duronto|mail\b|quota|chart|ers\b|cnf\/|tatkal|junction|jn\b)/gi);
  const bus = score(/\b(bus|redbus|abhibus|travels|boarding point|dropping point|seater|sleeper|ac seater|volvo|ksrtc|tnstc|setc|apsrtc|msrtc|operator)\b/gi);
  const flight = score(/\b(airlines?|airways|flight|boarding pass|gate|terminal|indigo|air india|vistara|akasa|spicejet|baggage|check-in)\b/gi);
  const best = Math.max(train, bus, flight);
  if (!best) return 'other';
  return best === train ? 'train' : best === bus ? 'bus' : 'flight';
}

function places(text) {
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  // "From: Chennai ... To: Bengaluru", on one line or on lines of their own.
  for (let i = 0; i < lines.length; i += 1) {
    const one = /\bfrom\s*[:\-]?\s*(.+?)\s+to\s*[:\-]?\s*(.+)$/i.exec(lines[i]);
    if (one && cleanPlace(one[1]) && cleanPlace(one[2])) return [cleanPlace(one[1]), cleanPlace(one[2].split(/\s{2,}|\b(?:on|date|departure)\b/i)[0])];
  }
  const label = (re) => {
    for (let i = 0; i < lines.length; i += 1) {
      const m = re.exec(lines[i]);
      if (!m) continue;
      const v = cleanPlace(m[1]) || cleanPlace(lines[i + 1]);
      if (v) return v;
    }
    return '';
  };
  const from = label(/^(?:booked\s+)?(?:from|origin|source|boarding\s+(?:at|from))\s*[:\-]?\s*(.*)$/i);
  const to = label(/^(?:to|destination|reservation\s+upto|upto|going\s+to)\s*[:\-]?\s*(.*)$/i);
  if (from && to) return [from, to];
  // "Chennai → Bengaluru", "Chennai to Bengaluru", "Chennai - Bengaluru".
  for (const line of lines) {
    const m = /^([A-Za-z][A-Za-z .()']{1,38}?)\s*(?:→|->|⇒|➔|–|—|\s-\s|\sto\s)\s*([A-Za-z][A-Za-z .()']{1,38})$/i.exec(line);
    if (m && cleanPlace(m[1]) && cleanPlace(m[2])) return [cleanPlace(m[1]), cleanPlace(m[2])];
  }
  return [from, to];
}

/** The time closest to a date, on the same line. */
function timeNear(text, d, times) {
  const line = (i) => text.slice(0, i).split('\n').length;
  const same = times.filter((x) => line(x.index) === line(d.index) && Math.abs(x.index - d.index) < 60);
  same.sort((a, b) => Math.abs(a.index - d.index) - Math.abs(b.index - d.index));
  return same[0]?.time || '';
}

/** The date and time after a label such as "Departure" (one with a time rather than one without), or null. */
function nearLabel(text, label, dates, times) {
  const re = new RegExp(label.source, 'gi');
  let found = null;
  for (const m of text.matchAll(re)) {
    const end = m.index + m[0].length;
    const date = dates.find((d) => d.index >= end && d.index - end < 80 && !BOOKED.test(text.slice(Math.max(0, d.index - 30), d.index)));
    if (!date) continue;
    const time = timeNear(text, date, times);
    if (time) return { date: date.key, time };
    found = found || { date: date.key, time: '' };
  }
  return found;
}

/** The first time written just after a label such as "Departure time", or ''. */
function timeAfter(text, label, times) {
  for (const m of text.matchAll(new RegExp(label.source, 'gi'))) {
    const at = times.find((x) => x.index >= m.index && x.index - m.index < 60);
    if (at) return at.time;
  }
  return '';
}

/** What a ticket says, read from its text. Anything not found is ''. */
export function readTicket(raw) {
  const text = (raw || '').replace(/\r/g, '').replace(/[ \t ]+/g, ' ');
  const t = emptyTicket();
  if (!text.trim()) return t;
  t.mode = guessMode(text);
  [t.from, t.to] = places(text);

  const dates = findDates(text);
  const times = findTimes(text).filter((x) => !dates.some((d) => x.index >= d.index && x.index < d.index + d.length));
  const start = nearLabel(text, DEPART, dates, times);
  const end = nearLabel(text, ARRIVE, dates, times);
  const travel = dates.filter((d) => !BOOKED.test(text.slice(Math.max(0, d.index - 30), d.index)));
  const first = start || (travel[0] && { date: travel[0].key, time: timeNear(text, travel[0], times) });
  if (first) [t.date, t.time] = [first.date, first.time || timeAfter(text, DEPART, times)];
  const last = end || (travel[1] && { date: travel[1].key, time: timeNear(text, travel[1], times) });
  if (last && t.date && `${last.date}T${last.time}` > `${t.date}T${t.time}`) [t.endDate, t.endTime] = [last.date, last.time];
  // A time of arrival without its own date: on the day of departure, or the next day when earlier than it.
  if (!t.endDate && t.time) {
    const at = timeAfter(text, ARRIVE, times);
    if (at && at !== t.time) {
      t.endTime = at;
      t.endDate = at < t.time ? nextDay(t.date) : t.date;
    }
  }
  if (t.endDate === t.date && !t.endTime) t.endDate = '';

  const pnr = /\bPNR\s*(?:No\.?|Number|#)?\s*[:\-]?\s*([A-Z0-9]{5,12})\b/i.exec(text) || /\b(?:ticket|booking)\s*(?:no\.?|number|id|ref(?:erence)?)\s*[:\-]?\s*([A-Z0-9-]{5,20})\b/i.exec(text);
  if (pnr) t.pnr = pnr[1].toUpperCase();

  const berth = /\b(?:CNF|RAC|WL)\s*\/\s*([A-Z]{1,2}\d{1,2})\s*\/\s*(\d{1,3})/i.exec(text);
  const coach = /\b(?:coach|car)\s*(?:no\.?)?\s*[:\-]?\s*([A-Z]{1,2}\d{1,2})\b/i.exec(text);
  const seat = /\bseats?\s*(?:no\.?s?|numbers?|\(s\))?\s*[:\-]?\s*([A-Z]{0,2}\d{1,3}[A-Z]?(?:\s*,\s*[A-Z]{0,2}\d{1,3}[A-Z]?)*)/i.exec(text);
  if (berth) t.seat = `Coach ${berth[1].toUpperCase()}, seat ${berth[2]}`;
  else if (coach && seat) t.seat = `Coach ${coach[1].toUpperCase()}, seat ${seat[1].replace(/\s+/g, '')}`;
  else if (seat) t.seat = `Seat ${seat[1].replace(/\s+/g, '')}`;

  const train = /\b(\d{5})\s*[/\-]\s*([A-Z][A-Za-z .]{2,30}?)(?=\s{2,}|\n|$|\s+(?:class|quota|date|from|to)\b)/.exec(text);
  const trainName = /train\s*(?:no\.?\s*\/\s*name|name)\s*[:\-]?\s*([^\n]{3,40})/i.exec(text);
  const operator = /\b(?:bus\s+)?operator\s*(?:name)?\s*[:\-]?\s*([^\n]{2,40})/i.exec(text) || /^\s*([A-Za-z][A-Za-z .&]{1,30}\b(?:travels|tours|transport|roadways))\b/im.exec(text);
  const airline = /\b(indigo|air india(?: express)?|vistara|akasa air|spicejet|emirates|qatar airways|etihad|flydubai)\b/i.exec(text);
  if (t.mode === 'train' && train) t.operator = `${titleCase(train[2])} (${train[1]})`;
  else if (t.mode === 'train' && trainName) t.operator = titleCase(trainName[1]);
  else if (t.mode === 'flight' && airline) t.operator = titleCase(airline[1]);
  else if (operator) t.operator = cleanOperator(operator[1]);
  t.travellers = findTravellers(text);
  return t;
}

/**
 * Who travels, from the ticket: an IRCTC passenger table ("1 RAVI KUMAR 34 M CNF/S4/32"), a "Passenger name:" line,
 * or a row of name, age and gender (bus and flight tickets). Up to 12 names, each once.
 */
export function findTravellers(text) {
  const names = [];
  const add = (raw) => {
    const v = raw.replace(/^(mr|mrs|ms|miss|master|dr)\.?\s+/i, '').replace(/\s+/g, ' ').trim();
    if (v.length < 2 || v.length > 40 || /\d/.test(v) || /^(name|passenger|traveller|age|gender|sex|seat|status|booking|current)\b/i.test(v)) return;
    const name = v === v.toUpperCase() || v === v.toLowerCase() ? titleCase(v) : v;
    if (!names.some((n) => n.toLowerCase() === name.toLowerCase())) names.push(name);
  };
  const row = /^\s*(?:\d{1,2}[.)]?\s+)?((?:mr|mrs|ms|miss|master|dr)\.?\s+)?([A-Za-z][A-Za-z.']*(?: [A-Za-z][A-Za-z.']*){0,3})\s+(\d{1,3})\s*(?:yrs?|years?)?\s*[,/|]?\s*(m|f|t|male|female|transgender)\b/gim;
  for (let m = row.exec(text); m; m = row.exec(text)) add(m[2]);
  const labelled = /\b(?:passenger|traveller|traveler)(?:'s)?\s*(?:name)?\s*(?:\d{1,2})?\s*[:\-]\s*([A-Za-z][A-Za-z .']{1,40})/gi;
  for (let m = labelled.exec(text); m; m = labelled.exec(text)) add(m[1].split(/\s{2,}|\s+(?:age|gender|seat)\b/i)[0]);
  return names.slice(0, 12);
}

const cleanOperator = (s) => {
  const v = s.split(/\s{2,}|\|/)[0].trim();
  return v === v.toUpperCase() ? titleCase(v) : v;
};

function nextDay(key) {
  const d = new Date(`${key}T12:00:00`);
  d.setDate(d.getDate() + 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * When the trip is over: its arrival, or its departure when there is no arrival, or the end of the day of travel
 * when there is no time at all. Null without a date.
 */
export function tripEnd(t) {
  if (!t?.date) return null;
  if (t.endDate || t.endTime) return new Date(`${t.endDate || t.date}T${t.endTime || '23:59'}:00`);
  return new Date(`${t.date}T${t.time || '23:59'}:00`);
}
export const tripOver = (t, now = new Date()) => {
  const end = tripEnd(t);
  return !!end && end < now;
};

/**
 * Where a journey is: 'done' once it has arrived (without an arrival time, once its day is over), 'today' when it is
 * today or on the way, 'tomorrow', or 'later' (also without a date).
 */
export function journeyDay(t, now = new Date()) {
  if (!t?.date) return 'later';
  const key = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const arrives = t.endDate || t.date;
  if (new Date(`${arrives}T${t.endTime || '23:59'}:${t.endTime ? '00' : '59'}`) < now) return 'done';
  if (t.date <= key(now)) return 'today';
  return t.date === nextDay(key(now)) ? 'tomorrow' : 'later';
}

/** Every traveller named on these tickets, by name, each once. */
export function travellersOf(tickets) {
  const names = new Map();
  for (const n of tickets) for (const name of n.ticket?.travellers || []) if (!names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  return [...names.values()].sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
}

/** "Chennai → Bengaluru", or what there is of it. */
export const ticketTitle = (t) => [t?.from, t?.to].filter(Boolean).join(' → ') || 'Ticket';

/** Groups tickets by the month they travel in, the latest month first and the latest ticket first in each. */
/** Tickets in month groups by travel date: latest first ('desc', the default) or earliest first ('asc'). */
export function ticketsByMonth(tickets, order = 'desc') {
  const key = (n) => `${n.ticket?.date || n.createdAt.slice(0, 10)}T${n.ticket?.time || '00:00'}`;
  const sorted = [...tickets].sort((a, b) => (order === 'asc' ? key(a).localeCompare(key(b)) : key(b).localeCompare(key(a))));
  const groups = [];
  for (const n of sorted) {
    const month = key(n).slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.month === month) last.tickets.push(n);
    else groups.push({ month, label: monthLabel(month), tickets: [n] });
  }
  return groups;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (month) => `${MONTH_NAMES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

/** "Dec 30" for a day key. */
export const shortDay = (key) => (key ? `${MONTH_NAMES[Number(key.slice(5, 7)) - 1].slice(0, 3)} ${Number(key.slice(8, 10))}` : '');
