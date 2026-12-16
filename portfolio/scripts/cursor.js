/**
 * cursor.js — custom follower cursor.
 * Desktop with fine pointer only, never on touch, never with reduced motion.
 * The native cursor stays visible: the follower only adds context
 * (labels like "Ouvrir" on [data-cursor]) and never replaces it.
 */
import { settings } from '../settings.js';
import { el, env } from './utilities.js';

export function initCursor() {
  if (!settings.motion.cursor.enabled || !env.finePointer || !env.motion) return null;
  const { gsap } = env;

  const cursor = el(
    'div',
    { class: 'cursor', 'aria-hidden': 'true' },
    '<div class="cursor__ring"><span class="cursor__label"></span></div>'
  );
  document.body.appendChild(cursor);
  const label = cursor.querySelector('.cursor__label');

  const xTo = gsap.quickTo(cursor, 'x', { duration: 0.45, ease: 'power3.out' });
  const yTo = gsap.quickTo(cursor, 'y', { duration: 0.45, ease: 'power3.out' });

  window.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      cursor.classList.add('is-visible');
      xTo(e.clientX);
      yTo(e.clientY);
    },
    { passive: true }
  );

  document.addEventListener('pointerleave', () => cursor.classList.remove('is-visible'));
  window.addEventListener('blur', () => cursor.classList.remove('is-visible'));
  window.addEventListener('pointerdown', () => cursor.classList.add('is-pressed'), { passive: true });
  window.addEventListener('pointerup', () => cursor.classList.remove('is-pressed'), { passive: true });

  document.addEventListener('pointerover', (e) => {
    const labelled = e.target.closest('[data-cursor]');
    const interactive = e.target.closest('a, button, [role="button"], input, textarea, label, select');
    if (labelled) {
      label.textContent = labelled.dataset.cursor;
      cursor.classList.add('has-label');
      cursor.classList.remove('is-hover');
    } else {
      cursor.classList.remove('has-label');
      cursor.classList.toggle('is-hover', Boolean(interactive));
    }
  });

  // Hide while typing in fields, so it never covers text being entered
  document.addEventListener('focusin', (e) => {
    if (e.target.matches('input, textarea')) cursor.classList.remove('is-visible');
  });

  return cursor;
}
