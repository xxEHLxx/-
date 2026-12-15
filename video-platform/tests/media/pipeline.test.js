/**
 * Tests média réels : FFmpeg / FFprobe sur des fichiers générés (aucun service externe requis).
 * Couvre la détection des formats par le contenu, le refus des fichiers invalides,
 * l'encodage HLS multi-rendus, la vérification des sorties et le manifeste maître.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fsp from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import * as media from '../../lib/media.js';
import { makeFixtures, makeInvalidFiles } from '../helpers/fixtures.js';

const FIX_DIR = process.env.MEDIA_FIXTURES_DIR || path.join(os.tmpdir(), 'ondo-media-fixtures');
const hasEncoder = (name) => spawnSync('ffmpeg', ['-hide_banner', '-h', `encoder=${name}`], { encoding: 'utf8' }).stdout.includes(`Encoder ${name}`);
let fx; let work;

test.before(async () => {
  fx = await makeFixtures(FIX_DIR);
  work = await fsp.mkdtemp(path.join(os.tmpdir(), 'ondo-media-'));
});
test.after(async () => { if (work) await fsp.rm(work, { recursive: true, force: true }); });

test('détection par le contenu réel (et non par l’extension)', async () => {
  const expect = {
    'landscape-720p': ['mp4/mov', 720, 1], 'uhd-2160p': ['mp4/mov', 2160, 1], 'qhd-1440p-2audio': ['mkv/webm', 1440, 2],
    'small-360p': ['mkv/webm', 360, 1], 'tiny-240p-offset': ['avi', 240, 1], 'portrait-1080x1920': ['mp4/mov', 1080, 0],
  };
  for (const [name, [container, short, audio]] of Object.entries(expect)) {
    const info = media.analyze(await media.probe(fx[name]));
    assert.equal(info.container, container, name);
    assert.equal(info.shortSide, short, name);
    assert.equal(info.audio.length, audio, name);
  }
  // Un MKV renommé en .mp4 est accepté selon son contenu.
  const renamed = path.join(work, 'renamed.mp4');
  await fsp.copyFile(fx['small-360p'], renamed);
  assert.equal(media.analyze(await media.probe(renamed)).container, 'mkv/webm');
});

test('fichiers invalides refusés avec un message clair', async () => {
  const bad = await makeInvalidFiles(path.join(work, 'invalid'));
  await assert.rejects(media.probe(bad.fake).then(media.analyze));
  await assert.rejects(media.probe(bad.png).then(media.analyze), (e) => ['unsupported_format', 'image_only', 'single_frame'].includes(e.code));
  // Un fichier tronqué est soit refusé, soit analysé avec une durée cohérente : jamais d'exception non gérée.
  try { media.analyze(await media.probe(bad.truncated)); } catch (e) { assert.ok(e instanceof media.MediaError || e.code, String(e)); }
});

async function encodeAll(src, { codecs = ['h264'] } = {}) {
  const info = media.analyze(await media.probe(src));
  const renditions = media.planRenditions(info);
  const complexity = await media.measureComplexity(src, info, work);
  const sbPlan = media.storyboardPlan(info);
  const out = await fsp.mkdtemp(path.join(work, 'hls-'));
  const videoStreams = []; const audioStreams = []; let sbDir = null;
  for (const [i, codec] of codecs.entries()) {
    const spec = media.buildPassArgs({ src, info, codec, renditions, complexity, outDir: out, withAudio: i === 0, storyboard: i === 0 ? sbPlan : null });
    let last = 0;
    await media.runPass(spec, { duration: info.duration, onProgress: (p) => { assert.ok(p >= last - 1e-9); last = p; } });
    for (const s of spec.streams) {
      if (s.type === 'video') videoStreams.push(s);
      else if (s.type === 'audio') audioStreams.push(s);
      else sbDir = s.dir;
    }
  }
  for (const s of [...videoStreams, ...audioStreams]) s.verified = await media.verifyRendition(s, info.duration);
  const master = media.buildMasterPlaylist(videoStreams, audioStreams);
  await fsp.writeFile(path.join(out, 'master.m3u8'), master);
  return { info, renditions, complexity, videoStreams, audioStreams, sbDir, sbPlan, out, master };
}

test('UHD 2160p : rendus 360p / 1440p / 2160p vérifiés, storyboard, manifeste lisible', { timeout: 600_000 }, async () => {
  const r = await encodeAll(fx['uhd-2160p']);
  assert.deepEqual(r.videoStreams.map((s) => `${s.rendition.width}x${s.rendition.height}`), ['640x360', '2560x1440', '3840x2160']);
  for (const s of r.videoStreams) {
    assert.equal(s.verified.probe.codec, 'h264');
    assert.ok(Math.abs(s.verified.duration - r.info.duration) < 1, `${s.rendition.key}: durée ${s.verified.duration}`);
  }
  const sheets = (await fsp.readdir(r.sbDir)).filter((f) => f.endsWith('.webp'));
  assert.equal(sheets.length, r.sbPlan.sheets);
  // FFprobe relit le manifeste maître et trouve toutes les variantes.
  const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,width,height', '-of', 'json', path.join(r.out, 'master.m3u8')], { encoding: 'utf8' });
  assert.equal(p.status, 0, p.stderr);
  const heights = JSON.parse(p.stdout).streams.filter((s) => s.codec_type === 'video').map((s) => s.height).sort((a, b) => a - b);
  assert.deepEqual([...new Set(heights)], [360, 1440, 2160]);
});

test('MKV 1440p 60 i/s, deux pistes audio : 360p à 30 i/s, pistes fr/en dans le manifeste', { timeout: 600_000 }, async () => {
  const r = await encodeAll(fx['qhd-1440p-2audio']);
  assert.deepEqual(r.videoStreams.map((s) => s.rendition.key), ['360', '1440']);
  assert.equal(r.videoStreams[0].params.fps, 30);
  assert.equal(r.audioStreams.length, 2);
  assert.match(r.master, /LANGUAGE="fr",DEFAULT=YES/);
  assert.match(r.master, /LANGUAGE="en",DEFAULT=NO/);
  for (const a of r.audioStreams) assert.equal(a.verified.probe.codec, 'aac');
});

test('AVI 240p avec audio décalé : jamais d’agrandissement, audio aligné sur la vidéo', { timeout: 300_000 }, async () => {
  const r = await encodeAll(fx['tiny-240p-offset']);
  assert.deepEqual(r.videoStreams.map((s) => [s.rendition.key, s.rendition.height]), [['native', 240]]);
  const a = r.audioStreams[0];
  // La piste audio couvre la durée de la vidéo (silence initial conservé) : écart < 0,75 s.
  assert.ok(Math.abs(a.verified.duration - r.info.duration) < 0.75, `audio ${a.verified.duration}s / vidéo ${r.info.duration}s`);
});

test('vidéo verticale sans audio : dimensions portrait conservées', { timeout: 300_000 }, async () => {
  const r = await encodeAll(fx['portrait-1080x1920']);
  assert.deepEqual(r.videoStreams.map((s) => `${s.rendition.width}x${s.rendition.height}`), ['360x640', '1080x1920']);
  assert.equal(r.audioStreams.length, 0);
  assert.doesNotMatch(r.master, /mp4a|AUDIO=/);
});

test('AV1 (si l’encodeur est disponible) : rendu vérifié et chaîne de codec av01', { timeout: 600_000, skip: !hasEncoder('libsvtav1') && 'libsvtav1 absent de ce FFmpeg' }, async () => {
  const r = await encodeAll(fx['small-360p'], { codecs: ['h264', 'av1'] });
  const av1 = r.videoStreams.find((s) => s.codec === 'av1');
  assert.equal(av1.verified.probe.codec, 'av1');
  assert.match(r.master, /CODECS="av01\.0\.\d\dM\.10/);
});

test('miniatures candidates extraites', { timeout: 120_000 }, async () => {
  const info = media.analyze(await media.probe(fx['landscape-720p']));
  const dir = await fsp.mkdtemp(path.join(work, 'thumbs-'));
  const files = await media.extractThumbnails(fx['landscape-720p'], info, dir);
  assert.ok(files.length >= 1);
  for (const f of files) {
    assert.ok((await fsp.stat(f.large)).size > 1000);
    assert.ok((await fsp.stat(f.small)).size > 300);
    const p = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f.large], { encoding: 'utf8' });
    assert.equal(p.stdout.trim(), '1280,720');
  }
});
