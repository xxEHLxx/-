#!/usr/bin/env node
/**
 * tools/build-assets.mjs — generates the static images.
 *
 *   assets/images/interface/og-default.png   1200×630 social card
 *   assets/icons/favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png
 *     (rendered from assets/icons/favicon.svg)
 *
 * Rendering uses Playwright (Chromium):
 *   npx playwright install chromium   (once)   then   npm run assets
 * Re-run after changing the name, the role or the accent colour.
 */
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = (p) => path.join(ROOT, p);

const { settings } = await import(pathToFileURL(from('settings.js')).href);
const { renderCover } = await import(pathToFileURL(from('scripts/covers.js')).href);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.warn('! Playwright not found — nothing generated (npm i -D playwright && npx playwright install chromium).');
  process.exit(0);
}

const font = pathToFileURL(from('assets/fonts/instrument-sans-latin.woff2')).href;
const host = new URL(settings.site.url).host;
const { identity } = settings;
const accent = settings.theme.accent || '#b8401a';

const card = `<!doctype html><html><head><meta charset="utf-8"><style>
  @font-face { font-family: 'Instrument Sans'; src: url('${font}') format('woff2'); font-weight: 400 700; font-stretch: 75% 100%; }
  * { margin: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body { position: relative; background: #f7f5f0; color: #1c1b19; font-family: 'Instrument Sans', sans-serif; }
  .art { position: absolute; top: 0; right: 0; width: 470px; height: 630px; overflow: hidden; }
  .art svg { width: 100%; height: 100%; display: block; }
  .text { position: absolute; left: 72px; top: 0; bottom: 0; width: 600px; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
  .mark { display: flex; align-items: center; gap: 14px; font-size: 24px; font-weight: 600; }
  .mark span { display: grid; place-items: center; width: 48px; height: 48px; border-radius: 50%; background: #1c1b19; color: #f7f5f0; font-size: 17px; }
  h1 { font-size: 76px; line-height: 1.02; letter-spacing: -0.03em; font-weight: 600; margin-top: 24px; }
  p { font-size: 30px; line-height: 1.3; color: #3d3b37; max-width: 540px; }
  .host { position: absolute; left: 72px; bottom: 56px; font-size: 22px; color: #65615a; }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: ${accent}; margin-right: 10px; vertical-align: middle; }
</style></head><body>
  <div class="art">${renderCover('grooves', { seed: 'og', surface: 'paper', width: 470, height: 630 })}</div>
  <div class="text">
    <div class="mark"><span>${esc(identity.initials)}</span></div>
    <h1>${esc(identity.name)}</h1>
    <p>${esc(identity.role)}</p>
  </div>
  <div class="host"><span class="dot"></span>${esc(host)}</div>
</body></html>`;

const iconSvg = await readFile(from('assets/icons/favicon.svg'), 'utf8');
// Square icons: full-bleed background, the round mark centred with some padding
const iconPage = (size, pad = 0, bg = 'transparent') => `<!doctype html><html><head><style>
  * { margin: 0; } html, body { width: ${size}px; height: ${size}px; background: ${bg}; overflow: hidden; }
  div { position: absolute; inset: ${pad}px; } svg { width: 100%; height: 100%; display: block; }
</style></head><body><div>${iconSvg}</div></body></html>`;

const tmp = path.join(os.tmpdir(), `lm-assets-${process.pid}`);
await mkdir(tmp, { recursive: true });
await mkdir(from('assets/images/interface'), { recursive: true });

const browser = await chromium.launch();
async function shoot(html, out, w, h, transparent = false) {
  const file = path.join(tmp, 'page.html');
  await writeFile(file, html);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: from(out), type: 'png', omitBackground: transparent });
  await page.close();
}

try {
  await shoot(card, 'assets/images/interface/og-default.png', 1200, 630);
  console.log('✓ social card → assets/images/interface/og-default.png');
  await shoot(iconPage(32), 'assets/icons/favicon-32.png', 32, 32, true);
  await shoot(iconPage(180, 0, '#1c1b19'), 'assets/icons/apple-touch-icon.png', 180, 180);
  await shoot(iconPage(192, 0, '#1c1b19'), 'assets/icons/icon-192.png', 192, 192);
  await shoot(iconPage(512, 0, '#1c1b19'), 'assets/icons/icon-512.png', 512, 512);
  console.log('✓ icons → assets/icons/');
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
