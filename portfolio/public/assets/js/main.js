/**
 * Point d'entrée. Chaque module est autonome et ne s'active que si les
 * éléments qu'il pilote sont présents sur la page.
 */
import { gsap, ScrollTrigger, hasGsap, motion, html } from './modules/env.js';
import { initScroll } from './modules/scroll.js';
import { initTransitions, playArrival } from './modules/transitions.js';
import { playIntro } from './modules/intro.js';
import { playEntrance, initReveals } from './modules/reveal.js';
import { initCursor, initMenu, initCopy, initClocks, initToTop, initMagnetic } from './modules/ui.js';
import { initField } from './modules/field.js';
import { initHome } from './modules/home.js';
import { initGallery } from './modules/gallery.js';
import { initProject } from './modules/project.js';
import { initSkills } from './modules/skills.js';
import { initAbout } from './modules/about.js';

if (hasGsap) gsap.registerPlugin(ScrollTrigger);

const safe = (fn, ...args) => {
  try {
    return fn(...args);
  } catch (err) {
    console.error(err);
    return undefined;
  }
};

async function boot() {
  // Interface fonctionnelle, avec ou sans animations
  safe(initMenu);
  safe(initCopy);
  safe(initClocks);
  safe(initToTop);
  safe(initScroll);
  safe(initTransitions);
  safe(initCursor);
  safe(initMagnetic);

  const field = safe(initField);

  // Modules de page (les déclencheurs de défilement sont créés avant l'entrée)
  safe(initHome);
  safe(initGallery);
  safe(initProject);
  safe(initSkills);
  safe(initAbout);
  safe(initReveals);

  html.classList.add('is-ready');

  // Chorégraphie d'entrée : intro (1re visite) ou rideau (navigation interne)
  const introPlayed = await safe(playIntro);
  if (!introPlayed) await safe(playArrival);
  safe(playEntrance);
  if (field) field.grow(gsap);

  if (motion) {
    // Recalcul des positions une fois les polices chargées et l'entrée lancée
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    window.addEventListener('load', () => ScrollTrigger.refresh());
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
