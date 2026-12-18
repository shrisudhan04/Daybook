// Checks the manual's content before a build: every id, link, screenshot and video it names must exist.
// `npm run check` — exits 1 on an error. Missing screenshots/videos are errors once `npm run capture` has run.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAQS } from '../src/content/faqs.js';
import { FEATURES } from '../src/content/features/index.js';
import { GETTING_STARTED } from '../src/content/gettingStarted.js';
import { MODULES } from '../src/content/modules.js';
import { SITE } from '../src/content/site.js';
import { ISSUES } from '../src/content/troubleshooting.js';
import { VIDEOS } from '../src/content/videos.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const json = (p) => JSON.parse(readFileSync(join(root, 'src/content/generated', p), 'utf8'));
const shots = json('shots.json');
const made = json('videos.json');
const manuals = json('manuals.json');
const captured = shots.length > 0;

const errors = [];
const warnings = [];
const err = (m) => errors.push(m);

const ids = (list, what) => {
  const seen = new Set();
  for (const x of list) {
    if (seen.has(x.id)) err(`${what} id "${x.id}" is used twice`);
    seen.add(x.id);
  }
  return seen;
};
const moduleIds = ids(MODULES, 'Module');
const featureIds = ids(FEATURES, 'Feature');
const guideIds = ids(GETTING_STARTED, 'Getting-started');
const videoIds = ids(VIDEOS, 'Video');
const shotIds = new Set(shots.map((s) => s.id));
ids(FAQS.flatMap((c) => c.items), 'FAQ');
ids(ISSUES.flatMap((c) => c.items), 'Troubleshooting');

const usedShots = new Set();
const shot = (id, where) => {
  usedShots.add(id);
  if (captured && !shotIds.has(id)) err(`${where}: screenshot "${id}" was not captured`);
};

// Every internal link written as (text)(/path) must lead to a page that exists.
function checkLinks(text, where) {
  for (const m of String(text).matchAll(/\]?\(([^()]+)\)\((\/[^)\s]*)\)/g)) {
    const [path, hash] = m[2].split('#');
    const parts = path.split('/').filter(Boolean);
    let ok = false;
    if (parts.length === 0) ok = true;
    else if (parts[0] === 'features') {
      ok = parts.length === 1 || (moduleIds.has(parts[1]) && (parts.length === 2 || (featureIds.has(parts[2]) && FEATURES.find((f) => f.id === parts[2]).module === parts[1])));
    } else if (parts[0] === 'getting-started') ok = guideIds.has(parts[1]);
    else if (parts[0] === 'videos') ok = !parts[1] || videoIds.has(parts[1]);
    else ok = ['gallery', 'downloads', 'faq', 'troubleshooting', 'support', 'shortcuts', 'search'].includes(parts[0]) && parts.length === 1;
    if (!ok) err(`${where}: link to "${m[2]}" leads nowhere`);
    void hash;
  }
}
const walk = (value, where) => {
  if (typeof value === 'string') checkLinks(value, where);
  else if (Array.isArray(value)) value.forEach((v) => walk(v, where));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => walk(v, where));
};

for (const m of MODULES) {
  if (m.shot) shot(m.shot, `Module ${m.id}`);
  if (!FEATURES.some((f) => f.module === m.id)) err(`Module ${m.id} has no features`);
  walk(m, `Module ${m.id}`);
}

const REQUIRED = ['id', 'module', 'title', 'summary', 'purpose', 'steps', 'platforms', 'updated'];
for (const f of FEATURES) {
  const where = `Feature ${f.id}`;
  for (const k of REQUIRED) if (f[k] == null) err(`${where}: missing "${k}"`);
  if (!moduleIds.has(f.module)) err(`${where}: module "${f.module}" does not exist`);
  for (const r of f.related || []) if (!featureIds.has(r)) err(`${where}: related "${r}" does not exist`);
  if (f.video && !videoIds.has(f.video)) err(`${where}: video "${f.video}" is not in videos.js`);
  for (const s of f.shots || []) shot(s, where);
  const lists = Object.entries(f.steps || {});
  if (!lists.length) err(`${where}: no steps`);
  for (const [p, list] of lists) {
    if (!['all', 'desktop', 'phone'].includes(p)) err(`${where}: steps.${p} should be all, desktop or phone`);
    if (!list.length) err(`${where}: steps.${p} is empty`);
    for (const s of list) if (typeof s === 'object' && s.shot) shot(s.shot, where);
  }
  for (const p of f.platforms || []) if (!['desktop', 'phone'].includes(p)) err(`${where}: platform "${p}"`);
  walk(f, where);
}

for (const g of GETTING_STARTED) {
  for (const s of g.sections) for (const id of s.shots || []) shot(id, `Guide ${g.id}`);
  walk(g, `Guide ${g.id}`);
}
for (const id of SITE.popularGuides) if (!featureIds.has(id)) err(`SITE.popularGuides: "${id}" does not exist`);
for (const id of [SITE.desktopStart, SITE.phoneStart]) if (!guideIds.has(id)) err(`SITE: guide "${id}" does not exist`);

for (const c of FAQS) for (const q of c.items) {
  walk(q, `FAQ ${q.id}`);
  if (q.more) checkLinks(`(x)(${q.more})`, `FAQ ${q.id} "more"`);
}
for (const c of ISSUES) for (const i of c.items) {
  for (const r of i.related || []) if (!featureIds.has(r)) err(`Issue ${i.id}: related "${r}" does not exist`);
  if (i.guide && !guideIds.has(i.guide)) err(`Issue ${i.id}: guide "${i.guide}" does not exist`);
  if (i.shot) shot(i.shot, `Issue ${i.id}`);
  walk(i, `Issue ${i.id}`);
}

for (const v of VIDEOS) {
  if (!moduleIds.has(v.module)) err(`Video ${v.id}: module "${v.module}" does not exist`);
  if (v.feature && !featureIds.has(v.feature)) err(`Video ${v.id}: feature "${v.feature}" does not exist`);
  if (made.length && !made.some((m) => m.id === v.id)) err(`Video ${v.id} was not recorded`);
}

// Files the generated lists point at must be on disk.
const pub = (p) => join(root, 'public', p.replace(/^\//, ''));
for (const s of shots) if (!existsSync(pub(s.file))) err(`Screenshot file ${s.file} is missing`);
for (const v of made) for (const p of [v.file, v.poster]) if (p && !existsSync(pub(p))) err(`Video file ${p} is missing`);
for (const m of manuals) if (!existsSync(pub(m.file))) err(`Manual ${m.file} is missing`);
for (const s of shots) if (!usedShots.has(s.id)) warnings.push(`Screenshot "${s.id}" is captured but no page uses it (it still shows in the gallery)`);

if (!captured) warnings.push(`No screenshots captured yet: ${usedShots.size} are named in the content. Run npm run capture.`);
if (!manuals.length) warnings.push('No PDF manuals yet. Run npm run pdf.');

for (const w of warnings) console.log(`warning  ${w}`);
for (const e of errors) console.log(`error    ${e}`);
console.log(`\n${FEATURES.length} features in ${MODULES.length} modules, ${GETTING_STARTED.length} guides, ${FAQS.flatMap((c) => c.items).length} FAQs, ${VIDEOS.length} videos, ${usedShots.size} screenshots named.`);
console.log(errors.length ? `${errors.length} error(s).` : 'No errors.');
process.exit(errors.length ? 1 : 0);
