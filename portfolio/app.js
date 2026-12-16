/**
 * app.js — WARREN LIONEL® entry point
 * ------------------------------------------------------------------
 * Initialises shared features, detects the current page from
 * <body data-page="…"> and imports only the module that page needs.
 *
 * Boot order
 *  1. theme + accessibility layer
 *  2. header, menu, footer (rendered from data)
 *  3. scroll (Lenis ⇄ GSAP ticker ⇄ ScrollTrigger)
 *  4. page module renders its dynamic content
 *  5. reveal system scans the document
 *  6. preloader (home, first visit) or arrival transition → page intro
 */
import { settings } from './settings.js';
import { env } from './scripts/utilities.js';
import { initAccessibility } from './scripts/accessibility.js';
import { renderHeader, renderFooter, initReadProgress } from './scripts/navigation.js';
import { initMenu } from './scripts/menu.js';
import { initScroll } from './scripts/scroll.js';
import { initTransitions, arrive } from './scripts/transitions.js';
import { initInteractions } from './scripts/interactions.js';
import { initAnimations, playIntro } from './scripts/animations.js';

const root = document.documentElement;
root.classList.add('js-booted');

const pageModules = {
  home: () => import('./scripts/home.js'),
  projects: () => import('./scripts/projects.js'),
  project: () => import('./scripts/project-detail.js'),
  about: () => import('./scripts/about.js'),
  experience: () => import('./scripts/timeline.js'),
  contact: () => import('./scripts/contact.js'),
  lab: () => import('./scripts/lab.js'),
  error: () => import('./scripts/error.js'),
};

function applyTheme() {
  const map = {
    ink: '--ink',
    coal: '--coal',
    graphite: '--graphite',
    slate: '--slate',
    paper: '--paper',
    paperDeep: '--paper-deep',
    accent: '--accent',
    accentInk: '--accent-ink',
  };
  Object.entries(settings.theme.colors).forEach(([key, value]) => {
    if (map[key] && value) root.style.setProperty(map[key], value);
  });
}

function syncMotionClasses() {
  // Libraries missing or motion disabled → never keep content hidden
  if (!window.gsap || !settings.motion.enabled) root.classList.remove('motion-ok', 'is-preloading', 'is-arriving');
  if (env.reducedMotion) root.classList.add('motion-reduced');
}

async function boot() {
  const page = env.page;
  applyTheme();
  syncMotionClasses();
  initAccessibility();

  renderHeader(page);
  initMenu(page);
  renderFooter();
  initScroll();
  initTransitions();
  initReadProgress();

  let pageModule = null;
  const load = pageModules[page];
  if (load) {
    try {
      pageModule = await load();
      await pageModule.init?.();
    } catch (error) {
      console.error('[WL] page module failed', error);
    }
  }

  initInteractions();
  initAnimations();

  if (env.motion && env.finePointer && settings.motion.cursor.enabled) {
    import('./scripts/cursor.js').then((m) => m.initCursor());
  }

  // Entrance: preloader on the home page (first visit), arrival cover elsewhere
  if (page === 'home') {
    const { runPreloader } = await import('./scripts/preloader.js');
    await runPreloader();
  }
  await arrive();

  if (pageModule?.intro) pageModule.intro();
  else playIntro();

  env.ScrollTrigger?.refresh();
}

boot().catch((error) => {
  console.error('[WL] boot failed', error);
  root.classList.remove('motion-ok', 'is-preloading', 'is-arriving');
});
