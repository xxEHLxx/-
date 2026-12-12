// Tableau de bord : uniquement des données mesurées.
import { h, icon, link, api, store, vocab, num, ago, phone, on, busy, stagger, fill, can } from '../core.js';
import { tag, CONN, INST, avatar, barChart, seriesTable, activityItem, empty, agentCard, seg, RECORD_TYPES } from '../ui.js';

const ACTION_LINKS = { agents: '/mes-agents', connections: '/whatsapp', knowledge: '/connaissances', studio: '/atelier', marketplace: '/marketplace', ai: '/ia', activity: '/activite' };

export default async function dashboard(ctx) {
  const d = await api('/api/dashboard');
  const t = d.stats.totals;
  const active = d.installations.filter((i) => i.status === 'active').length;
  const online = d.connections.filter((c) => c.status === 'online').length;
  const first = (store.user.name || '').split(' ')[0];
  const insights = vocab('feature', 'feature.insights');

  const welcome = ctx.query.get('bienvenue') ? h('div.notice.ok', icon('spark'), h('div.stack.s', h('strong', 'Bienvenue sur KEWA !'),
    h('div', 'Pour démarrer : adoptez un agent dans la marketplace (ou créez le vôtre), reliez votre numéro WhatsApp, puis testez-le dans le bac d’essai.'))) : null;

  const alerts = d.alerts.length ? h('div.card', h('div.card-head', h('h2', 'À traiter'), h('span.tag.warn', num(d.alerts.length))),
    h('div.list', d.alerts.map((a) => h('div.list-item',
      h('div.timeline-icon', { class: a.level === 'error' ? 'error' : a.level === 'warn' ? 'warn' : '' }, icon(a.level === 'info' ? 'info' : 'alert')),
      h('div.li-main', h('div.li-title', a.title), h('div.li-meta', a.detail)),
      ACTION_LINKS[a.action] ? link(a.target && a.action === 'agents' ? `/mes-agents/${a.target}` : ACTION_LINKS[a.action], { class: 'btn sm' }, 'Ouvrir') : null)))) : null;

  const tiles = stagger(h('div.grid.cols-4',
    statTile('chat', 'Messages reçus · 14 j', num(t.messages_in)),
    statTile('send', 'Réponses envoyées · 14 j', num(t.messages_out)),
    statTile('users', 'Contacts (cumul quotidien)', num(t.contacts)),
    statTile('bot', 'Agents actifs', `${active} / ${d.installations.length}`, `${online} numéro(s) en ligne sur ${d.connections.length}`)));

  const chartBox = h('div');
  let view = 'chart';
  const paint = () => fill(chartBox, view === 'chart' ? barChart(d.stats.series, { key: 'messages_in', label: 'Messages reçus' })
    : seriesTable(d.stats.series, [['messages_in', 'Reçus'], ['messages_out', 'Envoyés'], ['contacts', 'Contacts'], ['tool_calls', 'Actions'], ['errors', 'Erreurs']]));
  paint();
  const chart = h('div.card', h('div.card-head', h('div', h('h2', 'Messages reçus par jour'), h('div.sub', `${num(t.ai_calls)} appels IA · ${num(t.tool_calls)} actions d’outils · ${num(t.errors)} erreur(s)`)),
    seg([['chart', 'Graphique'], ['table', 'Tableau']], view, (v) => { view = v; paint(); })), chartBox);

  const agents = h('div.card', h('div.card-head', h('h2', vocab('module', 'module.workspace').label), link('/mes-agents', { class: 'btn ghost sm' }, 'Tout gérer')),
    d.installations.length ? h('div.list', d.installations.slice(0, 6).map((i) => link(`/mes-agents/${i.id}`, { class: 'list-item', style: { color: 'inherit' } },
      avatar(i.icon, 's'), h('div.li-main', h('div.li-title', i.name), h('div.li-meta', i.connection ? phone(i.connection) : 'Aucun numéro relié')), tag(INST, i.status))))
      : empty({ icon: 'bot', title: 'Aucun agent adopté', text: 'Choisissez un agent prêt à l’emploi ou créez le vôtre.', action: h('div.row', link('/marketplace', { class: 'btn primary sm' }, 'Marketplace'), link('/atelier/nouveau', { class: 'btn sm' }, 'Créer un agent')) }));

  const connList = h('div.list');
  const paintConns = () => fill(connList, ...d.connections.map((c) => link('/whatsapp', { class: 'list-item', style: { color: 'inherit' } },
    h('div.timeline-icon', icon('phone')), h('div.li-main', h('div.li-title', c.label || phone(c.number)), h('div.li-meta', `${c.agents} agent(s)${c.waName ? ` · ${c.waName}` : ''}`)), tag(CONN, c.status))));
  paintConns();
  const conns = h('div.card', h('div.card-head', h('h2', vocab('module', 'module.connections').label), link('/whatsapp', { class: 'btn ghost sm' }, 'Gérer')),
    d.connections.length ? connList : empty({ icon: 'phone', title: 'Aucun numéro connecté', text: 'Reliez un numéro WhatsApp par code d’appairage pour que vos agents puissent répondre.', action: link('/whatsapp', { class: 'btn primary sm' }, 'Connecter un numéro') }));
  ctx.cleanup(on('connection', (snap) => { const c = d.connections.find((x) => x.number === snap.number); if (c) { c.status = snap.status; paintConns(); } }));

  const recentList = h('div.list', d.recent.map(activityItem));
  ctx.cleanup(on('activity', (ev) => { recentList.prepend(activityItem(ev)); while (recentList.children.length > 8) recentList.lastChild.remove(); }));
  const recent = h('div.card', h('div.card-head', h('h2', 'Activité récente'), link('/activite', { class: 'btn ghost sm' }, 'Historique')),
    d.recent.length ? recentList : h('div', recentList, h('p.muted.small', 'Les événements de vos agents et numéros apparaîtront ici en direct.')));

  const openEntries = Object.entries(d.openRecords || {});
  const inbox = h('div.card', h('div.card-head', h('h2', 'En attente'), link('/activite?onglet=donnees', { class: 'btn ghost sm' }, 'Voir')),
    d.waiting.length ? h('div.list', d.waiting.map((c) => h('div.list-item', h('div.timeline-icon.warn', icon('bell')), h('div.li-main', h('div.li-title', c.contact_name || 'Contact'), h('div.li-meta', `${c.summary ? c.summary.slice(0, 90) : 'Demande à parler à une personne'} · ${ago(c.last_at)}`))))) : null,
    openEntries.length ? h('div.chips', { style: { 'margin-top': '10px' } }, openEntries.map(([k, n]) => h('span.tag.info', `${RECORD_TYPES[k] || k} ouverts : ${num(n)}`))) : null,
    !d.waiting.length && !openEntries.length ? h('p.muted.small', 'Aucune conversation n’attend de réponse humaine, aucune donnée ouverte.') : null);

  const insightBody = h('div');
  const renderInsights = (r) => {
    if (!r || (!r.items.length && !r.unavailable)) return fill(insightBody, h('p.muted.small', 'Analyse de votre activité réelle par l’IA, avec des suggestions concrètes.'));
    if (r.unavailable) return fill(insightBody, h('p.muted.small', r.unavailable));
    fill(insightBody, h('div.list', r.items.map((x) => h('div.list-item', h('div.timeline-icon', icon('spark')), h('div.li-main', h('div.li-title', x.title), h('div.li-meta', x.detail)),
      ACTION_LINKS[x.action] ? link(x.target && x.action === 'agents' ? `/mes-agents/${x.target}` : ACTION_LINKS[x.action], { class: 'btn sm' }, 'Agir') : null))), r.at ? h('p.tiny.faint', `Analyse du ${new Date(r.at).toLocaleString('fr-FR')}`) : null);
  };
  renderInsights(d.insights);
  const genBtn = h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => renderInsights(await api('/api/dashboard/insights', { method: 'POST', body: { refresh: !!d.insights } }))) } }, icon('spark', 's'), d.insights ? 'Actualiser' : 'Analyser');
  const insightCard = h('div.card', h('div.card-head', h('div', h('h2', insights.label), insights.functional !== insights.label ? h('div.sub', insights.functional) : null), store.aiReady && d.installations.length ? genBtn : null), insightBody);

  const suggestions = d.suggestions.length ? h('div.stack', h('h2', 'Pour commencer'), stagger(h('div.grid.cards', d.suggestions.map((a) => agentCard(a))))) : null;

  const hour = new Date().getHours();
  const hello = hour < 5 || hour >= 18 ? 'Bonsoir' : 'Bonjour';
  const team = d.installations.slice(0, 6);
  const hero = h('header.dash-hero',
    h('div.dh-text',
      h('span.kicker', new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })),
      h('h1', first ? `${hello} ${first}.` : `${hello}.`),
      h('p.lead', d.installations.length ? `${active} agent${active > 1 ? 's' : ''} actif${active > 1 ? 's' : ''} sur ${d.installations.length}, ${online} numéro${online > 1 ? 's' : ''} WhatsApp en ligne. Voici l’état réel de votre activité.` : 'Votre équipe d’agents est vide pour l’instant : adoptez-en un dans la marketplace ou créez le vôtre.'),
      h('div.row', { style: { 'margin-top': '18px' } },
        link('/marketplace', { class: 'btn' }, icon('store', 's'), 'Adopter un agent'),
        can('agents.create') ? link('/atelier/nouveau', { class: 'btn primary' }, icon('wand', 's'), 'Créer un agent') : null)),
    team.length ? h('div.dh-team', { 'aria-label': 'Votre équipe' },
      team.map((i, n) => { const a = link(`/mes-agents/${i.id}`, { class: `dh-member ${i.status}`, title: `${i.name} · ${(INST[i.status] || [i.status])[0]}` }, avatar(i.icon, 'l', ''), h('span.dh-name', i.name)); a.style.setProperty('--i', n); return a; })) : null);
  return h('div.dashboard',
    hero,
    h('div.stack.l', welcome, alerts, tiles, chart,
      h('div.grid.cols-2', agents, conns),
      h('div.grid.cols-2', recent, h('div.stack', inbox, insightCard)),
      suggestions));
}
function statTile(ic, k, v, sub) {
  return h('div.card.tight', h('div.stat', h('span.k', icon(ic, 's'), k), h('span.v', v), sub ? h('span.tiny.faint', sub) : null));
}
