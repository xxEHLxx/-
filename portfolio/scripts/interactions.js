/**
 * interactions.js — micro-interactions shared by every page:
 * magnetic buttons, live technical metadata, construction-grid overlay.
 */
import { settings } from '../settings.js';
import { $$, el, env, pad, throttle } from './utilities.js';
import { onScroll } from './scroll.js';
import { announce } from './accessibility.js';

export function initInteractions(scope = document) {
  initMagnetic(scope);
  initLiveMeta(scope);
  if (scope === document) initGridOverlay();
}

/* Magnetic pull on [data-magnetic] — fine pointer + motion only */
export function initMagnetic(scope = document) {
  if (!env.motion || !env.finePointer) return;
  const { gsap } = env;
  $$('[data-magnetic]', scope).forEach((node) => {
    if (node.dataset.magneticBound) return;
    node.dataset.magneticBound = '1';
    const strength = parseFloat(node.dataset.magnetic) || 0.3;
    const xTo = gsap.quickTo(node, 'x', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    const yTo = gsap.quickTo(node, 'y', { duration: 0.6, ease: 'elastic.out(1, 0.4)' });
    node.addEventListener('pointermove', (e) => {
      const r = node.getBoundingClientRect();
      xTo((e.clientX - (r.left + r.width / 2)) * strength);
      yTo((e.clientY - (r.top + r.height / 2)) * strength);
    });
    node.addEventListener('pointerleave', () => {
      xTo(0);
      yTo(0);
    });
  });
}

/* Live metadata: [data-clock] (UTC), [data-viewport], [data-scroll-meta] */
export function initLiveMeta(scope = document) {
  const clocks = $$('[data-clock]', scope);
  if (clocks.length) {
    const tick = () => {
      const d = new Date();
      const value = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
      clocks.forEach((c) => {
        c.textContent = value;
      });
    };
    tick();
    setInterval(tick, 1000);
  }

  const viewports = $$('[data-viewport]', scope);
  if (viewports.length) {
    const update = () =>
      viewports.forEach((v) => {
        v.textContent = `${window.innerWidth}×${window.innerHeight}`;
      });
    update();
    window.addEventListener('resize', throttle(update, 150), { passive: true });
  }

  const scrolls = $$('[data-scroll-meta]', scope);
  if (scrolls.length) {
    onScroll((y, limit) => {
      const v = limit > 0 ? (y / limit).toFixed(2) : '0.00';
      scrolls.forEach((s) => {
        s.textContent = v;
      });
    });
  }
}

/* Press "G" to reveal the 12-column construction grid */
function initGridOverlay() {
  if (!settings.theme.gridShortcut) return;
  const overlay = el(
    'div',
    { class: 'grid-overlay', 'aria-hidden': 'true' },
    `<div class="shell"><div class="grid">${'<span></span>'.repeat(12)}</div></div>`
  );
  document.body.appendChild(overlay);
  document.addEventListener('keydown', (e) => {
    if (e.key.toLowerCase() !== 'g' || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest('input, textarea, select, [contenteditable="true"]')) return;
    const visible = overlay.classList.toggle('is-visible');
    announce(visible ? 'Grille de construction affichée' : 'Grille de construction masquée');
  });
}
