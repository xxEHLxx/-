// Démarrage, routeur et mise en page.
import { h, icon, link, clear, fill, api, store, can, vocab, go, setNavigator, applyTheme, applyMotion, reducedMotion, connectEvents, disconnectEvents, on, toastError, toast, num } from './core.js';
import { errorBox } from './ui.js';
import { logo } from './brand.js';
import { sitePage } from './site.js';

const ADMIN_PERMS = ['marketplace.moderate', 'users.manage', 'identity.manage', 'audit.read', 'agents.curate'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUTES = [
  ['/', 'home', { layout: 'site', bare: true }],
  ['/connexion', 'auth', { guest: true, mode: 'login', layout: 'bare' }],
  ['/inscription', 'auth', { guest: true, mode: 'create', layout: 'bare' }],
  ['/recuperation', 'auth', { guest: true, mode: 'reset', layout: 'bare' }],
  ['/auth/approve', 'approve', { layout: 'bare' }],
  ['/confidentialite', 'legal', { layout: 'site', doc: 'privacy', title: 'Confidentialité' }],
  ['/conditions', 'legal', { layout: 'site', doc: 'terms', title: 'Conditions d’utilisation' }],
  ['/tableau-de-bord', 'dashboard', { auth: true, module: 'module.dashboard', title: 'Tableau de bord' }],
  ['/marketplace', 'marketplace', { module: 'module.marketplace', title: 'Marketplace' }],
  ['/marketplace/:slug', null, { redirect: (p) => `/agents/${encodeURIComponent(p.slug)}` }],
  ['/agents', null, { redirect: () => (store.user ? '/mes-agents' : '/marketplace') }],
  ['/agents/:slug', 'agent', { module: 'module.marketplace', redirect: (p) => (UUID.test(p.slug) ? `/mes-agents/${p.slug}` : null) }],
  ['/espace', 'space', { auth: true, module: 'module.workspace', title: 'Profil' }],
  ['/mes-agents', 'agents', { auth: true, module: 'module.workspace', title: 'Mes agents' }],
  ['/mes-agents/:id', 'installation', { auth: true, module: 'module.workspace', title: 'Mes agents' }],
  ['/atelier', 'studio', { auth: true, module: 'module.studio' }],
  ['/atelier/nouveau', 'studio-edit', { auth: true, module: 'module.studio' }],
  ['/atelier/:id', 'studio-edit', { auth: true, module: 'module.studio' }],
  ['/whatsapp', 'connections', { auth: true, module: 'module.connections', title: 'WhatsApp' }],
  ['/moderation', 'moderation', { auth: true, module: 'module.connections', perms: ['groups.moderate'], title: 'Groupes et modération' }],
  ['/connaissances', 'knowledge', { auth: true, module: 'module.knowledge' }],
  ['/activite', 'activity', { auth: true, module: 'module.activity', title: 'Activité' }],
  ['/ia', 'ai', { auth: true, module: 'module.ai' }],
  ['/parametres', 'settings', { auth: true, module: 'module.settings', title: 'Paramètres' }],
  ['/admin', 'admin', { auth: true, module: 'module.admin', perms: ADMIN_PERMS, title: 'Administration' }]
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

// Navigation privée : libellés fixes pour les rubriques essentielles, entrées filtrées par permission.
const NAV = [
  ['Piloter', [
    { href: '/tableau-de-bord', label: 'Tableau de bord', icon: 'gauge' },
    { href: '/mes-agents', label: 'Mes agents', icon: 'bot', also: ['/espace'] },
    { href: '/whatsapp', label: 'WhatsApp', icon: 'whatsapp', perm: 'whatsapp.connect' },
    { href: '/moderation', label: 'Groupes', icon: 'users', perm: 'groups.moderate' },
    { href: '/activite', label: 'Activité', icon: 'pulse', bell: true }]],
  ['Découvrir et créer', [
    { href: '/marketplace', label: 'Marketplace', icon: 'store', also: ['/agents'] },
    { href: '/atelier', label: 'Atelier', icon: 'wand', perm: 'agents.create', hint: 'module.studio' },
    { href: '/connaissances', label: 'Connaissances', icon: 'book', hint: 'module.knowledge' }]],
  ['Réglages', [
    { href: '/ia', label: 'Modèles IA', icon: 'cpu', hint: 'module.ai' },
    { href: '/parametres', label: 'Paramètres', icon: 'settings' },
    { href: '/admin', label: 'Administration', icon: 'shield', perms: ADMIN_PERMS }]]
];
const TABS = [['/tableau-de-bord', 'Accueil', 'gauge'], ['/mes-agents', 'Agents', 'bot'], ['/marketplace', 'Explorer', 'store'], ['/whatsapp', 'WhatsApp', 'whatsapp']];
const visibleItem = (it) => (!it.perm || can(it.perm)) && (!it.perms || it.perms.some(can));
const labelOf = (it) => (typeof it.label === 'function' ? it.label() : it.label);

const app = document.getElementById('app');
let shell = null; // { root, nav, main, page, tabbar, scroll, indicator }
let cleanups = [];
let unseen = 0;
const svgNode = (markup) => { const t = document.createElement('template'); t.innerHTML = markup; return t.content.firstElementChild; };

function themeButton() {
  const order = ['light', 'dark', 'system'];
  const labels = { system: 'Thème : automatique', light: 'Thème : clair', dark: 'Thème : sombre' };
  const icons = { system: 'monitor', light: 'sun', dark: 'moon' };
  const btn = h('button.btn.ghost.icon-only', { type: 'button' });
  const paint = () => { const p = localStorage.getItem('kewa-theme') || 'light'; fill(btn, icon(icons[p] || 'sun')); btn.setAttribute('aria-label', labels[p]); btn.title = labels[p]; };
  btn.addEventListener('click', async () => {
    const p = order[(order.indexOf(localStorage.getItem('kewa-theme') || 'light') + 1) % 3];
    applyTheme(p); paint();
    if (store.user) api('/api/account', { method: 'PATCH', body: { preferences: { theme: p } } }).catch(() => {});
  });
  paint();
  return btn;
}

const initials = (n) => String(n || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
function setCompact(on) {
  if (on) document.documentElement.dataset.sidebar = 'compact'; else delete document.documentElement.dataset.sidebar;
  localStorage.setItem('kewa-sidebar', on ? 'compact' : 'full');
  if (shell) { const b = shell.nav.querySelector('.sb-collapse.desktop'); if (b) { b.setAttribute('aria-label', on ? 'Déplier le menu' : 'Replier le menu'); b.setAttribute('aria-expanded', String(!on)); } }
  setTimeout(moveIndicator, 320);
}
const openNav = () => { if (!shell) return; shell.root.classList.add('nav-open'); document.documentElement.classList.add('nav-lock'); const a = shell.nav.querySelector('.nav-link[aria-current]') || shell.nav.querySelector('.nav-link'); a && a.focus({ preventScroll: true }); };
const closeNav = () => { if (!shell) return; shell.root.classList.remove('nav-open'); document.documentElement.classList.remove('nav-lock'); };

function buildShell() {
  const nav = h('nav.sidenav#sidenav', { 'aria-label': 'Navigation principale' });
  const main = h('div.main');
  const page = h('main.page#content', { tabindex: '-1' });
  const topbar = h('header.topbar',
    h('button.btn.ghost.icon-only.menu-btn', { type: 'button', 'aria-label': 'Ouvrir le menu', 'aria-controls': 'sidenav', on: { click: openNav } }, icon('menu')),
    link('/tableau-de-bord', { class: 'tb-logo', 'aria-label': 'KEWA — tableau de bord' }, svgNode(logo({ variant: 'horizontal' }))),
    h('form.search', { role: 'search', on: { submit: (e) => { e.preventDefault(); const q = e.target.q.value.trim(); go(`/marketplace${q ? `?q=${encodeURIComponent(q)}` : ''}`); } } },
      h('div.input-wrap', icon('search', 's'), h('input.input', { name: 'q', type: 'search', placeholder: 'Rechercher un agent, un métier…', 'aria-label': 'Rechercher un agent' }))),
    h('div.tb-actions',
      themeButton(),
      link('/activite', { class: 'btn ghost icon-only bell', 'aria-label': 'Activité en direct', id: 'bell' }, icon('bell'))));
  const onScroll = () => topbar.classList.toggle('scrolled', window.scrollY > 4);
  window.addEventListener('scroll', onScroll, { passive: true });
  const tabbar = h('nav.tabbar', { 'aria-label': 'Navigation rapide' },
    TABS.filter(([href]) => href !== '/whatsapp' || can('whatsapp.connect')).map(([href, label, ic]) => link(href, { dataset: { href } }, icon(ic), h('span', label))),
    h('button', { type: 'button', 'aria-label': 'Ouvrir le menu complet', 'aria-controls': 'sidenav', on: { click: openNav } }, icon('menu'), h('span', 'Menu')));
  main.append(topbar, page);
  const root = h('div.shell', h('a.skip', { href: '#content' }, 'Aller au contenu'), nav, h('div.scrim', { on: { click: closeNav } }), main, tabbar);
  shell = { root, nav, main, page, tabbar };
  // Glisser vers la gauche ferme le menu mobile.
  let x0 = null;
  nav.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
  nav.addEventListener('touchmove', (e) => { if (x0 !== null && e.touches[0].clientX - x0 < -60) { x0 = null; closeNav(); } }, { passive: true });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && shell && shell.root.classList.contains('nav-open')) closeNav(); });
  renderNav();
  return root;
}

function renderNav() {
  if (!shell) return;
  const nav = clear(shell.nav);
  const compact = document.documentElement.dataset.sidebar === 'compact';
  nav.appendChild(h('div.sb-top',
    link('/tableau-de-bord', { class: 'sb-logo', 'aria-label': 'KEWA — tableau de bord' }, h('span.full', svgNode(logo({ variant: 'horizontal' }))), h('span.sym', svgNode(logo({ variant: 'symbol' })))),
    h('button.sb-collapse.desktop', { type: 'button', 'aria-label': compact ? 'Déplier le menu' : 'Replier le menu', 'aria-expanded': String(!compact), title: 'Replier / déplier',
      on: { click: () => setCompact(document.documentElement.dataset.sidebar !== 'compact') } }, icon('chevrons-left')),
    h('button.sb-collapse.mobile', { type: 'button', 'aria-label': 'Fermer le menu', on: { click: closeNav } }, icon('x'))));
  const scroll = h('div.sb-scroll');
  const indicator = h('div.nav-indicator', { 'aria-hidden': 'true' });
  scroll.appendChild(indicator);
  for (const [group, items] of NAV) {
    const visible = items.filter(visibleItem);
    if (!visible.length) continue;
    scroll.appendChild(h('div.nav-group', h('div.ng-title', group),
      visible.map((it) => link(it.href, { class: 'nav-link', dataset: { href: it.href, also: (it.also || []).join(' ') }, title: it.hint && vocab('module', it.hint).label !== it.hint ? `${labelOf(it)} · ${vocab('module', it.hint).label}` : labelOf(it), on: { click: closeNav } },
        icon(it.icon), h('span.nl-label', labelOf(it)), it.bell && unseen ? h('span.badge', unseen > 99 ? '99+' : num(unseen)) : null))));
  }
  nav.appendChild(scroll);
  const u = store.user || {};
  const ws = store.workspace;
  nav.appendChild(h('div.nav-foot',
    link('/espace', { class: 'profile-chip', title: 'Profil', dataset: { href: '/espace' }, on: { click: closeNav } },
      h('span.pc-avatar', initials(u.name || u.email)),
      h('span.pc-text', h('div.pc-name', u.name || 'Mon profil'), h('div.pc-sub', ws && ws.label ? ws.label : (u.email || 'Profil')))),
    h('button.nav-link', { type: 'button', title: 'Se déconnecter', on: { click: logout } }, icon('logout'), h('span.nl-label', 'Se déconnecter'))));
  shell.scroll = scroll; shell.indicator = indicator;
  markActive();
}
function isActive(href, also, p) {
  return [href, ...also].some((x) => x && (p === x || p.startsWith(`${x}/`)));
}
function markActive() {
  if (!shell) return;
  const p = location.pathname;
  for (const a of shell.root.querySelectorAll('.nav-link[data-href], .tabbar a[data-href], .profile-chip[data-href]')) {
    const also = (a.dataset.also || '').split(' ').filter(Boolean);
    if (isActive(a.dataset.href, a.classList.contains('nav-link') ? also : [], p)) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  }
  requestAnimationFrame(moveIndicator);
}
function moveIndicator() {
  if (!shell || !shell.indicator) return;
  const a = shell.scroll.querySelector('.nav-link[aria-current]');
  if (!a) { shell.indicator.classList.remove('on'); return; }
  const y = a.getBoundingClientRect().top - shell.scroll.getBoundingClientRect().top + shell.scroll.scrollTop;
  shell.indicator.style.setProperty('--y', `${Math.round(y)}px`);
  shell.indicator.style.setProperty('height', `${a.offsetHeight}px`);
  shell.indicator.classList.add('on');
}
window.addEventListener('resize', () => requestAnimationFrame(moveIndicator), { passive: true });

export async function logout() {
  try { await api('/auth/logout', { method: 'POST' }); } catch (e) { /* session déjà close */ }
  store.user = null; store.workspace = null; shell = null; disconnectEvents();
  go('/');
}

// ---------- Rendu d'une route ----------
let navToken = 0;
function notFound() {
  return h('div.page', h('div.empty', h('div.em-icon', icon('compass')), h('h3', 'Page introuvable'), h('p', 'Ce chemin ne mène nulle part.'), link('/', { class: 'btn primary' }, 'Retour à l’accueil')));
}
async function render() {
  const token = ++navToken;
  for (const fn of cleanups) { try { fn(); } catch (e) { /* ignoré */ } }
  cleanups = [];
  const url = new URL(location.href);
  const m = match(url.pathname);
  if (!m) { document.title = 'Page introuvable · KEWA'; return show(notFound(), store.user ? 'shell' : 'site'); }
  if (m.opts.redirect) { const to = m.opts.redirect(m.params); if (to) return go(to + url.search, { replace: true }); }
  if (m.opts.auth && !store.user) return go(`/connexion?next=${encodeURIComponent(url.pathname + url.search)}`, { replace: true });
  if (m.opts.guest && store.user) return go(url.searchParams.get('next') || '/tableau-de-bord', { replace: true });
  if (m.opts.perms && !m.opts.perms.some(can)) return go('/tableau-de-bord', { replace: true });
  const layout = m.opts.layout || (store.user ? 'shell' : 'site');
  const ctx = { params: m.params, query: url.searchParams, opts: m.opts, layout, cleanup: (fn) => cleanups.push(fn), rerender: () => render() };
  let mod;
  try { mod = await import(`./pages/${m.page}.js`); } catch (e) { return show(h('div.page', errorBox(new Error('Chargement de la page impossible. Rechargez.'), () => location.reload())), layout); }
  let view;
  try { view = await mod.default(ctx); } catch (e) { if (token !== navToken) return; view = h('div', errorBox(e, () => render())); }
  if (token !== navToken) return;
  show(view, layout, m.opts);
  const v = m.opts.module ? vocab('module', m.opts.module) : null;
  document.title = view && view.pageTitle ? `${view.pageTitle} · KEWA` : m.opts.title ? `${m.opts.title} · KEWA` : v ? `${v.label} · KEWA` : 'KEWA — des agents IA qui ont un nom, un visage et un métier';
  if (url.hash) requestAnimationFrame(() => scrollToHash(url.hash));
}
function scrollToHash(hash) {
  const el = document.getElementById(decodeURIComponent(hash.slice(1)));
  if (el) el.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' });
}

function show(view, layout, opts = {}) {
  const swap = () => {
    if (layout === 'shell') {
      if (!shell || !app.contains(shell.root)) { clear(app); app.appendChild(buildShell()); }
      closeNav();
      clear(shell.page).appendChild(view);
      markActive();
    } else {
      shell = null;
      document.documentElement.classList.remove('nav-lock');
      clear(app);
      if (layout === 'site') {
        const page = sitePage(opts.bare ? view : h('div.site-body', h('div.container', view)));
        cleanups.push(page.cleanup);
        app.appendChild(page);
      } else app.appendChild(view);
    }
  };
  if (document.startViewTransition && !reducedMotion()) {
    // Une transition interrompue (redimensionnement, navigation rapide) n'est pas une erreur : le contenu est déjà en place.
    const vt = document.startViewTransition(swap);
    if (vt.ready && vt.ready.catch) vt.ready.catch(() => {});
  } else swap();
}

function navigate(path, { replace = false } = {}) {
  const url = new URL(path, location.origin);
  if (url.origin !== location.origin) { location.href = path; return; }
  const samePage = url.pathname === location.pathname && url.search === location.search;
  if (replace) history.replaceState({}, '', url); else if (url.href !== location.href) history.pushState({}, '', url);
  if (samePage && url.hash) { scrollToHash(url.hash); return; }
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
    const bar = h('div.notice.warn.config-bar', icon('alert'), h('div', 'Configuration serveur incomplète : renseignez Supabase et les secrets dans settings.js, puis redémarrez KEWA.'));
    document.body.prepend(bar);
  }
  on('activity', (ev) => {
    if (location.pathname !== '/activite') {
      unseen++;
      for (const bell of document.querySelectorAll('#bell, .nav-link[data-href="/activite"]')) {
        if (!bell.querySelector('.badge')) bell.appendChild(h('span.badge'));
        bell.querySelector('.badge').textContent = unseen > 99 ? '99+' : num(unseen);
      }
    }
    if (ev.level === 'warn' || ev.level === 'error') toast(ev.message, ev.level === 'error' ? 'err' : 'info');
  });
  on('notify', (ev) => toast(ev.text, 'info', 7000));
  window.addEventListener('kewa:seen', () => { unseen = 0; document.querySelectorAll('#bell .badge, .nav-link .badge').forEach((b) => b.remove()); });
  await render();
}
window.addEventListener('unhandledrejection', (e) => { if (e.reason && e.reason.name === 'AbortError') return; if (e.reason && e.reason.status) toastError(e.reason); });
boot();
