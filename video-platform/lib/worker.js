/**
 * Worker de traitement : file d'attente persistée dans Supabase (processing_jobs),
 * réservation par bail (SKIP LOCKED), battements de cœur, reprise après redémarrage,
 * tentatives avec backoff, concurrence limitée selon les ressources.
 */
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import settings from '../settings.js';
import { db, rpc, uploadImage, removeStoragePrefix, moveStoredPath } from './supabase.js';
import * as r2 from './r2.js';
import * as media from './media.js';
import { moderateVideo, analyzeTextLocal } from './moderation.js';
import { log } from './log.js';

const W = settings.worker;
const workerId = `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;
const running = new Map(); // jobId → { abort: AbortController, job }
let stopping = false;
let pollTimer = null;

export const workerState = () => ({ id: workerId, running: [...running.values()].map((r) => ({ id: r.job.id, type: r.job.job_type, stage: r.stage })), stopping });

class DeferError extends Error { constructor(msg, seconds) { super(msg); this.deferSeconds = seconds; } }

/* ------------------------------------------------------------------ */
/* Boucle                                                               */
/* ------------------------------------------------------------------ */
export function startWorker() {
  log.info('worker started', { workerId, concurrency: W.concurrency });
  const tick = async () => {
    if (stopping) return;
    try {
      while (running.size < W.concurrency && !stopping) {
        const load = media.systemLoad();
        if (running.size > 0 && (load.loadPerCpu > W.maxLoadPerCpu || load.freeMemory < W.minFreeMemoryBytes)) break;
        const jobs = await rpc('claim_processing_job', { p_worker: workerId, p_lease_seconds: W.leaseSeconds, p_types: null });
        if (!jobs?.length) break;
        runJob(jobs[0]);
      }
    } catch (err) {
      log.error('worker poll failed', { error: err });
    }
    pollTimer = setTimeout(tick, W.pollIntervalMs);
  };
  tick();
}

export async function stopWorker() {
  stopping = true;
  clearTimeout(pollTimer);
  // Les travaux en cours sont interrompus et remis en file immédiatement (reprise par un autre processus).
  for (const [id, r] of running) {
    r.abort.abort();
    await db.from('processing_jobs').update({ status: 'queued', locked_by: null, lease_expires_at: null, attempts: Math.max(0, r.job.attempts - 1), run_after: new Date().toISOString() })
      .eq('id', id).eq('locked_by', workerId);
  }
}

async function runJob(job) {
  const abort = new AbortController();
  const ctx = { job, abort, stage: 'start', progress: 0, checkpoint: { ...(job.checkpoint || {}) } };
  running.set(job.id, ctx);
  const jlog = log.child({ job: job.id, type: job.job_type, video: job.video_id });
  const beat = setInterval(async () => {
    const { data, error } = await db.rpc('heartbeat_job', {
      p_job: job.id, p_worker: workerId, p_lease_seconds: W.leaseSeconds, p_progress: ctx.progress, p_stage: ctx.stage, p_checkpoint: null,
    });
    if (!error && data === false) { jlog.warn('lease lost, aborting'); abort.abort(); }
  }, W.heartbeatMs);
  const t0 = Date.now();
  try {
    jlog.info('job started', { attempt: job.attempts });
    const handler = HANDLERS[job.job_type];
    if (!handler) throw Object.assign(new Error(`Type de travail inconnu: ${job.job_type}`), { permanent: true });
    await handler(ctx, jlog);
    await db.from('processing_jobs').update({ status: 'done', progress: 1, stage: 'done', completed_at: new Date().toISOString(), locked_by: null, lease_expires_at: null })
      .eq('id', job.id).eq('locked_by', workerId);
    jlog.info('job done', { ms: Date.now() - t0 });
  } catch (err) {
    await handleFailure(job, ctx, err, jlog);
  } finally {
    clearInterval(beat);
    running.delete(job.id);
  }
}

async function handleFailure(job, ctx, err, jlog) {
  if (err instanceof DeferError) {
    jlog.warn('job deferred', { reason: err.message });
    await db.from('processing_jobs').update({ status: 'queued', locked_by: null, lease_expires_at: null, attempts: Math.max(0, job.attempts - 1), run_after: new Date(Date.now() + err.deferSeconds * 1000).toISOString(), stage: 'deferred', error_message: err.message })
      .eq('id', job.id).eq('locked_by', workerId);
    return;
  }
  if (ctx.abort.signal.aborted && stopping) return; // remis en file par stopWorker
  const permanent = Boolean(err.permanent) || job.attempts >= job.max_attempts;
  jlog.error('job failed', { error: err, permanent, stage: ctx.stage });
  const userMessage = err.userMessage || 'Le traitement a échoué. Vous pouvez relancer le traitement depuis le studio.';
  await db.from('processing_jobs').update({
    status: permanent ? 'failed' : 'queued', locked_by: null, lease_expires_at: null,
    error_code: err.code || 'error', error_message: String(err.message).slice(0, 1000),
    run_after: new Date(Date.now() + W.retryBaseSeconds * 1000 * 2 ** Math.max(0, job.attempts - 1)).toISOString(),
    checkpoint: ctx.checkpoint, completed_at: permanent ? new Date().toISOString() : null,
  }).eq('id', job.id).eq('locked_by', workerId);
  if (permanent && job.job_type === 'process' && job.video_id) {
    await db.from('videos').update({ processing_status: 'failed', processing_error: userMessage }).eq('id', job.video_id);
    const { data: v } = await db.from('videos').select('owner_id, title').eq('id', job.video_id).maybeSingle();
    if (v) {
      await db.rpc('create_notification', {
        p_user: v.owner_id, p_type: 'account', p_actor: null, p_resource_type: 'video', p_resource_id: job.video_id,
        p_title: 'Échec du traitement vidéo', p_content: `« ${v.title} » : ${userMessage}`, p_link: `/studio/videos/${job.video_id}`, p_dedup: `processing_failed:${job.video_id}:${job.id}`,
      });
    }
  }
}

async function saveCheckpoint(ctx, patch) {
  Object.assign(ctx.checkpoint, patch);
  await db.rpc('heartbeat_job', {
    p_job: ctx.job.id, p_worker: workerId, p_lease_seconds: W.leaseSeconds, p_progress: ctx.progress, p_stage: ctx.stage, p_checkpoint: patch,
  });
}
const setStage = (ctx, stage, progress) => { ctx.stage = stage; if (progress !== undefined) ctx.progress = progress; };

/* ------------------------------------------------------------------ */
/* Traitement d'une vidéo                                               */
/* ------------------------------------------------------------------ */
async function handleProcess(ctx, jlog) {
  const { job } = ctx;
  const { data: video } = await db.from('videos').select('*').eq('id', job.video_id).maybeSingle();
  if (!video || video.deleted_at) { jlog.info('video gone, job skipped'); return; }
  const { data: session } = await db.from('upload_sessions').select('*').eq('video_id', video.id).eq('status', 'completed')
    .order('completed_at', { ascending: false }).limit(1).maybeSingle();
  const cp = ctx.checkpoint;

  if (!cp.finalized) {
    if (!session) throw Object.assign(new Error('Aucun fichier source pour cette vidéo'), { permanent: true, userMessage: 'Fichier source introuvable : veuillez réimporter la vidéo.' });
    const head = await r2.headObject('private', session.storage_key);
    if (!head) throw Object.assign(new Error('Source absente de R2'), { permanent: true, userMessage: 'Fichier source introuvable : veuillez réimporter la vidéo.' });

    // Ne pas démarrer un traitement qui ne pourra pas aboutir faute d'espace disque.
    const need = Number(head.ContentLength) * settings.ffmpeg.diskSpaceFactor + settings.ffmpeg.diskReserveBytes;
    const free = await media.freeDiskBytes(settings.ffmpeg.workDir);
    if (free < need) throw new DeferError(`Espace disque insuffisant (${Math.round(free / 1e9)} Go libres, ${Math.round(need / 1e9)} Go requis)`, 600);

    await db.from('videos').update({ processing_status: 'processing', processing_error: null }).eq('id', video.id);
    const work = path.join(settings.ffmpeg.workDir, `job-${job.id}`);
    await fsp.rm(work, { recursive: true, force: true });
    await fsp.mkdir(work, { recursive: true });
    try {
      setStage(ctx, 'download', 0.01);
      const ext = path.extname(session.file_name).toLowerCase().replace(/[^.a-z0-9]/g, '') || '.bin';
      const src = path.join(work, `source${ext}`);
      const size = await r2.downloadToFile('private', session.storage_key, src);
      const st = await fsp.stat(src);
      if (st.size !== Number(head.ContentLength) || (size && st.size !== Number(size))) throw new Error('Téléchargement de la source incomplet');

      setStage(ctx, 'analyze', 0.05);
      let info;
      try {
        info = media.analyze(await media.probe(src));
      } catch (err) {
        if (err instanceof media.MediaError) {
          // Fichier inexploitable : l'original n'a aucune valeur, il est supprimé pour ne pas occuper R2.
          await r2.deleteObject('private', session.storage_key).catch(() => {});
          throw Object.assign(err, { permanent: true });
        }
        throw Object.assign(new Error('Fichier illisible ou corrompu'), { permanent: true, userMessage: 'Le fichier est illisible ou corrompu. Vérifiez-le puis réimportez-le.', cause: err });
      }
      const complexity = await media.measureComplexity(src, info, work);
      const renditions = media.planRenditions(info);
      const codecs = media.planCodecs(info);
      jlog.info('plan', { renditions: renditions.map((r) => r.key), codecs, complexity: complexity.level, duration: info.duration });

      // Encodage : une passe par famille de codec ; la première produit aussi l'audio et le storyboard.
      const out = path.join(work, 'out');
      const hlsDir = path.join(out, 'hls');
      const sbPlan = media.storyboardPlan(info);
      const weights = { h264: 1, av1: 1.6, hevc: 1.3 };
      const totalW = codecs.reduce((a, c) => a + weights[c], 0);
      let doneW = 0;
      const allStreams = [];
      for (const [i, codec] of codecs.entries()) {
        setStage(ctx, `encode:${codec}`);
        const spec = media.buildPassArgs({ src, info, codec, renditions, complexity, outDir: hlsDir, withAudio: i === 0, storyboard: i === 0 ? sbPlan : null });
        await media.runPass(spec, {
          duration: info.duration, signal: ctx.abort.signal,
          onProgress: (p) => { ctx.progress = 0.08 + 0.75 * ((doneW + p * weights[codec]) / totalW); },
        });
        doneW += weights[codec];
        allStreams.push(...spec.streams);
      }
      if (allStreams.some((s) => s.type === 'storyboard')) {
        await fsp.rename(path.join(hlsDir, 'storyboard'), path.join(out, 'storyboard'));
      }

      setStage(ctx, 'verify', 0.84);
      const videoStreams = allStreams.filter((s) => s.type === 'video');
      const audioStreams = allStreams.filter((s) => s.type === 'audio');
      for (const s of [...videoStreams, ...audioStreams]) s.verified = await media.verifyRendition(s, info.duration);
      if (audioStreams.length && videoStreams.length) {
        const vDur = videoStreams[0].verified.duration; const aDur = audioStreams[0].verified.duration;
        if (Math.abs(vDur - aDur) > Math.max(2, info.duration * 0.05)) jlog.warn('audio/video duration mismatch', { vDur, aDur });
      }
      const variants = {};
      for (const codec of codecs) {
        const vs = videoStreams.filter((s) => s.codec === codec);
        if (!vs.length) continue;
        const name = `master-${codec}.m3u8`;
        await fsp.writeFile(path.join(hlsDir, name), media.buildMasterPlaylist(vs, audioStreams));
        variants[codec] = name;
      }

      setStage(ctx, 'thumbnails', 0.86);
      const thumbs = await media.extractThumbnails(src, info, path.join(work, 'thumbs'));
      const frames = await media.extractAnalysisFrames(src, info, path.join(work, 'frames'), settings.moderation.videoFrameSamples);
      const thumbBucket = video.visibility === 'private' ? 'private-media' : settings.supabase.buckets.thumbnails;
      const candidates = [];
      for (const t of thumbs) {
        const name = crypto.randomBytes(8).toString('hex');
        candidates.push(await uploadImage(thumbBucket, `${video.id}/${name}.webp`, await fsp.readFile(t.large)));
        await uploadImage(thumbBucket, `${video.id}/${name}-sm.webp`, await fsp.readFile(t.small));
      }

      // Envoi vers R2 sous un préfixe déterministe pour ce traitement : une reprise écrase, ne duplique pas.
      setStage(ctx, 'upload', 0.88);
      const bucketKind = video.visibility === 'private' ? 'private' : 'public';
      const token = cp.token || crypto.randomBytes(8).toString('hex');
      if (!cp.token) await saveCheckpoint(ctx, { token, bucket: bucketKind });
      const prefix = `videos/${video.id}/${token}`;
      const uploaded = await r2.uploadDirectory(bucketKind, prefix, out, { onProgress: (p) => { ctx.progress = 0.88 + 0.08 * p; } });
      setStage(ctx, 'verify-remote', 0.96);
      const missing = await r2.verifyObjects(bucketKind, uploaded);
      if (missing.length) throw new Error(`${missing.length} objet(s) absent(s) de R2 après envoi`);

      // Métadonnées : un enregistrement par rendu (pas par segment).
      const assets = [];
      const sumFor = (relPrefix) => {
        const items = uploaded.filter((u) => u.rel.startsWith(relPrefix));
        return {
          size: items.reduce((a, u) => a + u.size, 0), count: items.length,
          checksum: crypto.createHash('sha256').update(items.map((u) => `${u.rel}:${u.sha256}`).sort().join('\n')).digest('hex'),
        };
      };
      for (const s of videoStreams) {
        const rel = `hls/${path.basename(s.dir)}/`;
        const sum = sumFor(rel);
        assets.push({ storage_bucket: bucketKind, storage_key: `${prefix}/${rel}index.m3u8`, asset_type: 'hls_video', resolution: s.rendition.shortSide, width: s.rendition.width, codec: s.codec, bitrate: s.verified.averageBitrate, file_size: sum.size, object_count: sum.count, checksum: sum.checksum, metadata: { label: s.rendition.label, key: s.rendition.key, height: s.rendition.height, peak_bitrate: s.verified.peakBitrate, crf: s.params.crf, fps: s.params.fps, segments: s.verified.segmentCount } });
      }
      for (const s of audioStreams) {
        const rel = `hls/${path.basename(s.dir)}/`;
        const sum = sumFor(rel);
        assets.push({ storage_bucket: bucketKind, storage_key: `${prefix}/${rel}index.m3u8`, asset_type: 'hls_audio', codec: 'aac', bitrate: s.verified.averageBitrate, file_size: sum.size, object_count: sum.count, checksum: sum.checksum, metadata: { language: s.track.language, title: s.track.title } });
      }
      for (const [codec, name] of Object.entries(variants)) {
        const u = uploaded.find((x) => x.rel === `hls/${name}`);
        assets.push({ storage_bucket: bucketKind, storage_key: `${prefix}/hls/${name}`, asset_type: 'hls_master', codec, file_size: u.size, object_count: 1, checksum: u.sha256 });
      }
      const sbFiles = uploaded.filter((u) => u.rel.startsWith('storyboard/')).sort((a, b) => a.rel.localeCompare(b.rel));
      if (sbFiles.length) {
        const sum = sumFor('storyboard/');
        assets.push({ storage_bucket: bucketKind, storage_key: `${prefix}/storyboard/`, asset_type: 'storyboard', file_size: sum.size, object_count: sum.count, checksum: sum.checksum });
      }
      const qualities = [];
      for (const r of renditions) {
        const vs = videoStreams.filter((s) => s.rendition.key === r.key);
        qualities.push({ key: r.key, label: r.label, height: r.height, width: r.width, short_side: r.shortSide, codecs: vs.map((s) => s.codec) });
      }

      setStage(ctx, 'finalize', 0.97);
      await rpc('finalize_video_processing', {
        p_video: video.id,
        p_data: {
          assets,
          duration: Math.round(info.duration * 100) / 100,
          source_width: info.video.displayWidth,
          source_height: info.video.displayHeight,
          source_info: {
            container: info.container, video_codec: info.video.codec, fps: info.video.fps, bitrate: info.bitrate, hdr: info.video.hdr,
            audio_tracks: info.audio.length, subtitle_tracks: info.subtitles.length, size: info.size, complexity,
          },
          available_qualities: qualities,
          playback_variants: Object.fromEntries(Object.entries(variants).map(([c, n]) => [c, `${prefix}/hls/${n}`])),
          playback_manifest_path: `${prefix}/hls/${variants.h264}`,
          storage_bucket: bucketKind,
          storage_prefix: `${prefix}/`,
          storyboard: sbFiles.length ? { ...sbPlan, sheets: sbFiles.map((f) => `${prefix}/${f.rel}`) } : null,
          thumbnail_candidates: candidates,
        },
      });
      await saveCheckpoint(ctx, { finalized: true });

      // L'original n'est supprimé qu'une fois tout validé et enregistré.
      setStage(ctx, 'cleanup-source', 0.98);
      await r2.deleteObject('private', session.storage_key);
      if (await r2.headObject('private', session.storage_key)) throw new Error('La suppression de l’original n’a pas été confirmée');
      await saveCheckpoint(ctx, { source_deleted: true });

      setStage(ctx, 'moderation', 0.99);
      const mod = await moderateVideo(video.id, frames);
      await saveCheckpoint(ctx, { moderated: mod.status });
    } finally {
      await fsp.rm(work, { recursive: true, force: true });
    }
  } else if (!cp.source_deleted && session) {
    await r2.deleteObject('private', session.storage_key);
    await saveCheckpoint(ctx, { source_deleted: true });
  }
  if (cp.finalized && !cp.moderated) {
    const mod = await moderateVideo(video.id, []);
    await saveCheckpoint(ctx, { moderated: mod.status });
  }

  // Changement de visibilité pendant le traitement : relocalisation vers le bon bucket.
  const { data: fresh } = await db.from('videos').select('visibility, storage_bucket').eq('id', video.id).single();
  if ((fresh.visibility === 'private') !== (fresh.storage_bucket === 'private')) {
    await rpc('enqueue_job', { p_type: 'relocate', p_video: video.id, p_priority: 3 });
  }
  const status = await rpc('try_publish_video', { p_video: video.id });
  jlog.info('video processed', { publication: status });
}

/* ------------------------------------------------------------------ */
/* Changement de bucket (public ↔ privé)                                */
/* ------------------------------------------------------------------ */
async function handleRelocate(ctx, jlog) {
  const { job } = ctx;
  const { data: v } = await db.from('videos').select('*').eq('id', job.video_id).maybeSingle();
  if (!v || v.deleted_at || !v.storage_prefix) return;
  const target = v.visibility === 'private' ? 'private' : 'public';
  const thumbTarget = v.visibility === 'private' ? 'private-media' : settings.supabase.buckets.thumbnails;

  if (v.storage_bucket !== target) {
    setStage(ctx, 'copy', 0.1);
    const token = ctx.checkpoint.token || crypto.randomBytes(8).toString('hex');
    if (!ctx.checkpoint.token) await saveCheckpoint(ctx, { token });
    const oldPrefix = v.storage_prefix;
    const newPrefix = `videos/${v.id}/${token}/`;
    const copied = await r2.copyPrefix(v.storage_bucket, oldPrefix, target, newPrefix, { onProgress: (p) => { ctx.progress = 0.1 + 0.7 * p; } });
    const missing = await r2.verifyObjects(target, copied);
    if (missing.length) throw new Error(`Copie incomplète (${missing.length} objets)`);
    const swap = (k) => (k && k.startsWith(oldPrefix) ? newPrefix + k.slice(oldPrefix.length) : k);
    setStage(ctx, 'switch', 0.85);
    const { data: assets } = await db.from('video_assets').select('id, storage_key').eq('video_id', v.id);
    for (const a of assets || []) await db.from('video_assets').update({ storage_bucket: target, storage_key: swap(a.storage_key) }).eq('id', a.id);
    const { data: subs } = await db.from('video_subtitles').select('id, storage_key').eq('video_id', v.id);
    for (const s of subs || []) await db.from('video_subtitles').update({ storage_key: swap(s.storage_key) }).eq('id', s.id);
    await db.from('videos').update({
      storage_bucket: target, storage_prefix: newPrefix,
      playback_manifest_path: swap(v.playback_manifest_path),
      playback_variants: Object.fromEntries(Object.entries(v.playback_variants || {}).map(([c, p]) => [c, swap(p)])),
      storyboard: v.storyboard ? { ...v.storyboard, sheets: (v.storyboard.sheets || []).map(swap) } : v.storyboard,
    }).eq('id', v.id);
    setStage(ctx, 'delete-old', 0.9);
    const oldUrls = v.storage_bucket === 'public' && r2.hasPublicDelivery() ? copied.map((c) => r2.publicObjectUrl(oldPrefix + c.key.slice(newPrefix.length))) : [];
    await r2.deletePrefix(v.storage_bucket, oldPrefix);
    if (oldUrls.length) await r2.purgeCdnUrls(oldUrls);
  }
  // Miniatures : bucket public ou privé selon la visibilité.
  setStage(ctx, 'thumbnails', 0.95);
  const moveBoth = async (p) => {
    if (!p) return p;
    const moved = await moveStoredPath(p, thumbTarget);
    await moveStoredPath(p.replace(/\.webp$/, '-sm.webp'), thumbTarget).catch(() => null);
    return moved;
  };
  const thumbnail = await moveBoth(v.thumbnail_path);
  const candidates = [];
  for (const c of v.thumbnail_candidates || []) candidates.push(c === v.thumbnail_path ? thumbnail : await moveBoth(c).catch(() => c));
  await db.from('videos').update({ thumbnail_path: thumbnail, thumbnail_candidates: candidates }).eq('id', v.id);
  jlog.info('relocated', { to: target });
}

/* ------------------------------------------------------------------ */
/* Suppressions                                                         */
/* ------------------------------------------------------------------ */
export async function purgeVideoResources(videoId) {
  // 1. Médias R2 (toutes générations de préfixes, dans les deux buckets).
  await r2.deletePrefix('public', `videos/${videoId}/`);
  await r2.deletePrefix('private', `videos/${videoId}/`);
  // 2. Sources et uploads inachevés.
  const { data: sessions } = await db.from('upload_sessions').select('id, storage_key, r2_upload_id, status').eq('video_id', videoId);
  for (const s of sessions || []) {
    if (['active', 'completing'].includes(s.status)) await r2.abortMultipart(s.storage_key, s.r2_upload_id);
    await r2.deleteObject('private', s.storage_key);
  }
  // 3. Images (Supabase Storage).
  await removeStoragePrefix(settings.supabase.buckets.thumbnails, videoId).catch(() => 0);
  await removeStoragePrefix('private-media', videoId).catch(() => 0);
  // 4. Vérification : plus aucun objet ne doit subsister avant suppression des références.
  for await (const _ of r2.listPrefix('public', `videos/${videoId}/`)) throw new Error('Objets publics résiduels après suppression');
  for await (const _ of r2.listPrefix('private', `videos/${videoId}/`)) throw new Error('Objets privés résiduels après suppression');
}

async function handleDeleteVideo(ctx, jlog) {
  const { job } = ctx;
  const { data: v } = await db.from('videos').select('id, deleted_at').eq('id', job.video_id).maybeSingle();
  if (!v) return; // déjà supprimée (idempotent)
  if (!v.deleted_at) { jlog.warn('delete job on non-deleted video, skipped'); return; }
  setStage(ctx, 'purge', 0.2);
  await purgeVideoResources(v.id);
  setStage(ctx, 'rows', 0.9);
  // Le travail courant référence la vidéo (cascade) : on le termine avant de supprimer la ligne.
  await db.from('processing_jobs').update({ status: 'done', progress: 1, completed_at: new Date().toISOString(), locked_by: null }).eq('id', job.id);
  const res = await db.from('videos').delete().eq('id', v.id);
  if (res.error) throw new Error(res.error.message);
}

async function handleDeleteAccount(ctx, jlog) {
  const userId = ctx.job.user_id;
  const { data: profile } = await db.from('profiles').select('id, avatar_path, banner_path').eq('id', userId).maybeSingle();
  if (!profile) return;
  setStage(ctx, 'videos', 0.1);
  const { data: videos } = await db.from('videos').select('id').eq('owner_id', userId);
  let i = 0;
  for (const v of videos || []) {
    await db.from('videos').update({ deleted_at: new Date().toISOString() }).eq('id', v.id).is('deleted_at', null);
    await purgeVideoResources(v.id);
    i += 1; ctx.progress = 0.1 + 0.6 * (i / videos.length);
  }
  setStage(ctx, 'images', 0.75);
  await removeStoragePrefix(settings.supabase.buckets.avatars, userId).catch(() => 0);
  await removeStoragePrefix(settings.supabase.buckets.banners, userId).catch(() => 0);
  const { data: channels } = await db.from('channels').select('id').eq('owner_id', userId);
  for (const c of channels || []) {
    await removeStoragePrefix(settings.supabase.buckets.avatars, `channels/${c.id}`).catch(() => 0);
    await removeStoragePrefix(settings.supabase.buckets.banners, `channels/${c.id}`).catch(() => 0);
  }
  setStage(ctx, 'comments', 0.85);
  // Commentaires sur les vidéos d'autrui : contenu effacé ; la ligne n'est conservée que si des réponses en dépendent.
  await db.from('comments').update({ content: '', status: 'deleted' }).eq('author_id', userId).gt('reply_count', 0);
  await db.from('comments').delete().eq('author_id', userId).eq('reply_count', 0);
  setStage(ctx, 'auth', 0.95);
  await db.from('processing_jobs').update({ status: 'done', progress: 1, completed_at: new Date().toISOString(), locked_by: null }).eq('id', ctx.job.id);
  const { error } = await db.auth.admin.deleteUser(userId);
  if (error && !/not.?found/i.test(error.message)) throw new Error(error.message);
  jlog.info('account deleted');
}

async function handleModerateVideo(ctx) {
  const { data: v } = await db.from('videos').select('id, title, description, tags_text, owner_id, moderation_status').eq('id', ctx.job.video_id).maybeSingle();
  if (!v) return;
  // Re-contrôle après modification des métadonnées d'une vidéo publiée.
  const local = analyzeTextLocal(`${v.title}\n${v.description}\n${v.tags_text}`, { kind: 'video', linksAllowed: 8 });
  if (local.score >= settings.moderation.thresholds.review) await moderateVideo(v.id, []);
}

const HANDLERS = {
  process: handleProcess,
  relocate: handleRelocate,
  delete_video: handleDeleteVideo,
  delete_account: handleDeleteAccount,
  moderate_video: handleModerateVideo,
};
