/** The weekly report as a Word document or a PDF (Blobs). The libraries only load when a file is made. */
import { dayName, reportLine } from '../utils/weekReport';

const BLUE = '2F55D4';
const GREY = '5F6B7E';

export async function reportWord(title, report) {
  const { Document, HeadingLevel, Packer, Paragraph, TextRun } = await import('docx');
  const run = (text, options = {}) => new TextRun({ text, ...options });
  return Packer.toBlob(
    new Document({
      title: `${title}, ${report.name}`,
      creator: 'Onedesk',
      styles: { default: { document: { run: { font: 'Calibri', size: 22 }, paragraph: { spacing: { line: 264 } } } } },
      sections: [
        {
          children: [
            new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 40 }, children: [run(title, { bold: true, size: 36, font: 'Calibri' })] }),
            new Paragraph({ spacing: { after: 40 }, children: [run(`Weekly report, ${report.name}`, { size: 24 })] }),
            new Paragraph({ spacing: { after: 160 }, children: [run(reportLine(report), { color: GREY })] }),
            ...report.groups.flatMap((g) => [
              new Paragraph({
                heading: HeadingLevel.HEADING_1,
                keepNext: true,
                spacing: { before: 240, after: 80 },
                children: [run(`${g.name} (${g.count})`, { bold: true, size: 26, font: 'Calibri', color: BLUE }), ...(g.hours ? [run(`   ${g.hours} h`, { size: 22, font: 'Calibri', color: GREY })] : [])],
              }),
              ...g.rows.map(
                (r) =>
                  new Paragraph({
                    bullet: { level: 0 },
                    spacing: { after: 80 },
                    children: [run(r.about), ...[[dayName(r.day), ...r.facts, r.hours ? `${r.hours} h` : ''].filter(Boolean).join(' · ')].filter(Boolean).map((t) => run(t, { break: 1, size: 19, color: GREY }))],
                  }),
              ),
            ]),
          ],
        },
      ],
    }),
  );
}

const SCALE = 3; // how sharp text drawn as a picture is

export async function reportPdf(title, report) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${title}, ${report.name}`);
  pdf.setCreator('Onedesk');
  const [normal, bold] = [await pdf.embedFont(StandardFonts.Helvetica), await pdf.embedFont(StandardFonts.HelveticaBold)];
  const color = (hex) => rgb(...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
  const [W, H, M] = [595, 842, 52];
  let page = pdf.addPage([W, H]);
  let y = H - M;
  const canvas = document.createElement('canvas').getContext('2d');

  // The PDF's own fonts know the Latin letters only; a line in Arabic, say, is drawn by the browser and goes in as a picture.
  const known = (text, font) => {
    try {
      font.encodeText(text);
      return true;
    } catch {
      return false;
    }
  };
  const css = (font, size) => `${font === bold ? 'bold ' : ''}${size}px Arial, sans-serif`;
  const widthOf = (text, font, size) => {
    if (known(text, font)) return font.widthOfTextAtSize(text, size);
    canvas.font = css(font, size);
    return canvas.measureText(text).width;
  };
  const wrap = (text, font, size, width) => {
    const lines = [];
    let line = '';
    for (let word of text.split(' ')) {
      const longer = line ? `${line} ${word}` : word;
      if (widthOf(longer, font, size) <= width) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      // A word wider than the page (a web address) breaks where it has to.
      while (widthOf(word, font, size) > width) {
        let n = word.length - 1;
        while (n > 1 && widthOf(word.slice(0, n), font, size) > width) n -= 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    return line ? [...lines, line] : lines;
  };
  const room = (height) => {
    if (y - height >= M) return;
    page = pdf.addPage([W, H]);
    y = H - M;
  };
  const drawLine = async (text, { font, size, hex, x }) => {
    if (known(text, font)) {
      page.drawText(text, { x, y, size, font, color: color(hex) });
      return;
    }
    const el = document.createElement('canvas');
    const width = widthOf(text, font, size);
    el.width = Math.ceil(width * SCALE) + 2;
    el.height = Math.ceil(size * 1.5 * SCALE);
    const c = el.getContext('2d');
    c.scale(SCALE, SCALE);
    c.font = css(font, size);
    c.fillStyle = `#${hex}`;
    c.direction = /[\u0590-\u08ff]/.test(text) ? 'rtl' : 'ltr';
    c.textAlign = 'left';
    c.fillText(text, 0, size * 1.1);
    const image = await pdf.embedPng(el.toDataURL('image/png'));
    page.drawImage(image, { x, y: y - size * 0.4, width: el.width / SCALE, height: el.height / SCALE });
  };
  const write = async (text, { font = normal, size = 10.5, hex = '1C2434', x = M, after = 4 } = {}) => {
    for (const line of wrap(text, font, size, W - M - x)) {
      room(size * 1.4);
      y -= size;
      await drawLine(line, { font, size, hex, x });
      y -= size * 0.4;
    }
    y -= after;
  };

  await write(title, { font: bold, size: 20, after: 4 });
  await write(`Weekly report, ${report.name}`, { size: 12, after: 4 });
  await write(reportLine(report), { hex: GREY, after: 14 });
  for (const g of report.groups) {
    room(60); // a heading never stands alone at the foot of a page
    y -= 8;
    await write(`${g.name} (${g.count})${g.hours ? `  ·  ${g.hours} h` : ''}`, { font: bold, size: 13, hex: BLUE, after: 5 });
    for (const r of g.rows) {
      room(30);
      page.drawCircle({ x: M + 3, y: y - 7, size: 1.8, color: color(BLUE) });
      await write(r.about, { x: M + 14, after: 1 });
      const facts = [dayName(r.day), ...r.facts, r.hours ? `${r.hours} h` : ''].filter(Boolean).join(' · ');
      if (facts) await write(facts, { x: M + 14, size: 9, hex: GREY, after: 6 });
      else y -= 5;
    }
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => p.drawText(`${i + 1} / ${pages.length}`, { x: W - M - 20, y: 28, size: 8, font: normal, color: color(GREY) }));
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
