/**
 * projects.js — project list with filters.
 * The filter is kept in the URL (?type=web) so a filtered view can be shared
 * and survives the back button.
 */
import { projects, categories } from '../data/projects.js';
import { $, esc } from './utilities.js';
import { announce } from './accessibility.js';
import { initReveals } from './animations.js';
import { card, row } from './components.js';

const count = (id) => projects.filter((p) => id === 'all' || p.categories.includes(id)).length;

export async function init() {
  const filters = $('[data-filters]');
  const grid = $('[data-projects]');
  const others = $('[data-others]');
  const othersWrap = $('[data-others-wrap]');
  const empty = $('[data-empty]');
  const counter = $('[data-count]');
  if (!filters || !grid) return;

  const valid = categories.filter((c) => count(c.id) > 0);
  const fromUrl = new URLSearchParams(location.search).get('type');
  let current = valid.some((c) => c.id === fromUrl) ? fromUrl : 'all';

  filters.innerHTML = valid
    .map(
      (c) => `<button class="chip" type="button" data-filter="${esc(c.id)}" aria-pressed="${c.id === current}">${esc(c.label)}<span class="chip__count">${count(c.id)}</span></button>`
    )
    .join('');

  const render = ({ announceIt = false } = {}) => {
    const match = (p) => current === 'all' || p.categories.includes(current);
    const main = projects.filter((p) => p.detail && match(p));
    const rest = projects.filter((p) => !p.detail && match(p));

    grid.innerHTML = main.map((p, i) => card(p, { level: 3, index: i })).join('');
    grid.hidden = !main.length;
    others.innerHTML = rest.map((p) => row(p, { level: 3 })).join('');
    othersWrap.hidden = !rest.length;
    empty.hidden = main.length + rest.length > 0;

    const total = main.length + rest.length;
    const label = `${total} projet${total > 1 ? 's' : ''}`;
    counter.textContent = label;
    filters.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === current)));
    initReveals(grid.parentElement);
    if (announceIt) {
      const name = categories.find((c) => c.id === current)?.label || '';
      announce(`${label} affiché${total > 1 ? 's' : ''}${current === 'all' ? '' : ` dans « ${name} »`}.`);
    }
  };

  filters.addEventListener('click', (e) => {
    const button = e.target.closest('[data-filter]');
    if (!button || button.dataset.filter === current) return;
    current = button.dataset.filter;
    const url = new URL(location.href);
    if (current === 'all') url.searchParams.delete('type');
    else url.searchParams.set('type', current);
    history.replaceState(null, '', url);
    render({ announceIt: true });
  });

  render();
}
