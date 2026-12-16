/**
 * contact.js — contact page.
 * Everything public comes from settings.js: the e-mail block, the copy button,
 * the social list and the form only exist once they are configured.
 */
import { settings } from '../settings.js';
import { domains } from '../data/skills.js';
import { projects } from '../data/projects.js';
import { $, esc, icons, roll, copyText } from './utilities.js';
import { toast } from './accessibility.js';
import { bindCopyEmail } from './navigation.js';
import { hasForm, renderForm } from './forms.js';
import { projectUrl } from './components.js';

const BRIEF = [
  { title: 'Le contexte', text: 'Qui utilise le produit, dans quelle situation, et ce qui existe déjà.' },
  { title: 'Le problème', text: 'Ce qui bloque aujourd’hui — plutôt que la solution imaginée.' },
  { title: 'L’existant technique', text: 'Code, hébergement, services, données : ce qui doit être repris ou conservé.' },
  { title: 'Les contraintes', text: 'Réseau, appareils, langues, accessibilité, intégrations imposées.' },
  { title: 'L’horizon', text: 'Ce qui doit fonctionner en premier, et ce qui peut attendre.' },
];

const TEMPLATE = `Objet : [nom du projet] — [type : plateforme / application / API / automatisation]

Contexte
— Qui l’utilise et dans quelle situation :
— Ce qui existe déjà :

Problème
— Ce qui bloque aujourd’hui :

Existant technique
— Code, hébergement, services, données :

Contraintes
— Réseau, appareils, intégrations, accessibilité :

Horizon
— Ce qui doit fonctionner en premier :
— Ce qui peut attendre :`;

/* Which case studies illustrate each domain (derived from project categories). */
const DOMAIN_PROJECTS = {
  platforms: (p) => p.categories.includes('platforms'),
  applications: (p) => p.categories.includes('applications'),
  api: (p) => p.categories.includes('api'),
  infrastructure: (p) => p.categories.includes('infrastructure'),
  automation: (p) => p.slug === 'kewa',
  interfaces: () => false,
};

export async function init() {
  renderAvailability();
  renderChannel();
  renderSocial();
  renderFormSection();
  renderBrief();
  renderScope();
}

function renderAvailability() {
  const node = $('[data-availability]');
  const text = settings.contact.availability;
  if (!node || !text) return;
  node.innerHTML = `<span class="contact-dot" aria-hidden="true"></span>${esc(text)}`;
  node.hidden = false;
}

function renderChannel() {
  const root = $('[data-channel]');
  if (!root) return;
  const { email } = settings.contact;

  if (email) {
    const [user, domain] = email.split('@');
    root.innerHTML = `
      <a class="contact-email" href="mailto:${esc(email)}" data-cursor="Écrire">
        <span class="contact-email__user">${esc(user)}</span><span class="contact-email__at" aria-hidden="true">@</span><span class="sr-only">arobase</span><span class="contact-email__domain">${esc(domain)}</span>
      </a>
      <div class="contact-email__actions">
        <button class="btn btn--primary" type="button" data-copy-email>
          ${roll('Copier l’adresse')}<span class="btn__icon" aria-hidden="true">${icons.copy}</span>
        </button>
        <a class="btn" href="mailto:${esc(email)}">${roll('Ouvrir la messagerie')}<span class="btn__icon" aria-hidden="true">${icons.arrowUpRight}</span></a>
      </div>`;
    bindCopyEmail(root);
    return;
  }

  // Neutral state: nothing invented, nothing broken.
  root.innerHTML = `
    <div class="contact-pending">
      <p class="contact-pending__title t-h2">Le canal de contact public <em class="t-serif">sera publié ici.</em></p>
      <p class="t-meta t-muted">Aucune adresse n’est encore affichée sur ce site. En attendant, les études de cas détaillent la manière de travailler et les systèmes déjà construits.</p>
      <div class="cluster">
        <a class="btn btn--primary" href="/pages/projects.html">${roll('Voir les études de cas')}<span class="btn__arrow" aria-hidden="true">${icons.arrow}</span></a>
        <a class="btn" href="/pages/about.html">${roll('Lire l’approche')}</a>
      </div>
    </div>`;
}

function renderSocial() {
  const list = $('[data-social]');
  const links = settings.social.filter((s) => s.url && /^https:\/\//.test(s.url));
  if (!list || !links.length) return;
  list.innerHTML = links
    .map(
      (s) => `<li><a class="contact-social__link" href="${esc(s.url)}" target="_blank" rel="noopener me">
        <span class="t-meta t-muted">${esc(s.label)}</span>
        <span class="contact-social__handle">${esc(s.handle || s.label)}</span>
        <span class="contact-social__arrow" aria-hidden="true">${icons.arrowUpRight}</span>
        <span class="sr-only">(nouvel onglet)</span></a></li>`
    )
    .join('');
  list.hidden = false;
}

function renderFormSection() {
  const section = $('[data-form-section]');
  if (!section || !hasForm()) return;
  section.hidden = false;
  renderForm($('[data-form]', section));
}

function renderBrief() {
  const list = $('[data-brief]');
  if (list) {
    list.innerHTML = BRIEF.map(
      (b, i) => `<li class="contact-brief__item">
        <span class="t-index">0${i + 1}</span>
        <h3 class="contact-brief__name">${esc(b.title)}</h3>
        <p>${esc(b.text)}</p>
      </li>`
    ).join('');
  }
  const pre = $('[data-template]');
  if (pre) pre.textContent = TEMPLATE;
  const button = $('[data-copy-template]');
  button?.addEventListener('click', async () => {
    const ok = await copyText(TEMPLATE);
    toast(ok ? 'Modèle copié dans le presse-papiers.' : 'Copie impossible — sélectionnez le texte manuellement.', { tone: ok ? 'info' : 'error' });
  });
}

function renderScope() {
  const list = $('[data-scope]');
  if (!list) return;
  list.innerHTML = domains
    .map((d) => {
      const related = projects.filter(DOMAIN_PROJECTS[d.id] || (() => false));
      const refs = related.length
        ? related.map((p) => `<a class="contact-scope__ref" href="${projectUrl(p.slug)}">${esc(p.name)}</a>`).join('')
        : `<a class="contact-scope__ref" href="/pages/lab.html">Lab</a>`;
      return `<li class="contact-scope__item">
        <span class="t-index">${esc(d.index)}</span>
        <h3 class="contact-scope__title">${esc(d.title)}</h3>
        <p class="contact-scope__text">${esc(d.text)}</p>
        <p class="contact-scope__refs t-meta"><span class="t-muted">Voir :</span> ${refs}</p>
      </li>`;
    })
    .join('');
}
