import { ChevronLeft, ChevronRight, Download, X, ZoomIn, ZoomOut, Maximize } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { plain } from '../lib/Rich';
import { Marks } from './Screenshot';

/** A screenshot shown as large as the window allows, with zoom, arrows between shots, Esc to close. */
export function Lightbox({ shots, index, onIndex, onClose }) {
  const shot = shots[index];
  const [zoom, setZoom] = useState(1);
  const closeRef = useRef(null);
  const back = useRef(typeof document !== 'undefined' ? document.activeElement : null);

  useEffect(() => {
    closeRef.current?.focus();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const restore = back.current;
    return () => {
      document.body.style.overflow = old;
      restore?.focus?.();
    };
  }, []);

  useEffect(() => setZoom(1), [index]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight' && index < shots.length - 1) onIndex(index + 1);
      else if (e.key === 'ArrowLeft' && index > 0) onIndex(index - 1);
      else if (e.key === '+' || e.key === '=') setZoom((z) => Math.min(3, z + 0.5));
      else if (e.key === '-') setZoom((z) => Math.max(1, z - 0.5));
      else if (e.key === '0') setZoom(1);
      else if (e.key === 'Tab') {
        const items = [...document.querySelectorAll('.lightbox button, .lightbox a')];
        const i = items.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) {
          e.preventDefault();
          items.at(-1).focus();
        } else if (!e.shiftKey && i === items.length - 1) {
          e.preventDefault();
          items[0].focus();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, shots.length, onClose, onIndex]);

  const fit = shot.platform === 'phone' ? 'min(92vw, 420px)' : 'min(94vw, 1500px)';
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={plain(shot.caption)}>
      <div className="lightbox__bar">
        <p>
          {shots.length > 1 && `${index + 1} of ${shots.length} · `}
          {plain(shot.caption)}
        </p>
        <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label="Zoom out (−)" title="Zoom out (−)">
          <ZoomOut size={18} />
        </button>
        <button type="button" className="icon-btn" onClick={() => setZoom(1)} aria-label="Fit the window (0)" title="Fit the window (0)">
          <Maximize size={17} />
        </button>
        <button type="button" className="icon-btn" onClick={() => setZoom((z) => Math.min(3, z + 0.5))} disabled={zoom >= 3} aria-label="Zoom in (+)" title="Zoom in (+)">
          <ZoomIn size={18} />
        </button>
        <a className="icon-btn" href={shot.file} download aria-label="Download this screenshot" title="Download this screenshot">
          <Download size={18} />
        </a>
        <button ref={closeRef} type="button" className="icon-btn" onClick={onClose} aria-label="Close (Esc)" title="Close (Esc)">
          <X size={20} />
        </button>
      </div>
      <div className="lightbox__stage" onClick={(e) => e.target === e.currentTarget && onClose()}>
        {index > 0 && (
          <button type="button" className="icon-btn lightbox__prev" onClick={() => onIndex(index - 1)} aria-label="Previous screenshot (←)">
            <ChevronLeft size={26} />
          </button>
        )}
        <div className="lightbox__img" style={{ width: `calc(${fit} * ${zoom})` }} onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}>
          <img src={shot.file} alt={shot.alt || plain(shot.caption)} width={shot.width} height={shot.height} />
          <Marks marks={shot.marks} />
        </div>
        {index < shots.length - 1 && (
          <button type="button" className="icon-btn lightbox__next" onClick={() => onIndex(index + 1)} aria-label="Next screenshot (→)">
            <ChevronRight size={26} />
          </button>
        )}
      </div>
      {(shot.description || shot.marks?.length > 1) && (
        <div className="lightbox__desc">
          {plain(shot.description)}
          {shot.marks?.length > 1 && <div>{shot.marks.map((m, i) => `${i + 1} ${plain(m.label)}`).join(' · ')}</div>}
        </div>
      )}
    </div>,
    document.body,
  );
}
