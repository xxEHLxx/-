/**
 * Cloudflare R2 (API compatible S3) — stockage exclusif des médias vidéo.
 *
 * Deux buckets :
 *   - privé  : uploads en cours, originaux temporaires, vidéos privées (accès par URL signée)
 *   - public : vidéos publiques / non répertoriées, servies par un domaine personnalisé + cache Cloudflare
 * Les clés ne contiennent que des identifiants aléatoires, jamais de données personnelles.
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import {
  S3Client, CreateMultipartUploadCommand, UploadPartCommand, ListPartsCommand, CompleteMultipartUploadCommand,
  AbortMultipartUploadCommand, HeadObjectCommand, GetObjectCommand, PutObjectCommand, ListObjectsV2Command,
  DeleteObjectsCommand, CopyObjectCommand, ListMultipartUploadsCommand, HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import settings from '../settings.js';
import { log } from './log.js';

const cfg = settings.r2;

export const r2 = new S3Client({
  region: cfg.region,
  endpoint: cfg.endpoint || (cfg.accountId ? `https://${cfg.accountId}.r2.cloudflarestorage.com` : undefined),
  forcePathStyle: cfg.forcePathStyle,
  credentials: { accessKeyId: cfg.accessKeyId || 'missing', secretAccessKey: cfg.secretAccessKey || 'missing' },
  // R2 ne requiert pas les sommes de contrôle CRC automatiques ajoutées par les SDK récents.
  requestChecksumCalculation: 'WHEN_REQUIRED',
  responseChecksumValidation: 'WHEN_REQUIRED',
  maxAttempts: 4,
});

/** Compteurs d'opérations (estimation des coûts : classe A = écriture/liste, classe B = lecture). */
export const opCounters = { classA: 0, classB: 0, bytesUploaded: 0, since: Date.now() };
const A = () => { opCounters.classA += 1; };
const B = () => { opCounters.classB += 1; };

export const bucketName = (kind) => (kind === 'public' ? cfg.publicBucket : cfg.privateBucket);
export const hasPublicDelivery = () => Boolean(cfg.publicBaseUrl);

export function publicObjectUrl(key) {
  if (!cfg.publicBaseUrl) return null;
  return `${cfg.publicBaseUrl}/${key.split('/').map(encodeURIComponent).join('/')}`;
}

const CONTENT_TYPES = {
  '.m3u8': 'application/vnd.apple.mpegurl',
  '.m4s': 'video/iso.segment',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.vtt': 'text/vtt; charset=utf-8',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.json': 'application/json',
};
export const contentTypeFor = (file) => CONTENT_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';

export function cacheControlFor(file, bucketKind) {
  if (bucketKind === 'private') return 'private, max-age=3600';
  if (file.endsWith('.m3u8')) return `public, max-age=${settings.cache.manifestMaxAge}`;
  return `public, max-age=${settings.cache.segmentsMaxAge}, immutable`;
}

/* ------------------------------------------------------------------ */
/* Upload multipart direct depuis le navigateur                         */
/* ------------------------------------------------------------------ */
export async function createMultipart(key, contentType) {
  A();
  const res = await r2.send(new CreateMultipartUploadCommand({
    Bucket: cfg.privateBucket, Key: key, ContentType: contentType || 'application/octet-stream',
  }));
  return res.UploadId;
}

export async function presignUploadPart(key, uploadId, partNumber) {
  return getSignedUrl(r2, new UploadPartCommand({
    Bucket: cfg.privateBucket, Key: key, UploadId: uploadId, PartNumber: partNumber,
  }), { expiresIn: cfg.presignTtlSeconds.uploadPart });
}

export async function listUploadedParts(key, uploadId) {
  const parts = [];
  let marker;
  do {
    A();
    const res = await r2.send(new ListPartsCommand({
      Bucket: cfg.privateBucket, Key: key, UploadId: uploadId, PartNumberMarker: marker, MaxParts: 1000,
    }));
    for (const p of res.Parts || []) parts.push({ PartNumber: p.PartNumber, ETag: p.ETag, Size: p.Size });
    marker = res.IsTruncated ? res.NextPartNumberMarker : undefined;
  } while (marker);
  return parts.sort((a, b) => a.PartNumber - b.PartNumber);
}

export async function completeMultipart(key, uploadId, parts) {
  A();
  return r2.send(new CompleteMultipartUploadCommand({
    Bucket: cfg.privateBucket, Key: key, UploadId: uploadId,
    MultipartUpload: { Parts: parts.map((p) => ({ PartNumber: p.PartNumber, ETag: p.ETag })) },
  }));
}

export async function abortMultipart(key, uploadId) {
  A();
  try {
    await r2.send(new AbortMultipartUploadCommand({ Bucket: cfg.privateBucket, Key: key, UploadId: uploadId }));
  } catch (err) {
    if (!['NoSuchUpload', 'NotFound'].includes(err.name)) throw err;
  }
}

export async function listMultipartUploads(prefix) {
  const out = [];
  let keyMarker; let idMarker;
  do {
    A();
    const res = await r2.send(new ListMultipartUploadsCommand({
      Bucket: cfg.privateBucket, Prefix: prefix, KeyMarker: keyMarker, UploadIdMarker: idMarker,
    }));
    for (const u of res.Uploads || []) out.push({ key: u.Key, uploadId: u.UploadId, initiated: u.Initiated });
    keyMarker = res.IsTruncated ? res.NextKeyMarker : undefined;
    idMarker = res.IsTruncated ? res.NextUploadIdMarker : undefined;
  } while (keyMarker);
  return out;
}

/* ------------------------------------------------------------------ */
/* Objets                                                               */
/* ------------------------------------------------------------------ */
export async function headObject(bucketKind, key) {
  B();
  try {
    return await r2.send(new HeadObjectCommand({ Bucket: bucketName(bucketKind), Key: key }));
  } catch (err) {
    if (err.name === 'NotFound' || err.$metadata?.httpStatusCode === 404) return null;
    throw err;
  }
}

/** Télécharge un objet vers un fichier local en flux (jamais en mémoire). */
export async function downloadToFile(bucketKind, key, filePath) {
  B();
  const res = await r2.send(new GetObjectCommand({ Bucket: bucketName(bucketKind), Key: key }));
  await pipeline(res.Body, fs.createWriteStream(filePath));
  return res.ContentLength;
}

export async function getObjectText(bucketKind, key) {
  B();
  const res = await r2.send(new GetObjectCommand({ Bucket: bucketName(bucketKind), Key: key }));
  return res.Body.transformToString('utf8');
}

export async function putObject(bucketKind, key, body, contentType, cacheControl) {
  A();
  await r2.send(new PutObjectCommand({
    Bucket: bucketName(bucketKind), Key: key, Body: body, ContentType: contentType,
    CacheControl: cacheControl ?? cacheControlFor(key, bucketKind),
  }));
}

/** SHA-256 (conservé en métadonnée) et MD5 (Content-MD5 : le stockage rejette un objet altéré en transit). */
async function hashFile(file) {
  const sha = crypto.createHash('sha256');
  const md5 = crypto.createHash('md5');
  for await (const chunk of fs.createReadStream(file)) { sha.update(chunk); md5.update(chunk); }
  return { sha256: sha.digest('hex'), md5: md5.digest('base64') };
}

async function* walk(dir) {
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(p);
    else if (entry.isFile()) yield p;
  }
}

/**
 * Envoie un répertoire local sous un préfixe, avec concurrence limitée.
 * Retourne la liste { key, size, sha256 } ; les playlists sont envoyées en dernier pour
 * qu'une playlist ne référence jamais un segment absent.
 */
export async function uploadDirectory(bucketKind, prefix, localDir, { concurrency = 6, onProgress } = {}) {
  const files = [];
  for await (const f of walk(localDir)) files.push(f);
  files.sort((a, b) => Number(a.endsWith('.m3u8')) - Number(b.endsWith('.m3u8')));
  const segments = files.filter((f) => !f.endsWith('.m3u8'));
  const playlists = files.filter((f) => f.endsWith('.m3u8'));
  const results = [];
  let done = 0;
  const uploadOne = async (file) => {
    const rel = path.relative(localDir, file).split(path.sep).join('/');
    const key = `${prefix}/${rel}`;
    const stat = await fsp.stat(file);
    const { sha256: sha, md5 } = await hashFile(file);
    let attempt = 0;
    for (;;) {
      try {
        A();
        await r2.send(new PutObjectCommand({
          Bucket: bucketName(bucketKind), Key: key, Body: fs.createReadStream(file), ContentLength: stat.size,
          ContentType: contentTypeFor(file), CacheControl: cacheControlFor(file, bucketKind),
          ContentMD5: md5, Metadata: { sha256: sha },
        }));
        break;
      } catch (err) {
        attempt += 1;
        if (attempt >= 4) throw err;
        await new Promise((r) => setTimeout(r, 500 * 2 ** attempt));
      }
    }
    opCounters.bytesUploaded += stat.size;
    results.push({ key, size: stat.size, sha256: sha, rel });
    done += 1;
    onProgress?.(done / files.length);
  };
  const runBatch = async (list) => {
    let i = 0;
    const workers = Array.from({ length: Math.min(concurrency, list.length) }, async () => {
      while (i < list.length) { const f = list[i++]; await uploadOne(f); }
    });
    await Promise.all(workers);
  };
  await runBatch(segments);
  await runBatch(playlists);
  return results;
}

/** Vérifie que chaque objet envoyé est présent avec la bonne taille. */
export async function verifyObjects(bucketKind, items, concurrency = 12) {
  let i = 0; const missing = [];
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const it = items[i++];
      const head = await headObject(bucketKind, it.key);
      if (!head || Number(head.ContentLength) !== it.size) missing.push(it.key);
    }
  }));
  return missing;
}

export async function* listPrefix(bucketKind, prefix, { delimiter } = {}) {
  let token;
  do {
    A();
    const res = await r2.send(new ListObjectsV2Command({
      Bucket: bucketName(bucketKind), Prefix: prefix, ContinuationToken: token, MaxKeys: 1000, Delimiter: delimiter,
    }));
    if (delimiter) for (const p of res.CommonPrefixes || []) yield { prefix: p.Prefix };
    for (const o of res.Contents || []) yield { key: o.Key, size: o.Size, lastModified: o.LastModified };
    token = res.IsTruncated ? res.NextContinuationToken : undefined;
  } while (token);
}

export async function deletePrefix(bucketKind, prefix) {
  if (!prefix || prefix.length < 8 || !prefix.endsWith('/')) throw new Error(`Préfixe de suppression refusé: ${prefix}`);
  let batch = []; let count = 0;
  const flush = async () => {
    if (!batch.length) return;
    A();
    const res = await r2.send(new DeleteObjectsCommand({
      Bucket: bucketName(bucketKind), Delete: { Objects: batch.map((Key) => ({ Key })), Quiet: true },
    }));
    if (res.Errors?.length) throw new Error(`Suppression R2 partielle: ${res.Errors[0].Message}`);
    count += batch.length; batch = [];
  };
  for await (const o of listPrefix(bucketKind, prefix)) {
    batch.push(o.key);
    if (batch.length === 1000) await flush();
  }
  await flush();
  return count;
}

export async function deleteObject(bucketKind, key) {
  A();
  await r2.send(new DeleteObjectsCommand({ Bucket: bucketName(bucketKind), Delete: { Objects: [{ Key: key }], Quiet: true } }));
}

/** Copie côté serveur tous les objets d'un préfixe vers un autre bucket / préfixe. */
export async function copyPrefix(srcKind, srcPrefix, dstKind, dstPrefix, { concurrency = 8, onProgress } = {}) {
  const items = [];
  for await (const o of listPrefix(srcKind, srcPrefix)) items.push(o);
  let i = 0; let done = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (i < items.length) {
      const o = items[i++];
      const rel = o.key.slice(srcPrefix.length);
      const dstKey = dstPrefix + rel;
      A();
      await r2.send(new CopyObjectCommand({
        Bucket: bucketName(dstKind), Key: dstKey,
        CopySource: `${bucketName(srcKind)}/${o.key.split('/').map(encodeURIComponent).join('/')}`,
        MetadataDirective: 'REPLACE', ContentType: contentTypeFor(dstKey), CacheControl: cacheControlFor(dstKey, dstKind),
      }));
      done += 1; onProgress?.(done / items.length);
    }
  }));
  return items.map((o) => ({ key: dstPrefix + o.key.slice(srcPrefix.length), size: o.size }));
}

export function presignGet(bucketKind, key, ttl = cfg.presignTtlSeconds.playback) {
  return getSignedUrl(r2, new GetObjectCommand({ Bucket: bucketName(bucketKind), Key: key }), { expiresIn: ttl });
}

/** URL de lecture : publique si possible, sinon signée. */
export async function playbackUrl(bucketKind, key) {
  if (bucketKind === 'public' && hasPublicDelivery()) return publicObjectUrl(key);
  return presignGet(bucketKind, key);
}

export async function healthCheck() {
  const t = Date.now();
  await r2.send(new HeadBucketCommand({ Bucket: cfg.privateBucket }));
  await r2.send(new HeadBucketCommand({ Bucket: cfg.publicBucket }));
  return Date.now() - t;
}

/** Purge du cache Cloudflare par URL (facultatif, nécessite zone + jeton API). */
export async function purgeCdnUrls(urls) {
  if (!cfg.cloudflareZoneId || !cfg.cloudflareApiToken || !urls.length) return false;
  for (let i = 0; i < urls.length; i += 30) {
    const res = await fetch(`https://api.cloudflare.com/client/v4/zones/${cfg.cloudflareZoneId}/purge_cache`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${cfg.cloudflareApiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ files: urls.slice(i, i + 30) }),
    });
    if (!res.ok) log.warn('cdn purge failed', { status: res.status });
  }
  return true;
}
