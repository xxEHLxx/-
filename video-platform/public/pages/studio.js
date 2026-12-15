import { h, icon, clear, fmtCount, fmtBytes, fmtDate, fmtDuration } from '/assets/js/dom.js';
import { get, del } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { confirmDialog, toast, toastError, showMenu } from '/assets/js/ui.js';
import { pageHead, emptyState } from './_common.js';
import { statusBadge, visBadge } from './_studio.js';

export default async function studio() {
  const [overview, first] = await Promise.all([get('/api/studio/overview'), get('/api/studio/videos?limit=30')]);
  let videos = first.videos;
  let hasMore = first.hasMore;
  let timer = null;
  const tbody = h('tbody');
  const more = h('button.btn.btn-outline', { type: 'button', hidden: !hasMore }, 'Charger plus');

  function row(v) {
    const menuBtn = h('button.icon-btn', { type: 'button', 'aria-label': `Actions pour « ${v.title} »` }, icon('more'));
    menuBtn.addEventListener('click', () => showMenu(menuBtn, [
      { label: 'Modifier', icon: 'edit', href: `/studio/videos/${v.id}` },
      v.processingStatus === 'ready' ? { label: 'Regarder', icon: 'play', href: `/watch/${v.id}` } : null,
      'sep',
      { label: 'Supprimer définitivement', icon: 'trash', danger: true, onClick: async () => {
        if (!(await confirmDialog({ title: 'Supprimer la vidéo', message: `« ${v.title} » sera supprimée définitivement, avec ses fichiers, commentaires et statistiques. Cette action est irréversible.`, confirmLabel: 'Supprimer', danger: true }))) return;
        try { await del(`/api/videos/${v.id}`); videos = videos.filter((x) => x.id !== v.id); render(); toast('Vidéo supprimée.'); } catch (err) { toastError(err); }
      } },
    ]));
    return h('tr',
      h('td', h('a.title-cell', { href: `/studio/videos/${v.id}` },
        h('span.thumb', v.thumbnail?.small ? h('img', { src: v.thumbnail.small, alt: '', loading: 'lazy' }) : h('span.thumb-empty', icon('film')), v.duration ? h('span.duration', fmtDuration(v.duration)) : null),
        h('span', { style: { minWidth: 0 } }, h('strong.clamp-2', v.title), v.description ? h('span.tiny.faint.clamp-2', v.description) : null))),
      h('td', visBadge(v.visibility)),
      h('td.small', statusBadge(v)),
      h('td.col-opt.small.nowrap', fmtDate(v.publishedAt || v.createdAt)),
      h('td.col-opt.tabular', fmtCount(v.views)),
      h('td.col-opt.tabular', fmtCount(v.comments)),
      h('td.col-opt.tabular', `${fmtCount(v.likes)} / ${fmtCount(v.dislikes)}`),
      h('td', menuBtn));
  }
  function render() {
    clear(tbody).append(...videos.map(row));
    clearTimeout(timer);
    if (videos.some((v) => ['uploading', 'queued', 'processing'].includes(v.processingStatus))) {
      timer = setTimeout(async () => {
        try { const r = await get(`/api/studio/videos?limit=${Math.max(30, videos.length)}`); videos = r.videos; render(); } catch { render(); }
      }, 5000);
    }
  }
  more.addEventListener('click', async () => {
    try { const r = await get(`/api/studio/videos?offset=${videos.length}&limit=30`); videos.push(...r.videos); hasMore = r.hasMore; more.hidden = !hasMore; render(); } catch (err) { toastError(err); }
  });
  render();

  const stat = (k, v) => h('div.stat', h('div.v', v), h('div.k', k));
  const node = h('div',
    pageHead('Studio', h('a.btn.btn-gradient', { href: '/upload' }, icon('upload', 'i-sm'), 'Envoyer'), state.user.channel ? h('a.btn.btn-outline', { href: `/c/${state.user.channel.slug}` }, 'Voir ma chaîne') : null),
    h('div.stat-grid', { style: { marginBottom: '28px' } },
      stat('Vidéos', fmtCount(overview.videos)), stat('Publiées', fmtCount(overview.published)), stat('Vues', fmtCount(overview.views)),
      stat('Abonnés', fmtCount(overview.subscribers)), stat('J’aime', fmtCount(overview.likes)), stat('Commentaires', fmtCount(overview.comments)),
      stat('Stockage utilisé', fmtBytes(overview.storageBytes))),
    videos.length
      ? h('div', { style: { overflowX: 'auto' } }, h('table.table.studio-table',
        h('thead', h('tr', h('th', 'Vidéo'), h('th', 'Visibilité'), h('th', 'État'), h('th.col-opt', 'Date'), h('th.col-opt', 'Vues'), h('th.col-opt', 'Commentaires'), h('th.col-opt', 'J’aime / Je n’aime pas'), h('th', h('span.sr-only', 'Actions')))),
        tbody))
      : emptyState({ icon: 'studio', title: 'Aucune vidéo', text: 'Envoyez votre première vidéo pour la gérer ici.', action: h('a.btn.btn-primary', { href: '/upload' }, 'Envoyer une vidéo') }),
    h('div.load-more', more),
    h('p.small.faint', { style: { marginTop: '12px' } }, 'Aucune monétisation ni publicité : vos vidéos sont diffusées gratuitement, sans interruption.'));
  return { title: 'Studio', node, destroy: () => clearTimeout(timer) };
}
