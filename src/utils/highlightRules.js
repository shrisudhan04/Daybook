/**
 * Highlight rules (Excel's conditional formatting) for Onedesk tables. Kept on the table so they sync with it:
 *   table.rules = [{ id, cols: [columnId], op, a, b, look, row }]   table.rulesAt = when they last changed
 * A rule colours the cells of its columns that meet it (or their whole rows, with `row`). The first rule in the list
 * that sets a colour wins, as in Excel's order of rules.
 */
import { isSection, liveRows } from './tables';
import { newId } from './cx';
import { shownText, valueOfText } from './formulas';

/** The conditions, in the order the menu shows them. `args`: how many values the rule takes. */
export const RULE_OPS = {
  gt: { label: 'Greater than', args: 1, words: 'greater than' },
  lt: { label: 'Less than', args: 1, words: 'less than' },
  between: { label: 'Between', args: 2, words: 'between' },
  eq: { label: 'Equal to', args: 1, words: 'equal to' },
  ne: { label: 'Not equal to', args: 1, words: 'not equal to' },
  contains: { label: 'Text that contains', args: 1, words: 'contains' },
  notContains: { label: 'Text that does not contain', args: 1, words: "doesn't contain" },
  starts: { label: 'Text that starts with', args: 1, words: 'starts with' },
  empty: { label: 'Empty', args: 0, words: 'is empty' },
  notEmpty: { label: 'Not empty', args: 0, words: 'is not empty' },
  past: { label: 'A date before today', args: 0, words: 'is a date before today' },
  today: { label: "Today's date", args: 0, words: 'is today' },
  future: { label: 'A date after today', args: 0, words: 'is a date after today' },
  duplicate: { label: 'Duplicate values', args: 0, words: 'appears more than once' },
  unique: { label: 'Unique values', args: 0, words: 'appears once' },
  top: { label: 'Top 10…', args: 1, words: 'is in the top', count: true },
  bottom: { label: 'Bottom 10…', args: 1, words: 'is in the bottom', count: true },
  aboveAvg: { label: 'Above average', args: 0, words: 'is above average' },
  belowAvg: { label: 'Below average', args: 0, words: 'is below average' },
};

/** The looks a rule can give, as Excel offers them; each is a cell style (see utils/cellStyle). */
export const RULE_LOOKS = {
  red: { label: 'Light red fill, dark red text', style: { fill: 'red', color: 'red' } },
  yellow: { label: 'Yellow fill, dark yellow text', style: { fill: 'yellow', color: 'amber' } },
  green: { label: 'Green fill, dark green text', style: { fill: 'green', color: 'green' } },
  blue: { label: 'Blue fill, dark blue text', style: { fill: 'blue', color: 'blue' } },
  orange: { label: 'Orange fill', style: { fill: 'orange' } },
  grey: { label: 'Grey fill, grey text', style: { fill: 'grey', color: 'grey' } },
  redText: { label: 'Red text', style: { color: 'red' } },
  bold: { label: 'Bold', style: { b: true } },
};

export const newRule = (fields) => ({ id: newId(), cols: [], op: 'gt', a: '', b: '', look: 'red', row: false, ...fields });

const todayText = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const lower = (v) => String(v ?? '').toLowerCase();

/** Whether a rule fits a value. `stats` holds what the column-wide conditions need. */
function meets(rule, value, stats) {
  const v = valueOfText(value);
  const a = valueOfText(rule.a);
  const b = valueOfText(rule.b);
  const num = typeof v === 'number';
  const cmp = (x, y) => (typeof x === 'number' && typeof y === 'number' ? x - y : lower(x).localeCompare(lower(y)));
  switch (rule.op) {
    case 'gt':
      return v != null && a != null && (num === (typeof a === 'number')) && cmp(v, a) > 0;
    case 'lt':
      return v != null && a != null && (num === (typeof a === 'number')) && cmp(v, a) < 0;
    case 'between': {
      if (v == null || a == null || b == null) return false;
      const [lo, hi] = cmp(a, b) <= 0 ? [a, b] : [b, a];
      return num === (typeof lo === 'number') && cmp(v, lo) >= 0 && cmp(v, hi) <= 0;
    }
    case 'eq':
      return v != null && cmp(v, a ?? '') === 0;
    case 'ne':
      return cmp(v ?? '', a ?? '') !== 0;
    case 'contains':
      return !!rule.a && lower(value).includes(lower(rule.a));
    case 'notContains':
      return !!rule.a && !lower(value).includes(lower(rule.a));
    case 'starts':
      return !!rule.a && lower(value).trim().startsWith(lower(rule.a).trim());
    case 'empty':
      return v == null;
    case 'notEmpty':
      return v != null;
    case 'past':
    case 'today':
    case 'future': {
      const day = /^\d{4}-\d{2}-\d{2}/.exec(String(value ?? ''))?.[0];
      if (!day) return false;
      const t = todayText();
      return rule.op === 'past' ? day < t : rule.op === 'today' ? day === t : day > t;
    }
    case 'duplicate':
      return v != null && stats.counts.get(lower(value).trim()) > 1;
    case 'unique':
      return v != null && stats.counts.get(lower(value).trim()) === 1;
    case 'top':
      return num && stats.top != null && v >= stats.top;
    case 'bottom':
      return num && stats.bottom != null && v <= stats.bottom;
    case 'aboveAvg':
      return num && stats.avg != null && v > stats.avg;
    case 'belowAvg':
      return num && stats.avg != null && v < stats.avg;
    default:
      return false;
  }
}

/**
 * The colours the rules give: Map "rowId colId" → style patch. `calc` (utils/formulas evaluateTable) lets rules look
 * at what formulas work out to.
 */
export function ruleStyles(table, calc) {
  const out = new Map();
  const rules = (table.rules || []).filter((r) => RULE_OPS[r.op] && RULE_LOOKS[r.look]);
  if (!rules.length) return out;
  const rows = liveRows(table).filter((r) => !isSection(r));
  const columns = new Map(table.columns.map((c) => [c.id, c]));
  const textOf = (row, colId) => (columns.has(colId) ? shownText(calc, row, columns.get(colId)) : '');
  const give = (key, style) => {
    const had = out.get(key) || {};
    const next = { ...had };
    for (const [k, v] of Object.entries(style)) if (!(k in had)) next[k] = v;
    out.set(key, next);
  };
  for (const rule of rules) {
    for (const colId of rule.cols.filter((c) => columns.has(c))) {
      const texts = rows.map((row) => textOf(row, colId));
      const stats = {};
      if (rule.op === 'duplicate' || rule.op === 'unique') {
        stats.counts = new Map();
        for (const t of texts) if (t.trim()) stats.counts.set(lower(t).trim(), (stats.counts.get(lower(t).trim()) || 0) + 1);
      }
      if (['top', 'bottom', 'aboveAvg', 'belowAvg'].includes(rule.op)) {
        const nums = texts.map(valueOfText).filter((n) => typeof n === 'number');
        const k = Math.max(1, Math.round(Number(rule.a) || 10));
        const sorted = [...nums].sort((x, y) => y - x);
        stats.top = sorted.length ? sorted[Math.min(k, sorted.length) - 1] : null;
        stats.bottom = sorted.length ? [...sorted].reverse()[Math.min(k, sorted.length) - 1] : null;
        stats.avg = nums.length ? nums.reduce((s, n) => s + n, 0) / nums.length : null;
      }
      const style = RULE_LOOKS[rule.look].style;
      rows.forEach((row, i) => {
        if (!meets(rule, texts[i], stats)) return;
        if (rule.row) for (const c of table.columns) give(`${row.id} ${c.id}`, style);
        else give(`${row.id} ${colId}`, style);
      });
    }
  }
  return out;
}

/** A rule in words, for the list of rules: "Status is equal to Waiting → Light red fill". */
export function describeRule(rule, table) {
  const op = RULE_OPS[rule.op];
  const names = rule.cols.map((id) => table.columns.find((c) => c.id === id)?.name).filter(Boolean).join(', ') || 'No column';
  let what = op?.words || rule.op;
  if (op?.count) what += ` ${Number(rule.a) || 10}`;
  else if (op?.args === 1) what += ` "${rule.a}"`;
  else if (op?.args === 2) what += ` ${rule.a} and ${rule.b}`;
  return `${names} ${what}`;
}

/** The table with its rules replaced. */
export const withRules = (table, rules, now) => ({ ...table, rules, rulesAt: now });
