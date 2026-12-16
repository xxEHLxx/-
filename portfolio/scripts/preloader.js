/**
 * preloader.js — typographic preloader (home, first visit of the session).
 * The counter follows real loading milestones (DOM, fonts, window load) and
 * is capped by settings.motion.preloader.maxDuration: it never blocks content.
 */
import { settings } from '../settings.js';
import { $, $$, env, pad } from './utilities.js';

const KEY = 'wl-preloaded';

export function runPreloader() {
  const root = document.documentElement;
  const node = $('.preloader');
  const conf = settings.motion.preloader;

  const done = () => {
    root.classList.remove('is-preloading');
    if (node) node.remove();
    try {
      sessionStorage.setItem(KEY, '1');
    } catch {
      /* ignore */
    }
  };

  if (!node || !root.classList.contains('is-preloading')) {
    node?.remove();
    return Promise.resolve();
  }
  if (!conf.enabled || !env.motion) {
    done();
    return Promise.resolve();
  }

  const { gsap } = env;
  const counter = $('[data-preloader-count]', node);
  const bar = $('.preloader__bar', node);
  const name = $('[data-preloader-name]', node);

  // Split the name into characters (visual only: the preloader is aria-hidden)
  const text = name.textContent.trim();
  name.innerHTML = [...text]
    .map((c) => `<span class="preloader__char">${c === ' ' ? '&nbsp;' : c}</span>`)
    .join('');
  const chars = $$('.preloader__char', name);

  const progress = { value: 0 };
  let target = 8;
  const render = () => {
    counter.textContent = pad(Math.round(progress.value), 3);
    bar.style.transform = `scaleX(${progress.value / 100})`;
  };

  const advance = (to) => {
    target = Math.max(target, to);
    gsap.to(progress, { value: target, duration: 0.6, ease: 'power2.out', onUpdate: render, overwrite: true });
  };

  // Name: wide/light → expanded/heavy, a nod to the variable axes of the identity
  gsap.set(chars, { yPercent: 110, '--wdth': 62, '--wght': 280 });
  chars.forEach((c) => {
    c.style.fontVariationSettings = "'wdth' var(--wdth), 'wght' var(--wght)";
  });
  gsap.to(chars, { yPercent: 0, duration: 0.9, ease: 'expo.out', stagger: 0.035, delay: 0.1 });
  gsap.to(chars, { '--wdth': 125, '--wght': 800, duration: 1.4, ease: 'power3.inOut', stagger: 0.02, delay: 0.35 });

  advance(28);
  const fonts = document.fonts ? document.fonts.ready.then(() => advance(64)) : Promise.resolve();
  const loaded =
    document.readyState === 'complete'
      ? Promise.resolve()
      : new Promise((r) => window.addEventListener('load', r, { once: true }));
  loaded.then(() => advance(86));

  const minimum = new Promise((r) => setTimeout(r, conf.minDuration));
  const maximum = new Promise((r) => setTimeout(r, conf.maxDuration));

  return Promise.race([Promise.all([fonts, loaded, minimum]), maximum]).then(
    () =>
      new Promise((resolve) => {
        gsap.to(progress, { value: 100, duration: 0.45, ease: 'power2.inOut', onUpdate: render, overwrite: true });
        gsap
          .timeline({ delay: 0.45, onComplete: done })
          .to(chars, { yPercent: -110, duration: 0.7, ease: 'expo.in', stagger: 0.015 })
          .to($('.preloader__inner', node), { autoAlpha: 0, duration: 0.3 }, '-=0.2')
          .add(resolve, '-=0.1')
          .to(node, { clipPath: 'inset(0% 0% 100% 0%)', duration: 0.9, ease: 'expo.inOut' }, '-=0.1');
      })
  );
}
