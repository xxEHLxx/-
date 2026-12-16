import { gsap, ScrollTrigger, motion, $$ } from './env.js';

/**
 * Apparitions au défilement.
 * Le contenu est visible par défaut (sans script, il s’affiche tel quel).
 * Le script ne masque que les blocs [data-reveal] situés sous la ligne
 * de flottaison, puis les fait apparaître en 250 ms quand on y arrive.
 * Les tracés [data-draw] se dessinent à l’encre, en 250 ms aussi.
 */
export function initReveals() {
  if (!motion || !('IntersectionObserver' in window)) return;

  const fold = window.innerHeight;
  const blocks = $$('[data-reveal]').filter((el) => el.getBoundingClientRect().top > fold);
  blocks.forEach((el) => el.classList.add('will-reveal'));

  const io = new IntersectionObserver(
    (entries) => {
      let k = 0;
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        // Léger décalage entre les éléments révélés ensemble
        e.target.style.transitionDelay = `${Math.min(k++ * 40, 160)}ms`;
        e.target.classList.add('is-in');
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
      start: 'top 92%',
      once: true,
      onEnter: () =>
        gsap.to(path, {
          strokeDashoffset: 0,
          duration: 0.25,
          ease: 'power2.out',
          // Les tracés en pointillés retrouvent leur motif une fois dessinés
          onComplete: () => gsap.set(path, { clearProps: 'strokeDasharray,strokeDashoffset' }),
        }),
    });
  });
}
