/**
 * timeline.js — experience page: filterable trajectory, scroll-driven spine,
 * technologies × projects matrix computed from /data.
 */
import { tracks, milestones } from '../data/experience.js';
import { projects, getProject } from '../data/projects.js';
import { $, $$, esc, env, pad, icons } from './utilities.js';
import { visibleStack, projectUrl } from './components.js';
import { announce } from './accessibility.js';
import { refreshAnimations } from './animations.js';

let current = 'all';

export async function init() {
  renderStats();
  renderTracks();
  renderList();
  renderMatrix();
  if (env.motion) initSpine();
}

const trackLabel = (id) => tracks.find((t) => t.id === id)?.label || id;

function renderStats() {
  const dl = $('[data-xp-stats]');
  const count = $('[data-xp-count]');
  if (count) count.textContent = `${pad(milestones.length)} jalons`;
  if (!dl) return;
  const techs = new Set(projects.flatMap((p) => visibleStack(p)));
  const rows = [
    [pad(milestones.length), 'jalons documentés'],
    [pad(projects.length), 'études de cas'],
    [pad(tracks.length - 1), 'axes techniques'],
    [pad(techs.size), 'technologies citées dans les projets'],
  ];
  dl.innerHTML = rows.map(([n, l]) => `<div><dt class="xp-stats__n">${n}</dt><dd class="t-meta t-muted">${esc(l)}</dd></div>`).join('');
}

function renderTracks() {
  const bar = $('[data-tracks]');
  if (!bar) return;
  const count = (id) => (id === 'all' ? milestones.length : milestones.filter((m) => m.track === id).length);
  bar.innerHTML = tracks
    .map(
      (t) => `<button class="filter" type="button" data-track="${t.id}" aria-pressed="${t.id === current}" tabindex="${t.id === current ? 0 : -1}">
        <span>${esc(t.label)}</span><span class="filter__count">${count(t.id)}</span></button>`
    )
    .join('');
  const buttons = $$('[data-track]', bar);
  bar.addEventListener('click', (e) => {
    const b = e.target.closest('[data-track]');
    if (!b || b.dataset.track === current) return;
    current = b.dataset.track;
    buttons.forEach((x) => {
      const on = x === b;
      x.setAttribute('aria-pressed', String(on));
      x.setAttribute('tabindex', on ? '0' : '-1');
    });
    renderList({ animate: true });
  });
  bar.addEventListener('keydown', (e) => {
    const i = buttons.indexOf(document.activeElement);
    if (i < 0) return;
    const map = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: buttons.length - 1 };
    if (!(e.key in map)) return;
    e.preventDefault();
    const n = (map[e.key] + buttons.length) % buttons.length;
    buttons.forEach((x, k) => x.setAttribute('tabindex', k === n ? '0' : '-1'));
    buttons[n].focus();
  });
}

function milestoneHTML(m, i) {
  const p = m.project ? getProject(m.project) : null;
  const tech = m.tech || [];
  return `
    <li class="xp-item" data-xp-item data-track="${esc(m.track)}">
      <span class="xp-item__node" aria-hidden="true"></span>
      <div class="xp-item__meta">
        <span class="t-index">J-${pad(i + 1)}</span>
        <span class="t-meta">${esc(trackLabel(m.track))}</span>
        ${m.period ? `<span class="t-meta">${esc(m.period)}</span>` : ''}
        ${
          p
            ? `<a class="xp-item__project link-arrow t-meta" href="${projectUrl(p.slug)}">${esc(p.name)} ${icons.arrowUpRight}</a>`
            : `<span class="t-meta t-muted">Ce portfolio</span>`
        }
      </div>
      <div class="xp-item__body">
        <h3 class="xp-item__title">${esc(m.title)}</h3>
        <p class="xp-item__summary">${esc(m.summary)}</p>
        ${
          m.steps?.length
            ? `<ol class="xp-steps" role="list" aria-label="Évolution, dans l’ordre">${m.steps
                .map((s, k) => `<li><span class="t-index">${pad(k + 1)}</span>${esc(s)}</li>`)
                .join('')}</ol>`
            : ''
        }
        <div class="xp-item__learned">
          <h4 class="t-meta t-muted">Compétences mobilisées</h4>
          <ul role="list">${m.learned.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>
        </div>
        ${tech.length ? `<ul class="tag-list" role="list" aria-label="Technologies">${tech.map((t) => `<li class="tag">${esc(t)}</li>`).join('')}</ul>` : ''}
      </div>
    </li>`;
}

function renderList({ animate = false } = {}) {
  const list = $('[data-xp-list]');
  if (!list) return;
  const items = current === 'all' ? milestones : milestones.filter((m) => m.track === current);
  const commit = () => {
    list.innerHTML = items.map((m) => milestoneHTML(m, milestones.indexOf(m))).join('');
    const label = $('[data-track-label]');
    if (label) label.textContent = `${pad(items.length)} / ${pad(milestones.length)}`;
    const msg = `${items.length} jalon${items.length > 1 ? 's' : ''} — ${trackLabel(current)}`;
    const status = $('[data-xp-status]');
    if (status) status.textContent = msg;
    if (animate) announce(msg);
    $$('[data-xp-item]', list).forEach((el) => observeItem(el));
  };

  if (!animate || !env.motion) {
    commit();
    if (env.motion) refreshAnimations(list);
    return;
  }
  const { gsap } = env;
  gsap.to($$('[data-xp-item]', list), {
    autoAlpha: 0,
    x: -20,
    duration: 0.3,
    stagger: 0.03,
    onComplete: () => {
      commit();
      gsap.fromTo($$('[data-xp-item]', list), { autoAlpha: 0, x: 30 }, { autoAlpha: 1, x: 0, duration: 0.8, ease: 'expo.out', stagger: 0.06, onComplete: () => env.ScrollTrigger?.refresh() });
    },
  });
}

/* Items light up as they cross the middle of the viewport */
const io = new IntersectionObserver(
  (entries) => {
    entries.forEach((e) => e.target.classList.toggle('is-current', e.isIntersecting));
  },
  { rootMargin: '-45% 0px -45% 0px' }
);
function observeItem(el) {
  io.observe(el);
}

function initSpine() {
  const { gsap } = env;
  const fill = $('[data-spine-fill]');
  if (!fill) return;
  gsap.fromTo(
    fill,
    { scaleY: 0 },
    { scaleY: 1, ease: 'none', scrollTrigger: { trigger: '.xp-spine-wrap', start: 'top 60%', end: 'bottom 60%', scrub: 0.4 } }
  );
}

/* Technologies × projects matrix */
function renderMatrix() {
  const root = $('[data-matrix]');
  if (!root) return;
  const techs = [...new Set(projects.flatMap((p) => visibleStack(p)))];
  const usage = (t) => projects.filter((p) => visibleStack(p).includes(t)).length;
  techs.sort((a, b) => usage(b) - usage(a) || a.localeCompare(b, 'fr'));

  root.innerHTML = `
    <table class="matrix">
      <caption class="sr-only">Technologies utilisées dans chaque étude de cas. Une case cochée signifie que la technologie fait partie du projet.</caption>
      <thead>
        <tr>
          <th scope="col" class="t-meta">Technologie</th>
          ${projects.map((p) => `<th scope="col" class="matrix__project"><a href="${projectUrl(p.slug)}">${esc(p.name)}</a></th>`).join('')}
          <th scope="col" class="t-meta">Total</th>
        </tr>
      </thead>
      <tbody>
        ${techs
          .map(
            (t) => `<tr>
              <th scope="row">${esc(t)}</th>
              ${projects
                .map((p) =>
                  visibleStack(p).includes(t)
                    ? `<td class="matrix__cell is-on"><span class="matrix__dot" aria-hidden="true"></span><span class="sr-only">Oui</span></td>`
                    : `<td class="matrix__cell"><span class="sr-only">Non</span></td>`
                )
                .join('')}
              <td class="matrix__total t-mono">${usage(t)}</td>
            </tr>`
          )
          .join('')}
      </tbody>
    </table>`;

  // Column highlight on hover
  const table = root.querySelector('table');
  table.addEventListener('pointerover', (e) => {
    const cell = e.target.closest('td, th');
    if (!cell) return;
    const index = cell.cellIndex;
    $$('.is-col', table).forEach((c) => c.classList.remove('is-col'));
    if (index > 0 && index <= projects.length) {
      $$('tr', table).forEach((row) => row.cells[index]?.classList.add('is-col'));
    }
  });
  table.addEventListener('pointerleave', () => $$('.is-col', table).forEach((c) => c.classList.remove('is-col')));
}
