/**
 * Compositions SVG originales — une par projet.
 * Ce sont des illustrations conceptuelles, pas des captures d'écran.
 * La couleur d'identité est fournie par la propriété CSS --p du conteneur.
 */

const r1 = (n) => Math.round(n * 10) / 10;

// Générateur pseudo-aléatoire déterministe (mulberry32) : rendu identique à chaque build.
const rng = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

/**
 * Les attributs de présentation contenant var() sont convertis en style inline,
 * la seule forme garantie sur tous les navigateurs.
 */
export const varsToStyle = (markup) =>
  markup.replace(/<([a-z]+)([^>]*?)(\/?)>/g, (tag, name, attrs, selfClose) => {
    const styles = [];
    const rest = attrs.replace(/\s(fill|stroke)="(var\([^"]+\))"/g, (_, prop, value) => {
      styles.push(`${prop}:${value}`);
      return '';
    });
    if (!styles.length) return tag;
    if (/\sstyle="/.test(rest)) {
      return `<${name}${rest.replace(/\sstyle="([^"]*)"/, (_, s) => ` style="${s};${styles.join(';')}"`)}${selfClose}>`;
    }
    return `<${name}${rest} style="${styles.join(';')}"${selfClose}>`;
  });

const wrap = (id, inner, { label, ratio = 'slice' } = {}) =>
  varsToStyle(`
<svg class="pv pv--${id}" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid ${ratio}" role="img" aria-label="${label}" focusable="false">
  ${inner}
</svg>`);

/* ——— Sillon : sillons concentriques modulés par une onde ——— */
function sillon() {
  const cx = 400, cy = 300;
  let rings = '';
  for (let i = 0; i < 26; i++) {
    const r = 70 + i * 8.6;
    const o = 0.1 + (i % 5 === 0 ? 0.22 : 0.06);
    rings += `<circle cx="${cx}" cy="${cy}" r="${r1(r)}" fill="none" stroke="currentColor" stroke-opacity="${o}" stroke-width="1"/>`;
  }
  // Trois sillons « chargés » : rayon modulé par une sinusoïde à enveloppe variable
  const wave = (r0, amp, freq, phase) => {
    let d = '';
    const n = 220;
    for (let k = 0; k <= n; k++) {
      const t = (k / n) * Math.PI * 2;
      const env = 0.35 + 0.65 * Math.abs(Math.sin(t * 1.5 + phase));
      const r = r0 + amp * env * Math.sin(freq * t + phase);
      d += `${k ? 'L' : 'M'}${r1(cx + r * Math.cos(t))} ${r1(cy + r * Math.sin(t))}`;
    }
    return d + 'Z';
  };
  const waves = [
    [138, 5, 48, 0.2],
    [190, 6, 64, 1.4],
    [246, 4.5, 80, 2.6],
  ]
    .map(([r, a, f, p], i) => `<path class="v-draw" d="${wave(r, a, f, p)}" fill="none" stroke="var(--p)" stroke-width="${i === 1 ? 1.6 : 1.1}" stroke-opacity="${i === 1 ? 1 : 0.7}"/>`)
    .join('');
  return wrap(
    'sillon',
    `
    <g class="v-spin" style="transform-origin:${cx}px ${cy}px">
      ${rings}${waves}
      <circle cx="${cx}" cy="${cy}" r="52" fill="var(--p)" fill-opacity=".1" stroke="var(--p)" stroke-opacity=".6"/>
      <path d="M${cx - 30} ${cy}h60M${cx} ${cy - 30}v60" stroke="var(--p)" stroke-opacity=".45"/>
      <circle cx="${cx}" cy="${cy}" r="5" fill="var(--p)"/>
    </g>
    <g class="v-arm" stroke="currentColor" fill="none" stroke-opacity=".7">
      <circle cx="700" cy="70" r="20"/><circle cx="700" cy="70" r="6" fill="currentColor" fill-opacity=".4"/>
      <path d="M700 90 L640 360 L618 382"/>
      <rect x="604" y="378" width="22" height="12" transform="rotate(45 615 384)" fill="var(--p)" fill-opacity=".9" stroke="none"/>
    </g>
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">SILLON — ONDE → TRACE</text>`,
    { label: 'Illustration conceptuelle : sillons concentriques d’un disque, modulés par une onde' },
  );
}

/* ——— Agent IA : langage naturel → agent → actions ——— */
function agent() {
  const lines = [180, 132, 168, 96];
  const text = lines
    .map((w, i) => `<rect x="70" y="${232 + i * 26}" width="${w}" height="8" fill="currentColor" fill-opacity="${i === 3 ? 0.25 : 0.5}"/>`)
    .join('');
  const outs = [
    { y: 150, icon: '<path d="M612 138l12 12-12 12M630 164h14" stroke="var(--p)" stroke-width="2" fill="none"/>' },
    { y: 300, icon: '<path d="M610 290h12l4 5h20v18h-36z" stroke="var(--p)" stroke-width="2" fill="none"/>' },
    { y: 450, icon: '<path d="M618 442a12 12 0 1 1 -3 10" stroke="var(--p)" stroke-width="2" fill="none"/><path d="M612 436v8h8" stroke="var(--p)" stroke-width="2" fill="none"/>' },
  ];
  const nodes = outs
    .map(
      (o) => `<rect x="586" y="${o.y - 38}" width="84" height="76" fill="var(--bg, #060708)" stroke="currentColor" stroke-opacity=".5"/>${o.icon}
      <path class="v-flow" d="M470 300 C 520 300, 530 ${o.y}, 586 ${o.y}" fill="none" stroke="var(--p)" stroke-width="1.4" stroke-dasharray="4 7"/>`,
    )
    .join('');
  return wrap(
    'agent',
    `
    <g>
      <rect x="50" y="196" width="230" height="150" fill="var(--bg, #060708)" stroke="currentColor" stroke-opacity=".5"/>
      <text x="70" y="220" class="v-mono" fill="currentColor" fill-opacity=".6">INSTRUCTION</text>
      ${text}
      <rect class="v-caret" x="${70 + 96 + 6}" y="310" width="2" height="12" fill="var(--p)"/>
    </g>
    <path class="v-flow" d="M280 300 H330" stroke="var(--p)" stroke-width="1.4" stroke-dasharray="4 7"/>
    <g class="v-core">
      <circle cx="400" cy="300" r="70" fill="none" stroke="currentColor" stroke-opacity=".18"/>
      <circle cx="400" cy="300" r="98" fill="none" stroke="currentColor" stroke-opacity=".1" stroke-dasharray="2 6"/>
      <circle class="v-orbit" cx="400" cy="300" r="70" fill="none" stroke="var(--p)" stroke-width="1.6" stroke-dasharray="40 400"/>
      <rect x="360" y="260" width="80" height="80" transform="rotate(45 400 300)" fill="var(--p)" fill-opacity=".12" stroke="var(--p)"/>
      <circle cx="400" cy="300" r="6" fill="var(--p)"/>
    </g>
    ${nodes}
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">LANGAGE → ACTIONS · VPS</text>`,
    { label: 'Illustration conceptuelle : une instruction en langage naturel transformée par un agent en actions' },
  );
}

/* ——— KEWAA : graphe d'automatisation ——— */
function kewaa() {
  const box = (x, y, w, h, hl = false) =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${hl ? 'var(--p)' : 'var(--bg, #060708)'}" fill-opacity="${hl ? 0.14 : 1}" stroke="${hl ? 'var(--p)' : 'currentColor'}" stroke-opacity="${hl ? 1 : 0.5}"/>`;
  const bar = (x, y, w, o = 0.45) => `<rect x="${x}" y="${y}" width="${w}" height="6" fill="currentColor" fill-opacity="${o}"/>`;
  return wrap(
    'kewaa',
    `
    <g fill="none" stroke="var(--p)" stroke-width="1.4">
      <path class="v-draw" d="M190 300 H300"/>
      <path class="v-draw" d="M420 300 H470 V170 H530"/>
      <path class="v-draw" d="M420 300 H470 V430 H530"/>
      <path class="v-draw" d="M650 170 H700 V300 H720" stroke-opacity=".5"/>
      <path class="v-draw" d="M650 430 H700 V300" stroke-opacity=".5"/>
    </g>
    ${box(70, 260, 120, 80, true)}${bar(90, 284, 60, 0.9)}${bar(90, 302, 80)}${bar(90, 318, 44)}
    <rect x="320" y="260" width="80" height="80" transform="rotate(45 360 300)" fill="var(--bg, #060708)" stroke="currentColor" stroke-opacity=".6"/>
    <path d="M348 300h24M360 288v24" stroke="var(--p)" stroke-width="1.6"/>
    ${box(530, 130, 120, 80)}${bar(550, 154, 70)}${bar(550, 172, 40)}
    ${box(530, 390, 120, 80)}${bar(550, 414, 56)}${bar(550, 432, 80)}
    <circle cx="720" cy="300" r="14" fill="var(--p)" fill-opacity=".2" stroke="var(--p)"/>
    <circle cx="720" cy="300" r="4" fill="var(--p)"/>
    <g class="v-mono" fill="currentColor" fill-opacity=".6">
      <text x="70" y="248">DÉCLENCHEUR</text><text x="322" y="208">CONDITION</text><text x="530" y="118">ACTION A</text><text x="530" y="378">ACTION B</text>
    </g>
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">KEWAA — FLUX AUTOMATISÉ</text>`,
    { label: 'Illustration conceptuelle : graphe d’automatisation avec déclencheur, condition et actions' },
  );
}

/* ——— Bots WhatsApp : conversation et flux d'événements ——— */
function whatsapp() {
  const rand = rng(7);
  const bubbles = [];
  let y = 70;
  const widths = [210, 150, 250, 120, 190, 230];
  widths.forEach((w, i) => {
    const bot = i % 2 === 1;
    const x = bot ? 470 - w : 120;
    const h = 46 + (i % 3) * 10;
    const tail = bot
      ? `M${x + w} ${y + h - 14} l14 14 h-22`
      : `M${x} ${y + h - 14} l-14 14 h22`;
    const lines = Math.max(1, Math.round((h - 26) / 14));
    let inner = '';
    for (let l = 0; l < lines; l++) {
      const lw = (w - 40) * (0.5 + rand() * 0.5);
      inner += `<rect x="${x + 20}" y="${y + 18 + l * 14}" width="${r1(lw)}" height="5" fill="${bot ? 'var(--p)' : 'currentColor'}" fill-opacity="${bot ? 0.8 : 0.45}"/>`;
    }
    bubbles.push(
      `<g class="v-bubble"><path d="M${x} ${y}h${w}v${h}h-${w}z${tail}" fill="${bot ? 'var(--p)' : 'var(--bg, #060708)'}" fill-opacity="${bot ? 0.1 : 1}" stroke="${bot ? 'var(--p)' : 'currentColor'}" stroke-opacity="${bot ? 0.9 : 0.45}" stroke-linejoin="round"/>${inner}</g>`,
    );
    y += h + 22;
  });
  let ticks = '';
  for (let i = 0; i < 24; i++) {
    const ty = 60 + i * 20;
    const on = [3, 8, 9, 14, 19].includes(i);
    ticks += `<path d="M600 ${ty}h${on ? 60 : 18}" stroke="${on ? 'var(--p)' : 'currentColor'}" stroke-opacity="${on ? 1 : 0.3}"/>`;
    if (on) ticks += `<circle cx="680" cy="${ty}" r="4" fill="var(--p)"/>`;
  }
  return wrap(
    'whatsapp',
    `
    ${bubbles.join('')}
    <path d="M600 50v480" stroke="currentColor" stroke-opacity=".35"/>
    ${ticks}
    <text x="600" y="40" class="v-mono" fill="currentColor" fill-opacity=".6">ÉVÉNEMENTS</text>
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">BAILEYS · WEBSOCKET</text>`,
    { label: 'Illustration conceptuelle : bulles de conversation et flux d’événements d’un bot' },
  );
}

/* ——— Bots Telegram : orbites, relais et commandes ——— */
function telegram() {
  const cx = 400, cy = 300;
  const orbits = [
    [120, 52, -18],
    [200, 86, -18],
    [280, 120, -18],
  ];
  const ellipses = orbits
    .map(([rx, ry, rot], i) => `<ellipse class="v-draw" cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${rot} ${cx} ${cy})" fill="none" stroke="${i === 1 ? 'var(--p)' : 'currentColor'}" stroke-opacity="${i === 1 ? 0.9 : 0.35}" ${i === 2 ? 'stroke-dasharray="3 7"' : ''}/>`)
    .join('');
  const point = (rx, ry, rot, a) => {
    const t = (a * Math.PI) / 180, rr = (rot * Math.PI) / 180;
    const x = rx * Math.cos(t), y = ry * Math.sin(t);
    return [r1(cx + x * Math.cos(rr) - y * Math.sin(rr)), r1(cy + x * Math.sin(rr) + y * Math.cos(rr))];
  };
  const sats = [
    [0, 30], [1, 160], [1, 290], [2, 210], [2, 340], [0, 230],
  ]
    .map(([o, a], i) => {
      const [x, y] = point(...orbits[o], a);
      const hl = i === 1 || i === 4;
      return `<g><rect x="${x - 16}" y="${y - 16}" width="32" height="32" fill="var(--bg, #060708)" stroke="${hl ? 'var(--p)' : 'currentColor'}" stroke-opacity="${hl ? 1 : 0.55}"/><path d="M${x + 4} ${y - 8}L${x - 4} ${y + 8}" stroke="${hl ? 'var(--p)' : 'currentColor'}" stroke-width="1.8"/></g>`;
    })
    .join('');
  return wrap(
    'telegram',
    `
    <g class="v-spin-slow" style="transform-origin:${cx}px ${cy}px">${ellipses}${sats}</g>
    <rect x="${cx - 34}" y="${cy - 34}" width="68" height="68" fill="var(--p)" fill-opacity=".12" stroke="var(--p)"/>
    <path d="M${cx + 8} ${cy - 16}L${cx - 8} ${cy + 16}" stroke="var(--p)" stroke-width="3"/>
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">/COMMANDES · MISES À JOUR</text>`,
    { label: 'Illustration conceptuelle : orbites de relais autour d’un bot qui traite des commandes' },
  );
}

/* ——— IPTV : mosaïque d'écrans et paquets IP ——— */
function iptv() {
  let screens = '';
  const cols = 4, rows = 3, w = 150, h = 84, gx = 18, gy = 18;
  const x0 = (800 - (cols * w + (cols - 1) * gx)) / 2, y0 = 92;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = x0 + c * (w + gx), y = y0 + r * (h + gy);
      const hl = r === 1 && c === 2;
      screens += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="var(--bg, #060708)" stroke="${hl ? 'var(--p)' : 'currentColor'}" stroke-opacity="${hl ? 1 : 0.4}"/>`;
      if (hl) {
        const bw = w / 7;
        for (let b = 0; b < 7; b++) {
          screens += `<rect x="${r1(x + b * bw)}" y="${y}" width="${r1(bw)}" height="${h * 0.7}" fill="var(--p)" fill-opacity="${r1(0.1 + b * 0.12)}"/>`;
        }
        screens += `<rect x="${x}" y="${y + h * 0.7}" width="${w}" height="${h * 0.3}" fill="currentColor" fill-opacity=".12"/>`;
      } else {
        screens += `<path d="M${x + 14} ${y + h - 16}h${30 + ((r * 4 + c) % 4) * 14}" stroke="currentColor" stroke-opacity=".35"/>`;
      }
    }
  }
  let packets = '';
  for (let i = 0; i < 16; i++) {
    const x = 70 + i * 42;
    const hl = i % 5 === 2;
    packets += `<rect class="v-packet" x="${x}" y="464" width="22" height="14" fill="${hl ? 'var(--p)' : 'currentColor'}" fill-opacity="${hl ? 0.9 : 0.25}"/>`;
  }
  return wrap(
    'iptv',
    `
    ${screens}
    <path d="M60 471H740" stroke="currentColor" stroke-opacity=".25"/>
    ${packets}
    <text x="60" y="510" class="v-mono" fill="currentColor" fill-opacity=".6">FLUX → PAQUETS IP</text>
    <text x="40" y="560" class="v-mono" fill="currentColor" fill-opacity=".55">IPTV — INTERNET PROTOCOL TELEVISION</text>`,
    { label: 'Illustration conceptuelle : mosaïque d’écrans et flux de paquets IP' },
  );
}

const registry = { sillon, agent, kewaa, whatsapp, telegram, iptv };
const cache = new Map();

export function projectVisual(id) {
  if (!cache.has(id)) cache.set(id, registry[id]());
  return cache.get(id);
}

/**
 * Figure d'interférence à deux sources (fentes de Young), utilisée sur la page À propos.
 * Deux familles de cercles concentriques dont la superposition fait apparaître des franges.
 */
export function interference() {
  let a = '', b = '';
  for (let i = 1; i <= 34; i++) {
    const r = i * 15;
    a += `<circle cx="250" cy="300" r="${r}"/>`;
    b += `<circle cx="350" cy="300" r="${r}"/>`;
  }
  return varsToStyle(`
<svg class="interference" viewBox="0 0 600 600" role="img" aria-label="Illustration : figure d’interférence produite par deux sources d’ondes" focusable="false">
  <g class="if-a" fill="none" stroke="currentColor" stroke-opacity=".38" stroke-width="1">${a}</g>
  <g class="if-b" fill="none" stroke="var(--accent)" stroke-opacity=".55" stroke-width="1">${b}</g>
  <circle class="if-src" cx="250" cy="300" r="4" fill="currentColor"/>
  <circle class="if-src if-src-b" cx="350" cy="300" r="4" fill="var(--accent)"/>
</svg>`);
}
