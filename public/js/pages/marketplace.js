// Marketplace : recherche, catégories, tri, favoris, pagination.
import { h, icon, link, api, store, go, debounce, num, stagger, toastError, fill } from '../core.js';
import { pageHead, agentCard, skeleton, empty, errorBox, seg } from '../ui.js';

const SORTS = [['popular', 'Populaires'], ['rating', 'Mieux notés'], ['recent', 'Récents'], ['name', 'A → Z']];

export default async function marketplace(ctx) {
  const q0 = ctx.query;
  const state = { q: q0.get('q') || '', category: q0.get('categorie') || '', sort: q0.get('tri') || 'popular', favorites: q0.get('favoris') === '1', page: 1 };
  const cats = await api('/api/marketplace/categories').then((r) => r.categories).catch(() => []);
  const results = h('div');
  const countEl = h('span.muted.small');
  const more = h('div.row', { style: { 'justify-content': 'center', 'margin-top': '20px' } });
  let ctrl = null;

  const sync = () => {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('categorie', state.category);
    if (state.sort !== 'popular') p.set('tri', state.sort);
    if (state.favorites) p.set('favoris', '1');
    history.replaceState({}, '', `/marketplace${p.toString() ? `?${p}` : ''}`);
  };
  const fav = store.user ? async (a, on) => { try { await api(`/api/marketplace/agents/${a.id}/favorite`, { method: 'POST', body: { on } }); a.favorite = on; if (state.favorites && !on) load(); } catch (e) { toastError(e); throw e; } } : null;

  async function load(append = false) {
    if (ctrl) ctrl.abort();
    ctrl = new AbortController();
    if (!append) { state.page = 1; fill(results, skeleton(6, 190)); }
    sync();
    const p = new URLSearchParams({ page: state.page, size: 18, sort: state.sort });
    if (state.q) p.set('q', state.q);
    if (state.category) p.set('category', state.category);
    if (state.favorites) p.set('favorites', 'true');
    let r;
    try { r = await api(`/api/marketplace?${p}`, { signal: ctrl.signal }); }
    catch (e) { if (e.name === 'AbortError') return; fill(results, errorBox(e, () => load())); return; }
    countEl.textContent = `${num(r.total)} agent(s)`;
    const cards = r.items.map((a) => agentCard(a, { onFav: fav }));
    if (!append) {
      fill(results, r.items.length ? stagger(h('div.grid.cards', cards))
        : empty({ icon: state.favorites ? 'heart' : 'search', title: state.favorites ? 'Aucun favori' : 'Aucun agent trouvé', text: state.favorites ? 'Ajoutez des agents à vos favoris depuis la marketplace.' : 'Essayez d’autres mots-clés ou une autre catégorie.' }));
    } else results.querySelector('.grid.cards').append(...cards);
    fill(more, r.page < r.pages ? h('button.btn', { on: { click: () => { state.page++; load(true); } } }, 'Afficher plus d’agents') : '');
  }

  const search = h('input.input', { type: 'search', value: state.q, placeholder: 'Vente, rendez-vous, groupes, service client…', 'aria-label': 'Rechercher', on: { input: debounce((e) => { state.q = e.target.value.trim(); load(); }, 300) } });
  const chips = h('div.chips', { role: 'group', 'aria-label': 'Catégories' });
  const chip = (key, label, count) => h('button.chip', { type: 'button', 'aria-pressed': String(state.category === key), title: label, dataset: { k: key },
    on: { click: () => { state.category = key; for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.k === key)); load(); } } }, label, count !== undefined ? h('span.faint', num(count)) : null);
  chips.appendChild(chip('', 'Toutes'));
  for (const c of cats) chips.appendChild(chip(c.key, c.label || c.functional, c.count));

  ctx.cleanup(() => ctrl && ctrl.abort());
  load();
  return h('div',
    pageHead({ module: 'module.marketplace', lead: 'Des agents prêts à travailler sur WhatsApp. Chaque fiche détaille la mission, les outils, les permissions et les limites.',
      actions: store.user ? [link('/atelier/nouveau', { class: 'btn' }, icon('wand', 's'), 'Créer le mien')] : [link('/inscription', { class: 'btn primary' }, 'Créer un compte')] }),
    h('div.stack',
      h('div.row', h('div.input-wrap', { style: { flex: '1 1 320px' } }, icon('search', 's'), search),
        seg(SORTS, state.sort, (v) => { state.sort = v; load(); }),
        store.user ? h('button.chip', { type: 'button', 'aria-pressed': String(state.favorites), on: { click: (e) => { state.favorites = !state.favorites; e.currentTarget.setAttribute('aria-pressed', String(state.favorites)); load(); } } }, icon('heart', 's'), 'Favoris') : null),
      chips, countEl, results, more));
}
