// Connaissances et outils : vue transversale de ce que savent et peuvent faire vos agents.
import { h, icon, link, api, vocab, num, stagger } from '../core.js';
import { pageHead, avatar, tag, INST, empty } from '../ui.js';

export default async function knowledgePage() {
  const [{ installations }, ref] = await Promise.all([api('/api/installations'), api('/api/marketplace/reference')]);
  const details = await Promise.all(installations.map((i) => api(`/api/installations/${i.id}`).then((r) => r.installation).catch(() => null)));
  const list = details.filter(Boolean);
  const totalK = list.reduce((s, i) => s + (i.knowledgeCount || 0), 0);
  const toolUse = {};
  for (const i of list) for (const t of i.tools) { const u = toolUse[t.key] || (toolUse[t.key] = []); u.push({ i, enabled: t.enabled }); }
  return h('div',
    pageHead({ module: 'module.knowledge', lead: `${num(totalK)} connaissance(s) réparties entre ${num(list.length)} agent(s). Chaque agent n’accède qu’à ses propres connaissances.` }),
    h('div.stack.l',
      h('section', h('h2', { style: { 'margin-bottom': '12px' } }, 'Connaissances par agent'),
        list.length ? stagger(h('div.grid.cards', list.map((i) => link(`/mes-agents/${i.id}?onglet=connaissances`, { class: 'card link', style: { color: 'inherit' } },
          h('div.row', avatar(i.icon, 's'), h('div', { style: { flex: '1', 'min-width': '0' } }, h('strong', i.name), h('div.small.faint', i.agentName)), tag(INST, i.status)),
          h('div.stat', { style: { 'margin-top': '12px' } }, h('span.v', num(i.knowledgeCount)), h('span.k', 'connaissance(s)')),
          i.knowledgeHint && !i.knowledgeCount ? h('p.small.muted', { style: { 'margin-top': '6px' } }, i.knowledgeHint) : null))))
          : empty({ icon: 'book', title: 'Aucun agent installé', text: 'Les connaissances se rattachent à un agent installé.', action: link('/marketplace', { class: 'btn primary' }, 'Explorer la marketplace') })),
      h('section', h('h2', { style: { 'margin-bottom': '12px' } }, 'Outils disponibles'),
        h('p.muted.small', { style: { 'margin-bottom': '12px' } }, 'Les outils sont exécutés par le serveur KEWA, uniquement si l’agent les déclare et si vous avez accordé la permission correspondante.'),
        stagger(h('div.grid.cols-3', Object.entries(ref.tools).map(([k, t]) => {
          const v = vocab('tool', k);
          const users = toolUse[k] || [];
          return h('div.card.tight', h('div.row', h('div.timeline-icon', icon('tool')), h('div', { style: { flex: '1', 'min-width': '0' } }, h('strong', v.label || t.functional), v.label !== t.functional ? h('div.tiny.faint', t.functional) : null)),
            h('p.small.muted', { style: { margin: '8px 0' } }, t.role),
            h('div.tiny.faint', `Permission : ${(ref.permissions[t.permission] || {}).label || t.permission}`),
            users.length ? h('div.chips', { style: { 'margin-top': '8px' } }, users.map(({ i, enabled }) => link(`/mes-agents/${i.id}?onglet=permissions`, { class: `tag ${enabled ? 'ok' : ''}` }, i.name))) : null);
        }))))));
}
