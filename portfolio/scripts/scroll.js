/**
 * scroll.js — Lenis smooth scrolling synchronised with GSAP's ticker and ScrollTrigger.
 * Native scrolling is kept on touch devices and when motion is reduced.
 */
import { settings } from '../settings.js';
import { env } from './utilities.js';

let lenis = null;
const listeners = new Set();

export function initScroll() {
  const { gsap, ScrollTrigger } = env;
  if (gsap && ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  const canSmooth = env.motion && typeof window.Lenis === 'function';

  if (canSmooth) {
    lenis = new window.Lenis({
      lerp: settings.motion.lenis.lerp,
      wheelMultiplier: settings.motion.lenis.wheelMultiplier,
      smoothWheel: true,
      syncTouch: false,
      autoRaf: false,
      anchors: false,
    });
    window.__lenis = lenis;

    lenis.on('scroll', (instance) => {
      ScrollTrigger?.update();
      emit(instance.scroll, instance.limit, instance.direction, instance.velocity);
    });

    gsap.ticker.add((time) => lenis.raf(time * 1000));
    gsap.ticker.lagSmoothing(0);
  } else {
    const onNative = () => {
      const limit = document.documentElement.scrollHeight - window.innerHeight;
      emit(window.scrollY, limit, 0, 0);
    };
    window.addEventListener('scroll', onNative, { passive: true });
  }

  // Same-page anchors go through Lenis so offsets stay consistent with the fixed header
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[href^="#"]');
    if (!link || link.classList.contains('skip-link')) return;
    const id = link.getAttribute('href').slice(1);
    if (!id) return;
    const target = document.getElementById(decodeURIComponent(id));
    if (!target) return;
    e.preventDefault();
    scrollToTarget(target);
    history.pushState(null, '', `#${id}`);
    if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  });

  // Refresh trigger positions once fonts are ready (metrics change)
  document.fonts?.ready.then(() => ScrollTrigger?.refresh());

  return lenis;
}

export function scrollToTarget(target, options = {}) {
  const offset = options.offset ?? -96;
  if (lenis) {
    lenis.scrollTo(target, { duration: 1.2, ...options, offset });
  } else {
    const top = typeof target === 'number' ? target : target.getBoundingClientRect().top + window.scrollY + offset;
    window.scrollTo({ top, behavior: env.reducedMotion ? 'auto' : 'smooth' });
  }
}

export function scrollToTop() {
  if (lenis) lenis.scrollTo(0, { duration: 1.4 });
  else window.scrollTo({ top: 0, behavior: env.reducedMotion ? 'auto' : 'smooth' });
}

export function stopScroll() {
  lenis?.stop();
  document.documentElement.classList.add('is-locked');
}

export function startScroll() {
  lenis?.start();
  document.documentElement.classList.remove('is-locked');
}

/** Subscribe to scroll updates: fn(scroll, limit, direction, velocity) */
export function onScroll(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function emit(scroll, limit, direction, velocity) {
  listeners.forEach((fn) => fn(scroll, limit, direction, velocity));
}

export const getLenis = () => lenis;
