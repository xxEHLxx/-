/**
 * Bouton d'abonnement avec cloche (notifications des nouvelles vidéos de la chaîne).
 */
import { h, icon, fmtSubs } from '/assets/js/dom.js';
import { post, del, patch } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { toast, toastError, confirmDialog } from '/assets/js/ui.js';
import { requireLogin } from '/components/video-card.js';

export function subscribeButton({ channelId, ownerId, subscribed, notifications, onCount }) {
  const wrap = h('div.row', { style: { gap: '6px' } });
  if (state.user?.id === ownerId) return wrap;
  let isSub = Boolean(subscribed);
  let notif = notifications !== false;
  const btn = h('button.btn', { type: 'button' });
  const bell = h('button.icon-btn', { type: 'button' });

  function paint() {
    btn.className = isSub ? 'btn subscribed' : 'btn btn-primary';
    btn.textContent = isSub ? 'Abonné' : 'S’abonner';
    btn.setAttribute('aria-pressed', String(isSub));
    bell.hidden = !isSub;
    bell.replaceChildren(icon(notif ? 'bell' : 'bell-off'));
    bell.setAttribute('aria-label', notif ? 'Désactiver les notifications de cette chaîne' : 'Activer les notifications de cette chaîne');
    bell.setAttribute('aria-pressed', String(notif));
  }
  btn.addEventListener('click', () => requireLogin(async () => {
    btn.disabled = true;
    try {
      if (isSub) {
        const ok = await confirmDialog({ title: 'Se désabonner ?', message: 'Les nouvelles vidéos de cette chaîne n’apparaîtront plus dans votre fil d’abonnements.', confirmLabel: 'Se désabonner' });
        if (!ok) return;
        const r = await del(`/api/channels/${channelId}/subscribe`);
        isSub = false;
        onCount?.(r.subscribers);
      } else {
        const r = await post(`/api/channels/${channelId}/subscribe`);
        isSub = true; notif = true;
        onCount?.(r.subscribers);
        toast('Abonnement ajouté');
      }
      paint();
    } catch (err) { toastError(err); } finally { btn.disabled = false; }
  }));
  bell.addEventListener('click', async () => {
    try {
      const r = await patch(`/api/channels/${channelId}/subscribe`, { notifications: !notif });
      notif = r.notifications;
      paint();
      toast(notif ? 'Vous serez notifié des nouvelles vidéos' : 'Notifications désactivées pour cette chaîne');
    } catch (err) { toastError(err); }
  });
  paint();
  wrap.append(btn, bell);
  return wrap;
}

export const subsLabel = fmtSubs;
