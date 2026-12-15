#!/usr/bin/env node
/**
 * scripts/check-config.js — vérifie la configuration et la connectivité des services externes.
 *
 *   node --env-file=.env scripts/check-config.js [--role=web|worker|all]
 *
 * N'affiche jamais la valeur d'un secret : seulement « présent / absent » et le résultat des tests.
 */
import { spawnSync } from 'node:child_process';
import settings, { validateSettings, publicConfig } from '../settings.js';

const roleArg = process.argv.find((a) => a.startsWith('--role='));
const role = roleArg ? roleArg.slice(7) : settings.server.role;
let failures = 0;
const ok = (m) => console.log(`  ✓ ${m}`);
const ko = (m) => { failures += 1; console.log(`  ✗ ${m}`); };
const warn = (m) => console.log(`  ! ${m}`);

console.log(`Configuration Ondo — rôle « ${role} », environnement ${settings.isProduction ? 'production' : 'développement'}`);

console.log('\nVariables');
for (const p of validateSettings(role)) ko(p);
const presence = {
  SUPABASE_URL: settings.supabase.url, SUPABASE_ANON_KEY: settings.supabase.anonKey, SUPABASE_SERVICE_ROLE_KEY: settings.supabase.serviceRoleKey,
  SUPABASE_JWT_SECRET: settings.supabase.jwtSecret, R2_ACCESS_KEY_ID: settings.r2.accessKeyId, R2_SECRET_ACCESS_KEY: settings.r2.secretAccessKey,
  R2_PUBLIC_BASE_URL: settings.r2.publicBaseUrl, APP_SECRET: settings.security.appSecret, MAINTENANCE_TOKEN: settings.security.maintenanceToken,
  ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY, CLOUDFLARE_API_TOKEN: settings.r2.cloudflareApiToken, ALERT_WEBHOOK_URL: settings.maintenance.alertWebhookUrl,
};
for (const [k, val] of Object.entries(presence)) console.log(`  ${val ? '•' : '◦'} ${k} ${val ? 'présent' : 'absent'}`);
if (!settings.r2.publicBaseUrl) warn('R2_PUBLIC_BASE_URL absent : les vidéos publiques seront servies via des URL signées (pas de cache CDN).');
if (!settings.supabase.jwtSecret) warn('SUPABASE_JWT_SECRET absent : vérification JWT via JWKS ou appel à Supabase Auth.');
if (settings.moderation.provider === 'none') warn('Modération IA désactivée : seules les analyses locales (lexique, heuristiques, empreintes) sont actives.');

console.log('\nSecrets côté navigateur');
const pub = JSON.stringify(publicConfig());
const leaked = Object.entries(presence).filter(([, val]) => val && val.length > 12 && pub.includes(val)).map(([k]) => k);
if (leaked.length) ko(`publicConfig() expose : ${leaked.join(', ')}`); else ok('aucun secret dans la configuration publique');

console.log('\nOutils');
for (const bin of [settings.ffmpeg.ffmpegPath, settings.ffmpeg.ffprobePath]) {
  const r = spawnSync(bin, ['-version'], { encoding: 'utf8' });
  if (r.status === 0) ok(r.stdout.split('\n')[0]); else ko(`${bin} introuvable`);
}
const enc = spawnSync(settings.ffmpeg.ffmpegPath, ['-hide_banner', '-encoders'], { encoding: 'utf8' }).stdout || '';
for (const [lib, need] of [['libx264', true], ['libsvtav1', false], ['libx265', settings.encoding.hevc.enabled], ['libwebp', true]]) {
  if (enc.includes(lib)) ok(`encodeur ${lib}`); else if (need) ko(`encodeur ${lib} absent de FFmpeg`); else warn(`encodeur ${lib} absent (optionnel${lib === 'libsvtav1' ? ' : AV1 ne sera pas produit, H.264 reste servi' : ''})`);
}
const filters = spawnSync(settings.ffmpeg.ffmpegPath, ['-hide_banner', '-filters'], { encoding: 'utf8' }).stdout || '';
if (filters.includes('zscale')) ok('filtre zscale (conversion HDR → SDR)'); else warn('filtre zscale absent : les sources HDR seront converties sans mappage de tons');

console.log('\nServices');
try {
  const { db } = await import('../lib/supabase.js');
  const { error } = await db.from('categories').select('id').limit(1);
  if (error) ko(`Supabase base de données : ${error.message}`); else ok('Supabase : base de données et schéma accessibles');
  const { data: buckets, error: be } = await db.storage.listBuckets();
  if (be) ko(`Supabase Storage : ${be.message}`);
  else {
    const names = new Set(buckets.map((b) => b.name));
    const want = [...Object.values(settings.supabase.buckets), 'private-media'];
    const missing = want.filter((b) => !names.has(b));
    if (missing.length) ko(`buckets Supabase manquants : ${missing.join(', ')} (appliquez les migrations)`); else ok('Supabase Storage : buckets présents');
  }
} catch (err) { ko(`Supabase : ${err.message}`); }
try {
  const { healthCheck } = await import('../lib/r2.js');
  const ms = await healthCheck();
  ok(`R2 : buckets privé et public accessibles (${ms} ms)`);
} catch (err) { ko(`R2 : ${err.message}`); }
if (settings.r2.publicBaseUrl) {
  try {
    const res = await fetch(`${settings.r2.publicBaseUrl}/__ondo_healthcheck_absent`, { method: 'HEAD' });
    if ([200, 404, 403].includes(res.status)) ok(`domaine public R2 joignable (HTTP ${res.status})`); else ko(`domaine public R2 : HTTP ${res.status}`);
  } catch (err) { ko(`domaine public R2 injoignable : ${err.message}`); }
}

console.log(failures ? `\n${failures} problème(s) à corriger.` : '\nConfiguration valide.');
process.exit(failures ? 1 : 0);
