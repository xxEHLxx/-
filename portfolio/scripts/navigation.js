/**
 * navigation.js — renders the header and the footer from data/navigation.js + settings.js,
 * marks the active page, hides the header on scroll and drives the reading progress.
 */
import { settings } from '../settings.js';
import { navigation, pageLabels } from '../data/navigation.js';
import { $, esc, icons, roll, env, copyText } from './utilities.js';
import { onScroll, scrollToTop } from './scroll.js';
import { bindMotionToggles, toast } from './accessibility.js';

const isActive = (item, page) => item.id === page || (item.match || []).includes(page);

export function renderHeader(page) {
  const header = $('[data-component="header"]');
  if (!header) return null;
  const current = navigation.find((item) => isActive(item, page));
  const { identity } = settings;

  header.className = 'site-header';
  header.innerHTML = `
    <div class="shell site-header__inner">
      <a class="brand" href="/" aria-label="${esc(identity.fullName)} — accueil">
        <span class="brand__mark" aria-hidden="true">${esc(identity.initials)}</span>
        <span aria-hidden="true">${esc(identity.name)}<span class="brand__sup">${esc(identity.mark)}</span></span>
      </a>
      <div class="page-indicator t-meta" aria-hidden="true">
        <span>${esc(current ? current.index : '—')}</span>
        <span class="page-indicator__line"></span>
        <span>${esc(pageLabels[page] || '')}</span>
      </div>
      <nav class="nav-desktop" aria-label="Navigation principale">
        <ul role="list">
          ${navigation
            .filter((item) => item.id !== 'home')
            .map(
              (item) => `
            <li>
              <a class="nav-link" href="${item.href}"${isActive(item, page) ? ' aria-current="page"' : ''}>
                <span class="nav-link__index" aria-hidden="true">${item.index}</span>${roll(item.label)}
              </a>
            </li>`
            )
            .join('')}
        </ul>
      </nav>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu">
        <span class="menu-toggle__label">Menu</span>
        <span class="menu-toggle__icon" aria-hidden="true"><span></span><span></span></span>
      </button>
    </div>`;

  // Hide on scroll down, show on scroll up
  let lastY = 0;
  onScroll((y) => {
    if (document.documentElement.classList.contains('menu-open')) return;
    const goingDown = y > lastY;
    header.classList.toggle('is-hidden', goingDown && y > 160);
    header.classList.toggle('is-scrolled', y > 24);
    lastY = y;
  });

  // Keyboard users always get the header back when focusing inside it
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));

  return header;
}

export function renderFooter() {
  const footer = $('[data-component="footer"]');
  if (!footer) return null;
  const { identity, contact, social, site } = settings;
  const socials = social.filter((s) => s.url);
  const year = new Date().getFullYear();

  const contactCol = contact.email
    ? `<ul role="list">
         <li><a class="link link--reverse" href="mailto:${esc(contact.email)}">${esc(contact.email)}</a></li>
         <li><button class="text-button" type="button" data-copy-email>${icons.copy}<span>Copier l’adresse</span></button></li>
       </ul>`
    : `<ul role="list"><li><a class="link link--reverse" href="/pages/contact.html">Page contact</a></li></ul>`;

  footer.className = 'site-footer';
  footer.setAttribute('data-surface', 'graphite');
  footer.innerHTML = `
    <div class="shell">
      <div class="footer__top">
        <div class="footer__claim">
          <p>Un produit, une plateforme, une API ou une infrastructure à construire ?</p>
          <a class="btn btn--primary footer__cta" href="/pages/contact.html">${roll('Démarrer une conversation')}<span class="btn__arrow">${icons.arrow}</span></a>
        </div>
        <div class="footer__col footer__col--nav">
          <h2 class="t-meta">Navigation</h2>
          <ul role="list">
            ${navigation.map((item) => `<li><a class="link link--reverse" href="${item.href}">${esc(item.label)}</a></li>`).join('')}
          </ul>
        </div>
        <div class="footer__col">
          <h2 class="t-meta">Contact</h2>
          ${contactCol}
        </div>
        ${
          socials.length
            ? `<div class="footer__col">
                 <h2 class="t-meta">Réseaux</h2>
                 <ul role="list">${socials
                   .map((s) => `<li><a class="link link--reverse" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}<span class="sr-only"> (nouvel onglet)</span></a></li>`)
                   .join('')}</ul>
               </div>`
            : `<div class="footer__col">
                 <h2 class="t-meta">Colophon</h2>
                 <p class="t-small t-muted">Archivo, Instrument Serif, JetBrains Mono. HTML, CSS et JavaScript natifs. GSAP, Lenis.</p>
               </div>`
        }
      </div>
      <p class="footer__wordmark" aria-hidden="true" data-wordmark>${esc(identity.name)}<sup>${esc(identity.mark)}</sup></p>
      <div class="footer__bottom t-meta">
        <span>© ${year} ${esc(identity.fullName)} — Tous droits réservés</span>
        <span>Éd. ${esc(site.edition)} · v${esc(site.version)}</span>
        <div class="footer__controls">
          <button class="text-button" type="button" data-motion-toggle aria-pressed="false"><span data-motion-label>Animations</span></button>
          <button class="to-top" type="button" data-to-top aria-label="Revenir en haut de la page">
            <svg class="to-top__ring" viewBox="0 0 52 52" aria-hidden="true"><circle class="ring-track" cx="26" cy="26" r="25" pathLength="100"/><circle class="ring-value" cx="26" cy="26" r="25" pathLength="100"/></svg>
            <span class="to-top__arrow">${icons.arrowUp}</span>
          </button>
        </div>
      </div>
    </div>`;

  // Back to top + its circular progress
  const toTop = $('[data-to-top]', footer);
  toTop.addEventListener('click', () => {
    scrollToTop();
    const brand = $('.brand');
    setTimeout(() => brand?.focus({ preventScroll: true }), env.reducedMotion ? 0 : 900);
  });
  onScroll((y, limit) => {
    toTop.style.setProperty('--progress', limit > 0 ? (y / limit).toFixed(3) : 0);
  });

  bindMotionToggles(footer);
  bindCopyEmail(footer);
  return footer;
}

/** Any [data-copy-email] button copies the configured address and announces it. */
export function bindCopyEmail(scope = document) {
  const { email } = settings.contact;
  scope.querySelectorAll('[data-copy-email]').forEach((button) => {
    if (!email) {
      button.hidden = true;
      return;
    }
    button.addEventListener('click', async () => {
      const ok = await copyText(email);
      if (ok) {
        toast(`Adresse copiée : ${email}`);
        button.classList.add('is-copied');
        setTimeout(() => button.classList.remove('is-copied'), 2000);
      } else {
        toast('Copie impossible — sélectionnez l’adresse manuellement.', { tone: 'error' });
      }
    });
  });
}

/** Thin progress bar at the very top of long pages. */
export function initReadProgress() {
  if (env.page === 'home') return;
  const bar = document.createElement('div');
  bar.className = 'read-progress';
  bar.setAttribute('aria-hidden', 'true');
  document.body.appendChild(bar);
  onScroll((y, limit) => {
    bar.style.transform = `scaleX(${limit > 0 ? Math.min(1, y / limit) : 0})`;
  });
}
