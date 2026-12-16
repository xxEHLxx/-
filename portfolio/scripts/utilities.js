/**
 * utilities.js — shared helpers (DOM, motion environment, math, icons, text)
 */

export const $ = (selector, scope = document) => scope.querySelector(selector);
export const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

/* ------------------------------------------------------------------------
 * Environment
 * ---------------------------------------------------------------------- */

const root = document.documentElement;
const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');
const mqFine = window.matchMedia('(hover: hover) and (pointer: fine)');

export const env = {
  get reducedMotion() {
    return mqReduced.matches || root.classList.contains('motion-reduced');
  },
  get finePointer() {
    return mqFine.matches;
  },
  get touch() {
    return !mqFine.matches;
  },
  get gsap() {
    return window.gsap || null;
  },
  get ScrollTrigger() {
    return window.ScrollTrigger || null;
  },
  /** true when GSAP is available and motion is allowed */
  get motion() {
    return Boolean(window.gsap) && root.classList.contains('motion-ok') && !this.reducedMotion;
  },
  get page() {
    return document.body.dataset.page || 'home';
  },
};

export function onMediaChange(mq, callback) {
  const query = typeof mq === 'string' ? window.matchMedia(mq) : mq;
  if (query.addEventListener) query.addEventListener('change', callback);
  else query.addListener(callback);
  return query;
}

/* ------------------------------------------------------------------------
 * Timing & math
 * ---------------------------------------------------------------------- */

export function debounce(fn, wait = 150) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), wait);
  };
}

export function throttle(fn, wait = 100) {
  let last = 0;
  let timer;
  return (...args) => {
    const now = performance.now();
    const remaining = wait - (now - last);
    if (remaining <= 0) {
      last = now;
      fn(...args);
    } else {
      clearTimeout(timer);
      timer = setTimeout(() => {
        last = performance.now();
        fn(...args);
      }, remaining);
    }
  };
}

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const mapRange = (v, inMin, inMax, outMin, outMax) =>
  outMin + ((clamp(v, inMin, inMax) - inMin) * (outMax - outMin)) / (inMax - inMin);

export const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
export const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

/** Deterministic PRNG (mulberry32) — generative compositions stay identical between visits. */
export function seeded(seed) {
  let a = typeof seed === 'string' ? hashString(seed) : seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/* ------------------------------------------------------------------------
 * Text & DOM
 * ---------------------------------------------------------------------- */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

export function el(tag, attrs = {}, html = '') {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([key, value]) => {
    if (value === false || value == null) return;
    if (key === 'class') node.className = value;
    else if (key === 'dataset') Object.assign(node.dataset, value);
    else node.setAttribute(key, value === true ? '' : value);
  });
  if (html) node.innerHTML = html;
  return node;
}

export function pad(n, size = 2) {
  return String(n).padStart(size, '0');
}

export function getParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

export function isInternalUrl(url) {
  try {
    const u = new URL(url, window.location.href);
    return u.origin === window.location.origin;
  } catch {
    return false;
  }
}

/** Levenshtein distance — used to suggest a project when a slug is mistyped. */
export function distance(a, b) {
  const m = a.length;
  const n = b.length;
  const d = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array(n).fill(0)]);
  for (let j = 1; j <= n; j += 1) d[0][j] = j;
  for (let i = 1; i <= m; i += 1) {
    for (let j = 1; j <= n; j += 1) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[m][n];
}

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  const area = el('textarea', { readonly: true, 'aria-hidden': 'true' });
  area.value = text;
  area.style.cssText = 'position:fixed;top:-100px;opacity:0;';
  document.body.appendChild(area);
  area.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  area.remove();
  return ok;
}

/* ------------------------------------------------------------------------
 * Icons (inline SVG, currentColor)
 * ---------------------------------------------------------------------- */

export const icons = {
  arrow:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M2 8h11M9 3.5 13.5 8 9 12.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  arrowUpRight:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M4 12 12 4M5.5 4H12v6.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  arrowUp:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 14V3M3.5 7.5 8 3l4.5 4.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  arrowLeft:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M14 8H3M7 3.5 2.5 8 7 12.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
  copy:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="5" y="5" width="8.5" height="8.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M3 10.5V2.5h8" fill="none" stroke="currentColor" stroke-width="1.3"/></svg>',
  check:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="m3 8.5 3.2 3L13 4.5" fill="none" stroke="currentColor" stroke-width="1.5"/></svg>',
  plus:
    '<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false"><path d="M8 2v12M2 8h12" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>',
};

/** Button / link label that rolls on hover. */
export const roll = (text) =>
  `<span class="roll"><span class="roll__a">${esc(text)}</span><span class="roll__b" aria-hidden="true">${esc(text)}</span></span>`;
