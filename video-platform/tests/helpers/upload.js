/** Envoi d'une vidéo comme le ferait le navigateur, puis attente du traitement. */
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { waitFor } from './client.js';

/** Reproduit le comportement du navigateur : parties envoyées directement au stockage via URL présignées. */
export async function uploadParts(client, session, buf, numbers) {
  const { data } = await client.post(`/api/uploads/${session.id}/parts`, { part_numbers: numbers });
  for (const n of numbers) {
    const start = (n - 1) * session.partSize;
    const chunk = buf.subarray(start, Math.min(start + session.partSize, buf.length));
    const res = await fetch(data.urls[n], { method: 'PUT', body: chunk, headers: { Origin: client.base } });
    assert.equal(res.status, 200, `partie ${n} envoyée`);
    assert.ok(res.headers.get('etag'), 'ETag exposé');
  }
}

export async function upload(client, file, { title } = {}) {
  const buf = await fs.readFile(file);
  const created = await client.post('/api/uploads', { file_name: path.basename(file), file_size: buf.length, mime_type: 'video/mp4', title, fingerprint: `${path.basename(file)}:${buf.length}` });
  assert.equal(created.status, 201, JSON.stringify(created.data));
  const s = created.data.session;
  await uploadParts(client, s, buf, Array.from({ length: s.partCount }, (_, i) => i + 1));
  const done = await client.post(`/api/uploads/${s.id}/complete`);
  assert.equal(done.status, 200, JSON.stringify(done.data));
  return { videoId: done.data.videoId, session: s };
}

export async function waitProcessed(client, videoId, timeout = 240_000) {
  return waitFor(async () => {
    const { data } = await client.get(`/api/studio/videos/${videoId}`);
    const st = data?.video?.processingStatus;
    return ['ready', 'failed'].includes(st) ? data.video : null;
  }, { timeout, interval: 1000, what: `traitement de ${videoId}` });
}

