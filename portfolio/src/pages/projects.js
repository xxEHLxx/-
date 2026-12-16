import { site } from '../data/site.js';
import { projects, categories } from '../data/projects.js';
import { icons } from '../components/icons.js';
import { pageHero, visualFrame } from '../templates/partials.js';

const num = (i) => String(i + 1).padStart(2, '0');

const card = (p, i) => `
<li class="g-item g-item--${i + 1}" data-gallery-item data-tags="${p.tags.join(' ')}" style="--p:${p.hue}">
  <a class="g-card" href="/projets/${p.slug}" data-cursor="Ouvrir">
    <div class="g-card__frame" data-tilt>
      ${visualFrame(p, { cls: 'g-card__visual' })}
      <span class="g-card__hover mono" aria-hidden="true">Voir la fiche ${icons.arrowUpRight()}</span>
    </div>
    <div class="g-card__meta">
      <span class="g-card__num mono">${num(i)}</span>
      <h2 class="g-card__title">${p.title}</h2>
      <p class="g-card__kicker mono">${p.kicker}</p>
      <p class="g-card__summary">${p.summary}</p>
    </div>
  </a>
</li>`;

const row = (p, i) => `
<li class="ix-row" data-gallery-item data-tags="${p.tags.join(' ')}" data-index-row="${p.slug}" style="--p:${p.hue}">
  <a class="ix-row__link" href="/projets/${p.slug}">
    <span class="ix-row__num mono">${num(i)}</span>
    <span class="ix-row__title">${p.title}</span>
    <span class="ix-row__kicker mono">${p.kicker}</span>
    <span class="ix-row__arrow">${icons.arrowUpRight()}</span>
  </a>
</li>`;

const filters = () => {
  const count = (id) => projects.filter((p) => p.tags.includes(id)).length;
  const btn = (id, label, n, on = false) =>
    `<button type="button" class="chip" data-filter="${id}" aria-pressed="${on}"><span>${label}</span><sup class="mono">${String(n).padStart(2, '0')}</sup></button>`;
  return `
<div class="gallery-tools wrap" data-reveal>
  <div class="filters" role="group" aria-label="Filtrer les projets par domaine">
    ${btn('all', 'Tous', projects.length, true)}
    ${categories.map((c) => btn(c.id, c.label, count(c.id))).join('')}
  </div>
  <div class="views" role="group" aria-label="Mode d’affichage">
    <button type="button" class="view-btn" data-view="grid" aria-pressed="true">${icons.grid()}<span>Galerie</span></button>
    <button type="button" class="view-btn" data-view="index" aria-pressed="false">${icons.list()}<span>Index</span></button>
  </div>
  <p class="visually-hidden" aria-live="polite" data-filter-status></p>
</div>`;
};

const body = () => `
${pageHero({
  index: '02',
  label: 'Projets',
  title: `Réalisations<sup class="page-hero__sup mono">${String(projects.length).padStart(2, '0')}</sup>`,
  lede: 'Plateformes numériques, bots de messagerie, automatisation et intelligence artificielle. Chaque fiche s’en tient aux informations confirmées&#8239;; les visuels sont des compositions originales, non des captures.',
})}
${filters()}
<section class="gallery wrap" data-gallery data-view-mode="grid" aria-label="Galerie des projets">
  <ul class="gallery__grid" data-gallery-grid>${projects.map(card).join('')}</ul>
  <div class="index" data-gallery-index hidden>
    <ol class="index__list">${projects.map(row).join('')}</ol>
    <div class="index__preview" data-index-preview aria-hidden="true">
      ${projects.map((p) => `<div class="index__preview-item" data-preview="${p.slug}">${visualFrame(p, { badge: false })}</div>`).join('')}
    </div>
  </div>
</section>`;

export default {
  id: 'projects',
  path: '/projets',
  navPath: '/projets',
  title: `Projets — ${site.name}`,
  description: `Les réalisations d’${site.name} : agent IA autonome sur VPS, Sillon, KEWAA, bots WhatsApp (Baileys), bots Telegram et IPTV.`,
  render: body,
};
