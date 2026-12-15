import { h, icon, avatarEl, fmtSubs, fmtCount, fmtDate, richText, plural } from '/assets/js/dom.js';
import { get, post, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { showMenu, toast, toastError, confirmDialog } from '/assets/js/ui.js';
import { pagedGrid, videoCard } from '/components/video-card.js';
import { subscribeButton } from '/components/subscribe-button.js';
import { shareDialog } from '/components/share-dialog.js';
import { playlistCard } from './playlists.js';
import { emptyState } from './_common.js';

const SORTS = [['latest', 'Plus récentes'], ['popular', 'Populaires'], ['oldest', 'Plus anciennes']];

export default async function channel({ params, query }) {
  const { channel: c } = await get(`/api/channels/${encodeURIComponent(params.slug)}`);
  const tab = ['videos', 'playlists', 'about'].includes(query.get('tab')) ? query.get('tab') : 'videos';
  const sort = SORTS.some(([k]) => k === query.get('sort')) ? query.get('sort') : 'latest';
  const base = `/c/${encodeURIComponent(c.slug)}`;
  const subsEl = h('span', fmtSubs(c.subscribers));

  const more = h('button.icon-btn', { type: 'button', 'aria-label': 'Plus d’actions' }, icon('more'));
  more.addEventListener('click', () => showMenu(more, [
    { label: 'Partager la chaîne', icon: 'share', onClick: () => shareDialog({ url: `${location.origin}${base}`, title: c.name }) },
    state.user && !c.isOwner ? { label: 'Signaler la chaîne', icon: 'flag', onClick: async () => (await import('/components/report-dialog.js')).reportDialog('channel', c.id) } : null,
    state.user && !c.isOwner ? { label: 'Bloquer ce créateur', icon: 'block', danger: true, onClick: async () => {
      if (!(await confirmDialog({ title: 'Bloquer ce créateur', message: 'Vous ne verrez plus ses commentaires, il ne pourra plus commenter vos vidéos et les abonnements réciproques seront supprimés. Vous pourrez le débloquer dans les paramètres.', confirmLabel: 'Bloquer', danger: true }))) return;
      try { await post(`/api/users/${c.ownerId}/block`); toast('Créateur bloqué.'); navigate('/'); } catch (err) { toastError(err); }
    } } : null,
  ]));

  const head = h('div',
    h('div.channel-banner', c.banner ? h('img', { src: c.banner, alt: '' }) : null),
    h('div.channel-head',
      avatarEl(c.avatar, c.name, 'avatar-xl'),
      h('div.info',
        h('h1', c.name),
        h('div.small.muted.row-wrap', { style: { gap: '4px 12px' } }, h('span', `@${c.slug}`), subsEl, h('span', plural(c.videoCount, 'vidéo', 'vidéos'))),
        c.description ? h('p.small.muted.clamp-2', { style: { marginTop: '6px', maxWidth: '680px' } }, c.description) : null),
      h('div.row-wrap',
        c.isOwner
          ? [h('a.btn.btn-outline', { href: '/settings/channel' }, icon('edit', 'i-sm'), 'Personnaliser'), h('a.btn.btn-primary', { href: '/studio' }, icon('studio', 'i-sm'), 'Gérer les vidéos')]
          : subscribeButton({ channelId: c.id, ownerId: c.ownerId, subscribed: c.subscribed, notifications: c.notifications, onCount: (n) => { subsEl.textContent = fmtSubs(n); } }),
        more)),
    h('nav.tabs', { role: 'tablist' },
      h('a.tab', { href: base, role: 'tab', 'aria-selected': String(tab === 'videos') }, 'Vidéos'),
      h('a.tab', { href: `${base}?tab=playlists`, role: 'tab', 'aria-selected': String(tab === 'playlists') }, 'Playlists'),
      h('a.tab', { href: `${base}?tab=about`, role: 'tab', 'aria-selected': String(tab === 'about') }, 'À propos')));

  const node = h('div', head);
  let grid = null;
  if (tab === 'videos') {
    node.append(h('div.chips', { style: { marginBottom: '20px' } },
      SORTS.map(([k, label]) => h(`a.chip${k === sort ? '.active' : ''}`, { href: k === 'latest' ? base : `${base}?sort=${k}` }, label))));
    grid = pagedGrid({
      fetchPage: (offset, limit) => get(`/api/channels/${encodeURIComponent(c.slug)}/videos${qs({ sort, offset, limit })}`),
      renderItem: (v) => videoCard(v, { showChannel: false }),
      empty: () => emptyState({ icon: 'film', title: 'Aucune vidéo publiée', text: c.isOwner ? 'Envoyez votre première vidéo : elle apparaîtra ici une fois publiée.' : 'Cette chaîne n’a pas encore publié de vidéo.', action: c.isOwner ? h('a.btn.btn-primary', { href: '/upload' }, 'Envoyer une vidéo') : null }),
    });
    node.append(grid);
  } else if (tab === 'playlists') {
    const { playlists } = await get(`/api/channels/${encodeURIComponent(c.slug)}/playlists`);
    node.append(playlists.length ? h('div.video-grid', playlists.map(playlistCard)) : emptyState({ icon: 'playlist', title: 'Aucune playlist publique' }));
  } else {
    node.append(h('div', { style: { display: 'grid', gridTemplateColumns: 'minmax(0, 2fr) minmax(220px, 1fr)', gap: '32px' }, class: 'about-grid' },
      h('div',
        h('h2', { style: { marginBottom: '12px' } }, 'Description'),
        c.description ? h('p.pre-wrap', richText(c.description)) : h('p.muted', 'Aucune description.'),
        c.links?.length ? h('div', { style: { marginTop: '24px' } }, h('h3', { style: { marginBottom: '8px' } }, 'Liens'),
          h('div.links-list', c.links.map((l) => h('a', { href: l.url, target: '_blank', rel: 'noopener noreferrer nofollow ugc' }, icon('external', 'i-sm'), l.title)))) : null),
      h('dl.kv', { style: { alignContent: 'start' } },
        h('dt', 'Créée le'), h('dd', fmtDate(c.createdAt)),
        h('dt', 'Vues totales'), h('dd', fmtCount(c.totalViews)),
        h('dt', 'Abonnés'), h('dd', fmtCount(c.subscribers)),
        c.owner ? [h('dt', 'Profil'), h('dd', h('a.link', { href: `/u/${c.owner.username}` }, `@${c.owner.username}`))] : null)));
  }
  return { title: c.name, node, destroy: () => grid?.destroy() };
}
