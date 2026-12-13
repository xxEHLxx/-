// Noyau de l'interface : DOM sûr, API, état, thème, notifications, modales, temps réel.
import { svg } from './icons.js';

// ---------- DOM ----------
// h('div.card.tight#id', { attrs… , on: { click } }, enfants…) — le texte est toujours inséré comme texte.
export function h(tag, props, ...kids) {
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  const [name, ...rest] = tag.split(/(?=[.#])/);
  const el = name === 'svg' ? document.createElementNS('http://www.w3.org/2000/svg', 'svg') : document.createElement(name || 'div');
  for (const r of rest) { if (r[0] === '.') el.classList.add(r.slice(1)); else el.id = r.slice(1); }
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'on') { for (const [ev, fn] of Object.entries(v)) if (fn) el.addEventListener(ev, fn); }
      else if (k === 'class') el.className += (el.className ? ' ' : '') + v;
      else if (k === 'style') { for (const [p, val] of Object.entries(v)) el.style.setProperty(p, val); }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else if (k === 'ref') v(el);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, kids);
  return el;
}
export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k === null || k === undefined || k === false || k === '') continue;
    el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
  }
  return el;
}
export function icon(name, cls = '') {
  const t = document.createElement('template');
  t.innerHTML = svg(name, cls); // contenu statique, jamais de donnée utilisateur
  return t.content.firstChild;
}
// Équivalents sûrs de replaceChildren/append : ignorent null, false, undefined.
export function fill(el, ...kids) { clear(el); return append(el, kids); }
export function add(el, ...kids) { return append(el, kids); }
export const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
export const $ = (sel, root = document) => root.querySelector(sel);
export function stagger(container) { [...container.children].forEach((c, i) => c.style.setProperty('--i', Math.min(i, 12))); container.classList.add('enter'); return container; }

// ---------- API ----------
export class ApiError extends Error { constructor(msg, status, code, data) { super(msg); this.status = status; this.code = code; this.data = data; } }
// IA momentanément indisponible (jetons épuisés, limite de débit, file pleine, délai dépassé) : la demande est
// relancée automatiquement, au rythme indiqué par le serveur, tant que l'attente totale reste raisonnable.
const AI_RETRY = new Set(['ai_paused', 'ai_busy', 'ai_queue_timeout', 'ai_timeout', 'ai_network']);
const AI_RETRY_BUDGET_MS = 5 * 60 * 1000;
const PROVIDER_RETRY = [401, 402, 429, 502, 503, 504, 529];
const aiRetriable = (e) => !!e.code && e.code !== 'ai_unconfigured' && (AI_RETRY.has(e.code) || (e.code.startsWith('ai_') && (e.status === 429 || PROVIDER_RETRY.includes(e.data && e.data.providerStatus))));
const waitFor = (ms, signal) => new Promise((resolve, reject) => {
  const t = setTimeout(resolve, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); reject(new DOMException('Aborted', 'AbortError')); }, { once: true });
});
async function withAiRetry(run, signal) {
  const start = Date.now();
  let attempt = 0, told = false;
  for (;;) {
    try { return await run(); }
    catch (e) {
      if (!(e instanceof ApiError) || !aiRetriable(e) || (signal && signal.aborted)) throw e;
      const wait = Math.max(2000, Math.min(((e.data && e.data.retryAfter) || 0) * 1000 || 3000 * 2 ** attempt, 60000));
      if (Date.now() - start + wait > AI_RETRY_BUDGET_MS) throw e;
      attempt++;
      if (!told) { told = true; toast(`${e.message} Nouvel essai automatique dans ${Math.ceil(wait / 1000)} s…`, 'info'); }
      await waitFor(wait, signal);
    }
  }
}
export function api(path, opts = {}) { return withAiRetry(() => apiOnce(path, opts), opts.signal); }
async function apiOnce(path, { method = 'GET', body, signal, raw } = {}) {
  const opts = { method, credentials: 'same-origin', headers: { Accept: 'application/json' }, signal };
  if (body !== undefined) { opts.headers['Content-Type'] = 'application/json'; opts.body = JSON.stringify(body); }
  let res;
  try { res = await fetch(path, opts); } catch (e) { if (e.name === 'AbortError') throw e; throw new ApiError('Connexion au serveur impossible. Vérifiez votre réseau.', 0, 'network'); }
  if (raw) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && data.code === 'auth_required' && store.user) { store.user = null; go(`/connexion?next=${encodeURIComponent(location.pathname + location.search)}`); }
    throw new ApiError(data.error || `Erreur ${res.status}`, res.status, data.code, data);
  }
  return data;
}
// Lecture d'un flux SSE émis en réponse à un POST (bac d'essai, conseiller).
export async function stream(path, body, onEvent, signal) {
  const res = await withAiRetry(async () => {
    const r = await apiOnce(path, { method: 'POST', body, signal, raw: true });
    if (!r.ok) { const d = await r.json().catch(() => ({})); throw new ApiError(d.error || `Erreur ${r.status}`, r.status, d.code, d); }
    return r;
  }, signal);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
      let ev = 'message', data = '';
      for (const line of chunk.split('\n')) { if (line.startsWith('event:')) ev = line.slice(6).trim(); else if (line.startsWith('data:')) data += line.slice(5).trim(); }
      if (data) { try { onEvent(ev, JSON.parse(data)); } catch (e) { /* ignoré */ } }
    }
  }
}

// ---------- État global ----------
export const store = { user: null, vocab: null, aiReady: false, workspace: null, health: null };
export const can = (perm) => !!(store.user && (store.user.permissions || []).includes(perm));
const DEFAULT_V = { label: null, functional: null };
export function vocab(scope, key) {
  const v = store.vocab && store.vocab[scope] && store.vocab[scope][key];
  return v ? { ...v, label: v.label || v.functional } : { ...DEFAULT_V, label: key, functional: key };
}

// ---------- Thème & mouvement ----------
const mq = window.matchMedia('(prefers-color-scheme: dark)');
export function applyTheme(pref) {
  const p = pref || localStorage.getItem('kewa-theme') || 'light';
  localStorage.setItem('kewa-theme', p);
  const dark = p === 'dark' || (p === 'system' && mq.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0C1310' : '#FAFAF7');
  return p;
}
mq.addEventListener('change', () => applyTheme());
export function applyMotion(reduce) {
  if (reduce === undefined) reduce = localStorage.getItem('kewa-motion') === 'reduce';
  localStorage.setItem('kewa-motion', reduce ? 'reduce' : 'auto');
  if (reduce) document.documentElement.dataset.motion = 'reduce'; else delete document.documentElement.dataset.motion;
}
export const reducedMotion = () => document.documentElement.dataset.motion === 'reduce' || window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Navigation ----------
let navigateFn = null;
export function setNavigator(fn) { navigateFn = fn; }
export function go(path, { replace = false } = {}) { if (navigateFn) navigateFn(path, { replace }); else location.href = path; }
export function link(href, props, ...kids) {
  if (props && (typeof props !== 'object' || props instanceof Node || Array.isArray(props))) { kids.unshift(props); props = null; }
  const { on: handlers = {}, ...rest } = props || {};
  return h('a', { href, ...rest, on: { ...handlers, click: (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (handlers.click) handlers.click(e);
    go(href);
  } } }, ...kids);
}

// ---------- Notifications ----------
let toastRoot = null;
export function toast(message, kind = 'info', ms = 4200) {
  if (!toastRoot) { toastRoot = h('div.toasts', { role: 'status', 'aria-live': 'polite' }); document.body.appendChild(toastRoot); }
  const t = h('div.toast', { class: kind }, icon(kind === 'err' ? 'alert' : kind === 'ok' ? 'check' : 'info'), h('div', message));
  toastRoot.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 260); }, ms);
}
export const toastError = (e) => toast(e && e.message ? e.message : String(e), 'err', 6000);

// ---------- Modales ----------
export function modal({ title, body, actions = [], wide = false, onClose }) {
  const prev = document.activeElement;
  let root;
  const close = (v) => {
    if (!root) return;
    root.remove(); root = null; document.removeEventListener('keydown', onKey);
    if (prev && prev.focus) prev.focus();
    onClose && onClose(v);
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); if (e.key === 'Tab') trap(e); };
  const box = h('div.modal', { class: wide ? 'wide' : '', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    h('div.modal-head', h('h2', title), h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Fermer', on: { click: () => close() } }, icon('x'))),
    h('div.modal-body', body),
    actions.length ? h('div.modal-foot', actions.map((a) => a instanceof Node ? a : h('button.btn', { class: a.kind || '', on: { click: (e) => {
      if (!a.onClick) return close(a.value);
      const btn = e.currentTarget;
      const r = a.onClick(close);
      if (r && typeof r.then === 'function') busy(btn, () => r, a.loading);
    } } }, a.label))) : null);
  function trap(e) {
    const f = [...box.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')].filter((x) => !x.disabled);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
  root = h('div.modal-root', h('div.modal-backdrop', { on: { click: () => close() } }), box);
  document.body.appendChild(root);
  document.addEventListener('keydown', onKey);
  setTimeout(() => { const first = box.querySelector('input, textarea, select, .modal-foot .btn.primary') || box.querySelector('button'); first && first.focus(); }, 30);
  return { close, el: box };
}
export function confirmDialog({ title, message, confirm = 'Confirmer', danger = false }) {
  return new Promise((resolve) => {
    modal({ title, body: h('p.muted', message), onClose: (v) => resolve(v === true),
      actions: [{ label: 'Annuler', kind: 'ghost', value: false }, { label: confirm, kind: danger ? 'danger' : 'primary', value: true }] });
  });
}

// Bouton d'action asynchrone : indicateur, libellé de progression, désactivation (pas de double clic), restauration.
const LOADING = [
  [/^(se déconnecter|déconnecter|tout déconnecter)/i, 'Déconnexion…'],
  [/^(se connecter|connecter|reconnecter|relier|lier)/i, 'Connexion…'],
  [/^recevoir le lien/i, 'Envoi…'],
  [/^(générer|régénérer|obtenir|nouveau code|nouveau qr|afficher le qr|recevoir|proposer|nouvel avatar|nouvelle identité|nouvelle mise en scène)/i, 'Génération…'],
  [/^(créer|ajouter|installer|adopter|dupliquer|nouvel|nouvelle)/i, 'Création…'],
  [/^(enregistrer|sauvegarder|changer|définir|renommer|mettre à jour|appliquer|modifier)/i, 'Enregistrement…'],
  [/^(supprimer|retirer|effacer|révoquer|refuser|rejeter)/i, 'Suppression…'],
  [/^(actualiser|rafraîchir|recharger|vérifier)/i, 'Actualisation…'],
  [/^(envoyer|demander|inviter|transmettre|répondre)/i, 'Envoi…'],
  [/^(tester|exécuter|lancer|essayer|analyser|utiliser)/i, 'Exécution…'],
  [/^(publier|soumettre)/i, 'Publication…'],
  [/^(valider|confirmer|approuver|accepter|le code correspond)/i, 'Validation…'],
  [/^(mettre en pause|suspendre|désactiver|arrêter)/i, 'Mise en pause…'],
  [/^(activer|reprendre|réactiver|rétablir)/i, 'Activation…'],
  [/^(importer|téléverser)/i, 'Importation…'],
  [/^(exporter|télécharger)/i, 'Préparation…']
];
export const loadingLabel = (text) => { const t = String(text || '').trim(); const m = LOADING.find(([re]) => re.test(t)); return m ? m[1] : 'Traitement…'; };
export async function busy(btn, fn, label) {
  if (!btn) return fn();
  if (btn.classList.contains('loading')) return;
  const kept = [...btn.childNodes];
  const width = btn.getBoundingClientRect().width;
  const text = label || loadingLabel(btn.textContent || btn.getAttribute('aria-label'));
  btn.classList.add('loading'); btn.disabled = true; btn.setAttribute('aria-busy', 'true');
  if (width) btn.style.setProperty('min-width', `${Math.round(width)}px`);
  btn.replaceChildren(h('span.spin', { 'aria-hidden': 'true' }), btn.classList.contains('icon-only') ? null : h('span', text));
  try { return await fn(); }
  catch (e) { toastError(e); }
  finally {
    btn.replaceChildren(...kept);
    btn.classList.remove('loading'); btn.disabled = false; btn.removeAttribute('aria-busy'); btn.style.removeProperty('min-width');
  }
}

// ---------- Temps réel (SSE) ----------
const listeners = new Map();
let es = null;
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}
export function connectEvents() {
  if (es || !store.user) return;
  es = new EventSource('/api/events');
  for (const ev of ['activity', 'connection', 'notify', 'moderation']) es.addEventListener(ev, (e) => { let d; try { d = JSON.parse(e.data); } catch (x) { return; } for (const fn of listeners.get(ev) || []) fn(d); });
  es.onerror = () => { if (!store.user) disconnectEvents(); };
}
export function disconnectEvents() { if (es) { es.close(); es = null; } }

// ---------- Format ----------
const nf = new Intl.NumberFormat('fr-FR');
export const num = (n) => nf.format(Number(n) || 0);
export function ago(iso) {
  if (!iso) return '';
  const d = (Date.now() - new Date(iso).getTime()) / 1000;
  if (d < 45) return 'à l’instant';
  if (d < 3600) return `il y a ${Math.round(d / 60)} min`;
  if (d < 86400) return `il y a ${Math.round(d / 3600)} h`;
  if (d < 86400 * 7) return `il y a ${Math.round(d / 86400)} j`;
  return new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });
}
export const dateTime = (iso) => iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
export const phone = (n) => n ? `+${String(n).replace(/(\d{3})(?=\d)/, '$1 ').replace(/(\d{2})(?=(\d{2})+$)/g, '$1 ').trim()}` : '';
export async function copy(text) { try { await navigator.clipboard.writeText(text); toast('Copié dans le presse-papiers.', 'ok', 2000); } catch (e) { toast('Copie impossible : sélectionnez le texte manuellement.', 'err'); } }
export function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
