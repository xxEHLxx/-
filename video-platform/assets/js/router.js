/**
 * Routeur côté navigateur (History API). Chaque page est un module chargé à la demande
 * qui exporte par défaut : async (ctx) => ({ title, node, destroy?, layout? }).
 */
import { h, clear, icon } from './dom.js';
import { state } from './state.js';
import { ApiError } from './api.js';
import { closeMenu } from './ui.js';

const ROUTES = [
  ['/', 'home'],
  ['/trending', 'trending'],
  ['/categories', 'categories'],
  ['/category/:slug', 'category'],
  ['/search', 'search'],
  ['/watch/:id', 'watch'],
  ['/c/:slug', 'channel'],
  ['/u/:username', 'profile'],
  ['/playlist/:id', 'playlist'],
  ['/subscriptions', 'subscriptions', { auth: true }],
  ['/history', 'history', { auth: true }],
  ['/watch-later', 'watch-later', { auth: true }],
  ['/playlists', 'playlists', { auth: true }],
  ['/notifications', 'notifications', { auth: true }],
  ['/upload', 'upload', { auth: true }],
  ['/studio', 'studio', { auth: true }],
  ['/studio/videos/:id', 'studio-video', { auth: true }],
  ['/settings', 'settings', { auth: true }],
  ['/settings/:section', 'settings', { auth: true }],
  ['/account/moderation', 'settings', { auth: true, params: { section: 'moderation' } }],
  ['/login', 'login', { guest: true }],
  ['/signup', 'signup', { guest: true }],
  ['/forgot-password', 'forgot', { guest: true }],
  ['/reset-password', 'reset'],
  ['/help', 'help'],
  ['/terms', 'legal', { params: { doc: 'terms' } }],
  ['/privacy', 'legal', { params: { doc: 'privacy' } }],
  ['/rules', 'legal', { params: { doc: 'rules' } }],
  ['/legal', 'legal', { params: { doc: 'legal' } }],
].map(([pattern, page, opts = {}]) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
  return { re, keys, page, ...opts };
});

let current = null; // { page, path }
let navId = 0;
const afterNav = new Set();
export const onNavigate = (fn) => afterNav.add(fn);

export function match(pathname) {
  for (const r of ROUTES) {
    const m = r.re.exec(pathname);
    if (m) {
      const params = { ...(r.params || {}) };
      r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { route: r, params };
    }
  }
  return null;
}

export function navigate(to, { replace = false, state: st = null } = {}) {
  const url = new URL(to, location.origin);
  if (url.origin !== location.origin) { location.href = url.href; return; }
  if (replace) history.replaceState(st, '', url.pathname + url.search + url.hash);
  else history.pushState(st, '', url.pathname + url.search + url.hash);
  render();
}

export function currentPath() { return location.pathname + location.search; }

function loadingView() {
  return h('div.loading-block', { 'aria-busy': 'true' }, h('div.spinner', { role: 'progressbar', 'aria-label': 'Chargement' }));
}

export function errorView(err) {
  if (err instanceof ApiError && err.status === 404) return notFoundView(err.message);
  return h('div.empty',
    h('div.art', icon('warning')),
    h('h2', 'Impossible d’afficher cette page'),
    h('p', err?.message || 'Une erreur inattendue est survenue.'),
    h('button.btn.btn-primary', { type: 'button', onclick: () => render() }, 'Réessayer'));
}

export function notFoundView(message) {
  return h('div.not-found',
    h('div.code', '404'),
    h('h1', 'Cette page n’existe pas'),
    h('p.muted', message && !/^Point d/.test(message) ? message : 'Le lien est peut-être erroné, ou le contenu a été supprimé ou rendu privé.'),
    h('div.row', { style: { justifyContent: 'center' } }, h('a.btn.btn-primary', { href: '/' }, 'Retour à l’accueil'), h('a.btn.btn-outline', { href: '/search' }, 'Rechercher')));
}

export async function render() {
  const id = ++navId;
  const view = document.getElementById('view');
  const url = new URL(location.href);
  closeMenu();
  document.body.classList.remove('drawer-open', 'search-open');

  const found = match(url.pathname);
  const prev = current;
  current = null;
  if (prev?.page?.destroy) {
    try { prev.page.destroy({ nextPath: url.pathname }); } catch (err) { console.error(err); }
  }
  document.body.classList.remove('cinema', 'no-sidebar');

  if (!found) {
    clear(view).append(notFoundView());
    document.title = `Page introuvable — ${state.config?.brand?.name || 'Ondo'}`;
    finish(url);
    return;
  }
  if (found.route.auth && !state.user) {
    navigate(`/login?next=${encodeURIComponent(url.pathname + url.search)}`, { replace: true });
    return;
  }
  if (found.route.guest && state.user) {
    navigate(url.searchParams.get('next')?.startsWith('/') ? url.searchParams.get('next') : '/', { replace: true });
    return;
  }

  const slow = setTimeout(() => { if (id === navId) clear(view).append(loadingView()); }, 120);
  let page;
  try {
    const mod = await import(`/pages/${found.route.page}.js`);
    page = await mod.default({ params: found.params, query: url.searchParams, url, isCurrent: () => id === navId });
  } catch (err) {
    clearTimeout(slow);
    if (id !== navId) return;
    console.error(err);
    clear(view).append(errorView(err));
    document.title = state.config?.brand?.name || 'Ondo';
    finish(url);
    return;
  }
  clearTimeout(slow);
  if (id !== navId) { page?.destroy?.({ nextPath: location.pathname }); return; }
  current = { page, path: url.pathname };
  clear(view).append(page.node);
  if (page.layout === 'no-sidebar') document.body.classList.add('no-sidebar');
  const brand = state.config?.brand?.name || 'Ondo';
  document.title = page.title ? `${page.title} — ${brand}` : `${brand} — ${state.config?.brand?.tagline || ''}`;
  finish(url, page);
}

function finish(url, page) {
  if (!history.state?.keepScroll && !url.hash) window.scrollTo(0, 0);
  if (url.hash && url.hash.length > 1) document.getElementById(url.hash.slice(1))?.scrollIntoView();
  if (!page?.keepFocus) document.getElementById('main').focus({ preventScroll: true });
  for (const fn of afterNav) fn(url);
}

/** Intercepte les clics sur les liens internes. */
export function startRouter() {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download') || a.dataset.external !== undefined) return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || /^(mailto|tel):/.test(href)) return;
    const url = new URL(href, location.href);
    if (url.origin !== location.origin || url.pathname.startsWith('/api/') || url.pathname.startsWith('/assets/')) return;
    e.preventDefault();
    if (url.pathname === location.pathname && url.search === location.search && url.hash) {
      document.getElementById(url.hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    navigate(url.href);
  });
  window.addEventListener('popstate', () => render());
  return render();
}
