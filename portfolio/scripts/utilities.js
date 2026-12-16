/**
 * utilities.js — shared helpers: DOM, environment, text, icons.
 */

export const $ = (selector, scope = document) => scope.querySelector(selector);
export const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));

/* ------------------------------------------------------------------------
 * Environment
 * ---------------------------------------------------------------------- */

const root = document.documentElement;
const mqReduced = window.matchMedia('(prefers-reduced-motion: reduce)');

export const env = {
  get reducedMotion() {
    return mqReduced.matches || root.classList.contains('motion-reduced');
  },
  /** true when reveals and animations are allowed */
  get motion() {
    return root.classList.contains('motion-ok') && !this.reducedMotion;
  },
  get page() {
    return document.body.dataset.page || 'home';
  },
};

export function onMediaChange(query, callback) {
  const mq = typeof query === 'string' ? window.matchMedia(query) : query;
  mq.addEventListener('change', callback);
  return mq;
}

/** Calls fn(scrollY) on scroll, at most once per frame. */
export function onScroll(fn) {
  let ticking = false;
  const run = () => {
    ticking = false;
    fn(window.scrollY);
  };
  window.addEventListener(
    'scroll',
    () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(run);
      }
    },
    { passive: true }
  );
  run();
}

/* ------------------------------------------------------------------------
 * Math
 * ---------------------------------------------------------------------- */

export const clamp = (v, min, max) => Math.min(max, Math.max(min, v));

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
    else node.setAttribute(key, value === true ? '' : value);
  });
  if (html) node.innerHTML = html;
  return node;
}

export function getParam(name) {
  return new URLSearchParams(window.location.search).get(name);
}

/** Levenshtein distance — used to suggest a page when a URL is mistyped. */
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
    /* fall through to the legacy path */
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
 * Icons — inline SVG, currentColor, hidden from assistive technology
 * ---------------------------------------------------------------------- */

const line = (d, extra = '') =>
  `<svg class="icon" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"${extra}>${d}</g></svg>`;
const solid = (d, vb = '0 0 24 24') =>
  `<svg class="icon" viewBox="${vb}" aria-hidden="true" focusable="false"><path fill="currentColor" d="${d}"/></svg>`;

export const icons = {
  arrow: line('<path d="M4 10h12M11 5l5 5-5 5"/>'),
  arrowLeft: line('<path d="M16 10H4M9 5l-5 5 5 5"/>'),
  arrowUp: line('<path d="M10 16V4M5 9l5-5 5 5"/>'),
  external: line('<path d="M7 13 14 6M8.5 6H14v5.5"/>'),
  copy: line('<rect x="7" y="7" width="9" height="9" rx="2"/><path d="M13 4.5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v7a1 1 0 0 0 1 1h.5"/>'),
  check: line('<path d="m4.5 10.5 3.5 3.5 7.5-8"/>'),
  alert: line('<circle cx="10" cy="10" r="7"/><path d="M10 6.5v4M10 13.5v.01"/>'),
  mail: line('<rect x="3" y="5" width="14" height="10" rx="2"/><path d="m3.5 6 6.5 5 6.5-5"/>'),
  download: line('<path d="M10 3.5v9M6 8.5l4 4 4-4M4 16h12"/>'),
  pause: line('<path d="M7.5 5v10M12.5 5v10"/>'),
  play: line('<path d="M7 5v10l8-5z"/>'),
  refresh: line('<path d="M15.5 8A6 6 0 0 0 4.6 7M4.5 12a6 6 0 0 0 10.9 1"/><path d="M15.5 4v4h-4M4.5 16v-4h4"/>'),
  web: line('<rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="M2.5 7.5h15M5 5.75h.01M7 5.75h.01"/>'),
  bot: line('<rect x="4" y="6.5" width="12" height="9" rx="2.5"/><path d="M10 3.5v3M7.5 11h.01M12.5 11h.01M2.5 10.5v2M17.5 10.5v2"/>'),
  tool: line('<rect x="2.5" y="4" width="15" height="12" rx="2"/><path d="m6 8 2.5 2L6 12M10.5 12.5H14"/>'),

  /* Brand marks, simplified, single colour */
  github: solid(
    'M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.68 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.41-2.7 5.38-5.27 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z'
  ),
  instagram:
    '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><g fill="none" stroke="currentColor" stroke-width="1.9"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/></g><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor"/></svg>',
  tiktok: solid(
    'M16.6 2h-3.4v13.4a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9.1a6.4 6.4 0 1 0 5.4 6.3V8.6a8.1 8.1 0 0 0 4.7 1.5V6.7a4.7 4.7 0 0 1-4.7-4.7Z'
  ),
  whatsapp: solid(
    'M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2a8.2 8.2 0 0 1-4.2-1.1l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.2-1.2-.1-.1-.3-.2-.5-.3Z'
  ),
};

export const socialIcon = (id) => icons[id] || icons.external;
