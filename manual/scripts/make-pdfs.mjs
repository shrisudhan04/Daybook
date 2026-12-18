// Makes the PDF manuals: builds the site, prints its /print pages with Chrome and lists the files for the
// Download Center.   npm run pdf
//
//   public/manuals/onedesk-desktop-manual.pdf    the Desktop User Manual  (/print/desktop)
//   public/manuals/onedesk-mobile-manual.pdf     the Mobile User Manual   (/print/phone)
//   public/manuals/guides/<feature>.pdf          one guide per feature    (/print/feature/<id>)
//
// The list goes to src/content/generated/manuals.json and the site is built once more so the Download Center
// shows each file's size, pages and date.
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview } from 'vite';
import { chromium } from 'playwright';
import { FEATURES } from '../src/content/features/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public/manuals');
mkdirSync(join(outDir, 'guides'), { recursive: true });
const PORT = 5249;

console.log('Building the site…');
await build({ root, logLevel: 'warn' });
const server = await preview({ root, preview: { port: PORT, strictPort: true, host: '127.0.0.1' }, logLevel: 'warn' });
const base = `http://127.0.0.1:${PORT}`;

const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage();
const today = new Date().toISOString().slice(0, 10);
const footer = (title) => `<div style="font:9px Arial,sans-serif;color:#6f7990;width:100%;padding:0 14mm;display:flex;justify-content:space-between">
  <span>Onedesk · ${title}</span><span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span></div>`;

/** Prints one /print page to a PDF and gives its entry for manuals.json. */
async function print(path, file, title, id) {
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => window.__printReady === true, null, { timeout: 60000 });
  await page.emulateMedia({ media: 'print' });
  const target = join(outDir, file);
  await page.pdf({
    path: target,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: footer(title),
    margin: { top: '16mm', bottom: '18mm', left: '14mm', right: '14mm' },
    outline: true,
    tagged: true,
  });
  const bytes = readFileSync(target);
  const pages = (bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  return { id, file: `/manuals/${file}`, fileName: file.split('/').pop(), size: statSync(target).size, pages, updated: today };
}

const list = [];
console.log('Desktop manual…');
list.push(await print('/print/desktop', 'onedesk-desktop-manual.pdf', 'Desktop User Manual', 'desktop-manual'));
console.log('Mobile manual…');
list.push(await print('/print/phone', 'onedesk-mobile-manual.pdf', 'Mobile User Manual', 'phone-manual'));
for (const f of FEATURES) {
  process.stdout.write(`  ${f.id}\r`);
  list.push(await print(`/print/feature/${f.id}`, `guides/onedesk-${f.id}.pdf`, f.title, `feature-${f.id}`));
}
await browser.close();
await new Promise((r) => server.httpServer.close(r));

writeFileSync(join(root, 'src/content/generated/manuals.json'), JSON.stringify(list, null, 2) + '\n');
console.log('\nBuilding the site again with the list of PDFs…');
await build({ root, logLevel: 'warn' });
const [d, m] = list;
console.log(`Desktop manual: ${d.pages} pages, ${(d.size / 1048576).toFixed(1)} MB`);
console.log(`Mobile manual: ${m.pages} pages, ${(m.size / 1048576).toFixed(1)} MB`);
console.log(`${list.length - 2} feature guides.`);
