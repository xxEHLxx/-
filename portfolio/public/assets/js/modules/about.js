import { gsap, motion, finePointer, $ } from './env.js';

/**
 * Parcours : la seconde source de la figure d'interférence suit le pointeur.
 * Souris : elle suit le curseur. Écran tactile : on la déplace en touchant
 * ou en glissant le doigt (le défilement vertical reste possible).
 */
export function initAbout() {
  const fig = $('[data-interference]');
  if (!fig || !motion) return;
  const b = $('.if-b', fig);
  const src = $('.if-src-b', fig);
  const svg = $('svg', fig);
  const tx = gsap.quickTo([b, src], 'x', { duration: 0.25, ease: 'power3' });
  const ty = gsap.quickTo([b, src], 'y', { duration: 0.25, ease: 'power3' });

  const follow = (e) => {
    const r = svg.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    tx(px * 160);
    ty(py * 160);
  };

  if (finePointer) {
    svg.addEventListener('pointermove', follow);
    svg.addEventListener('pointerleave', () => {
      tx(0);
      ty(0);
    });
    return;
  }

  // Écrans tactiles : les sources s'écartent légèrement au défilement…
  const drift = gsap.fromTo(
    [b, src],
    { x: -40 },
    {
      x: 40,
      ease: 'none',
      scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true },
      immediateRender: false,
    },
  );
  // …jusqu'au premier toucher : la source va alors là où est le doigt
  let touching = false;
  svg.addEventListener('pointerdown', (e) => {
    touching = true;
    if (drift) {
      drift.scrollTrigger?.kill();
      drift.kill();
    }
    follow(e);
  });
  svg.addEventListener('pointermove', (e) => touching && follow(e));
  const end = () => (touching = false);
  svg.addEventListener('pointerup', end);
  svg.addEventListener('pointercancel', end);
}
