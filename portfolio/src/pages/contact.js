import { site } from '../data/site.js';
import { pageHead } from '../templates/partials.js';

export default {
  id: 'contact',
  path: '/contact',
  navPath: '/contact',
  title: `Contact — ${site.name}`,
  description: `Écrire à ${site.name} : ${site.email}. Aussi sur Instagram (@007.loub), X (@hardy_loub) et LinkedIn.`,
  hideFooterCta: true,
  render: () => `
<div class="wrap">
  ${pageHead({ title: 'Contact', lede: 'Le plus simple est de m’écrire un e-mail. Je suis aussi sur Instagram, X et LinkedIn.' })}
  <section class="contact" aria-label="Coordonnées">
    <p><a class="big-mail" href="mailto:${site.email}?subject=${encodeURIComponent('Message depuis le portfolio')}">${site.email}</a></p>
    <p class="contact__actions">
      <a class="ink-btn" href="mailto:${site.email}?subject=${encodeURIComponent('Message depuis le portfolio')}">Écrire un e-mail</a>
      <button class="text-btn" type="button" data-copy="${site.email}">Copier l’adresse</button>
    </p>
    <h2 class="h3">Réseaux</h2>
    <dl class="facts">
      ${site.socials.map((s) => `<div><dt>${s.label}</dt><dd><a href="${s.url}" rel="me">${s.handle}</a></dd></div>`).join('')}
    </dl>
    <p class="note">${site.city}, ${site.country}. Heure de Paris.</p>
  </section>
</div>`,
};
