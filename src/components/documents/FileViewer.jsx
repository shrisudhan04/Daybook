import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, ExternalLink, Minus, Pencil, Plus, Search, Share2, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { IconButton } from '../ui/Button';
import { FILE_KIND_NAMES, fileKind, fileSize, shownName } from '../../services/documentService';
import { parseCsv } from '../../utils/passwords';
import { cx } from '../../utils/cx';
import { clearFound, findRanges, hasWords, scrollToRange, showFound } from '../../utils/findText';
import { useToast } from '../../context/ToastContext';
import { WordTools } from './WordTools';

const TEXT_LIMIT = 2 * 1024 * 1024;
const MAX_ROWS = 2000;
const MAX_COLUMNS = 100;
const MAX_PDF_PAGES = 300;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const clampZoom = (z) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z * 100) / 100));

/** How the viewer shows a document's file, or null when it can't, and the file opens in another app instead. */
export function viewKind(doc) {
  const kind = fileKind(doc);
  const name = (doc.title || '').toLowerCase();
  if (['image', 'video', 'audio', 'pdf', 'text'].includes(kind)) return kind;
  if (kind === 'word' && name.endsWith('.docx')) return 'word';
  if (kind === 'sheet' && /\.(xlsx|xlsm)$/.test(name)) return 'sheet';
  if (kind === 'sheet' && name.endsWith('.csv')) return 'csv';
  return null;
}

function useBlobUrl(blob) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!blob) return undefined;
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

function Picture({ blob, zoom, onFail }) {
  const url = useBlobUrl(blob);
  const [fit, setFit] = useState(null); // the picture's width when it fits the viewer
  const measure = (img) => {
    const box = img.closest('.file-viewer__stage');
    if (!box || !img.naturalWidth) return;
    const room = { w: box.clientWidth - 24, h: box.clientHeight - 24 };
    setFit(Math.min(room.w, (room.h * img.naturalWidth) / img.naturalHeight, img.naturalWidth));
  };
  if (!url) return null;
  const sized = fit && zoom !== 1;
  return (
    <div className={cx('viewer-picture', sized && 'is-zoomed')}>
      <img
        src={url}
        alt=""
        style={sized ? { width: `${fit * zoom}px`, maxWidth: 'none', maxHeight: 'none' } : undefined}
        onLoad={(e) => measure(e.currentTarget)}
        onError={onFail}
      />
    </div>
  );
}

function Pdf({ blob, zoom, onFail }) {
  const box = useRef(null);
  const [doc, setDoc] = useState(null);
  const [lib, setLib] = useState(null);
  const [sizes, setSizes] = useState([]); // each page's width and height at 100%
  useEffect(() => {
    let live = true;
    let task = null;
    (async () => {
      const pdfjs = await import('pdfjs-dist');
      const { default: worker } = await import('pdfjs-dist/build/pdf.worker.min.mjs?url');
      pdfjs.GlobalWorkerOptions.workerSrc = worker;
      const data = new Uint8Array(await blob.arrayBuffer());
      if (!live) return;
      task = pdfjs.getDocument({ data });
      const loaded = await task.promise;
      const count = Math.min(loaded.numPages, MAX_PDF_PAGES);
      const found = [];
      for (let n = 1; n <= count && live; n += 1) {
        const { width, height } = (await loaded.getPage(n)).getViewport({ scale: 1 });
        found.push({ width, height });
      }
      if (!live) return;
      setLib(pdfjs);
      setDoc(loaded);
      drawnAt.current = [];
      setSizes(found);
    })().catch(() => live && onFail());
    return () => {
      live = false;
      // Stops the PDF's worker; done this way, it can't stop the viewer.
      Promise.resolve()
        .then(() => task?.destroy())
        .catch(() => {});
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);

  // How big each page is drawn: the viewer's width (not the pages' own, which grow with the zoom) times the zoom.
  const scales = useRef([]);
  useLayoutEffect(() => {
    if (!sizes.length || !box.current) return;
    const frame = box.current.closest('.file-viewer__stage') || box.current;
    const width = Math.max(Math.min(frame.clientWidth - 32, 900), 200);
    const sheets = box.current.querySelectorAll('.viewer-pdf__page');
    scales.current = sizes.map((size, i) => {
      const scale = (width / size.width) * zoom;
      const sheet = sheets[i];
      if (sheet) {
        sheet.style.width = `${size.width * scale}px`;
        sheet.style.height = `${size.height * scale}px`;
        // The words over the page follow this, so they need no laying out again.
        sheet.style.setProperty('--total-scale-factor', String(scale));
      }
      return scale;
    });
  }, [sizes, zoom]);

  // The words of each page, once: an invisible layer over the picture, so Ctrl+F finds them and they can be selected.
  useEffect(() => {
    if (!doc || !lib || !sizes.length || !box.current) return undefined;
    let live = true;
    const layers = [];
    const sheets = [...box.current.querySelectorAll('.viewer-pdf__page')];
    (async () => {
      for (let n = 1; n <= sizes.length && live; n += 1) {
        const page = await doc.getPage(n);
        const words = sheets[n - 1]?.querySelector('.textLayer');
        if (!words || !live) return;
        words.replaceChildren();
        const layer = new lib.TextLayer({ textContentSource: page.streamTextContent(), container: words, viewport: page.getViewport({ scale: 1 }) });
        layers.push(layer);
        await layer.render().catch(() => {});
      }
    })().catch(() => {});
    return () => {
      live = false;
      layers.forEach((l) => l.cancel());
    };
  }, [doc, lib, sizes]);

  // The pictures of the pages, sharp at the current size, for the pages in sight and the ones next to them: the
  // rest wait until they are scrolled to. Each is drawn aside and then put in at once, so the old one, stretched,
  // stays until then instead of the page going blank. Very large pages are drawn a little less sharp, so a phone
  // doesn't stall on them.
  const drawnAt = useRef([]);
  useEffect(() => {
    if (!doc || !sizes.length || !box.current) return undefined;
    let live = true;
    let busy = false;
    let again = false;
    let task = null;
    let timer = null;
    const frame = box.current.closest('.file-viewer__stage') || box.current;
    const sheets = () => [...box.current.querySelectorAll('.viewer-pdf__page')];
    const MAX_PIXELS = 12e6;
    const draw = async () => {
      if (busy) {
        again = true;
        return;
      }
      busy = true;
      do {
        again = false;
        const all = sheets();
        const view = frame.getBoundingClientRect();
        const margin = view.height;
        const middle = view.top + view.height / 2;
        const wanted = all
          .map((sheet, i) => ({ i, sheet, r: sheet.getBoundingClientRect() }))
          .filter(({ r }) => r.bottom > view.top - margin && r.top < view.bottom + margin)
          .sort((x, y) => Math.abs(x.r.top + x.r.height / 2 - middle) - Math.abs(y.r.top + y.r.height / 2 - middle));
        for (const { i, sheet } of wanted) {
          if (!live || again) break;
          const scale = scales.current[i] || 1;
          const size = sizes[i];
          const ratio = Math.min(window.devicePixelRatio || 1, Math.sqrt(MAX_PIXELS / (size.width * size.height * scale * scale)));
          const want = scale * ratio;
          if (Math.abs((drawnAt.current[i] || 0) - want) < 0.001) continue;
          const page = await doc.getPage(i + 1);
          const viewport = page.getViewport({ scale: want });
          const aside = document.createElement('canvas');
          aside.width = Math.floor(viewport.width);
          aside.height = Math.floor(viewport.height);
          task = page.render({ canvas: aside, canvasContext: aside.getContext('2d'), viewport });
          try {
            await task.promise;
          } catch {
            break;
          }
          if (!live) break;
          const canvas = sheet.querySelector('canvas');
          canvas.width = aside.width;
          canvas.height = aside.height;
          canvas.getContext('2d').drawImage(aside, 0, 0);
          drawnAt.current[i] = want;
        }
      } while (again && live);
      busy = false;
    };
    const soon = (ms) => {
      clearTimeout(timer);
      timer = setTimeout(draw, ms);
    };
    const onScroll = () => soon(120);
    soon(30);
    frame.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
      frame.removeEventListener('scroll', onScroll);
    };
  }, [doc, sizes, zoom]);

  return (
    <div ref={box} className="viewer-pdf">
      {!doc && <p className="viewer-note">Opening…</p>}
      {sizes.map((_, i) => (
        // eslint-disable-next-line react/no-array-index-key
        <div key={i} className="viewer-pdf__page">
          <canvas aria-label={`Page ${i + 1}`} />
          <div className="textLayer" />
        </div>
      ))}
      {doc && doc.numPages > sizes.length && <p className="viewer-note">Showing the first {sizes.length} pages. Open it in another app to see them all.</p>}
    </div>
  );
}

const DOCX_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const DOCX_OPTIONS = {
  className: 'viewer-docx',
  inWrapper: true,
  ignoreWidth: false,
  breakPages: true,
  renderHeaders: true,
  renderFooters: true,
  useBase64URL: true,
};

/**
 * A Word file. With `editing`, it can be changed like in Word: words, formatting, paragraphs and pictures (see
 * wordEditing.js); `editor` gets the controller, whose `save()` gives the changed file with all else kept as it was.
 */
function Word({ blob, zoom, onFail, editing = false, editor, onChange }) {
  const box = useRef(null);
  const [drawn, setDrawn] = useState(false);
  const meta = useRef(null); // the runs of each paragraph, and each run's words, numbered while drawing
  const [api, setApi] = useState(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const { parseAsync, renderDocument } = await import('docx-preview');
      const parsed = await parseAsync(blob, DOCX_OPTIONS);
      // Each paragraph and run of the body gets its number, so what is changed can be put back in the right place.
      const m = { runsOf: [], runText: [] };
      let pn = 0;
      let rn = 0;
      const number = (el, para) => {
        if (!el || typeof el !== 'object') return;
        let here = para;
        if (el.type === 'paragraph') {
          el.className = [el.className, `dp-${pn}`].filter(Boolean).join(' ');
          m.runsOf[pn] = [];
          here = pn;
          pn += 1;
        } else if (el.type === 'run' && para != null) {
          el.className = [el.className, `dr-${rn}`].filter(Boolean).join(' ');
          m.runsOf[para].push(rn);
          m.runText[rn] = (el.children || []).filter((c) => c.type === 'text').map((c) => c.text).join('');
          rn += 1;
        }
        (el.children || []).forEach((c) => number(c, here));
      };
      number(parsed.documentPart?.body, null);
      meta.current = m;
      const nodes = await renderDocument(parsed, DOCX_OPTIONS);
      if (!live || !box.current) return;
      box.current.replaceChildren(...nodes);
      box.current.querySelectorAll('[class*="dp-"], [class*="dr-"]').forEach((el) => {
        const para = /(?:^|\s)dp-(\d+)(?:\s|$)/.exec(el.className);
        const run = /(?:^|\s)dr-(\d+)(?:\s|$)/.exec(el.className);
        if (para) el.dataset.para = para[1];
        if (run) el.dataset.run = run[1];
      });
      setDrawn(true);
    })().catch(() => live && onFail());
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);
  // The pages are shrunk to fit the viewer's width (on a phone, say), then zoomed from there.
  useLayoutEffect(() => {
    const node = box.current;
    if (!drawn || !node) return undefined;
    const fit = () => {
      const page = node.querySelector('section.viewer-docx');
      const wrapper = node.querySelector('.viewer-docx-wrapper');
      if (!page || !wrapper) return;
      wrapper.style.zoom = '';
      const frame = node.closest('.file-viewer__stage') || node.parentElement;
      const scale = Math.min(1, (frame.clientWidth - 24) / (page.offsetWidth + 24));
      wrapper.style.zoom = String(scale * zoom);
    };
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, [drawn, zoom]);

  useEffect(() => {
    const node = box.current;
    if (!editing || !drawn || !node) return undefined;
    let live = true;
    let started = null;
    import('./wordEditing')
      .then(({ startEditing }) => startEditing({ node, blob, meta: meta.current }))
      .then((controller) => {
        started = controller;
        if (!live) {
          controller.stop();
          return;
        }
        document.execCommand('styleWithCSS', false, true);
        document.execCommand('defaultParagraphSeparator', false, 'p');
        setApi(controller);
        if (editor) editor.current = controller;
      })
      .catch(() => {});
    const onInput = () => onChange?.();
    node.addEventListener('input', onInput);
    return () => {
      live = false;
      node.removeEventListener('input', onInput);
      started?.stop();
      setApi(null);
      if (editor) editor.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing, drawn]);
  return (
    <div className={cx('viewer-word', editing && 'is-editing')}>
      <div ref={box} />
      {editing && api && <WordTools root={box} api={api} onChange={() => onChange?.()} />}
    </div>
  );
}

function Text({ blob }) {
  const [text, setText] = useState(null);
  useEffect(() => {
    blob
      .slice(0, TEXT_LIMIT)
      .text()
      .then(setText);
  }, [blob]);
  if (text === null) return <p className="viewer-note">Opening…</p>;
  return (
    <>
      <pre className="viewer-text">{text}</pre>
      {blob.size > TEXT_LIMIT && <p className="viewer-note">Showing the first 2 MB. Open it in another app to see it all.</p>}
    </>
  );
}

function Grid({ rows }) {
  const shown = rows.slice(0, MAX_ROWS);
  const columns = Math.min(MAX_COLUMNS, Math.max(0, ...shown.map((r) => (r ? r.length : 0))));
  return (
    <div className="viewer-grid">
      <table>
        <tbody>
          {shown.map((row, r) => (
            // eslint-disable-next-line react/no-array-index-key
            <tr key={r}>
              <th scope="row">{r + 1}</th>
              {Array.from({ length: columns }, (_, c) => {
                const cell = row?.[c];
                const text = cellText(cell);
                return (
                  // eslint-disable-next-line react/no-array-index-key
                  <td key={c} className={cx(cell?.bold && 'is-bold', cell?.kind === 'number' && 'is-number')}>
                    {text}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > MAX_ROWS && <p className="viewer-note">Showing the first {MAX_ROWS} rows. Open it in another app to see them all.</p>}
    </div>
  );
}

const cellText = (cell) => (typeof cell === 'string' ? cell : cell?.text || '');
const sheetHas = (sheet, query) => Array.from(sheet.rows, (r) => r || []).some((r) => r.some((c) => hasWords(cellText(c), query)));

function Sheet({ blob, csv, query, onFail }) {
  const [sheets, setSheets] = useState(null);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      if (csv) return [{ name: 'Sheet', rows: parseCsv(await blob.slice(0, TEXT_LIMIT * 5).text()) }];
      const { readWorkbook } = await import('../../utils/xlsx');
      return readWorkbook(new Uint8Array(await blob.arrayBuffer())).filter((s) => !s.hidden);
    })().then(
      (s) => live && setSheets(s),
      () => live && onFail(),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blob]);
  useEffect(() => {
    if (!sheets || !query?.trim() || sheetHas(sheets[at] || sheets[0], query)) return;
    const other = sheets.findIndex((sh) => sheetHas(sh, query));
    if (other >= 0) setAt(other);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, sheets]);
  if (!sheets) return <p className="viewer-note">Opening…</p>;
  if (!sheets.length) return <p className="viewer-note">This file has no sheets to show.</p>;
  const sheet = sheets[Math.min(at, sheets.length - 1)];
  return (
    <div className="viewer-sheet">
      <Grid rows={Array.from(sheet.rows, (r) => r || [])} />
      {sheets.length > 1 && (
        <nav className="sheet-tabs viewer-sheet__tabs" aria-label="Sheets">
          {sheets.map((s, i) => (
            <button key={s.name} type="button" className={cx('sheet-tab', i === at && 'is-active')} aria-current={i === at ? 'page' : undefined} onClick={() => setAt(i)}>
              {s.name}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}

/**
 * Documents' own viewer, as a pop-up: pictures, PDFs, Word (.docx), Excel (.xlsx, .csv), text, video and sound.
 * `docs` are the files it can step through; `getFile(doc)` gives a file's contents (or null when it isn't here).
 */
export function FileViewer({ doc: first, docs, getFile, onOpenElsewhere, onSave, onShare, onReplace, onClose }) {
  const list = docs.filter((d) => viewKind(d));
  const [doc, setDoc] = useState(first);
  const [blob, setBlob] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const kind = viewKind(doc);
  const index = list.findIndex((d) => d.id === doc.id);
  const toast = useToast();

  // Editing a Word file's words: Save puts the changed file in place of this one.
  const editor = useRef(null);
  const [editing, setEditing] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editKey, setEditKey] = useState(0); // a new one draws the file again, dropping what was typed
  const [warn, setWarn] = useState(false);
  const editable = kind === 'word' && !!onReplace;
  const stopEditing = (drop) => {
    if (drop && dirty) setEditKey((k) => k + 1);
    setEditing(false);
    setDirty(false);
    setWarn(false);
  };
  const saveEdits = async () => {
    if (!editor.current || saving) return;
    setSaving(true);
    try {
      const file = await editor.current.save();
      if (!file) throw new Error("The changes couldn't be saved.");
      const note = await onReplace(doc, file);
      if (note && typeof note === 'object') setDoc((d) => ({ ...d, ...note }));
      setBlob(file);
      setEditKey((k) => k + 1);
      stopEditing(false);
      toast.success('Saved.');
    } catch (err) {
      toast.error(err?.message || "The changes couldn't be saved.");
    } finally {
      setSaving(false);
    }
  };
  // Changes aren't lost by closing or moving to another file by mistake.
  const guard = (action) => () => {
    if (editing && dirty) {
      setWarn(true);
      return;
    }
    if (editing) stopEditing(false);
    action();
  };
  const close = guard(onClose);

  useEffect(() => {
    let live = true;
    setBlob(null);
    setFailed(false);
    setZoom(1);
    getFile(doc).then(
      (b) => {
        if (!live) return;
        if (b) setBlob(b);
        else onClose();
      },
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id]);

  const step = (by) => {
    if (index < 0 || list.length < 2) return;
    if (editing && dirty) {
      setWarn(true);
      return;
    }
    if (editing) stopEditing(false);
    setDoc(list[(index + by + list.length) % list.length]);
  };
  // Keys and the % button zoom smoothly around the middle of the viewer.
  const zoomTo = (z) => (zoomAround.current ? zoomAround.current(z) : setZoom(clampZoom(z)));
  const zoomBy = (by) => zoomTo(zoomRef.current * 1.25 ** by);
  const zooms = kind === 'image' || kind === 'pdf' || kind === 'word';
  const findable = ['pdf', 'word', 'sheet', 'csv', 'text'].includes(kind);

  // Zooming by pinching (phone, touchpad) or Ctrl + mouse wheel: the page grows at once, and is drawn again sharp
  // at the new size once the fingers or the wheel stop.
  const stage = useRef(null);
  const content = useRef(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  // The spot that stays put while zooming: where it is in the file, and where on the screen.
  const anchor = useRef(null);
  const shownZoom = useRef(zoom);
  useLayoutEffect(() => {
    const box = stage.current;
    const before = shownZoom.current;
    shownZoom.current = zoom;
    if (!box || before === zoom) return;
    const at = anchor.current || {
      x: box.scrollLeft + box.clientWidth / 2,
      y: box.scrollTop + box.clientHeight / 2,
      sx: box.clientWidth / 2,
      sy: box.clientHeight / 2,
    };
    anchor.current = null;
    // Same paint as the new size: the stretched preview is swapped for the real thing without a jump.
    if (content.current) content.current.style.transform = '';
    if (at.el?.isConnected) {
      // The same spot of the same page (or picture) goes back under the fingers.
      const r = at.el.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      box.scrollLeft += r.left + at.fx * r.width - (b.left + at.sx);
      box.scrollTop += r.top + at.fy * r.height - (b.top + at.sy);
      return;
    }
    const f = zoom / before;
    box.scrollLeft = at.x * f - at.sx;
    box.scrollTop = at.y * f - at.sy;
  }, [zoom]);
  // Set by the gestures below: zoom to a level around a point on the screen, smoothly.
  const zoomAround = useRef(null);
  useEffect(() => {
    const box = stage.current;
    if (!box || !zooms) return undefined;
    // While a gesture runs, the page is only stretched and moved (cheap, so it keeps up with the fingers); when
    // it ends, it is laid out at the new size with the same spot under the fingers.
    let g = null; // { r0: content rect at the start, px, py: content point under the start point, el, fx, fy }
    let scale = 1;
    let tx = 0;
    let ty = 0;
    let frame = 0;
    let wheel = null; // { target, x, y } for the mouse wheel, eased towards
    let timer = null;
    let pinch = null;
    let tap = null;
    const paint = () => {
      const el = content.current;
      if (el) el.style.transform = `translate(${tx}px, ${ty}px) scale(${scale})`;
    };
    const begin = (x, y) => {
      const el = content.current;
      if (!el) return false;
      if (g) return true;
      el.style.transformOrigin = '0 0';
      el.style.willChange = 'transform';
      const r0 = el.getBoundingClientRect();
      g = { r0, px: x - r0.left, py: y - r0.top };
      const spot = document.elementFromPoint(x, y)?.closest?.('.viewer-pdf__page, .viewer-picture img, section.viewer-docx');
      if (spot && el.contains(spot)) {
        const e = spot.getBoundingClientRect();
        Object.assign(g, { el: spot, fx: (x - e.left) / e.width, fy: (y - e.top) / e.height });
      }
      scale = 1;
      tx = 0;
      ty = 0;
      return true;
    };
    // The start point's spot of the page goes to (x, y) on the screen, at this stretch.
    const place = (next, x, y) => {
      const z = zoomRef.current;
      // Not rounded while moving, so easing can reach where it is going.
      scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z * next)) / z;
      tx = x - g.r0.left - scale * g.px;
      ty = y - g.r0.top - scale * g.py;
      paint();
    };
    const finish = (x, y) => {
      if (!g) return;
      cancelAnimationFrame(frame);
      const el = content.current;
      const next = clampZoom(zoomRef.current * scale);
      const b = box.getBoundingClientRect();
      if (next !== zoomRef.current) {
        anchor.current = {
          el: g.el,
          fx: g.fx,
          fy: g.fy,
          x: box.scrollLeft + (g.r0.left - b.left) + g.px,
          y: box.scrollTop + (g.r0.top - b.top) + g.py,
          sx: x - b.left,
          sy: y - b.top,
        };
        setZoom(next);
      } else if (el) {
        el.style.transform = '';
      }
      if (el) el.style.willChange = '';
      box.style.overflow = '';
      g = null;
      wheel = null;
      scale = 1;
    };
    // Eases from the current stretch to a level (mouse wheel, double tap, keys), then lays it out.
    const glide = (target, x, y, after) => {
      cancelAnimationFrame(frame);
      const step = () => {
        const want = target / zoomRef.current;
        const now = scale + (want - scale) * 0.28;
        const done = Math.abs(want - now) < 0.002;
        place(done ? want : now, x, y);
        if (!done) frame = requestAnimationFrame(step);
        else if (after) after();
      };
      frame = requestAnimationFrame(step);
    };
    zoomAround.current = (target, x, y) => {
      const b = box.getBoundingClientRect();
      const px = x ?? b.left + b.width / 2;
      const py = y ?? b.top + b.height / 2;
      if (!begin(px, py)) return;
      glide(clampZoom(target), px, py, () => finish(px, py));
    };

    const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const mid = (t) => [(t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2];
    const onTouchStart = (e) => {
      if (e.touches.length === 2) {
        tap = null;
        const [x, y] = mid(e.touches);
        if (!begin(x, y)) return;
        cancelAnimationFrame(frame);
        // The page must not scroll under a pinch.
        box.style.overflow = 'hidden';
        pinch = { gap: gap(e.touches), from: scale, x, y };
        return;
      }
      if (e.touches.length === 1) {
        // Double tap: zoom in there, or back to fit.
        const t = e.touches[0];
        const now = Date.now();
        if (tap && now - tap.at < 300 && Math.hypot(t.clientX - tap.x, t.clientY - tap.y) < 30) {
          e.preventDefault();
          tap = null;
          zoomAround.current(zoomRef.current > 1.05 ? 1 : 2.5, t.clientX, t.clientY);
          return;
        }
        tap = { at: now, x: t.clientX, y: t.clientY };
      }
    };
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      const [x, y] = mid(e.touches);
      pinch.x = x;
      pinch.y = y;
      place(pinch.from * (gap(e.touches) / pinch.gap), x, y);
    };
    const onTouchEnd = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      const { x, y } = pinch;
      pinch = null;
      finish(x, y);
    };
    const onWheel = (e) => {
      if (!e.ctrlKey) return; // plain scrolling stays scrolling
      e.preventDefault();
      if (!wheel) {
        if (!begin(e.clientX, e.clientY)) return;
        wheel = { target: zoomRef.current, x: e.clientX, y: e.clientY };
      }
      // A touchpad pinch sends many small steps, a mouse wheel few big ones; both ease to where they point.
      const by = Math.max(-0.5, Math.min(0.5, -e.deltaY * (e.deltaMode === 1 ? 0.05 : 0.0025)));
      wheel.target = clampZoom(wheel.target * Math.exp(by));
      const { x, y } = wheel;
      glide(wheel.target, x, y);
      clearTimeout(timer);
      timer = setTimeout(() => {
        glide(wheel?.target ?? zoomRef.current, x, y, () => finish(x, y));
      }, 180);
    };
    // Double-click zooms pictures; in a PDF or Word file it stays word selection.
    const onDoubleClick = (e) => {
      if (!e.target.closest?.('.viewer-picture')) return;
      if (zoomRef.current > 1.05) {
        zoomAround.current(1, e.clientX, e.clientY);
      } else {
        zoomAround.current(2, e.clientX, e.clientY);
      }
    };
    box.addEventListener('touchstart', onTouchStart, { passive: false });
    box.addEventListener('touchmove', onTouchMove, { passive: false });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('touchcancel', onTouchEnd);
    box.addEventListener('wheel', onWheel, { passive: false });
    box.addEventListener('dblclick', onDoubleClick);
    return () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      zoomAround.current = null;
      box.style.overflow = '';
      box.removeEventListener('touchstart', onTouchStart);
      box.removeEventListener('touchmove', onTouchMove);
      box.removeEventListener('touchend', onTouchEnd);
      box.removeEventListener('touchcancel', onTouchEnd);
      box.removeEventListener('wheel', onWheel);
      box.removeEventListener('dblclick', onDoubleClick);
    };
  }, [zooms, doc.id]);

  // Ctrl+F: the words, where they are, and which one is in sight.
  const findInput = useRef(null);
  const [finding, setFinding] = useState(false);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState({ count: 0, at: -1 });
  const ranges = useRef([]);
  const at = useRef(-1);
  const openFind = () => {
    if (!findable) return;
    setFinding(true);
    requestAnimationFrame(() => {
      findInput.current?.focus();
      findInput.current?.select();
    });
  };
  const closeFind = () => {
    setFinding(false);
    setQuery('');
  };
  const look = (scroll) => {
    ranges.current = finding ? findRanges(stage.current, query) : [];
    if (at.current >= ranges.current.length) at.current = ranges.current.length - 1;
    if (at.current < 0 && ranges.current.length) at.current = 0;
    showFound(ranges.current, at.current);
    setFound({ count: ranges.current.length, at: at.current });
    if (scroll) scrollToRange(stage.current, ranges.current[at.current]);
  };
  const go = (by) => {
    const n = ranges.current.length;
    if (!n) return;
    at.current = (at.current + by + n) % n;
    showFound(ranges.current, at.current);
    setFound({ count: n, at: at.current });
    scrollToRange(stage.current, ranges.current[at.current]);
  };
  // New words: from the first place again.
  useEffect(() => {
    at.current = -1;
    look(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, finding, doc.id]);
  // Pages still being drawn, another sheet, a zoom: looked through again, staying on the same place.
  useEffect(() => {
    if (!finding || !query.trim() || !stage.current) return undefined;
    let timer = null;
    const watch = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(() => look(false), 200);
    });
    watch.observe(stage.current, { childList: true, subtree: true, characterData: true });
    return () => {
      clearTimeout(timer);
      watch.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finding, query, doc.id]);
  useEffect(() => clearFound, []);
  useEffect(() => {
    if (!findable) closeFind();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findable]);

  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        openFind();
        return;
      }
      if (e.key === 'F3' && finding) {
        e.preventDefault();
        go(e.shiftKey ? -1 : 1);
        return;
      }
      if (editing && (e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        saveEdits();
        return;
      }
      if (e.target.closest?.('input, textarea, select, video, audio') || e.target.isContentEditable) return;
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (zooms && (e.key === '+' || e.key === '=')) zoomBy(1);
      else if (zooms && e.key === '-') zoomBy(-1);
      else if (zooms && e.key === '0') zoomTo(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const fail = () => setFailed(true);
  let body = <p className="viewer-note">Opening…</p>;
  if (failed) {
    body = (
      <div className="viewer-note viewer-note--fail">
        <p>This file can't be shown here.</p>
        <button type="button" className="link" onClick={() => onOpenElsewhere(doc)}>
          Open it in another app
        </button>
      </div>
    );
  } else if (blob) {
    if (kind === 'image') body = <Picture blob={blob} zoom={zoom} onFail={fail} />;
    else if (kind === 'pdf') body = <Pdf key={doc.id} blob={blob} zoom={zoom} onFail={fail} />;
    else if (kind === 'word') {
      body = <Word key={`${doc.id}-${editKey}`} blob={blob} zoom={zoom} onFail={fail} editing={editing} editor={editor} onChange={() => setDirty(true)} />;
    }
    else if (kind === 'sheet' || kind === 'csv') body = <Sheet key={doc.id} blob={blob} csv={kind === 'csv'} query={finding ? query : ''} onFail={fail} />;
    else if (kind === 'text') body = <Text blob={blob} />;
    else if (kind === 'video') body = <MediaPlayer blob={blob} video onFail={fail} />;
    else if (kind === 'audio') body = <MediaPlayer blob={blob} onFail={fail} />;
  }

  return (
    <Modal title={doc.title} hideHeader size="viewer" className={cx('file-viewer', `file-viewer--${kind}`)} onRequestClose={close}>
      <header className="file-viewer__head">
        <div className="file-viewer__name">
          <strong title={doc.title}>{shownName(doc.title)}</strong>
          <span>
            {FILE_KIND_NAMES[fileKind(doc)]}
            {doc.size ? ` · ${fileSize(doc.size)}` : ''}
            {list.length > 1 && index >= 0 ? ` · ${index + 1} of ${list.length}` : ''}
          </span>
        </div>
        <div className="file-viewer__tools">
          {zooms && (
            <>
              <IconButton tip size={18} icon={Minus} label="Zoom out (Ctrl + wheel)" className="file-viewer__wide" onClick={() => zoomBy(-1)} />
              <button type="button" className="file-viewer__zoom" title="Back to fit the window" onClick={() => zoomTo(1)}>
                {Math.round(zoom * 100)}%
              </button>
              <IconButton tip size={18} icon={Plus} label="Zoom in (Ctrl + wheel)" className="file-viewer__wide" onClick={() => zoomBy(1)} />
            </>
          )}
          {editable && !editing && blob && !failed && (
            <IconButton tip size={18} icon={Pencil} label="Edit the words" className="file-viewer__wide" onClick={() => setEditing(true)} />
          )}
          {findable && <IconButton tip size={18} icon={Search} label="Find (Ctrl+F)" active={finding} onClick={() => (finding ? closeFind() : openFind())} />}
          <IconButton tip size={18} icon={ExternalLink} label="Open in another app" className="file-viewer__wide" onClick={() => onOpenElsewhere(doc)} />
          <IconButton tip size={18} icon={Download} label="Save a copy" className="file-viewer__wide" onClick={() => onSave(doc)} />
          {onShare && <IconButton tip size={18} icon={Share2} label="Share" className="file-viewer__wide" onClick={() => onShare(doc)} />}
          <IconButton tip tone="close" size={18} icon={X} label="Close" onClick={close} />
        </div>
      </header>
      {editing && (
        <div className={cx('file-viewer__edit', warn && 'is-warning')} role="status">
          <Pencil size={15} aria-hidden />
          <span>{warn ? 'Save your changes, or cancel them, first.' : dirty ? 'Changed. Save when you are done (Ctrl+S).' : 'Type, select words to format them, or add a picture.'}</span>
          <button type="button" className="file-viewer__edit-btn btn--cancel" onClick={() => stopEditing(true)} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="file-viewer__edit-btn is-primary" onClick={saveEdits} disabled={!dirty || saving}>
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
      {finding && (
        <div className="file-viewer__find" role="search">
          <Search size={15} aria-hidden />
          <input
            ref={findInput}
            type="search"
            value={query}
            placeholder={`Find in ${FILE_KIND_NAMES[fileKind(doc)]}`}
            aria-label="Find in this file"
            enterKeyHint="search"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDownCapture={(e) => {
              // Esc closes the find bar, not the viewer.
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeFind();
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                go(e.shiftKey ? -1 : 1);
              }
            }}
          />
          <span className="file-viewer__found" aria-live="polite">
            {query.trim() ? (found.count ? `${found.at + 1} of ${found.count}${found.count >= 1000 ? '+' : ''}` : 'Not found') : ''}
          </span>
          <IconButton size={16} icon={ChevronUp} label="Previous match" disabled={!found.count} onClick={() => go(-1)} />
          <IconButton size={16} icon={ChevronDown} label="Next match" disabled={!found.count} onClick={() => go(1)} />
          <IconButton tone="close" size={16} icon={X} label="Close find" onClick={closeFind} />
        </div>
      )}
      <div className="file-viewer__frame">
        <div ref={stage} className="file-viewer__stage">
          <div ref={content} className="file-viewer__content">
            {body}
          </div>
        </div>
        {list.length > 1 && index >= 0 && (
          <>
            <IconButton className="file-viewer__step file-viewer__step--back" size={22} icon={ChevronLeft} label="Previous file" onClick={() => step(-1)} />
            <IconButton className="file-viewer__step file-viewer__step--next" size={22} icon={ChevronRight} label="Next file" onClick={() => step(1)} />
          </>
        )}
        {(kind === 'pdf' || kind === 'word') && blob && !failed && <PageBox stage={stage} />}
        {editable && !editing && blob && !failed && (
          <button type="button" className="file-viewer__fab" aria-label="Edit the words" onClick={() => setEditing(true)}>
            <Pencil size={20} aria-hidden />
          </button>
        )}
      </div>
    </Modal>
  );
}

/** "3 / 50" over a PDF or Word file: the page in sight, and a box to type a page number and go there. */
function PageBox({ stage }) {
  const [count, setCount] = useState(0);
  const [at, setAt] = useState(1);
  const [typed, setTyped] = useState(null); // what is in the box while it is being typed in
  const pages = () => [...(stage.current?.querySelectorAll('.viewer-pdf__page, section.viewer-docx') || [])];
  useEffect(() => {
    const box = stage.current;
    if (!box) return undefined;
    let frame = 0;
    const look = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const all = pages();
        setCount(all.length);
        if (!all.length) return;
        // The page that fills the top part of the viewer.
        const line = box.getBoundingClientRect().top + box.clientHeight * 0.35;
        let n = 1;
        all.forEach((page, i) => {
          if (page.getBoundingClientRect().top <= line) n = i + 1;
        });
        setAt(n);
      });
    };
    look();
    box.addEventListener('scroll', look, { passive: true });
    const watch = new MutationObserver(look);
    watch.observe(box, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      box.removeEventListener('scroll', look);
      watch.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = () => {
    const n = parseInt(typed ?? '', 10);
    setTyped(null);
    const all = pages();
    const box = stage.current;
    if (!box || !all.length || !Number.isFinite(n)) return;
    const page = all[Math.min(all.length, Math.max(1, n)) - 1];
    box.scrollTo({ top: box.scrollTop + page.getBoundingClientRect().top - box.getBoundingClientRect().top - 12, behavior: 'smooth' });
  };
  if (!count) return null;
  return (
    <form
      className="file-viewer__pages"
      onSubmit={(e) => {
        e.preventDefault();
        go();
        e.currentTarget.querySelector('input')?.blur();
      }}
    >
      <input
        type="text"
        inputMode="numeric"
        aria-label={`Page, of ${count}`}
        value={typed ?? String(at)}
        size={Math.max(1, String(count).length)}
        onFocus={(e) => {
          setTyped(String(at));
          requestAnimationFrame(() => e.target.select());
        }}
        onChange={(e) => setTyped(e.target.value.replace(/\D/g, '').slice(0, 5))}
        onBlur={() => typed != null && go()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            setTyped(null);
            e.currentTarget.blur();
          }
        }}
      />
      <span aria-hidden>/ {count}</span>
    </form>
  );
}

function MediaPlayer({ blob, video = false, onFail }) {
  const url = useBlobUrl(blob);
  if (!url) return null;
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return video ? <video className="viewer-media" src={url} controls autoPlay onError={onFail} /> : <audio className="viewer-media viewer-media--audio" src={url} controls autoPlay onError={onFail} />;
}
