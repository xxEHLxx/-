/**
 * Point d'entrée : en-tête, navigation, centre de notifications, démarrage du routeur.
 */
import { h, icon, clear, avatarEl, $ } from './dom.js';
import { get, post, patch } from './api.js';
import { state, loadConfig, refreshMe, subscribe, setUnread, setUser, applyTheme, pref } from './state.js';
import { startRouter, onNavigate, navigate } from './router.js';
import { showMenu, toast, toastError } from './ui.js';
import { searchBox } from '/components/search-box.js';
import { notificationsMenu } from '/components/notifications-menu.js';

const NAV_MAIN = [
  { href: '/', icon: 'home', label: 'Accueil' },
  { href: '/trending', icon: 'trend', label: 'Tendances' },
  { href: '/subscriptions', icon: 'subs', label: 'Abonnements', auth: true },
  { href: '/categories', icon: 'grid', label: 'Catégories' },
];
const NAV_YOU = [
  { href: '/history', icon: 'history', label: 'Historique' },
  { href: '/watch-later', icon: 'clock', label: 'À regarder plus tard' },
  { href: '/playlists', icon: 'playlist', label: 'Playlists' },
  { href: '/studio', icon: 'studio', label: 'Studio' },
];

function isActive(href, path) {
  if (href === '/') return path === '/';
  return path === href || path.startsWith(`${href}/`);
}

function renderSidebar() {
  const path = location.pathname;
  const link = (it, extra = '') => h(`a.nav-link${extra}`, { href: it.href, 'aria-current': isActive(it.href, path) ? 'page' : null }, icon(it.icon), h('span', it.label));
  const sb = clear(document.getElementById('sidebar'));
  const nav = h('nav');
  for (const it of NAV_MAIN) if (!it.auth || state.user) nav.append(link(it));
  if (state.user) {
    nav.append(h('div.nav-section-title', 'Vous'));
    for (const it of NAV_YOU) nav.append(link(it, '.nav-extra'));
    nav.append(link({ href: '/upload', icon: 'upload', label: 'Envoyer une vidéo' }, '.nav-extra'));
    if (state.user.channel) {
      nav.append(h('div.nav-section-title', 'Votre chaîne'));
      nav.append(h('a.nav-link.nav-extra.nav-channel', { href: `/c/${state.user.channel.slug}` }, avatarEl(state.user.channel.avatar || state.user.avatar, state.user.channel.name, 'avatar-xs'), h('span.ellipsis', state.user.channel.name)));
    }
  } else {
    nav.append(h('div.nav-section-title', 'Vous'));
    nav.append(h('div.nav-extra', { style: { padding: '4px 12px 8px' } },
      h('p.small.muted', 'Connectez-vous pour vous abonner, commenter et retrouver votre historique.'),
      h('a.btn.btn-outline.btn-sm', { href: `/login?next=${encodeURIComponent(location.pathname)}` }, icon('user', 'i-sm'), 'Se connecter')));
  }
  nav.append(h('div.nav-section-title', 'Plus'));
  nav.append(link({ href: '/help', icon: 'help', label: 'Aide' }, '.nav-extra'));
  if (state.user) nav.append(link({ href: '/settings', icon: 'settings', label: 'Paramètres' }, '.nav-extra'));
  sb.append(nav, h('div.sidebar-footer',
    h('a', { href: '/terms' }, 'Conditions'), h('a', { href: '/privacy' }, 'Confidentialité'),
    h('a', { href: '/rules' }, 'Règles'), h('a', { href: '/legal' }, 'Mentions légales'),
    h('span', `${state.config.brand.name} — gratuit et sans publicité`)));
}

function renderBottomNav() {
  const path = location.pathname;
  const item = (href, ic, label, extra) => h('a', { href, 'aria-current': isActive(href, path) ? 'page' : null }, extra || icon(ic), h('span', label));
  clear(document.getElementById('bottom-nav')).append(
    item('/', 'home', 'Accueil'),
    item('/trending', 'trend', 'Tendances'),
    item('/upload', 'upload', 'Envoyer', h('span.upload-fab', icon('plus'))),
    item('/subscriptions', 'subs', 'Abonnements'),
    item(state.user ? '/settings' : '/login', 'user', state.user ? 'Vous' : 'Connexion',
      state.user ? avatarEl(state.user.avatar, state.user.displayName, 'avatar-xs') : null),
  );
}

function renderHeaderActions() {
  const root = clear(document.getElementById('header-actions'));
  root.append(h('button.icon-btn.header-search-toggle', {
    type: 'button', 'aria-label': 'Rechercher',
    onclick: () => { document.body.classList.add('search-open'); $('#header-search input')?.focus(); },
  }, icon('search')));
  if (!state.user) {
    root.append(
      h('button.icon-btn', { type: 'button', 'aria-label': 'Changer de thème', onclick: toggleTheme }, icon(document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun')),
      h('a.btn.btn-outline.btn-sm', { href: `/login?next=${encodeURIComponent(location.pathname + location.search)}` }, icon('user', 'i-sm'), 'Se connecter'));
    return;
  }
  const bell = h('button.icon-btn', { type: 'button', 'aria-label': 'Notifications', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, icon('bell'));
  const updateDot = () => {
    bell.querySelector('.dot')?.remove();
    if (state.unread > 0) bell.append(h('span.dot', state.unread > 99 ? '99+' : String(state.unread)));
    bell.setAttribute('aria-label', state.unread ? `Notifications (${state.unread} non lues)` : 'Notifications');
  };
  updateDot();
  bell.addEventListener('click', () => notificationsMenu(bell));
  const me = h('button.icon-btn', { type: 'button', 'aria-label': 'Menu du compte', 'aria-haspopup': 'menu', 'aria-expanded': 'false' }, avatarEl(state.user.avatar, state.user.displayName, 'avatar-sm'));
  me.addEventListener('click', () => showMenu(me, [
    h('div.menu-head', avatarEl(state.user.avatar, state.user.displayName), h('div.grow', h('div.ellipsis', { style: { fontWeight: 800 } }, state.user.displayName), h('div.small.muted.ellipsis', `@${state.user.username}`))),
    'sep',
    state.user.channel ? { label: 'Ma chaîne', icon: 'film', href: `/c/${state.user.channel.slug}` } : null,
    { label: 'Studio', icon: 'studio', href: '/studio' },
    { label: 'Envoyer une vidéo', icon: 'upload', href: '/upload' },
    'sep',
    { label: 'Paramètres', icon: 'settings', href: '/settings' },
    { label: 'Modération et recours', icon: 'shield', href: '/account/moderation' },
    { label: document.documentElement.dataset.theme === 'light' ? 'Thème sombre' : 'Thème clair', icon: document.documentElement.dataset.theme === 'light' ? 'moon' : 'sun', onClick: toggleTheme },
    { label: 'Aide', icon: 'help', href: '/help' },
    'sep',
    { label: 'Se déconnecter', icon: 'logout', onClick: logout },
  ]));
  root.append(
    h('a.btn.btn-gradient.btn-sm.header-upload', { href: '/upload' }, icon('upload', 'i-sm'), 'Envoyer'),
    bell, me);
  subscribe((what) => { if (what === 'unread') updateDot(); });
}

async function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  applyTheme(next);
  if (state.user) {
    state.user.preferences = { ...(state.user.preferences || {}), theme: next };
    patch('/api/me/preferences', { theme: next }).catch(() => {});
  }
  renderHeaderActions();
}

export async function logout() {
  try {
    await post('/api/auth/logout');
  } catch (err) { toastError(err); return; }
  setUser(null);
  toast('Vous êtes déconnecté.');
  navigate('/');
}

/* Notifications : sondage léger + notifications du navigateur (sans service worker ni PWA). */
let lastNotifiedId = null;
async function pollNotifications() {
  if (!state.user || document.visibilityState === 'hidden' && !pref('browser_notifications', false)) return;
  try {
    const { count, latest } = await get('/api/notifications/unread-count');
    if (count !== state.unread) setUnread(count);
    if (latest && latest.id !== lastNotifiedId) {
      const isNew = lastNotifiedId !== null;
      lastNotifiedId = latest.id;
      if (isNew && document.visibilityState === 'hidden' && pref('browser_notifications', false) && 'Notification' in window && Notification.permission === 'granted') {
        const n = new Notification(latest.title, { body: latest.content || '', icon: '/assets/images/favicon.svg', tag: latest.id });
        n.onclick = () => { window.focus(); if (latest.link?.startsWith('/')) navigate(latest.link); n.close(); };
      }
    }
  } catch { /* hors ligne : on réessaiera */ }
}

function setupChrome() {
  const header = document.getElementById('app-header');
  addEventListener('scroll', () => header.classList.toggle('scrolled', scrollY > 4), { passive: true });
  const toggleDrawer = (open) => {
    document.body.classList.toggle('drawer-open', open);
    $('#menu-toggle').setAttribute('aria-expanded', String(open));
  };
  $('#menu-toggle').addEventListener('click', () => {
    if (matchMedia('(min-width: 1281px)').matches) document.body.classList.toggle('no-sidebar');
    else toggleDrawer(!document.body.classList.contains('drawer-open'));
  });
  $('#drawer-backdrop').addEventListener('click', () => toggleDrawer(false));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('drawer-open')) toggleDrawer(false);
    if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.activeElement?.isContentEditable) {
      e.preventDefault();
      document.body.classList.add('search-open');
      $('#header-search input')?.focus();
    }
  });
  clear($('#header-search')).append(searchBox());
  matchMedia('(prefers-color-scheme: light)').addEventListener?.('change', () => {
    const t = localStorage.getItem('ondo-theme') || 'system';
    if (t === 'system') applyTheme('system', false);
  });
}

function renderChrome() {
  renderSidebar();
  renderBottomNav();
  renderHeaderActions();
}

async function boot() {
  try {
    await Promise.all([loadConfig(), refreshMe().catch(() => setUser(null))]);
  } catch (err) {
    clear(document.getElementById('view')).append(h('div.empty', h('div.art', icon('warning')), h('h2', 'Service momentanément indisponible'),
      h('p', 'Le serveur ne répond pas. Réessayez dans quelques instants.'), h('button.btn.btn-primary', { type: 'button', onclick: () => location.reload() }, 'Réessayer')));
    return;
  }
  setupChrome();
  renderChrome();
  let lastUserId = state.user?.id;
  subscribe((what) => {
    if (what !== 'user') return;
    if ((state.user?.id || null) !== (lastUserId || null)) { lastUserId = state.user?.id; renderChrome(); }
    else { renderSidebar(); renderBottomNav(); }
  });
  onNavigate(() => { renderSidebar(); renderBottomNav(); });
  await startRouter();
  pollNotifications();
  setInterval(pollNotifications, state.config.notifications?.pollIntervalMs || 60_000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') pollNotifications(); });
}

boot();
