import { gsap, ScrollTrigger, motion, $, $$, html, emit } from './env.js';

let lenis = null;

export const getLenis = () => lenis;

/** Défilement doux (Lenis) synchronisé avec ScrollTrigger. */
export function initScroll() {
  if (motion && window.Lenis) {
    lenis = new window.Lenis({
      duration: 1.15,
      easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      smoothWheel: true,
      wheelMultiplier: 1,
      anchors: false,
    });
    lenis.on('scroll', ScrollTrigger.update);
    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  }

  // Liens d'ancre internes à la page
  $$('a[href^="#"]').forEach((a) => {
    a.addEventListener('click', (e) => {
      const id = a.getAttribute('href').slice(1);
      const target = id && document.getElementById(id);
      if (!target) return;
      e.preventDefault();
      scrollToEl(target);
      history.replaceState(null, '', `#${id}`);
    });
  });

  initHeader();
  initProgress();
}

export function scrollToEl(target, { offset = -90 } = {}) {
  if (lenis) {
    lenis.scrollTo(target, { offset, duration: 1.4 });
  } else {
    const y = target.getBoundingClientRect().top + window.scrollY + offset;
    window.scrollTo({ top: y, behavior: motion ? 'smooth' : 'auto' });
  }
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { duration: 1.6 });
  else window.scrollTo({ top: 0, behavior: motion ? 'smooth' : 'auto' });
  const main = $('#contenu');
  main?.focus({ preventScroll: true });
}

export const stopScroll = () => {
  lenis?.stop();
  html.style.overflow = 'hidden';
};
export const startScroll = () => {
  lenis?.start();
  html.style.overflow = '';
};

/** En-tête : fond au défilement, masqué en descendant, réaffiché en remontant. */
function initHeader() {
  const header = $('[data-header]');
  if (!header) return;
  let last = window.scrollY;
  let ticking = false;
  const update = () => {
    const y = window.scrollY;
    header.classList.toggle('is-scrolled', y > 24);
    const menuOpen = html.classList.contains('menu-open');
    if (!menuOpen && y > 240 && y > last + 4) header.classList.add('is-hidden');
    else if (y < last - 4 || y < 240 || menuOpen) header.classList.remove('is-hidden');
    last = y;
    ticking = false;
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  // Un élément focalisé au clavier doit toujours rester visible
  header.addEventListener('focusin', () => header.classList.remove('is-hidden'));
  update();
}

/** Barre de progression de lecture. */
function initProgress() {
  const bar = $('[data-progress]');
  if (!bar) return;
  let ticking = false;
  const update = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    const p = max > 0 ? window.scrollY / max : 0;
    bar.style.transform = `scaleX(${p.toFixed(4)})`;
    emit('progress', p);
    ticking = false;
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(update);
      }
    },
    { passive: true },
  );
  update();
}
