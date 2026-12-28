/*
 * Tables that are sheets of one another show as one card, with the sheets as tabs under the table. For a file linked
 * from Excel the group is part of the link (excel.group, excel.order); for tables made in Onedesk it is
 * `sheets: { group, order, name }`. The first sheet keeps the table's own title, which names them all, so its tab has
 * a name of its own (Sheet1 until it is renamed); the sheets added after it go by their title.
 */

/** The group a table is a sheet of, or null when it stands alone. */
export const sheetGroup = (t) => (t.link ? null : (t.excel ? t.excel.group : t.sheets?.group) || null);

const place = (t) => (t.excel ? t.excel.order : t.sheets?.order) ?? 0;

const isFirst = (t) => !t.excel && !place(t);

/** What a sheet's tab says. */
export const sheetName = (t) => (isFirst(t) ? t.sheets?.name || 'Sheet1' : t.title);

/** The change to a table that gives its tab the name `name`. */
export const withSheetName = (t, name) => (isFirst(t) ? { sheets: { ...t.sheets, name } } : { title: name });

/** The first of Sheet1, Sheet2… that none of `tabs` is called, from how many there are. */
export function nextSheetName(tabs) {
  const taken = new Set(tabs.map((t) => sheetName(t).toLowerCase()));
  let n = tabs.length + 1;
  while (taken.has(`sheet${n}`)) n += 1;
  return `Sheet${n}`;
}

/** The sheets among `tables` that belong with `t`, in tab order (just `t` when it stands alone). */
export function sheetsWith(t, tables) {
  const group = sheetGroup(t);
  if (!group) return [t];
  return tables.filter((x) => sheetGroup(x) === group).sort((a, b) => place(a) - place(b));
}
