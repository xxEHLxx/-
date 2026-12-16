/**
 * navigation.js — renders the header and the footer from data/navigation.js
 * and settings.js, and marks the current page.
 */
import { settings } from '../settings.js';
import { navigation } from '../data/navigation.js';
import { $, esc, icons, onScroll } from './utilities.js';
import { bindMotionToggles } from './accessibility.js';
import { socialList } from './components.js';

export const isActive = (item, page) => item.id === page || (item.match || []).includes(page);

export function renderHeader(page) {
  const header = $('[data-component="header"]');
  if (!header) return null;
  const { identity } = settings;

  header.innerHTML = `
    <div class="shell site-header__inner">
      <a class="brand" href="/"${page === 'home' ? ' aria-current="page"' : ''}>
        <span class="brand__mark" aria-hidden="true">${esc(identity.initials)}</span>
        <span>${esc(identity.name)}</span>
      </a>
      <nav class="nav-desktop" aria-label="Navigation principale">
        <ul role="list">
          ${navigation
            .filter((item) => item.id !== 'home')
            .map((item) => `<li><a class="nav-link" href="${item.href}"${isActive(item, page) ? ' aria-current="page"' : ''}>${esc(item.label)}</a></li>`)
            .join('')}
        </ul>
      </nav>
      <button class="menu-toggle" type="button" aria-expanded="false" aria-controls="site-menu">
        <span class="menu-toggle__label">Menu</span>
        <span class="menu-toggle__icon" aria-hidden="true"><span></span><span></span></span>
      </button>
    </div>`;

  onScroll((y) => header.classList.toggle('is-scrolled', y > 8));
  return header;
}

export function renderFooter() {
  const footer = $('[data-component="footer"]');
  if (!footer) return null;
  const { identity, contact } = settings;
  const year = new Date().getFullYear();

  footer.className = 'site-footer';
  footer.innerHTML = `
    <div class="shell">
      <div class="footer__grid">
        <div class="footer__intro">
          <p class="t-h3">${esc(identity.name)}</p>
          <p>${esc(identity.role)}. ${contact.whatsapp ? 'Pour me joindre, le plus simple est WhatsApp.' : ''}</p>
        </div>
        <div class="footer__col">
          <h2>Pages</h2>
          <ul role="list">
            ${navigation.map((item) => `<li><a class="link link--quiet" href="${item.href}">${esc(item.label)}</a></li>`).join('')}
          </ul>
        </div>
        <div class="footer__col">
          <h2>Me trouver</h2>
          ${socialList()}
          ${contact.email ? `<p style="margin-top: var(--s-3)"><a class="social-link" href="mailto:${esc(contact.email)}">${icons.mail}<span>${esc(contact.email)}</span></a></p>` : ''}
        </div>
      </div>
      <div class="footer__bottom">
        <p>© ${year} ${esc(identity.name)}</p>
        <div class="footer__controls">
          <button class="text-button" type="button" data-motion-toggle aria-pressed="false">Animations</button>
          <a class="text-button" href="#main" data-to-top>${icons.arrowUp}<span>Haut de page</span></a>
        </div>
      </div>
    </div>`;

  $('[data-to-top]', footer).addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0 });
    const brand = $('.brand');
    brand?.focus({ preventScroll: true });
  });

  bindMotionToggles(footer);
  return footer;
}
