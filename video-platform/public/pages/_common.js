/**
 * Éléments communs aux pages : en-têtes, sections, états vides.
 */
import { h, icon } from '/assets/js/dom.js';

export function pageHead(title, ...actions) {
  return h('div.page-head', h('h1', title), ...actions);
}

export function section(title, content, { href, linkLabel = 'Tout afficher', id } = {}) {
  return h('section.section', { id, 'aria-label': title },
    h('div.section-head', h('h2', title), href ? h('a.btn.btn-ghost.btn-sm', { href }, linkLabel, icon('chevron-right', 'i-sm')) : null),
    content);
}

export function emptyState({ icon: ic = 'film', title, text, action }) {
  return h('div.empty', h('div.art', icon(ic)), h('h2', title), text ? h('p', text) : null, action || null);
}

export const categoryIcon = (c) => c?.icon || 'grid';
