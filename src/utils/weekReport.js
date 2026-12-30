/** What was done in a week, from the rows of a log: by how far they are, with the hours. Pure. */
import { addDaysKey, fromDayKey } from './date';
import { isWaitingStatus } from './logRules';
import { weekName } from './rowGroups';
import { dayColumn, numberColumn, subjectColumn } from './rowTools';
import { cellText, isSection, isWorkingStatus, liveRows, mainColumn, tidy } from './tables';
import { hoursByDay, hoursColumn, round2, toHours } from './timeSpent';

const plain = (row, c) => cellText(c, row.cells[c.id]);
const FIRST = ['Finished', 'In progress'];
const LAST = ['Waiting', 'Not set'];

/**
 * { start, end, name, count, hours, hasHours, groups: [{ name, count, hours, rows: [{ id, day, about, facts, hours }] }] } of the
 * week that begins on `start`. A row belongs to the week of its date; one with a timer that ran in the week counts too.
 */
export function weekReport(table, start, { text = plain } = {}) {
  const end = addDaysKey(start, 6);
  const inWeek = (day) => !!day && day >= start && day <= end;
  const [date, main, number, subject, hours] = [dayColumn(table), mainColumn(table), numberColumn(table), subjectColumn(table), hoursColumn(table)];
  const rest = table.columns.filter((c) => ![date, main, number, subject, hours].includes(c));
  const groups = new Map();
  for (const row of liveRows(table)) {
    if (isSection(row)) continue;
    const day = date ? row.cells[date.id] : null;
    const spent = hours ? round2(hoursByDay(row, toHours(text(row, hours)) || 0, day).filter((h) => inWeek(h.day)).reduce((n, h) => n + h.n, 0)) : 0;
    if (!inWeek(day) && !spent) continue;
    const option = main?.options.find((o) => o.id === row.cells[main.id]);
    const label = tidy(option?.label);
    const name = !label ? 'Not set' : option.done ? 'Finished' : isWorkingStatus(label) ? 'In progress' : isWaitingStatus(label) ? 'Waiting' : label;
    const facts = rest.map((c) => [c.name, tidy(text(row, c))]).filter(([, v]) => v).map(([n, v]) => `${n}: ${v}`);
    const about = subject ? tidy(text(row, subject)) : '';
    if (!about && !facts.length) continue; // only what fills itself in
    if (!groups.has(name)) groups.set(name, { name, rows: [] });
    groups.get(name).rows.push({ id: row.id, day, about: about || facts.shift(), facts, hours: spent });
  }
  const rank = (g) => (FIRST.includes(g.name) ? FIRST.indexOf(g.name) : LAST.includes(g.name) ? 100 + LAST.indexOf(g.name) : 10);
  const list = [...groups.values()]
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name))
    .map((g) => ({ ...g, rows: g.rows.sort((a, b) => (a.day || '').localeCompare(b.day || '')), count: g.rows.length, hours: round2(g.rows.reduce((n, r) => n + r.hours, 0)) }));
  return {
    start,
    end,
    name: weekName(start),
    groups: list,
    count: list.reduce((n, g) => n + g.count, 0),
    hours: round2(list.reduce((n, g) => n + g.hours, 0)),
    hasHours: !!hours,
  };
}

export const dayName = (day) => (day ? fromDayKey(day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : '');

/** "12 rows · 5 finished · 2 waiting · 18.5 h" */
export const reportLine = (r) =>
  [`${r.count} ${r.count === 1 ? 'row' : 'rows'}`, ...r.groups.map((g) => `${g.count} ${g.name.toLowerCase()}`), r.hours ? `${r.hours} h` : ''].filter(Boolean).join(' · ');
