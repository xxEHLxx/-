import { gsap, motion, $, $$ } from './env.js';
import { scrollToEl } from './scroll.js';

/** Page Compétences : carte des langages, onglets de code, méthode de Newton. */
export function initSkills() {
  initLangMap();
  initTabs();
  initNewton();
}

function initLangMap() {
  const map = $('[data-lmap]');
  if (!map) return;
  const nodes = $$('[data-lang]', map);
  const panels = $$('[data-lang-panel]', map);
  const edges = $$('.lmap__edge', map);

  const select = (id, { focusPanel = false } = {}) => {
    nodes.forEach((n) => n.setAttribute('aria-pressed', String(n.dataset.lang === id)));
    const related = new Set();
    edges.forEach((e) => {
      const [a, b] = e.dataset.edge.split(' ');
      const on = a === id || b === id;
      e.classList.toggle('is-on', on);
      if (on) related.add(a === id ? b : a);
    });
    nodes.forEach((n) => n.classList.toggle('is-related', related.has(n.dataset.lang)));
    panels.forEach((p) => {
      const active = p.dataset.langPanel === id;
      p.hidden = !active;
      if (active && motion) gsap.fromTo(p.children, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.6, stagger: 0.04, ease: 'expo.out' });
      if (active && focusPanel) p.focus({ preventScroll: true });
    });
  };
  nodes.forEach((n) => n.addEventListener('click', () => select(n.dataset.lang)));

  const fromHash = () => {
    const m = location.hash.match(/^#langage-([a-z]+)$/);
    if (m && nodes.some((n) => n.dataset.lang === m[1])) {
      select(m[1], { focusPanel: true });
      // Attend que le défilement doux soit prêt
      setTimeout(() => scrollToEl(map), 120);
      return true;
    }
    return false;
  };
  if (!fromHash()) select('c');
  window.addEventListener('hashchange', fromHash);
}

function initTabs() {
  const root = $('[data-tabs]');
  if (!root) return;
  const tabs = $$('[role="tab"]', root);
  const panels = $$('[role="tabpanel"]', root);
  const activate = (tab, focus = true) => {
    tabs.forEach((t) => {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    panels.forEach((p) => (p.hidden = p.id !== tab.getAttribute('aria-controls')));
    if (focus) tab.focus();
  };
  tabs.forEach((t, i) => {
    t.addEventListener('click', () => activate(t, false));
    t.addEventListener('keydown', (e) => {
      const keys = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 };
      if (!(e.key in keys)) return;
      e.preventDefault();
      activate(tabs[(keys[e.key] + tabs.length) % tabs.length]);
    });
  });
  activate(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0], false);
}

/* Méthode de Newton sur f(x) = x² − 2 : tracé réel, calculé dans le navigateur */
function initNewton() {
  const root = $('[data-newton]');
  if (!root) return;
  const svg = $('.newton__plot', root);
  const gAxes = $('[data-newton-axes]', root);
  const gTan = $('[data-newton-tangents]', root);
  const gPts = $('[data-newton-points]', root);
  const curve = $('[data-newton-curve]', root);
  const range = $('[data-newton-range]', root);
  const x0Out = $('[data-newton-x0]', root);
  const rowsEl = $('[data-newton-rows]', root);
  const stepBtn = $('[data-newton-step]', root);
  const resetBtn = $('[data-newton-reset]', root);
  const NS = 'http://www.w3.org/2000/svg';

  const f = (x) => x * x - 2;
  const df = (x) => 2 * x;
  const W = 480, H = 340, pad = 34;
  const X = [0, 3.4], Y = [-2.6, 10];
  const sx = (x) => pad + ((x - X[0]) / (X[1] - X[0])) * (W - pad * 2);
  const sy = (y) => H - pad - ((y - Y[0]) / (Y[1] - Y[0])) * (H - pad * 2);
  const el = (tag, attrs) => {
    const n = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
    return n;
  };

  // Axes et graduations
  for (let x = 0; x <= 3; x += 1) {
    gAxes.appendChild(el('path', { d: `M${sx(x)} ${pad}V${H - pad}`, class: 'nt-grid' }));
    const t = el('text', { x: sx(x) + 4, y: sy(0) + 14, class: 'nt-label' });
    t.textContent = String(x);
    gAxes.appendChild(t);
  }
  for (let y = -2; y <= 10; y += 2) {
    gAxes.appendChild(el('path', { d: `M${pad} ${sy(y)}H${W - pad}`, class: 'nt-grid' }));
  }
  gAxes.appendChild(el('path', { d: `M${pad} ${sy(0)}H${W - pad}`, class: 'nt-axis' }));
  gAxes.appendChild(el('path', { d: `M${sx(0)} ${pad}V${H - pad}`, class: 'nt-axis' }));
  const lx = el('text', { x: W - pad - 8, y: sy(0) - 8, class: 'nt-label' });
  lx.textContent = 'x';
  gAxes.appendChild(lx);
  const ly = el('text', { x: sx(0) + 8, y: pad + 10, class: 'nt-label' });
  ly.textContent = 'f(x)';
  gAxes.appendChild(ly);
  const rootMark = el('path', { d: `M${sx(Math.SQRT2)} ${sy(0) - 6}V${sy(0) + 6}`, stroke: 'currentColor', 'stroke-opacity': '0.5' });
  gAxes.appendChild(rootMark);

  let d = '';
  for (let k = 0; k <= 160; k++) {
    const x = X[0] + (k / 160) * (X[1] - X[0]);
    const y = Math.min(Y[1] + 1, f(x));
    d += `${k ? 'L' : 'M'}${sx(x).toFixed(2)} ${sy(y).toFixed(2)}`;
  }
  curve.setAttribute('d', d);

  let xs = [];
  const fmtErr = (v) => (v === 0 ? '0' : v.toExponential(2).replace('e', 'e'));
  const renderTable = () => {
    rowsEl.innerHTML = xs
      .map((x, n) => `<tr><td>${n}</td><td>${x.toFixed(12)}</td><td>${fmtErr(Math.abs(x - Math.SQRT2))}</td></tr>`)
      .join('');
  };
  const point = (x, cls = '') => {
    const c = el('circle', { cx: sx(x), cy: sy(0), r: 4, class: `nt-root ${cls}` });
    gPts.appendChild(c);
    return c;
  };

  const reset = () => {
    const x0 = Number(range.value);
    x0Out.value = x0Out.textContent = x0.toFixed(2);
    xs = [x0];
    gTan.innerHTML = '';
    gPts.innerHTML = '';
    point(x0);
    renderTable();
    stepBtn.disabled = false;
  };

  const step = () => {
    const x = xs[xs.length - 1];
    const next = x - f(x) / df(x);
    // Tangente en (x, f(x)) prolongée jusqu'à l'axe des abscisses
    const xa = Math.min(X[1], Math.max(X[0], x + 0.25));
    const ya = f(x) + df(x) * (xa - x);
    const drop = el('path', { d: `M${sx(x)} ${sy(0)}V${sy(Math.min(Y[1], f(x)))}`, class: 'nt-drop', fill: 'none' });
    const tan = el('path', {
      d: `M${sx(xa)} ${sy(Math.min(Y[1] + 2, ya))}L${sx(next)} ${sy(0)}`,
      class: 'nt-tangent',
      fill: 'none',
    });
    gTan.append(drop, tan);
    if (motion) {
      [drop, tan].forEach((p) => {
        const len = p.getTotalLength();
        gsap.fromTo(p, { strokeDasharray: len, strokeDashoffset: len }, { strokeDashoffset: 0, duration: 0.7, ease: 'power2.inOut', clearProps: 'strokeDasharray' });
      });
      drop.style.strokeDasharray = '';
    }
    const c = point(next);
    if (motion) gsap.from(c, { attr: { r: 0 }, duration: 0.5, delay: 0.55, ease: 'back.out(3)' });
    xs.push(next);
    renderTable();
    if (xs.length > 7 || Math.abs(next - x) < 1e-13) stepBtn.disabled = true;
  };

  range.addEventListener('input', reset);
  stepBtn.addEventListener('click', step);
  resetBtn.addEventListener('click', reset);
  reset();
  svg.dataset.ready = 'true';
}
