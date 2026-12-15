import { h, icon, avatarEl, fmtSubs } from '/assets/js/dom.js';
import { get } from '/assets/js/api.js';
import { pagedGrid } from '/components/video-card.js';
import { subscribeButton } from '/components/subscribe-button.js';
import { pageHead, emptyState } from './_common.js';

export default async function subscriptions({ query }) {
  const tab = query.get('tab') === 'channels' ? 'channels' : 'videos';
  const tabs = h('div.tabs', { role: 'tablist' },
    h('a.tab', { href: '/subscriptions', role: 'tab', 'aria-selected': String(tab === 'videos') }, 'Dernières vidéos'),
    h('a.tab', { href: '/subscriptions?tab=channels', role: 'tab', 'aria-selected': String(tab === 'channels') }, 'Chaînes suivies'));
  const node = h('div', pageHead('Abonnements'), tabs);
  let grid = null;
  if (tab === 'videos') {
    grid = pagedGrid({
      fetchPage: (offset, limit) => get(`/api/feed/subscriptions?offset=${offset}&limit=${limit}`),
      empty: () => emptyState({ icon: 'subs', title: 'Aucune vidéo de vos abonnements', text: 'Abonnez-vous à des chaînes pour retrouver ici leurs nouvelles vidéos.', action: h('a.btn.btn-primary', { href: '/' }, 'Découvrir des vidéos') }),
    });
    node.append(grid);
  } else {
    const { channels } = await get('/api/me/subscriptions');
    if (!channels.length) node.append(emptyState({ icon: 'subs', title: 'Vous ne suivez aucune chaîne', text: 'Le bouton « S’abonner » se trouve sous chaque vidéo et sur chaque chaîne.' }));
    else {
      node.append(h('div.stack', channels.map((c) => h('div.row', { style: { padding: '10px 0', borderBottom: '1px solid var(--line)' } },
        h('a', { href: `/c/${c.slug}` }, avatarEl(c.avatar, c.name, 'avatar-lg')),
        h('div.grow', { style: { minWidth: 0 } }, h('a', { href: `/c/${c.slug}`, style: { fontWeight: 800 } }, c.name), h('div.small.muted', fmtSubs(c.subscribers)), c.description ? h('div.small.faint.clamp-2', c.description) : null),
        subscribeButton({ channelId: c.id, ownerId: c.ownerId, subscribed: true, notifications: c.notifications })))));
    }
  }
  return { title: 'Abonnements', node, destroy: () => grid?.destroy() };
}
