import { gsap, motion, finePointer, $ } from './env.js';

/** À propos : la seconde source de la figure d'interférence suit le pointeur. */
export function initAbout() {
  const fig = $('[data-interference]');
  if (!fig || !motion) return;
  const b = $('.if-b', fig);
  const src = $('.if-src-b', fig);
  const svg = $('svg', fig);
  const tx = gsap.quickTo([b, src], 'x', { duration: 1.2, ease: 'power3' });
  const ty = gsap.quickTo([b, src], 'y', { duration: 1.2, ease: 'power3' });

  if (finePointer) {
    svg.addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      tx(px * 160);
      ty(py * 160);
    });
    svg.addEventListener('pointerleave', () => {
      tx(0);
      ty(0);
    });
    return;
  }
  // Écrans tactiles : les sources s'écartent légèrement au défilement
  gsap.fromTo(
    [b, src],
    { x: -40 },
    {
      x: 40,
      ease: 'none',
      scrollTrigger: { trigger: fig, start: 'top bottom', end: 'bottom top', scrub: true },
      immediateRender: false,
    },
  );
}
