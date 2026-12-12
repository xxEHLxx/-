// Agents installés : vue d'ensemble, activation rapide, accès aux réglages.
import { h, icon, link, api, busy, toast, phone, stagger, vocab, fill } from '../core.js';
import { pageHead, avatar, tag, INST, empty, seg } from '../ui.js';

export default async function agents(ctx) {
  const { installations } = await api('/api/installations');
  let filter = 'all';
  const grid = h('div');
  const paint = () => {
    const list = installations.filter((i) => filter === 'all' || i.status === filter);
    fill(grid, list.length ? stagger(h('div.grid.cards', list.map(card))) : empty({ icon: 'bot', title: installations.length ? 'Aucun agent dans ce filtre' : 'Aucun agent adopté',
      text: installations.length ? 'Changez de filtre pour voir vos autres agents.' : 'Adoptez un agent dans la marketplace ou créez le vôtre avec l’IA.',
      action: installations.length ? null : h('div.row', link('/marketplace', { class: 'btn primary' }, 'Explorer la marketplace'), link('/atelier/nouveau', { class: 'btn' }, 'Créer un agent')) }));
  };
  function card(i) {
    const statusBox = h('span', tag(INST, i.status));
    const toggleBtn = i.status === 'setup' ? link(`/mes-agents/${i.id}?onglet=reglages`, { class: 'btn sm primary' }, 'Terminer la configuration')
      : h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => {
        const next = i.status === 'active' ? 'paused' : 'active';
        const r = await api(`/api/installations/${i.id}`, { method: 'PATCH', body: { status: next } });
        Object.assign(i, { status: r.installation.status }); toast(next === 'active' ? 'Agent activé.' : 'Agent suspendu.', 'ok'); paint();
      }) } }, icon(i.status === 'active' ? 'pause' : 'play', 's'), i.status === 'active' ? 'Suspendre' : 'Activer');
    return h('div.card.agent-card.mine',
      h('div.ac-top', avatar(i.icon, 'l', ''), h('div', { style: { flex: '1', 'min-width': '0' } }, link(`/mes-agents/${i.id}`, { class: 'ac-name', style: { color: 'inherit' } }, i.name), h('div.ac-tag', (i.persona && i.persona.role) || (i.name !== i.agentName ? i.agentName : (i.tagline || '')))), statusBox),
      h('div.stack.s.small',
        h('div.row', icon('phone', 's'), i.connection ? phone(i.connection) : h('span.faint', 'Aucun numéro relié')),
        h('div.row', icon('layers', 's'), `Version ${i.version}`, i.updateAvailable ? h('span.tag.info', `${i.latestVersion} disponible`) : null),
        i.agentSuspended ? h('div.notice.err', icon('alert'), h('div.small', 'Agent retiré de la marketplace : il ne répond plus.')) : null),
      h('div.ac-foot', toggleBtn, link(`/mes-agents/${i.id}`, { class: 'btn sm ghost', style: { 'margin-left': 'auto' } }, 'Gérer', icon('chevron-right', 's'))));
  }
  paint();
  const counts = { active: 0, paused: 0, setup: 0 };
  for (const i of installations) counts[i.status] = (counts[i.status] || 0) + 1;
  return h('div',
    pageHead({ title: 'Mes agents', lead: 'Chaque agent a sa configuration, ses permissions, ses connaissances et son numéro. Ils sont isolés les uns des autres.',
      actions: [link('/marketplace', { class: 'btn' }, icon('store', 's'), 'Adopter un agent'), link('/atelier/nouveau', { class: 'btn primary' }, icon('wand', 's'), 'Créer un agent')] }),
    installations.length ? h('div', { style: { 'margin-bottom': '16px' } }, seg([['all', `Tous (${installations.length})`], ['active', `Actifs (${counts.active})`], ['setup', `À configurer (${counts.setup})`], ['paused', `Suspendus (${counts.paused})`]], filter, (v) => { filter = v; paint(); })) : null,
    grid);
}
