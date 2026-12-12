// Démarrage, routeur et mise en page.
import { h, icon, link, clear, api, store, can, vocab, go, setNavigator, applyTheme, applyMotion, reducedMotion, connectEvents, disconnectEvents, on, toastError, toast, num } from './core.js';
import { moduleIcon, errorBox } from './ui.js';

const ROUTES = [
  ['/', 'home', { layout: 'bare' }],
  ['/connexion', 'auth', { guest: true, mode: 'login', layout: 'bare' }],
  ['/inscription', 'auth', { guest: true, mode: 'create', layout: 'bare' }],
  ['/recuperation', 'auth', { guest: true, mode: 'reset', layout: 'bare' }],
  ['/auth/approve', 'approve', { layout: 'bare' }],
  ['/tableau-de-bord', 'dashboard', { auth: true, module: 'module.dashboard' }],
  ['/marketplace', 'marketplace', { module: 'module.marketplace' }],
  ['/marketplace/:slug', 'agent', { module: 'module.marketplace' }],
  ['/espace', 'space', { auth: true, module: 'module.workspace' }],
  ['/agents', 'agents', { auth: true, module: 'module.workspace' }],
  ['/agents/:id', 'installation', { auth: true, module: 'module.workspace' }],
  ['/atelier', 'studio', { auth: true, module: 'module.studio' }],
  ['/atelier/nouveau', 'studio-edit', { auth: true, module: 'module.studio' }],
  ['/atelier/:id', 'studio-edit', { auth: true, module: 'module.studio' }],
  ['/whatsapp', 'connections', { auth: true, module: 'module.connections' }],
  ['/connaissances', 'knowledge', { auth: true, module: 'module.knowledge' }],
  ['/activite', 'activity', { auth: true, module: 'module.activity' }],
  ['/ia', 'ai', { auth: true, module: 'module.ai' }],
  ['/parametres', 'settings', { auth: true, module: 'module.settings' }],
  ['/admin', 'admin', { auth: true, module: 'module.admin', perms: ['marketplace.moderate', 'users.manage', 'identity.manage', 'audit.read'] }]
];
const compiled = ROUTES.map(([path, page, opts]) => {
  const keys = [];
  const re = new RegExp(`^${path.replace(/:([a-z]+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}/?$`);
  return { path, page, opts, re, keys };
});
function match(pathname) {
  for (const r of compiled) {
    const m = r.re.exec(pathname);
    if (m) return { ...r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}

const NAV = [
  ['Piloter', [['module.dashboard', '/tableau-de-bord'], ['module.workspace', '/agents'], ['module.connections', '/whatsapp'], ['module.activity', '/activite']]],
  ['Découvrir et créer', [['module.marketplace', '/marketplace'], ['module.studio', '/atelier'], ['module.knowledge', '/connaissances']]],
  ['Réglages', [['module.ai', '/ia'], ['module.settings', '/parametres'], ['module.admin', '/admin']]]
];

const app = document.getElementById('app');
let shell = null; // { root, nav, main, page, links }
let cleanups = [];
let unseen = 0;

function themeButton() {
  const order = ['system', 'light', 'dark'];
  const labels = { system: 'Thème : automatique', light: 'Thème : clair', dark: 'Thème : sombre' };
  const icons = { system: 'monitor', light: 'sun', dark: 'moon' };
  const btn = h('button.btn.ghost.icon-only', { type: 'button' });
  const paint = () => { const p = localStorage.getItem('kewa-theme') || 'system'; btn.replaceChildren(icon(icons[p])); btn.setAttribute('aria-label', labels[p]); btn.title = labels[p]; };
  btn.addEventListener('click', async () => {
    const p = order[(order.indexOf(localStorage.getItem('kewa-theme') || 'system') + 1) % 3];
    applyTheme(p); paint();
    if (store.user) api('/api/account', { method: 'PATCH', body: { preferences: { theme: p } } }).catch(() => {});
  });
  paint();
  return btn;
}

function brand() {
  return link(store.user ? '/tableau-de-bord' : '/', { class: 'brand', 'aria-label': 'KEWA — accueil' },
    h('span.brand-mark', icon('leaf')), h('span', h('div.brand-name', 'KEWA'), h('div.brand-sub', 'Agents IA pour WhatsApp')));
}

function buildShell() {
  const nav = h('nav.sidenav', { 'aria-label': 'Navigation principale' });
  const main = h('div.main');
  const page = h('main.page#content', { tabindex: '-1' });
  const topbar = h('div.topbar',
    h('button.btn.ghost.icon-only.menu-btn', { type: 'button', 'aria-label': 'Ouvrir le menu', on: { click: () => root.classList.add('nav-open') } }, icon('menu')),
    h('div.spacer'),
    h('form', { role: 'search', on: { submit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); go(`/marketplace${q ? `?q=${encodeURIComponent(q)}` : ''}`); } } },
      h('div.input-wrap', { style: { width: 'min(320px, 46vw)' } }, icon('search', 's'), h('input.input', { name: 'q', type: 'search', placeholder: 'Rechercher un agent…', 'aria-label': 'Rechercher un agent' }))),
    themeButton(),
    link('/activite', { class: 'btn ghost icon-only', 'aria-label': 'Activité en direct', id: 'bell' }, icon('bell')));
  window.addEventListener('scroll', () => topbar.classList.toggle('scrolled', window.scrollY > 4), { passive: true });
  main.append(topbar, page);
  const root = h('div.shell', h('a.skip', { href: '#content' }, 'Aller au contenu'), nav, h('div.scrim', { on: { click: () => root.classList.remove('nav-open') } }), main);
  shell = { root, nav, main, page };
  renderNav();
  return root;
}

function renderNav() {
  if (!shell) return;
  const nav = clear(shell.nav);
  nav.appendChild(brand());
  const ws = store.workspace;
  nav.appendChild(link('/espace', { class: 'workspace-chip', 'aria-label': 'Espace personnel' },
    h('div.avatar.s.pal-okoume', icon('compass')),
    h('div', { style: { 'min-width': '0' } }, h('div.ws-label', ws && ws.label ? ws.label : (store.user.name || 'Mon espace')), h('div.ws-sub', ws && ws.origin ? ws.origin : 'Espace personnel'))));
  for (const [group, items] of NAV) {
    const visible = items.filter(([m]) => m !== 'module.admin' || ['marketplace.moderate', 'users.manage', 'identity.manage', 'audit.read'].some(can));
    if (!visible.length) continue;
    nav.appendChild(h('div.nav-group', group));
    for (const [m, href] of visible) {
      const v = vocab('module', m);
      nav.appendChild(link(href, { class: 'nav-link', dataset: { href }, title: v.functional || '' },
        icon(moduleIcon(m)),
        h('span.nl-text', h('span.nl-label', v.label), v.functional && v.functional !== v.label ? h('span.nl-sub', v.functional) : null)));
    }
  }
  nav.appendChild(h('div.nav-foot',
    link('/parametres', { class: 'nav-link' }, icon('user'), h('span.nl-text', h('span.nl-label', store.user.name || 'Mon compte'), h('span.nl-sub', store.user.email || ''))),
    h('button.nav-link', { type: 'button', style: { border: '0', background: 'none', cursor: 'pointer', width: '100%', 'text-align': 'left' }, on: { click: logout } }, icon('logout'), h('span', 'Se déconnecter'))));
  markActive();
}
function markActive() {
  if (!shell) return;
  const p = location.pathname;
  for (const a of shell.nav.querySelectorAll('.nav-link[data-href]')) {
    const href = a.dataset.href;
    const active = p === href || p.startsWith(`${href}/`) || (href === '/agents' && p === '/espace');
    if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
}
function publicTop() {
  return h('header.public-top', brand(), h('div.spacer'),
    link('/marketplace', { class: 'btn ghost' }, 'Marketplace'),
    themeButton(),
    store.user ? link('/tableau-de-bord', { class: 'btn primary' }, 'Mon espace')
      : [link('/connexion', { class: 'btn ghost' }, 'Connexion'), link('/inscription', { class: 'btn primary' }, 'Créer un compte')]);
}

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* session déjà close */ }
  store.user = null; store.workspace = null; shell = null; disconnectEvents();
  go('/');
}

// ---------- Rendu d'une route ----------
let navToken = 0;
async function render() {
  const token = ++navToken;
  for (const fn of cleanups) { try { fn(); } catch (e) { /* ignoré */ } }
  cleanups = [];
  const url = new URL(location.href);
  const m = match(url.pathname);
  if (!m) return show(h('div.page', h('div.empty', h('div.em-icon', icon('compass')), h('h3', 'Page introuvable'), h('p', 'Ce chemin ne mène nulle part.'), link('/', { class: 'btn primary' }, 'Retour à l’accueil'))), 'bare');
  if (m.opts.auth && !store.user) return go(`/connexion?next=${encodeURIComponent(url.pathname + url.search)}`, { replace: true });
  if (m.opts.guest && store.user) return go(url.searchParams.get('next') || '/tableau-de-bord', { replace: true });
  if (m.opts.perms && !m.opts.perms.some(can)) return go('/tableau-de-bord', { replace: true });
  const layout = m.opts.layout === 'bare' ? 'bare' : store.user ? 'shell' : 'public';
  const ctx = { params: m.params, query: url.searchParams, opts: m.opts, cleanup: (fn) => cleanups.push(fn), rerender: () => render() };
  let mod;
  try { mod = await import(`./pages/${m.page}.js`); } catch (e) { return show(h('div.page', errorBox(new Error('Chargement de la page impossible. Rechargez.'), () => location.reload())), layout); }
  let view;
  try { view = await mod.default(ctx); } catch (e) { if (token !== navToken) return; view = h('div', errorBox(e, () => render())); }
  if (token !== navToken) return;
  show(view, layout);
  const v = m.opts.module ? vocab('module', m.opts.module) : null;
  document.title = v ? `${v.label} · KEWA` : 'KEWA — agents IA pour WhatsApp';
}

function show(view, layout) {
  const swap = () => {
    if (layout === 'shell') {
      if (!shell || !app.contains(shell.root)) { clear(app); app.appendChild(buildShell()); }
      shell.root.classList.remove('nav-open');
      clear(shell.page).appendChild(view);
      markActive();
    } else {
      shell = null;
      clear(app);
      if (layout === 'public') app.appendChild(h('div', publicTop(), h('main.page#content', { tabindex: '-1' }, view)));
      else app.appendChild(view);
    }
  };
  if (document.startViewTransition && !reducedMotion()) document.startViewTransition(swap); else swap();
}

function navigate(path, { replace = false } = {}) {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) { location.href = path; return; }
  if (replace) history.replaceState({}, '', url); else if (url.href !== location.href) history.pushState({}, '', url);
  if (!replace) window.scrollTo({ top: 0, behavior: 'instant' });
  render();
}
setNavigator(navigate);
window.addEventListener('popstate', () => render());

// ---------- Session ----------
export async function refreshSession() {
  const s = await api('/auth/session').catch(() => ({ authenticated: false }));
  store.user = s.authenticated ? s.user : null;
  if (store.user) {
    if (store.user.preferences && store.user.preferences.theme) applyTheme(store.user.preferences.theme);
    if (store.user.preferences && typeof store.user.preferences.reducedMotion === 'boolean') applyMotion(store.user.preferences.reducedMotion);
    connectEvents();
    api('/api/identity/workspace').then((r) => { store.workspace = r.workspace; renderNav(); }).catch(() => {});
  } else disconnectEvents();
  return store.user;
}
export function updateNav() { renderNav(); }

async function boot() {
  applyTheme(); applyMotion();
  const [, voc, health] = await Promise.all([
    refreshSession(),
    api('/api/identity/vocabulary').catch(() => null),
    api('/api/health').catch(() => null)
  ]);
  if (voc) { store.vocab = voc.vocabulary; store.aiReady = voc.aiReady; }
  store.health = health;
  if (health && health.configured === false) {
    const bar = h('div.notice.warn', { style: { 'border-radius': '0', border: '0' } }, icon('alert'), h('div', 'Configuration serveur incomplète : renseignez Supabase et les secrets dans settings.js, puis redémarrez KEWA.'));
    document.body.prepend(bar);
  }
  on('activity', (ev) => {
    if (location.pathname !== '/activite') {
      unseen++;
      const bell = document.getElementById('bell');
      if (bell && !bell.querySelector('.badge')) bell.appendChild(h('span.badge'));
      const b = bell && bell.querySelector('.badge'); if (b) b.textContent = unseen > 99 ? '99+' : num(unseen);
    }
    if (ev.level === 'warn' || ev.level === 'error') toast(ev.message, ev.level === 'error' ? 'err' : 'info');
  });
  on('notify', (ev) => toast(ev.text, 'info', 7000));
  window.addEventListener('kewa:seen', () => { unseen = 0; const b = document.querySelector('#bell .badge'); if (b) b.remove(); });
  await render();
}
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.name === 'AbortError') return; if (e.reason && e.reason.status) toastError(e.reason); });
boot();
