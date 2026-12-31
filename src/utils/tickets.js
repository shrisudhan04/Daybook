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
    // Letters that aren't a word stay as they are: MGR Chennai, KSR Bengaluru, SF.
    .replace(/[A-Za-z][A-Za-z']*/g, (w) => (/^[B-DF-HJ-NP-TV-XZ]{2,5}$/.test(w) && !/^(JN|JR|ST|RD|DR|MR|MRS|MS|MT|FT)$/.test(w) ? w : w[0].toUpperCase() + w.slice(1).toLowerCase()))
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
  // IRCTC's headings in one line, "Booked From Boarding At To", with the stations in the next: you board at the second.
  const heads = lines.findIndex((l) => /^(?:booked\s+)?from\b.*\bto$/i.test(l) && /\bboarding\s+at\b/i.test(l));
  if (heads !== -1) {
    const stations = [...lines.slice(heads + 1, heads + 3).join(' ').matchAll(/([A-Za-z][A-Za-z .'&-]*?)\s*\(([A-Z]{1,5})\)/g)].slice(0, 3).map((m) => cleanPlace(`${m[1]} (${m[2]})`));
    if (stations.length > 1) return [stations[stations.length - 2], stations[stations.length - 1]];
    lines.splice(heads, 1);
  }
  // The railway's SMS: "...,DOJ:01-01-27,CC,MAS-SBC,DP:06:00,...".
  const sms = /\bDOJ\b[^\n]*?,\s*([A-Z]{1,5})\s*-\s*([A-Z]{1,5})\s*,/.exec(text);
  if (sms) return [sms[1], sms[2]];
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
  const from = label(/^boarding\s+at\s*[:\-]?\s*(.*)$/i) || label(/^(?:booked\s+)?(?:from|origin|source|boarding\s+from)\s*[:\-]?\s*(.*)$/i);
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

/** The class of travel, which follows the train's name on an IRCTC ticket. */
const CLASS_NAME = /\s+(?:sleeper|second\s+sitting|first\s+class|exec(?:utive)?\.?\s|anubhuti|vistadome|ac\s+(?:chair|first|[123]|two|three|economy|\w*\s*tier)|a\.?c\.?\s*\d|chair\s+car)\b.*$/i;
const seatList = (s) => s.split(',').map((x) => x.trim()).filter(Boolean).join(', ');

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

  // A train's PNR has ten digits, on an IRCTC ticket in the line under its heading.
  const pnr = (t.mode === 'train' && /\bPNR\b[\s\S]{0,80}?\b(\d{10}|\d{3}-\d{7})\b/i.exec(text)) || /\bPNR\s*(?:No\.?|Number|#)?\s*[:\-]?\s*(?!(?:train|class|status|number|date|ticket|flight|booking)\b)([A-Z0-9]{5,12})\b/i.exec(text) || /\b(?:ticket|booking)\s*(?:no\.?|number|id|ref(?:erence)?)\s*[:\-]?\s*([A-Z0-9-]{5,20})\b/i.exec(text);
  if (pnr) t.pnr = pnr[1].toUpperCase();

  const berths = findBerths(text);
  const coach = /\b(?:coach|car)\s*(?:no\.?)?\s*[:\-]?\s*([A-Z]{1,2}\d{1,2})\b/i.exec(text);
  const seat = /\bseats?\s*(?:no\.?s?|numbers?|\(s\))?\s*[:\-]?\s*([A-Z]{0,2}\d{1,3}[A-Z]?(?:\s*,\s*[A-Z]{0,2}\d{1,3}[A-Z]?)*)/i.exec(text);
  const inSms = /\bDOJ\b[^\n]*,\s*([A-Z]{1,2}\d{1,2})\s+(\d{1,3})\b/.exec(text);
  const inRows = [...text.matchAll(/\b(?:male|female)\)?\s+([A-Z]{0,2}\d{1,3}[A-Z]?)\s*$/gim)].map((m) => m[1].toUpperCase());
  if (berths) t.seat = berths;
  else if (inSms) t.seat = `Coach ${inSms[1]}, seat ${inSms[2]}`;
  else if (coach && seat) t.seat = `Coach ${coach[1].toUpperCase()}, seat ${seatList(seat[1])}`;
  else if (seat) t.seat = `Seat ${seatList(seat[1])}`;
  else if (inRows.length) t.seat = `Seat ${[...new Set(inRows)].join(', ')}`;

  const train = /\b(\d{5})\s*[/\-]\s*([A-Z][A-Za-z .]{2,60}?)(?=\s{2,}|\n|$|\s*\(|\s+(?:class|quota|date|from|to)\b)/.exec(text);
  const trainName = /train\s*(?:no\.?\s*\/\s*name|name)\s*[:\-]?\s*(?!\s|class\b)([^\n]{3,40})/i.exec(text);
  const trainNo = /\b(?:train|trn)\s*(?:no\.?|number|#)?\s*[:\-]?\s*(\d{5})\b/i.exec(text);
  const flightNo = /\bflight\s*(?:no\.?|number|#)?\s*[:\-]?\s*((?=[A-Z0-9]?[A-Z])[A-Z0-9]{2})[\s-]?(\d{2,4})\b/i.exec(text);
  const operator = /\b(?:bus\s+)?operator\s*(?:name)?\s*[:\-]?\s*([^\n]{2,40})/i.exec(text) || /^\s*([A-Za-z][A-Za-z .&]{1,30}\b(?:travels|tours|transport|roadways))\b/im.exec(text) || /\b(tnstc|ksrtc|setc|apsrtc|tsrtc|tgsrtc|msrtc|gsrtc|rsrtc|upsrtc)\b/i.exec(text);
  const airline = /\b(indigo|air india(?: express)?|vistara|akasa air|spicejet|emirates|qatar airways|etihad|flydubai)\b/i.exec(text);
  const trainTitle = train && titleCase(train[2].replace(CLASS_NAME, '').trim());
  if (t.mode === 'train' && train) t.operator = trainTitle ? `${trainTitle} (${train[1]})` : train[1];
  else if (t.mode === 'train' && trainName) t.operator = titleCase(trainName[1]);
  else if (t.mode === 'train' && trainNo) t.operator = trainNo[1];
  else if (t.mode === 'flight' && (airline || flightNo)) t.operator = [airline && titleCase(airline[1]), flightNo && `${flightNo[1].toUpperCase()} ${flightNo[2]}`].filter(Boolean).join(' ');
  else if (operator) t.operator = /^[a-z]*(?:srtc|tnstc|setc|ksrtc)$/i.test(operator[1].trim()) ? operator[1].trim().toUpperCase() : cleanOperator(operator[1]);
  t.travellers = findTravellers(text);
  return t;
}

const WANTED = ['operator', 'seat', 'pnr'];
/** Headings of an IRCTC ticket that Onedesk used to take for the details under them. */
const HEADING = /^(?:train|class|quota|status)$/i;
const missing = (v) => !v || HEADING.test(v);

/** Whether a saved ticket lacks something that its row shows. */
export const lacksDetails = (t) => WANTED.some((k) => missing(t?.[k]));

/**
 * What reading its file again adds to a saved ticket: the train, seat, PNR and travellers it lacks. What is there
 * stays, except a heading taken by mistake. Null when nothing is new, or the file is for another day.
 */
export function detailsToAdd(saved, read) {
  if (!read.date || read.date !== saved.date) return null;
  const patch = Object.fromEntries(WANTED.filter((k) => missing(saved[k]) && read[k]).map((k) => [k, read[k]]));
  if (!saved.travellers?.length && read.travellers.length) patch.travellers = read.travellers;
  return Object.keys(patch).length ? patch : null;
}

/** Whether the ticket's text has given everything its row shows, so further pages needn't be read. */
export const hasAll = (t) => !!(t.from && t.to && t.date) && !lacksDetails(t);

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
  const row = /^\s*(?:\d{1,2}[.)]?\s+)?((?:mr|mrs|ms|miss|master|dr)\.?\s+)?([A-Za-z][A-Za-z.']*(?: [A-Za-z][A-Za-z.']*){0,3})\s+\(?(\d{1,3})\s*(?:yrs?|years?)?\s*[,/|]?\s*(m|f|t|male|female|transgender)\b/gim;
  for (let m = row.exec(text); m; m = row.exec(text)) add(m[2]);
  const labelled = /\b(?:passenger|traveller|traveler)(?:'s)?\s*(?:name)?\s*(?:\d{1,2})?\s*[:\-]\s*([A-Za-z][A-Za-z .']{1,40})/gi;
  for (let m = labelled.exec(text); m; m = labelled.exec(text)) add(m[1].split(/\s{2,}|\s+(?:age|gender|seat)\b/i)[0]);
  const sms = /\bDP:[\d:.]+,\s*([A-Z][A-Z .]{1,40}?)(?:\+\d+)?,/.exec(text);
  if (sms) add(sms[1]);
  return names.slice(0, 12);
}

/**
 * Every passenger's place on a train ticket ("CNF/S4/32"): "Coach S4, seat 32, 33", or "S4 32, S5 10" in two coaches.
 * A row that has the status at booking and the current one counts with the last, the current one.
 */
function findBerths(text) {
  const found = [];
  for (const line of text.split('\n')) {
    const last = [...line.matchAll(/\b(?:CNF|RAC|WL)\s*\/\s*([A-Z]{1,2}\d{1,2})\s*\/\s*(\d{1,3})/gi)].pop();
    const berth = last && { coach: last[1].toUpperCase(), seat: last[2] };
    if (berth && !found.some((b) => b.coach === berth.coach && b.seat === berth.seat)) found.push(berth);
  }
  if (!found.length) return '';
  if (found.every((b) => b.coach === found[0].coach)) return `Coach ${found[0].coach}, seat ${found.map((b) => b.seat).join(', ')}`;
  return found.map((b) => `${b.coach} ${b.seat}`).join(', ');
}

/** The number and the name in "Cheran Exp (12673)", "12673 Cheran Exp" or "Indigo 6E 5123"; a bus has only a name. */
function numberAndName(t) {
  const text = (t.operator || '').trim();
  const re = t.mode === 'train' ? /\b\d{4,5}\b/ : t.mode === 'flight' ? /\b(?=[A-Z0-9]?[A-Z])[A-Z0-9]{2}[\s-]?\d{2,4}\b/ : null;
  const number = re?.exec(text)?.[0] || '';
  const name = number ? text.replace(number, ' ').replace(/\(\s*\)/, ' ').replace(/^[\s/,·-]+|[\s/,·-]+$/g, '').replace(/\s+/g, ' ') : text;
  return { number, name };
}

const BERTHS = { lb: 'Lower', lower: 'Lower', mb: 'Middle', middle: 'Middle', ub: 'Upper', upper: 'Upper', sl: 'Side lower', 'side lower': 'Side lower', su: 'Side upper', 'side upper': 'Side upper', ws: 'Window', window: 'Window', 'window side': 'Window' };
const BERTH = /(^|[\s/(,-])(side\s*lower|side\s*upper|window\s*side|lower|middle|upper|window|lb|mb|ub|sl|su|ws)(?:\s*berth)?\)?\s*$/i;

/** The places in a train ticket's seat, as [{ coach, seat, berth }]: "S2/27/UB", "C4, 32, 33", "Coach S4, seat 32". Null for anything else. */
function trainSeats(text) {
  const list = [];
  let coach = '';
  for (const part of text.split(',')) {
    let v = part.trim();
    const berth = BERTH.exec(v);
    if (berth) v = v.slice(0, berth.index);
    v = v.replace(/\b(?:coach|car|seats?|berth|no\.?)(?=[\s:.]|$)[\s:.]*/gi, '').replace(/^[\s/-]+|[\s/-]+$/g, '');
    const name = berth ? BERTHS[berth[2].toLowerCase().replace(/\s+/g, ' ')] || '' : '';
    if (!v && berth && list.length) {
      list[list.length - 1].berth = name; // "S2, 27, Upper"
      continue;
    }
    const m = /^(?:([A-Z]{1,3}\d{1,2})(?:[\s/-]+|$))?(\d{1,3}[A-Z]?)?$/i.exec(v);
    if (!v || !m) return null;
    if (m[1]) coach = m[1].toUpperCase();
    if (m[2]) list.push({ coach, seat: m[2].toUpperCase(), berth: name });
  }
  return list.length ? list : null;
}

/**
 * What a ticket's row shows besides its route and times: the `name` of a train or airline, the `number` of the train or flight (a bus operator's name, or
 * just "Bus", without one) and the `place`, with `label` under it: "S2 · 27" and "Upper".
 */
export function ticketFacts(t) {
  const { number, name } = numberAndName(t);
  const text = (t.seat || '').trim();
  const seats = t.mode === 'train' && text ? trainSeats(text) : null;
  let place = text.replace(/^seats?\s*(?:no\.?)?\s*[:-]?\s*/i, '');
  let label = place.includes(',') ? 'Seats' : 'Seat';
  if (seats) {
    const { coach } = seats[0];
    const oneCoach = seats.every((s) => s.coach === coach);
    place = oneCoach ? [coach, seats.map((s) => s.seat).join(', ')].filter(Boolean).join(' · ') : seats.map((s) => `${s.coach} ${s.seat}`).join(', ');
    label = seats.length > 1 ? 'Seats' : seats[0].berth || 'Seat';
  }
  return { name: number ? name : '', number: number || name || TICKET_MODES.find((m) => m.value === t.mode)?.label || 'Ticket', place, label: place ? label : '' };
}

/** A station without its code: "Chennai Central (MAS)" is Chennai Central. */
export const shortPlace = (s) => (s || '').replace(/\s*\([A-Z]{1,5}\)$/, '');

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
