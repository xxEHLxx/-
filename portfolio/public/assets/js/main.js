/**
 * Point d'entrée. Chaque module ne s'active que si les éléments
 * qu'il pilote sont présents sur la page.
 */
import { gsap, ScrollTrigger, hasGsap, motion, html } from './modules/env.js';
import { initScroll } from './modules/scroll.js';
import { initReveals } from './modules/reveal.js';
import { initCopy } from './modules/ui.js';
import { initProject } from './modules/project.js';
import { initSkills } from './modules/skills.js';
import { initAbout } from './modules/about.js';
import { initExplorer } from './modules/explorer.js';

if (hasGsap) gsap.registerPlugin(ScrollTrigger);

const safe = (fn) => {
  try {
    return fn();
  } catch (err) {
    console.error(err);
    return undefined;
  }
};

function boot() {
  safe(() => document.querySelectorAll('[data-year]').forEach((el) => (el.textContent = String(new Date().getFullYear()))));
  safe(initCopy);
  safe(initScroll);
  safe(initProject);
  safe(initSkills);
  safe(initAbout);
  safe(initExplorer);
  safe(initReveals);
  html.classList.add('is-ready');

  if (motion) {
    document.fonts?.ready.then(() => ScrollTrigger.refresh());
    window.addEventListener('load', () => ScrollTrigger.refresh());
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
