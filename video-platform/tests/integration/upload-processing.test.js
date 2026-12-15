/**
 * Chaîne complète : envoi multipart direct vers le stockage objet (émulateur S3 compatible R2),
 * reprise, traitement FFmpeg réel, vérifications de stockage, publication, lecture HLS,
 * changement de visibilité (déplacement entre buckets), accès privé, suppression.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { startServer } from '../helpers/server.js';
import { Client, signup, waitFor } from '../helpers/client.js';
import { uploadParts, upload, waitProcessed } from '../helpers/upload.js';
import { makeFixtures, makeInvalidFiles } from '../helpers/fixtures.js';
import { db } from '../../lib/supabase.js';
import * as r2 from '../../lib/r2.js';

const FIX_DIR = process.env.TEST_FIXTURES_DIR || path.join(os.tmpdir(), 'ondo-fixtures');
let srv; let fx; let bad; let creator; let viewer;

before(async () => {
  fx = await makeFixtures(FIX_DIR, ['landscape-720p', 'tiny-240p-offset', 'noisy-720p-large', 'portrait-1080x1920']);
  bad = await makeInvalidFiles(path.join(FIX_DIR, 'invalid'));
  srv = await startServer({ role: 'all', env: { RL_SIGNUP_PER_HOUR: '100', AV1_MODE: 'off' } });
  creator = await signup(srv.base);
  viewer = await signup(srv.base);
});
after(async () => {
  if (process.env.TEST_SHOW_LOGS) console.log(srv?.logs.join(''));
  await srv?.stop();
});

async function fetchText(url) {
  const res = await fetch(url);
  assert.equal(res.status, 200, `GET ${url}`);
  return res.text();
}

/** Suit la playlist maître → playlist de variante → segment, comme le ferait hls.js. */
async function checkHlsChain(base, masterUrl) {
  const abs = (u, from) => new URL(u, from.startsWith('/') ? base + from : from).toString();
  const masterAbs = masterUrl.startsWith('/') ? base + masterUrl : masterUrl;
  const master = await fetchText(masterAbs);
  assert.match(master, /^#EXTM3U/);
  assert.match(master, /#EXT-X-STREAM-INF:.*BANDWIDTH=\d+.*CODECS="avc1\./);
  const variant = master.split('\n').find((l) => l && !l.startsWith('#'));
  const variantUrl = abs(variant, masterAbs);
  const media = await fetchText(variantUrl);
  assert.match(media, /#EXT-X-ENDLIST/);
  const map = /#EXT-X-MAP:URI="([^"]+)"/.exec(media)[1];
  const seg = media.split('\n').find((l) => l && !l.startsWith('#'));
  for (const u of [map, seg]) {
    const res = await fetch(abs(u, variantUrl));
    assert.equal(res.status, 200, 'segment accessible');
    assert.ok((await res.arrayBuffer()).byteLength > 0);
  }
  return master;
}

test('envoi multipart avec reprise, traitement, original supprimé, lecture privée', async () => {
  const buf = await fs.readFile(fx['noisy-720p-large']);
  assert.ok(buf.length > 16 * 1024 * 1024, 'fixture assez grande pour plusieurs parties');
  const created = await creator.post('/api/uploads', { file_name: 'mes vacances.mp4', file_size: buf.length, mime_type: 'video/mp4' });
  const s = created.data.session;
  assert.ok(s.partCount >= 2, 'plusieurs parties');

  await uploadParts(creator, s, buf, [1]);
  // Finalisation prématurée refusée, liste des parties manquantes fournie.
  const early = await creator.post(`/api/uploads/${s.id}/complete`);
  assert.equal(early.status, 409);
  assert.equal(early.data.error.code, 'parts_missing');

  // Reprise : le serveur indique les parties déjà reçues.
  const resumed = await creator.get(`/api/uploads/${s.id}`);
  assert.deepEqual(resumed.data.session.uploadedParts.map((p) => p.n), [1]);
  const listed = await creator.get('/api/uploads');
  assert.ok(listed.data.sessions.some((x) => x.id === s.id));
  await uploadParts(creator, s, buf, Array.from({ length: s.partCount - 1 }, (_, i) => i + 2));
  const done = await creator.post(`/api/uploads/${s.id}/complete`);
  assert.equal(done.status, 200);

  // Un autre utilisateur ne voit pas la session.
  assert.equal((await viewer.get(`/api/uploads/${s.id}`)).status, 404);

  const v = await waitProcessed(creator, done.data.videoId);
  assert.equal(v.processingStatus, 'ready', v.processingError);
  assert.deepEqual(v.qualities.map((q) => q.key), ['360', 'native'], '360p + qualité d’origine 720p, pas de 1080p');
  assert.ok(Math.abs(v.duration - 10) < 0.3);
  assert.ok(v.candidates.length >= 1 && v.thumbnail?.large, 'miniatures générées');
  assert.equal((await fetch(v.thumbnail.large)).status, 200);

  const { data: session } = await db.from('upload_sessions').select('storage_key').eq('id', s.id).single();
  assert.equal(await r2.headObject('private', session.storage_key), null, 'original supprimé après traitement vérifié');

  const { data: row } = await db.from('videos').select('storage_bucket, storage_prefix').eq('id', v.id).single();
  assert.equal(row.storage_bucket, 'private', 'vidéo privée par défaut, dans le bucket privé');
  const { data: assets } = await db.from('video_assets').select('asset_type, storage_bucket').eq('video_id', v.id);
  assert.ok(assets.some((a) => a.asset_type === 'hls_master'));
  assert.ok(assets.every((a) => a.storage_bucket === 'private'));

  // Lecture par le propriétaire (proxy signé) ; refus pour les autres.
  const pb = await creator.get(`/api/videos/${v.id}/playback`);
  assert.equal(pb.status, 200);
  assert.ok(pb.data.sources[0].url.startsWith('/api/play/'));
  await checkHlsChain(srv.base, pb.data.sources[0].url);
  assert.ok(pb.data.storyboard?.sheets?.length >= 1, 'aperçus de la barre de progression');
  assert.equal((await viewer.get(`/api/videos/${v.id}/playback`)).status, 404);
  assert.equal((await new Client(srv.base).get(`/api/videos/${v.id}`)).status, 404);
  // Un jeton de lecture falsifié est refusé.
  const forged = pb.data.sources[0].url.replace(/\/api\/play\/[^/]+\./, '/api/play/AAAA.');
  assert.equal((await fetch(srv.base + forged)).status, 404);

  // Partage privé à un utilisateur précis (après publication en privé ; un brouillon reste visible de son seul auteur).
  const grantBefore = await creator.post(`/api/videos/${v.id}/access`, { username: viewer.user.username });
  assert.equal(grantBefore.status, 201);
  assert.equal((await viewer.get(`/api/videos/${v.id}`)).status, 404, 'brouillon invisible même pour un invité');
  const privPub = await creator.post(`/api/videos/${v.id}/publish`);
  assert.equal(privPub.data.publicationStatus, 'published');
  assert.equal((await new Client(srv.base).get(`/api/videos/${v.id}`)).status, 404, 'vidéo privée publiée invisible du public');
  const grant = await creator.post(`/api/videos/${v.id}/access`, { username: viewer.user.username });
  assert.equal(grant.status, 201);
  assert.equal((await viewer.get(`/api/videos/${v.id}`)).status, 200);
  await creator.del(`/api/videos/${v.id}/access/${viewer.user.id}`);
  assert.equal((await viewer.get(`/api/videos/${v.id}`)).status, 404);

  // Publication publique → déplacement vers le bucket public, servi directement.
  const pub = await creator.patch(`/api/videos/${v.id}`, { title: 'Bruit numérique en 720p', visibility: 'public', publish: true, tags: ['test', 'Bruit'] });
  assert.equal(pub.status, 200);
  assert.equal(pub.data.relocating, true);
  await waitFor(async () => (await db.from('videos').select('storage_bucket').eq('id', v.id).single()).data.storage_bucket === 'public', { timeout: 60_000, what: 'déplacement vers le bucket public' });
  const oldPrefix = row.storage_prefix;
  let leftovers = 0;
  for await (const _ of r2.listPrefix('private', oldPrefix)) leftovers += 1;
  assert.equal(leftovers, 0, 'ancienne copie privée supprimée');
  const anon = new Client(srv.base);
  const details = await anon.get(`/api/videos/${v.id}`);
  assert.equal(details.status, 200);
  assert.equal(details.data.video.publicationStatus, 'published');
  assert.deepEqual(details.data.video.tags, ['bruit', 'test']);
  const pubPb = await anon.get(`/api/videos/${v.id}/playback`);
  assert.ok(pubPb.data.sources[0].url.startsWith(process.env.R2_PUBLIC_BASE_URL), 'URL publique directe (CDN)');
  await checkHlsChain(srv.base, pubPb.data.sources[0].url);

  // Retour en privé → retour dans le bucket privé, plus d'accès public.
  await creator.patch(`/api/videos/${v.id}`, { visibility: 'private' });
  assert.equal((await anon.get(`/api/videos/${v.id}`)).status, 404, 'accès coupé immédiatement');
  await waitFor(async () => (await db.from('videos').select('storage_bucket').eq('id', v.id).single()).data.storage_bucket === 'private', { timeout: 60_000, what: 'retour au bucket privé' });
  const back = await creator.get(`/api/videos/${v.id}/playback`);
  await checkHlsChain(srv.base, back.data.sources[0].url);

  // Suppression : accès coupé, puis purge des fichiers et de la ligne.
  const { data: final } = await db.from('videos').select('storage_prefix').eq('id', v.id).single();
  assert.equal((await creator.del(`/api/videos/${v.id}`)).status, 200);
  assert.equal((await creator.get(`/api/videos/${v.id}`)).status, 404);
  await waitFor(async () => !(await db.from('videos').select('id').eq('id', v.id).maybeSingle()).data, { timeout: 60_000, what: 'purge de la vidéo' });
  let remaining = 0;
  for await (const _ of r2.listPrefix('private', final.storage_prefix)) remaining += 1;
  assert.equal(remaining, 0, 'fichiers supprimés du stockage');
});

test('pas d’agrandissement : une source 240p reste en qualité d’origine ; vidéo verticale', async () => {
  const small = await upload(creator, fx['tiny-240p-offset'], { title: 'Petite vidéo AVI' });
  const portrait = await upload(creator, fx['portrait-1080x1920'], { title: 'Vidéo verticale' });
  const a = await waitProcessed(creator, small.videoId);
  assert.equal(a.processingStatus, 'ready', a.processingError);
  assert.deepEqual(a.qualities.map((q) => q.key), ['native']);
  assert.equal(a.qualities[0].height, 240);
  const b = await waitProcessed(creator, portrait.videoId);
  assert.equal(b.processingStatus, 'ready', b.processingError);
  const q360 = b.qualities.find((q) => q.key === '360');
  assert.deepEqual([q360.width, q360.height], [360, 640], '360p = petit côté pour une vidéo verticale');
});

test('fichiers invalides : détection par le contenu réel, échec clair, notification', async () => {
  for (const file of [bad.fake, bad.png]) {
    const { videoId } = await upload(creator, file, { title: path.basename(file) });
    const v = await waitProcessed(creator, videoId, 120_000);
    assert.equal(v.processingStatus, 'failed');
    assert.ok(v.processingError && !/ffprobe|Error:|\n\s+at /.test(v.processingError), `message compréhensible : ${v.processingError}`);
  }
  const notes = await creator.get('/api/notifications');
  assert.ok(notes.data.notifications.some((n) => /Échec du traitement/.test(n.title)));

  // Extension non vidéo refusée dès la création de session.
  const r = await creator.post('/api/uploads', { file_name: 'archive.zip', file_size: 1000 });
  assert.equal(r.data.error.code, 'unsupported_format');
});

test('annulation d’un envoi : session abandonnée et brouillon supprimé', async () => {
  const created = await creator.post('/api/uploads', { file_name: 'annule.mov', file_size: 50 * 1024 * 1024 });
  const s = created.data.session;
  assert.equal((await creator.del(`/api/uploads/${s.id}`)).status, 200);
  // Le brouillon est supprimé (et la session avec lui) ; l'envoi multipart est abandonné côté stockage.
  assert.equal((await db.from('videos').select('id').eq('id', s.videoId).maybeSingle()).data, null);
  const { data } = await db.from('upload_sessions').select('status').eq('id', s.id).maybeSingle();
  assert.ok(!data || data.status === 'aborted');
  const open = await r2.listMultipartUploads(`uploads/${s.id}/`);
  assert.equal(open.length, 0, "multipart abandonné");
  const parts = await creator.post(`/api/uploads/${s.id}/parts`, { part_numbers: [1] });
  assert.ok([404, 409].includes(parts.status));
});
