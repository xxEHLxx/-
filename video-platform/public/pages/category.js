import { h, icon } from '/assets/js/dom.js';
import { get, qs } from '/assets/js/api.js';
import { pagedGrid } from '/components/video-card.js';
import { navigate } from '/assets/js/router.js';
import { emptyState, categoryIcon } from './_common.js';

const SORTS = [['recommended', 'Recommandées'], ['latest', 'Plus récentes'], ['popular', 'Plus vues']];

export default async function category({ params, query }) {
  const sort = SORTS.some(([k]) => k === query.get('sort')) ? query.get('sort') : 'recommended';
  const first = await get(`/api/categories/${encodeURIComponent(params.slug)}/videos${qs({ sort, limit: 24 })}`);
  const cat = first.category;
  let initial = first;
  const grid = pagedGrid({
    fetchPage: async (offset, limit) => {
      if (initial && offset === 0) { const r = initial; initial = null; return r; }
      return get(`/api/categories/${encodeURIComponent(params.slug)}/videos${qs({ sort, offset, limit })}`);
    },
    empty: () => emptyState({ icon: categoryIcon(cat), title: 'Aucune vidéo dans cette catégorie', text: 'Publiez la première vidéo de cette catégorie depuis la page d’envoi.', action: h('a.btn.btn-primary', { href: '/upload' }, 'Envoyer une vidéo') }),
  });
  const node = h('div',
    h('div.page-head',
      h('span.category-tile', { style: { padding: '0', border: '0', background: 'none' } }, h('span.ico', icon(categoryIcon(cat)))),
      h('div.grow', h('h1', cat.name), cat.description ? h('p.muted', cat.description) : null)),
    h('div.chips', { role: 'tablist', 'aria-label': 'Tri', style: { marginBottom: '20px' } },
      SORTS.map(([k, label]) => h(`button.chip${k === sort ? '.active' : ''}`, { type: 'button', role: 'tab', 'aria-selected': String(k === sort), onclick: () => navigate(`/category/${params.slug}${k === 'recommended' ? '' : `?sort=${k}`}`, { replace: true }) }, label))),
    grid);
  return { title: cat.name, node, destroy: () => grid.destroy() };
}
