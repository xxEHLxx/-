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
  archivo: await font('archivo-wdth.woff2'),
  serif: await font('instrument-serif-italic.woff2'),
  mono: await font('jetbrains-mono.woff2'),
};

const baseCss = `
@font-face { font-family: 'Archivo'; src: url('${F.archivo}'); font-weight: 100 900; font-stretch: 62% 125%; }
@font-face { font-family: 'Instrument Serif'; src: url('${F.serif}'); font-style: italic; }
@font-face { font-family: 'JetBrains Mono'; src: url('${F.mono}'); font-weight: 100 800; }
* { box-sizing: border-box; margin: 0; }
html, body { width: 1200px; height: 630px; background: #060708; color: #eceef1; font-family: 'Archivo', sans-serif; overflow: hidden; }
.mono { font-family: 'JetBrains Mono', monospace; font-size: 18px; letter-spacing: .08em; text-transform: uppercase; color: #a7aeb8; }
.grid { position: absolute; inset: 0; background-image: radial-gradient(circle, rgba(226,232,240,.12) 1px, transparent 1.2px); background-size: 24px 24px; }
`;

function ogDefault() {
  let lines = '';
  for (let i = 1; i <= 22; i++) lines += `<circle cx="930" cy="315" r="${i * 18}" fill="none" stroke="rgba(226,232,240,${0.2 - i * 0.007})"/>`;
  for (let i = 1; i <= 22; i++) lines += `<circle cx="1010" cy="315" r="${i * 18}" fill="none" stroke="rgba(76,158,255,${0.38 - i * 0.014})"/>`;
  return `<html><head><style>${baseCss}
  .wrap { position: absolute; inset: 0; padding: 64px 72px; display: flex; flex-direction: column; justify-content: space-between; }
  h1 { font-size: 148px; line-height: .84; font-weight: 800; font-stretch: 125%; letter-spacing: -.055em; text-transform: uppercase; }
  h1 em { display: block; font-family: 'Instrument Serif'; font-style: italic; font-weight: 400; text-transform: none; letter-spacing: -.02em; font-size: 168px; font-stretch: 100%; padding-left: 120px; }
  .row { display: flex; justify-content: space-between; align-items: flex-end; }
  .lede { font-size: 28px; color: #eceef1; max-width: 640px; line-height: 1.3; }
  .dot { color: #4c9eff; }
  </style></head><body><div class="grid"></div>
  <svg width="1200" height="630" style="position:absolute;inset:0">${lines}</svg>
  <div class="wrap">
    <div class="row"><span class="mono">Portfolio <span class="dot">●</span> ${site.city}, ${site.country}</span><span class="mono">${site.coords.lat} · ${site.coords.lon}</span></div>
    <h1>${site.firstName}<em>${site.lastName}</em></h1>
    <div class="row"><p class="lede">Mathématiques, physique, code &amp; automatisation.</p><span class="mono">C · C++ · Python · JS · HTML · CSS</span></div>
  </div></body></html>`;
}

function ogProject(p) {
  const serif = ['groove', 'orbit'].includes(p.layout);
  return `<html><head><style>${baseCss}
  .vis { position: absolute; right: 0; top: 0; width: 640px; height: 630px; background: radial-gradient(circle at 50% 50%, ${p.hue}33, transparent 62%); border-left: 1px solid rgba(226,232,240,.12); color: #eceef1; --p: ${p.hue}; --bg: #060708; }
  .vis svg { width: 100%; height: 100%; }
  .v-mono { font-family: 'JetBrains Mono'; font-size: 13px; }
  .wrap { position: absolute; left: 0; top: 0; width: 560px; height: 630px; padding: 64px 56px 56px 72px; display: flex; flex-direction: column; justify-content: space-between; }
  h1 { font-size: ${p.title.length > 12 ? 72 : 104}px; line-height: .9; font-weight: 800; font-stretch: 118%; letter-spacing: -.05em; }
  h1.serif { font-family: 'Instrument Serif'; font-style: italic; font-weight: 400; letter-spacing: -.02em; font-size: 140px; font-stretch: 100%; }
  .k { color: ${p.hue}; margin-top: 24px; }
  .s { font-size: 24px; line-height: 1.35; color: #a7aeb8; }
  .tag { position: absolute; right: 20px; bottom: 20px; font-family: 'JetBrains Mono'; font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #a7aeb8; background: rgba(6,7,8,.8); padding: 6px 10px; border: 1px solid rgba(226,232,240,.12); }
  </style></head><body><div class="grid"></div>
  <div class="vis">${projectVisual(p.visual)}<span class="tag">Visuel conceptuel</span></div>
  <div class="wrap">
    <span class="mono">${site.name} — Projet ${String(projects.indexOf(p) + 1).padStart(2, '0')}</span>
    <div><h1 class="${serif ? 'serif' : ''}">${p.title}</h1><p class="mono k">${p.kicker}</p></div>
    <p class="s">${p.summary}</p>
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
