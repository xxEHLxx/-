import { gsap, ScrollTrigger, motion, $$ } from './env.js';

/**
 * Apparitions au défilement :
 *  [data-reveal]  le bloc monte légèrement et apparaît (transition CSS) ;
 *  [data-draw]    le tracé SVG se dessine à l’encre.
 */
export function initReveals() {
  const blocks = $$('[data-reveal]');
  const show = (el) => el.classList.add('is-in');

  if (!motion || !('IntersectionObserver' in window)) {
    blocks.forEach(show);
    return;
  }

  const io = new IntersectionObserver(
    (entries) => {
      let k = 0;
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        // Léger décalage entre les éléments révélés ensemble
        e.target.style.transitionDelay = `${Math.min(k++ * 60, 300)}ms`;
        show(e.target);
        io.unobserve(e.target);
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.05 },
  );
  blocks.forEach((el) => io.observe(el));

  $$('[data-draw]').forEach((path) => {
    const len = path.getTotalLength();
    gsap.set(path, { strokeDasharray: `${len} ${len}`, strokeDashoffset: len });
    ScrollTrigger.create({
      trigger: path.ownerSVGElement || path,
      start: 'top 88%',
      once: true,
      onEnter: () =>
        gsap.to(path, {
          strokeDashoffset: 0,
          duration: 1.2,
          delay: 0.25,
          ease: 'power2.inOut',
          // Les tracés en pointillés retrouvent leur motif une fois dessinés
          onComplete: () => gsap.set(path, { clearProps: 'strokeDasharray,strokeDashoffset' }),
        }),
    });
  });
}
