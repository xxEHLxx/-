/** Libellés et pastilles d'état partagés par les pages du studio. */
import { h, icon } from '/assets/js/dom.js';

export const VIS_LABEL = { public: ['globe', 'Publique'], unlisted: ['link', 'Non répertoriée'], private: ['lock', 'Privée'] };

export function statusBadge(v) {
  const stage = v.job?.stage ? ` (${v.job.stage}${v.job.progress ? ` · ${Math.round(v.job.progress)} %` : ''})` : '';
  if (v.processingStatus === 'uploading') return h('span', h('span.status-dot.warn'), 'Envoi en cours');
  if (v.processingStatus === 'queued') return h('span', h('span.status-dot.warn'), 'En file d’attente');
  if (v.processingStatus === 'processing') return h('span', h('span.status-dot.warn'), `Traitement${stage}`);
  if (v.processingStatus === 'failed') return h('span', { title: v.processingError || '' }, h('span.status-dot.err'), 'Échec du traitement');
  if (v.publicationStatus === 'blocked' || ['hidden', 'removed'].includes(v.moderationStatus)) return h('span', { title: v.moderationReason || '' }, h('span.status-dot.err'), 'Bloquée par la modération');
  if (v.moderationStatus === 'limited') return h('span', { title: v.moderationReason || '' }, h('span.status-dot.warn'), 'Diffusion limitée');
  if (v.publicationStatus === 'published') return h('span', h('span.status-dot.ok'), 'Publiée');
  if (v.publicationStatus === 'pending' || v.publishRequested) return h('span', h('span.status-dot.warn'), 'Publication en attente');
  return h('span', h('span.status-dot'), 'Brouillon');
}

export function visBadge(vis) {
  const [ic, label] = VIS_LABEL[vis] || VIS_LABEL.private;
  return h('span.nowrap', icon(ic, 'i-sm'), ` ${label}`);
}
