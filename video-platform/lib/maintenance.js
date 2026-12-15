/**
 * Supervision et maintenance automatisées : tâches bloquées, uploads expirés,
 * objets orphelins, réconciliation Supabase ↔ R2, rafraîchissement de la découverte,
 * métriques de capacité et de coûts, rétention, santé et alertes.
 */
import os from 'node:os';
import settings from '../settings.js';
import { db, rpc } from './supabase.js';
import * as r2 from './r2.js';
import { log } from './log.js';
import { processReport, reviewAppeal, reviewPendingComment, aiEnabled } from './moderation.js';
import { systemLoad, freeDiskBytes } from './media.js';

const MT = settings.maintenance;
const timers = [];
const lastRun = {};
const health = { db: null, r2: null, checkedAt: null };

/* ------------------------------------------------------------------ */
/* Alertes                                                              */
/* ------------------------------------------------------------------ */
export async function raiseAlert(level, code, message, details = {}) {
  const { data: open } = await db.from('system_alerts').select('id').eq('code', code).is('resolved_at', null).limit(1);
  if (open?.length) return;
  await db.from('system_alerts').insert({ level, code, message, details });
  log[level === 'critical' ? 'error' : 'warn']('alert', { code, message });
  if (MT.alertWebhookUrl) {
    await fetch(MT.alertWebhookUrl, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `[${settings.brand.name}] ${level.toUpperCase()} ${code}: ${message}`, level, code, message, details }),
    }).catch((err) => log.warn('alert webhook failed', { error: err }));
  }
}

async function resolveAlert(code) {
  await db.from('system_alerts').update({ resolved_at: new Date().toISOString() }).eq('code', code).is('resolved_at', null);
}

/* ------------------------------------------------------------------ */
/* Tâches                                                               */
/* ------------------------------------------------------------------ */
export async function requeueStalledJobs() {
  const n = await rpc('requeue_stalled_jobs', { p_retry_base_seconds: settings.worker.retryBaseSeconds });
  if (n) log.warn('stalled jobs requeued', { count: n });
  const { count } = await db.from('processing_jobs').select('id', { count: 'exact', head: true })
    .eq('status', 'queued').lt('created_at', new Date(Date.now() - 6 * 3600_000).toISOString());
  if ((count || 0) > 0) await raiseAlert('warning', 'queue_backlog', `${count} traitement(s) en attente depuis plus de 6 h`);
  else await resolveAlert('queue_backlog');
  return n;
}

export async function cleanupExpiredUploads() {
  const now = new Date().toISOString();
  const { data: expired } = await db.from('upload_sessions').select('id, storage_key, r2_upload_id, video_id')
    .in('status', ['active', 'completing']).lt('expires_at', now).limit(200);
  for (const s of expired || []) {
    await r2.abortMultipart(s.storage_key, s.r2_upload_id);
    await db.from('upload_sessions').update({ status: 'expired' }).eq('id', s.id);
    // La vidéo brouillon n'a jamais reçu de fichier : elle est supprimée.
    await db.from('videos').delete().eq('id', s.video_id).eq('processing_status', 'uploading');
  }
  // Uploads multipart présents dans R2 sans session valide (ou trop anciens).
  const ttlMs = settings.upload.sessionTtlHours * 3600_000;
  const multiparts = await r2.listMultipartUploads('uploads/');
  let aborted = 0;
  for (const m of multiparts) {
    const sessionId = m.key.split('/')[1];
    const { data: s } = await db.from('upload_sessions').select('status').eq('id', sessionId).maybeSingle();
    const tooOld = m.initiated && Date.now() - new Date(m.initiated).getTime() > ttlMs + 3600_000;
    if (!s || !['active', 'completing'].includes(s.status) || tooOld) {
      await r2.abortMultipart(m.key, m.uploadId);
      aborted += 1;
    }
  }
  // Originaux dont la vidéo n'existe plus, ou en échec depuis plus de 30 jours.
  const cutoff = new Date(Date.now() - 30 * 86400_000).toISOString();
  const { data: stale } = await db.from('upload_sessions').select('id, storage_key, video_id, videos(processing_status, updated_at)')
    .eq('status', 'completed').lt('completed_at', cutoff).limit(200);
  for (const s of stale || []) {
    if (!s.videos || (s.videos.processing_status === 'failed' && s.videos.updated_at < cutoff) || s.videos.processing_status === 'ready') {
      await r2.deleteObject('private', s.storage_key);
    }
  }
  return { expired: expired?.length || 0, aborted };
}

/**
 * Réconciliation : compare les préfixes vidéo présents dans R2 avec les références Supabase.
 * Un préfixe sans référence est noté, puis supprimé après le délai de grâce.
 */
export async function reconcileStorage() {
  const graceMs = MT.orphanGraceHours * 3600_000;
  let deleted = 0; let found = 0;
  for (const bucket of ['public', 'private']) {
    const ids = [];
    for await (const p of r2.listPrefix(bucket, 'videos/', { delimiter: '/' })) if (p.prefix) ids.push(p.prefix);
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const videoIds = chunk.map((p) => p.split('/')[1]).filter((x) => /^[0-9a-f-]{36}$/.test(x));
      const { data: rows } = await db.from('videos').select('id, storage_bucket, storage_prefix, processing_status').in('id', videoIds);
      const byId = new Map((rows || []).map((r) => [r.id, r]));
      const { data: activeJobs } = await db.from('processing_jobs').select('video_id').in('video_id', videoIds).in('status', ['queued', 'running']);
      const busy = new Set((activeJobs || []).map((j) => j.video_id));
      for (const vid of videoIds) {
        if (busy.has(vid)) continue;
        const row = byId.get(vid);
        const candidates = [];
        if (!row) candidates.push(`videos/${vid}/`);
        else {
          for await (const t of r2.listPrefix(bucket, `videos/${vid}/`, { delimiter: '/' })) {
            if (t.prefix && !(row.storage_bucket === bucket && row.storage_prefix === t.prefix)) candidates.push(t.prefix);
          }
        }
        for (const prefix of candidates) {
          found += 1;
          const { data: o } = await db.from('storage_orphans').upsert({ bucket, prefix }, { onConflict: 'bucket,prefix', ignoreDuplicates: true }).select('first_seen_at').maybeSingle();
          const first = o?.first_seen_at ? new Date(o.first_seen_at) : (await db.from('storage_orphans').select('first_seen_at').eq('bucket', bucket).eq('prefix', prefix).single()).data?.first_seen_at;
          if (first && Date.now() - new Date(first).getTime() > graceMs) {
            await r2.deletePrefix(bucket, prefix);
            await db.from('storage_orphans').delete().eq('bucket', bucket).eq('prefix', prefix);
            deleted += 1;
          }
        }
      }
    }
  }
  // Références Supabase pointant vers des objets absents : vidéos « prêtes » sans manifeste.
  const { data: ready } = await db.from('videos').select('id, storage_bucket, playback_manifest_path').eq('processing_status', 'ready').is('deleted_at', null)
    .order('updated_at', { ascending: false }).limit(200);
  let broken = 0;
  for (const v of ready || []) {
    if (v.playback_manifest_path && !(await r2.headObject(v.storage_bucket, v.playback_manifest_path))) {
      broken += 1;
      await raiseAlert('critical', `missing_media_${v.id}`, `Manifeste absent dans R2 pour la vidéo ${v.id}`, { video_id: v.id });
    }
  }
  log.info('storage reconciled', { orphanPrefixes: found, deleted, broken });
  return { found, deleted, broken };
}

export async function refreshDiscovery(what) {
  await rpc('refresh_discovery', { p_what: what });
}

export async function collectMetrics() {
  const usage = await rpc('storage_usage_summary');
  const P = settings.r2.pricing;
  const gb = usage.total_bytes / 1e9;
  const elapsedDays = Math.max(1, (Date.now() - r2.opCounters.since) / 86400_000);
  const monthlyA = (r2.opCounters.classA / elapsedDays) * 30 / 1e6;
  const monthlyB = (r2.opCounters.classB / elapsedDays) * 30 / 1e6;
  const cost = {
    storage: Math.max(0, gb - P.freeStorageGb) * P.storagePerGbMonth,
    classA: Math.max(0, monthlyA - P.freeClassAMillion) * P.classAPerMillion,
    classB: Math.max(0, monthlyB - P.freeClassBMillion) * P.classBPerMillion,
    egress: 0, // R2 ne facture pas le trafic sortant
  };
  cost.total = Math.round((cost.storage + cost.classA + cost.classB) * 100) / 100;
  const load = systemLoad();
  const metrics = {
    storage: usage,
    r2_ops: { ...r2.opCounters },
    estimated_monthly_cost_usd: cost,
    system: { load_per_cpu: Math.round(load.loadPerCpu * 100) / 100, free_memory: load.freeMemory, rss: process.memoryUsage().rss, free_work_disk: await freeDiskBytes(settings.ffmpeg.workDir).catch(() => null), uptime: process.uptime(), host: os.hostname() },
  };
  await db.from('system_metrics').insert({ metric: 'snapshot', value: metrics });
  const budget = settings.r2.storageBudgetGb;
  if (budget > 0) {
    if (gb > budget * 0.9) await raiseAlert('warning', 'storage_budget', `Stockage R2 à ${Math.round((gb / budget) * 100)} % du budget (${gb.toFixed(1)} / ${budget} Go)`);
    else await resolveAlert('storage_budget');
  }
  if (metrics.system.free_work_disk !== null && metrics.system.free_work_disk < settings.ffmpeg.diskReserveBytes) {
    await raiseAlert('critical', 'work_disk_low', 'Espace disque de travail presque épuisé');
  } else await resolveAlert('work_disk_low');
  return metrics;
}

export async function checkHealth() {
  const t0 = Date.now();
  const dbRes = await db.from('categories').select('id', { head: true, count: 'exact' });
  health.db = dbRes.error ? { ok: false, error: dbRes.error.message } : { ok: true, ms: Date.now() - t0 };
  try { health.r2 = { ok: true, ms: await r2.healthCheck() }; } catch (err) { health.r2 = { ok: false, error: err.name || err.message }; }
  health.checkedAt = new Date().toISOString();
  if (!health.db.ok) await raiseAlert('critical', 'db_unreachable', `Supabase injoignable : ${health.db.error}`).catch(() => {});
  else await resolveAlert('db_unreachable').catch(() => {});
  if (!health.r2.ok) await raiseAlert('critical', 'r2_unreachable', `R2 injoignable : ${health.r2.error}`);
  else await resolveAlert('r2_unreachable');
  return health;
}
export const lastHealth = () => ({ ...health });

export async function applyRetention() {
  return rpc('apply_retention', { p_notifications_days: settings.notifications.retentionDays, p_search_days: MT.searchHistoryRetentionDays, p_metrics_days: 90 });
}

/** Signalements, recours et commentaires en attente (filet de sécurité si le traitement immédiat a échoué). */
export async function sweepModeration() {
  const old = new Date(Date.now() - 60_000).toISOString();
  const { data: reports } = await db.from('reports').select('id').in('processing_status', ['pending', 'processing']).lt('created_at', old).limit(50);
  for (const r of reports || []) await processReport(r.id).catch((err) => log.warn('report sweep failed', { error: err }));
  const { data: appeals } = await db.from('appeals').select('id').in('status', ['pending', 'reviewing']).lt('created_at', old).limit(20);
  for (const a of appeals || []) await reviewAppeal(a.id).catch((err) => log.warn('appeal sweep failed', { error: err }));
  const { data: comments } = await db.from('comments').select('id').eq('status', 'pending').lt('created_at', new Date(Date.now() - 5 * 60_000).toISOString()).limit(50);
  for (const c of comments || []) {
    if (aiEnabled()) await reviewPendingComment(c.id).catch(() => {});
    else await db.from('comments').update({ status: 'visible' }).eq('id', c.id).eq('status', 'pending');
  }
}

/* ------------------------------------------------------------------ */
/* Planification                                                        */
/* ------------------------------------------------------------------ */
function every(name, ms, fn) {
  const runTask = async () => {
    const t0 = Date.now();
    try { await fn(); lastRun[name] = { at: new Date().toISOString(), ok: true, ms: Date.now() - t0 }; }
    catch (err) { lastRun[name] = { at: new Date().toISOString(), ok: false, error: err.message }; log.error(`maintenance ${name} failed`, { error: err }); }
  };
  // Démarrage décalé pour éviter que toutes les tâches tournent en même temps.
  const first = setTimeout(runTask, 5_000 + Math.random() * Math.min(ms, 60_000));
  const t = setInterval(runTask, ms);
  first.unref?.(); t.unref?.();
  timers.push(first, t);
}

export function startMaintenance() {
  if (!MT.enabled) return;
  const I = MT.intervals;
  every('health', I.healthMs, checkHealth);
  every('stalled_jobs', I.stalledJobsMs, requeueStalledJobs);
  every('moderation_sweep', I.stalledJobsMs, sweepModeration);
  every('expired_uploads', I.expiredUploadsMs, cleanupExpiredUploads);
  every('trending', I.trendingRefreshMs, () => refreshDiscovery('trending'));
  every('lexicon', I.lexiconRefreshMs, () => refreshDiscovery('lexicon'));
  every('metrics', I.metricsMs, collectMetrics);
  every('reconcile', I.orphanReconcileMs, reconcileStorage);
  every('retention', I.retentionMs, applyRetention);
  log.info('maintenance scheduled');
}

export function stopMaintenance() { for (const t of timers) { clearTimeout(t); clearInterval(t); } }
export const maintenanceState = () => ({ ...lastRun });
