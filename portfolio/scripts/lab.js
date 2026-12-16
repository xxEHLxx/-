/**
 * lab.js — three small, self-contained experiments.
 *   1. variable type · 2. generated illustrations · 3. dot field
 * Nothing loops forever: the field stops as soon as it is at rest,
 * and every animation honours reduced motion.
 */
import { caseStudies } from '../data/projects.js';
import { renderCover, surfaces } from './covers.js';
import { $, $$, env, esc, clamp, copyText } from './utilities.js';
import { toast, announce } from './accessibility.js';

export async function init() {
  initType();
  initCovers();
  initField();
}

/* 1 — Variable type ---------------------------------------------------------- */
function initType() {
  const specimen = $('[data-type-specimen]');
  if (!specimen) return;
  const inputs = $$('[data-axis]');
  const css = $('[data-type-css]');
  const state = { wght: 600, wdth: 100 };

  const apply = () => {
    specimen.style.fontWeight = state.wght;
    specimen.style.fontStretch = `${state.wdth}%`;
    inputs.forEach((input) => {
      const out = $(`[data-out="${input.dataset.axis}"]`);
      if (out) out.textContent = state[input.dataset.axis];
    });
    css.textContent = `font-weight: ${state.wght}; font-stretch: ${state.wdth}%;`;
  };

  inputs.forEach((input) =>
    input.addEventListener('input', () => {
      state[input.dataset.axis] = Number(input.value);
      apply();
    })
  );

  // Keep the specimen short and on one line
  specimen.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault();
  });
  specimen.addEventListener('input', () => {
    if (specimen.textContent.length > 32) specimen.textContent = specimen.textContent.slice(0, 32);
  });
  specimen.addEventListener('blur', () => {
    if (!specimen.textContent.trim()) specimen.textContent = 'Bonjour, Lionel';
  });

  $('[data-type-copy]')?.addEventListener('click', async () => {
    const ok = await copyText(css.textContent);
    toast(ok ? 'CSS copié.' : 'Copie impossible.', { tone: ok ? 'info' : 'error' });
  });

  apply();
}

/* 2 — Generated illustrations --------------------------------------------------- */
function initCovers() {
  const canvas = $('[data-cover-canvas]');
  if (!canvas) return;
  const sources = caseStudies.map((p) => ({ motif: p.cover, name: p.name, slug: p.slug }));
  const state = { source: 0, surface: 'paper', seed: 0 };

  const radios = (name, items, checked) =>
    items
      .map(
        (item, i) => `<label class="chip"><input type="radio" name="${name}" value="${i}" ${i === checked ? 'checked' : ''}><span>${esc(item.label || item.name)}</span></label>`
      )
      .join('');

  $('[data-cover-motifs]').innerHTML = radios('cover-motif', sources, 0);
  $('[data-cover-surfaces]').innerHTML = radios('cover-surface', surfaces, 0);

  const render = () => {
    const src = sources[state.source];
    const surfaceLabel = surfaces.find((s) => s.id === state.surface).label.toLowerCase();
    canvas.innerHTML = renderCover(src.motif, {
      seed: state.seed ? `${src.slug}:${state.seed}` : src.slug,
      surface: state.surface,
      width: 1200,
      height: 750,
      title: `Illustration générée pour ${src.name}, variante ${state.seed}`,
    });
    $('[data-cover-seed]').textContent = state.seed;
    $('[data-cover-caption]').textContent = `${src.name} · ${surfaceLabel} · variante ${state.seed}`;
  };

  canvas.closest('.bench').addEventListener('change', (e) => {
    if (e.target.name === 'cover-motif') state.source = Number(e.target.value);
    else if (e.target.name === 'cover-surface') state.surface = surfaces[Number(e.target.value)].id;
    else return;
    render();
  });
  $$('[data-cover-step]').forEach((b) =>
    b.addEventListener('click', () => {
      state.seed = clamp(state.seed + Number(b.dataset.coverStep), 0, 999);
      render();
      announce(`Variante ${state.seed}`);
    })
  );
  $('[data-cover-download]')?.addEventListener('click', () => {
    const src = sources[state.source];
    const blob = new Blob([canvas.innerHTML], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${src.slug}-${state.surface}-${state.seed}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Téléchargement du SVG lancé.');
  });

  render();
}

/* 3 — Dot field -------------------------------------------------------------- */
function initField() {
  const canvas = $('[data-field]');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const params = { radius: 140, force: 1 };
  const source = { x: 0, y: 0, tx: 0, ty: 0, active: false };
  const pulses = [];
  let points = [];
  let W = 0;
  let H = 0;
  let raf = 0;
  let visible = true;
  let colors = { fg: '#1c1b19', accent: '#b8401a' };

  const readColors = () => {
    const cs = getComputedStyle(document.documentElement);
    colors = { fg: cs.getPropertyValue('--ink').trim() || colors.fg, accent: cs.getPropertyValue('--accent').trim() || colors.accent };
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const gap = W < 600 ? 20 : 26;
    points = [];
    for (let y = gap / 2; y < H; y += gap) {
      for (let x = gap / 2; x < W; x += gap) points.push({ ox: x, oy: y, x, y, vx: 0, vy: 0, glow: 0 });
    }
    readColors();
    draw();
  };

  /** One physics step. Returns the total motion, used to detect rest. */
  const step = () => {
    source.x += (source.tx - source.x) * 0.2;
    source.y += (source.ty - source.y) * 0.2;
    const R = params.radius;
    let energy = 0;
    for (const p of points) {
      let fx = 0;
      let fy = 0;
      let glow = 0;
      if (source.active) {
        const dx = p.ox - source.x;
        const dy = p.oy - source.y;
        const d = Math.hypot(dx, dy);
        if (d < R && d > 0.01) {
          const k = (1 - d / R) ** 2 * params.force;
          fx += (dx / d) * k * 22;
          fy += (dy / d) * k * 22;
          glow = Math.max(glow, 1 - d / R);
        }
      }
      for (const pulse of pulses) {
        const dx = p.ox - pulse.x;
        const dy = p.oy - pulse.y;
        const d = Math.hypot(dx, dy);
        const band = Math.abs(d - pulse.r);
        if (band < 36 && d > 0.01) {
          const k = (1 - band / 36) * pulse.life * params.force;
          fx += (dx / d) * k * 16;
          fy += (dy / d) * k * 16;
          glow = Math.max(glow, k);
        }
      }
      p.vx = (p.vx + (p.ox + fx - p.x) * 0.12) * 0.78;
      p.vy = (p.vy + (p.oy + fy - p.y) * 0.12) * 0.78;
      p.x += p.vx;
      p.y += p.vy;
      const g = p.glow + (glow - p.glow) * 0.2;
      energy += Math.abs(p.vx) + Math.abs(p.vy) + Math.abs(g - p.glow);
      p.glow = g;
    }
    for (let i = pulses.length - 1; i >= 0; i -= 1) {
      pulses[i].r += 8;
      pulses[i].life *= 0.965;
      if (pulses[i].life < 0.05) pulses.splice(i, 1);
    }
    energy += Math.abs(source.tx - source.x) + Math.abs(source.ty - source.y);
    return energy + pulses.length;
  };

  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    for (const p of points) {
      const g = clamp(p.glow, 0, 1);
      ctx.fillStyle = g > 0.08 ? colors.accent : colors.fg;
      ctx.globalAlpha = 0.34 + g * 0.66;
      const s = 2.2 + g * 2.6;
      ctx.beginPath();
      ctx.arc(p.x, p.y, s / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  };

  // Runs only while something moves; stops by itself at rest.
  const loop = () => {
    const energy = step();
    draw();
    raf = energy > 0.05 && visible ? requestAnimationFrame(loop) : 0;
  };
  const wake = () => {
    if (env.reducedMotion) {
      // Settle instantly and draw a still frame
      for (let i = 0; i < 80; i += 1) step();
      pulses.length = 0;
      draw();
      return;
    }
    if (!raf && visible) raf = requestAnimationFrame(loop);
  };

  const local = (e) => {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };
  canvas.addEventListener('pointermove', (e) => {
    const { x, y } = local(e);
    if (!source.active) {
      source.x = x;
      source.y = y;
    }
    source.tx = x;
    source.ty = y;
    source.active = true;
    wake();
  });
  canvas.addEventListener('pointerleave', () => {
    source.active = false;
    wake();
  });
  canvas.addEventListener('pointerdown', (e) => {
    const { x, y } = local(e);
    pulses.push({ x, y, r: 0, life: 1 });
    wake();
  });
  canvas.addEventListener('focus', () => {
    if (source.active) return;
    source.x = source.tx = W / 2;
    source.y = source.ty = H / 2;
    source.active = true;
    wake();
  });
  canvas.addEventListener('blur', () => {
    source.active = false;
    wake();
  });
  canvas.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 72 : 26;
    const moves = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (moves[e.key]) {
      e.preventDefault();
      source.active = true;
      source.tx = clamp(source.tx + moves[e.key][0], 0, W);
      source.ty = clamp(source.ty + moves[e.key][1], 0, H);
      wake();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pulses.push({ x: source.tx, y: source.ty, r: 0, life: 1 });
      wake();
    }
  });

  $$('[data-field-param]').forEach((input) =>
    input.addEventListener('input', () => {
      params[input.dataset.fieldParam] = Number(input.value);
      const out = $(`[data-field-out="${input.dataset.fieldParam}"]`);
      if (out) out.textContent = input.dataset.fieldParam === 'force' ? Number(input.value).toFixed(1) : input.value;
    })
  );
  $('[data-field-pulse]')?.addEventListener('click', () => {
    pulses.push({ x: source.active ? source.tx : W / 2, y: source.active ? source.ty : H / 2, r: 0, life: 1 });
    wake();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (!visible && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }).observe(canvas);

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    readColors();
    draw();
  });

  new ResizeObserver(() => resize()).observe(canvas);
  resize();
}
