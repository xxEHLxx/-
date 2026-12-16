import { site } from '../data/site.js';
import { pageHead } from '../templates/partials.js';

export default {
  id: 'notfound',
  path: '/404',
  file: '404.html',
  noindex: true,
  title: `Page introuvable — ${site.name}`,
  description: 'Cette page n’existe pas.',
  render: () => `
<div class="wrap">
  ${pageHead({ label: 'Erreur 404', title: 'Page introuvable', lede: 'L’adresse ne mène nulle part. Elle a peut-être changé, ou contient une faute de frappe.' })}
  <p class="more"><a class="arrow-link" href="/">Accueil</a> <a class="arrow-link" href="/projets">Les projets</a> <a class="arrow-link" href="/contact">Contact</a></p>
</div>`,
};
