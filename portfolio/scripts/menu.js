/**
 * menu.js — mobile menu: dialog semantics, focus trap, Escape to close,
 * scroll lock. The opening animation is a CSS transition.
 */
import { navigation } from '../data/navigation.js';
import { $, $$, el, esc, icons, onMediaChange } from './utilities.js';
import { trapFocus, setOutsideInert } from './accessibility.js';
import { socialList } from './components.js';
import { isActive } from './navigation.js';

let menu;
let toggle;
let releaseTrap = null;
let isOpen = false;

export function initMenu(page) {
  toggle = $('.menu-toggle');
  if (!toggle) return;

  menu = el('div', { class: 'menu', id: 'site-menu', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Menu', tabindex: '-1' });
  menu.innerHTML = `
    <div class="shell menu__inner">
      <nav aria-label="Menu principal">
        <ul class="menu__list" role="list">
          ${navigation
            .map((item) => `<li><a class="menu__link" href="${item.href}"${isActive(item, page) ? ' aria-current="page"' : ''}><span>${esc(item.label)}</span>${icons.arrow}</a></li>`)
            .join('')}
        </ul>
      </nav>
      <div class="menu__foot">
        <p class="t-label">Me trouver</p>
        ${socialList()}
      </div>
    </div>`;
  document.body.appendChild(menu);

  toggle.addEventListener('click', () => (isOpen ? close() : open()));

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      close();
    }
  });

  // Close when the layout switches to the desktop navigation
  onMediaChange('(min-width: 56em)', (e) => {
    if (e.matches && isOpen) close({ restoreFocus: false });
  });

  $$('.menu__link', menu).forEach((link) => {
    link.addEventListener('click', (e) => {
      if (link.getAttribute('aria-current') === 'page') {
        e.preventDefault();
        close();
      }
    });
  });

  // Coming back through the history cache: never keep a stale open menu
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && isOpen) close({ restoreFocus: false });
  });
}

function open() {
  if (isOpen) return;
  isOpen = true;
  document.documentElement.classList.add('menu-open');
  toggle.setAttribute('aria-expanded', 'true');
  toggle.querySelector('.menu-toggle__label').textContent = 'Fermer';
  menu.classList.add('is-open');
  setOutsideInert(menu, true);
  releaseTrap = trapFocus([toggle, menu]);
  menu.focus({ preventScroll: true });
}

export function close({ restoreFocus = true } = {}) {
  if (!isOpen) return;
  isOpen = false;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.querySelector('.menu-toggle__label').textContent = 'Menu';
  releaseTrap?.();
  setOutsideInert(menu, false);
  menu.classList.remove('is-open');
  document.documentElement.classList.remove('menu-open');
  if (restoreFocus) toggle.focus({ preventScroll: true });
}
