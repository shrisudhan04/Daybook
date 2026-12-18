/**
 * Everything the site shows comes from the files in this folder; the pages only lay it out.
 * To add a feature, add an entry to the module's file in ./features: it gets its page, its card, its place in the
 * sidebar, search and the PDF manuals without any other change. See README.md for the fields.
 */
import { plain } from '../lib/Rich';
import { makeSearch } from '../lib/search';
import { FAQS } from './faqs';
import { FEATURES } from './features';
import { GETTING_STARTED } from './gettingStarted';
import { MODULES } from './modules';
import { ISSUES as GENERAL_ISSUES } from './troubleshooting';
import { VIDEOS } from './videos';
import generatedShots from './generated/shots.json';
import generatedVideos from './generated/videos.json';
import generatedManuals from './generated/manuals.json';

export { SITE, POPULAR, SUPPORT } from './site';
export { SHORTCUTS } from './shortcuts';
export { MODULES, FEATURES, GETTING_STARTED, FAQS };

/** The general problems, then every feature's own problems grouped by module, each linked back to its feature. */
export const ISSUES = [
  ...GENERAL_ISSUES,
  ...MODULES.map((m) => ({
    id: `in-${m.id}`,
    title: m.title,
    items: FEATURES.filter((f) => f.module === m.id).flatMap((f) =>
      (f.issues || []).map((i, n) => ({ ...i, id: `${f.id}-${n + 1}`, related: [f.id, ...(i.related || [])], keywords: [...(i.keywords || []), ...(f.keywords || []).slice(0, 3)] })),
    ),
  })).filter((c) => c.items.length),
];

const byId = (list) => new Map(list.map((x) => [x.id, x]));

const moduleMap = byId(MODULES);
const featureMap = byId(FEATURES);
const shotMap = byId(generatedShots);
const madeVideos = byId(generatedVideos);

export const SHOTS = generatedShots;
export const VIDEO_LIST = VIDEOS.map((v) => ({ ...v, ...(madeVideos.get(v.id) || {}) }));
const videoMap = byId(VIDEO_LIST);
export const MANUALS = generatedManuals;

export const moduleById = (id) => moduleMap.get(id);
export const featureById = (id) => featureMap.get(id);
export const shotById = (id) => shotMap.get(id);
export const videoById = (id) => videoMap.get(id);
export const featuresOf = (moduleId) => FEATURES.filter((f) => f.module === moduleId);
export const guideById = (id) => GETTING_STARTED.find((g) => g.id === id);
export const featurePath = (f) => `/features/${f.module}/${f.id}`;

/** Every screenshot a feature uses: its own gallery, plus those placed beside steps. */
export function shotsOf(feature) {
  const ids = new Set(feature.shots || []);
  for (const list of Object.values(feature.steps || {})) for (const s of list) if (s.shot) ids.add(s.shot);
  return [...ids].filter((id) => shotMap.has(id));
}

/** Last date anything in a feature changed, for "Recently updated". */
export const RECENT = [...FEATURES].sort((a, b) => String(b.updated).localeCompare(String(a.updated))).slice(0, 6);

const stepText = (f) =>
  Object.values(f.steps || {})
    .flat()
    .map((s) => (typeof s === 'string' ? s : s.text))
    .join(' ');

// On-screen names in the steps ([[Add row]]) become their own search results, so a reader can search for a button.
const uiEntries = FEATURES.flatMap((f) => {
  const labels = new Set();
  for (const m of stepText(f).matchAll(/\[\[([^\]]+)\]\]/g)) labels.add(m[1]);
  return [...labels].map((label) => ({
    kind: 'ui',
    title: label,
    text: `${f.title}: ${f.summary}`,
    where: `${moduleById(f.module)?.title} › ${f.title}`,
    path: `${featurePath(f)}#steps`,
    weight: 0.8,
  }));
});

export const search = makeSearch([
  ...MODULES.map((m) => ({ kind: 'module', title: m.title, text: m.summary, keywords: m.keywords, path: `/features/${m.id}`, weight: 1.1 })),
  ...FEATURES.map((f) => ({
    kind: 'feature',
    title: f.title,
    text: [f.summary, plain(f.purpose), stepText(f), ...(f.notes || []), ...(f.issues || []).map((i) => i.problem)].join(' '),
    keywords: f.keywords,
    where: moduleById(f.module)?.title,
    path: featurePath(f),
    weight: 1.2,
  })),
  ...uiEntries,
  ...GETTING_STARTED.map((g) => ({
    kind: 'start',
    title: g.title,
    text: [g.summary, ...g.sections.flatMap((s) => [s.heading, ...(s.body || []), ...(s.steps || [])])].join(' '),
    keywords: g.keywords,
    path: `/getting-started/${g.id}`,
  })),
  ...VIDEO_LIST.map((v) => ({ kind: 'video', title: v.title, text: v.description, keywords: [moduleById(v.module)?.title], where: moduleById(v.module)?.title, path: `/videos/${v.id}` })),
  ...FAQS.flatMap((c) => c.items.map((q) => ({ kind: 'faq', title: q.q, text: plain([q.a].flat().join(' ')), keywords: q.keywords, where: c.title, path: `/faq#${q.id}` }))),
  ...ISSUES.flatMap((c) =>
    c.items.map((i) => ({
      kind: 'issue',
      title: i.problem,
      text: [i.message, i.cause, ...(i.fix || [])].filter(Boolean).join(' '),
      keywords: i.keywords,
      where: c.title,
      path: `/troubleshooting#${i.id}`,
    })),
  ),
]);
