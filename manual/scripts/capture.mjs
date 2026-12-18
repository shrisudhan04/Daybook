// Takes the manual's screenshots and records its videos from a running test copy of Onedesk.
//
//   npm run capture                      everything
//   npm run capture -- --only tasks-d    just these screenshots (comma separated)
//   npm run capture -- --videos          only the videos      --shots   only the screenshots
//
// The app must be running without a Supabase account (so it never signs in or syncs), on ONEDESK_URL
// (default http://127.0.0.1:5231). SIGNIN_URL is a second copy started with a dummy Supabase address, used only
// for the sign-in screenshot. Every record is made-up demo data put in by scripts/capture/seed.js.
import { mkdirSync, readFileSync, rmSync, writeFileSync, existsSync, renameSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { chromium } from 'playwright';
import { seedApp } from './capture/seed.js';
import { SHOTS } from './capture/shots.js';
import { RECORDINGS } from './capture/videos.js';
import { makeFixtures } from './capture/fixtures.js';

/** Runs in every page of a recording: the caption box's style, and a dot that follows the pointer (headless video has none). */
function RECORDING_SCRIPT(css) {
  const add = () => {
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const dot = document.createElement('div');
    dot.id = 'capture-pointer';
    document.body.appendChild(dot);
    addEventListener('mousemove', (e) => dot.style.transform = `translate(${e.clientX - 9}px, ${e.clientY - 9}px)`, true);
    addEventListener('mousedown', () => dot.classList.add('is-down'), true);
    addEventListener('mouseup', () => dot.classList.remove('is-down'), true);
  };
  if (document.body) add();
  else addEventListener('DOMContentLoaded', add);
}

const CAPTION_CSS = `
#capture-pointer{position:fixed;left:0;top:0;width:18px;height:18px;border-radius:50%;background:rgba(47,85,212,.35);
border:2px solid #2f55d4;z-index:2147483647;pointer-events:none;transform:translate(-40px,-40px);transition:transform .03s linear}
#capture-pointer.is-down{background:rgba(47,85,212,.75)}
#capture-caption{position:fixed;left:50%;bottom:28px;transform:translateX(-50%);max-width:min(86vw,760px);z-index:2147483647;
background:rgba(17,22,40,.92);color:#fff;font:600 18px/1.4 system-ui,sans-serif;padding:12px 20px;border-radius:12px;
box-shadow:0 8px 30px rgba(0,0,0,.25);text-align:center;transition:opacity .25s;pointer-events:none}
`;

function showCaption(text) {
  let el = document.getElementById('capture-caption');
  if (!el) {
    el = document.createElement('div');
    el.id = 'capture-caption';
    document.body.appendChild(el);
  }
  el.textContent = text;
  el.style.opacity = text ? '1' : '0';
}

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.env.ONEDESK_URL || 'http://127.0.0.1:5231';
const SIGNIN = process.env.SIGNIN_URL || 'http://127.0.0.1:5232';
const args = process.argv.slice(2);
const only = args.includes('--only') ? new Set(args[args.indexOf('--only') + 1].split(',')) : null;
const doShots = !args.includes('--videos') && !args.includes('--video');
const onlyVideos = args.includes('--video') ? new Set(args[args.indexOf('--video') + 1].split(',')) : null;
const doVideos = (!args.includes('--shots') && !only) || !!onlyVideos;

const shotDir = join(root, 'public/screenshots');
const videoDir = join(root, 'public/videos');
const genDir = join(root, 'src/content/generated');
mkdirSync(shotDir, { recursive: true });
mkdirSync(videoDir, { recursive: true });

const VIEW = {
  desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const fixtures = await makeFixtures(browser);
// A throwaway master password for this run only: the vault is made fresh each time and thrown away with the profile.
// Screens are taken at 9:40 in the morning of today, so the day's timeline and "due soon" look like a working day.
const ymd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
const MORNING = new Date(`${ymd}T09:40:00+05:30`);
const masterPassword = `Capture-${randomBytes(9).toString('base64url')}`;

/** A fresh profile of the app with the demo data in it. */
async function openApp(platform, extra = {}, { vault = true, seed = true, url = BASE } = {}) {
  // A recording is filled in a browser of its own first and starts from a copy of its storage,
  // so the video opens on a ready screen instead of the app loading and being filled.
  if (extra.recordVideo && seed) {
    const { recordVideo, ...rest } = extra;
    const filler = await openApp(platform, rest, { vault, seed, url });
    const storageState = await filler.context.storageState({ indexedDB: true });
    await filler.context.close();
    const ready = await openApp(platform, { ...extra, storageState }, { vault, seed: false, url });
    await ready.page.waitForLoadState('networkidle');
    return { ...ready, ids: filler.ids };
  }
  const context = await browser.newContext({ ...VIEW[platform], colorScheme: 'light', reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'Asia/Kolkata', ...extra });
  // Recordings get captions and a visible pointer on every page they load.
  if (extra.recordVideo) await context.addInitScript(RECORDING_SCRIPT, CAPTION_CSS);
  await context.clock.install({ time: MORNING });
  await context.clock.resume();
  const openedAt = Date.now();
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
  await page.goto(url + '/');
  await page.waitForSelector('main, [role="main"], form', { timeout: 30000 });
  if (!seed) return { context, page, ids: {}, openedAt };
  const ids = await page.evaluate(seedApp, { masterPassword: vault ? masterPassword : null, ...fixtures });
  await page.reload();
  await page.waitForLoadState('networkidle');
  return { context, page, ids, openedAt };
}

/** Where an element is, in % of the picture, for the numbered marks drawn over a screenshot. */
async function markOf(page, locator, label, clip) {
  const box = await locator.first().boundingBox();
  const area = clip || { x: 0, y: 0, ...page.viewportSize() };
  if (!box || box.y + box.height < area.y || box.y > area.y + area.height || box.x > area.x + area.width) throw new Error('not in the picture');
  const pad = 4;
  const pct = (v, total) => Math.round((v / total) * 10000) / 100;
  return {
    label,
    x: pct(Math.max(0, box.x - pad - area.x), area.width),
    y: pct(Math.max(0, box.y - pad - area.y), area.height),
    w: pct(Math.min(area.width, box.width + pad * 2), area.width),
    h: pct(Math.min(area.height, box.height + pad * 2), area.height),
  };
}

const listPath = join(genDir, 'shots.json');
const previous = existsSync(listPath) ? JSON.parse(readFileSync(listPath, 'utf8')) : [];
const made = new Map(previous.map((s) => [s.id, s]));
const failed = [];

if (doShots) {
  for (const platform of ['desktop', 'phone']) {
    const todo = SHOTS.filter((s) => s.platform === platform && (!only || only.has(s.id)));
    if (!todo.length) continue;
    let app = await openApp(platform);
    for (const shot of todo) {
      process.stdout.write(`${shot.id} … `);
      try {
        // A shot that changes the profile for good (a new vault) or needs another copy of the app gets one of its own.
        const own = shot.own || shot.noVault || shot.signin ? await openApp(platform, {}, { vault: !shot.noVault, seed: !shot.signin, url: shot.signin ? SIGNIN : BASE }) : null;
        const { page, ids } = own || app;
        if (shot.url) await page.goto((shot.signin ? SIGNIN : BASE) + (typeof shot.url === 'function' ? shot.url(ids) : shot.url));
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(400);
        if (shot.go) await shot.go(page, ids, masterPassword);
        await page.waitForTimeout(shot.wait ?? 500);
        const clipBox = shot.clip ? await shot.clip(page).boundingBox() : null;
        const clip = clipBox && { x: Math.max(0, Math.floor(clipBox.x) - 16), y: Math.max(0, Math.floor(clipBox.y) - 16), width: Math.ceil(clipBox.width) + 32, height: Math.ceil(clipBox.height) + 32 };
        const marks = [];
        for (const [label, find] of shot.marks || []) marks.push(await markOf(page, find(page), label, clip).catch((e) => { throw new Error(`mark "${label}": ${e.message.split('\n')[0]}`); }));
        const file = `/screenshots/${shot.id}.png`;
        await page.screenshot({ path: join(root, 'public', file), ...(clip ? { clip } : {}) });
        const size = clip || page.viewportSize();
        made.set(shot.id, {
          id: shot.id,
          platform,
          module: shot.module,
          file,
          width: Math.round(size.width * VIEW[platform].deviceScaleFactor),
          height: Math.round(size.height * VIEW[platform].deviceScaleFactor),
          caption: shot.caption,
          description: shot.description || '',
          alt: shot.alt || shot.caption,
          marks,
        });
        console.log('ok');
        if (own) await own.context.close();
        // Each shot starts from a clean screen: no dialog or menu left open.
        await page.keyboard.press('Escape').catch(() => {});
        await page.keyboard.press('Escape').catch(() => {});
      } catch (e) {
        console.log(`FAILED: ${e.message.split('\n')[0]}`);
        failed.push(shot.id);
        await app.context.close();
        app = await openApp(platform);
      }
    }
    await app.context.close();
  }
  const order = new Map(SHOTS.map((s, i) => [s.id, i]));
  const list = [...made.values()].filter((s) => order.has(s.id)).sort((a, b) => order.get(a.id) - order.get(b.id));
  writeFileSync(listPath, JSON.stringify(list, null, 2) + '\n');
}

if (doVideos) {
  const vPath = join(genDir, 'videos.json');
  const videoList = onlyVideos && existsSync(vPath) ? JSON.parse(readFileSync(vPath, 'utf8')).filter((v) => !onlyVideos.has(v.id)) : [];
  const tmp = join(root, 'test-results/video-tmp');
  for (const rec of RECORDINGS.filter((r) => !onlyVideos || onlyVideos.has(r.id))) {
    process.stdout.write(`video ${rec.id} … `);
    const dir = join(tmp, rec.id);
    const platform = rec.platform || 'desktop';
    const size = platform === 'phone' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
    let app = null;
    let lastSaid = '(start)';
    try {
      // Seeded in a profile of its own first, so the recording starts on a ready screen.
      app = await openApp(platform, { viewport: size, deviceScaleFactor: 1, recordVideo: { dir, size } }, { vault: !rec.noVault });
      const { page, ids } = app;
      // The video starts when the page opens; its length and chapter times count from there.
      const started = app.openedAt;
      const chapters = [];
      const say = async (text, hold = 1600) => {
        lastSaid = text;
        chapters.push({ at: Math.round((Date.now() - started) / 100) / 10, text });
        await page.evaluate(showCaption, text);
        await page.waitForTimeout(hold);
      };
      await rec.run(page, { say, ids, base: BASE, fixtures });
      await page.waitForTimeout(800);
      await page.evaluate(showCaption, '');
      const poster = `/videos/${rec.id}.jpg`;
      await page.screenshot({ path: join(root, 'public', poster), type: 'jpeg', quality: 80 });
      const video = page.video();
      // Closing the page ends the video: its length counts to here.
      await page.close();
      const duration = Math.round((Date.now() - started) / 1000);
      await app.context.close();
      const raw = await video.path();
      const file = `/videos/${rec.id}.webm`;
      copyFileSync(raw, join(root, 'public', file));
      videoList.push({ id: rec.id, file, poster, duration, width: size.width, height: size.height, type: 'video/webm', chapters });
      console.log(`ok (${duration}s)`);
    } catch (e) {
      console.log(`FAILED after "${lastSaid}": ${e.message.split('\n')[0]}`);
      failed.push(rec.id);
      if (process.env.FAIL_SHOTS) await app?.page.screenshot({ path: join(process.env.FAIL_SHOTS, `${rec.id}.png`) }).catch(() => {});
      await app?.context.close().catch(() => {});
    }
  }
  const vOrder = new Map(RECORDINGS.map((r, i) => [r.id, i]));
  videoList.sort((a, b) => vOrder.get(a.id) - vOrder.get(b.id));
  writeFileSync(vPath, JSON.stringify(videoList, null, 2) + '\n');
  try {
    rmSync(tmp, { recursive: true, force: true });
  } catch {}
}

await browser.close();
for (const f of readdirSync(shotDir)) if (!made.has(f.replace(/\.png$/, '')) && f.endsWith('.png') && !only) console.log(`(old file ${f} is not used)`);
console.log(failed.length ? `\nFailed: ${failed.join(', ')}` : '\nAll done.');
process.exit(failed.length ? 1 : 0);

