/**
 * Between the formula bar and the table:
 *   formulaInput.current.start(text): puts text (e.g. "=SUM(") in the formula bar for the active cell and focuses it.
 *   formulaPick.current(r, c, shift): set while a formula is typed in the bar; a click on a cell adds its name
 *   (Shift+click: a range from the last one), as in Excel.
 */
export const formulaInput = { current: null };
export const formulaPick = { current: null };
