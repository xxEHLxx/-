/**
 * Centre de notifications (menu de l'en-tête) et rendu d'une notification.
 */
import { h, icon, fmtAgo, avatarEl, clear } from '/assets/js/dom.js';
import { get, post, del } from '/assets/js/api.js';
import { setUnread, state } from '/assets/js/state.js';
import { showMenu, closeMenu, toastError } from '/assets/js/ui.js';
import { navigate } from '/assets/js/router.js';

const TYPE_ICON = { new_video: 'film', comment_reply: 'reply', new_comment: 'reply', reaction: 'like', new_subscriber: 'user', appeal: 'shield', account: 'info' };

export function notificationItem(n, { onRead, onDelete } = {}) {
  const open = async () => {
    if (!n.readAt) { onRead?.(n); post('/api/notifications/read', { ids: [n.id] }).catch(() => {}); }
    closeMenu();
    if (n.link?.startsWith('/')) navigate(n.link);
  };
  return h(`div.notif${n.readAt ? '' : '.unread'}`, { role: 'listitem' },
    n.actor ? avatarEl(n.actor.avatar, n.actor.displayName, 'avatar-sm') : h('span.avatar.avatar-sm', icon(TYPE_ICON[n.type] || 'bell', 'i-sm')),
    h('button.grow', { type: 'button', style: { background: 'none', border: 0, padding: 0, textAlign: 'left' }, onclick: open },
      h('div.notif-title', n.title),
      n.content ? h('div.notif-body.clamp-2', n.content) : null,
      h('div.notif-time', fmtAgo(n.createdAt))),
    onDelete ? h('button.icon-btn', { type: 'button', 'aria-label': 'Supprimer la notification', onclick: () => onDelete(n) }, icon('close', 'i-sm')) : null);
}

export async function notificationsMenu(anchor) {
  const list = h('div', { role: 'list' }, h('div.loading-block', h('div.spinner')));
  const menu = showMenu(anchor, [
    h('div.menu-head', h('strong.grow', 'Notifications'),
      h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
        try { await post('/api/notifications/read', { all: true }); setUnread(0); list.querySelectorAll('.unread').forEach((x) => x.classList.remove('unread')); } catch (err) { toastError(err); }
      } }, 'Tout marquer comme lu'),
      h('a.icon-btn', { href: '/settings/notifications', 'aria-label': 'Préférences de notification', onclick: () => closeMenu() }, icon('settings', 'i-sm'))),
    'sep', list,
    'sep', { label: 'Voir toutes les notifications', icon: 'bell', href: '/notifications' },
  ], { className: 'notif-panel' });
  if (!menu) return;
  try {
    const { notifications } = await get('/api/notifications?limit=12');
    clear(list);
    if (!notifications.length) list.append(h('div.empty', { style: { padding: '28px 12px' } }, h('p', 'Aucune notification pour le moment.')));
    for (const n of notifications) {
      list.append(notificationItem(n, { onRead: () => setUnread(Math.max(0, state.unread - 1)) }));
    }
  } catch (err) {
    clear(list).append(h('p.muted', { style: { padding: '12px' } }, err.message));
  }
}

export { del as deleteNotification };
