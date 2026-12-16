import { site } from '../data/site.js';
import { pageHead } from '../templates/partials.js';

export default {
  id: 'contact',
  path: '/contact',
  navPath: '/contact',
  title: `Contact — ${site.name}`,
  description: `Écrire à ${site.name} : ${site.email}. Pas de réseaux sociaux, l’e-mail est le seul moyen de contact.`,
  hideFooterCta: true,
  render: () => `
<div class="wrap">
  ${pageHead({ title: 'Contact', lede: 'Je n’ai pas de réseaux sociaux. L’e-mail est le seul moyen de me joindre.' })}
  <section class="contact" aria-label="Adresse e-mail">
    <p><a class="big-mail" href="mailto:${site.email}?subject=${encodeURIComponent('Message depuis le portfolio')}">${site.email}</a></p>
    <p class="contact__actions">
      <a class="ink-btn" href="mailto:${site.email}?subject=${encodeURIComponent('Message depuis le portfolio')}">Écrire un e-mail</a>
      <button class="text-btn" type="button" data-copy="${site.email}">Copier l’adresse</button>
    </p>
    <p class="note">${site.city}, ${site.country}. Heure de Paris.</p>
  </section>
</div>`,
};
