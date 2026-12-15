/**
 * Utilitaires DOM et formatage.
 * Règle de sécurité : tout contenu fourni par un utilisateur est inséré comme TEXTE
 * (textContent / nœuds texte). innerHTML n'est jamais utilisé avec des données.
 */

const SPRITE = '/assets/icons/sprite.svg';
const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Crée un élément. h('a.btn.btn-primary', { href: '/x', onclick }, 'Texte', enfant…)
 * - attributs `on*` : écouteurs ; `class`/`className` ; `dataset` ; `style` (objet) ;
 * - booléens : true → attribut vide, false/null/undefined → absent.
 */
export function h(tag, attrs, ...children) {
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) {
    children.unshift(attrs);
    attrs = null;
  }
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'class' || k === 'className') el.className = [el.className, v].filter(Boolean).join(' ');
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'ref' && typeof v === 'function') v(el);
      else if (k in el && typeof v !== 'string' && k !== 'list' && k !== 'form') el[k] = v;
      else el.setAttribute(k, v === true ? '' : String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.firstChild.remove();
  return el;
}

export function icon(name, cls = '') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('class', `i ${cls}`.trim());
  svg.setAttribute('aria-hidden', 'true');
  const use = document.createElementNS(SVG_NS, 'use');
  use.setAttribute('href', `${SPRITE}#${name}`);
  svg.append(use);
  return svg;
}

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

/* ------------------------------------------------------------------ */
/* Formatage                                                           */
/* ------------------------------------------------------------------ */
const nfCompact = new Intl.NumberFormat('fr-FR', { notation: 'compact', maximumFractionDigits: 1 });
const nf = new Intl.NumberFormat('fr-FR');
const rtf = new Intl.RelativeTimeFormat('fr-FR', { numeric: 'auto' });
const df = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
const dtf = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });

export const fmtCount = (n) => nfCompact.format(Number(n) || 0);
export const fmtNumber = (n) => nf.format(Number(n) || 0);
export const fmtDate = (d) => (d ? df.format(new Date(d)) : '');
export const fmtDateTime = (d) => (d ? dtf.format(new Date(d)) : '');

export function plural(n, one, many) {
  return `${fmtCount(n)} ${Math.abs(Number(n)) >= 2 ? many : one}`;
}
export const fmtViews = (n) => plural(n, 'vue', 'vues');
export const fmtSubs = (n) => plural(n, 'abonné', 'abonnés');

export function fmtDuration(sec) {
  sec = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`;
}

export function fmtAgo(date) {
  if (!date) return '';
  const diff = (new Date(date).getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [u, s] of units) if (abs >= s) return rtf.format(Math.round(diff / s), u);
  return 'à l’instant';
}

export function fmtBytes(b) {
  b = Number(b) || 0;
  const u = ['o', 'Ko', 'Mo', 'Go', 'To'];
  let i = 0;
  while (b >= 1000 && i < u.length - 1) { b /= 1000; i += 1; }
  return `${b.toLocaleString('fr-FR', { maximumFractionDigits: b < 10 && i ? 1 : 0 })} ${u[i]}`;
}

export function fmtEta(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '—';
  if (sec < 60) return `${Math.ceil(sec)} s`;
  if (sec < 3600) return `${Math.floor(sec / 60)} min ${String(Math.ceil(sec % 60)).padStart(2, '0')} s`;
  return `${Math.floor(sec / 3600)} h ${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')} min`;
}

export function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
}

/* ------------------------------------------------------------------ */
/* Texte enrichi sûr : liens, horodatages, retours à la ligne          */
/* ------------------------------------------------------------------ */
const LINK_RE = /\bhttps?:\/\/[^\s<>"]+[^\s<>".,;:!?)\]]/gi;
const TIME_RE = /(?<![\d:])(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?![\d:])/g;

/**
 * Convertit un texte en nœuds : URL http(s) → liens externes (rel nofollow ugc),
 * horodatages « 1:23 » → liens de navigation dans la vidéo (si onTime est fourni).
 */
export function richText(text, { onTime } = {}) {
  const frag = document.createDocumentFragment();
  const tokens = [];
  const s = String(text || '');
  for (const m of s.matchAll(LINK_RE)) tokens.push({ i: m.index, len: m[0].length, type: 'link', v: m[0] });
  if (onTime) {
    for (const m of s.matchAll(TIME_RE)) {
      if (tokens.some((t) => m.index >= t.i && m.index < t.i + t.len)) continue;
      const secs = (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
      if (Number(m[3]) < 60) tokens.push({ i: m.index, len: m[0].length, type: 'time', v: m[0], secs });
    }
  }
  tokens.sort((a, b) => a.i - b.i);
  let pos = 0;
  for (const t of tokens) {
    if (t.i < pos) continue;
    frag.append(document.createTextNode(s.slice(pos, t.i)));
    if (t.type === 'link') {
      let href = null;
      try { const u = new URL(t.v); if (u.protocol === 'https:' || u.protocol === 'http:') href = u.toString(); } catch { /* ignoré */ }
      frag.append(href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer nofollow ugc', class: 'link' }, t.v) : document.createTextNode(t.v));
    } else {
      frag.append(h('a', { href: `#t=${t.secs}`, class: 'link', onclick: (e) => { e.preventDefault(); onTime(t.secs); } }, t.v));
    }
    pos = t.i + t.len;
  }
  frag.append(document.createTextNode(s.slice(pos)));
  return frag;
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function avatarEl(url, name, cls = '') {
  return url
    ? h(`span.avatar${cls ? `.${cls}` : ''}`, h('img', { src: url, alt: '', loading: 'lazy', decoding: 'async' }))
    : h(`span.avatar${cls ? `.${cls}` : ''}`, { 'aria-hidden': 'true' }, initials(name));
}

/** Observe un élément sentinelle et appelle fn quand il devient visible (défilement infini). */
export function onVisible(el, fn, { rootMargin = '600px' } = {}) {
  const io = new IntersectionObserver((entries) => { if (entries.some((e) => e.isIntersecting)) fn(); }, { rootMargin });
  io.observe(el);
  return () => io.disconnect();
}

export function copyText(text) {
  if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text);
  const ta = h('textarea', { style: { position: 'fixed', opacity: '0' } }, text);
  document.body.append(ta);
  ta.select();
  document.execCommand('copy');
  ta.remove();
  return Promise.resolve();
}
