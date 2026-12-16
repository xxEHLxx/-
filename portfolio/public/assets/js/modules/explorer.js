import { reducedMotion, $, $$ } from './env.js';
import { scrollToEl } from './scroll.js';

/**
 * Explorer : un point matériel sur une feuille quadrillée.
 *
 * Unités SI, coordonnées en mètres, axe y vers le haut, un carreau = 1 m.
 *   m a = F − m λ v + m Σ g_i
 *   g_i = μ (s_i − p) / (|s_i − p|² + s²)^{3/2} · (1 − r / R)²   si r < R
 * Intégration d’Euler semi-implicite à pas fixe (1/120 s) : v puis p.
 */

const DT = 1 / 120;
const STORE = 'eh-explorer-visited';
const KEYS = {
  arrowup: [0, 1], w: [0, 1], z: [0, 1],
  arrowdown: [0, -1], s: [0, -1],
  arrowleft: [-1, 0], a: [-1, 0], q: [-1, 0],
  arrowright: [1, 0], d: [1, 0],
};

const fr = (v, n = 1) => {
  const s = Math.abs(v) < 0.05 && n === 1 ? (0).toFixed(n) : v.toFixed(n);
  return s.replace('-', '−').replace('.', ',');
};

export function initExplorer() {
  const stage = $('[data-stage]');
  const dataEl = $('#explorer-data');
  if (!stage || !dataEl) return;
  const { stations, model } = JSON.parse(dataEl.textContent);
  const B = model.bounds;

  const canvas = $('[data-stage-canvas]', stage);
  const ctx = canvas.getContext('2d');
  const focusEl = $('[data-stage-focus]', stage);
  const hud = $('[data-hud]', stage);
  const mini = $('[data-mini]', stage);
  const mctx = mini.getContext('2d');
  const card = $('[data-card]', stage);
  const start = $('[data-start]', stage);
  const announce = $('[data-announce]');
  const countEl = $('[data-visited]', stage);

  stage.hidden = false;
  $$('[data-stage-help], .dest__go').forEach((el) => (el.hidden = false));

  /* ——— Couleurs du cahier, lues dans la feuille de style ——— */
  const css = getComputedStyle(document.documentElement);
  const C = Object.fromEntries(
    ['paper', 'grid', 'text', 'muted', 'faint', 'ink', 'red', 'rule'].map((k) => [k, css.getPropertyValue(`--${k}`).trim()]),
  );
  const SERIF = "'Newsreader', Georgia, serif";
  const MONO = "'Courier Prime', 'Courier New', monospace";

  /* ——— État ——— */
  const p = { x: 0, y: 0 };
  const v = { x: 0, y: 0 };
  const acc = { x: 0, y: 0 }; // accélération affichée (lissée)
  const cam = { x: 0, y: 0 };
  const keys = new Set();
  const stick = { x: 0, y: 0, on: false, ox: 0, oy: 0, cx: 0, cy: 0, moved: false };
  let brake = false;
  let pilot = null; // { x, y }
  let current = null;
  let trail = [];
  let trailClock = 0;
  let W = 0, H = 0, S = 24, dpr = 1;
  let running = false;
  let visible = true;
  let hudClock = 0;

  let visited = new Set();
  try {
    visited = new Set(JSON.parse(localStorage.getItem(STORE) || '[]'));
  } catch {
    /* stockage indisponible : on garde la session seulement */
  }
  const saveVisited = () => {
    try {
      localStorage.setItem(STORE, JSON.stringify([...visited]));
    } catch {
      /* rien */
    }
    countEl.textContent = String(visited.size);
    $$('[data-dest]').forEach((li) => li.classList.toggle('is-visited', visited.has(li.dataset.dest)));
  };
  saveVisited();

  /* ——— Repère écran ——— */
  const sx = (x) => W / 2 + (x - cam.x) * S;
  const sy = (y) => H / 2 - (y - cam.y) * S;
  const wx = (px) => cam.x + (px - W / 2) / S;
  const wy = (py) => cam.y - (py - H / 2) / S;

  const resize = () => {
    const r = stage.getBoundingClientRect();
    W = r.width;
    H = r.height;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    S = parseFloat(css.getPropertyValue('--sq')) || 24;
    const md = Math.min(window.devicePixelRatio || 1, 2);
    mini.width = 168 * md;
    mini.height = 124 * md;
    mctx.setTransform(md, 0, 0, md, 0, 0);
  };
  new ResizeObserver(resize).observe(stage);
  resize();

  /* ——— Physique ——— */
  const gravity = (x, y, out) => {
    out.x = 0;
    out.y = 0;
    for (const s of stations) {
      const dx = s.x - x;
      const dy = s.y - y;
      const r = Math.hypot(dx, dy);
      if (r >= model.reach) continue;
      const fade = (1 - r / model.reach) ** 2;
      const k = (model.mu * fade) / (r * r + model.soft * model.soft) ** 1.5;
      out.x += k * dx;
      out.y += k * dy;
    }
    return out;
  };

  const g = { x: 0, y: 0 };
  const step = () => {
    // Commande : clavier, manche virtuel, sinon pilote automatique
    let fx = 0, fy = 0;
    keys.forEach((k) => {
      fx += KEYS[k][0];
      fy += KEYS[k][1];
    });
    const kn = Math.hypot(fx, fy);
    if (kn) {
      fx /= kn;
      fy /= kn;
    } else if (stick.on) {
      fx = stick.x;
      fy = stick.y;
    }
    const aMax = model.thrust / model.mass;
    let ax = fx * aMax;
    let ay = fy * aMax;
    if ((kn || stick.on) && (fx || fy)) pilot = null;
    if (pilot && !kn) {
      // Correcteur proportionnel-dérivé, presque critique : kd ≈ 2√kp
      let dx = 2 * (pilot.x - p.x) - 2.6 * v.x;
      let dy = 2 * (pilot.y - p.y) - 2.6 * v.y;
      const n = Math.hypot(dx, dy);
      if (n > aMax) {
        dx *= aMax / n;
        dy *= aMax / n;
      }
      ax = dx;
      ay = dy;
      if (Math.hypot(pilot.x - p.x, pilot.y - p.y) < 0.4 && Math.hypot(v.x, v.y) < 0.3) pilot = null;
    }
    gravity(p.x, p.y, g);
    const lambda = brake ? model.brake : model.drag;
    const tx = ax + g.x - lambda * v.x;
    const ty = ay + g.y - lambda * v.y;
    v.x += tx * DT;
    v.y += ty * DT;
    p.x += v.x * DT;
    p.y += v.y * DT;
    // Rebonds sur les bords, avec perte d’énergie
    const e = model.restitution;
    if (p.x < B.x0) { p.x = B.x0; v.x = -e * v.x; }
    if (p.x > B.x1) { p.x = B.x1; v.x = -e * v.x; }
    if (p.y < B.y0) { p.y = B.y0; v.y = -e * v.y; }
    if (p.y > B.y1) { p.y = B.y1; v.y = -e * v.y; }
    // Accélération affichée, filtrée pour ne pas trembler
    acc.x += (tx - acc.x) * 0.08;
    acc.y += (ty - acc.y) * 0.08;

    trailClock += DT;
    if (trailClock > 1 / 30) {
      trailClock = 0;
      const last = trail[trail.length - 1];
      if (!last || Math.hypot(last.x - p.x, last.y - p.y) > 0.05) {
        trail.push({ x: p.x, y: p.y });
        if (trail.length > 320) trail.shift();
      }
    }
  };

  /* ——— Exercice à proximité ——— */
  const nearest = (x, y, max) => {
    let best = null, bd = max;
    for (const s of stations) {
      const d = Math.hypot(s.x - x, s.y - y);
      if (d < bd) {
        bd = d;
        best = s;
      }
    }
    return best;
  };

  const updateCurrent = () => {
    const s = nearest(p.x, p.y, model.capture);
    if (s === current) return;
    current = s;
    if (!s) {
      card.hidden = true;
      return;
    }
    $('[data-card-label]', card).textContent = `${s.label} · ${s.kicker}`;
    $('[data-card-title]', card).textContent = s.title;
    $('[data-card-text]', card).textContent = s.text;
    const link = $('[data-card-link]', card);
    link.href = s.href;
    link.textContent = s.label === 'Page' ? 'Ouvrir la page' : 'Ouvrir l’exercice';
    card.hidden = false;
    announce.textContent = `${s.title} à proximité. Entrée pour ouvrir.`;
    if (!visited.has(s.id)) {
      visited.add(s.id);
      saveVisited();
    }
  };

  /* ——— Dessin ——— */
  const arrow = (x0, y0, x1, y1, color, width, label) => {
    const dx = x1 - x0, dy = y1 - y0;
    const L = Math.hypot(dx, dy);
    if (L < 4) return;
    const ux = dx / L, uy = dy / L;
    const h = Math.min(9, L * 0.4);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1 - ux * h * 0.6, y1 - uy * h * 0.6);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - ux * h - uy * h * 0.45, y1 - uy * h + ux * h * 0.45);
    ctx.lineTo(x1 - ux * h + uy * h * 0.45, y1 - uy * h - ux * h * 0.45);
    ctx.closePath();
    ctx.fill();
    if (label) {
      ctx.font = `italic 400 18px ${SERIF}`;
      ctx.fillText(label, x1 + ux * 6 + 4, y1 + uy * 6 - 4);
    }
  };

  const draw = () => {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = C.paper;
    ctx.fillRect(0, 0, W, H);

    // Quadrillage : un carreau par mètre
    const xa = Math.floor(wx(0)), xb = Math.ceil(wx(W));
    const ya = Math.floor(wy(H)), yb = Math.ceil(wy(0));
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = xa; x <= xb; x++) {
      const X = Math.round(sx(x)) + 0.5;
      ctx.moveTo(X, 0);
      ctx.lineTo(X, H);
    }
    for (let y = ya; y <= yb; y++) {
      const Y = Math.round(sy(y)) + 0.5;
      ctx.moveTo(0, Y);
      ctx.lineTo(W, Y);
    }
    ctx.stroke();

    // Cadre du terrain
    ctx.strokeStyle = C.text;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(sx(B.x0), sy(B.y1), (B.x1 - B.x0) * S, (B.y1 - B.y0) * S);
    ctx.globalAlpha = 1;

    // Axes, graduations tous les 5 m
    arrow(sx(B.x0), sy(0), sx(B.x1), sy(0), C.text, 1.2, '');
    arrow(sx(0), sy(B.y0), sx(0), sy(B.y1), C.text, 1.2, '');
    ctx.fillStyle = C.text;
    ctx.font = `italic 400 18px ${SERIF}`;
    ctx.fillText('x', sx(B.x1) - 14, sy(0) - 10);
    ctx.fillText('y', sx(0) + 10, sy(B.y1) + 18);
    ctx.fillText('O', sx(0) - 16, sy(0) + 18);
    ctx.font = `12px ${MONO}`;
    ctx.fillStyle = C.faint;
    ctx.strokeStyle = C.text;
    ctx.lineWidth = 1;
    ctx.beginPath();
    // Pas de graduation sous le nom d’une destination
    const crowded = (x, y) => stations.some((s) => Math.abs(s.x - x) < 4 && y - s.y > -1 && y - s.y < 4);
    for (let x = Math.ceil(B.x0 / 5) * 5; x < B.x1; x += 5) {
      if (!x || crowded(x, 0)) continue;
      ctx.moveTo(sx(x), sy(0) - 4);
      ctx.lineTo(sx(x), sy(0) + 4);
      ctx.fillText(fr(x, 0), sx(x) - 8, sy(0) + 18);
    }
    for (let y = Math.ceil(B.y0 / 5) * 5; y < B.y1; y += 5) {
      if (!y || crowded(0, y)) continue;
      ctx.moveTo(sx(0) - 4, sy(y));
      ctx.lineTo(sx(0) + 4, sy(y));
      ctx.fillText(fr(y, 0), sx(0) + 8, sy(y) + 4);
    }
    ctx.stroke();

    // Champ d’attraction autour du point (une flèche tous les 2 m)
    ctx.globalAlpha = 0.4;
    const f = { x: 0, y: 0 };
    for (let x = Math.ceil((p.x - 12) / 2) * 2; x <= p.x + 12; x += 2) {
      for (let y = Math.ceil((p.y - 9) / 2) * 2; y <= p.y + 9; y += 2) {
        gravity(x, y, f);
        const n = Math.hypot(f.x, f.y);
        if (n < 0.05) continue;
        const L = Math.min(n * 0.5, 1.4) / n;
        arrow(sx(x), sy(y), sx(x + f.x * L), sy(y + f.y * L), C.red, 1, '');
      }
    }
    ctx.globalAlpha = 1;

    // Destinations
    for (const s of stations) {
      const X = sx(s.x), Y = sy(s.y);
      if (X < -200 || X > W + 200 || Y < -200 || Y > H + 200) continue;
      ctx.setLineDash([3, 5]);
      ctx.strokeStyle = C.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(X, Y, model.reach * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(X, Y, S, 0, Math.PI * 2);
      ctx.fillStyle = C.paper;
      ctx.fill();
      if (visited.has(s.id)) {
        ctx.globalAlpha = 0.16;
        ctx.fillStyle = C.ink;
        ctx.fill();
        ctx.globalAlpha = 1;
      }
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = s === current ? 2.5 : 1.5;
      ctx.stroke();
      ctx.fillStyle = C.ink;
      ctx.beginPath();
      ctx.arc(X, Y, 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = C.red;
      ctx.font = `13px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.fillText(s.label, X, Y - S - 30);
      ctx.fillStyle = C.text;
      ctx.font = `italic 400 21px ${SERIF}`;
      ctx.fillText(s.title, X, Y - S - 10);
      ctx.textAlign = 'start';
    }

    // Trajectoire : l’encre pâlit avec le temps
    if (trail.length > 1) {
      ctx.strokeStyle = C.ink;
      ctx.lineWidth = 1.5;
      ctx.lineJoin = 'round';
      const n = trail.length;
      for (let i = 1; i < n; i++) {
        ctx.globalAlpha = 0.05 + 0.55 * (i / n);
        ctx.beginPath();
        ctx.moveTo(sx(trail[i - 1].x), sy(trail[i - 1].y));
        ctx.lineTo(sx(trail[i].x), sy(trail[i].y));
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    // Cible du pilote automatique
    if (pilot) {
      const X = sx(pilot.x), Y = sy(pilot.y);
      ctx.strokeStyle = C.red;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(X - 6, Y - 6); ctx.lineTo(X + 6, Y + 6);
      ctx.moveTo(X + 6, Y - 6); ctx.lineTo(X - 6, Y + 6);
      ctx.stroke();
    }

    // Le point matériel M et ses vecteurs v (encre) et a (rouge)
    const X = sx(p.x), Y = sy(p.y);
    if (Math.hypot(v.x, v.y) > 0.2) arrow(X, Y, sx(p.x + v.x * 0.6), sy(p.y + v.y * 0.6), C.ink, 2, 'v');
    if (Math.hypot(acc.x, acc.y) > 0.3) arrow(X, Y, sx(p.x + acc.x * 0.45), sy(p.y + acc.y * 0.45), C.red, 2, 'a');
    ctx.fillStyle = C.ink;
    ctx.beginPath();
    ctx.arc(X, Y, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = `italic 400 18px ${SERIF}`;
    ctx.fillText('M', X - 22, Y - 10);

    // Manche virtuel
    if (stick.on && stick.moved) {
      ctx.strokeStyle = C.ink;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(stick.ox, stick.oy, 60, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      arrow(stick.ox, stick.oy, stick.ox + stick.x * 60, stick.oy - stick.y * 60, C.ink, 2, 'F');
    }

    drawMini();
  };

  const MW = 168, MH = 124, MPAD = 6;
  const ms = Math.min((MW - 2 * MPAD) / (B.x1 - B.x0), (MH - 2 * MPAD) / (B.y1 - B.y0));
  const mx = (x) => MPAD + (x - B.x0) * ms;
  const my = (y) => MH - MPAD - (y - B.y0) * ms;
  const drawMini = () => {
    mctx.clearRect(0, 0, MW, MH);
    mctx.fillStyle = 'rgba(255,255,255,0.92)';
    mctx.fillRect(0, 0, MW, MH);
    mctx.strokeStyle = C.text;
    mctx.lineWidth = 1;
    mctx.strokeRect(mx(B.x0) + 0.5, my(B.y1) + 0.5, (B.x1 - B.x0) * ms, (B.y1 - B.y0) * ms);
    mctx.strokeStyle = C.rule;
    mctx.strokeRect(mx(wx(0)), my(wy(0)), (W / S) * ms, (H / S) * ms);
    for (const s of stations) {
      mctx.beginPath();
      mctx.arc(mx(s.x), my(s.y), 3.5, 0, Math.PI * 2);
      mctx.strokeStyle = C.ink;
      mctx.fillStyle = visited.has(s.id) ? C.ink : C.paper;
      mctx.fill();
      mctx.stroke();
    }
    mctx.fillStyle = C.red;
    mctx.beginPath();
    mctx.arc(mx(p.x), my(p.y), 3, 0, Math.PI * 2);
    mctx.fill();
  };

  const updateHud = () => {
    const parts = [
      `x = ${fr(p.x)} m`,
      `y = ${fr(p.y)} m`,
      `|v| = ${fr(Math.hypot(v.x, v.y))} m/s`,
      `|a| = ${fr(Math.hypot(acc.x, acc.y))} m/s²`,
    ];
    // Terrain étroit : une grandeur par ligne, pour laisser la place à la mini-carte
    hud.textContent = W < 560 ? parts.join('\n') : `${parts[0]}   ${parts[1]}\n${parts[2]}   ${parts[3]}`;
  };

  /* ——— Boucle ——— */
  let last = 0, acc0 = 0;
  const frame = (t) => {
    if (!running) return;
    const dt = Math.min(0.1, last ? (t - last) / 1000 : 0);
    last = t;
    acc0 += dt;
    while (acc0 >= DT) {
      step();
      acc0 -= DT;
    }
    updateCurrent();
    if (reducedMotion) {
      cam.x = p.x;
      cam.y = p.y;
    } else {
      const k = 1 - Math.exp(-dt * 6);
      cam.x += (p.x - cam.x) * k;
      cam.y += (p.y - cam.y) * k;
    }
    draw();
    hudClock += dt;
    if (hudClock > 0.1) {
      hudClock = 0;
      updateHud();
    }
    requestAnimationFrame(frame);
  };
  const setRunning = (on) => {
    if (on === running) return;
    running = on;
    last = 0;
    if (on) requestAnimationFrame(frame);
  };
  const sync = () => setRunning(visible && !document.hidden);
  new IntersectionObserver(([e]) => {
    visible = e.isIntersecting;
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  draw();
  updateHud();
  document.fonts?.ready.then(draw);

  /* ——— Commandes ——— */
  const begin = () => {
    start.hidden = true;
    focusEl.focus({ preventScroll: true });
  };
  $('[data-start-btn]', stage).addEventListener('click', begin);

  focusEl.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if (KEYS[k]) {
      e.preventDefault();
      keys.add(k);
      start.hidden = true;
    } else if (k === ' ') {
      e.preventDefault();
      brake = true;
    } else if (k === 'enter' && current) {
      e.preventDefault();
      window.location.href = current.href;
    }
  });
  focusEl.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase();
    keys.delete(k);
    if (k === ' ') brake = false;
  });
  focusEl.addEventListener('blur', () => {
    keys.clear();
    brake = false;
  });

  const local = (e) => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  focusEl.addEventListener('pointerdown', (e) => {
    focusEl.setPointerCapture(e.pointerId);
    focusEl.focus({ preventScroll: true });
    start.hidden = true;
    [stick.ox, stick.oy] = local(e);
    stick.on = true;
    stick.moved = false;
    stick.x = stick.y = 0;
  });
  focusEl.addEventListener('pointermove', (e) => {
    if (!stick.on) return;
    const [x, y] = local(e);
    const dx = x - stick.ox, dy = y - stick.oy;
    const d = Math.hypot(dx, dy);
    if (d > 8) stick.moved = true;
    if (!stick.moved) return;
    const m = Math.min(d, 60) / 60;
    stick.x = (dx / d) * m;
    stick.y = (-dy / d) * m;
  });
  const release = (e) => {
    if (!stick.on) return;
    if (!stick.moved && e.type === 'pointerup') {
      // Toucher : aller vers l’exercice touché, ou vers le point touché
      const [x, y] = local(e);
      const t = { x: wx(x), y: wy(y) };
      const s = nearest(t.x, t.y, 3);
      goTo(s || t);
    }
    stick.on = false;
    stick.x = stick.y = 0;
  };
  focusEl.addEventListener('pointerup', release);
  focusEl.addEventListener('pointercancel', release);

  const goTo = (t) => {
    pilot = {
      x: Math.min(B.x1, Math.max(B.x0, t.x)),
      y: Math.min(B.y1, Math.max(B.y0, t.y)),
    };
  };

  mini.addEventListener('click', (e) => {
    const r = mini.getBoundingClientRect();
    const x = B.x0 + (e.clientX - r.left - MPAD) / ms;
    const y = B.y0 + (MH - MPAD - (e.clientY - r.top)) / ms;
    start.hidden = true;
    goTo(nearest(x, y, Infinity));
    focusEl.focus({ preventScroll: true });
  });

  $$('[data-goto]').forEach((btn) =>
    btn.addEventListener('click', () => {
      const s = stations.find((x) => x.id === btn.dataset.goto);
      if (!s) return;
      start.hidden = true;
      goTo(s);
      announce.textContent = `En route vers ${s.title}.`;
      scrollToEl(focusEl, { offset: -120 });
    }),
  );
}
