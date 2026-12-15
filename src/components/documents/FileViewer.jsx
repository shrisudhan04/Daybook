import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Download, ExternalLink, Search, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { IconButton } from '../ui/Button';
import { FILE_KIND_NAMES, fileKind, fileSize, shownName } from '../../services/documentService';
import { parseCsv } from '../../utils/passwords';
import { cx } from '../../utils/cx';
import { clearFound, findRanges, hasWords, scrollToRange, showFound } from '../../utils/findText';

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

function Picture({ blob, zoom, onZoom, onFail }) {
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
    <div className={cx('viewer-picture', sized && 'is-zoomed')} onDoubleClick={() => onZoom(zoom > 1 ? 1 : 2)}>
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

  // The pictures of the pages, sharp at the new size: the pages in sight first. Each is drawn aside and then put in
  // at once, so the old one, stretched, stays until then instead of the page going blank.
  useEffect(() => {
    if (!doc || !sizes.length || !box.current) return undefined;
    let live = true;
    let task = null;
    const sheets = [...box.current.querySelectorAll('.viewer-pdf__page')];
    const frame = box.current.closest('.file-viewer__stage') || box.current;
    const ratio = window.devicePixelRatio || 1;
    const middle = frame.scrollTop + frame.clientHeight / 2;
    const order = sheets
      .map((sheet, i) => ({ i, far: Math.abs(sheet.offsetTop + sheet.offsetHeight / 2 - middle) }))
      .sort((a, b) => a.far - b.far)
      .map((x) => x.i);
    const timer = setTimeout(async () => {
      for (const i of order) {
        if (!live) return;
        const page = await doc.getPage(i + 1);
        const viewport = page.getViewport({ scale: (scales.current[i] || 1) * ratio });
        const aside = document.createElement('canvas');
        aside.width = Math.floor(viewport.width);
        aside.height = Math.floor(viewport.height);
        task = page.render({ canvas: aside, canvasContext: aside.getContext('2d'), viewport });
        try {
          await task.promise;
        } catch {
          return;
        }
        if (!live) return;
        const canvas = sheets[i].querySelector('canvas');
        canvas.width = aside.width;
        canvas.height = aside.height;
        canvas.getContext('2d').drawImage(aside, 0, 0);
      }
    }, 60);
    return () => {
      live = false;
      clearTimeout(timer);
      task?.cancel();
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

function Word({ blob, zoom, onFail }) {
  const box = useRef(null);
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    let live = true;
    (async () => {
      const { renderAsync } = await import('docx-preview');
      if (!live || !box.current) return;
      box.current.replaceChildren();
      await renderAsync(blob, box.current, box.current, {
        className: 'viewer-docx',
        inWrapper: true,
        ignoreWidth: false,
        breakPages: true,
        renderHeaders: true,
        renderFooters: true,
        useBase64URL: true,
      });
      if (live) setDrawn(true);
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
  return <div ref={box} className="viewer-word" />;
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
export function FileViewer({ doc: first, docs, getFile, onOpenElsewhere, onSave, onClose }) {
  const list = docs.filter((d) => viewKind(d));
  const [doc, setDoc] = useState(first);
  const [blob, setBlob] = useState(null);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const kind = viewKind(doc);
  const index = list.findIndex((d) => d.id === doc.id);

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
    setDoc(list[(index + by + list.length) % list.length]);
  };
  const zoomBy = (by) => setZoom((z) => clampZoom(z * 1.25 ** by));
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
  useEffect(() => {
    const box = stage.current;
    if (!box || !zooms) return undefined;
    let scale = 1;
    let start = null; // where the gesture began
    let pinch = null;
    let timer = null;
    const preview = (next, originX, originY) => {
      const el = content.current;
      if (!el) return;
      if (!start) {
        const r = el.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        start = { ox: originX - r.left, oy: originY - r.top, sx: originX - b.left, sy: originY - b.top };
        start.x = box.scrollLeft + start.sx;
        start.y = box.scrollTop + start.sy;
        const hit = document.elementFromPoint(originX, originY);
        const spot = hit?.closest?.('.viewer-pdf__page, .viewer-picture img, section.viewer-docx');
        if (spot && el.contains(spot)) {
          const e = spot.getBoundingClientRect();
          Object.assign(start, { el: spot, fx: (originX - e.left) / e.width, fy: (originY - e.top) / e.height });
        }
        el.style.transformOrigin = `${start.ox}px ${start.oy}px`;
      }
      scale = clampZoom(zoomRef.current * next) / zoomRef.current;
      el.style.transform = `scale(${scale})`;
    };
    const commit = () => {
      const next = clampZoom(zoomRef.current * scale);
      if (start && next !== zoomRef.current) {
        anchor.current = start;
        setZoom(next);
      } else if (content.current) {
        content.current.style.transform = '';
      }
      scale = 1;
      start = null;
    };
    const gap = (t) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const onTouchStart = (e) => {
      if (e.touches.length !== 2) return;
      pinch = { start: gap(e.touches), x: (e.touches[0].clientX + e.touches[1].clientX) / 2, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 };
    };
    const onTouchMove = (e) => {
      if (!pinch || e.touches.length !== 2) return;
      e.preventDefault();
      preview(gap(e.touches) / pinch.start, pinch.x, pinch.y);
    };
    const onTouchEnd = (e) => {
      if (!pinch || e.touches.length >= 2) return;
      pinch = null;
      commit();
    };
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      preview(scale * Math.exp(-e.deltaY * 0.002), e.clientX, e.clientY);
      clearTimeout(timer);
      timer = setTimeout(commit, 250);
    };
    box.addEventListener('touchstart', onTouchStart, { passive: true });
    box.addEventListener('touchmove', onTouchMove, { passive: false });
    box.addEventListener('touchend', onTouchEnd);
    box.addEventListener('touchcancel', onTouchEnd);
    box.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      clearTimeout(timer);
      box.removeEventListener('touchstart', onTouchStart);
      box.removeEventListener('touchmove', onTouchMove);
      box.removeEventListener('touchend', onTouchEnd);
      box.removeEventListener('touchcancel', onTouchEnd);
      box.removeEventListener('wheel', onWheel);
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
      if (e.target.closest?.('input, textarea, select, video, audio')) return;
      if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
      else if (zooms && (e.key === '+' || e.key === '=')) zoomBy(1);
      else if (zooms && e.key === '-') zoomBy(-1);
      else if (zooms && e.key === '0') setZoom(1);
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
    if (kind === 'image') body = <Picture blob={blob} zoom={zoom} onZoom={setZoom} onFail={fail} />;
    else if (kind === 'pdf') body = <Pdf key={doc.id} blob={blob} zoom={zoom} onFail={fail} />;
    else if (kind === 'word') body = <Word key={doc.id} blob={blob} zoom={zoom} onFail={fail} />;
    else if (kind === 'sheet' || kind === 'csv') body = <Sheet key={doc.id} blob={blob} csv={kind === 'csv'} query={finding ? query : ''} onFail={fail} />;
    else if (kind === 'text') body = <Text blob={blob} />;
    else if (kind === 'video') body = <MediaPlayer blob={blob} video onFail={fail} />;
    else if (kind === 'audio') body = <MediaPlayer blob={blob} onFail={fail} />;
  }

  return (
    <Modal title={doc.title} hideHeader size="viewer" className={cx('file-viewer', `file-viewer--${kind}`)} onRequestClose={onClose}>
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
          {zooms && zoom !== 1 && (
            <button type="button" className="file-viewer__zoom" title="Back to fit the window" onClick={() => setZoom(1)}>
              {Math.round(zoom * 100)}%
            </button>
          )}
          {findable && <IconButton tip size={18} icon={Search} label="Find (Ctrl+F)" active={finding} onClick={() => (finding ? closeFind() : openFind())} />}
          <IconButton tip size={18} icon={ExternalLink} label="Open in another app" className="file-viewer__wide" onClick={() => onOpenElsewhere(doc)} />
          <IconButton tip size={18} icon={Download} label="Save a copy" className="file-viewer__wide" onClick={() => onSave(doc)} />
          <IconButton tip size={18} icon={X} label="Close" onClick={onClose} />
        </div>
      </header>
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
          <IconButton size={16} icon={X} label="Close find" onClick={closeFind} />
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
      </div>
    </Modal>
  );
}

function MediaPlayer({ blob, video = false, onFail }) {
  const url = useBlobUrl(blob);
  if (!url) return null;
  // eslint-disable-next-line jsx-a11y/media-has-caption
  return video ? <video className="viewer-media" src={url} controls autoPlay onError={onFail} /> : <audio className="viewer-media viewer-media--audio" src={url} controls autoPlay onError={onFail} />;
}
