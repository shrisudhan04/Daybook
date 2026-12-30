import { addDays } from 'date-fns';
import { fromDayKey, toDayKey } from './date';

const PRIORITY = {
  high: 'high', h: 'high', 1: 'high',
  medium: 'medium', med: 'medium', m: 'medium', 2: 'medium',
  low: 'low', l: 'low', 3: 'low',
};

const WEEKDAY_FULL = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_SHORT = {
  sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6,
};

const RECURRENCE = {
  daily: 'daily', 'every day': 'daily',
  weekly: 'weekly', 'every week': 'weekly',
  monthly: 'monthly', 'every month': 'monthly',
  yearly: 'yearly', 'every year': 'yearly',
};

const pad = (n) => String(n).padStart(2, '0');

function weekdayKey(todayKey, weekday) {
  const today = fromDayKey(todayKey);
  const diff = (weekday - today.getDay() + 7) % 7;
  return toDayKey(addDays(today, diff));
}

/**
 * Reads shorthand out of a one-line task so adding one never needs the full form:
 *   "Send invoice tomorrow 3pm !high #work every week"
 * Dates: today, tomorrow (tmr), weekday names (abbreviations need "on " or "@"), yyyy-mm-dd.
 * Times: 3pm, 3:30pm, 15:00, optionally after "at".
 * Priority: !high !medium !low (or !h !m !l, !1 !2 !3). Category: #name of an existing category.
 * Repeat: daily, weekly, monthly, yearly, every day/week/month/year.
 */
export function parseQuickTask(input, { todayKey, categories = [] }) {
  const result = { title: '', dueDate: null, dueTime: null, priority: null, category: null, recurrence: null };
  let text = ` ${input} `;

  text = text.replace(/\s!(high|medium|med|low|h|m|l|1|2|3)(?=\s)/i, (_, p) => {
    result.priority = PRIORITY[p.toLowerCase()];
    return ' ';
  });

  text = text.replace(/\s#([\p{L}\p{N}_-]+)(?=\s)/u, (match, name) => {
    const found = categories.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (!found) return match;
    result.category = found.name;
    return ' ';
  });

  text = text.replace(/\s(every\s+day|every\s+week|every\s+month|every\s+year|daily|weekly|monthly|yearly)(?=\s)/i, (_, r) => {
    result.recurrence = RECURRENCE[r.toLowerCase().replace(/\s+/, ' ')];
    return ' ';
  });

  text = text.replace(/\s(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s?(am|pm)(?=\s)/i, (match, h, m, ap) => {
    let hour = Number(h);
    if (hour < 1 || hour > 12) return match;
    const pm = ap.toLowerCase() === 'pm';
    if (pm && hour !== 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
    result.dueTime = `${pad(hour)}:${m ?? '00'}`;
    return ' ';
  });
  if (!result.dueTime) {
    text = text.replace(/\s(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s)/, (_, h, m) => {
      result.dueTime = `${pad(Number(h))}:${m}`;
      return ' ';
    });
  }

  text = text.replace(/\s(?:on\s+|@)?(\d{4}-\d{2}-\d{2})(?=\s)/, (match, iso) => {
    const d = fromDayKey(iso);
    if (Number.isNaN(d.getTime()) || toDayKey(d) !== iso) return match;
    result.dueDate = iso;
    return ' ';
  });
  if (!result.dueDate) {
    text = text.replace(/\s(?:on\s+|@)?(today|tonight|tomorrow|tmrw|tmr)(?=\s)/i, (_, word) => {
      const w = word.toLowerCase();
      result.dueDate = w === 'today' || w === 'tonight' ? todayKey : toDayKey(addDays(fromDayKey(todayKey), 1));
      return ' ';
    });
  }
  if (!result.dueDate) {
    const full = new RegExp(`\\s(?:on\\s+|@)?(${WEEKDAY_FULL.join('|')})(?=\\s)`, 'i');
    text = text.replace(full, (_, day) => {
      result.dueDate = weekdayKey(todayKey, WEEKDAY_FULL.indexOf(day.toLowerCase()));
      return ' ';
    });
  }
  if (!result.dueDate) {
    const short = new RegExp(`\\s(?:on\\s+|@)(${Object.keys(WEEKDAY_SHORT).join('|')})(?=\\s)`, 'i');
    text = text.replace(short, (_, day) => {
      result.dueDate = weekdayKey(todayKey, WEEKDAY_SHORT[day.toLowerCase()]);
      return ' ';
    });
  }

  result.title = text.replace(/\s+/g, ' ').trim();
  if ((result.dueTime || result.recurrence) && !result.dueDate) result.dueDate = todayKey;
  return result;
}
