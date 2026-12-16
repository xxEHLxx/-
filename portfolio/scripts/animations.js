/**
 * animations.js — declarative motion system built on GSAP + ScrollTrigger.
 *
 *   data-reveal="words"        masked word reveal (titles, leads)
 *   data-reveal="chars"        masked character reveal (display titles)
 *   data-reveal="fade" | "up"  opacity + translate
 *   data-reveal="line"         horizontal rule drawing
 *   data-reveal="clip"         image/visual unmasking
 *   data-reveal="stagger"      children appear one after another
 *   data-reveal="scrub-words"  words light up with scroll (manifesto)
 *   data-delay="0.2"           extra delay (s)
 *   data-parallax="0.15"       vertical parallax, scrubbed
 *   data-draw                  SVG strokes drawn on enter
 *
 * Elements inside [data-intro] are revealed by playIntro() (page entrance)
 * instead of on scroll. Without motion, nothing is hidden at any point.
 */
import { $$, env } from './utilities.js';

const prepared = new WeakSet();
const introQueue = [];

/* ------------------------------------------------------------------------
 * Text splitting — keeps inline elements (<em>, <a>, <br>) intact
 * ---------------------------------------------------------------------- */

function splitNode(node, mode) {
  const units = [];
  const walk = (parent) => {
    Array.from(parent.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) {
            frag.appendChild(document.createTextNode(' '));
            return;
          }
          const mask = document.createElement('span');
          mask.className = 'split-mask';
          if (mode === 'chars') {
            [...part].forEach((ch) => {
              const c = document.createElement('span');
              c.className = 'split-unit split-char';
              c.textContent = ch;
              mask.appendChild(c);
              units.push(c);
            });
          } else if (mode === 'plain') {
            mask.className = 'split-word';
            mask.textContent = part;
            units.push(mask);
          } else {
            const w = document.createElement('span');
            w.className = 'split-unit';
            w.textContent = part;
            mask.appendChild(w);
            units.push(w);
          }
          frag.appendChild(mask);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && child.tagName !== 'BR' && !child.classList.contains('sr-only')) {
        walk(child);
      }
    });
  };

  if (mode === 'chars') {
    // Screen readers get the intact text; the split copy is presentational
    const label = node.textContent.replace(/\s+/g, ' ').trim();
    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');
    while (node.firstChild) visual.appendChild(node.firstChild);
    const sr = document.createElement('span');
    sr.className = 'sr-only';
    sr.textContent = label;
    node.append(sr, visual);
    walk(visual);
  } else {
    walk(node);
  }
  return units;
}

/* ------------------------------------------------------------------------
 * Tween factories (paused, played on enter or by the intro)
 * ---------------------------------------------------------------------- */

function buildTween(node) {
  const { gsap } = env;
  const type = node.dataset.reveal;
  const delay = parseFloat(node.dataset.delay || 0);
  const done = () => node.classList.add('is-revealed');

  switch (type) {
    case 'words':
    case 'chars': {
      const units = splitNode(node, type);
      gsap.set(units, { yPercent: 115 });
      node.classList.add('is-split');
      return gsap.to(units, {
        yPercent: 0,
        duration: type === 'chars' ? 1.15 : 1.05,
        ease: 'expo.out',
        stagger: type === 'chars' ? 0.022 : 0.035,
        delay,
        paused: true,
        onComplete: done,
      });
    }
    case 'line':
      return gsap.fromTo(
        node,
        { scaleX: 0, autoAlpha: 1, transformOrigin: 'left center' },
        { scaleX: 1, duration: 1.4, ease: 'expo.inOut', delay, paused: true, onComplete: done }
      );
    case 'clip': {
      const inner = node.querySelector('img, svg, [data-clip-inner]');
      const tl = gsap.timeline({ paused: true, delay, onComplete: done });
      tl.fromTo(
        node,
        { clipPath: 'inset(100% 0% 0% 0%)', autoAlpha: 1 },
        { clipPath: 'inset(0% 0% 0% 0%)', duration: 1.3, ease: 'expo.inOut' }
      );
      if (inner) tl.fromTo(inner, { scale: 1.25 }, { scale: 1, duration: 1.6, ease: 'expo.out' }, 0.1);
      return tl;
    }
    case 'stagger': {
      const children = Array.from(node.children);
      gsap.set(node, { autoAlpha: 1 });
      return gsap.fromTo(
        children,
        { autoAlpha: 0, y: 36 },
        { autoAlpha: 1, y: 0, duration: 1, ease: 'expo.out', stagger: 0.08, delay, paused: true, onComplete: done }
      );
    }
    case 'up':
      return gsap.fromTo(
        node,
        { autoAlpha: 0, y: 80 },
        { autoAlpha: 1, y: 0, duration: 1.3, ease: 'expo.out', delay, paused: true, onComplete: done }
      );
    case 'fade':
    default:
      return gsap.fromTo(
        node,
        { autoAlpha: 0, y: 28 },
        { autoAlpha: 1, y: 0, duration: 1.1, ease: 'expo.out', delay, paused: true, onComplete: done }
      );
  }
}

function bindScrubWords(node) {
  const { gsap } = env;
  const words = splitNode(node, 'plain');
  node.classList.add('is-split');
  gsap.set(words, { opacity: 0.14 });
  gsap.to(words, {
    opacity: 1,
    ease: 'none',
    stagger: 0.1,
    scrollTrigger: {
      trigger: node,
      start: 'top 80%',
      end: 'bottom 45%',
      scrub: 0.6,
    },
  });
}

function bindDraw(svg) {
  const { gsap } = env;
  const paths = $$('path, line, polyline, circle, rect', svg).filter((p) => !p.hasAttribute('data-no-draw'));
  paths.forEach((p) => {
    const length = typeof p.getTotalLength === 'function' ? p.getTotalLength() : 0;
    if (!length) return;
    p.style.strokeDasharray = `${length}`;
    p.style.strokeDashoffset = `${length}`;
  });
  gsap.to(paths, {
    strokeDashoffset: 0,
    duration: 1.4,
    ease: 'power3.inOut',
    stagger: { amount: Math.min(0.8, paths.length * 0.04) },
    scrollTrigger: { trigger: svg, start: 'top 85%', once: true },
  });
}

/* ------------------------------------------------------------------------
 * Public API
 * ---------------------------------------------------------------------- */

export function initAnimations(scope = document) {
  if (!env.motion) return;
  const { gsap, ScrollTrigger } = env;

  $$('[data-reveal]', scope).forEach((node) => {
    if (prepared.has(node)) return;
    prepared.add(node);

    if (node.dataset.reveal === 'scrub-words') {
      bindScrubWords(node);
      return;
    }

    const tween = buildTween(node);
    if (node.closest('[data-intro]') && !node.closest('[data-intro]').dataset.introPlayed) {
      introQueue.push(tween);
      return;
    }
    ScrollTrigger.create({
      trigger: node,
      start: node.dataset.start || 'top 88%',
      once: true,
      onEnter: () => tween.play(),
    });
  });

  $$('[data-parallax]', scope).forEach((node) => {
    if (prepared.has(node)) return;
    prepared.add(node);
    const amount = parseFloat(node.dataset.parallax) || 0.15;
    gsap.fromTo(
      node,
      { yPercent: -amount * 50 },
      {
        yPercent: amount * 50,
        ease: 'none',
        scrollTrigger: { trigger: node.parentElement, start: 'top bottom', end: 'bottom top', scrub: true },
      }
    );
  });

  $$('svg[data-draw]', scope).forEach((svg) => {
    if (prepared.has(svg)) return;
    prepared.add(svg);
    bindDraw(svg);
  });
}

/** Page entrance: plays every [data-intro] reveal, in document order. */
export function playIntro({ stagger = 0.09, delay = 0 } = {}) {
  if (!env.motion) return null;
  const { gsap } = env;
  $$('[data-intro]').forEach((n) => {
    n.dataset.introPlayed = '1';
  });
  const tl = gsap.timeline({ delay });
  introQueue.splice(0).forEach((tween, i) => {
    tl.add(() => tween.play(), i * stagger);
  });
  return tl;
}

/** Re-scan a container after dynamic rendering (project pages, filters). */
export function refreshAnimations(scope) {
  initAnimations(scope);
  env.ScrollTrigger?.refresh();
}
