/**
 * Génère les images statiques du site (icônes, favicon.ico, images de partage).
 * Script de développement : nécessite Playwright (Chromium). Les fichiers
 * produits sont versionnés dans public/, le build Vercel n'en a pas besoin.
 *
 *   node scripts/assets.mjs
 */
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

import { site } from '../src/data/site.js';
import { projects } from '../src/data/projects.js';
import { projectVisual } from '../src/components/visuals.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pub = join(root, 'public');
const font = async (f) => `data:font/woff2;base64,${(await readFile(join(pub, 'assets/fonts', f))).toString('base64')}`;
const F = {
  serif: await font('newsreader-italic.woff2'),
  mono: await font('courier-prime.woff2'),
};

// Même papier que le site : carreaux, marge rouge, encre bleue
const baseCss = `
@font-face { font-family: 'Newsreader'; src: url('${F.serif}'); font-style: italic; font-weight: 200 800; }
@font-face { font-family: 'Courier Prime'; src: url('${F.mono}'); }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; overflow: hidden; color: #1b1b1f; font-family: 'Courier Prime', monospace; font-size: 26px; line-height: 1.5;
  background-color: #fff; background-image: linear-gradient(#dfe7f3 1px, transparent 1px), linear-gradient(90deg, #dfe7f3 1px, transparent 1px); background-size: 30px 30px; }
.margin { position: absolute; top: 0; bottom: 0; left: 96px; width: 3px; background: #e2575e; }
.wrap { position: absolute; left: 150px; top: 0; bottom: 0; right: 72px; padding: 64px 0 60px; display: flex; flex-direction: column; justify-content: space-between; }
h1 { font-family: 'Newsreader', serif; font-style: italic; font-weight: 400; color: #1d3fbf; line-height: .95; letter-spacing: -.02em; }
.label { color: #b8323a; font-size: 24px; }
.rule { width: 520px; height: 7px; border-top: 3px solid #1d3fbf; border-bottom: 1.5px solid #1d3fbf; margin: 26px 0 0; }
.muted { color: #4a4a55; }
`;

function ogDefault() {
  return `<html><head><style>${baseCss}
  h1 { font-size: 168px; }
  </style></head><body><div class="margin"></div>
  <div class="wrap">
    <p class="label">${site.city}, ${site.country}</p>
    <div><h1>${site.name}</h1><div class="rule"></div></div>
    <p class="muted">Mathématiques et physique, Université d’Orléans.<br>Bots, automatisation, agent IA. C, C++, Python, JavaScript, HTML, CSS.</p>
  </div></body></html>`;
}

function ogProject(p) {
  return `<html><head><style>${baseCss}
  .wrap { right: 470px; }
  h1 { font-size: ${p.title.length > 12 ? 96 : 132}px; }
  .vis { position: absolute; right: 56px; top: 115px; width: 400px; height: 400px; color: #1b1b1f; --p: #1d3fbf; --bg: #fff; --accent: #b8323a; }
  .vis svg { width: 100%; height: 100%; }
  .vis svg * { vector-effect: non-scaling-stroke; }
  .vis svg text { display: none; }
  </style></head><body><div class="margin"></div>
  <div class="vis">${projectVisual(p.visual)}</div>
  <div class="wrap">
    <p class="label">Ex. ${projects.indexOf(p) + 1} · ${site.name}</p>
    <div><h1>${p.title}</h1><div class="rule"></div></div>
    <p class="muted">${p.summary}</p>
  </div></body></html>`;
}

/** Fichier ICO contenant des images PNG (format accepté par tous les navigateurs actuels). */
function ico(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);
  let offset = 6 + 16 * pngs.length;
  const entries = pngs.map(({ size, data }) => {
    const e = Buffer.alloc(16);
    e.writeUInt8(size >= 256 ? 0 : size, 0);
    e.writeUInt8(size >= 256 ? 0 : size, 1);
    e.writeUInt8(0, 2);
    e.writeUInt8(0, 3);
    e.writeUInt16LE(1, 4);
    e.writeUInt16LE(32, 6);
    e.writeUInt32LE(data.length, 8);
    e.writeUInt32LE(offset, 12);
    offset += data.length;
    return e;
  });
  return Buffer.concat([header, ...entries, ...pngs.map((p) => p.data)]);
}

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });

// Icônes
const favicon = await readFile(join(pub, 'favicon.svg'), 'utf8');
const iconAt = async (size, maskable = false) => {
  await page.setViewportSize({ width: size, height: size });
  const svg = maskable ? favicon.replace('rx="12"', 'rx="0"') : favicon;
  await page.setContent(`<html><body style="margin:0;background:transparent">${svg.replace('<svg ', `<svg width="${size}" height="${size}" `)}</body></html>`);
  return page.screenshot({ omitBackground: true });
};
await mkdir(join(pub, 'assets/img/og'), { recursive: true });
const png16 = await iconAt(16);
const png32 = await iconAt(32);
const png48 = await iconAt(48);
await writeFile(join(pub, 'favicon.ico'), ico([{ size: 16, data: png16 }, { size: 32, data: png32 }, { size: 48, data: png48 }]));
await writeFile(join(pub, 'apple-touch-icon.png'), await iconAt(180, true));
await writeFile(join(pub, 'assets/img/icon-192.png'), await iconAt(192));
await writeFile(join(pub, 'assets/img/icon-512.png'), await iconAt(512));

// Images de partage
await page.setViewportSize({ width: 1200, height: 630 });
const shoot = async (html, file) => {
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await writeFile(join(pub, 'assets/img/og', file), await page.screenshot({ type: 'jpeg', quality: 86 }));
};
await shoot(ogDefault(), 'og-default.jpg');
for (const p of projects) await shoot(ogProject(p), `og-${p.slug}.jpg`);

await browser.close();
console.log('✓ icônes et images de partage générées');
