/**
 * accessibility.js — live announcements, toasts, motion preference, focus helpers.
 */
import { el, $, $$, icons } from './utilities.js';

const MOTION_KEY = 'lm-motion';
let announcer;
let toastRegion;

export function initAccessibility() {
  // Polite live region for dynamic updates (filters, copy, loading states)
  announcer = el('div', { class: 'sr-only', 'aria-live': 'polite', 'aria-atomic': 'true', id: 'announcer' });
  document.body.appendChild(announcer);

  // Visible toasts are also a status region
  toastRegion = el('div', { class: 'toast-region', role: 'status', 'aria-live': 'polite' });
  document.body.appendChild(toastRegion);

  // Skip link: move focus to <main>
  const skip = $('.skip-link');
  const main = $('#main');
  if (skip && main) {
    skip.addEventListener('click', (e) => {
      e.preventDefault();
      main.setAttribute('tabindex', '-1');
      main.focus();
      main.scrollIntoView();
    });
  }

  // Message carried over a reload (after toggling motion)
  try {
    const pending = sessionStorage.getItem('lm-toast');
    if (pending) {
      sessionStorage.removeItem('lm-toast');
      setTimeout(() => toast(pending), 300);
    }
  } catch {
    /* storage unavailable */
  }
}

/** Screen-reader only announcement. */
export function announce(message) {
  if (!announcer) return;
  announcer.textContent = '';
  setTimeout(() => {
    announcer.textContent = message;
  }, 60);
}

/** Visible notification, announced politely. */
export function toast(message, { tone = 'info', duration = 3200 } = {}) {
  if (!toastRegion) return;
  const node = el('div', { class: 'toast', 'data-tone': tone }, `${tone === 'error' ? icons.alert : icons.check}<span></span>`);
  node.lastElementChild.textContent = message;
  toastRegion.appendChild(node);
  setTimeout(() => {
    node.classList.add('is-leaving');
    setTimeout(() => node.remove(), 400);
  }, duration);
}

/* ------------------------------------------------------------------------
 * Motion preference (on top of prefers-reduced-motion)
 * ---------------------------------------------------------------------- */

export function getMotionPreference() {
  try {
    return localStorage.getItem(MOTION_KEY) === 'reduced' ? 'reduced' : 'full';
  } catch {
    return 'full';
  }
}

export const systemPrefersReduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function toggleMotion() {
  const next = getMotionPreference() === 'reduced' ? 'full' : 'reduced';
  try {
    localStorage.setItem(MOTION_KEY, next);
    sessionStorage.setItem('lm-toast', next === 'reduced' ? 'Animations désactivées.' : 'Animations activées.');
  } catch {
    /* ignore */
  }
  window.location.reload();
}

export function bindMotionToggles(scope = document) {
  $$('[data-motion-toggle]', scope).forEach((button) => {
    const reduced = getMotionPreference() === 'reduced' || systemPrefersReduced();
    button.textContent = reduced ? 'Animations : désactivées' : 'Animations : activées';
    button.setAttribute('aria-pressed', String(reduced));
    if (systemPrefersReduced()) {
      button.disabled = true;
      button.title = 'Réglé par votre système (mouvement réduit)';
      return;
    }
    button.addEventListener('click', toggleMotion);
  });
}

/* ------------------------------------------------------------------------
 * Focus management
 * ---------------------------------------------------------------------- */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export function focusables(container) {
  return $$(FOCUSABLE, container).filter((node) => node.offsetParent !== null || node === document.activeElement);
}

/** Keeps Tab / Shift+Tab inside the given element(s). Returns a release function. */
export function trapFocus(containers) {
  const list = Array.isArray(containers) ? containers : [containers];
  const onKey = (e) => {
    if (e.key !== 'Tab') return;
    const items = list.flatMap((node) => (node.matches(FOCUSABLE) ? [node] : focusables(node)));
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', onKey);
  return () => document.removeEventListener('keydown', onKey);
}

/** Toggle `inert` on the page content behind the menu (header stays reachable). */
export function setOutsideInert(except, value) {
  $$('body > *').forEach((node) => {
    if (node === except || node.contains(except) || node.classList.contains('site-header')) return;
    if (node.matches('script, .toast-region, #announcer, .skip-link')) return;
    if (value) node.setAttribute('inert', '');
    else node.removeAttribute('inert');
  });
}
