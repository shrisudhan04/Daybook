// Dev helper: prints the element chain around some text on a page of the seeded app.
import { chromium } from 'playwright';
import { seedApp } from './seed.js';
import { makeFixtures } from './fixtures.js';
const [platform, url, ...texts] = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
const fx = await makeFixtures(browser);
const ctx = await browser.newContext(platform === 'phone' ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
await page.goto('http://127.0.0.1:5231/');
await page.waitForSelector('main');
const ids = await page.evaluate(seedApp, { masterPassword: 'Probe-throwaway-1', ...fx });
await page.goto('http://127.0.0.1:5231' + url.replace('$module', ids.module).replace('$table', ids.table).replace('$meeting', ids.meeting).replace('$folder', ids.travelFolder));
await page.waitForTimeout(1500);
for (const t of texts) {
  if (t.startsWith('!')) { await page.keyboard.press(t.slice(1)); await page.waitForTimeout(600); continue; }
  if (t.startsWith('^')) { await page.getByRole('button', { name: t.slice(1), exact: true }).first().click(); await page.waitForTimeout(700); continue; }
  if (t.startsWith('@')) { await page.getByText(t.slice(1), { exact: true }).first().click(); await page.waitForTimeout(700); continue; }
  if (t.startsWith('?')) {
    console.log(await page.evaluate((sel) => [...document.querySelectorAll(sel)].slice(0, 60).map((e) => `${e.tagName.toLowerCase()} [${e.getAttribute('aria-label') || ''}] ${e.className && typeof e.className === 'string' ? '.' + e.className.split(' ').join('.') : ''} "${(e.innerText || e.value || e.placeholder || '').replace(/\s+/g, ' ').slice(0, 50)}"`).join('\n'), t.slice(1)));
    continue;
  }
  const out = await page.evaluate((t) => {
    const el = [...document.querySelectorAll('body *')].find((e) => e.childElementCount === 0 && e.textContent.trim() === t) || [...document.querySelectorAll('body *')].find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.includes(t)));
    if (!el) return `"${t}": not found`;
    const chain = [];
    for (let e = el; e && e !== document.body && chain.length < 7; e = e.parentElement) chain.push(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${typeof e.className === 'string' && e.className ? '.' + e.className.trim().split(/\s+/).join('.') : ''}${e.getAttribute('role') ? '[role=' + e.getAttribute('role') + ']' : ''}${e.getAttribute('aria-label') ? '[aria-label="' + e.getAttribute('aria-label') + '"]' : ''}`);
    return `"${t}":\n   ` + chain.join('\n   ');
  }, t);
  console.log(out);
}
await page.screenshot({ path: process.env.PROBE_SHOT || 'C:/Users/ShriSudhanBoobathi/AppData/Local/Temp/claude/s/431633283854/scratchpad/probe.png' });
await browser.close();
