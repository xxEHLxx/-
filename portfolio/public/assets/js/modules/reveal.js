import { gsap, ScrollTrigger, motion, $, $$, html } from './env.js';
import { splitLines, splitWords, revert } from './split.js';

const show = (els) => els.forEach((el) => (el.style.visibility = 'visible'));

/**
 * Entrée de page : mots du hero, titres découpés en lignes, éléments secondaires.
 * Appelée une fois l'intro ou le rideau terminés.
 */
export function playEntrance() {
  const heroWords = $$('[data-hero-word]');
  const heroItems = $$('[data-hero-item]');
  const titleLines = $$('[data-split-lines]').filter((el) => !el.closest('[data-footer]'));

  if (!motion) {
    show(titleLines);
    return;
  }

  const tl = gsap.timeline({ defaults: { ease: 'expo.out' } });

  if (heroWords.length) {
    gsap.set(heroWords, { y: 0, yPercent: 105 });
    tl.to(heroWords, { yPercent: 0, duration: 1.4, stagger: 0.12 }, 0);
  }

  titleLines.forEach((el, i) => {
    const lines = splitLines(el);
    el.style.visibility = 'visible';
    gsap.set(lines, { yPercent: 110 });
    tl.to(lines, { yPercent: 0, duration: 1.2, stagger: 0.09, onComplete: () => revert(el) }, 0.05 + i * 0.1);
  });

  if (heroItems.length) {
    tl.fromTo(heroItems, { opacity: 0, y: 18 }, { opacity: 1, y: 0, duration: 1.1, stagger: 0.07, clearProps: 'transform' }, 0.35);
  }
  return tl;
}

/** Révélations au défilement. */
export function initReveals() {
  if (!motion) {
    show($$('[data-split], [data-split-lines]'));
    return;
  }

  // Blocs simples : fondu + montée, par lots
  ScrollTrigger.batch('[data-reveal]', {
    start: 'top 88%',
    once: true,
    onEnter: (batch) =>
      gsap.fromTo(
        batch,
        { opacity: 0, y: 32 },
        { opacity: 1, y: 0, duration: 1.1, ease: 'expo.out', stagger: 0.08, clearProps: 'transform' },
      ),
  });

  // Titres de section : mots qui émergent de leur masque
  $$('[data-split]').forEach((el) => {
    const words = splitWords(el);
    el.style.visibility = 'visible';
    gsap.set(words, { yPercent: 110 });
    ScrollTrigger.create({
      trigger: el,
      start: 'top 86%',
      once: true,
      onEnter: () =>
        gsap.to(words, {
          yPercent: 0,
          duration: 1.1,
          ease: 'expo.out',
          stagger: 0.045,
          onComplete: () => revert(el),
        }),
    });
  });

  // Tracés SVG dessinés à l'apparition
  $$('.d-draw').forEach((path) => {
    let len = 1000;
    try {
      len = Math.ceil(path.getTotalLength());
    } catch {}
    path.style.setProperty('--len', len);
    ScrollTrigger.create({
      trigger: path.closest('svg') || path,
      start: 'top 85%',
      once: true,
      onEnter: () => gsap.to(path, { strokeDashoffset: 0, duration: 1.8, ease: 'power2.inOut', delay: 0.1 }),
    });
  });

  // Manifeste : les mots s'allument au rythme du défilement
  $$('[data-scrub-words]').forEach((el) => {
    const words = [];
    const walk = (node) => {
      Array.from(node.childNodes).forEach((c) => {
        if (c.nodeType === Node.TEXT_NODE) {
          const frag = document.createDocumentFragment();
          c.textContent.split(/(\s+)/).forEach((part) => {
            if (!part) return;
            if (/^\s+$/.test(part)) frag.appendChild(document.createTextNode(part));
            else {
              const s = document.createElement('span');
              s.className = 'scrub-word';
              s.textContent = part;
              frag.appendChild(s);
              words.push(s);
            }
          });
          node.replaceChild(frag, c);
        } else if (c.nodeType === Node.ELEMENT_NODE) walk(c);
      });
    };
    walk(el);
    ScrollTrigger.create({
      trigger: el,
      start: 'top 80%',
      end: 'bottom 45%',
      scrub: true,
      onUpdate: (self) => {
        const n = Math.round(self.progress * words.length);
        words.forEach((w, i) => w.classList.toggle('is-on', i < n));
      },
    });
  });

  // Parallaxe légère
  $$('[data-parallax]').forEach((el) => {
    const amount = parseFloat(el.dataset.parallax) || 10;
    gsap.fromTo(
      el,
      { yPercent: -amount },
      { yPercent: amount, ease: 'none', scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: true } },
    );
  });

  // Le pied de page : grand mot-symbole qui se compose au défilement
  const mark = $('.footer__wordmark');
  if (mark) {
    gsap.fromTo(
      mark.children,
      { yPercent: 60 },
      {
        yPercent: 0,
        ease: 'none',
        stagger: 0.1,
        scrollTrigger: { trigger: mark, start: 'top bottom', end: 'bottom bottom', scrub: true },
      },
    );
  }

  // Marquage « visible » pour les animations CSS internes aux visuels
  $$('.pv-frame, [data-chain]').forEach((el) =>
    ScrollTrigger.create({ trigger: el, start: 'top 75%', once: true, onEnter: () => el.classList.add('is-inview') }),
  );

  html.classList.add('reveals-ready');
}
