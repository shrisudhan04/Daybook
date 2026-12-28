/*
 * Tables that are sheets of one another show as one card, with the sheets as tabs under the table. For a file linked
 * from Excel the group is part of the link (excel.group, excel.order); for tables made in Onedesk it is
 * `sheets: { group, order, name, main }`. The sheet the others were added to is the main one: it keeps the table's own
 * title, which names them all, so its tab has a name of its own (Sheet1 until it is renamed). The others go by their
 * title. The main one is the first, until they are reordered; from then on `main` says which it is.
 */

/** The group a table is a sheet of, or null when it stands alone. */
export const sheetGroup = (t) => (t.link ? null : (t.excel ? t.excel.group : t.sheets?.group) || null);

const place = (t) => (t.excel ? t.excel.order : t.sheets?.order) ?? 0;

const isMain = (t) => !t.excel && (t.sheets?.main ?? !place(t));

/** What a sheet's tab says. */
export const sheetName = (t) => (isMain(t) ? t.sheets?.name || 'Sheet1' : t.title);

/** The change to a table that gives its tab the name `name`. */
export const withSheetName = (t, name) => (isMain(t) ? { sheets: { ...t.sheets, name } } : { title: name });

/** The first of Sheet1, Sheet2… that none of `tabs` is called, from how many there are. */
export function nextSheetName(tabs) {
  const taken = new Set(tabs.map((t) => sheetName(t).toLowerCase()));
  let n = tabs.length + 1;
  while (taken.has(`sheet${n}`)) n += 1;
  return `Sheet${n}`;
}

/** What sheets made in Onedesk are called together: the main one's title. */
export const sheetsTitle = (tabs) => (tabs.find(isMain) || tabs[0]).title;

/** The change that puts a sheet at place `order`; the main one stays the main one. */
export const withPlace = (t, order) =>
  t.excel ? { excel: { ...t.excel, order } } : { sheets: { ...t.sheets, order, main: isMain(t) } };

/** The sheets among `tables` that belong with `t`, in tab order (just `t` when it stands alone). */
export function sheetsWith(t, tables) {
  const group = sheetGroup(t);
  if (!group) return [t];
  return tables.filter((x) => sheetGroup(x) === group).sort((a, b) => place(a) - place(b));
}
