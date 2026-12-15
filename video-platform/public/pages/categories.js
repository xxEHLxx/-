import { h, icon } from '/assets/js/dom.js';
import { get } from '/assets/js/api.js';
import { pageHead, categoryIcon } from './_common.js';

export default async function categories() {
  const { categories: cats } = await get('/api/categories');
  const node = h('div',
    pageHead('Catégories'),
    h('div.category-tiles', cats.map((c) => h('a.category-tile', { href: `/category/${c.slug}` },
      h('span.ico', icon(categoryIcon(c))),
      h('span', h('span', c.name), c.description ? h('span.tiny.muted', { style: { display: 'block', fontWeight: 500 } }, c.description) : null)))));
  return { title: 'Catégories', node };
}
