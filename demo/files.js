// Small made-up files for the demo's Documents and Tickets: a one-page PDF written by hand, a Word file made with
// the docx library the app itself uses, and a CSV sheet.

/** A one-page PDF with a heading and a few lines of text, as bytes. */
export function samplePdf(title, lines) {
  const esc = (t) => t.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = [`BT /F1 26 Tf 60 770 Td (${esc(title)}) Tj ET`, ...lines.map((l, i) => `BT /F1 13 Tf 60 ${730 - i * 22} Td (${esc(l)}) Tj ET`)].join('\n');
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
  ];
  let out = '%PDF-1.4\n';
  const offsets = objects.map((body, i) => {
    const at = out.length;
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
    return at;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return [...new TextEncoder().encode(out)];
}

/** A short packing list as a Word file, as bytes. */
export async function sampleDocx() {
  const { Document, Packer, Paragraph, HeadingLevel, TextRun } = await import('docx');
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: 'Packing list', heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun('A made-up list for the Onedesk demo.')] }),
          new Paragraph({ text: 'Clothes', heading: HeadingLevel.HEADING_2 }),
          ...['Light shirts', 'Swimwear', 'Sandals', 'Rain jacket'].map((t) => new Paragraph({ text: t, bullet: { level: 0 } })),
          new Paragraph({ text: 'Documents', heading: HeadingLevel.HEADING_2 }),
          ...['Tickets (in Onedesk)', 'ID card', 'Hotel booking'].map((t) => new Paragraph({ text: t, bullet: { level: 0 } })),
        ],
      },
    ],
  });
  return [...new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer())];
}

export function sampleCsv() {
  return [...new TextEncoder().encode('Item,Planned,Spent\nFlights,9000,8650\nGuest house,7500,7500\nFood,6000,2100\nActivities,4000,1200\n')];
}
