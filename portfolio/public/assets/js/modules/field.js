import { motion, finePointer, reducedMotion, $, clamp, lerp } from './env.js';

/**
 * Lignes de champ électrique de plusieurs charges ponctuelles (unités arbitraires).
 * Le pointeur agit comme une charge négative mobile ; sans pointeur fin,
 * cette charge se déplace avec le défilement. Le canevas n'est redessiné
 * que lorsqu'un paramètre change : aucune boucle permanente.
 */
export function initField() {
  const canvas = $('[data-field]');
  if (!canvas) return null;
  const hero = canvas.closest('[data-hero]');
  const ctx = canvas.getContext('2d');
  const hud = {
    x: $('[data-hud-x]'),
    y: $('[data-hud-y]'),
    e: $('[data-hud-e]'),
  };

  const styles = getComputedStyle(document.documentElement);
  const accent = styles.getPropertyValue('--accent').trim() || '#4c9eff';

  let W = 0, H = 0, dpr = 1;
  let visible = true;
  let growth = motion ? 0 : 1; // progression de l'animation d'apparition (0 → 1)
  let raf = 0;

  // Charges fixes, positions relatives au canevas
  const fixed = [
    { u: 0.66, v: 0.36, q: 1 },
    { u: 0.86, v: 0.7, q: -0.85 },
    { u: 0.2, v: 0.74, q: 0.55 },
  ];
  const probe = { x: 0, y: 0, tx: 0, ty: 0, q: -0.9, active: false };

  const charges = () => [
    ...fixed.map((c) => ({ x: c.u * W, y: c.v * H, q: c.q })),
    ...(probe.active ? [{ x: probe.x, y: probe.y, q: probe.q, probe: true }] : []),
  ];

  const fieldAt = (x, y, list) => {
    let ex = 0, ey = 0;
    for (const c of list) {
      const dx = x - c.x, dy = y - c.y;
      const r2 = dx * dx + dy * dy + 60;
      const inv = c.q / (r2 * Math.sqrt(r2));
      ex += dx * inv;
      ey += dy * inv;
    }
    return [ex, ey];
  };

  const resize = () => {
    const rect = hero.getBoundingClientRect();
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = rect.width;
    H = rect.height;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    if (!probe.active) placeProbeFromScroll(true);
    draw();
  };

  const placeProbeFromScroll = (snap = false) => {
    if (finePointer) return;
    const t = clamp(window.scrollY / Math.max(1, H), 0, 1);
    const a = -0.6 + t * 2.4;
    probe.tx = W * (0.55 + 0.22 * Math.cos(a));
    probe.ty = H * (0.5 + 0.26 * Math.sin(a));
    probe.active = true;
    if (snap) {
      probe.x = probe.tx;
      probe.y = probe.ty;
    }
  };

  function draw() {
    if (!W || !H) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const list = charges();
    const step = Math.max(3, Math.min(W, H) / 220);
    const maxSteps = Math.ceil((Math.max(W, H) * 1.6) / step);
    const limit = Math.floor(maxSteps * growth);
    const margin = 40;

    ctx.lineWidth = 1;
    for (const src of list) {
      if (src.q <= 0) continue;
      const n = Math.round(22 * src.q) + 6;
      for (let k = 0; k < n; k++) {
        const ang = (k / n) * Math.PI * 2 + 0.13;
        let x = src.x + Math.cos(ang) * 6;
        let y = src.y + Math.sin(ang) * 6;
        ctx.beginPath();
        ctx.moveTo(x, y);
        let endProbe = false;
        for (let s = 0; s < limit; s++) {
          // Intégration de Runge-Kutta d'ordre 2 (point milieu)
          let [ex, ey] = fieldAt(x, y, list);
          let m = Math.hypot(ex, ey) || 1;
          const mx = x + (ex / m) * step * 0.5;
          const my = y + (ey / m) * step * 0.5;
          [ex, ey] = fieldAt(mx, my, list);
          m = Math.hypot(ex, ey) || 1;
          x += (ex / m) * step;
          y += (ey / m) * step;
          ctx.lineTo(x, y);
          if (x < -margin || y < -margin || x > W + margin || y > H + margin) break;
          let hit = false;
          for (const c of list) {
            if (c.q < 0 && (x - c.x) ** 2 + (y - c.y) ** 2 < 64) {
              hit = true;
              endProbe = Boolean(c.probe);
              break;
            }
          }
          if (hit) break;
        }
        ctx.strokeStyle = endProbe ? hexA(accent, 0.55) : 'rgba(226, 232, 240, 0.12)';
        ctx.stroke();
      }
    }

    // Charges
    for (const c of list) {
      const r = c.probe ? 10 : 7;
      ctx.beginPath();
      ctx.arc(c.x, c.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#060708';
      ctx.fill();
      ctx.strokeStyle = c.probe ? accent : c.q > 0 ? 'rgba(236,238,241,.9)' : 'rgba(236,238,241,.5)';
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x - 3.5, c.y);
      ctx.lineTo(c.x + 3.5, c.y);
      if (c.q > 0) {
        ctx.moveTo(c.x, c.y - 3.5);
        ctx.lineTo(c.x, c.y + 3.5);
      }
      ctx.stroke();
      if (c.probe) {
        ctx.beginPath();
        ctx.arc(c.x, c.y, 22, 0, Math.PI * 2);
        ctx.strokeStyle = hexA(accent, 0.25);
        ctx.stroke();
      }
    }

    // Lecture instrumentale
    if (hud.x && probe.active) {
      const fx = fixed.map((c) => ({ x: c.u * W, y: c.v * H, q: c.q }));
      const [ex, ey] = fieldAt(probe.x, probe.y, fx);
      hud.x.textContent = ((probe.x / W) * 2 - 1).toFixed(3);
      hud.y.textContent = (1 - (probe.y / H) * 2).toFixed(3);
      hud.e.textContent = (Math.hypot(ex, ey) * 1e4).toFixed(3);
    }
  }

  const loop = () => {
    raf = 0;
    let moving = false;
    if (probe.active) {
      const nx = lerp(probe.x, probe.tx, 0.16);
      const ny = lerp(probe.y, probe.ty, 0.16);
      moving = Math.abs(nx - probe.tx) > 0.4 || Math.abs(ny - probe.ty) > 0.4;
      probe.x = moving ? nx : probe.tx;
      probe.y = moving ? ny : probe.ty;
    }
    if (visible) draw();
    if (moving && visible && !reducedMotion) raf = requestAnimationFrame(loop);
  };
  const kick = () => {
    if (reducedMotion) {
      probe.x = probe.tx;
      probe.y = probe.ty;
      draw();
      return;
    }
    if (!raf) raf = requestAnimationFrame(loop);
  };

  if (finePointer) {
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      probe.tx = e.clientX - r.left;
      probe.ty = e.clientY - r.top;
      if (!probe.active) {
        probe.active = true;
        probe.x = probe.tx;
        probe.y = probe.ty;
      }
      kick();
    });
    hero.addEventListener('pointerleave', () => {
      probe.active = false;
      draw();
    });
  } else {
    window.addEventListener(
      'scroll',
      () => {
        if (!visible) return;
        placeProbeFromScroll();
        kick();
      },
      { passive: true },
    );
  }

  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) draw();
  }).observe(hero);

  let rt;
  window.addEventListener('resize', () => {
    clearTimeout(rt);
    rt = setTimeout(resize, 150);
  });
  resize();

  return {
    /** Apparition progressive des lignes, synchronisée avec l'entrée du hero. */
    grow(gsap) {
      if (!motion) {
        growth = 1;
        draw();
        return;
      }
      const o = { g: 0 };
      gsap.to(o, {
        g: 1,
        duration: 2.2,
        ease: 'power2.out',
        onUpdate: () => {
          growth = o.g;
          draw();
        },
      });
    },
  };
}

function hexA(hex, a) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
