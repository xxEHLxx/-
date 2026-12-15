#!/usr/bin/env node
/**
 * Applique les migrations SQL de supabase/migrations dans l'ordre, une seule fois chacune,
 * chaque fichier dans une transaction. Nécessite SUPABASE_DB_URL (chaîne de connexion
 * Postgres du projet, rôle `postgres`). Alternative : `supabase db push` avec la CLI.
 *
 *   node --env-file=.env scripts/migrate.js            # applique
 *   node --env-file=.env scripts/migrate.js --status   # affiche l'état
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import pg from 'pg';
import settings from '../settings.js';

const dir = path.join(settings.root, 'supabase', 'migrations');
const statusOnly = process.argv.includes('--status');

async function main() {
  if (!settings.supabase.dbUrl) {
    console.error('SUPABASE_DB_URL est requis (Project Settings → Database → Connection string).');
    process.exit(2);
  }
  const client = new pg.Client({
    connectionString: settings.supabase.dbUrl,
    ssl: /localhost|127\.0\.0\.1/.test(settings.supabase.dbUrl) ? false : { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    await client.query(`create schema if not exists ondo_private;
      revoke all on schema ondo_private from public;
      create table if not exists ondo_private.schema_migrations (
        name text primary key, checksum text not null, applied_at timestamptz not null default now())`);
    const { rows } = await client.query('select name, checksum from ondo_private.schema_migrations');
    const applied = new Map(rows.map((r) => [r.name, r.checksum]));
    const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      const sql = await fs.readFile(path.join(dir, file), 'utf8');
      const checksum = crypto.createHash('sha256').update(sql).digest('hex');
      if (applied.has(file)) {
        const same = applied.get(file) === checksum;
        console.log(`${same ? '✓' : '!'} ${file}${same ? '' : '  (modifié depuis son application — créez une nouvelle migration)'}`);
        continue;
      }
      if (statusOnly) { console.log(`· ${file} (en attente)`); continue; }
      process.stdout.write(`→ ${file} … `);
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into ondo_private.schema_migrations (name, checksum) values ($1, $2)', [file, checksum]);
        await client.query('commit');
        console.log('ok');
      } catch (err) {
        await client.query('rollback');
        console.log('ÉCHEC');
        throw err;
      }
    }
    if (!statusOnly) await client.query("notify pgrst, 'reload schema'");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message);
  if (err.position) console.error('position', err.position, err.where || '');
  process.exit(1);
});
