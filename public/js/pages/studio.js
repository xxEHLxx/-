// Atelier : agents personnalisés de l'utilisateur, publication et partage.
import { h, icon, link, api, busy, toast, toastError, confirmDialog, copy, ago, vocab, stagger, can } from '../core.js';
import { pageHead, avatar, tag, PUB, VIS, empty } from '../ui.js';

export default async function studio(ctx) {
  const data = await api('/api/studio');
  const publish = vocab('feature', 'feature.publish');
  const shareUrl = (a) => `${location.origin}/marketplace/${a.slug}?share=${a.shareToken}`;
  const list = data.agents.length ? stagger(h('div.grid.cards', data.agents.map((a) => h('div.card.agent-card',
    h('div.ac-top', avatar(a.icon), h('div', { style: { flex: '1', 'min-width': '0' } }, link(`/atelier/${a.id}`, { class: 'ac-name', style: { color: 'inherit' } }, a.name), h('div.ac-tag', a.tagline || '')), tag(PUB, a.status)),
    h('p.ac-desc', a.mission || a.description || ''),
    a.moderationNote && ['rejected', 'suspended'].includes(a.status) ? h('div.notice.err', icon('alert'), h('div.small', a.moderationNote)) : null,
    h('div.small.faint', `${VIS[a.visibility]} · version ${a.version} · modifié ${ago(a.updatedAt)}`),
    h('div.ac-foot',
      link(`/atelier/${a.id}`, { class: 'btn sm primary' }, icon('edit', 's'), 'Modifier'),
      link(`/marketplace/${a.slug}${a.visibility === 'shared' && a.shareToken ? `?share=${a.shareToken}` : ''}`, { class: 'btn sm' }, icon('eye', 's'), 'Fiche'),
      a.visibility === 'shared' && a.shareToken ? h('button.btn.sm.ghost.icon-only', { 'aria-label': 'Copier le lien de partage', on: { click: () => copy(shareUrl(a)) } }, icon('link', 's')) : null,
      h('button.btn.sm.ghost.icon-only', { 'aria-label': 'Supprimer', style: { 'margin-left': 'auto' }, on: { click: async (e) => {
        if (!(await confirmDialog({ title: `Supprimer « ${a.name} » ?`, message: 'L’agent et son historique de versions seront supprimés. Impossible s’il est encore installé.', confirm: 'Supprimer', danger: true }))) return;
        busy(e.currentTarget, async () => { await api(`/api/studio/agents/${a.id}`, { method: 'DELETE' }); toast('Agent supprimé.', 'ok'); ctx.rerender(); });
      } } }, icon('trash', 's')))))))
    : empty({ icon: 'wand', title: 'Aucun agent créé', text: 'Décrivez votre besoin en une phrase : l’IA propose une configuration complète et une identité inspirée du Gabon, que vous validez.', action: link('/atelier/nouveau', { class: 'btn primary' }, icon('wand', 's'), 'Créer mon premier agent') });
  return h('div',
    pageHead({ module: 'module.studio', lead: 'Créez des agents sans programmer. Gardez-les privés, partagez-les par lien ou soumettez-les à la marketplace (après modération).',
      actions: [link('/atelier/nouveau', { class: 'btn primary' }, icon('plus', 's'), 'Nouvel agent')] }),
    !data.ai ? h('div.notice.warn', { style: { 'margin-bottom': '16px' } }, icon('alert'), h('div', 'L’assistant IA est indisponible (clé FreeModel non configurée) : vous pouvez tout de même créer un agent manuellement.')) : null,
    list,
    h('div.card', { style: { 'margin-top': '24px' } }, h('h2', { style: { 'margin-bottom': '8px' } }, publish.label), h('p.small.muted', publish.description || 'Un agent public passe en modération avant d’apparaître dans la marketplace. Toute modification d’un agent publié repasse en modération ; les membres qui l’ont installé gardent leur version jusqu’à ce qu’ils choisissent la mise à jour.')));
}
