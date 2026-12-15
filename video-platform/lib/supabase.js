/**
 * Clients Supabase côté serveur.
 *  - `db`   : client service role (contourne la RLS) — utilisé après contrôles explicites.
 *  - `authClient()` : client à clé publique, sans persistance, pour les opérations d'authentification.
 */
import { createClient } from '@supabase/supabase-js';
import settings from '../settings.js';
import { check } from './errors.js';

const base = {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: { 'x-client-info': 'ondo-server' } },
};

export const db = createClient(settings.supabase.url || 'http://invalid.local', settings.supabase.serviceRoleKey || 'missing', base);

export function authClient() {
  return createClient(settings.supabase.url || 'http://invalid.local', settings.supabase.anonKey || 'missing', {
    ...base,
    auth: { ...base.auth, flowType: 'implicit' },
  });
}

/** Appel RPC avec gestion d'erreur. */
export async function rpc(fn, args = {}) {
  return check(await db.rpc(fn, args), `rpc ${fn}`);
}

const PUBLIC_BUCKETS = new Set([settings.supabase.buckets.avatars, settings.supabase.buckets.banners, settings.supabase.buckets.thumbnails]);

/**
 * Convertit un chemin de stockage « bucket/objet » en URL.
 * Buckets publics : URL publique stable. Bucket privé : URL signée courte.
 */
export function storageUrl(storedPath) {
  if (!storedPath) return null;
  const idx = storedPath.indexOf('/');
  if (idx < 0) return null;
  const bucket = storedPath.slice(0, idx);
  const object = storedPath.slice(idx + 1);
  if (PUBLIC_BUCKETS.has(bucket)) {
    return `${settings.supabase.url}/storage/v1/object/public/${bucket}/${object.split('/').map(encodeURIComponent).join('/')}`;
  }
  return null; // les chemins privés passent par signedStorageUrl()
}

export async function signedStorageUrl(storedPath, ttl = 3600) {
  if (!storedPath) return null;
  const pub = storageUrl(storedPath);
  if (pub) return pub;
  const idx = storedPath.indexOf('/');
  const { data, error } = await db.storage.from(storedPath.slice(0, idx)).createSignedUrl(storedPath.slice(idx + 1), ttl);
  if (error) return null;
  return data.signedUrl;
}

export async function uploadImage(bucket, objectPath, buffer) {
  const res = await db.storage.from(bucket).upload(objectPath, buffer, {
    contentType: 'image/webp',
    upsert: true,
    cacheControl: String(settings.cache.thumbnailsMaxAge),
  });
  check(res, `storage upload ${bucket}`);
  return `${bucket}/${objectPath}`;
}

export async function removeStoredPaths(paths) {
  const byBucket = new Map();
  for (const p of paths.filter(Boolean)) {
    const idx = p.indexOf('/');
    if (idx < 0) continue;
    const b = p.slice(0, idx);
    if (!byBucket.has(b)) byBucket.set(b, []);
    byBucket.get(b).push(p.slice(idx + 1));
  }
  for (const [bucket, objects] of byBucket) {
    for (let i = 0; i < objects.length; i += 100) {
      const res = await db.storage.from(bucket).remove(objects.slice(i, i + 100));
      check(res, `storage remove ${bucket}`);
    }
  }
}

/** Supprime tous les objets sous un préfixe d'un bucket Storage. */
export async function removeStoragePrefix(bucket, prefix) {
  const { data, error } = await db.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw error;
  const files = (data || []).filter((f) => f.id).map((f) => `${prefix}/${f.name}`);
  if (files.length) check(await db.storage.from(bucket).remove(files), 'storage remove prefix');
  return files.length;
}

/** Copie un objet entre buckets Storage (déplacement de miniature lors d'un changement de visibilité). */
export async function moveStoredPath(storedPath, targetBucket) {
  if (!storedPath) return storedPath;
  const idx = storedPath.indexOf('/');
  const bucket = storedPath.slice(0, idx);
  const object = storedPath.slice(idx + 1);
  if (bucket === targetBucket) return storedPath;
  const dl = await db.storage.from(bucket).download(object);
  if (dl.error) throw dl.error;
  const buf = Buffer.from(await dl.data.arrayBuffer());
  const up = await uploadImage(targetBucket, object, buf);
  await db.storage.from(bucket).remove([object]);
  return up;
}
