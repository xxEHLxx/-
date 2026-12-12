// Espace personnel : nom attribué par le moteur d'identité, raccourcis, favoris, créations.
import { h, icon, link, api, busy, modal, toast, toastError, store, num, stagger } from '../core.js';
import { pageHead, field, input, agentCard, empty, errorBox } from '../ui.js';
import { updateNav } from '../main.js';

export default async function space(ctx) {
  const [ws, inst, conns, favs, mine] = await Promise.all([
    api('/api/identity/workspace').then((r) => r.workspace),
    api('/api/installations').then((r) => r.installations),
    api('/api/connections').then((r) => r.connections),
    api('/api/marketplace?favorites=true&size=12').then((r) => r.items).catch(() => []),
    api('/api/studio').then((r) => r.agents).catch(() => [])
  ]);
  store.workspace = ws; updateNav();
  const fav = async (a, on) => { await api(`/api/marketplace/agents/${a.id}/favorite`, { method: 'POST', body: { on } }); if (!on) ctx.rerender(); };

  function renameDialog() {
    const label = input({ value: ws.label || '', maxlength: 28 });
    modal({ title: 'Renommer mon espace', body: field({ label: 'Nom', control: label, hint: '2 à 28 caractères. Un nom unique sur KEWA.' }),
      actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', onClick: async (close) => { try { await api('/api/identity/workspace', { method: 'PUT', body: { label: label.value } }); close(); toast('Nom enregistré.', 'ok'); ctx.rerender(); } catch (e) { toastError(e); } } }] });
  }
  async function alternatives(btn) {
    await busy(btn, async () => {
      const { proposals } = await api('/api/identity/workspace/alternatives', { method: 'POST' });
      const m = modal({ title: 'Autres noms possibles', wide: true, body: proposals.length ? h('div.grid.cols-2', proposals.map((p) => h('div.card.tight.link', { role: 'button', tabindex: '0',
        on: { click: async () => { try { await api('/api/identity/workspace', { method: 'PUT', body: { proposal: p } }); m.close(); toast('Nouveau nom adopté.', 'ok'); ctx.rerender(); } catch (e) { toastError(e); } } } },
        h('strong', p.label), p.origin ? h('div.origin', { style: { 'margin-top': '6px' } }, icon('compass', 's'), p.origin) : null, p.rationale ? h('p.tiny.faint', { style: { 'margin-top': '6px' } }, p.rationale) : null))) : h('p.muted', 'Aucune proposition disponible.') });
    });
  }
  const active = inst.filter((i) => i.status === 'active').length;
  const online = conns.filter((c) => c.status === 'online').length;
  return h('div',
    pageHead({ title: ws.label || 'Mon espace', lead: ws.source === 'pending' ? 'Le nom de votre espace sera proposé par le moteur d’identité dès que l’IA sera disponible.' : 'Votre espace personnel : vos agents, numéros, favoris et créations, isolés de ceux des autres membres.',
      actions: [h('button.btn', { on: { click: renameDialog } }, icon('edit', 's'), 'Renommer'), store.aiReady ? h('button.btn', { on: { click: (e) => alternatives(e.currentTarget) } }, icon('spark', 's'), 'Autres noms') : null] }),
    ws.origin ? h('div.card', { style: { 'margin-bottom': '20px' } }, h('div.row', h('div.avatar.pal-okoume', icon('compass')), h('div', h('div.origin', ws.origin), ws.rationale ? h('p.small.muted', { style: { 'margin-top': '6px' } }, ws.rationale) : null)),
      ws.previousLabel ? h('p.tiny.faint', { style: { 'margin-top': '8px' } }, `Anciennement « ${ws.previousLabel} »`) : null) : null,
    stagger(h('div.grid.cols-4', { style: { 'margin-bottom': '24px' } },
      tile('/mes-agents', 'bot', 'Agents installés', `${active} actif(s) / ${inst.length}`),
      tile('/whatsapp', 'phone', 'Numéros', `${online} en ligne / ${conns.length}`),
      tile('/atelier', 'wand', 'Mes créations', num(mine.length)),
      tile('/marketplace?favoris=1', 'heart', 'Favoris', num(favs.length)))),
    h('div.stack.l',
      h('div', h('div.row.between', { style: { 'margin-bottom': '12px' } }, h('h2', 'Favoris'), link('/marketplace?favoris=1', { class: 'btn ghost sm' }, 'Tout voir')),
        favs.length ? stagger(h('div.grid.cards', favs.slice(0, 6).map((a) => agentCard({ ...a, favorite: true }, { onFav: fav })))) : empty({ icon: 'heart', title: 'Aucun favori', text: 'Touchez le cœur d’un agent dans la marketplace pour le garder ici.' })),
      mine.length ? h('div', h('div.row.between', { style: { 'margin-bottom': '12px' } }, h('h2', 'Mes créations'), link('/atelier', { class: 'btn ghost sm' }, 'Atelier')),
        h('div.chips', mine.map((a) => link(`/atelier/${a.id}`, { class: 'chip' }, a.name)))) : null));
}
function tile(href, ic, k, v) {
  return link(href, { class: 'card tight link', style: { color: 'inherit' } }, h('div.stat', h('span.k', icon(ic, 's'), k), h('span.v', { style: { 'font-size': '22px' } }, v)));
}
