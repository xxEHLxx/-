import { h, icon, avatarEl, fmtDate, fmtSubs, richText } from '/assets/js/dom.js';
import { get, post, del } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { toast, toastError, confirmDialog } from '/assets/js/ui.js';
import { channelCard } from '/components/video-card.js';
import { emptyState } from './_common.js';

export default async function profile({ params }) {
  const { profile: p } = await get(`/api/users/${encodeURIComponent(params.username)}`);
  let blocked = p.blocked;
  const blockBtn = h('button.btn.btn-outline.btn-sm', { type: 'button' });
  const paintBlock = () => blockBtn.replaceChildren(icon('block', 'i-sm'), blocked ? 'Débloquer' : 'Bloquer');
  paintBlock();
  blockBtn.addEventListener('click', async () => {
    if (!blocked && !(await confirmDialog({ title: `Bloquer @${p.username}`, message: 'Vous ne verrez plus ses commentaires et cette personne ne pourra plus interagir avec vos contenus.', confirmLabel: 'Bloquer', danger: true }))) return;
    try {
      if (blocked) await del(`/api/users/${p.id}/block`); else await post(`/api/users/${p.id}/block`);
      blocked = !blocked; paintBlock();
      toast(blocked ? 'Utilisateur bloqué.' : 'Utilisateur débloqué.');
    } catch (err) { toastError(err); }
  });
  const reportBtn = h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => (await import('/components/report-dialog.js')).reportDialog('profile', p.id) }, icon('flag', 'i-sm'), 'Signaler');

  const node = h('div',
    h('div.channel-banner', p.banner ? h('img', { src: p.banner, alt: '' }) : null),
    h('div.channel-head',
      avatarEl(p.avatar, p.displayName, 'avatar-xl'),
      h('div.info', h('h1', p.displayName), h('div.small.muted', `@${p.username} · membre depuis ${fmtDate(p.createdAt)}`)),
      h('div.row-wrap',
        p.isSelf ? h('a.btn.btn-outline', { href: '/settings/profile' }, icon('edit', 'i-sm'), 'Modifier le profil') : null,
        !p.isSelf && state.user ? [blockBtn, reportBtn] : null)),
    p.biography ? h('p.pre-wrap', { style: { maxWidth: '760px', marginBottom: '28px' } }, richText(p.biography)) : null,
    p.channel ? h('section.section', h('div.section-head', h('h2', 'Chaîne')),
      h('a.row', { href: `/c/${p.channel.slug}`, style: { gap: '14px' } }, avatarEl(p.channel.avatar, p.channel.name, 'avatar-lg'),
        h('div', h('strong', p.channel.name), h('div.small.muted', fmtSubs(p.channel.subscribers))))) : null,
    h('section.section', h('div.section-head', h('h2', `Abonnements (${p.subscriptionCount})`)),
      p.subscriptions === null
        ? h('p.muted.small', icon('lock', 'i-sm'), ' Cette personne a choisi de garder ses abonnements privés.')
        : p.subscriptions.length ? h('div.channel-grid', p.subscriptions.map(channelCard)) : emptyState({ icon: 'subs', title: 'Aucun abonnement' })));
  return { title: `${p.displayName} (@${p.username})`, node };
}
