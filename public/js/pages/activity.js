// Activité et historique : événements (en direct), conversations, données produites par les agents.
import { h, icon, api, on, num, fill, add, clear } from '../core.js';
import { pageHead, tabs, select, seg, activityItem, empty, errorBox, RECORD_TYPES } from '../ui.js';
import { recordsCard, conversationsCard } from './installation.js';

const TYPES = [['', 'Tous les événements'], ['agent', 'Agents'], ['whatsapp', 'WhatsApp'], ['studio', 'Atelier et publication'], ['moderation', 'Modération de groupes']];

export default async function activity(ctx) {
  window.dispatchEvent(new Event('kewa:seen'));
  const { installations } = await api('/api/installations');
  const instOpts = [['', 'Tous les agents'], ...installations.map((i) => [i.id, i.name])];
  let installation = ctx.query.get('installation') || '';
  let tab = ['evenements', 'conversations', 'donnees'].includes(ctx.query.get('onglet')) ? ctx.query.get('onglet') : 'evenements';
  const body = h('div');

  async function events() {
    let type = '';
    const listEl = h('div.list');
    const more = h('div.row', { style: { 'justify-content': 'center', 'margin-top': '12px' } });
    let next = null;
    const load = async (append) => {
      const p = new URLSearchParams({ limit: 40 });
      if (installation) p.set('installation', installation);
      if (type) p.set('type', type);
      if (append && next) p.set('before', next);
      const r = await api(`/api/activity?${p}`);
      const items = r.items;
      if (!append) clear(listEl);
      add(listEl, ...items.map(activityItem));
      next = r.next;
      fill(more, items.length >= 40 ? h('button.btn.sm', { on: { click: () => load(true) } }, 'Plus ancien') : '');
      if (!listEl.children.length) fill(listEl, empty({ icon: 'pulse', title: 'Aucun événement', text: 'L’activité de vos agents et numéros s’affiche ici en temps réel.' }));
    };
    ctx.cleanup(on('activity', (ev) => { if (tab !== 'evenements') return; if (installation && ev.installationId !== installation) return; const em = listEl.querySelector('.empty'); if (em) em.remove(); listEl.prepend(activityItem(ev)); }));
    const typeSel = select(TYPES, type, { 'aria-label': 'Type d’événement', style: { width: 'auto' } });
    typeSel.addEventListener('change', () => { type = typeSel.value; load(); });
    await load();
    return h('div.card', h('div.card-head', h('h2', 'Événements'), h('div.row', h('span.tag.ok', h('span.dot.live'), 'En direct'), typeSel)), listEl, more);
  }
  async function conversations() {
    let needs = false;
    const box = h('div');
    const load = async () => {
      const p = new URLSearchParams(); if (installation) p.set('installation', installation); if (needs) p.set('needsHuman', 'true');
      const r = await api(`/api/data/conversations?${p}`);
      fill(box, conversationsCard(r.items, load));
    };
    await load();
    return h('div.stack', seg([['all', 'Toutes'], ['human', 'En attente d’une personne']], 'all', (v) => { needs = v === 'human'; load(); }), box);
  }
  async function data() {
    let type = '';
    const box = h('div');
    const load = async () => {
      const p = new URLSearchParams(); if (installation) p.set('installation', installation); if (type) p.set('type', type);
      const r = await api(`/api/data/records?${p}`);
      fill(box, recordsCard(r.items, load));
    };
    await load();
    return h('div.stack', seg([['', 'Tout'], ...Object.entries(RECORD_TYPES)], '', (v) => { type = v; load(); }), box);
  }
  const panels = { evenements: events, conversations, donnees: data };
  async function show(k) {
    tab = k;
    const p = new URLSearchParams(); if (k !== 'evenements') p.set('onglet', k); if (installation) p.set('installation', installation);
    history.replaceState({}, '', `/activite${p.toString() ? `?${p}` : ''}`);
    fill(body, h('div.skeleton', { style: { height: '240px' } }));
    try { fill(body, await panels[k]()); } catch (e) { fill(body, errorBox(e, () => show(k))); }
  }
  const instSel = select(instOpts, installation, { 'aria-label': 'Agent', style: { width: 'auto', 'min-width': '220px' } });
  instSel.addEventListener('change', () => { installation = instSel.value; show(tab); });
  show(tab);
  return h('div',
    pageHead({ module: 'module.activity', lead: 'Historique réel de vos agents : événements, conversations utiles et données enregistrées. Rétention limitée pour préserver la confidentialité.', actions: [instSel] }),
    tabs([['evenements', 'Événements', 'pulse'], ['conversations', 'Conversations', 'chat'], ['donnees', 'Données', 'inbox']], tab, show),
    body);
}
