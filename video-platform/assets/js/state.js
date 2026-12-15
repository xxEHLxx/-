/**
 * État partagé de l'application : configuration publique, session, préférences.
 */
import { get, patch, onUnauthorized } from './api.js';

const subs = new Set();
export const state = {
  config: null,
  user: null,
  unread: 0,
};

export function subscribe(fn) {
  subs.add(fn);
  return () => subs.delete(fn);
}
function emit(what) { for (const fn of subs) fn(what); }

export async function loadConfig() {
  state.config = await get('/api/config');
  return state.config;
}

export async function refreshMe() {
  const { user } = await get('/api/me');
  setUser(user);
  return user;
}

export function setUser(user) {
  state.user = user;
  state.unread = user?.unreadNotifications || 0;
  if (user?.preferences?.theme) applyTheme(user.preferences.theme, false);
  emit('user');
}

export function setUnread(n) {
  state.unread = n;
  emit('unread');
}

onUnauthorized(() => {
  if (state.user) setUser(null);
});

/* Préférences locales (visiteurs) et synchronisées (comptes) */
const LOCAL_KEY = 'ondo-prefs';
function localPrefs() {
  try { return JSON.parse(localStorage.getItem(LOCAL_KEY) || '{}'); } catch { return {}; }
}
export function pref(key, fallback) {
  const p = state.user?.preferences;
  if (p && p[key] !== undefined && p[key] !== null) return p[key];
  const l = localPrefs();
  return l[key] !== undefined ? l[key] : fallback;
}
export async function setPref(key, value) {
  const l = localPrefs();
  l[key] = value;
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(l)); } catch { /* stockage indisponible */ }
  if (state.user) {
    state.user.preferences = { ...(state.user.preferences || {}), [key]: value };
    try { await patch('/api/me/preferences', { [key]: value }); } catch { /* non bloquant */ }
  }
}

export function applyTheme(theme, persist = true) {
  if (persist) {
    try { localStorage.setItem('ondo-theme', theme); } catch { /* ignoré */ }
  }
  const resolved = theme === 'system' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme;
  document.documentElement.setAttribute('data-theme', resolved);
  if (!persist) {
    try { localStorage.setItem('ondo-theme', theme); } catch { /* ignoré */ }
  }
}

export const categoryById = (id) => state.config?.categories?.find((c) => c.id === id) || null;
