// Configuration IA : état de FreeModel, modèles disponibles (lus en direct), modèle global et modèle par agent.
import { h, icon, link, api, busy, toast, num, dateTime, can } from '../core.js';
import { pageHead, select, field, empty, errorBox } from '../ui.js';

const CAPS = { tools: 'Outils', streaming: 'Diffusion', vision: 'Vision', reasoning: 'Raisonnement', json_mode: 'JSON', web_search: 'Recherche web' };

export default async function aiPage(ctx) {
  const [st, m, inst] = await Promise.all([api('/api/ai/status'), api(`/api/ai/models${ctx.query.get('fresh') ? '?fresh=1' : ''}`), api('/api/installations').then((r) => r.installations)]);
  const models = m.models || [];
  const name = (id) => (models.find((x) => x.id === id) || {}).name || id;

  const statusCard = h('div.card', h('div.card-head', h('h2', 'Fournisseur'), h('span.tag', { class: !st.configured ? 'err' : st.paused ? 'warn' : 'ok' }, !st.configured ? 'Non configuré' : st.paused ? 'En pause' : 'Opérationnel')),
    h('dl.kv',
      h('dt', 'Service'), h('dd', 'FreeModel (API compatible OpenAI)'),
      h('dt', 'Modèle global'), h('dd', st.globalModel ? name(st.globalModel) : 'Premier modèle compatible disponible'),
      h('dt', 'Conception et identités'), h('dd', st.builderModel ? name(st.builderModel) : 'Identique au modèle global'),
      h('dt', 'Charge actuelle'), h('dd', `${st.busy.active} requête(s) en cours · ${st.busy.queued} en file · ${st.busy.maxConcurrent} en parallèle au maximum`),
      st.paused ? [h('dt', 'Pause'), h('dd', `${st.paused.reason || 'Limite atteinte'} — jusqu’à ${dateTime(new Date(st.paused.until).toISOString())}`)] : null,
      st.canManage && st.calls !== undefined ? [h('dt', 'Depuis le démarrage'), h('dd', `${num(st.calls)} appel(s) · ${num(st.failures)} échec(s) · ${num(st.tokens)} jetons`)] : null,
      st.canManage && st.rate && st.rate.remaining != null ? [h('dt', 'Quota restant'), h('dd', `${num(st.rate.remaining)} / ${num(st.rate.limit)} requêtes`)] : null,
      st.canManage && st.lastError ? [h('dt', 'Dernière erreur'), h('dd.small', st.lastError)] : null),
    !st.configured ? h('div.notice.warn', { style: { 'margin-top': '12px' } }, icon('key'), h('div.small', 'Renseignez ai.apiKey (clé fm_…) dans settings.js sur le serveur puis redémarrez KEWA. La clé n’est jamais transmise au navigateur.')) : null,
    st.canManage && st.paused ? h('button.btn.sm', { style: { 'margin-top': '12px' }, on: { click: (e) => busy(e.currentTarget, async () => { await api('/api/ai/resume', { method: 'POST' }); toast('Reprise demandée.', 'ok'); ctx.rerender(); }) } }, icon('play', 's'), 'Reprendre maintenant') : null);

  let globalCard = null;
  if (can('platform.ai') && models.length) {
    const g = select([['', 'Automatique'], ...models.map((x) => [x.id, x.name])], st.globalModel || '');
    const b = select([['', 'Identique au modèle global'], ...models.map((x) => [x.id, x.name])], st.builderModel || '');
    globalCard = h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Modèles de la plateforme'),
      field({ label: 'Modèle global des agents', control: g, hint: 'Utilisé par les agents qui n’ont pas de modèle propre.' }),
      field({ label: 'Modèle de conception', control: b, hint: 'Atelier, moteur d’identité, recommandations.' }),
      h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => { await api('/api/ai/global', { method: 'PUT', body: { aiModel: g.value, builderModel: b.value } }); toast('Modèles enregistrés.', 'ok'); ctx.rerender(); }) } }, icon('check', 's'), 'Enregistrer'));
  }

  const table = models.length ? h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Modèle'), h('th', 'Capacités'), h('th.num', 'Contexte'))),
    h('tbody', models.map((x) => h('tr', h('td', h('div', { style: { 'font-weight': '600' } }, x.name), h('div.tiny.faint.mono', x.id)),
      h('td', h('div.chips', x.capabilities.map((c) => h('span.tag', CAPS[c] || c)))), h('td.num', x.contextWindow ? num(x.contextWindow) : '—'))))))
    : m.error ? errorBox(new Error(m.error), () => ctx.rerender()) : empty({ icon: 'cpu', title: 'Aucun modèle', text: m.configured ? 'FreeModel n’a renvoyé aucun modèle pour cette clé.' : 'Configurez la clé FreeModel pour voir les modèles.' });

  const perAgent = h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, 'Modèle par agent'),
    inst.length ? h('div.list', inst.map((i) => h('div.list-item', h('div.li-main', h('div.li-title', i.name), h('div.li-meta', i.model ? name(i.model) : 'Modèle par défaut')), link(`/mes-agents/${i.id}?onglet=modele`, { class: 'btn sm' }, 'Changer'))))
      : h('p.muted.small', 'Installez un agent pour lui choisir un modèle.'));

  return h('div',
    pageHead({ module: 'module.ai', lead: 'Les modèles proposés viennent directement de FreeModel : aucune liste n’est inventée. Les secrets restent sur le serveur.',
      actions: can('platform.ai') ? [h('button.btn', { on: { click: () => { history.replaceState({}, '', '/ia?fresh=1'); ctx.rerender(); } } }, icon('refresh', 's'), 'Actualiser la liste')] : null }),
    h('div.stack.l', h('div.grid.cols-2', statusCard, globalCard || perAgent), h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, `Modèles disponibles (${models.length})`), table), globalCard ? perAgent : null));
}
