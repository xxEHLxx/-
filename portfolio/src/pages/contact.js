import { site } from '../data/site.js';
import { icons } from '../components/icons.js';
import { rollText } from '../templates/layout.js';

const subject = encodeURIComponent('Prise de contact — portfolio');

const rings = () => {
  let s = '';
  for (let i = 1; i <= 9; i++) s += `<circle class="signal__ring" cx="300" cy="300" r="${i * 32}" style="--i:${i}"/>`;
  return `<svg class="signal" viewBox="0 0 600 600" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor">${s}</g><circle cx="300" cy="300" r="5" fill="var(--accent)"/></svg>`;
};

export default {
  id: 'contact',
  path: '/contact',
  navPath: '/contact',
  hideFooterCta: true,
  title: `Contact — ${site.name}`,
  description: `Écrire à ${site.name} : ${site.email}. Contact par e-mail uniquement.`,
  render: () => `
<section class="contact wrap">
  ${rings()}
  <p class="label mono" data-hero-item><span>(04)</span> — Contact</p>
  <h1 class="contact__title" data-split-lines>Écrire à <em>Exaucé</em></h1>
  <p class="contact__lede" data-hero-item>Une question, une proposition, l’envie d’échanger autour d’un projet&#8239;: un e-mail suffit.</p>

  <div class="contact__mail" data-hero-item>
    <a class="contact__address" href="mailto:${site.email}?subject=${subject}" data-cursor="Écrire">
      <span class="contact__address-text">${site.email.replace('@', '<span class="contact__at">@</span>')}</span>
    </a>
    <div class="contact__actions">
      <a class="btn btn--solid" href="mailto:${site.email}?subject=${subject}">${rollText('Écrire un e-mail')}<span class="btn__icon">${icons.mail()}</span></a>
      <button class="btn btn--ghost" type="button" data-copy="${site.email}">${rollText('Copier l’adresse')}<span class="btn__icon">${icons.copy()}</span></button>
    </div>
  </div>

  <dl class="contact__meta" data-hero-item>
    <div><dt class="mono">Localisation</dt><dd>${site.city}, ${site.country}</dd></div>
    <div><dt class="mono">Heure locale</dt><dd><time data-clock-long>Europe/Paris</time></dd></div>
    <div><dt class="mono">Canal</dt><dd>E-mail uniquement — pas de réseaux sociaux</dd></div>
  </dl>
</section>`,
};
