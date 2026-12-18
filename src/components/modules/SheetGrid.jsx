import { useEffect, useRef, useState } from 'react';
import { saveSheet } from '../../services/moduleService';
import { useToast } from '../../context/ToastContext';
import { SHEET_FONT, SHEET_VERSION, tableFromSheet, tableStamp, workbookFor } from '../../utils/univerTable';

/** Univer and its parts, loaded once and only when a table is opened (it is large). */
let loading = null;
function loadUniver() {
  loading ||= (async () => {
    const univerCore = await import('@univerjs/core');
    // Onedesk's font is the default for every cell (Univer's own default is Arial), in the sheet and its toolbar.
    univerCore.DEFAULT_STYLES.ff = SHEET_FONT;
    const [presets, core, dv, cf, filter, sort, find, note, link] = await Promise.all([
      import('@univerjs/presets'),
      import('@univerjs/preset-sheets-core'),
      import('@univerjs/preset-sheets-data-validation'),
      import('@univerjs/preset-sheets-conditional-formatting'),
      import('@univerjs/preset-sheets-filter'),
      import('@univerjs/preset-sheets-sort'),
      import('@univerjs/preset-sheets-find-replace'),
      import('@univerjs/preset-sheets-note'),
      import('@univerjs/preset-sheets-hyper-link'),
    ]);
    const locales = await Promise.all([
      import('@univerjs/preset-sheets-core/locales/en-US'),
      import('@univerjs/preset-sheets-data-validation/locales/en-US'),
      import('@univerjs/preset-sheets-conditional-formatting/locales/en-US'),
      import('@univerjs/preset-sheets-filter/locales/en-US'),
      import('@univerjs/preset-sheets-sort/locales/en-US'),
      import('@univerjs/preset-sheets-find-replace/locales/en-US'),
      import('@univerjs/preset-sheets-note/locales/en-US'),
      import('@univerjs/preset-sheets-hyper-link/locales/en-US'),
    ]);
    await Promise.all([
      import('@univerjs/preset-sheets-core/lib/index.css'),
      import('@univerjs/preset-sheets-data-validation/lib/index.css'),
      import('@univerjs/preset-sheets-conditional-formatting/lib/index.css'),
      import('@univerjs/preset-sheets-filter/lib/index.css'),
      import('@univerjs/preset-sheets-sort/lib/index.css'),
      import('@univerjs/preset-sheets-find-replace/lib/index.css'),
      import('@univerjs/preset-sheets-note/lib/index.css'),
      import('@univerjs/preset-sheets-hyper-link/lib/index.css'),
    ]);
    return {
      presets,
      makers: [
        (container) => core.UniverSheetsCorePreset({ container, footer: { sheetBar: false, statisticBar: true, menus: true, zoomSlider: true } }),
        () => dv.UniverSheetsDataValidationPreset(),
        () => cf.UniverSheetsConditionalFormattingPreset(),
        () => filter.UniverSheetsFilterPreset(),
        () => sort.UniverSheetsSortPreset(),
        () => find.UniverSheetsFindReplacePreset(),
        () => note.UniverSheetsNotePreset(),
        () => link.UniverSheetsHyperLinkPreset(),
      ],
      locale: presets.merge({}, ...locales.map((m) => m.default)),
    };
  })();
  return loading;
}

const MUTATION = 2; // Univer's CommandType.MUTATION: a change to the document itself

/**
 * A table shown and edited as a spreadsheet (Univer): select cells, rows and columns, Delete… and Insert… like Excel,
 * copy and paste with Excel, formulas, formats, merge, freeze, filter, sort, find, notes, links.
 * Each change is saved back into the table (and the sheet's own snapshot) a moment after it is made.
 */
export function SheetGrid({ entry }) {
  const toast = useToast();
  const isDark = useDarkTheme();
  const host = useRef(null);
  const api = useRef(null);
  const latest = useRef(entry);
  latest.current = entry;
  const ours = useRef(null); // the stamp of the table as this sheet last saved it
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState('');

  // The stamp of the table outside: when it is not ours, the table changed elsewhere and the sheet is rebuilt.
  const outside = tableStamp(entry.table);
  const [build, setBuild] = useState(0);
  useEffect(() => {
    if (ours.current && outside !== ours.current) setBuild((n) => n + 1);
  }, [outside]);

  useEffect(() => {
    let gone = false;
    let univer = null;
    let timer = null;
    let saving = Promise.resolve();
    setReady(false);
    (async () => {
      try {
        const { presets, makers, locale } = await loadUniver();
        if (gone || !host.current) return;
        const div = document.createElement('div');
        div.className = 'sheet-grid__univer';
        host.current.replaceChildren(div);
        const made = presets.createUniver({
          locale: presets.LocaleType.EN_US,
          locales: { [presets.LocaleType.EN_US]: locale },
          darkMode: isDark,
          presets: makers.map((m, i) => (i === 0 ? m(div) : m())),
        });
        univer = made.univer;
        const univerAPI = made.univerAPI;
        // Onedesk's font first in the font list, and the default for every cell.
        univerAPI.addFonts([{ value: SHEET_FONT, label: 'Onest (Onedesk)', category: 'sans-serif' }]);
        api.current = univerAPI;
        const data = workbookFor(latest.current);
        ours.current = tableStamp(latest.current.table);
        const book = univerAPI.createWorkbook(data);
        if (!latest.current.sheet || latest.current.sheet.stamp !== ours.current) addStatusLists(univerAPI, book, latest.current.table);

        const save = async () => {
          const snapshot = book.save();
          const sheet = snapshot.sheets[snapshot.sheetOrder[0]];
          const { table, ids } = tableFromSheet(latest.current.table, sheet);
          // New rows and columns get their Onedesk id in the open sheet too, so the next save finds them.
          if (ids.rows.size || ids.columns.size) {
            const ws = book.getActiveSheet().getSheet();
            for (const [r, id] of ids.rows) ws.getRowManager().getRowOrCreate(r).custom = { id };
            for (const [c, id] of ids.columns) ws.getColumnManager().getColumnOrCreate(c).custom = { id, type: 'text' };
          }
          const stamp = tableStamp(table);
          ours.current = stamp;
          await saveSheet(latest.current.id, table, { version: SHEET_VERSION, stamp, snapshot: book.save() });
        };
        univerAPI.addEvent(univerAPI.Event.CommandExecuted, (e) => {
          if (e.type !== MUTATION || e.options?.onlyLocal) return;
          clearTimeout(timer);
          timer = setTimeout(() => {
            saving = saving.then(save).catch((err) => toast.error(`The change couldn't be saved: ${err.message}`));
          }, 600);
        });
        if (!gone) setReady(true);
      } catch (err) {
        console.error(err);
        if (!gone) setProblem(err.message || String(err));
      }
    })();
    return () => {
      gone = true;
      clearTimeout(timer);
      // A change still waiting is saved before the sheet goes.
      if (timer && api.current) {
        try {
          const book = api.current.getActiveWorkbook();
          const snapshot = book?.save();
          if (snapshot) {
            const sheet = snapshot.sheets[snapshot.sheetOrder[0]];
            const { table } = tableFromSheet(latest.current.table, sheet);
            saveSheet(latest.current.id, table, { version: SHEET_VERSION, stamp: tableStamp(table), snapshot });
          }
        } catch {
          /* the sheet is going anyway */
        }
      }
      api.current = null;
      univer?.dispose();
    };
    // Rebuilt for another table, a change made elsewhere, or a theme change.
  }, [entry.id, build, isDark]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="sheet-grid">
      {!ready && !problem && <p className="sheet-grid__wait hint">Opening the sheet…</p>}
      {problem && <p className="sheet-grid__wait hint">The sheet couldn't open: {problem}</p>}
      <div ref={host} className="sheet-grid__host" />
    </div>
  );
}

/** A dropdown with each status (in its colour) on every status column, as the status pills were. */
function addStatusLists(univerAPI, book, table) {
  const ws = book.getActiveSheet();
  const rows = ws.getMaxRows() - 1;
  table.columns.forEach((c, i) => {
    if (c.type !== 'status' || !c.options?.length) return;
    try {
      const rule = univerAPI
        .newDataValidation()
        .requireValueInList(c.options.map((o) => o.label), false, true)
        .setAllowBlank(true)
        .setOptions({ renderMode: univerAPI.Enum.DataValidationRenderMode.CUSTOM, showErrorMessage: false })
        .build();
      const colors = c.options.map((o) => STATUS_COLORS[o.color] || STATUS_COLORS.grey).join(',');
      if (rule.rule) rule.rule.formula2 = colors;
      ws.getRange(1, i, rows, 1).setDataValidation(rule);
    } catch (err) {
      console.warn('Status list not added', err);
    }
  });
}

const STATUS_COLORS = {
  green: '#DDF1E4',
  blue: '#E1E9FC',
  amber: '#FBEFD5',
  red: '#FBE4E1',
  purple: '#ECE7FC',
  teal: '#DCF1EF',
  orange: '#FCE8DA',
  pink: '#FBE3EF',
  grey: '#E9ECF1',
};

/** Whether Onedesk shows its dark theme now (the theme is set on <html>), updated when it changes. */
function useDarkTheme() {
  const read = () => document.documentElement.dataset.theme === 'dark';
  const [dark, setDark] = useState(read);
  useEffect(() => {
    const watch = new MutationObserver(() => setDark(read()));
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    return () => watch.disconnect();
  }, []);
  return dark;
}
