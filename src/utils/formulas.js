/**
 * Excel-style formulas in Onedesk tables. A cell whose text starts with "=" is a formula; it is kept as typed and the
 * table shows what it works out to.
 *
 * Cells are named as in Excel: the column's letter (A = first column) and the row's number in the table's own order
 * (headings count as rows; sorting or filtering the view doesn't change the names). A1, $A$1, A1:B5, B:B.
 * Operators + - * / ^ & = <> < > <= >= and %, text in "quotes", TRUE / FALSE, and the functions in FUNCTIONS.
 */
import { cellText, isSection, liveRows } from './tables';

export const isFormula = (v) => typeof v === 'string' && /^=\s*\S/.test(v);

/** A, B, … Z, AA, AB … for column index 0, 1, … */
export function columnLetter(i) {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}
const letterIndex = (letters) => [...letters.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;

/** A cell's name: row index r (0-based, table order) and column index c. */
export const cellName = (r, c) => `${columnLetter(c)}${r + 1}`;

/* ---------- Values ---------- */

class FormulaError {
  constructor(code) {
    this.code = code;
  }
  toString() {
    return this.code;
  }
}
const ERR = {
  value: new FormulaError('#VALUE!'),
  div0: new FormulaError('#DIV/0!'),
  ref: new FormulaError('#REF!'),
  name: new FormulaError('#NAME?'),
  na: new FormulaError('#N/A'),
  num: new FormulaError('#NUM!'),
  circ: new FormulaError('#CIRC!'),
};
const isErr = (v) => v instanceof FormulaError;

// A range: the cells' values, row by row.
class Range {
  constructor(rows) {
    this.rows = rows;
  }
  get flat() {
    return this.rows.flat();
  }
}

const NUMERIC = /^[-+]?(\d{1,3}(,\d{3})+|\d+)?(\.\d+)?(e[-+]?\d+)?%?$/i;
/** A cell's text as a value: a number when it reads as one, otherwise the text (null when empty). */
export function valueOfText(text) {
  const t = String(text ?? '').trim();
  if (!t) return null;
  if (/\d/.test(t) && NUMERIC.test(t)) {
    const n = Number(t.replace(/,/g, '').replace(/%$/, ''));
    if (Number.isFinite(n)) return t.endsWith('%') ? n / 100 : n;
  }
  return t;
}

function toNumber(v) {
  if (isErr(v)) return v;
  if (v instanceof Range) return v.flat.length === 1 ? toNumber(v.flat[0]) : ERR.value;
  if (v == null || v === '') return 0;
  if (typeof v === 'number') return v;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const n = valueOfText(v);
  return typeof n === 'number' ? n : ERR.value;
}
const tidyNumber = (n) => (Number.isInteger(n) ? n : Number(n.toPrecision(12)));
function toText(v) {
  if (isErr(v)) return v;
  if (v instanceof Range) return v.flat.length === 1 ? toText(v.flat[0]) : ERR.value;
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'TRUE' : 'FALSE';
  if (typeof v === 'number') return String(tidyNumber(v));
  return String(v);
}
function toBool(v) {
  if (isErr(v)) return v;
  if (v instanceof Range) return v.flat.length === 1 ? toBool(v.flat[0]) : ERR.value;
  if (typeof v === 'boolean') return v;
  if (v == null || v === '') return false;
  if (typeof v === 'number') return v !== 0;
  const t = String(v).toUpperCase();
  if (t === 'TRUE') return true;
  if (t === 'FALSE') return false;
  return ERR.value;
}
const scalar = (v) => (v instanceof Range ? (v.flat.length === 1 ? v.flat[0] : ERR.value) : v);

/* ---------- Reading a formula ---------- */

const TOKEN = new RegExp(
  [
    '(?<space>\\s+)',
    '(?<str>"(?:[^"]|"")*")',
    '(?<err>#(?:REF!|DIV\\/0!|N\\/A|NAME\\?|VALUE!|NUM!|NULL!|CIRC!))',
    '(?<range>\\$?[A-Za-z]{1,3}\\$?\\d+:\\$?[A-Za-z]{1,3}\\$?\\d+|\\$?[A-Za-z]{1,3}:\\$?[A-Za-z]{1,3}(?![\\w(]))',
    '(?<ref>\\$?[A-Za-z]{1,3}\\$?\\d+(?![\\w(]))',
    '(?<num>\\d+(?:\\.\\d+)?(?:[eE][-+]?\\d+)?|\\.\\d+)',
    '(?<name>[A-Za-z_][A-Za-z0-9_.]*)',
    '(?<op><=|>=|<>|[-+*/^&=<>%(),;])',
  ].join('|'),
  'y',
);

function tokens(src) {
  const out = [];
  TOKEN.lastIndex = 0;
  while (TOKEN.lastIndex < src.length) {
    const at = TOKEN.lastIndex;
    const m = TOKEN.exec(src);
    if (!m) throw ERR.name;
    const [kind, text] = Object.entries(m.groups).find(([, v]) => v !== undefined);
    if (kind !== 'space') out.push({ kind, text, at });
  }
  return out;
}

function parse(src) {
  const list = tokens(src);
  let i = 0;
  const peek = () => list[i];
  const take = () => list[i++];
  const isOp = (t, ...ops) => t && t.kind === 'op' && ops.includes(t.text);
  const expect = (text) => {
    if (!isOp(peek(), text)) throw ERR.name;
    take();
  };
  const binary = (next, ops) => () => {
    let left = next();
    while (isOp(peek(), ...ops)) {
      const op = take().text;
      left = { t: 'bin', op, left, right: next() };
    }
    return left;
  };
  const primary = () => {
    const t = take();
    if (!t) throw ERR.name;
    if (t.kind === 'num') return { t: 'val', v: Number(t.text) };
    if (t.kind === 'str') return { t: 'val', v: t.text.slice(1, -1).replace(/""/g, '"') };
    // An error written in the formula, like #REF! where a deleted row was named.
    if (t.kind === 'err') return { t: 'val', v: Object.values(ERR).find((e) => e.code === t.text) || new FormulaError(t.text) };
    if (t.kind === 'ref') return { t: 'ref', ref: t.text };
    if (t.kind === 'range') return { t: 'range', ref: t.text };
    if (t.kind === 'name') {
      const up = t.text.toUpperCase();
      if (isOp(peek(), '(')) {
        take();
        const args = [];
        if (!isOp(peek(), ')')) {
          for (;;) {
            args.push(isOp(peek(), ',', ';', ')') ? { t: 'val', v: null } : compare());
            if (isOp(peek(), ',', ';')) take();
            else break;
          }
        }
        expect(')');
        return { t: 'call', name: up, args };
      }
      if (up === 'TRUE' || up === 'FALSE') return { t: 'val', v: up === 'TRUE' };
      throw ERR.name;
    }
    if (isOp(t, '(')) {
      const e = compare();
      expect(')');
      return e;
    }
    if (isOp(t, '-', '+')) return { t: 'neg', minus: t.text === '-', e: power() };
    throw ERR.name;
  };
  const postfix = () => {
    let e = primary();
    while (isOp(peek(), '%')) {
      take();
      e = { t: 'pct', e };
    }
    return e;
  };
  const power = binary(postfix, ['^']);
  const product = binary(power, ['*', '/']);
  const sum = binary(product, ['+', '-']);
  const concat = binary(sum, ['&']);
  const compare = binary(concat, ['=', '<>', '<', '>', '<=', '>=']);
  const tree = compare();
  if (i < list.length) throw ERR.name;
  return tree;
}

const parsed = new Map();
function treeOf(formula) {
  if (!parsed.has(formula)) {
    let tree;
    try {
      tree = parse(formula.replace(/^\s*=/, ''));
    } catch (e) {
      tree = { t: 'err', e: isErr(e) ? e : ERR.name };
    }
    if (parsed.size > 2000) parsed.clear();
    parsed.set(formula, tree);
  }
  return parsed.get(formula);
}

const REF = /^\$?([A-Za-z]{1,3})\$?(\d+)$/;
const parseRef = (ref) => {
  const m = REF.exec(ref);
  return m ? { r: Number(m[2]) - 1, c: letterIndex(m[1]) } : null;
};

/* ---------- Working it out ---------- */

function compareValues(a, b) {
  const rank = (v) => (typeof v === 'number' ? 0 : typeof v === 'string' ? 1 : 2);
  if (a == null) a = typeof b === 'string' ? '' : typeof b === 'boolean' ? false : 0;
  if (b == null) b = typeof a === 'string' ? '' : typeof a === 'boolean' ? false : 0;
  if (rank(a) !== rank(b)) return rank(a) - rank(b);
  if (typeof a === 'string') return a.toLowerCase().localeCompare(b.toLowerCase());
  return a === b ? 0 : a < b ? -1 : 1;
}

/** COUNTIF-style criteria: ">5", "<>done", "=x", "x", with * and ? in text. */
function criterion(c) {
  if (typeof c === 'number' || typeof c === 'boolean') return (v) => compareValues(v, c) === 0 && v != null;
  const m = /^(<=|>=|<>|=|<|>)?(.*)$/s.exec(String(c ?? ''));
  const op = m[1] || '=';
  const raw = m[2];
  const want = valueOfText(raw);
  if (typeof want === 'string' && (op === '=' || op === '<>') && /[*?]/.test(want)) {
    const re = new RegExp(`^${want.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.')}$`, 'i');
    return op === '=' ? (v) => re.test(toText(v)) : (v) => !re.test(toText(v));
  }
  if (raw === '' && op === '=') return (v) => v == null || v === '';
  if (raw === '' && op === '<>') return (v) => !(v == null || v === '');
  return (v) => {
    if (op !== '=' && op !== '<>' && (v == null || typeof v !== typeof want)) return false;
    const d = compareValues(v, want);
    return { '=': d === 0, '<>': d !== 0, '<': d < 0, '>': d > 0, '<=': d <= 0, '>=': d >= 0 }[op];
  };
}

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const dayNumber = (v) => {
  const t = toText(v);
  if (isErr(t)) return t;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 86400000 : ERR.value;
};

const numbersIn = (args) => args.flatMap((a) => (a instanceof Range ? a.flat.filter((v) => typeof v === 'number') : [toNumber(a)]));
const firstErr = (list) => list.find(isErr);
const round = (n, d, how) => {
  const f = 10 ** d;
  const x = n * f;
  const r = how === 'up' ? Math.sign(x) * Math.ceil(Math.abs(x) - 1e-9) : how === 'down' ? Math.trunc(x) : Math.sign(x) * Math.round(Math.abs(x));
  return r / f;
};
const textArgs = (args) => args.flatMap((a) => (a instanceof Range ? a.flat : [a])).map(toText);

/** The functions, with the short help the Formulas tab shows. */
export const FUNCTION_HELP = {
  SUM: ['Math', 'SUM(numbers…)', 'Adds them up'],
  AVERAGE: ['Math', 'AVERAGE(numbers…)', 'The average'],
  MIN: ['Math', 'MIN(numbers…)', 'The smallest'],
  MAX: ['Math', 'MAX(numbers…)', 'The largest'],
  ROUND: ['Math', 'ROUND(number, digits)', 'Rounds to that many decimals'],
  ROUNDUP: ['Math', 'ROUNDUP(number, digits)', 'Rounds away from zero'],
  ROUNDDOWN: ['Math', 'ROUNDDOWN(number, digits)', 'Rounds towards zero'],
  ABS: ['Math', 'ABS(number)', 'Without its sign'],
  INT: ['Math', 'INT(number)', 'Down to a whole number'],
  MOD: ['Math', 'MOD(number, divisor)', 'What is left after dividing'],
  POWER: ['Math', 'POWER(number, power)', 'Raised to a power'],
  SQRT: ['Math', 'SQRT(number)', 'Square root'],
  COUNT: ['Count', 'COUNT(cells…)', 'How many numbers'],
  COUNTA: ['Count', 'COUNTA(cells…)', 'How many cells are not empty'],
  COUNTBLANK: ['Count', 'COUNTBLANK(cells)', 'How many cells are empty'],
  COUNTIF: ['Count', 'COUNTIF(cells, "criteria")', 'How many match, e.g. ">5" or "Done"'],
  SUMIF: ['Count', 'SUMIF(cells, "criteria", [sum cells])', 'Adds up where they match'],
  AVERAGEIF: ['Count', 'AVERAGEIF(cells, "criteria", [average cells])', 'The average where they match'],
  IF: ['Logical', 'IF(test, if true, [if false])', 'One of two values'],
  IFERROR: ['Logical', 'IFERROR(value, if error)', 'Another value when it fails'],
  AND: ['Logical', 'AND(tests…)', 'TRUE when all are true'],
  OR: ['Logical', 'OR(tests…)', 'TRUE when any is true'],
  NOT: ['Logical', 'NOT(test)', 'The opposite'],
  ISBLANK: ['Logical', 'ISBLANK(cell)', 'TRUE when it is empty'],
  ISNUMBER: ['Logical', 'ISNUMBER(value)', 'TRUE when it is a number'],
  CONCAT: ['Text', 'CONCAT(texts…)', 'Joins them'],
  CONCATENATE: ['Text', 'CONCATENATE(texts…)', 'Joins them'],
  TEXTJOIN: ['Text', 'TEXTJOIN(between, skip empty, texts…)', 'Joins them with a separator'],
  LEFT: ['Text', 'LEFT(text, [count])', 'The first characters'],
  RIGHT: ['Text', 'RIGHT(text, [count])', 'The last characters'],
  MID: ['Text', 'MID(text, start, count)', 'Characters from the middle'],
  LEN: ['Text', 'LEN(text)', 'How many characters'],
  UPPER: ['Text', 'UPPER(text)', 'IN CAPITALS'],
  LOWER: ['Text', 'LOWER(text)', 'in small letters'],
  PROPER: ['Text', 'PROPER(text)', 'Each Word Capitalised'],
  TRIM: ['Text', 'TRIM(text)', 'Without extra spaces'],
  VALUE: ['Text', 'VALUE(text)', 'The number in it'],
  VLOOKUP: ['Lookup', 'VLOOKUP(find, table, column number, [FALSE])', 'Finds a row and gives one of its cells'],
  XLOOKUP: ['Lookup', 'XLOOKUP(find, look in, give from, [if not found])', 'Finds and gives the matching cell'],
  MATCH: ['Lookup', 'MATCH(find, cells, [0])', 'Where it is in the cells'],
  INDEX: ['Lookup', 'INDEX(cells, row, [column])', 'The cell at that place'],
  TODAY: ['Date', 'TODAY()', "Today's date"],
  NOW: ['Date', 'NOW()', 'Date and time now'],
  DAYS: ['Date', 'DAYS(end date, start date)', 'Days between two dates'],
  YEAR: ['Date', 'YEAR(date)', 'The year'],
  MONTH: ['Date', 'MONTH(date)', 'The month (1-12)'],
  DAY: ['Date', 'DAY(date)', 'The day of the month'],
};

const LAZY = new Set(['IF', 'IFERROR']);

const FUNCTIONS = {
  SUM: (a) => firstErr(numbersIn(a)) || numbersIn(a).reduce((s, n) => s + n, 0),
  AVERAGE: (a) => {
    const n = numbersIn(a);
    return firstErr(n) || (n.length ? n.reduce((s, x) => s + x, 0) / n.length : ERR.div0);
  },
  MIN: (a) => firstErr(numbersIn(a)) || (numbersIn(a).length ? Math.min(...numbersIn(a)) : 0),
  MAX: (a) => firstErr(numbersIn(a)) || (numbersIn(a).length ? Math.max(...numbersIn(a)) : 0),
  ROUND: ([n, d]) => (isErr(toNumber(n)) ? toNumber(n) : round(toNumber(n), toNumber(d ?? 0) || 0)),
  ROUNDUP: ([n, d]) => (isErr(toNumber(n)) ? toNumber(n) : round(toNumber(n), toNumber(d ?? 0) || 0, 'up')),
  ROUNDDOWN: ([n, d]) => (isErr(toNumber(n)) ? toNumber(n) : round(toNumber(n), toNumber(d ?? 0) || 0, 'down')),
  ABS: ([n]) => (isErr(toNumber(n)) ? toNumber(n) : Math.abs(toNumber(n))),
  INT: ([n]) => (isErr(toNumber(n)) ? toNumber(n) : Math.floor(toNumber(n))),
  MOD: ([n, d]) => {
    const [x, y] = [toNumber(n), toNumber(d)];
    if (isErr(x) || isErr(y)) return isErr(x) ? x : y;
    return y === 0 ? ERR.div0 : x - y * Math.floor(x / y);
  },
  POWER: ([n, p]) => {
    const [x, y] = [toNumber(n), toNumber(p)];
    return isErr(x) ? x : isErr(y) ? y : x ** y;
  },
  SQRT: ([n]) => {
    const x = toNumber(n);
    return isErr(x) ? x : x < 0 ? ERR.num : Math.sqrt(x);
  },
  COUNT: (a) => a.flatMap((x) => (x instanceof Range ? x.flat : [x])).filter((v) => typeof v === 'number').length,
  COUNTA: (a) => a.flatMap((x) => (x instanceof Range ? x.flat : [x])).filter((v) => v != null && v !== '').length,
  COUNTBLANK: (a) => a.flatMap((x) => (x instanceof Range ? x.flat : [x])).filter((v) => v == null || v === '').length,
  COUNTIF: ([r, c]) => (r instanceof Range ? r.flat.filter(criterion(scalar(c))).length : ERR.value),
  SUMIF: ([r, c, s]) => {
    if (!(r instanceof Range)) return ERR.value;
    const test = criterion(scalar(c));
    const take = s instanceof Range ? s.flat : r.flat;
    return r.flat.reduce((sum, v, i) => (test(v) && typeof take[i] === 'number' ? sum + take[i] : sum), 0);
  },
  AVERAGEIF: ([r, c, s]) => {
    if (!(r instanceof Range)) return ERR.value;
    const test = criterion(scalar(c));
    const take = s instanceof Range ? s.flat : r.flat;
    const hits = r.flat.flatMap((v, i) => (test(v) && typeof take[i] === 'number' ? [take[i]] : []));
    return hits.length ? hits.reduce((x, y) => x + y, 0) / hits.length : ERR.div0;
  },
  IF: ([test, yes, no], run) => {
    const t = toBool(run(test));
    if (isErr(t)) return t;
    return t ? (yes ? run(yes) : true) : no ? run(no) : false;
  },
  IFERROR: ([v, alt], run) => {
    const x = run(v);
    return isErr(x) ? (alt ? run(alt) : '') : x;
  },
  AND: (a) => {
    const all = a.flatMap((x) => (x instanceof Range ? x.flat.filter((v) => v != null) : [x])).map(toBool);
    return firstErr(all) || all.every(Boolean);
  },
  OR: (a) => {
    const all = a.flatMap((x) => (x instanceof Range ? x.flat.filter((v) => v != null) : [x])).map(toBool);
    return firstErr(all) || all.some(Boolean);
  },
  NOT: ([v]) => {
    const b = toBool(v);
    return isErr(b) ? b : !b;
  },
  ISBLANK: ([v]) => {
    const x = scalar(v);
    return x == null || x === '';
  },
  ISNUMBER: ([v]) => typeof scalar(v) === 'number',
  CONCAT: (a) => firstErr(textArgs(a)) || textArgs(a).join(''),
  CONCATENATE: (a) => firstErr(textArgs(a)) || textArgs(a).join(''),
  TEXTJOIN: ([sep, skip, ...rest]) => {
    const parts = textArgs(rest);
    const s = toText(sep);
    return firstErr([...parts, s]) || parts.filter((p) => !toBool(skip ?? true) || p !== '').join(s);
  },
  LEFT: ([t, n]) => (isErr(toText(t)) ? toText(t) : toText(t).slice(0, n == null ? 1 : toNumber(n))),
  RIGHT: ([t, n]) => {
    const s = toText(t);
    const k = n == null ? 1 : toNumber(n);
    return isErr(s) ? s : k <= 0 ? '' : s.slice(-k);
  },
  MID: ([t, start, n]) => (isErr(toText(t)) ? toText(t) : toText(t).substr(toNumber(start) - 1, toNumber(n))),
  LEN: ([t]) => (isErr(toText(t)) ? toText(t) : toText(t).length),
  UPPER: ([t]) => (isErr(toText(t)) ? toText(t) : toText(t).toUpperCase()),
  LOWER: ([t]) => (isErr(toText(t)) ? toText(t) : toText(t).toLowerCase()),
  PROPER: ([t]) => (isErr(toText(t)) ? toText(t) : toText(t).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (_, a, b) => a + b.toUpperCase())),
  TRIM: ([t]) => (isErr(toText(t)) ? toText(t) : toText(t).replace(/\s+/g, ' ').trim()),
  VALUE: ([t]) => toNumber(scalar(t)),
  VLOOKUP: ([find, table, col]) => {
    if (!(table instanceof Range)) return ERR.value;
    const k = toNumber(col);
    if (isErr(k) || k < 1 || k > (table.rows[0]?.length || 0)) return ERR.ref;
    const want = scalar(find);
    const row = table.rows.find((r) => r[0] != null && compareValues(r[0], want) === 0);
    return row ? row[k - 1] : ERR.na;
  },
  XLOOKUP: ([find, look, give, missing]) => {
    if (!(look instanceof Range) || !(give instanceof Range)) return ERR.value;
    const want = scalar(find);
    const i = look.flat.findIndex((v) => v != null && compareValues(v, want) === 0);
    return i >= 0 ? give.flat[i] ?? null : missing !== undefined ? scalar(missing) : ERR.na;
  },
  MATCH: ([find, look]) => {
    if (!(look instanceof Range)) return ERR.value;
    const want = scalar(find);
    const i = look.flat.findIndex((v) => v != null && compareValues(v, want) === 0);
    return i >= 0 ? i + 1 : ERR.na;
  },
  INDEX: ([cells, r, c]) => {
    if (!(cells instanceof Range)) return ERR.value;
    const single = cells.rows.length === 1;
    const ri = toNumber(r);
    const ci = c == null ? 1 : toNumber(c);
    if (isErr(ri) || isErr(ci)) return ERR.value;
    const row = single && c == null ? cells.rows[0] : cells.rows[ri - 1];
    const v = single && c == null ? row?.[ri - 1] : row?.[ci - 1];
    return v === undefined ? ERR.ref : v;
  },
  TODAY: () => today(),
  NOW: () => {
    const d = new Date();
    return `${today()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  },
  DAYS: ([end, start]) => {
    const [a, b] = [dayNumber(scalar(end)), dayNumber(scalar(start))];
    return isErr(a) ? a : isErr(b) ? b : a - b;
  },
  YEAR: ([d]) => (isErr(dayNumber(scalar(d))) ? ERR.value : Number(toText(scalar(d)).slice(0, 4))),
  MONTH: ([d]) => (isErr(dayNumber(scalar(d))) ? ERR.value : Number(toText(scalar(d)).slice(5, 7))),
  DAY: ([d]) => (isErr(dayNumber(scalar(d))) ? ERR.value : Number(toText(scalar(d)).slice(8, 10))),
};

/**
 * Works out every formula in a table. Returns { get(rowId, colId) → { value, text, error, formula } | null } for
 * formula cells (null for others), and `rowIndex` (row id → its number - 1) for naming cells.
 */
export function evaluateTable(table) {
  const rows = liveRows(table);
  const columns = table.columns;
  const rowIndex = new Map(rows.map((r, i) => [r.id, i]));
  const done = new Map();
  const busy = new Set();

  const raw = (r, c) => {
    const row = rows[r];
    const column = columns[c];
    if (!row || !column || isSection(row)) return undefined;
    return row.cells?.[column.id];
  };
  const valueAt = (r, c) => {
    if (c < 0 || c >= columns.length || r < 0) return ERR.ref;
    const v = raw(r, c);
    if (isFormula(v)) return result(r, c).value;
    if (columns[c].type === 'status' || columns[c].type === 'date') return cellText(columns[c], v) || null;
    return valueOfText(cellText(columns[c], v));
  };
  const rangeOf = (ref) => {
    const [a, b] = ref.split(':');
    let from = parseRef(a);
    let to = parseRef(b);
    if (!from) {
      const c1 = letterIndex(a.replace(/\$/g, ''));
      const c2 = letterIndex(b.replace(/\$/g, ''));
      from = { r: 0, c: c1 };
      to = { r: rows.length - 1, c: c2 };
    }
    const [r0, r1] = [Math.min(from.r, to.r), Math.max(from.r, to.r)];
    const [c0, c1] = [Math.min(from.c, to.c), Math.max(from.c, to.c)];
    if (c0 < 0 || c1 >= columns.length) return ERR.ref;
    const out = [];
    for (let r = r0; r <= Math.min(r1, Math.max(rows.length - 1, r0)); r += 1) {
      const line = [];
      for (let c = c0; c <= c1; c += 1) {
        const v = valueAt(r, c);
        if (isErr(v)) return v;
        line.push(v);
      }
      out.push(line);
    }
    return new Range(out);
  };
  const run = (node) => {
    switch (node.t) {
      case 'val':
        return node.v;
      case 'err':
        return node.e;
      case 'ref': {
        const at = parseRef(node.ref);
        return at ? valueAt(at.r, at.c) : ERR.ref;
      }
      case 'range':
        return rangeOf(node.ref);
      case 'neg': {
        const n = toNumber(run(node.e));
        return isErr(n) ? n : node.minus ? -n : n;
      }
      case 'pct': {
        const n = toNumber(run(node.e));
        return isErr(n) ? n : n / 100;
      }
      case 'call': {
        const fn = FUNCTIONS[node.name];
        if (!fn) return ERR.name;
        if (LAZY.has(node.name)) return fn(node.args, run);
        const args = node.args.map(run);
        const bad = args.find(isErr);
        if (bad && node.name !== 'ISBLANK' && node.name !== 'ISNUMBER') return bad;
        return fn(args, run);
      }
      case 'bin': {
        const a = scalar(run(node.left));
        const b = scalar(run(node.right));
        if (isErr(a)) return a;
        if (isErr(b)) return b;
        if (node.op === '&') return toText(a) + toText(b);
        if (['=', '<>', '<', '>', '<=', '>='].includes(node.op)) {
          const d = compareValues(a, b);
          return { '=': d === 0, '<>': d !== 0, '<': d < 0, '>': d > 0, '<=': d <= 0, '>=': d >= 0 }[node.op];
        }
        const [x, y] = [toNumber(a), toNumber(b)];
        if (isErr(x)) return x;
        if (isErr(y)) return y;
        if (node.op === '+') return x + y;
        if (node.op === '-') return x - y;
        if (node.op === '*') return x * y;
        if (node.op === '/') return y === 0 ? ERR.div0 : x / y;
        if (node.op === '^') return x ** y;
        return ERR.value;
      }
      default:
        return ERR.value;
    }
  };
  function result(r, c) {
    const key = `${r}:${c}`;
    if (done.has(key)) return done.get(key);
    if (busy.has(key)) return { value: ERR.circ };
    busy.add(key);
    let value;
    try {
      value = scalar(run(treeOf(raw(r, c))));
    } catch {
      value = ERR.value;
    }
    busy.delete(key);
    const out = {
      formula: raw(r, c),
      value: isErr(value) ? value : value ?? null,
      error: isErr(value) ? value.code : null,
      text: isErr(value) ? value.code : toText(value ?? ''),
    };
    done.set(key, out);
    return out;
  }
  return {
    rowIndex,
    get(rowId, colId) {
      const r = rowIndex.get(rowId);
      const c = columns.findIndex((x) => x.id === colId);
      if (r === undefined || c < 0 || !isFormula(raw(r, c))) return null;
      return result(r, c);
    },
  };
}

/** The text a cell shows: what its formula works out to, or its own text. */
export function shownText(calc, row, column) {
  const f = calc?.get(row.id, column.id);
  return f ? f.text : cellText(column, row.cells?.[column.id]);
}

/**
 * The formula moved by dr rows and dc columns, as Excel does when you fill or copy it: names without $ move,
 * $A$1 stays. A name moved off the table becomes #REF!.
 */
/**
 * `formula` with every cell name rewritten by `move`: move({ c, r, absC, absR, end }) with c 0-based, r 1-based (null in
 * a whole column such as B:B) and `end` 'first' or 'last' in a range (else undefined) gives { c, r } for the new name,
 * '#REF!' when it has none any more, or null when it can't be said (the whole result is then null). Names inside
 * "text" and function names are left alone.
 */
/**
 * A formula that can go between Onedesk and Excel as one: Onedesk can read it, and it names no other sheet
 * (Sheet2!A1), Excel table column (Table1[Total]) or array ({1,2}). Other formulas stay on their own side.
 */
export function isPortableFormula(formula) {
  if (!isFormula(formula)) return false;
  if (/[![\]{}]/.test(formula.replace(/"(?:[^"]|"")*"/g, '').replace(/#(?:REF!|DIV\/0!|N\/A|NAME\?|VALUE!|NUM!|NULL!|CIRC!)/g, ''))) return false;
  return treeOf(formula).t !== 'err';
}

export function mapRefs(formula, move) {
  let failed = false;
  const one = (ref, end) =>
    ref.replace(/^(\$?)([A-Za-z]{1,3})(\$?)(\d*)$/, (all, absC, letters, absR, digits) => {
      const to = move({ c: letterIndex(letters), r: digits === '' ? null : Number(digits), absC: !!absC, absR: !!absR, end });
      if (to === '#REF!') return to;
      if (!to) {
        failed = true;
        return all;
      }
      return `${absC}${columnLetter(to.c)}${digits === '' ? '' : `${absR}${to.r}`}`;
    });
  let out = '';
  let last = 0;
  const re = /"(?:[^"]|"")*"|(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3})(?![\w(])/g;
  for (let m = re.exec(formula); m; m = re.exec(formula)) {
    if (!m[1]) continue;
    // A function name or TRUE/FALSE isn't followed by a digit, and names like LOG10 are calls: (?![\w(]) keeps those out.
    const before = formula[m.index - 1];
    if (before && /[A-Za-z0-9_.!]/.test(before)) continue; // also leaves names on other sheets (Sheet2!A1) alone
    const parts = m[1].split(':');
    const moved = parts.length === 2 ? [one(parts[0], 'first'), one(parts[1], 'last')] : [one(parts[0])];
    out += formula.slice(last, m.index) + (moved.includes('#REF!') ? '#REF!' : moved.join(':'));
    last = m.index + m[1].length;
  }
  return failed ? null : out + formula.slice(last);
}

/**
 * After rows or columns were added, deleted or moved (`before` → `after`), every formula the change didn't write keeps
 * naming the same cells, as in Excel: names move with their rows and columns, a name whose row or column is gone
 * becomes #REF!, and a range whose first or last row went shrinks to the rows left. `all`: also formulas that changed
 * (they were written against `before`'s places).
 */
export function reanchorFormulas(before, after, now, { all = false } = {}) {
  if (!after?.rows || !before?.rows) return after;
  const oldRows = liveRows(before).map((r) => r.id);
  const newRows = liveRows(after).map((r) => r.id);
  const oldCols = before.columns.map((c) => c.id);
  const newCols = after.columns.map((c) => c.id);
  const same = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);
  if (same(oldRows, newRows) && same(oldCols, newCols)) return after;
  const rowAt = new Map(newRows.map((id, i) => [id, i]));
  const colAt = new Map(newCols.map((id, i) => [id, i]));
  const kept = (i) => rowAt.has(oldRows[i]);
  const move = ({ c, r, end }) => {
    const nc = c < oldCols.length ? colAt.get(oldCols[c]) : c + newCols.length - oldCols.length;
    if (nc === undefined || nc < 0) return '#REF!';
    if (r === null) return { c: nc, r: null };
    if (r > oldRows.length) return { c: nc, r: Math.max(1, r + newRows.length - oldRows.length) }; // below the table
    let i = r - 1;
    if (!kept(i) && end) {
      // A range's end row went: the range keeps the rows it still has.
      const step = end === 'first' ? 1 : -1;
      while (i >= 0 && i < oldRows.length && !kept(i)) i += step;
      if (i < 0 || i >= oldRows.length) return '#REF!';
    }
    return kept(i) ? { c: nc, r: rowAt.get(oldRows[i]) + 1 } : '#REF!';
  };
  const was = new Map(before.rows.map((r) => [r.id, r]));
  const wasLive = new Set(oldRows);
  let changed = false;
  const rows = after.rows.map((row) => {
    // A row that wasn't in the table (new, or back from being deleted) keeps its formulas as they were written.
    if (!row.cells || row.deletedAt || !wasLive.has(row.id)) return row;
    let cells = null;
    for (const [colId, v] of Object.entries(row.cells)) {
      if (!isFormula(v) || (!all && was.get(row.id)?.cells?.[colId] !== v)) continue;
      const next = mapRefs(v, move);
      if (next && next !== v) (cells ||= { ...row.cells })[colId] = next;
    }
    if (!cells) return row;
    changed = true;
    return { ...row, cells, updatedAt: now };
  });
  return changed ? { ...after, rows } : after;
}

/** `formula` as it reads when copied dr rows down and dc columns right; $ keeps a name fixed, and one moved off the sheet becomes #REF!. */
export function shiftFormula(formula, dr, dc) {
  if (!isFormula(formula) || (!dr && !dc)) return formula;
  return shiftRefs(formula, dr, dc);
}

function shiftRefs(formula, dr, dc) {
  const re = /"(?:[^"]|"")*"|(\$?[A-Za-z]{1,3}\$?\d+(?::\$?[A-Za-z]{1,3}\$?\d+)?|\$?[A-Za-z]{1,3}:\$?[A-Za-z]{1,3})(?![\w(])/g;
  return formula.replace(re, (all, ref, at) => {
    if (!ref || (at > 0 && /[A-Za-z0-9_.!]/.test(formula[at - 1]))) return all;
    return ref.split(':').map((one) =>
      one.replace(/^(\$?)([A-Za-z]{1,3})(\$?)(\d*)$/, (x, absC, letters, absR, digits) => {
        const c = absC ? letterIndex(letters) : letterIndex(letters) + dc;
        const r = digits === '' ? null : absR ? Number(digits) : Number(digits) + dr;
        if (c < 0 || (r !== null && r < 1)) return '#REF!';
        return `${absC}${columnLetter(c)}${digits === '' ? '' : `${absR}${r}`}`;
      })).join(':');
  });
}

/**
 * The table with each formula replaced by what it works out to (for Excel files and shares). `rows`: only these rows
 * (a filtered export), still worked out against the whole table so the names keep pointing where they should.
 */
export function withResults(table, rows = table.rows) {
  if (!table.rows.some((r) => r.cells && Object.values(r.cells).some(isFormula))) return rows === table.rows ? table : { ...table, rows };
  const calc = evaluateTable(table);
  return {
    ...table,
    rows: rows.map((row) => {
      if (!row.cells || !Object.values(row.cells).some(isFormula)) return row;
      const cells = { ...row.cells };
      for (const [colId, v] of Object.entries(cells)) if (isFormula(v)) cells[colId] = calc.get(row.id, colId)?.text ?? '';
      return { ...row, cells };
    }),
  };
}
