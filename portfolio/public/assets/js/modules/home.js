import { gsap, ScrollTrigger, motion, $, $$ } from './env.js';

/** Accueil : piste horizontale épinglée, fil conducteur de l'univers technique. */
export function initHome() {
  const section = $('[data-selection]');
  if (!section) return;
  const track = $('[data-sel-track]', section);
  const viewport = $('[data-sel-viewport]', section);
  const items = $$('[data-sel-item]', section);
  const current = $('[data-sel-current]', section);

  const setActive = (i) => {
    const item = items[i];
    if (!item) return;
    section.style.setProperty('--sel-hue', item.dataset.hue);
    if (current) current.textContent = String(i + 1).padStart(2, '0');
    items.forEach((it, k) => it.classList.toggle('is-active', k === i));
  };
  setActive(0);

  if (!motion) return;

  const mm = gsap.matchMedia();

  mm.add('(min-width: 961px)', () => {
    const distance = () => Math.max(0, track.scrollWidth - window.innerWidth);
    const tween = gsap.to(track, {
      x: () => -distance(),
      ease: 'none',
      scrollTrigger: {
        trigger: viewport,
        start: 'center center',
        end: () => `+=${distance()}`,
        pin: true,
        scrub: 0.8,
        invalidateOnRefresh: true,
        anticipatePin: 1,
        onUpdate: (self) => setActive(Math.round(self.progress * (items.length - 1))),
      },
    });

    // Profondeur : le visuel glisse légèrement à l'intérieur de son cadre
    items.forEach((item) => {
      const inner = $('.pv-frame__inner', item);
      gsap.fromTo(
        inner,
        { xPercent: 8, scale: 1.12 },
        {
          xPercent: -8,
          scale: 1.12,
          ease: 'none',
          scrollTrigger: { trigger: item, containerAnimation: tween, start: 'left right', end: 'right left', scrub: true },
        },
      );
      gsap.fromTo(
        $('.sel__body', item),
        { opacity: 0.25, x: 60 },
        {
          opacity: 1,
          x: 0,
          ease: 'power2.out',
          scrollTrigger: { trigger: item, containerAnimation: tween, start: 'left 85%', end: 'left 35%', scrub: true },
        },
      );
    });
    return () => gsap.set(track, { clearProps: 'transform' });
  });

  mm.add('(max-width: 960px)', () => {
    items.forEach((item, i) => {
      ScrollTrigger.create({
        trigger: item,
        start: 'top 60%',
        end: 'bottom 40%',
        onToggle: (self) => self.isActive && setActive(i),
      });
      gsap.fromTo(
        item,
        { opacity: 0, y: 48 },
        { opacity: 1, y: 0, duration: 1.1, ease: 'expo.out', scrollTrigger: { trigger: item, start: 'top 88%', once: true } },
      );
    });
  });

  // Fil reliant les trois axes de l'univers technique
  const wire = $('[data-wire]');
  if (wire) {
    wire.setAttribute('pathLength', '1');
    gsap.fromTo(
      wire,
      { strokeDasharray: 1, strokeDashoffset: 1 },
      {
        strokeDashoffset: 0,
        ease: 'none',
        scrollTrigger: { trigger: wire.closest('[data-universe]'), start: 'top 75%', end: 'center 55%', scrub: true },
      },
    );
  }
  $$('[data-axis]').forEach((axis, i) => {
    gsap.fromTo(
      axis,
      { opacity: 0, y: 40 },
      { opacity: 1, y: 0, duration: 1.2, delay: i * 0.12, ease: 'expo.out', scrollTrigger: { trigger: axis, start: 'top 85%', once: true } },
    );
  });
}
