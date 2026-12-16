/**
 * menu.js — full-screen menu (mobile & tablet): dialog semantics, focus trap,
 * Escape to close, scroll lock, animated opening/closing.
 */
import { settings } from '../settings.js';
import { navigation } from '../data/navigation.js';
import { $, $$, el, esc, env, onMediaChange } from './utilities.js';
import { trapFocus, setOutsideInert } from './accessibility.js';
import { stopScroll, startScroll } from './scroll.js';

let menu;
let toggle;
let releaseTrap = null;
let isOpen = false;
let timeline = null;

const isActive = (item, page) => item.id === page || (item.match || []).includes(page);

export function initMenu(page) {
  toggle = $('.menu-toggle');
  if (!toggle) return;

  const { identity, contact, social } = settings;
  const socials = social.filter((s) => s.url);

  menu = el('div', {
    class: 'menu',
    id: 'site-menu',
    role: 'dialog',
    'aria-modal': 'true',
    'aria-label': 'Menu principal',
  });

  menu.innerHTML = `
    <div class="shell menu__inner">
      <nav aria-label="Menu principal">
        <ul class="menu__list" role="list">
          ${navigation
            .map(
              (item) => `
            <li class="menu__item">
              <a class="menu__link" href="${item.href}"${isActive(item, page) ? ' aria-current="page"' : ''}>
                <span class="menu__link-inner"><span class="t-index" aria-hidden="true">${item.index}</span><span class="menu__link-text">${esc(item.label)}</span></span>
                <span class="menu__link-caption t-meta" aria-hidden="true">${esc(item.caption)}</span>
              </a>
            </li>`
            )
            .join('')}
        </ul>
      </nav>
      <div class="menu__foot t-meta">
        <span>${esc(identity.fullName)} — ${esc(identity.signatures[0])}</span>
        ${contact.email ? `<a href="mailto:${esc(contact.email)}">${esc(contact.email)}</a>` : ''}
        ${socials.map((s) => `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.label)}</a>`).join('')}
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

  // Close when switching to the desktop layout
  onMediaChange('(min-width: 62em)', (e) => {
    if (e.matches && isOpen) close({ immediate: true });
  });

  // Links: let the transition module navigate; just release the lock visually
  $$('.menu__link', menu).forEach((link) => {
    link.addEventListener('click', (e) => {
      if (link.getAttribute('aria-current') === 'page') {
        e.preventDefault();
        close();
      }
    });
  });
}

function open() {
  if (isOpen) return;
  isOpen = true;
  const root = document.documentElement;
  root.classList.add('menu-open');
  toggle.setAttribute('aria-expanded', 'true');
  toggle.querySelector('.menu-toggle__label').textContent = 'Fermer';
  stopScroll();
  setOutsideInert(menu, true);

  const { gsap } = env;
  const links = $$('.menu__link-inner, .menu__link-caption', menu);
  const foot = $('.menu__foot', menu);

  if (env.motion && gsap) {
    timeline?.kill();
    menu.classList.add('is-open');
    timeline = gsap
      .timeline()
      .fromTo(menu, { clipPath: 'inset(0% 0% 100% 0%)' }, { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.85, ease: 'expo.inOut' })
      .fromTo(links, { yPercent: 110 }, { yPercent: 0, duration: 0.9, ease: 'expo.out', stagger: 0.045 }, '-=0.35')
      .fromTo(foot, { autoAlpha: 0, y: 12 }, { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power2.out' }, '-=0.6');
  } else {
    menu.classList.add('is-open');
  }

  releaseTrap = trapFocus([toggle, menu]);
  setTimeout(() => $('.menu__link', menu)?.focus({ preventScroll: true }), env.motion ? 350 : 0);
}

export function close({ immediate = false, restoreFocus = true } = {}) {
  if (!isOpen) return;
  isOpen = false;
  const root = document.documentElement;
  toggle.setAttribute('aria-expanded', 'false');
  toggle.querySelector('.menu-toggle__label').textContent = 'Menu';
  releaseTrap?.();
  setOutsideInert(menu, false);

  const finish = () => {
    menu.classList.remove('is-open');
    menu.style.clipPath = '';
    root.classList.remove('menu-open');
    startScroll();
  };

  const { gsap } = env;
  if (env.motion && gsap && !immediate) {
    timeline?.kill();
    timeline = gsap.timeline({ onComplete: finish }).to(menu, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.6, ease: 'expo.inOut' });
  } else {
    finish();
  }
  if (restoreFocus) toggle.focus({ preventScroll: true });
}

export const menuIsOpen = () => isOpen;
