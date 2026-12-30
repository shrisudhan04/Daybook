/**
 * Excel-style formatting for Onedesk tables, kept on each row so it syncs with the row:
 *   row.styles = { [columnId]: { b, i, u, s, color, fill, font, size, align, valign, wrap, border, fmt, dp, cur } }
 *   row.fill   = a colour name for the whole row
 * Colours are stored by name (see TEXT_COLORS / FILL_COLORS) so each theme can show them well.
 */
import { isSection } from './tables';

export const TEXT_COLORS = {
  red: '#d94a4a',
  orange: '#d9822b',
  amber: '#b88a00',
  green: '#1f9d6b',
  teal: '#139aa6',
  blue: '#3a5bd9',
  violet: '#7a4fd9',
  pink: '#d94a8c',
  grey: '#8a94ab',
};
export const FILL_COLORS = {
  yellow: 'rgba(245, 205, 60, 0.32)',
  orange: 'rgba(240, 150, 60, 0.24)',
  red: 'rgba(230, 80, 80, 0.2)',
  pink: 'rgba(220, 80, 150, 0.18)',
  violet: 'rgba(122, 79, 217, 0.17)',
  blue: 'rgba(58, 91, 217, 0.16)',
  teal: 'rgba(19, 154, 166, 0.18)',
  green: 'rgba(31, 157, 107, 0.18)',
  grey: 'rgba(138, 148, 171, 0.2)',
};
export const FONTS = {
  '': 'Onest (Onedesk)',
  arial: 'Arial',
  calibri: 'Calibri',
  comic: 'Comic Sans',
  courier: 'Courier New',
  georgia: 'Georgia',
  handwriting: 'Handwriting',
  inter: 'Inter',
  code: 'JetBrains Mono',
  lato: 'Lato',
  merriweather: 'Merriweather',
  montserrat: 'Montserrat',
  nunito: 'Nunito',
  opensans: 'Open Sans',
  poppins: 'Poppins',
  roboto: 'Roboto',
  times: 'Times New Roman',
  serif: 'Serif',
  mono: 'Monospace',
  system: 'System',
};
/**
 * The fonts behind the names. Those that come with Windows and can't be shipped have a free twin of the same widths
 * after them (Carlito for Calibri, say), which comes with Onedesk (styles/tableFonts.css) for phones.
 */
export const FONT_FAMILY = {
  arial: 'Arial, Arimo, sans-serif',
  calibri: 'Calibri, Carlito, sans-serif',
  comic: "'Comic Sans MS', 'Comic Neue', cursive",
  courier: "'Courier New', Cousine, monospace",
  georgia: 'Georgia, Gelasio, serif',
  handwriting: 'Caveat, cursive',
  inter: 'Inter, sans-serif',
  code: "'JetBrains Mono', monospace",
  lato: 'Lato, sans-serif',
  merriweather: 'Merriweather, serif',
  montserrat: 'Montserrat, sans-serif',
  nunito: 'Nunito, sans-serif',
  opensans: "'Open Sans', sans-serif",
  poppins: 'Poppins, sans-serif',
  roboto: 'Roboto, sans-serif',
  times: "'Times New Roman', Tinos, serif",
  serif: 'var(--font-display, Georgia, serif)',
  mono: 'ui-monospace, Consolas, monospace',
  system: 'system-ui, sans-serif',
};
export const SIZES = [10, 11, 12, 13, 14, 16, 18, 20, 24, 28];
export const DEFAULT_SIZE = 13;
export const FORMATS = { '': 'General', number: 'Number', percent: 'Percent', currency: 'Currency', text: 'Text' };
export const CURRENCIES = ['AED', 'USD', 'EUR', 'GBP', 'INR'];

const KEYS = ['b', 'i', 'u', 's', 'color', 'fill', 'font', 'size', 'align', 'valign', 'wrap', 'border', 'fmt', 'dp', 'cur'];

/** The style of one cell ({} when it has none). */
export const styleOf = (row, colId) => row?.styles?.[colId] || {};

function tidyStyle(style) {
  const out = {};
  for (const k of KEYS) if (style[k] !== undefined && style[k] !== null && style[k] !== false && style[k] !== '') out[k] = style[k];
  return Object.keys(out).length ? out : null;
}

/**
 * Sets style keys on every selected cell: `patch` is { key: value }, where null/false/'' removes the key.
 * A function patch gets each cell's current style and gives the patch for it (for "one more decimal").
 */
export function styleCells(table, { rows, cols }, patch, now) {
  const pick = new Set(rows);
  return {
    ...table,
    rows: table.rows.map((row) => {
      if (!pick.has(row.id) || isSection(row) || row.deletedAt) return row;
      const styles = { ...(row.styles || {}) };
      let changed = false;
      for (const c of cols) {
        const before = styles[c] || {};
        const next = tidyStyle({ ...before, ...(typeof patch === 'function' ? patch(before) : patch) });
        if (JSON.stringify(next) === JSON.stringify(styles[c] ?? null)) continue;
        changed = true;
        if (next) styles[c] = next;
        else delete styles[c];
      }
      if (!changed) return row;
      const next = { ...row, styles, updatedAt: now };
      if (!Object.keys(styles).length) delete next.styles;
      return next;
    }),
  };
}

/** Puts exactly `style` on every selected cell (the format painter), or none when `style` is empty. */
export function pasteStyle(table, sel, style, now) {
  const clear = Object.fromEntries(KEYS.map((k) => [k, null]));
  return styleCells(table, sel, { ...clear, ...style }, now);
}

/** Removes all formatting from the selected cells, and the row colour when whole rows are selected. */
export function clearStyles(table, sel, now, wholeRows = false) {
  const t = pasteStyle(table, sel, {}, now);
  return wholeRows ? fillRows(t, sel.rows, null, now) : t;
}

/** Gives rows a colour (a FILL_COLORS name), or none. */
export function fillRows(table, rowIds, fill, now) {
  const pick = new Set(rowIds);
  return {
    ...table,
    rows: table.rows.map((row) => {
      if (!pick.has(row.id) || row.deletedAt || (row.fill || null) === (fill || null)) return row;
      const next = { ...row, updatedAt: now };
      if (fill) next.fill = fill;
      else delete next.fill;
      return next;
    }),
  };
}

/** Whether every selected cell has `key` set (so the button shows on, and a click turns it off). */
export function allHave(table, { rows, cols }, key, value = true) {
  const byId = new Map(table.rows.map((r) => [r.id, r]));
  let any = false;
  for (const id of rows) {
    const row = byId.get(id);
    if (!row || isSection(row)) continue;
    for (const c of cols) {
      any = true;
      if ((styleOf(row, c)[key] ?? false) !== value) return false;
    }
  }
  return any;
}

/** CSS for a cell: its own style over its row's colour. */
export function cssFor(style, rowFill) {
  const css = {};
  const fill = style.fill || rowFill;
  if (fill && FILL_COLORS[fill]) css.background = FILL_COLORS[fill];
  if (style.color && TEXT_COLORS[style.color]) css.color = TEXT_COLORS[style.color];
  if (style.b) css.fontWeight = 700;
  if (style.i) css.fontStyle = 'italic';
  const lines = [style.u && 'underline', style.s && 'line-through'].filter(Boolean);
  if (lines.length) css.textDecoration = lines.join(' ');
  if (style.font && FONT_FAMILY[style.font]) css.fontFamily = FONT_FAMILY[style.font];
  if (style.size) css.fontSize = `${style.size}px`;
  if (style.align) css.textAlign = style.align;
  if (style.valign) css.verticalAlign = style.valign;
  if (style.wrap === 'clip') css.whiteSpace = 'nowrap';
  if (style.border) css.outline = '1.5px solid var(--text-2)';
  if (style.border) css.outlineOffset = '-1.5px';
  return css;
}

/** The text a cell shows for `text` under its number format (the value itself never changes). */
export function formatShown(text, style, locale) {
  if (!style.fmt && style.dp === undefined) return text;
  if (style.fmt === 'text') return text;
  const raw = String(text ?? '').replace(/,/g, '').trim();
  if (raw === '' || !/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?%?$/i.test(raw)) return text;
  const n = raw.endsWith('%') ? Number(raw.slice(0, -1)) / 100 : Number(raw);
  const dp = style.dp;
  const digits = dp === undefined ? {} : { minimumFractionDigits: dp, maximumFractionDigits: dp };
  try {
    if (style.fmt === 'percent') return new Intl.NumberFormat(locale, { style: 'percent', ...(dp === undefined ? { maximumFractionDigits: 2 } : digits) }).format(n);
    if (style.fmt === 'currency') return new Intl.NumberFormat(locale, { style: 'currency', currency: style.cur || 'AED', ...digits }).format(n);
    if (style.fmt === 'number') return new Intl.NumberFormat(locale, { ...(dp === undefined ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : digits) }).format(n);
    return new Intl.NumberFormat(locale, { useGrouping: false, ...digits }).format(n);
  } catch {
    return text;
  }
}

/** How many decimals a value shows now (for the "more / fewer decimals" buttons). */
export function decimalsOf(text, style) {
  if (style.dp !== undefined) return style.dp;
  if (style.fmt === 'number' || style.fmt === 'currency') return 2;
  const m = String(text ?? '').match(/\.(\d+)/);
  return m ? m[1].length : 0;
}
