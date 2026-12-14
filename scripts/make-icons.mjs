// Renders Daybook's logo into the PNG icons the platforms need.
// Run with `npm run icons`; the results are committed, so this only reruns when the logo changes.
import { mkdir, writeFile } from 'node:fs/promises';
import sharp from 'sharp';

// The day's list: two things done and one still open. Drawn on a 64 by 64 tile.
const TILE = '#E6ECFC';
const BLUE = '#2F55D4';
const INK = '#16308F';
const OPEN = '#8BA4F7';
const list =
  `<g stroke-linecap="round" stroke-width="6" fill="none"><path d="M30 19h20M30 32h14" stroke="${INK}"/><path d="M30 45h18" stroke="${OPEN}"/></g>` +
  `<circle cx="18" cy="19" r="5.5" fill="${BLUE}"/><circle cx="18" cy="32" r="5.5" fill="${BLUE}"/><circle cx="18" cy="45" r="4" fill="none" stroke="${OPEN}" stroke-width="3"/>`;
const scaled = (k) => `<g transform="translate(${32 - 32 * k} ${32 - 32 * k}) scale(${k})">${list}</g>`;
const svg = (body, bg = 'none') =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" fill="${bg}"/>${body}</svg>`);

const rounded = svg(`<rect x="6" y="6" width="52" height="52" rx="14" fill="${TILE}"/>${scaled(0.8125)}`);
// Full-bleed square for iOS and the store, which round the corners themselves.
const square = svg(scaled(0.95), TILE);
// Android adaptive icons: the foreground must fit the middle two thirds.
const foreground = svg(scaled(0.8));
const background = svg('', TILE);

const png = (input, size, file) => sharp(input, { density: 1200 }).resize(size, size).png().toFile(file);

async function splash(file, bg) {
  const logo = await sharp(rounded, { density: 1200 }).resize(512, 512).png().toBuffer();
  await sharp({ create: { width: 2732, height: 2732, channels: 4, background: bg } })
    .composite([{ input: logo, gravity: 'center' }])
    .png()
    .toFile(file);
}

await mkdir('assets', { recursive: true });
await mkdir('build', { recursive: true });
await png(square, 1024, 'assets/icon-only.png');
await png(foreground, 1024, 'assets/icon-foreground.png');
await png(background, 1024, 'assets/icon-background.png');
await splash('assets/splash.png', '#f6f7fb');
await splash('assets/splash-dark.png', '#14161c');
// Windows: electron-builder turns the 512 px PNG into the .exe and installer icon.
await png(rounded, 512, 'build/icon.png');
await png(rounded, 32, 'build/tray.png');
await png(rounded, 64, 'build/tray@2x.png');
// Large icon for Android notifications and the alarm screen.
await mkdir('android/app/src/main/res/drawable-nodpi', { recursive: true });
await png(rounded, 256, 'android/app/src/main/res/drawable-nodpi/ic_notification_large.png');
await png(rounded, 192, 'public/icon-192.png');
await png(rounded, 512, 'public/icon-512.png');
await writeFile('public/favicon.svg', rounded);
await writeFile('public/apple-touch-icon.png', await sharp(square, { density: 1200 }).resize(180, 180).png().toBuffer());
console.log('Icons written to assets/, build/ and public/.');
