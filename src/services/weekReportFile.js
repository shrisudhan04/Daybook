/**
 * The weekly report as a Word document or a PDF (Blobs), in Onedesk's own fonts: Fraunces for the title, Onest for the
 * text (both under the SIL Open Font License), carried in the file. The libraries only load when a file is made.
 */
import text from '../assets/report/onest.ttf?url';
import strong from '../assets/report/onest-semibold.ttf?url';
import title from '../assets/report/fraunces-semibold.ttf?url';
import { plural } from '../utils/cx';
import { dayParts, factsOf } from '../utils/weekReport';

const INK = '182034';
const GREY = '4A5468';
const LINE = 'DDE2EA';
const CHIP = 'F1F3F7';
const BLUE = '2442A8';
// Each status colour with its light background.
const TONES = { green: ['1F7A44', 'E9F2EC'], blue: ['1F63BD', 'E9EFF8'], amber: ['8F6200', 'F4EFE6'], grey: ['5B6477', 'EFF0F2'] };

async function loadFonts() {
  const get = async (url) => {
    const answer = await fetch(url);
    if (!answer.ok) throw new Error("Couldn't load the report's fonts.");
    return new Uint8Array(await answer.arrayBuffer());
  };
  const [t, s, h] = await Promise.all([text, strong, title].map(get));
  return { text: t, strong: s, title: h };
}

/** The numbers at the top: [{ value, label, tone: [colour, background] }]. */
const sums = (report) => [
  ...report.groups.map((g) => ({ value: String(g.count), label: g.name, tone: TONES[g.tone] })),
  ...(report.hours ? [{ value: String(report.hours), label: 'Hours', tone: [BLUE, 'E6ECFC'] }] : []),
];

export async function reportWord(name, report, fonts = loadFonts) {
  const { AlignmentType, BorderStyle, Document, Footer, HeadingLevel, PageNumber, Packer, Paragraph, ShadingType, Table, TableCell, TableLayoutType, TableRow, TextRun, VerticalAlign, WidthType } = await import('docx');
  const files = await fonts();
  const [TEXT, STRONG, TITLE] = ['Onest', 'Onest SemiBold', 'Fraunces SemiBold'];
  const run = (value, options = {}) => new TextRun({ text: value, font: TEXT, color: INK, ...options });
  const none = { style: BorderStyle.NONE, size: 0, color: 'auto' };
  const bare = { top: none, bottom: none, left: none, right: none };
  const line = { style: BorderStyle.SINGLE, size: 4, color: LINE };
  const WIDTH = 9860; // the page inside its margins, in twentieths of a point
  const DAY = 1240;
  const table = (widths, rows) =>
    new Table({ layout: TableLayoutType.FIXED, width: { size: WIDTH, type: WidthType.DXA }, columnWidths: widths, borders: { ...bare, insideHorizontal: none, insideVertical: none }, rows });
  const cell = (width, children, options = {}) => new TableCell({ width: { size: width, type: WidthType.DXA }, borders: bare, children, ...options });

  const tops = sums(report);
  const APART = 160; // an empty cell between two boxes
  const each = Math.floor((WIDTH - APART * (tops.length - 1)) / Math.max(tops.length, 1));
  const top = table(
    tops.flatMap((_, i) => (i ? [APART, each] : [each])),
    [
      new TableRow({
        children: tops.flatMap((s, i) => [
          ...(i ? [cell(APART, [new Paragraph({})])] : []),
          cell(
            each,
            [
              new Paragraph({ children: [run(s.value, { font: TITLE, size: 40, color: s.tone[0] })] }),
              new Paragraph({ children: [run(s.label, { size: 18, color: GREY })] }),
            ],
            {
              shading: { type: ShadingType.CLEAR, fill: s.tone[1], color: 'auto' },
              margins: { top: 100, bottom: 100, left: 200, right: 100 },
            },
          ),
        ]),
      }),
    ],
  );

  const rowOf = (r, above) => {
    const day = dayParts(r, above);
    const { chips, lines } = factsOf(r);
    const borders = { ...bare, top: day && above ? line : none };
    const margins = { top: 100, bottom: 120, left: 0, right: 80 };
    return new TableRow({
      cantSplit: true,
      children: [
        cell(DAY, [new Paragraph({ children: day ? [run(day[0], { font: STRONG, size: 18 }), run(day[1], { size: 18, color: GREY, break: 1 })] : [] })], { borders, margins }),
        cell(
          WIDTH - DAY,
          [
            new Paragraph({ children: [run(r.about, { size: 21 })] }),
            ...lines.map(([n, v]) => new Paragraph({ spacing: { before: 40 }, children: [run(`${n}  `, { font: STRONG, size: 18 }), run(v, { size: 18, color: GREY })] })),
            ...(chips.length
              ? [
                  new Paragraph({
                    spacing: { before: 60 },
                    children: chips.flatMap(([n, v]) => {
                      const shading = { type: ShadingType.CLEAR, fill: CHIP, color: 'auto' };
                      return [run(n ? `\u00a0${n} ` : '\u00a0', { size: 17, color: GREY, shading }), run(`${v}\u00a0`, { font: STRONG, size: 17, shading }), run('   ', { size: 17 })];
                    }),
                  }),
                ]
              : []),
          ],
          { borders, margins, verticalAlign: VerticalAlign.TOP },
        ),
      ],
    });
  };

  return Packer.toBlob(
    new Document({
      title: `${name}, ${report.name}`,
      creator: 'Onedesk',
      fonts: [
        { name: TEXT, data: files.text },
        { name: STRONG, data: files.strong },
        { name: TITLE, data: files.title },
      ],
      styles: { default: { document: { run: { font: TEXT, size: 21, color: INK }, paragraph: { spacing: { line: 276 } } } } },
      sections: [
        {
          properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1020, bottom: 1020, left: 1020, right: 1020 } } },
          footers: {
            default: new Footer({
              children: [
                new Paragraph({
                  alignment: AlignmentType.RIGHT,
                  children: [new TextRun({ font: TEXT, size: 16, color: GREY, children: [`${name}, ${report.name}    `, PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES] })],
                }),
              ],
            }),
          },
          children: [
            new Paragraph({ heading: HeadingLevel.TITLE, spacing: { after: 20 }, children: [run(name, { font: TITLE, size: 52 })] }),
            new Paragraph({ spacing: { after: 240 }, children: [run('Weekly report  ', { font: STRONG, size: 22 }), run(report.name, { size: 22, color: GREY })] }),
            ...(tops.length ? [top] : []),
            ...report.groups.flatMap((g) => [
              new Paragraph({
                heading: HeadingLevel.HEADING_1,
                keepNext: true,
                spacing: { before: 360, after: 60 },
                border: { bottom: { ...line, space: 4 } },
                children: [
                  run(g.name, { font: STRONG, size: 26, color: TONES[g.tone][0] }),
                  run(`   ${plural(g.count, 'row')}${g.hours ? `, ${g.hours} h` : ''}`, { size: 20, color: GREY }),
                ],
              }),
              table([DAY, WIDTH - DAY], g.rows.map((r, i) => rowOf(r, g.rows[i - 1]))),
            ]),
          ],
        },
      ],
    }),
  );
}

const SCALE = 3; // how sharp text drawn as a picture is

export async function reportPdf(name, report, fonts = loadFonts) {
  const [{ PDFDocument, rgb }, { default: fontkit }, files] = await Promise.all([import('pdf-lib'), import('@pdf-lib/fontkit'), fonts()]);
  const pdf = await PDFDocument.create();
  pdf.registerFontkit(fontkit);
  pdf.setTitle(`${name}, ${report.name}`);
  pdf.setCreator('Onedesk');
  const embed = async (data, css) => {
    const font = await pdf.embedFont(data, { subset: true });
    return { font, css, letters: new Set(font.getCharacterSet()) };
  };
  const TEXT = await embed(files.text, "400 {}px 'Onest Variable', Arial, sans-serif");
  const STRONG = await embed(files.strong, "600 {}px 'Onest Variable', Arial, sans-serif");
  const TITLE = await embed(files.title, "600 {}px 'Fraunces Variable', Georgia, serif");
  const color = (hex) => rgb(...[0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255));
  const [W, H, M, FOOT] = [595, 842, 46, 58];
  const DAY = 62;
  let page = pdf.addPage([W, H]);
  let y = H - M; // the top of what comes next
  const canvas = document.createElement('canvas').getContext('2d');

  // The fonts know the Latin letters only; a line in Arabic, say, is drawn by the browser and goes in as a picture.
  const known = (value, f) => [...value].every((c) => f.letters.has(c.codePointAt(0)));
  const css = (f, size) => f.css.replace('{}', size);
  const widthOf = (value, f, size) => {
    if (known(value, f)) return f.font.widthOfTextAtSize(value, size);
    canvas.font = css(f, size);
    return canvas.measureText(value).width;
  };
  const wrap = (value, f, size, width, first = 0) => {
    const lines = [];
    let line = '';
    const space = () => width - (lines.length ? 0 : first);
    for (let word of value.split(/\s+/)) {
      const longer = line ? `${line} ${word}` : word;
      if (widthOf(longer, f, size) <= space()) {
        line = longer;
        continue;
      }
      if (line) lines.push(line);
      // A word wider than the page (a web address) breaks where it has to.
      while (widthOf(word, f, size) > width) {
        let n = word.length - 1;
        while (n > 1 && widthOf(word.slice(0, n), f, size) > width) n -= 1;
        lines.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    return line ? [...lines, line] : lines;
  };
  /** Text with its baseline at `base`. */
  const draw = async (value, x, base, f, size, hex) => {
    if (known(value, f)) {
      page.drawText(value, { x, y: base, size, font: f.font, color: color(hex) });
      return;
    }
    const el = document.createElement('canvas');
    el.width = Math.ceil(widthOf(value, f, size) * SCALE) + 2;
    el.height = Math.ceil(size * 1.5 * SCALE);
    const c = el.getContext('2d');
    c.scale(SCALE, SCALE);
    c.font = css(f, size);
    c.fillStyle = `#${hex}`;
    c.direction = /[\u0590-\u08ff]/.test(value) ? 'rtl' : 'ltr';
    c.textAlign = 'left';
    c.fillText(value, 0, size * 1.1);
    const image = await pdf.embedPng(el.toDataURL('image/png'));
    page.drawImage(image, { x, y: base - size * 0.4, width: el.width / SCALE, height: el.height / SCALE });
  };
  /** A box with round corners; `topY` is its top. */
  const box = (x, topY, w, h, r, hex) =>
    page.drawSvgPath(`M${r} 0H${w - r}Q${w} 0 ${w} ${r}V${h - r}Q${w} ${h} ${w - r} ${h}H${r}Q0 ${h} 0 ${h - r}V${r}Q0 0 ${r} 0Z`, { x, y: topY, color: color(hex) });
  const rule = (x) => page.drawLine({ start: { x, y }, end: { x: W - M, y }, thickness: 0.7, color: color(LINE) });
  /** Goes to a new page when `height` doesn't fit; says whether it did. */
  const room = (height) => {
    if (y - height >= FOOT) return false;
    page = pdf.addPage([W, H]);
    y = H - M;
    return true;
  };

  for (const l of wrap(name, TITLE, 25, W - 2 * M)) {
    y -= 25;
    await draw(l, M, y, TITLE, 25, INK);
    y -= 7;
  }
  y -= 12;
  await draw('Weekly report', M, y, STRONG, 11, INK);
  await draw(report.name, M + widthOf('Weekly report', STRONG, 11) + 8, y, TEXT, 11, GREY);
  y -= 20;

  // The numbers of the week, at most four in a row, and how they divide.
  const tops = sums(report);
  const GAP = 8;
  for (let i = 0; i < tops.length; i += 4) {
    const some = tops.slice(i, i + 4);
    const w = (W - 2 * M - GAP * (some.length - 1)) / some.length;
    for (const [n, s] of some.entries()) {
      const x = M + n * (w + GAP);
      box(x, y, w, 54, 7, s.tone[1]);
      await draw(s.value, x + 13, y - 27, TITLE, 21, s.tone[0]);
      await draw(wrap(s.label, TEXT, 9, w - 24)[0], x + 13, y - 43, TEXT, 9, GREY);
    }
    y -= 54 + GAP;
  }
  if (report.count) {
    const wide = W - 2 * M - 3 * (report.groups.length - 1);
    let x = M;
    for (const g of report.groups) {
      const w = (wide * g.count) / report.count;
      box(x, y - 2, w, 6, Math.min(3, w / 2), TONES[g.tone][0]);
      x += w + 3;
    }
    y -= 14;
  }

  const X = M + DAY;
  const RIGHT = W - M;
  for (const g of report.groups) {
    const [tone] = TONES[g.tone];
    room(96); // a heading never stands alone at the foot of a page
    y -= 28;
    page.drawCircle({ x: M + 4, y: y + 4.5, size: 4, color: color(tone) });
    await draw(g.name, M + 15, y, STRONG, 13, INK);
    await draw(String(g.count), M + 15 + widthOf(g.name, STRONG, 13) + 7, y, STRONG, 11, tone);
    if (g.hours) await draw(`${g.hours} h`, RIGHT - widthOf(`${g.hours} h`, TEXT, 10), y, TEXT, 10, GREY);
    y -= 9;
    rule(M);

    for (const [i, r] of g.rows.entries()) {
      const { chips, lines } = factsOf(r);
      const about = wrap(r.about, TEXT, 10.5, RIGHT - X);
      const long = lines.map(([n, v]) => {
        const first = widthOf(n, STRONG, 9) + 5;
        return { name: n, first, text: wrap(v, TEXT, 9, RIGHT - X, first) };
      });
      const rowsOfChips = [];
      let at = RIGHT; // the first chip starts a line of its own
      for (const [n, v] of chips) {
        const left = n ? widthOf(n, TEXT, 8.5) + 4 : 0;
        const w = left + widthOf(v, STRONG, 8.5) + 12;
        if (at + w > RIGHT) {
          rowsOfChips.push([]);
          at = X;
        }
        rowsOfChips.at(-1).push({ x: at, w, left, n, v });
        at += w + 5;
      }
      const height = 11 + about.length * 14.5 + long.reduce((n, l) => n + 2 + l.text.length * 12.5, 0) + rowsOfChips.length * 20;
      const turned = room(Math.min(height, H - M - FOOT));
      const day = dayParts(r, turned ? null : g.rows[i - 1]);
      if (day && i > 0 && !turned) {
        y -= 9;
        rule(M);
      }
      y -= 8;
      if (day) {
        await draw(day[0], M, y - 10.5, STRONG, 9, INK);
        await draw(day[1], M, y - 22.5, TEXT, 9, GREY);
      }
      for (const l of about) {
        room(14.5);
        await draw(l, X, y - 10.5, TEXT, 10.5, INK);
        y -= 14.5;
      }
      for (const l of long) {
        y -= 2;
        for (const [n, part] of l.text.entries()) {
          room(12.5);
          if (!n) await draw(l.name, X, y - 9, STRONG, 9, INK);
          await draw(part, n ? X : X + l.first, y - 9, TEXT, 9, GREY);
          y -= 12.5;
        }
      }
      for (const chipRow of rowsOfChips) {
        room(20);
        y -= 3;
        for (const c of chipRow) {
          box(c.x, y, c.w, 15, 4, CHIP);
          if (c.n) await draw(c.n, c.x + 6, y - 10.6, TEXT, 8.5, GREY);
          await draw(c.v, c.x + 6 + c.left, y - 10.6, STRONG, 8.5, INK);
        }
        y -= 17;
      }
      if (day && about.length === 1 && !long.length && !rowsOfChips.length) y -= 9; // the day takes two lines
      y -= 3;
    }
  }

  const pages = pdf.getPages();
  for (const [i, p] of pages.entries()) {
    page = p;
    const place = `${i + 1} / ${pages.length}`;
    await draw(wrap(`${name}, ${report.name}`, TEXT, 8, W - 2 * M - 60)[0], M, 30, TEXT, 8, GREY);
    await draw(place, RIGHT - widthOf(place, TEXT, 8), 30, TEXT, 8, GREY);
  }
  return new Blob([await pdf.save()], { type: 'application/pdf' });
}
