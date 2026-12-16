/**
 * app.js — entry point
 * ------------------------------------------------------------------
 * Renders the shared frame (header, menu, footer), then imports only the
 * module the current page needs, detected from <body data-page="…">.
 */
import { settings } from './settings.js';
import { env } from './scripts/utilities.js';
import { initAccessibility } from './scripts/accessibility.js';
import { renderHeader, renderFooter } from './scripts/navigation.js';
import { initMenu } from './scripts/menu.js';
import { initReveals } from './scripts/animations.js';

const root = document.documentElement;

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
  const { accent } = settings.theme;
  if (accent && /^#[0-9a-f]{3,8}$/i.test(accent) && !window.matchMedia('(prefers-color-scheme: dark)').matches) {
    root.style.setProperty('--accent', accent);
  }
  if (!settings.motion.enabled) {
    root.classList.remove('motion-ok');
    root.classList.add('motion-reduced');
  }
}

async function boot() {
  const page = env.page;
  applyTheme();
  initAccessibility();
  renderHeader(page);
  initMenu(page);
  renderFooter();

  const load = pageModules[page];
  if (load) {
    try {
      const mod = await load();
      await mod.init?.();
    } catch (error) {
      console.error('[portfolio] page module failed', error);
    }
  }

  initReveals();
  root.classList.add('js-booted');
}

boot().catch((error) => {
  console.error('[portfolio] boot failed', error);
  root.classList.remove('motion-ok');
});
