/**
 * Test de bout en bout dans un vrai navigateur (Chromium via Playwright).
 *
 * Démarre une instance du serveur (rôle web + worker) avec les variables d'environnement
 * du processus, puis parcourt le site comme un utilisateur : inscription, toutes les pages,
 * envoi d'une vidéo par l'interface jusqu'à la fin du traitement, lecture, menus du lecteur,
 * sous-titres SRT, réactions, commentaires, mini-lecteur, playlists, studio, affichage mobile,
 * déconnexion. Échoue (code 1) à la moindre erreur JavaScript ou étape ratée.
 *
 * Prérequis : Supabase (migrations appliquées), stockage compatible S3/R2, FFmpeg, Playwright.
 *   node --env-file=.env.test tests/e2e/run.js
 * Le CORS du stockage doit autoriser PUBLIC_URL (scripts/setup-r2.js) ; le serveur de test écoute sur son port.
 * Options : E2E_BROWSER=chromium|webkit|firefox (webkit = moteur de Safari),
 *           E2E_BASE_URL=http://… pour viser un serveur déjà démarré,
 *           E2E_SHOTS=/chemin pour enregistrer des captures d'écran.
 */
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { startServer } from '../helpers/server.js';
import { makeFixtures } from '../helpers/fixtures.js';

let playwright;
try { playwright = createRequire(import.meta.url)('playwright'); } catch {
  console.error('Playwright est requis : npm install --no-save playwright && npx playwright install chromium');
  process.exit(2);
}
const { devices } = playwright;
// E2E_BROWSER=webkit (moteur de Safari) ou firefox : npx playwright install webkit firefox
const engine = playwright[process.env.E2E_BROWSER || 'chromium'];

const FIX_DIR = process.env.MEDIA_FIXTURES_DIR || path.join(os.tmpdir(), 'ondo-media-fixtures');
const SHOTS = process.env.E2E_SHOTS || null;
const errors = [];
let passed = 0;

const fx = await makeFixtures(FIX_DIR, ['landscape-720p', 'qhd-1440p-2audio']);
const srt = path.join(FIX_DIR, 'e2e.srt');
await fsp.writeFile(srt, '1\n00:00:00,500 --> 00:00:03,000\nBonjour <b>tout</b> le monde\n\n2\n00:00:03,500 --> 00:00:06,000\nDeuxième ligne\n');
if (SHOTS) await fsp.mkdir(SHOTS, { recursive: true });

// Le navigateur applique le CORS du stockage, réglé sur PUBLIC_URL (scripts/setup-r2.js) :
// le serveur de test écoute donc sur le port de PUBLIC_URL lorsqu'il désigne la machine locale.
const pub = process.env.PUBLIC_URL ? new URL(process.env.PUBLIC_URL) : null;
const port = pub && ['localhost', '127.0.0.1'].includes(pub.hostname) && pub.port ? Number(pub.port) : undefined;
const server = process.env.E2E_BASE_URL ? null : await startServer({ role: 'all', port });
const BASE = process.env.E2E_BASE_URL || server.base;

const browser = await engine.launch();
const ctx = await browser.newContext({ viewport: { width: 1400, height: 900 }, locale: 'fr-FR' });
const page = await ctx.newPage();
const watchErrors = (p, label = '') => {
  p.on('console', (m) => { if (m.type() === 'error') errors.push(`[console${label}] ${p.url()} ${m.text()}`); });
  p.on('pageerror', (e) => errors.push(`[pageerror${label}] ${p.url()} ${e.message}`));
};
watchErrors(page);
const shot = async (name, p = page) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`) }).catch(() => {}); };
const step = async (name, fn) => {
  try { await fn(); passed++; console.log('ok  ', name); } catch (e) {
    const msg = e.message.split('\n')[0];
    console.log('FAIL', name, '—', msg);
    errors.push(`[étape] ${name} : ${msg}`);
    await shot(`echec-${name.replace(/[^a-z0-9]+/gi, '_')}`);
  }
};
const videoReady = (p = page) => p.waitForFunction(() => { const v = document.querySelector('.player video'); return v && v.readyState >= 2; }, null, { timeout: 30_000 });

const uniq = Math.random().toString(36).slice(2, 8);
const user = { email: `e2e-${uniq}@example.test`, username: `e2e${uniq}`, pw: 'Vague-Lente-42-Cobalt' };

async function uploadThroughUi(file, title) {
  await page.goto(`${BASE}/upload`);
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('.dropzone')]);
  await chooser.setFiles(file);
  await page.waitForSelector('.upload-item form', { timeout: 20_000 });
  await page.fill('.upload-item input[id^=title-]', title);
  await page.fill('.upload-item textarea[id^=desc-]', 'Description avec un horodatage 0:03 et un lien https://example.org');
  await page.fill('.upload-item input[id^=tags-]', 'test, e2e');
  await page.waitForSelector('text=Envoi terminé', { timeout: 120_000 });
  await page.click('.upload-item button.btn-gradient'); // Publier
  await page.waitForSelector('text=Traitement terminé', { timeout: 600_000 });
  const href = await page.locator('.upload-item a[href^="/watch/"]').first().getAttribute('href');
  return href.split('/').pop();
}

try {
  await step('accueil sans compte', async () => {
    await page.goto(BASE);
    await page.waitForSelector('#view .section, #view .hero-empty', { timeout: 15_000 });
  });

  await step('inscription', async () => {
    await page.goto(`${BASE}/signup`);
    await page.fill('#email', user.email);
    await page.fill('#username', user.username);
    await page.fill('#password', user.pw);
    await page.fill('#password_confirm', user.pw);
    await page.check('input[name=accept_terms]');
    await page.waitForTimeout(2_700); // délai minimal anti-robot du formulaire
    await page.click('button[type=submit]');
    await page.waitForURL(`${BASE}/`, { timeout: 15_000 });
    await page.waitForSelector('.header-upload');
  });

  const pages = ['/trending', '/categories', '/category/musique', '/subscriptions', '/subscriptions?tab=channels', '/history', '/watch-later',
    '/playlists', '/notifications', '/studio', '/help', '/terms', '/privacy', '/rules', '/legal', '/search?q=aurore', '/search',
    `/u/${user.username}`, `/c/${user.username}`, '/settings/profile', '/settings/channel', '/settings/security', '/settings/notifications',
    '/settings/playback', '/settings/privacy', '/settings/blocked', '/settings/data', '/account/moderation', '/upload', '/page-inexistante'];
  for (const p of pages) {
    await step(`page ${p}`, async () => {
      await page.goto(BASE + p);
      await page.waitForLoadState('networkidle');
      const text = await page.locator('#view').innerText();
      if (!text.trim()) throw new Error('vue vide');
      if (p !== '/page-inexistante' && /Impossible d’afficher cette page/.test(text)) throw new Error(text.slice(0, 200));
      if (/\bnull\b|\bundefined\b|\[object Object\]/.test(text)) throw new Error('valeur brute affichée');
      await shot(`page${p.replace(/[/?=&]/g, '_')}`);
    });
  }

  let videoId; let video2;
  await step('envoi 720p par l’interface jusqu’au traitement', async () => { videoId = await uploadThroughUi(fx['landscape-720p'], `E2E ${uniq} aurore`); });

  await step('lecture et menu qualité', async () => {
    await page.goto(`${BASE}/watch/${videoId}`);
    await videoReady();
    await page.evaluate(() => document.querySelector('.player video').play().catch(() => {}));
    await page.waitForFunction(() => document.querySelector('.player video').currentTime > 1, null, { timeout: 20_000 });
    await page.click('.player button[aria-label="Paramètres"]');
    await page.click('.player-menu button:has-text("Qualité")');
    const items = await page.locator('.player-menu [role=menuitemradio]').allInnerTexts();
    if (items.some((t) => /480|720p$|1080/.test(t) && !/origine/i.test(t))) throw new Error(`qualité interdite proposée : ${items}`);
    if (!items.some((t) => /Automatique/.test(t))) throw new Error('qualité automatique absente');
    await page.keyboard.press('Escape');
  });

  await step('réaction et commentaire', async () => {
    await page.click('.react-group .btn:first-child');
    await page.waitForFunction(() => document.querySelector('.react-group .btn:first-child').classList.contains('active'));
    await page.locator('#comments').scrollIntoViewIfNeeded();
    await page.click('.comment-composer textarea');
    await page.fill('.comment-composer textarea', 'Superbe vidéo, merci ! Le passage à 0:02 est top.');
    await page.click('.comment-composer button[type=submit]');
    await page.waitForSelector('.comment .content >> text=Superbe vidéo', { timeout: 10_000 });
  });

  await step('mini-lecteur', async () => {
    await page.evaluate(() => document.querySelector('.player video').play());
    await page.click('a.nav-link[href="/trending"]');
    await page.waitForSelector('#mini-player-root .mini-player video', { timeout: 10_000 });
    await page.click('.mini-player a.grow');
    await page.waitForSelector('.watch-player-slot .player video');
  });

  await step('envoi MKV 1440p (2 pistes audio)', async () => { video2 = await uploadThroughUi(fx['qhd-1440p-2audio'], `E2E ${uniq} double audio`); });

  await step('sous-titres SRT importés depuis le studio', async () => {
    await page.goto(`${BASE}/studio/videos/${video2}`);
    await page.setInputFiles('form.row-wrap input[type=file]', srt);
    await page.fill('form.row-wrap input[placeholder^="Libellé"]', 'Français');
    await page.click('form.row-wrap button[type=submit]');
    await page.waitForSelector('text=Français (fr)', { timeout: 10_000 });
  });

  await step('lecteur : pistes audio, sous-titres, storyboard, raccourcis, mode cinéma', async () => {
    await page.goto(`${BASE}/watch/${video2}`);
    await videoReady();
    await page.evaluate(() => document.querySelector('.player video').play().catch(() => {}));
    await page.click('.player button[aria-label="Paramètres"]');
    await page.click('.player-menu button:has-text("Qualité")');
    const q = await page.locator('.player-menu [role=menuitemradio]').allInnerTexts();
    if (!q.includes('1440p') || !q.includes('360p')) throw new Error(`qualités : ${q}`);
    await page.click('.player-menu .menu-title');
    await page.click('.player-menu button:has-text("Piste audio")');
    const a = await page.locator('.player-menu [role=menuitemradio]').allInnerTexts();
    if (a.join('|') !== 'Français|English') throw new Error(`pistes audio : ${a}`);
    await page.click('.player-menu .menu-title');
    await page.click('.player-menu button:has-text("Sous-titres")');
    await page.click('.player-menu [role=menuitemradio]:has-text("Français")');
    await page.evaluate(() => { document.querySelector('.player video').currentTime = 1; });
    await page.waitForFunction(() => {
      const t = [...document.querySelector('.player video').textTracks].find((x) => x.mode === 'showing');
      return t?.cues?.length === 2;
    }, null, { timeout: 10_000 });
    const bar = await page.locator('.player-progress').boundingBox();
    await page.mouse.move(bar.x + bar.width * 0.5, bar.y + bar.height / 2);
    await page.waitForFunction(() => /url\(/.test(getComputedStyle(document.querySelector('.player-preview-img')).backgroundImage));
    const t0 = await page.evaluate(() => document.querySelector('.player video').currentTime);
    await page.keyboard.press('l');
    await page.waitForTimeout(300);
    const t1 = await page.evaluate(() => document.querySelector('.player video').currentTime);
    if (t1 - t0 < 1.5) throw new Error(`raccourci « l » sans effet (${t0} → ${t1})`);
    await page.keyboard.press('t');
    await page.waitForFunction(() => document.body.classList.contains('cinema'));
    await page.keyboard.press('t');
  });

  await step('playlist : création depuis la page de lecture', async () => {
    await page.click('button:has-text("Enregistrer")');
    await page.fill('.modal input[name=title]', 'Ma playlist');
    await page.click('.modal button:has-text("Créer")');
    await page.waitForSelector('text=Ajoutée à « Ma playlist »');
    await page.keyboard.press('Escape');
    await page.goto(`${BASE}/playlists`);
    await page.click('a:has-text("Ma playlist")');
    await page.waitForSelector('text=Tout lire');
  });

  await step('studio', async () => {
    await page.goto(`${BASE}/studio/videos/${videoId}`);
    await page.waitForSelector('.thumb-picker');
    await page.goto(`${BASE}/studio`);
    await page.waitForSelector(`text=E2E ${uniq} aurore`);
  });

  await step('affichage mobile (iPhone 13)', async () => {
    const m = await browser.newContext({ ...devices['iPhone 13'], storageState: await ctx.storageState() });
    const mp = await m.newPage();
    watchErrors(mp, ' mobile');
    await mp.goto(`${BASE}/watch/${videoId}`);
    await videoReady(mp);
    await shot('mobile-watch', mp);
    await mp.goto(BASE);
    await mp.waitForSelector('.bottom-nav a');
    const overflow = await mp.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) throw new Error(`débordement horizontal de ${overflow}px`);
    await m.close();
  });

  await step('déconnexion', async () => {
    await page.goto(BASE);
    await page.click('button[aria-label="Menu du compte"]');
    await page.click('.menu-item:has-text("Se déconnecter")');
    await page.waitForSelector('a.btn:has-text("Se connecter")');
    const r = await page.request.get(`${BASE}/api/me`);
    if (r.status() !== 401 && (await r.json()).user) throw new Error('session encore active après déconnexion');
  });
} finally {
  await browser.close();
  if (server) await server.stop();
}

console.log(`\n${passed} étapes réussies, ${errors.length} erreur(s).`);
for (const e of errors) console.log(' -', e);
process.exit(errors.length ? 1 : 0);
