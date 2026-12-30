/**
 * Drawing on a picture. Shapes are in the picture's own pixels: { tool, color, from, to } for an arrow or box,
 * { tool: 'blur', from, to }, { tool: 'pen', color, points } and { tool: 'text', color, at, text }.
 */
export const COLORS_DRAW = ['#e5342b', '#f5b400', '#1f9d55', '#1f63bd', '#111827', '#ffffff'];

export const boxOf = (a, b) => ({ x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(a.x - b.x), h: Math.abs(a.y - b.y) });

/** Line width and letter size that suit the picture's size. */
export const scaleOf = (width, height) => {
  const side = Math.max(width, height);
  return { line: Math.max(2, Math.round(side / 260)), font: Math.max(12, Math.round(side / 38)) };
};

/** The two ends of an arrow's head. */
export function arrowHead(from, to, size) {
  const angle = Math.atan2(to.y - from.y, to.x - from.x);
  return [-1, 1].map((side) => ({ x: to.x - size * Math.cos(angle + side * 0.5), y: to.y - size * Math.sin(angle + side * 0.5) }));
}

/** Whether a shape is big enough to have been meant. */
export function meant(shape, { line }) {
  if (shape.tool === 'text') return !!shape.text.trim();
  if (shape.tool === 'pen') return shape.points.length > 1;
  const { w, h } = boxOf(shape.from, shape.to);
  return shape.tool === 'arrow' ? Math.hypot(w, h) > line * 3 : w > line * 2 && h > line * 2;
}

/**
 * How many blocks a blurred part is cut into: so few that letters can't be read or worked out again, since the
 * saved picture has only these blocks.
 */
export const blurBlocks = ({ w, h }, { font }) => ({ cols: Math.max(1, Math.round(w / (font * 0.9))), rows: Math.max(1, Math.round(h / (font * 0.9))) });

function blur(ctx, shape, size) {
  const b = boxOf(shape.from, shape.to);
  const x = Math.max(0, Math.floor(b.x));
  const y = Math.max(0, Math.floor(b.y));
  const w = Math.min(ctx.canvas.width, Math.ceil(b.x + b.w)) - x;
  const h = Math.min(ctx.canvas.height, Math.ceil(b.y + b.h)) - y;
  if (w < 1 || h < 1) return;
  const { cols, rows } = blurBlocks({ w, h }, size);
  const { data } = ctx.getImageData(x, y, w, h);
  // Each block becomes the average of its pixels.
  const sums = Array.from({ length: cols * rows }, () => [0, 0, 0, 0]);
  for (let j = 0; j < h; j += 1)
    for (let i = 0; i < w; i += 1) {
      const s = sums[Math.floor((j * rows) / h) * cols + Math.floor((i * cols) / w)];
      const p = (j * w + i) * 4;
      s[0] += data[p];
      s[1] += data[p + 1];
      s[2] += data[p + 2];
      s[3] += 1;
    }
  sums.forEach(([r, g, bl, n], k) => {
    if (!n) return;
    const c = k % cols;
    const l = Math.floor(k / cols);
    const [x0, x1] = [Math.ceil((c * w) / cols), Math.ceil(((c + 1) * w) / cols)];
    const [y0, y1] = [Math.ceil((l * h) / rows), Math.ceil(((l + 1) * h) / rows)];
    ctx.fillStyle = `rgb(${Math.round(r / n)},${Math.round(g / n)},${Math.round(bl / n)})`;
    ctx.fillRect(x + x0, y + y0, x1 - x0, y1 - y0);
  });
}

/** Draws the picture with its shapes, in order. */
export function paint(ctx, picture, shapes) {
  const { width, height } = ctx.canvas;
  const size = scaleOf(width, height);
  ctx.fillStyle = '#ffffff'; // under see-through parts
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(picture, 0, 0, width, height);
  for (const s of shapes) {
    if (s.tool === 'blur') {
      blur(ctx, s, size);
      continue;
    }
    ctx.strokeStyle = s.color;
    ctx.fillStyle = s.color;
    ctx.lineWidth = size.line;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (s.tool === 'box') {
      const b = boxOf(s.from, s.to);
      ctx.strokeRect(b.x, b.y, b.w, b.h);
    } else if (s.tool === 'arrow') {
      const [a, b] = arrowHead(s.from, s.to, size.line * 5);
      ctx.moveTo(s.from.x, s.from.y);
      ctx.lineTo(s.to.x, s.to.y);
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(s.to.x, s.to.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    } else if (s.tool === 'pen') {
      s.points.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
    } else if (s.tool === 'text') {
      ctx.font = `600 ${size.font}px Onest, system-ui, sans-serif`;
      ctx.textBaseline = 'top';
      // An edge in the opposite shade keeps letters readable on any picture.
      ctx.strokeStyle = ['#ffffff', '#f5b400'].includes(s.color) ? '#111827' : '#ffffff';
      ctx.lineWidth = Math.max(2, size.font / 6);
      s.text.split('\n').forEach((l, i) => {
        const y = s.at.y + i * size.font * 1.25;
        ctx.strokeText(l, s.at.x, y);
        ctx.fillText(l, s.at.x, y);
      });
    }
  }
}
