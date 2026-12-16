/**
 * covers.js — generative SVG compositions for projects.
 * ------------------------------------------------------------------
 * Pure functions (no DOM): used in the browser for covers and graphic
 * plates, and by tools/build-assets.mjs to write the static files in
 * /assets/images/projects. They are abstract compositions inspired by each
 * system's architecture — never fake screenshots.
 *
 *   renderCover(motif, { variant, surface, label, index, width, height })
 */

const PALETTE = {
  dark: { bg: '#131315', bg2: '#1d1d20', line: 'rgba(236,232,223,0.16)', strong: 'rgba(236,232,223,0.55)', fg: '#ece8df', mute: '#8d8a84', accent: '#ff5a1f' },
  ink: { bg: '#0b0b0c', bg2: '#18181b', line: 'rgba(236,232,223,0.14)', strong: 'rgba(236,232,223,0.5)', fg: '#ece8df', mute: '#8d8a84', accent: '#ff5a1f' },
  paper: { bg: '#ece8df', bg2: '#ded9cd', line: 'rgba(11,11,12,0.14)', strong: 'rgba(11,11,12,0.6)', fg: '#0b0b0c', mute: '#5d5a54', accent: '#ff5a1f' },
  signal: { bg: '#ff5a1f', bg2: '#ff6f3a', line: 'rgba(11,11,12,0.2)', strong: 'rgba(11,11,12,0.7)', fg: '#0b0b0c', mute: 'rgba(11,11,12,0.7)', accent: '#0b0b0c' },
};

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
const MONO = "font-family=\"'JetBrains Mono', ui-monospace, monospace\"";
const SANS = "font-family=\"'Archivo', 'Helvetica Neue', Arial, sans-serif\"";

/* Shared frame: fine grid, crosshairs, corner metadata */
function frame(W, H, c, { label = '', index = '', motif = '' }) {
  let s = '';
  const cols = 12;
  const m = W * 0.045;
  const cw = (W - m * 2) / cols;
  for (let i = 0; i <= cols; i += 1) {
    const x = f(m + i * cw);
    s += `<line x1="${x}" y1="0" x2="${x}" y2="${H}" stroke="${c.line}" stroke-width="1" opacity="0.5"/>`;
  }
  const rows = 8;
  const rh = H / rows;
  for (let j = 1; j < rows; j += 1) {
    s += `<line x1="0" y1="${f(j * rh)}" x2="${W}" y2="${f(j * rh)}" stroke="${c.line}" stroke-width="1" opacity="0.35"/>`;
  }
  const cross = (x, y) =>
    `<path d="M${x - 9} ${y}H${x + 9}M${x} ${y - 9}V${y + 9}" stroke="${c.strong}" stroke-width="1"/>`;
  s += cross(m, m) + cross(W - m, m) + cross(m, H - m) + cross(W - m, H - m);
  const fs = Math.max(11, W * 0.0115);
  s += `<text x="${f(m + 18)}" y="${f(m + fs * 0.35)}" ${MONO} font-size="${f(fs)}" fill="${c.mute}" letter-spacing="1.5">${index ? `${index} — ` : ''}${label.toUpperCase()}</text>`;
  s += `<text x="${f(W - m - 18)}" y="${f(H - m + fs * 0.35)}" ${MONO} font-size="${f(fs)}" fill="${c.mute}" text-anchor="end" letter-spacing="1.5">${motif.toUpperCase()} · WL®</text>`;
  return s;
}

/* ---------------------------------------------------------------------
 * Motifs
 * ------------------------------------------------------------------- */

// Bothub — isolated containers on internal networks behind one proxy
function containers(W, H, c, r) {
  let s = '';
  const top = H * 0.2;
  const busY = H * 0.3;
  // proxy bar
  s += `<rect x="${f(W * 0.12)}" y="${f(top - 26)}" width="${f(W * 0.76)}" height="34" fill="${c.fg}"/>`;
  s += `<text x="${f(W * 0.12 + 16)}" y="${f(top - 4)}" ${MONO} font-size="14" fill="${c.bg}" letter-spacing="2">REVERSE PROXY</text>`;
  s += `<text x="${f(W * 0.88 - 16)}" y="${f(top - 4)}" ${MONO} font-size="14" fill="${c.bg}" text-anchor="end" letter-spacing="2">:443</text>`;
  s += `<line x1="${f(W * 0.12)}" y1="${f(busY)}" x2="${f(W * 0.88)}" y2="${f(busY)}" stroke="${c.strong}" stroke-dasharray="3 6"/>`;
  const cols = 6;
  const rows = 3;
  const gx = W * 0.12;
  const gw = W * 0.76;
  const cell = gw / cols;
  const y0 = H * 0.38;
  const ch = (H * 0.46) / rows;
  let n = 0;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      n += 1;
      if (r() < 0.18) continue;
      const x = gx + i * cell + 8;
      const y = y0 + j * ch + 8;
      const w = cell - 16;
      const h = ch - 16;
      const live = r() < 0.32;
      s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${live ? c.accent : 'none'}" stroke="${live ? c.accent : c.strong}" stroke-width="1"/>`;
      // inner volume line
      s += `<line x1="${f(x)}" y1="${f(y + h - 14)}" x2="${f(x + w)}" y2="${f(y + h - 14)}" stroke="${live ? c.bg : c.line}"/>`;
      s += `<text x="${f(x + 10)}" y="${f(y + 20)}" ${MONO} font-size="11" fill="${live ? c.bg : c.mute}" letter-spacing="1">P-${String(n).padStart(2, '0')}</text>`;
      s += `<circle cx="${f(x + w - 12)}" cy="${f(y + 16)}" r="3.5" fill="${live ? c.bg : 'none'}" stroke="${live ? c.bg : c.strong}"/>`;
      if (j === 0) s += `<line x1="${f(x + w / 2)}" y1="${f(busY)}" x2="${f(x + w / 2)}" y2="${f(y)}" stroke="${c.strong}" stroke-dasharray="2 4"/>`;
    }
  }
  return s;
}

// Sillon — grooves, a needle and a waveform
function grooves(W, H, c, r) {
  let s = '';
  const cx = W * 0.62;
  const cy = H * 0.5;
  const R = Math.min(W, H) * 0.62;
  for (let i = 0; i < 46; i += 1) {
    const rr = R * (1 - i / 52);
    const hot = i === 9 || i === 10;
    s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(rr)}" fill="none" stroke="${hot ? c.accent : c.line}" stroke-width="${hot ? 2 : 1}" ${hot ? '' : `opacity="${f(0.5 + r() * 0.5)}"`}/>`;
  }
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(R * 0.14)}" fill="${c.accent}"/>`;
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="5" fill="${c.bg}"/>`;
  // needle
  s += `<path d="M${f(W * 0.12)} ${f(H * 0.16)} L${f(cx - R * 0.34)} ${f(cy - R * 0.4)}" stroke="${c.fg}" stroke-width="2"/>`;
  s += `<rect x="${f(cx - R * 0.34 - 9)}" y="${f(cy - R * 0.4 - 4)}" width="18" height="26" fill="${c.fg}" transform="rotate(38 ${f(cx - R * 0.34)} ${f(cy - R * 0.4)})"/>`;
  // waveform
  const bars = 64;
  const bx = W * 0.08;
  const bw = (W * 0.5) / bars;
  const by = H * 0.86;
  for (let i = 0; i < bars; i += 1) {
    const amp = (Math.sin(i * 0.38) * 0.5 + 0.5) * (0.35 + r() * 0.65) * H * 0.12;
    s += `<rect x="${f(bx + i * bw)}" y="${f(by - amp)}" width="${f(bw * 0.45)}" height="${f(amp * 2)}" fill="${i < 22 ? c.accent : c.strong}"/>`;
  }
  return s;
}

// Sillon API — one source, eight routes
function routes(W, H, c, r) {
  let s = '';
  const names = ['search', 'trending', 'stream', 'ytplay', 'yt-resolve', 'download', 'lyrics', 'proxy'];
  const sx = W * 0.16;
  const sy = H * 0.52;
  const ex = W * 0.6;
  const top = H * 0.18;
  const step = (H * 0.66) / (names.length - 1);
  const hot = Math.floor(r() * names.length);
  names.forEach((name, i) => {
    const y = top + i * step;
    const isHot = i === hot;
    s += `<path d="M${f(sx)} ${f(sy)} C ${f(sx + (ex - sx) * 0.55)} ${f(sy)}, ${f(sx + (ex - sx) * 0.45)} ${f(y)}, ${f(ex)} ${f(y)}" fill="none" stroke="${isHot ? c.accent : c.strong}" stroke-width="${isHot ? 2 : 1}"/>`;
    s += `<circle cx="${f(ex)}" cy="${f(y)}" r="5" fill="${isHot ? c.accent : c.bg}" stroke="${isHot ? c.accent : c.fg}"/>`;
    s += `<text x="${f(ex + 22)}" y="${f(y + 6)}" ${MONO} font-size="${f(Math.max(14, W * 0.017))}" fill="${isHot ? c.accent : c.fg}">/api/${name}</text>`;
  });
  s += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(W * 0.035)}" fill="${c.fg}"/>`;
  s += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${f(W * 0.06)}" fill="none" stroke="${c.strong}" stroke-dasharray="2 5"/>`;
  s += `<text x="${f(sx)}" y="${f(sy + W * 0.1)}" ${MONO} font-size="13" fill="${c.mute}" text-anchor="middle" letter-spacing="2">CLIENT</text>`;
  return s;
}

// Bizgab — a market grid of tags and prices
function market(W, H, c, r) {
  let s = '';
  const cols = 7;
  const rows = 5;
  const gx = W * 0.08;
  const gy = H * 0.14;
  const cw = (W * 0.84) / cols;
  const chh = (H * 0.74) / rows;
  for (let j = 0; j < rows; j += 1) {
    for (let i = 0; i < cols; i += 1) {
      const x = gx + i * cw + 6;
      const y = gy + j * chh + 6;
      const w = cw - 12;
      const h = chh - 12;
      const t = r();
      if (t < 0.12) continue;
      if (t < 0.24) {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c.accent}"/>`;
        s += `<text x="${f(x + 12)}" y="${f(y + h - 14)}" ${SANS} font-size="${f(h * 0.3)}" font-weight="800" fill="${c.bg}" letter-spacing="-1">XAF</text>`;
      } else if (t < 0.5) {
        // tag shape
        const tx = x + w * 0.2;
        const ty = y + h * 0.25;
        const tw = w * 0.6;
        const th = h * 0.5;
        s += `<path d="M${f(tx)} ${f(ty)} H${f(tx + tw - th / 2)} L${f(tx + tw)} ${f(ty + th / 2)} L${f(tx + tw - th / 2)} ${f(ty + th)} H${f(tx)} Z" fill="none" stroke="${c.strong}"/>`;
        s += `<circle cx="${f(tx + tw - th / 2)}" cy="${f(ty + th / 2)}" r="4" fill="none" stroke="${c.strong}"/>`;
      } else if (t < 0.7) {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c.bg2}"/>`;
        s += `<circle cx="${f(x + w / 2)}" cy="${f(y + h * 0.45)}" r="${f(Math.min(w, h) * 0.22)}" fill="none" stroke="${c.strong}"/>`;
      } else {
        s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="none" stroke="${c.line}"/>`;
        s += `<line x1="${f(x + 10)}" y1="${f(y + h - 22)}" x2="${f(x + w * 0.7)}" y2="${f(y + h - 22)}" stroke="${c.strong}"/>`;
        s += `<line x1="${f(x + 10)}" y1="${f(y + h - 12)}" x2="${f(x + w * 0.4)}" y2="${f(y + h - 12)}" stroke="${c.line}"/>`;
      }
    }
  }
  return s;
}

// Llamabuzz — nested layers crossed by an authorised path through their gates
function access(W, H, c, r) {
  let s = '';
  const labels = ['INTERFACES', 'BACKEND', 'SERVICES', 'DONNÉES'];
  const cx = W * 0.55;
  const cy = H * 0.52;
  const points = [[W * 0.08, H * 0.08]];
  labels.forEach((lab, i) => {
    const w = W * (0.78 - i * 0.16);
    const h = H * (0.72 - i * 0.15);
    const x = cx - w / 2;
    const y = cy - h / 2;
    const gate = x + w * (0.3 + r() * 0.4);
    points.push([gate, y]);
    s += `<path d="M${f(gate - 20)} ${f(y)} H${f(x)} V${f(y + h)} H${f(x + w)} V${f(y)} H${f(gate + 20)}" fill="none" stroke="${i === 0 ? c.fg : c.strong}" stroke-width="1"/>`;
    s += `<path d="M${f(gate - 20)} ${f(y - 7)}V${f(y + 7)}M${f(gate + 20)} ${f(y - 7)}V${f(y + 7)}" stroke="${c.accent}" stroke-width="2"/>`;
    s += `<text x="${f(x + 14)}" y="${f(y + 24)}" ${MONO} font-size="12" fill="${c.mute}" letter-spacing="2">${String(i + 1).padStart(2, '0')} ${lab}</text>`;
  });
  points.push([cx, cy]);
  // authorised path: vertical drops through each gate
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length; i += 1) {
    const [px, py] = points[i];
    d += ` H${f(px)} V${f(py)}`;
  }
  s += `<path d="${d}" fill="none" stroke="${c.accent}" stroke-width="2"/>`;
  s += `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(W * 0.028)}" fill="${c.accent}"/>`;
  s += `<circle cx="${f(points[0][0])}" cy="${f(points[0][1])}" r="6" fill="${c.fg}"/>`;
  return s;
}

// KEWA — message stream feeding a graph of agents
function signals(W, H, c, r) {
  let s = '';
  const bx = W * 0.08;
  let y = H * 0.14;
  const bubbles = [];
  for (let i = 0; i < 7; i += 1) {
    const w = W * (0.16 + r() * 0.16);
    const h = H * 0.065;
    const hot = i === 2 || i === 5;
    const x = bx + (i % 2 ? W * 0.05 : 0);
    s += `<path d="M${f(x)} ${f(y)} h${f(w)} v${f(h)} h-${f(w - 16)} l-10 12 v-12 h-6 z" fill="${hot ? c.accent : 'none'}" stroke="${hot ? c.accent : c.strong}"/>`;
    s += `<line x1="${f(x + 12)}" y1="${f(y + h / 2)}" x2="${f(x + w * 0.7)}" y2="${f(y + h / 2)}" stroke="${hot ? c.bg : c.line}" stroke-width="2"/>`;
    bubbles.push([x + w, y + h / 2]);
    y += h + H * 0.04;
  }
  // agents graph
  const nodes = [];
  for (let i = 0; i < 9; i += 1) {
    nodes.push([W * (0.6 + r() * 0.3), H * (0.15 + r() * 0.7)]);
  }
  const hub = [W * 0.56, H * 0.5];
  bubbles.forEach(([x1, y1]) => {
    s += `<path d="M${f(x1)} ${f(y1)} C ${f(x1 + W * 0.1)} ${f(y1)}, ${f(hub[0] - W * 0.1)} ${f(hub[1])}, ${f(hub[0])} ${f(hub[1])}" fill="none" stroke="${c.line}"/>`;
  });
  nodes.forEach(([x, y2], i) => {
    s += `<line x1="${f(hub[0])}" y1="${f(hub[1])}" x2="${f(x)}" y2="${f(y2)}" stroke="${i % 3 === 0 ? c.accent : c.strong}" stroke-width="1"/>`;
  });
  nodes.forEach(([x, y2], i) => {
    const rad = 10 + r() * 22;
    s += `<circle cx="${f(x)}" cy="${f(y2)}" r="${f(rad)}" fill="${i % 3 === 0 ? c.accent : c.bg}" stroke="${i % 3 === 0 ? c.accent : c.fg}"/>`;
  });
  s += `<rect x="${f(hub[0] - 22)}" y="${f(hub[1] - 22)}" width="44" height="44" fill="${c.fg}" transform="rotate(45 ${f(hub[0])} ${f(hub[1])})"/>`;
  return s;
}

const MOTIFS = { containers, grooves, routes, market, access, signals };

/**
 * @param {string} motif
 * @param {object} o  variant (int), surface ('dark'|'ink'|'paper'|'signal'), label, index, width, height, title (accessible)
 */
export function renderCover(motif, o = {}) {
  const W = o.width || 1200;
  const H = o.height || 900;
  const variant = o.variant || 0;
  const surface = o.surface || ['dark', 'paper', 'ink', 'signal'][variant % 4];
  const c = PALETTE[surface] || PALETTE.dark;
  const r = rng(`${motif}:${variant}`);
  const draw = MOTIFS[motif] || containers;
  const title = o.title ? `<title>${String(o.title).replace(/[<&>]/g, '')}</title>` : '';
  const role = o.title ? 'role="img"' : 'aria-hidden="true" focusable="false"';
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid slice" ${role}>` +
    title +
    `<rect width="${W}" height="${H}" fill="${c.bg}"/>` +
    frame(W, H, c, { label: o.label || '', index: o.index || '', motif }) +
    draw(W, H, c, r) +
    `</svg>`
  );
}

export const motifs = Object.keys(MOTIFS);
