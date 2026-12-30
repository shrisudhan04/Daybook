import { useEffect, useRef, useState } from 'react';
import { ArrowUpRight, Check, Droplets, Pencil, Square, Type, Undo2 } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { COLORS_DRAW, meant, paint, scaleOf } from '../../utils/drawing';
import { cx } from '../../utils/cx';
import { Button } from '../ui/Button';
import { Modal } from '../ui/Modal';

const TOOLS = [
  { id: 'box', label: 'Box', icon: Square, tone: 'blue' },
  { id: 'arrow', label: 'Arrow', icon: ArrowUpRight, tone: 'orange' },
  { id: 'pen', label: 'Pen', icon: Pencil, tone: 'purple' },
  { id: 'text', label: 'Text', icon: Type, tone: 'pink' },
  { id: 'blur', label: 'Blur', icon: Droplets, tone: 'teal' },
];
const COLOR_NAMES = ['Red', 'Yellow', 'Green', 'Blue', 'Black', 'White'];
const MOST_PIXELS = 4096; // the longest side a drawn picture keeps

/** Arrows, boxes, text and blur on a picture (`url`). `onSave(file)` gets the picture with them in it. */
export function PictureDraw({ url, image, onSave, onClose }) {
  const toast = useToast();
  const canvas = useRef(null);
  const [picture, setPicture] = useState(null);
  const [tool, setTool] = useState('box');
  const [color, setColor] = useState(COLORS_DRAW[0]);
  const [shapes, setShapes] = useState([]);
  const [live, setLive] = useState(null); // the shape being drawn
  const [typing, setTyping] = useState(null); // { at, left, top, text }
  const [busy, setBusy] = useState(false);
  const typed = useRef(null);
  typed.current = typing;

  useEffect(() => {
    const img = new Image();
    let gone = false;
    img.onload = () => !gone && setPicture(img);
    img.onerror = () => !gone && toast.error('This picture can’t be drawn on.');
    img.src = url;
    return () => {
      gone = true;
    };
  }, [url]); // eslint-disable-line react-hooks/exhaustive-deps

  const shrink = picture ? Math.min(1, MOST_PIXELS / Math.max(picture.naturalWidth || 800, picture.naturalHeight || 600)) : 1;
  const width = picture ? Math.round((picture.naturalWidth || 800) * shrink) : 0;
  const height = picture ? Math.round((picture.naturalHeight || 600) * shrink) : 0;
  useEffect(() => {
    if (picture && canvas.current) paint(canvas.current.getContext('2d', { willReadFrequently: true }), picture, live ? [...shapes, live] : shapes);
  }, [picture, shapes, live, width, height]);

  const undo = () => setShapes((s) => s.slice(0, -1));
  useEffect(() => {
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !typed.current) {
        e.preventDefault();
        e.stopPropagation();
        undo();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  const pointAt = (e) => {
    const r = canvas.current.getBoundingClientRect();
    const clamp = (v, max) => Math.max(0, Math.min(max, v));
    return { x: clamp(((e.clientX - r.left) / r.width) * width, width), y: clamp(((e.clientY - r.top) / r.height) * height, height) };
  };
  /** The shapes with the text still being typed, if any. */
  const withTyped = (list) => (typed.current?.text.trim() ? [...list, { tool: 'text', color: typed.current.color, at: typed.current.at, text: typed.current.text }] : list);
  const endTyping = () => {
    if (!typed.current) return;
    const next = withTyped(shapes);
    typed.current = null;
    setTyping(null);
    if (next !== shapes) setShapes(next);
  };

  const down = (e) => {
    if (e.button || !picture) return;
    e.preventDefault();
    if (typed.current) {
      endTyping();
      return;
    }
    const at = pointAt(e);
    if (tool === 'text') {
      const r = canvas.current.getBoundingClientRect();
      setTyping({ at, color, left: ((e.clientX - r.left) / r.width) * 100, top: ((e.clientY - r.top) / r.height) * 100, size: (scaleOf(width, height).font / width) * r.width, text: '' });
      return;
    }
    canvas.current.setPointerCapture(e.pointerId);
    setLive(tool === 'pen' ? { tool, color, points: [at] } : { tool, color, from: at, to: at });
  };
  const move = (e) => {
    if (!live) return;
    const at = pointAt(e);
    setLive(live.tool === 'pen' ? { ...live, points: [...live.points, at] } : { ...live, to: at });
  };
  const up = () => {
    if (live && meant(live, scaleOf(width, height))) setShapes([...shapes, live]);
    setLive(null);
  };

  const save = async () => {
    setBusy(true);
    try {
      paint(canvas.current.getContext('2d', { willReadFrequently: true }), picture, withTyped(shapes));
      const type = image.type === 'image/jpeg' ? 'image/jpeg' : 'image/png';
      const blob = await new Promise((done) => canvas.current.toBlob(done, type, 0.92));
      if (!blob) throw new Error('The picture couldn’t be saved.');
      const name = image.name.replace(/\.\w{2,4}$/, '');
      await onSave(new File([blob], `${name}.${type === 'image/jpeg' ? 'jpg' : 'png'}`, { type }));
    } catch (err) {
      toast.error(err.message);
      setBusy(false);
    }
  };

  const changed = shapes.length > 0 || !!typing?.text.trim();
  return (
    <Modal
      title="Draw on the picture"
      size="lg"
      className="picture-draw"
      onRequestClose={() => {
        if (typing) endTyping();
        else if (!live) onClose();
      }}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" icon={Check} disabled={!changed || busy} onClick={save}>
            Save drawing
          </Button>
        </>
      }
    >
      <div className="picture-draw__tools" role="toolbar" aria-label="Drawing tools">
        {TOOLS.map(({ id, label, icon: Icon, tone }) => (
          <button key={id} type="button" className={cx('draw-tool', `status--${tone}`, tool === id && 'is-on')} aria-pressed={tool === id} onClick={() => { endTyping(); setTool(id); }}>
            <Icon size={16} aria-hidden /> <span>{label}</span>
          </button>
        ))}
        <span className="picture-draw__colors" role="group" aria-label="Colour">
          {COLORS_DRAW.map((c, i) => (
            <button key={c} type="button" className={cx('draw-color', color === c && 'is-on', ['Yellow', 'White'].includes(COLOR_NAMES[i]) && 'is-light')} style={{ background: c }} title={COLOR_NAMES[i]} aria-label={COLOR_NAMES[i]} aria-pressed={color === c} disabled={tool === 'blur'} onClick={() => { setColor(c); if (typing) setTyping({ ...typing, color: c }); }}>
              {color === c && <Check size={15} strokeWidth={3} aria-hidden />}
            </button>
          ))}
        </span>
        <button type="button" className="draw-tool draw-tool--undo status--grey" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!shapes.length} onClick={undo}>
          <Undo2 size={16} aria-hidden />
        </button>
      </div>
      <div className="picture-draw__stage">
        {picture && (
          <div className="picture-draw__fit">
            <canvas ref={canvas} width={width} height={height} className={`is-${tool}`} aria-label={`${image.name}, to draw on`} onMouseDown={(e) => e.preventDefault()} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => setLive(null)} />
            {typing && (
              <textarea
                autoFocus
                rows={Math.max(1, typing.text.split('\n').length)}
                className="picture-draw__text"
                aria-label="Text on the picture"
                placeholder="Type here"
                style={{ left: `${typing.left}%`, top: `${typing.top}%`, color: typing.color, fontSize: Math.max(12, typing.size) }}
                value={typing.text}
                onChange={(e) => setTyping({ ...typing, text: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    endTyping();
                  }
                }}
              />
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
