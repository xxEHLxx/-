#!/usr/bin/env node
/**
 * tools/build-assets.mjs — generates the static image assets.
 *
 *   assets/images/projects/<slug>.svg        generative covers (same engine as the site)
 *   assets/images/interface/og-default.png   1200×630 social card
 *   assets/images/interface/og-<slug>.png    1200×630 card per case study
 *   assets/icons/favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png
 *
 * PNG rendering uses Playwright (Chromium) if it is available on the machine:
 *   npx playwright install chromium   (once)   then   npm run assets
 * Without Playwright, only the SVG covers are written.
 * Re-run after changing identity, projects or settings.
 */
import { mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const from = (p) => path.join(ROOT, p);

const { settings } = await import(pathToFileURL(from('settings.js')).href);
const { projects } = await import(pathToFileURL(from('data/projects.js')).href);
const { renderCover } = await import(pathToFileURL(from('scripts/covers.js')).href);

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/* 1 — SVG covers ---------------------------------------------------------------------- */
await mkdir(from('assets/images/projects'), { recursive: true });
for (const p of projects) {
  const svg = renderCover(p.cover.motif, {
    variant: 0,
    surface: 'dark',
    label: p.name,
    index: p.index,
    width: 1600,
    height: 1000,
    title: `${p.name} — composition générative (illustration, pas une capture d’écran)`,
  });
  await writeFile(from(`assets/images/projects/${p.slug}.svg`), svg);
}
console.log(`✓ ${projects.length} covers → assets/images/projects/`);

/* 2 — PNGs via Playwright -------------------------------------------------------------- */
let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  console.warn('! Playwright not found — PNG cards and icons skipped (npm i -D playwright && npx playwright install chromium).');
  process.exit(0);
}

const fontUrl = (f) => pathToFileURL(from(`assets/fonts/${f}`)).href;
const FONTS = `
  @font-face { font-family: 'Archivo'; src: url('${fontUrl('archivo-variable.woff2')}') format('woff2'); font-weight: 100 900; font-stretch: 62% 125%; }
  @font-face { font-family: 'Instrument Serif'; font-style: italic; src: url('${fontUrl('instrument-serif-italic.woff2')}') format('woff2'); }
  @font-face { font-family: 'JetBrains Mono'; src: url('${fontUrl('jetbrains-mono-variable.woff2')}') format('woff2'); font-weight: 100 800; }
`;

const BASE_CSS = `
  ${FONTS}
  * { margin: 0; box-sizing: border-box; }
  html, body { width: 1200px; height: 630px; overflow: hidden; }
  body { position: relative; background: #0b0b0c; color: #ece8df; font-family: 'Archivo', sans-serif; }
  .mono { font-family: 'JetBrains Mono', monospace; font-size: 15px; letter-spacing: .12em; text-transform: uppercase; }
  .mute { color: #8d8a84; }
  .accent { color: #ff5a1f; }
  .serif { font-family: 'Instrument Serif', serif; font-style: italic; font-weight: 400; }
  .grid { position: absolute; inset: 0; background-image: linear-gradient(90deg, rgba(236,232,223,.06) 1px, transparent 1px); background-size: 100px 100%; }
  .top, .bottom { position: absolute; left: 56px; right: 56px; display: flex; justify-content: space-between; }
  .top { top: 48px; padding-bottom: 18px; border-bottom: 1px solid rgba(236,232,223,.22); }
  .bottom { bottom: 44px; }
`;

const signature = settings.identity.signatures?.join(' · ') || '';
const host = new URL(settings.site.url).host;

const defaultCard = `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
  .name { position: absolute; left: 50px; bottom: 104px; font-size: 150px; line-height: .82; letter-spacing: -.055em; font-variation-settings: 'wdth' 125, 'wght' 800; text-transform: uppercase; }
  .name sup { font-size: .22em; vertical-align: top; position: relative; top: .3em; color: #ff5a1f; }
  .claim { position: absolute; right: 56px; top: 100px; width: 400px; font-size: 40px; line-height: .95; text-align: right; }
</style></head><body>
  <div class="grid"></div>
  <div class="top mono"><span>${esc(settings.identity.initials)}® — Portfolio</span><span class="mute">${esc(settings.site.edition)}</span></div>
  <p class="claim serif accent">${esc(settings.identity.statement)}</p>
  <h1 class="name">Warren<br>Lionel<sup>®</sup></h1>
  <div class="bottom mono"><span class="mute">${esc(signature)}</span><span>${esc(host)}</span></div>
</body></html>`;

const projectCard = (p) => `<!doctype html><html><head><meta charset="utf-8"><style>${BASE_CSS}
  .cover { position: absolute; top: 0; right: 0; width: 560px; height: 630px; overflow: hidden; }
  .cover svg { width: 100%; height: 100%; display: block; }
  .text { position: absolute; left: 56px; top: 130px; width: 560px; display: grid; gap: 22px; }
  .pname { font-size: ${p.name.length > 10 ? 92 : 122}px; line-height: .86; letter-spacing: -.05em; font-variation-settings: 'wdth' 125, 'wght' 800; text-transform: uppercase; }
  .kicker { font-size: 34px; line-height: 1.05; max-width: 500px; }
  .top { right: 600px; } .bottom { right: 600px; }
</style></head><body>
  <div class="grid"></div>
  <div class="cover">${renderCover(p.cover.motif, { variant: 0, surface: 'dark', label: p.name, index: p.index, width: 560, height: 630 })}</div>
  <div class="top mono"><span>Étude de cas ${esc(p.index)}</span><span class="accent">WL®</span></div>
  <div class="text">
    <h1 class="pname">${esc(p.name)}</h1>
    <p class="kicker serif">${esc(p.kicker || '')}</p>
  </div>
  <div class="bottom mono"><span class="mute">${esc(settings.identity.fullName)}</span><span>${esc(host)}</span></div>
</body></html>`;

const iconSvg = await readFile(from('assets/icons/favicon.svg'), 'utf8');
const iconPage = (size, pad = 0) => `<!doctype html><html><head><style>
  * { margin: 0; } html, body { width: ${size}px; height: ${size}px; background: #0b0b0c; overflow: hidden; }
  div { position: absolute; inset: ${pad}px; } svg { width: 100%; height: 100%; display: block; }
</style></head><body><div>${iconSvg}</div></body></html>`;

const tmp = path.join(os.tmpdir(), `wl-assets-${process.pid}`);
await mkdir(tmp, { recursive: true });
await mkdir(from('assets/images/interface'), { recursive: true });

const browser = await chromium.launch();
async function shoot(html, out, w, h) {
  const file = path.join(tmp, 'page.html');
  await writeFile(file, html);
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: from(out), type: 'png' });
  await page.close();
}

try {
  await shoot(defaultCard, 'assets/images/interface/og-default.png', 1200, 630);
  for (const p of projects) await shoot(projectCard(p), `assets/images/interface/og-${p.slug}.png`, 1200, 630);
  console.log(`✓ ${projects.length + 1} social cards → assets/images/interface/`);

  await shoot(iconPage(32), 'assets/icons/favicon-32.png', 32, 32);
  await shoot(iconPage(180, 14), 'assets/icons/apple-touch-icon.png', 180, 180);
  await shoot(iconPage(192, 16), 'assets/icons/icon-192.png', 192, 192);
  await shoot(iconPage(512, 40), 'assets/icons/icon-512.png', 512, 512);
  console.log('✓ icons → assets/icons/');
} finally {
  await browser.close();
  await rm(tmp, { recursive: true, force: true });
}
