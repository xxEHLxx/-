/**
 * projects.js — catalogue page.
 * Index of the selection with hover previews, working category filters
 * (keyboard roving focus, URL sync ?filter=, history, animated transitions,
 * live result count, empty state) and an asymmetric editorial grid.
 */
import { projects, categories } from '../data/projects.js';
import { $, $$, esc, env, icons, pad, el } from './utilities.js';
import { tile, badge, categoryLabel, projectUrl } from './components.js';
import { renderCover } from './covers.js';
import { announce } from './accessibility.js';
import { refreshAnimations } from './animations.js';

// Grid rhythm: column spans and vertical offsets applied to the visible items in order
const RHYTHM = [
  { span: 7, offset: 0, ratio: '4 / 3' },
  { span: 5, offset: 8, ratio: '4 / 5' },
  { span: 5, offset: 0, ratio: '1 / 1' },
  { span: 7, offset: 4, ratio: '16 / 11' },
  { span: 8, offset: 0, ratio: '16 / 9' },
  { span: 4, offset: 10, ratio: '4 / 5' },
];

let current = 'all';
let busy = false;

export async function init() {
  const valid = categories.map((c) => c.id);
  const fromUrl = new URLSearchParams(location.search).get('filter');
  current = valid.includes(fromUrl) ? fromUrl : 'all';

  const count = $('[data-catalogue-count]');
  if (count) count.textContent = `${pad(projects.length)} études de cas`;

  renderIndex();
  renderFilters();
  renderGrid(current, { animate: false });

  window.addEventListener('popstate', () => {
    const f = new URLSearchParams(location.search).get('filter');
    apply(valid.includes(f) ? f : 'all', { push: false });
  });
}

/* ------------------------------------------------------------------------
 * Index list + floating preview
 * ---------------------------------------------------------------------- */

function renderIndex() {
  const list = $('[data-project-index]');
  if (!list) return;
  list.innerHTML = projects
    .map(
      (p) => `
    <li class="index-row" data-reveal="fade">
      <a class="index-row__link" href="${projectUrl(p.slug)}" data-preview="${esc(p.slug)}">
        <span class="t-index">${esc(p.index)}</span>
        <span class="index-row__name">${esc(p.name)}</span>
        <span class="index-row__kicker">${esc(p.kicker)}</span>
        <span class="index-row__cats t-meta">${p.categories.map(categoryLabel).map(esc).join(' · ')}</span>
        <span class="index-row__status">${badge(p.status)}</span>
        <span class="index-row__arrow" aria-hidden="true">${icons.arrowUpRight}</span>
      </a>
    </li>`
    )
    .join('');

  if (!env.motion || !env.finePointer) return;
  const { gsap } = env;
  const preview = el('div', { class: 'index-preview', 'aria-hidden': 'true' });
  document.body.appendChild(preview);
  const xTo = gsap.quickTo(preview, 'x', { duration: 0.6, ease: 'power3.out' });
  const yTo = gsap.quickTo(preview, 'y', { duration: 0.6, ease: 'power3.out' });
  const cache = {};

  list.addEventListener('pointermove', (e) => {
    xTo(e.clientX + 24);
    yTo(e.clientY - 120);
  });
  $$('[data-preview]', list).forEach((link) => {
    link.addEventListener('pointerenter', () => {
      const p = projects.find((x) => x.slug === link.dataset.preview);
      cache[p.slug] ||= renderCover(p.cover.motif, { variant: 0, label: p.name, index: p.index, width: 800, height: 600 });
      preview.innerHTML = cache[p.slug];
      gsap.to(preview, { autoAlpha: 1, scale: 1, duration: 0.4, ease: 'power3.out' });
    });
    link.addEventListener('pointerleave', () => gsap.to(preview, { autoAlpha: 0, scale: 0.9, duration: 0.3 }));
  });
}

/* ------------------------------------------------------------------------
 * Filters
 * ---------------------------------------------------------------------- */

const countFor = (id) => (id === 'all' ? projects.length : projects.filter((p) => p.categories.includes(id)).length);

function renderFilters() {
  const bar = $('[data-filters]');
  if (!bar) return;
  bar.innerHTML = categories
    .map((c) => {
      const n = countFor(c.id);
      const active = c.id === current;
      return `<button class="filter" type="button" data-filter="${c.id}" aria-pressed="${active}" tabindex="${active ? 0 : -1}" data-empty="${n === 0}">
          <span>${esc(c.label)}</span><span class="filter__count" aria-label="${n} projet${n > 1 ? 's' : ''}">${n}</span>
        </button>`;
    })
    .join('');

  const buttons = $$('.filter', bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-filter]');
    if (b) apply(b.dataset.filter, { push: true });
  });

  // Roving focus: arrows / Home / End move between filters, Tab leaves the group
  bar.addEventListener('keydown', (e) => {
    const index = buttons.indexOf(document.activeElement);
    if (index < 0) return;
    let next = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (index + 1) % buttons.length;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (index - 1 + buttons.length) % buttons.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = buttons.length - 1;
    if (next === null) return;
    e.preventDefault();
    buttons.forEach((b, i) => b.setAttribute('tabindex', i === next ? '0' : '-1'));
    buttons[next].focus();
  });
}

function apply(id, { push }) {
  if (id === current && push) return;
  current = id;
  $$('[data-filter]').forEach((b) => {
    const on = b.dataset.filter === id;
    b.setAttribute('aria-pressed', String(on));
    b.setAttribute('tabindex', on ? '0' : '-1');
  });
  if (push) {
    const url = new URL(location.href);
    if (id === 'all') url.searchParams.delete('filter');
    else url.searchParams.set('filter', id);
    history.pushState({ filter: id }, '', url);
  }
  renderGrid(id, { animate: true });
}

/* ------------------------------------------------------------------------
 * Grid
 * ---------------------------------------------------------------------- */

function itemsFor(id) {
  return id === 'all' ? projects : projects.filter((p) => p.categories.includes(id));
}

function gridHTML(list) {
  return list
    .map((p, i) => {
      const r = RHYTHM[i % RHYTHM.length];
      return `<li class="catalogue__item" style="--span:${r.span};--offset:${r.offset};--ratio:${r.ratio}" data-grid-item>${tile(p, {
        variant: i % 3 === 1 ? 1 : 0,
        headingLevel: 3,
      })}</li>`;
    })
    .join('');
}

function updateStatus(list) {
  const label = categories.find((c) => c.id === current)?.label || 'Tous';
  const n = list.length;
  const text = n
    ? `${n} réalisation${n > 1 ? 's' : ''} — ${label}`
    : `Aucune réalisation — ${label}`;
  const status = $('[data-status]');
  if (status) status.textContent = text;
  const aside = $('[data-results-label]');
  if (aside) aside.textContent = `${pad(n)} / ${pad(projects.length)}`;
  return text;
}

function renderEmpty(show) {
  const empty = $('[data-empty-state]');
  if (!empty) return;
  empty.hidden = !show;
  if (!show) return;
  const label = categories.find((c) => c.id === current)?.label || '';
  empty.innerHTML = `
    <div class="state">
      <span class="state__code t-meta">État vide — ${esc(label)}</span>
      <p class="state__title t-h3">Aucune étude de cas publiée dans cette catégorie pour le moment.</p>
      <p class="state__text">${
        current === 'experiments'
          ? 'Les expérimentations graphiques et techniques sont présentées, en fonctionnement, dans le Lab.'
          : 'Essayez une autre catégorie ou revenez à l’ensemble du catalogue.'
      }</p>
      <div class="cluster">
        ${current === 'experiments' ? `<a class="btn btn--primary" href="/pages/lab.html"><span class="roll"><span class="roll__a">Ouvrir le Lab</span><span class="roll__b" aria-hidden="true">Ouvrir le Lab</span></span></a>` : ''}
        <button class="btn" type="button" data-reset-filter><span class="roll"><span class="roll__a">Voir tout</span><span class="roll__b" aria-hidden="true">Voir tout</span></span></button>
      </div>
    </div>`;
  empty.querySelector('[data-reset-filter]').addEventListener('click', () => {
    apply('all', { push: true });
    $('[data-filter="all"]')?.focus();
  });
}

function renderGrid(id, { animate }) {
  const grid = $('[data-project-grid]');
  if (!grid) return;
  const list = itemsFor(id);
  const text = updateStatus(list);

  const commit = () => {
    grid.innerHTML = gridHTML(list);
    renderEmpty(list.length === 0);
    if (animate) announce(text);
  };

  if (!animate || !env.motion || busy) {
    commit();
    if (animate) refreshAnimations(grid);
    return;
  }

  const { gsap } = env;
  busy = true;
  const old = $$('[data-grid-item]', grid);
  const swap = () => {
    commit();
    const fresh = $$('[data-grid-item]', grid);
    gsap.fromTo(
      fresh,
      { autoAlpha: 0, y: 48 },
      {
        autoAlpha: 1,
        y: 0,
        duration: 0.9,
        ease: 'expo.out',
        stagger: 0.07,
        onComplete: () => env.ScrollTrigger?.refresh(),
      }
    );
    const empty = $('[data-empty-state]');
    if (!empty.hidden) gsap.fromTo(empty, { autoAlpha: 0, y: 24 }, { autoAlpha: 1, y: 0, duration: 0.7, ease: 'expo.out' });
    busy = false;
  };
  const empty = $('[data-empty-state]');
  if (!old.length) {
    if (empty && !empty.hidden) {
      gsap.to(empty, { autoAlpha: 0, duration: 0.25, onComplete: swap });
    } else swap();
    return;
  }
  gsap.to(old, {
    autoAlpha: 0,
    y: -24,
    duration: 0.35,
    ease: 'power2.in',
    stagger: 0.03,
    onComplete: swap,
  });
}
