import { h } from '/assets/js/dom.js';
import { get, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { pagedGrid, listCard } from '/components/video-card.js';
import { pageHead, emptyState } from './_common.js';

export default async function trending({ query }) {
  const cat = query.get('category') || '';
  const cats = state.config.categories || [];
  const grid = pagedGrid({
    layout: 'list',
    fetchPage: (offset, limit) => get(`/api/trending${qs({ offset, limit, category: cat })}`),
    renderItem: (v) => listCard(v, { compact: false }),
    empty: () => emptyState({ icon: 'trend', title: 'Aucune tendance pour le moment', text: 'Les tendances sont calculées à partir des vues et réactions récentes. Revenez un peu plus tard.' }),
  });
  const node = h('div',
    pageHead('Tendances'),
    h('nav.chips', { 'aria-label': 'Filtrer par catégorie', style: { marginBottom: '20px' } },
      h(`a.chip${cat ? '' : '.active'}`, { href: '/trending' }, 'Toutes'),
      ...cats.map((c) => h(`a.chip${cat === c.slug ? '.active' : ''}`, { href: `/trending?category=${c.slug}` }, c.name))),
    grid);
  return { title: 'Tendances', node, destroy: () => grid.destroy() };
}
