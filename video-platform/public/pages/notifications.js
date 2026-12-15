import { h, icon, clear } from '/assets/js/dom.js';
import { get, post, del } from '/assets/js/api.js';
import { state, setUnread } from '/assets/js/state.js';
import { toastError } from '/assets/js/ui.js';
import { notificationItem } from '/components/notifications-menu.js';
import { pageHead, emptyState } from './_common.js';

export default async function notifications({ query }) {
  const unreadOnly = query.get('filter') === 'unread';
  const list = h('div', { role: 'list', style: { maxWidth: '760px' } });
  const more = h('button.btn.btn-outline', { type: 'button', hidden: true }, 'Charger plus');
  let offset = 0;
  async function load() {
    more.disabled = true;
    try {
      const r = await get(`/api/notifications?offset=${offset}&limit=30${unreadOnly ? '&unread=1' : ''}`);
      for (const n of r.notifications) {
        const item = notificationItem(n, {
          onRead: () => setUnread(Math.max(0, state.unread - 1)),
          onDelete: async () => {
            try { await del(`/api/notifications/${n.id}`); item.remove(); if (!n.readAt) setUnread(Math.max(0, state.unread - 1)); } catch (err) { toastError(err); }
          },
        });
        list.append(item);
      }
      offset += r.notifications.length;
      more.hidden = !r.hasMore;
      if (!offset) list.append(emptyState({ icon: 'bell', title: unreadOnly ? 'Tout est lu' : 'Aucune notification', text: 'Nouvelles vidéos de vos abonnements, réponses, réactions et décisions de modération apparaîtront ici.' }));
    } catch (err) { toastError(err); } finally { more.disabled = false; }
  }
  more.addEventListener('click', load);
  const markAll = h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: async () => {
    try { await post('/api/notifications/read', { all: true }); setUnread(0); list.querySelectorAll('.unread').forEach((x) => x.classList.remove('unread')); } catch (err) { toastError(err); }
  } }, icon('check', 'i-sm'), 'Tout marquer comme lu');
  const node = h('div',
    pageHead('Notifications', h('div.row-wrap', markAll, h('a.btn.btn-ghost.btn-sm', { href: '/settings/notifications' }, icon('settings', 'i-sm'), 'Préférences'))),
    h('div.chips', { style: { marginBottom: '16px' } },
      h(`a.chip${unreadOnly ? '' : '.active'}`, { href: '/notifications' }, 'Toutes'),
      h(`a.chip${unreadOnly ? '.active' : ''}`, { href: '/notifications?filter=unread' }, 'Non lues')),
    list, h('div.load-more', more));
  await load();
  return { title: 'Notifications', node };
}
