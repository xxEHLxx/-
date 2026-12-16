/** Environnement d'exécution partagé par tous les modules. */
const mq = (q) => window.matchMedia(q);

export const html = document.documentElement;
export const gsap = window.gsap;
export const ScrollTrigger = window.ScrollTrigger;
export const hasGsap = Boolean(gsap && ScrollTrigger);

export const reducedMotion = mq('(prefers-reduced-motion: reduce)').matches;
export const finePointer = mq('(hover: hover) and (pointer: fine)').matches;
export const isDesktop = () => mq('(min-width: 961px)').matches;

/** Animations actives : GSAP chargé et aucune préférence de réduction. */
export const motion = hasGsap && !reducedMotion;

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;

/** Bus d'événements minimal entre modules. */
const listeners = new Map();
export const on = (name, fn) => {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(fn);
};
export const emit = (name, detail) => listeners.get(name)?.forEach((fn) => fn(detail));
