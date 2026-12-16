import { site } from '../data/site.js';
import { button } from '../templates/layout.js';

export default {
  id: 'notfound',
  path: '/404',
  file: '404.html',
  noindex: true,
  title: `Page introuvable — ${site.name}`,
  description: 'Cette page n’existe pas ou a été déplacée.',
  render: () => `
<section class="nf wrap">
  <svg class="nf__plot" viewBox="0 0 600 300" aria-hidden="true" focusable="false">
    <path d="M0 150H600M300 0V300" stroke="currentColor" stroke-opacity=".2"/>
    <path class="d-draw" d="M20 146 C 180 140, 270 100, 292 4" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
    <path class="d-draw" d="M308 296 C 330 200, 420 160, 580 154" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
    <circle cx="300" cy="150" r="6" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
  </svg>
  <p class="label mono" data-hero-item>Erreur 404</p>
  <h1 class="nf__title" data-split-lines>Hors du <em>domaine de définition</em></h1>
  <p class="nf__lede" data-hero-item>La page demandée n’existe pas — ou plus. Comme f(x) = 1/x en zéro, elle n’est tout simplement pas définie ici.</p>
  <div class="nf__actions" data-hero-item>
    ${button({ href: '/', label: 'Retour à l’accueil' })}
    ${button({ href: '/projets', label: 'Voir les projets', variant: 'ghost' })}
  </div>
</section>`,
};
