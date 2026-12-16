/**
 * covers.js — generated illustrations for projects.
 * ------------------------------------------------------------------
 * Pure functions (no DOM): used in the browser for cards, detail pages and
 * the Lab, and by tools/build-assets.mjs for the static files and OG images.
 * They are abstract drawings inspired by how each project works — never
 * fake screenshots, and always labelled as illustrations.
 *
 *   renderCover(motif, { seed, surface, title, width, height })
 *
 * surface: 'auto' (default) follows the site theme through CSS variables
 * (--cv-*) with light fallbacks; 'paper', 'night' and 'clay' use fixed colours.
 */

const SURFACES = {
  paper: { bg: '#ece7dd', bg2: '#e1dbcf', line: 'rgba(28,27,25,0.13)', strong: 'rgba(28,27,25,0.46)', fg: '#1c1b19', accent: '#b8401a' },
  night: { bg: '#1f1e1c', bg2: '#292826', line: 'rgba(236,235,230,0.12)', strong: 'rgba(236,235,230,0.42)', fg: '#ecebe6', accent: '#f07c4a' },
  clay: { bg: '#b8401a', bg2: '#c4532e', line: 'rgba(255,248,240,0.2)', strong: 'rgba(255,248,240,0.6)', fg: '#fff8f0', accent: '#1c1b19' },
};

const auto = Object.fromEntries(Object.entries(SURFACES.paper).map(([k, v]) => [k, `var(--cv-${k}, ${v})`]));

export const surfaces = [
  { id: 'paper', label: 'Papier' },
  { id: 'night', label: 'Nuit' },
  { id: 'clay', label: 'Argile' },
];

function rng(seedStr) {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i += 1) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let a = h >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const f = (n) => Math.round(n * 10) / 10;

/** Paint as a style attribute, so CSS variables work inside inline SVG. */
const paint = ({ fill = 'none', stroke = 'none', width = 1, opacity } = {}) =>
  `style="fill:${fill};stroke:${stroke};stroke-width:${width}px${opacity != null ? `;opacity:${opacity}` : ''}"`;

/* ---------------------------------------------------------------------
 * Motifs
 * ------------------------------------------------------------------- */

// Sillon — grooves of a record and a short waveform
function grooves(W, H, c, r) {
  let s = '';
  const cx = W * 0.64;
  const cy = H * 0.5;
  const R = Math.min(W, H) * 0.58;
  const hot = 6 + Math.floor(r() * 6);
  for (let i = 0; i < 30; i += 1) {
    const rr = R * (1 - i / 34);
    const isHot = i === hot;
    s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" ${paint({ stroke: isHot ? c.accent : c.line, width: isHot ? 2 : 1 })}/>`;
  }
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.13)}" ${paint({ fill: c.accent })}/>`;
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.025)}" ${paint({ fill: c.bg })}/>`;
  const bars = 36;
  const bx = W * 0.08;
  const bw = (W * 0.3) / bars;
  const by = H * 0.8;
  for (let i = 0; i < bars; i += 1) {
    const amp = (Math.sin(i * 0.45) * 0.5 + 0.55) * (0.3 + r() * 0.7) * H * 0.07;
    s += `<rect x="${f(bx + i * bw)}" y="${f(by - amp)}" width="${f(bw * 0.42)}" height="${f(amp * 2)}" rx="${f(bw * 0.2)}" ${paint({ fill: i < 13 ? c.accent : c.strong })}/>`;
  }
  return s;
}

// Kewaa — messages flowing to a hub, then to configurable agents
function signals(W, H, c, r) {
  let s = '';
  const hub = [W * 0.56, H * 0.5];
  let y = H * 0.18;
  const ends = [];
  for (let i = 0; i < 6; i += 1) {
    const w = W * (0.14 + r() * 0.12);
    const h = H * 0.075;
    const x = W * 0.08 + (i % 2 ? W * 0.04 : 0);
    const hot = i === 2;
    s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${f(h / 2)}" ${paint({ fill: hot ? c.accent : 'none', stroke: hot ? c.accent : c.strong })}/>`;
    s += `<line x1="${f(x + h * 0.45)}" y1="${f(y + h / 2)}" x2="${f(x + w * 0.62)}" y2="${f(y + h / 2)}" ${paint({ stroke: hot ? c.bg : c.line, width: 2 })} stroke-linecap="round"/>`;
    ends.push([x + w, y + h / 2]);
    y += h + H * 0.045;
  }
  ends.forEach(([x1, y1]) => {
    s += `<path d="M${f(x1)} ${f(y1)} C ${f(x1 + W * 0.1)} ${f(y1)}, ${f(hub[0] - W * 0.12)} ${f(hub[1])}, ${f(hub[0])} ${f(hub[1])}" ${paint({ stroke: c.line })}/>`;
  });
  const nodes = [];
  for (let i = 0; i < 7; i += 1) nodes.push([W * (0.68 + r() * 0.22), H * (0.18 + r() * 0.64)]);
  nodes.forEach(([x, y2], i) => {
    s += `<line x1="${f(hub[0])}" y1="${f(hub[1])}" x2="${f(x)}" y2="${f(y2)}" ${paint({ stroke: i === 0 ? c.accent : c.strong })}/>`;
  });
  nodes.forEach(([x, y2], i) => {
    const rad = Math.min(W, H) * (0.018 + r() * 0.03);
    s += `<circle cx="${f(x)}" cy="${f(y2)}" r="${f(rad)}" ${paint({ fill: i === 0 ? c.accent : c.bg, stroke: i === 0 ? c.accent : c.fg })}/>`;
  });
  s += `<circle cx="${f(hub[0])}" cy="${f(hub[1])}" r="${f(Math.min(W, H) * 0.04)}" ${paint({ fill: c.fg })}/>`;
  return s;
}

// Bothub — isolated containers behind a single entry point
function containers(W, H, c, r) {
  let s = '';
  const gx = W * 0.1;
  const gw = W * 0.8;
  const barY = H * 0.16;
  s += `<rect x="${f(gx)}" y="${f(barY)}" width="${f(gw)}" height="${f(H * 0.07)}" rx="${f(H * 0.035)}" ${paint({ fill: c.fg })}/>`;
  s += `<circle cx="${f(gx + H * 0.035)}" cy="${f(barY + H * 0.035)}" r="${f(H * 0.012)}" ${paint({ fill: c.accent })}/>`;
  const cols = 5;
  const rows = 3;
  const cell = gw / cols;
  const y0 = H * 0.32;
  const ch = (H * 0.54) / rows;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      if (r() < 0.16) continue;
      const x = gx + i * cell + 7;
      const yy = y0 + j * ch + 7;
      const w = cell - 14;
      const h = ch - 14;
      const live = r() < 0.22;
      s += `<rect x="${f(x)}" y="${f(yy)}" width="${f(w)}" height="${f(h)}" rx="10" ${paint({ fill: live ? c.accent : c.bg2, stroke: live ? c.accent : c.line })}/>`;
      s += `<circle cx="${f(x + 16)}" cy="${f(yy + 16)}" r="4" ${paint({ fill: live ? c.bg : 'none', stroke: live ? c.bg : c.strong })}/>`;
      s += `<line x1="${f(x + 14)}" y1="${f(yy + h - 16)}" x2="${f(x + w * 0.6)}" y2="${f(yy + h - 16)}" ${paint({ stroke: live ? c.bg : c.strong, width: 2 })} stroke-linecap="round"/>`;
      if (j === 0) s += `<line x1="${f(x + w / 2)}" y1="${f(barY + H * 0.07)}" x2="${f(x + w / 2)}" y2="${f(yy)}" ${paint({ stroke: c.strong })} stroke-dasharray="2 5"/>`;
    }
  }
  return s;
}

// Bizgab — a grid of listings: photos, price tags, highlights
function market(W, H, c, r) {
  let s = '';
  const cols = 6;
  const rows = 4;
  const gx = W * 0.08;
  const gy = H * 0.12;
  const cw = (W * 0.84) / cols;
  const chh = (H * 0.76) / rows;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const x = gx + i * cw + 6;
      const y = gy + j * chh + 6;
      const w = cw - 12;
      const h = chh - 12;
      const t = r();
      if (t < 0.1) continue;
      if (t < 0.2) {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="10" ${paint({ fill: c.accent })}/>`;
      } else if (t < 0.5) {
        const tx = x + w * 0.18;
        const ty = y + h * 0.3;
        const tw = w * 0.64;
        const th = h * 0.4;
        s += `<path d="M${f(tx)} ${f(ty)} H${f(tx + tw - th / 2)} L${f(tx + tw)} ${f(ty + th / 2)} L${f(tx + tw - th / 2)} ${f(ty + th)} H${f(tx)} Z" ${paint({ stroke: c.strong })} stroke-linejoin="round"/>`;
        s += `<circle cx="${f(tx + tw - th / 2)}" cy="${f(ty + th / 2)}" r="3.5" ${paint({ stroke: c.strong })}/>`;
      } else if (t < 0.78) {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="10" ${paint({ fill: c.bg2 })}/>`;
        s += `<circle cx="${f(x + w / 2)}" cy="${f(y + h * 0.45)}" r="${f(Math.min(w, h) * 0.2)}" ${paint({ stroke: c.strong })}/>`;
      } else {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="10" ${paint({ stroke: c.line })}/>`;
        s += `<line x1="${f(x + 12)}" y1="${f(y + h - 24)}" x2="${f(x + w * 0.7)}" y2="${f(y + h - 24)}" ${paint({ stroke: c.strong, width: 2 })} stroke-linecap="round"/>`;
        s += `<line x1="${f(x + 12)}" y1="${f(y + h - 13)}" x2="${f(x + w * 0.42)}" y2="${f(y + h - 13)}" ${paint({ stroke: c.line, width: 2 })} stroke-linecap="round"/>`;
      }
    }
  }
  return s;
}

// Llamabuzz — nested layers, crossed by an authorised path through their gates
function access(W, H, c, r) {
  let s = '';
  const cx = W * 0.55;
  const cy = H * 0.52;
  const points = [[W * 0.1, H * 0.1]];
  for (let i = 0; i < 4; i += 1) {
    const w = W * (0.74 - i * 0.15);
    const h = H * (0.68 - i * 0.14);
    const x = cx - w / 2;
    const y = cy - h / 2;
    const gate = x + w * (0.3 + r() * 0.4);
    points.push([gate, y]);
    s += `<path d="M${f(gate - 18)} ${f(y)} H${f(x + 12)} Q${f(x)} ${f(y)} ${f(x)} ${f(y + 12)} V${f(y + h - 12)} Q${f(x)} ${f(y + h)} ${f(x + 12)} ${f(y + h)} H${f(x + w - 12)} Q${f(x + w)} ${f(y + h)} ${f(x + w)} ${f(y + h - 12)} V${f(y + 12)} Q${f(x + w)} ${f(y)} ${f(x + w - 12)} ${f(y)} H${f(gate + 18)}" ${paint({ stroke: i === 0 ? c.fg : c.strong })}/>`;
  }
  points.push([cx, cy]);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length; i += 1) d += ` H${f(points[i][0])} V${f(points[i][1])}`;
  s += `<path d="${d}" ${paint({ stroke: c.accent, width: 2 })} stroke-linejoin="round"/>`;
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(Math.min(W, H) * 0.035)}" ${paint({ fill: c.accent })}/>`;
  s += `<circle cx="${f(points[0][0])}" cy="${f(points[0][1])}" r="6" ${paint({ fill: c.fg })}/>`;
  return s;
}

const MOTIFS = { grooves, signals, containers, market, access };

export const motifs = Object.keys(MOTIFS);

/**
 * @param {string} motif  one of `motifs`
 * @param {object} o      seed, surface ('auto'|'paper'|'night'|'clay'), title, width, height
 */
export function renderCover(motif, o = {}) {
  const W = o.width || 1200;
  const H = o.height || 900;
  const c = o.surface && SURFACES[o.surface] ? SURFACES[o.surface] : auto;
  const r = rng(`${motif}:${o.seed ?? 0}`);
  const draw = MOTIFS[motif] || containers;
  const title = o.title ? `<title>${String(o.title).replace(/[<&>]/g, '')}</title>` : '';
  const role = o.title ? 'role="img"' : 'aria-hidden="true" focusable="false"';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" ${role}>` +
    title +
    `<rect width="${W}" height="${H}" ${paint({ fill: c.bg })}/>` +
    draw(W, H, c, r) +
    `</svg>`
  );
}
