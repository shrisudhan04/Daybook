import { ImageOff } from 'lucide-react';
import { useState } from 'react';
import { shotById } from '../content';
import { Rich } from '../lib/Rich';
import { Lightbox } from './Lightbox';

/** The red boxes, numbered, drawn over a screenshot at the places the capture script measured. */
export function Marks({ marks }) {
  if (!marks?.length) return null;
  return (
    <div className="marks" aria-hidden="true">
      {marks.map((m, i) => (
        <div
          key={i}
          className={`mark${m.y < 9 ? ' mark--below' : ''}`}
          style={{ left: `${m.x}%`, top: `${m.y}%`, width: `${m.w}%`, height: `${m.h}%` }}
        >
          {marks.length > 1 ? <span className="mark__num">{i + 1}</span> : m.label && <span className="mark__label">{m.label}</span>}
        </div>
      ))}
    </div>
  );
}

/** One screenshot from the gallery, by id: framed, captioned, with its marked parts, opening larger on click. */
export function Screenshot({ id, compact = false, list }) {
  const shot = shotById(id);
  const [open, setOpen] = useState(null);
  if (!shot) {
    return (
      <div className="missing" role="note">
        <ImageOff size={18} aria-hidden="true" /> This screenshot isn't available yet.
      </div>
    );
  }
  const group = list?.map(shotById).filter(Boolean) || [shot];
  return (
    <figure className={`shot shot--${shot.platform}`} id={`shot-${shot.id}`}>
      <button type="button" className="shot__frame" onClick={() => setOpen(group.indexOf(shot))} aria-label={`Open the screenshot larger: ${shot.caption}`}>
        <img src={shot.file} width={shot.width} height={shot.height} alt={shot.alt || shot.caption} loading="lazy" decoding="async" />
        <Marks marks={shot.marks} />
      </button>
      <figcaption>
        <strong><Rich text={shot.caption} /></strong>
        {!compact && shot.description && <> {' '}<Rich text={shot.description} /></>}
        {shot.marks?.length > 1 && (
          <ol className="mark-legend">
            {shot.marks.map((m, i) => (
              <li key={i}>
                <b>{i + 1}</b> <Rich text={m.label} />
              </li>
            ))}
          </ol>
        )}
      </figcaption>
      {open !== null && <Lightbox shots={group} index={open} onIndex={setOpen} onClose={() => setOpen(null)} />}
    </figure>
  );
}
