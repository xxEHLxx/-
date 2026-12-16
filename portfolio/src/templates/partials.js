import { icons } from '../components/icons.js';
import { projectVisual } from '../components/visuals.js';

/** En-tête de page intérieure : index, titre éditorial, chapeau. */
export const pageHero = ({ index, label, title, lede, aside = '' }) => `
<section class="page-hero wrap">
  <p class="page-hero__label label mono" data-hero-item><span>(${index})</span> — ${label}</p>
  <h1 class="page-hero__title" data-split-lines>${title}</h1>
  <div class="page-hero__foot">
    ${lede ? `<p class="page-hero__lede" data-hero-item>${lede}</p>` : ''}
    ${aside}
  </div>
</section>`;

export const sectionHead = ({ index, label, title, link }) => `
<header class="s-head">
  <p class="s-head__label label mono" data-reveal><span>${index.startsWith('§') ? index : `(${index})`}</span> — ${label}</p>
  <h2 class="s-head__title h2" data-split>${title}</h2>
  ${link ? `<a class="s-head__link link-arrow" href="${link.href}" data-reveal>${link.label}${icons.arrowRight()}</a>` : ''}
</header>`;

/** Cadre visuel d’un projet, avec la mention de nature du visuel. */
export const visualFrame = (p, { badge = true, cls = '' } = {}) => `
<div class="pv-frame ${cls}" style="--p:${p.hue}">
  <div class="pv-frame__inner" aria-hidden="true">${projectVisual(p.visual)}</div>
  ${badge ? '<span class="pv-frame__badge mono">Visuel conceptuel</span>' : ''}
</div>`;
