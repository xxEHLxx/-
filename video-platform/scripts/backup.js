#!/usr/bin/env node
/**
 * scripts/backup.js — sauvegarde logique de la base (pg_dump) avec rotation.
 *
 *   node --env-file=.env scripts/backup.js [--upload]
 *
 * - nécessite SUPABASE_DB_URL et l'outil `pg_dump` (même version majeure que le serveur, ou plus récente) ;
 * - écrit un fichier compressé (format custom) dans BACKUP_DIR et conserve les BACKUP_RETENTION plus récents ;
 * - avec --upload, copie aussi la sauvegarde dans le bucket privé Supabase « backups ».
 * Les vidéos ne sont pas concernées : elles résident dans R2 (durabilité assurée par Cloudflare).
 * Planification conseillée : timer systemd ou cron quotidien (voir README).
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import settings from '../settings.js';

const dbUrl = settings.supabase.dbUrl;
if (!dbUrl) {
  console.error('SUPABASE_DB_URL manquant.');
  process.exit(1);
}
const dir = settings.maintenance.backupDir;
await fsp.mkdir(dir, { recursive: true, mode: 0o700 });
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const file = path.join(dir, `ondo-${stamp}.dump`);

await new Promise((resolve, reject) => {
  const p = spawn('pg_dump', ['--format=custom', '--compress=6', '--no-owner', '--no-privileges',
    '--schema=public', '--schema=auth', '--schema=storage', '--schema=ondo_private', `--file=${file}`, dbUrl],
  { stdio: ['ignore', 'inherit', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { err += d; });
  p.on('error', (e) => reject(new Error(`pg_dump introuvable : ${e.message}`)));
  p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump a échoué (code ${code}) : ${err.replace(dbUrl, '[url]').slice(0, 500)}`))));
}).catch(async (e) => {
  await fsp.rm(file, { force: true });
  console.error(e.message);
  process.exit(1);
});

const { size } = await fsp.stat(file);
if (size < 1024) {
  console.error(`Sauvegarde anormalement petite (${size} octets) : conservée pour analyse, rotation non effectuée.`);
  process.exit(1);
}
await fsp.chmod(file, 0o600);
console.log(`✓ ${file} (${(size / 1e6).toFixed(1)} Mo)`);

if (process.argv.includes('--upload')) {
  const { db } = await import('../lib/supabase.js');
  const { error } = await db.storage.from(settings.supabase.buckets.backups)
    .upload(path.basename(file), fs.createReadStream(file), { contentType: 'application/octet-stream', duplex: 'half', upsert: false });
  if (error) { console.error(`Envoi vers Supabase Storage échoué : ${error.message}`); process.exit(1); }
  console.log(`✓ copie envoyée dans le bucket « ${settings.supabase.buckets.backups} »`);
  const { data: remote } = await db.storage.from(settings.supabase.buckets.backups).list('', { limit: 1000, sortBy: { column: 'name', order: 'desc' } });
  const extra = (remote || []).filter((o) => /^ondo-.*\.dump$/.test(o.name)).slice(settings.maintenance.backupRetention);
  if (extra.length) await db.storage.from(settings.supabase.buckets.backups).remove(extra.map((o) => o.name));
}

const local = (await fsp.readdir(dir)).filter((f) => /^ondo-.*\.dump$/.test(f)).sort().reverse();
for (const old of local.slice(settings.maintenance.backupRetention)) {
  await fsp.rm(path.join(dir, old), { force: true });
  console.log(`- rotation : ${old} supprimé`);
}
