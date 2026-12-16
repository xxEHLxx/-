/**
 * lab.js — four real, self-contained experiments.
 *   E-01 variable type · E-02 generative covers · E-03 signal field · E-04 text decode
 * Every animated piece can be paused and honours reduced motion.
 */
import { projects } from '../data/projects.js';
import { renderCover } from './covers.js';
import { $, $$, env, esc, clamp, copyText } from './utilities.js';
import { toast, announce } from './accessibility.js';

export async function init() {
  initType();
  initCovers();
  initField();
  initScramble();
}

/* E-01 — Variable type ------------------------------------------------------------ */
function initType() {
  const specimen = $('[data-type-specimen]');
  if (!specimen) return;
  const inputs = $$('[data-axis]');
  const css = $('[data-type-css]');
  const sweep = $('[data-type-sweep]');
  const state = { wdth: 100, wght: 700 };

  const apply = () => {
    specimen.style.fontVariationSettings = `'wdth' ${state.wdth}, 'wght' ${state.wght}`;
    inputs.forEach((input) => {
      input.value = state[input.dataset.axis];
      const out = $(`[data-out="${input.dataset.axis}"]`);
      if (out) out.textContent = Math.round(state[input.dataset.axis]);
    });
    if (css) css.textContent = `font-variation-settings: 'wdth' ${Math.round(state.wdth)}, 'wght' ${Math.round(state.wght)};`;
  };

  inputs.forEach((input) =>
    input.addEventListener('input', () => {
      stopSweep();
      state[input.dataset.axis] = Number(input.value);
      apply();
    })
  );

  // Keep the specimen short and on one line
  specimen.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') e.preventDefault();
  });
  specimen.addEventListener('input', () => {
    if (specimen.textContent.length > 24) specimen.textContent = specimen.textContent.slice(0, 24);
  });
  specimen.addEventListener('blur', () => {
    if (!specimen.textContent.trim()) specimen.textContent = 'SYSTÈMES';
  });

  $('[data-type-copy]')?.addEventListener('click', async () => {
    const ok = await copyText(css.textContent);
    toast(ok ? 'Déclaration CSS copiée.' : 'Copie impossible.', { tone: ok ? 'info' : 'error' });
  });

  let raf = 0;
  const stopSweep = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    sweep?.setAttribute('aria-pressed', 'false');
  };
  sweep?.addEventListener('click', () => {
    if (raf) return stopSweep();
    if (env.reducedMotion) {
      state.wdth = 62 + Math.round(Math.random() * 63);
      state.wght = 100 + Math.round(Math.random() * 800);
      apply();
      return;
    }
    sweep.setAttribute('aria-pressed', 'true');
    const t0 = performance.now();
    const loop = (t) => {
      const k = (t - t0) / 1000;
      state.wdth = 93.5 + Math.sin(k * 0.9) * 31.5;
      state.wght = 500 + Math.sin(k * 1.3 + 1) * 400;
      apply();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  });

  apply();
}

/* E-02 — Generative covers ---------------------------------------------------- */
function initCovers() {
  const canvas = $('[data-cover-canvas]');
  if (!canvas) return;
  const surfaces = [
    { id: 'dark', label: 'Anthracite' },
    { id: 'ink', label: 'Encre' },
    { id: 'paper', label: 'Papier' },
    { id: 'signal', label: 'Signal' },
  ];
  const sources = projects.map((p) => ({ motif: p.cover.motif, name: p.name, index: p.index }));
  const state = { source: 0, surface: 'dark', seed: 0 };

  const radios = (name, items, checked) =>
    items
      .map(
        (item, i) => `<label class="chip">
          <input type="radio" name="${name}" value="${i}" ${i === checked ? 'checked' : ''}>
          <span>${esc(item.label || item.name)}</span>
        </label>`
      )
      .join('');

  $('[data-cover-motifs]').innerHTML = radios('cover-motif', sources, 0);
  $('[data-cover-surfaces]').innerHTML = radios('cover-surface', surfaces, 0);

  const render = () => {
    const src = sources[state.source];
    canvas.innerHTML = renderCover(src.motif, {
      variant: state.seed,
      surface: state.surface,
      label: src.name,
      index: src.index,
      width: 1200,
      height: 750,
      title: `Composition générative « ${src.motif} », graine ${state.seed}`,
    });
    $('[data-cover-seed]').textContent = state.seed;
    $('[data-cover-caption]').textContent = `Motif « ${src.motif} » — ${src.name} · surface ${surfaces.find((s) => s.id === state.surface).label.toLowerCase()} · graine ${state.seed}`;
  };

  document.addEventListener('change', (e) => {
    if (e.target.name === 'cover-motif') state.source = Number(e.target.value);
    else if (e.target.name === 'cover-surface') state.surface = surfaces[Number(e.target.value)].id;
    else return;
    render();
  });
  $$('[data-cover-step]').forEach((b) =>
    b.addEventListener('click', () => {
      state.seed = clamp(state.seed + Number(b.dataset.coverStep), 0, 999);
      render();
    })
  );
  $('[data-cover-download]')?.addEventListener('click', () => {
    const src = sources[state.source];
    const blob = new Blob([canvas.innerHTML], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wl-${src.motif}-${state.surface}-${state.seed}.svg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    announce('Téléchargement du SVG lancé.');
  });

  render();
}

/* E-03 — Signal field ---------------------------------------------------------------- */
function initField() {
  const canvas = $('[data-field]');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const params = { radius: 160, force: 1 };
  const source = { x: -9999, y: -9999, tx: -9999, ty: -9999, active: false };
  const pulses = [];
  let points = [];
  let W = 0;
  let H = 0;
  let dpr = 1;
  let raf = 0;
  let paused = false;
  let visible = false;
  let colors = {};

  const readColors = () => {
    const cs = getComputedStyle(canvas);
    colors = { fg: cs.getPropertyValue('--fg').trim() || '#ece8df', accent: cs.getPropertyValue('--accent').trim() || '#ff5a1f' };
  };

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const step = W < 600 ? 22 : 28;
    points = [];
    for (let y = step / 2; y < H; y += step) {
      for (let x = step / 2; x < W; x += step) points.push({ ox: x, oy: y, x, y, vx: 0, vy: 0, glow: 0 });
    }
    readColors();
    if (!raf) draw();
  };

  const step = () => {
    source.x += (source.tx - source.x) * 0.18;
    source.y += (source.ty - source.y) * 0.18;
    const R = params.radius;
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
          fx += (dx / d) * k * 26;
          fy += (dy / d) * k * 26;
          glow = Math.max(glow, 1 - d / R);
        }
      }
      for (const pulse of pulses) {
        const dx = p.ox - pulse.x;
        const dy = p.oy - pulse.y;
        const d = Math.hypot(dx, dy);
        const band = Math.abs(d - pulse.r);
        if (band < 40 && d > 0.01) {
          const k = (1 - band / 40) * pulse.life * params.force;
          fx += (dx / d) * k * 18;
          fy += (dy / d) * k * 18;
          glow = Math.max(glow, k);
        }
      }
      // spring back to rest
      p.vx = (p.vx + (p.ox + fx - p.x) * 0.12) * 0.78;
      p.vy = (p.vy + (p.oy + fy - p.y) * 0.12) * 0.78;
      p.x += p.vx;
      p.y += p.vy;
      p.glow += (glow - p.glow) * 0.2;
    }
    for (let i = pulses.length - 1; i >= 0; i -= 1) {
      pulses[i].r += 9;
      pulses[i].life *= 0.965;
      if (pulses[i].life < 0.05) pulses.splice(i, 1);
    }
  };

  const draw = () => {
    ctx.clearRect(0, 0, W, H);
    for (const p of points) {
      const g = clamp(p.glow, 0, 1);
      ctx.fillStyle = g > 0.08 ? colors.accent : colors.fg;
      ctx.globalAlpha = 0.28 + g * 0.72;
      const s = 1.6 + g * 3.2;
      ctx.fillRect(p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
    if (source.active) {
      ctx.strokeStyle = colors.accent;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(source.x - 10, source.y);
      ctx.lineTo(source.x + 10, source.y);
      ctx.moveTo(source.x, source.y - 10);
      ctx.lineTo(source.x, source.y + 10);
      ctx.stroke();
    }
  };

  const loop = () => {
    step();
    draw();
    raf = requestAnimationFrame(loop);
  };
  const start = () => {
    if (raf || paused || !visible || env.reducedMotion) return;
    raf = requestAnimationFrame(loop);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  /* reduced motion: settle the field instantly and draw a still frame */
  const still = () => {
    for (let i = 0; i < 60; i += 1) step();
    draw();
  };
  const nudge = () => (env.reducedMotion || paused ? still() : start());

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
    nudge();
  });
  canvas.addEventListener('pointerleave', () => {
    source.active = false;
    nudge();
  });
  canvas.addEventListener('pointerdown', (e) => {
    const { x, y } = local(e);
    pulses.push({ x, y, r: 0, life: 1 });
    nudge();
  });
  canvas.addEventListener('focus', () => {
    if (!source.active) {
      source.x = source.tx = W / 2;
      source.y = source.ty = H / 2;
      source.active = true;
      nudge();
    }
  });
  canvas.addEventListener('blur', () => {
    source.active = false;
    nudge();
  });
  canvas.addEventListener('keydown', (e) => {
    const d = e.shiftKey ? 80 : 28;
    const moves = { ArrowLeft: [-d, 0], ArrowRight: [d, 0], ArrowUp: [0, -d], ArrowDown: [0, d] };
    if (moves[e.key]) {
      e.preventDefault();
      source.active = true;
      source.tx = clamp(source.tx + moves[e.key][0], 0, W);
      source.ty = clamp(source.ty + moves[e.key][1], 0, H);
      nudge();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pulses.push({ x: source.tx, y: source.ty, r: 0, life: 1 });
      nudge();
    }
  });

  $$('[data-field-param]').forEach((input) =>
    input.addEventListener('input', () => {
      params[input.dataset.fieldParam] = Number(input.value);
      const out = $(`[data-field-out="${input.dataset.fieldParam}"]`);
      if (out) out.textContent = input.dataset.fieldParam === 'force' ? Number(input.value).toFixed(1) : input.value;
      nudge();
    })
  );
  $('[data-field-pulse]')?.addEventListener('click', () => {
    pulses.push({ x: source.active ? source.tx : W / 2, y: source.active ? source.ty : H / 2, r: 0, life: 1 });
    nudge();
  });
  const pauseBtn = $('[data-field-pause]');
  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.setAttribute('aria-pressed', String(paused));
    pauseBtn.querySelectorAll('.roll__a, .roll__b').forEach((n) => (n.textContent = paused ? 'Reprendre' : 'Pause'));
    if (paused) stop();
    else start();
  });

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) start();
    else stop();
  }).observe(canvas);

  new ResizeObserver(() => resize()).observe(canvas);
  resize();
}

/* E-04 — Text decode -------------------------------------------------------------------- */
const GLYPHS = '▚▞▖▗▘▝░▒/\\|—+×*#<>{}[]01';

function initScramble() {
  const form = $('[data-scramble-form]');
  if (!form) return;
  const input = $('[data-scramble-input]', form);
  const visual = $('[data-scramble-visual]');
  const sr = $('[data-scramble-sr]');
  let raf = 0;

  const play = (text) => {
    cancelAnimationFrame(raf);
    sr.textContent = text;
    if (env.reducedMotion) {
      visual.textContent = text;
      return;
    }
    const chars = [...text];
    const duration = 500 + chars.length * 45;
    const t0 = performance.now();
    const frame = (t) => {
      const progress = clamp((t - t0) / duration, 0, 1);
      const solved = Math.floor(progress * chars.length * 1.15 - chars.length * 0.15);
      visual.innerHTML = chars
        .map((c, i) => {
          if (c === ' ' || i <= solved) return esc(c);
          if (i > solved + 8) return '<span class="scramble-lab__ghost">·</span>';
          return `<span class="scramble-lab__glyph">${esc(GLYPHS[Math.floor(Math.random() * GLYPHS.length)])}</span>`;
        })
        .join('');
      if (progress < 1) raf = requestAnimationFrame(frame);
      else visual.textContent = text;
    };
    raf = requestAnimationFrame(frame);
  };

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim() || 'Concevoir, c’est décider.';
    play(text);
  });

  // Play once when the bench enters the viewport
  const io = new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      play(input.value.trim());
      io.disconnect();
    }
  }, { threshold: 0.4 });
  io.observe(visual);
}
