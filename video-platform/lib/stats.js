/**
 * Comptage des vues et du temps de visionnage : dédoublonnage en mémoire,
 * agrégation, écriture groupée toutes les quelques secondes (pas une ligne par lecture).
 */
import settings from '../settings.js';
import { db } from './supabase.js';
import { log } from './log.js';

const P = settings.playback;
const pending = new Map(); // videoId → { views, watch_seconds }
const seen = new Map();    // viewerKey|videoId → timestamp
let timer = null;

export function recordView(viewerKey, videoId) {
  const k = `${viewerKey}|${videoId}`;
  const last = seen.get(k);
  if (last && Date.now() - last < P.viewDedupHours * 3600_000) return false;
  seen.set(k, Date.now());
  const e = pending.get(videoId) || { views: 0, watch_seconds: 0 };
  e.views += 1;
  pending.set(videoId, e);
  return true;
}

export function recordWatchTime(videoId, seconds) {
  if (!(seconds > 0)) return;
  const e = pending.get(videoId) || { views: 0, watch_seconds: 0 };
  e.watch_seconds += Math.min(Math.round(seconds), 600);
  pending.set(videoId, e);
}

export async function flush() {
  if (!pending.size) return;
  const items = [...pending.entries()].map(([video_id, v]) => ({ video_id, ...v }));
  pending.clear();
  const { error } = await db.rpc('increment_video_stats', { p_items: items });
  if (error) {
    log.warn('stats flush failed, re-queued', { error: error.message });
    for (const it of items) {
      const e = pending.get(it.video_id) || { views: 0, watch_seconds: 0 };
      e.views += it.views; e.watch_seconds += it.watch_seconds;
      pending.set(it.video_id, e);
    }
  }
  // Nettoyage du dédoublonnage.
  const cutoff = Date.now() - P.viewDedupHours * 3600_000;
  if (seen.size > 50_000) for (const [k, t] of seen) if (t < cutoff) seen.delete(k);
}

export function startStats() {
  timer = setInterval(() => flush().catch((err) => log.warn('stats flush error', { error: err })), P.statsFlushIntervalMs);
  timer.unref?.();
}

export async function stopStats() {
  clearInterval(timer);
  await flush().catch(() => {});
}
