/**
 * transitions.js — multi-page transitions that never break native link behaviour.
 *
 * Only plain left-clicks on same-origin document links are intercepted.
 * Modifier keys, middle clicks, target="_blank", downloads, mailto:/tel:,
 * same-page anchors and [data-no-transition] keep the browser's default.
 * Navigation itself is a regular `location.assign`, so history, refresh
 * and direct URLs behave exactly as without JavaScript.
 */
import { settings } from '../settings.js';
import { navigation, pageLabels } from '../data/navigation.js';
import { el, env } from './utilities.js';
import { close as closeMenu, menuIsOpen } from './menu.js';

const KEY = 'wl-transit';
let overlay;
let busy = false;

export function initTransitions() {
  overlay = el(
    'div',
    { class: 'page-transition', 'aria-hidden': 'true' },
    `<div class="page-transition__panel page-transition__panel--signal"></div>
     <div class="page-transition__panel page-transition__panel--main"></div>
     <div class="page-transition__label"><span class="t-meta" data-pt-index></span><strong data-pt-label></strong></div>`
  );
  document.body.appendChild(overlay);

  document.addEventListener('click', onClick);

  // Back/forward cache: never restore a covered page
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) reset();
  });
}

function reset() {
  busy = false;
  document.documentElement.classList.remove('is-arriving');
  if (!overlay) return;
  overlay.style.visibility = '';
  overlay.querySelectorAll('.page-transition__panel').forEach((p) => {
    p.style.transform = '';
  });
  const label = overlay.querySelector('.page-transition__label');
  if (label) label.style.opacity = '';
  if (menuIsOpen()) closeMenu({ immediate: true, restoreFocus: false });
}

function shouldIntercept(e, link) {
  if (!settings.motion.transitions.enabled || !env.motion) return false;
  if (e.defaultPrevented || e.button !== 0) return false;
  if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
  if (!link || link.hasAttribute('download') || link.hasAttribute('data-no-transition')) return false;
  const target = link.getAttribute('target');
  if (target && target !== '_self') return false;
  const href = link.getAttribute('href');
  if (!href || href.startsWith('#') || /^(mailto|tel|sms|javascript):/i.test(href)) return false;

  const url = new URL(link.href, window.location.href);
  if (url.origin !== window.location.origin) return false;
  // Same document with only a hash change → native anchor behaviour
  if (url.pathname === window.location.pathname && url.search === window.location.search) return false;
  // Non-HTML resources (images, files) open natively
  if (/\.(png|jpe?g|webp|avif|svg|pdf|zip|mp4|webm|txt|xml|json)$/i.test(url.pathname)) return false;
  return url;
}

function labelFor(url) {
  const path = url.pathname.replace(/\/index\.html$/, '/');
  if (path.endsWith('/project.html')) return { index: '01', label: pageLabels.project };
  const item = navigation.find((n) => n.href === path);
  return item ? { index: item.index, label: item.label } : { index: '—', label: '' };
}

function onClick(e) {
  const link = e.target.closest('a[href]');
  const url = shouldIntercept(e, link);
  if (!url || busy) return;
  e.preventDefault();
  busy = true;
  leave(url);
}

function leave(url) {
  const { gsap } = env;
  const duration = settings.motion.transitions.duration;
  const { index, label } = labelFor(url);
  overlay.querySelector('[data-pt-index]').textContent = index;
  overlay.querySelector('[data-pt-label]').textContent = label;

  const go = () => {
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* storage unavailable: the next page simply skips the arrival cover */
    }
    window.location.assign(url.href);
  };

  if (!gsap) return go();

  const signal = overlay.querySelector('.page-transition__panel--signal');
  const main = overlay.querySelector('.page-transition__panel--main');
  const text = overlay.querySelector('.page-transition__label');

  gsap.set(overlay, { visibility: 'visible' });
  gsap
    .timeline({ onComplete: go })
    .fromTo(signal, { yPercent: 100 }, { yPercent: 0, duration: duration * 0.85, ease: 'expo.inOut' })
    .fromTo(main, { yPercent: 100 }, { yPercent: 0, duration: duration, ease: 'expo.inOut' }, 0.08)
    .fromTo(text, { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.35, ease: 'power2.out' }, duration * 0.6);

  // Safety: navigate even if the tab throttled the animation
  setTimeout(go, (duration + 0.6) * 1000);
}

/**
 * Called once per page load. Resolves when the arrival cover is lifting,
 * so the page intro can start under it.
 */
export function arrive() {
  const root = document.documentElement;
  let flagged = false;
  try {
    flagged = sessionStorage.getItem(KEY) === '1';
    sessionStorage.removeItem(KEY);
  } catch {
    flagged = false;
  }

  if (!root.classList.contains('is-arriving')) return Promise.resolve();
  const { gsap } = env;
  const main = overlay.querySelector('.page-transition__panel--main');

  if (!gsap || !flagged) {
    root.classList.remove('is-arriving');
    return Promise.resolve();
  }

  return new Promise((resolve) => {
    gsap.set(overlay, { visibility: 'visible' });
    gsap.set(main, { yPercent: 0 });
    root.classList.remove('is-arriving');
    gsap.to(main, {
      yPercent: -100,
      duration: settings.motion.transitions.duration + 0.2,
      ease: 'expo.inOut',
      delay: 0.05,
      onComplete: () => {
        gsap.set(overlay, { visibility: 'hidden' });
        gsap.set(main, { yPercent: 100 });
      },
    });
    setTimeout(resolve, 280);
  });
}

