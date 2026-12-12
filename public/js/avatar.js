// Avatars KEWA : personnages africains stylisés, rendu « 3D » par dégradés et lumières, esthétique numérique.
// Module pur (aucun accès au DOM) : utilisé par le navigateur et par le serveur (rendu SVG mis en cache).
// Un avatar est entièrement décrit par une petite fiche (spec) enregistrée avec l'agent : il n'est jamais
// recalculé au hasard, et sa régénération est une décision explicite (nouvelle graine).
// Illustration procédurale : ce n'est ni une photographie ni une image produite par un modèle de diffusion.

export const SKIN = [
  ['#8D5A3B', '#B27A55', '#5E3622'], ['#7A4A2E', '#A06B47', '#4E2C19'], ['#6B3F27', '#8F5C3C', '#43251A'],
  ['#5C3420', '#7E4D30', '#3A1F13'], ['#4E2B1B', '#6E4229', '#311A10'], ['#41230F', '#5F3A22', '#28140A'],
  ['#9C6A47', '#C28E66', '#6A4129'], ['#36200F', '#563621', '#20120A']
];
export const PALETTES = {
  foret: { a: '#0B6B47', b: '#17A26B', soft: '#E3F3EB', glow: '#5BE3A8', ink: '#063D29' },
  ocean: { a: '#0E5FA8', b: '#2A8BDB', soft: '#E3EEF9', glow: '#6CC8FF', ink: '#08345E' },
  soleil: { a: '#C98A00', b: '#F2B705', soft: '#FDF4DC', glow: '#FFD95C', ink: '#5C3E00' },
  lagune: { a: '#0A7C7A', b: '#14A9A3', soft: '#E0F4F2', glow: '#5FF0E2', ink: '#053F3E' },
  laterite: { a: '#A8462A', b: '#D2683F', soft: '#FBE9E1', glow: '#FFA67A', ink: '#57200F' },
  okoume: { a: '#8A5A2B', b: '#B98049', soft: '#F6ECE0', glow: '#FFC98A', ink: '#432A11' },
  crepuscule: { a: '#5B3B9E', b: '#7E5BD0', soft: '#EEE8FA', glow: '#B79CFF', ink: '#2C1A55' },
  mangrove: { a: '#3F6B2A', b: '#5E9440', soft: '#EAF2E3', glow: '#A6E37B', ink: '#1E3612' }
};
export const HAIR = ['afro', 'hightop', 'locs', 'braids', 'puffs', 'wrap', 'shaved', 'twists', 'bun', 'fade'];
export const FACES = ['oval', 'round', 'long', 'heart'];
export const EXPRESSIONS = ['serein', 'joyeux', 'concentre', 'chaleureux'];
export const ACCESSORIES = ['aucun', 'visiere', 'oreillette', 'lunettes', 'circuit', 'casque'];
export const CLOTHES = ['col-rond', 'col-v', 'col-tech', 'veste', 'drape'];
export const BEARDS = ['aucune', 'courte', 'bouc'];
export const MOTIFS = ['halo', 'grille', 'ondes', 'feuilles', 'tissage'];
const HAIR_TONES = ['#17100D', '#1E1410', '#2A1B13', '#120C0A'];

// ---------- Hasard déterministe ----------
export function hash(str) {
  let h = 2166136261 >>> 0;
  for (const c of String(str)) { h ^= c.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
  return h >>> 0;
}
function rng(seed) {
  let a = hash(seed) || 1;
  return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const pick = (r, list) => list[Math.floor(r() * list.length) % list.length];

// Fiche d'avatar à partir d'une graine et d'indications (palette, accessoire) issues du métier de l'agent.
export function specFrom(seed, hints = {}) {
  const r = rng(seed);
  const hair = pick(r, HAIR);
  return normalize({
    v: 1, seed: String(seed),
    skin: Math.floor(r() * SKIN.length), face: pick(r, FACES), hair, hairTone: Math.floor(r() * HAIR_TONES.length),
    streak: r() < 0.3, expression: pick(r, EXPRESSIONS), accessory: hints.accessory || pick(r, ACCESSORIES),
    earrings: r() < 0.35, clothes: pick(r, CLOTHES), beard: ['wrap', 'puffs', 'bun'].includes(hair) ? 'aucune' : (r() < 0.3 ? pick(r, BEARDS.slice(1)) : 'aucune'),
    palette: hints.palette || pick(r, Object.keys(PALETTES)), motif: hints.motif || pick(r, MOTIFS), tilt: Math.round((r() * 6 - 3) * 10) / 10
  });
}
// Valide une fiche (provenant de la base ou d'un formulaire) : tout est ramené aux valeurs connues.
export function normalize(s = {}) {
  const inList = (v, list, d) => (list.includes(v) ? v : d);
  const n = (v, min, max, d) => (Number.isFinite(Number(v)) ? Math.min(max, Math.max(min, Number(v))) : d);
  return {
    v: 1, seed: String(s.seed || 'kewa').slice(0, 64),
    skin: Math.round(n(s.skin, 0, SKIN.length - 1, 2)), face: inList(s.face, FACES, 'oval'), hair: inList(s.hair, HAIR, 'afro'),
    hairTone: Math.round(n(s.hairTone, 0, HAIR_TONES.length - 1, 0)), streak: !!s.streak, expression: inList(s.expression, EXPRESSIONS, 'serein'),
    accessory: inList(s.accessory, ACCESSORIES, 'aucun'), earrings: !!s.earrings, clothes: inList(s.clothes, CLOTHES, 'col-rond'),
    beard: inList(s.beard, BEARDS, 'aucune'), palette: inList(s.palette, Object.keys(PALETTES), 'foret'), motif: inList(s.motif, MOTIFS, 'halo'),
    tilt: n(s.tilt, -4, 4, 0)
  };
}
// Écart entre deux avatars (pour éviter que deux agents se ressemblent).
export function distance(a, b) {
  const keys = ['skin', 'face', 'hair', 'expression', 'accessory', 'clothes', 'palette', 'beard', 'motif'];
  return keys.reduce((d, k) => d + (a[k] === b[k] ? 0 : (k === 'hair' || k === 'palette' || k === 'accessory' ? 2 : 1)), 0);
}
export function distinctSpec(seed, existing = [], hints = {}) {
  let best = null, bestScore = -1;
  for (let i = 0; i < 24; i++) {
    const s = specFrom(i ? `${seed}#${i}` : seed, i < 12 ? hints : { palette: hints.palette });
    const score = existing.length ? Math.min(...existing.map((e) => distance(s, normalize(e)))) : 99;
    if (score > bestScore) { best = s; bestScore = score; }
    if (score >= 9) break;
  }
  return best;
}

// ---------- Rendu ----------
const esc = (s) => String(s).replace(/[^a-zA-Z0-9_-]/g, '');
function facePath(face) {
  // Contour du visage : tempes, pommettes, mâchoire.
  const P = {
    oval: 'M66 90 C66 62 82 50 100 50 C118 50 134 62 134 90 C134 112 124 130 100 134 C76 130 66 112 66 90 Z',
    round: 'M64 92 C64 62 82 50 100 50 C118 50 136 62 136 92 C136 116 122 132 100 133 C78 132 64 116 64 92 Z',
    long: 'M68 88 C68 58 84 48 100 48 C116 48 132 58 132 88 C132 114 122 135 100 138 C78 135 68 114 68 88 Z',
    heart: 'M65 88 C65 60 82 49 100 49 C118 49 135 60 135 88 C135 108 120 128 100 134 C80 128 65 108 65 88 Z'
  };
  return P[face] || P.oval;
}
function hairBack(s, c, u) {
  const f = `url(#${u}h)`;
  switch (s.hair) {
    case 'afro': {
      let d = '';
      for (let i = 0; i < 18; i++) { const t = (Math.PI * (0.95 + i / 17 * 1.1)); const x = 100 + Math.cos(t) * 46, y = 80 + Math.sin(t) * 40; d += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="17"/>`; }
      return `<g fill="${f}">${d}<ellipse cx="100" cy="76" rx="48" ry="40"/></g>`;
    }
    case 'locs': {
      let d = '';
      for (let i = 0; i < 9; i++) { const x = 64 + i * 9 + (i > 4 ? 6 : 0); if (x > 82 && x < 118) continue; d += `<rect x="${x - 4}" y="70" width="8" height="${78 + (i % 3) * 8}" rx="4"/>`; }
      return `<g fill="${f}">${d}</g>`;
    }
    case 'braids': return `<g fill="${f}"><rect x="62" y="74" width="10" height="86" rx="5"/><rect x="128" y="74" width="10" height="86" rx="5"/></g>`;
    case 'puffs': return `<g fill="${f}"><circle cx="70" cy="52" r="20"/><circle cx="130" cy="52" r="20"/></g>`;
    case 'bun': return `<circle cx="100" cy="40" r="16" fill="${f}"/>`;
    case 'twists': {
      let d = '';
      for (let i = 0; i < 11; i++) { const t = Math.PI * (1.02 + i / 10 * 0.96); d += `<circle cx="${(100 + Math.cos(t) * 38).toFixed(1)}" cy="${(80 + Math.sin(t) * 36).toFixed(1)}" r="9"/>`; }
      return `<g fill="${f}">${d}</g>`;
    }
    default: return '';
  }
}
function hairFront(s, c, u, pal) {
  const f = `url(#${u}h)`;
  const cap = 'M64 94 C62 60 80 46 100 46 C120 46 138 60 136 94 C132 80 126 70 114 68 C106 67 94 67 86 68 C74 70 68 80 64 94 Z';
  const streak = s.streak ? `<path d="M112 50 C120 54 126 60 128 70" stroke="${pal.glow}" stroke-width="3" fill="none" stroke-linecap="round" opacity=".85"/>` : '';
  switch (s.hair) {
    case 'afro': return `<path d="${cap}" fill="${f}"/>${streak}`;
    case 'hightop': return `<path d="M67 88 C66 60 68 40 74 34 C82 26 118 26 126 34 C132 40 134 60 133 88 C127 75 118 68 100 68 C82 68 73 75 67 88 Z" fill="${f}"/><g stroke="#000" stroke-opacity=".18" stroke-width="1.2" fill="none"><path d="M76 40 Q100 34 124 40"/><path d="M72 52 Q100 46 128 52"/></g>${streak}`;
    case 'locs': return `<path d="${cap}" fill="${f}"/><g stroke="#000" stroke-opacity=".25" stroke-width="1.2" fill="none"><path d="M80 52 C78 60 76 66 74 74"/><path d="M100 47 V66"/><path d="M120 52 C122 60 124 66 126 74"/></g>${streak}`;
    case 'braids': return `<path d="${cap}" fill="${f}"/><g stroke="#000" stroke-opacity=".35" stroke-width="1.4" fill="none"><path d="M84 68 C82 58 86 50 92 47"/><path d="M100 67 V46"/><path d="M116 68 C118 58 114 50 108 47"/><path d="M72 76 C70 64 74 56 80 50"/><path d="M128 76 C130 64 126 56 120 50"/></g>${streak}`;
    case 'puffs': return `<path d="${cap}" fill="${f}"/><path d="M84 52 Q100 44 116 52" stroke="${pal.b}" stroke-width="3" fill="none" stroke-linecap="round"/>`;
    case 'wrap': return `<path d="M60 92 C54 52 78 30 100 30 C124 30 148 50 140 92 C134 76 124 66 100 64 C78 66 66 76 60 92 Z" fill="url(#${u}w)"/>
      <path d="M78 40 C92 50 110 50 124 38" stroke="${pal.ink}" stroke-opacity=".35" stroke-width="2" fill="none"/><path d="M70 56 C90 64 112 64 132 54" stroke="${pal.ink}" stroke-opacity=".3" stroke-width="2" fill="none"/>
      <path d="M96 30 C90 16 104 8 112 16 C120 8 132 18 122 28 C116 32 104 32 96 30 Z" fill="url(#${u}w)"/><circle cx="110" cy="24" r="3" fill="${pal.glow}" opacity=".9"/>`;
    case 'shaved': return `<path d="${cap}" fill="${f}" opacity=".55"/><path d="M70 84 C74 74 84 70 100 70 C116 70 126 74 130 84" stroke="${c}" stroke-width="1.4" fill="none" opacity=".8"/>`;
    case 'twists': return `<path d="${cap}" fill="${f}"/><g fill="${c}" opacity=".9"><circle cx="82" cy="56" r="6"/><circle cx="96" cy="50" r="6"/><circle cx="110" cy="51" r="6"/><circle cx="122" cy="58" r="6"/></g>${streak}`;
    case 'bun': return `<path d="${cap}" fill="${f}"/><path d="M90 46 Q100 42 110 46" stroke="${pal.glow}" stroke-width="2.4" fill="none" stroke-linecap="round" opacity=".9"/>`;
    case 'fade': return `<path d="M66 90 C64 60 80 40 100 40 C120 40 136 60 134 90 C130 76 122 68 100 68 C78 68 70 76 66 90 Z" fill="${f}"/><path d="M66 90 C66 80 68 74 72 70" stroke="${c}" stroke-opacity=".4" stroke-width="5" fill="none"/>${streak}`;
    default: return '';
  }
}
function clothes(s, pal, u, skin) {
  const body = `<path d="M24 200 C26 162 58 146 100 146 C142 146 174 162 176 200 Z" fill="url(#${u}c)"/>`;
  const seam = `<path class="kv-seam" d="M46 176 C70 166 130 166 154 176" stroke="${pal.glow}" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>`;
  const badge = `<circle cx="132" cy="178" r="4.5" fill="${pal.glow}" opacity=".95"/><circle cx="132" cy="178" r="8" fill="none" stroke="${pal.glow}" stroke-opacity=".45"/>`;
  switch (s.clothes) {
    case 'col-v': return `${body}<path d="M84 147 L100 172 L116 147 Z" fill="${skin[2]}"/><path d="M82 146 L100 174 L118 146" stroke="${pal.b}" stroke-width="3" fill="none"/>${seam}${badge}`;
    case 'col-tech': return `${body}<path d="M78 142 Q100 154 122 142 L124 156 Q100 168 76 156 Z" fill="${pal.ink}"/><path d="M78 152 Q100 163 122 152" stroke="${pal.glow}" stroke-width="1.6" fill="none"/>${badge}`;
    case 'veste': return `${body}<path d="M86 148 L100 200 L114 148 Q100 156 86 148 Z" fill="#F5F5F2"/><path d="M84 148 L74 200 L96 200 Z M116 148 L126 200 L104 200 Z" fill="${pal.ink}" opacity=".55"/><circle cx="100" cy="182" r="2" fill="${pal.a}"/>${badge}`;
    case 'drape': return `${body}<path d="M70 150 C86 166 114 166 130 150 C134 168 120 182 100 184 C80 182 66 168 70 150 Z" fill="${pal.glow}" opacity=".55"/><path d="M76 156 C90 170 110 170 124 156" stroke="${pal.ink}" stroke-opacity=".25" stroke-width="1.5" fill="none"/>${seam}`;
    default: return `${body}<path d="M80 146 Q100 160 120 146" stroke="${pal.b}" stroke-width="4" fill="none" stroke-linecap="round"/>${seam}${badge}`;
  }
}
function background(s, pal, u) {
  let m = '';
  if (s.motif === 'grille') { for (let i = 1; i < 8; i++) m += `<path d="M${i * 25} 0 V200 M0 ${i * 25} H200"/>`; m = `<g stroke="${pal.a}" stroke-opacity=".08" stroke-width="1">${m}</g>`; }
  else if (s.motif === 'ondes') { for (let i = 0; i < 6; i++) m += `<path d="M0 ${130 + i * 12} C40 ${118 + i * 12} 60 ${142 + i * 12} 100 ${130 + i * 12} S160 ${118 + i * 12} 200 ${130 + i * 12}"/>`; m = `<g stroke="${pal.a}" stroke-opacity=".12" stroke-width="1.4" fill="none">${m}</g>`; }
  else if (s.motif === 'feuilles') m = `<g fill="${pal.a}" opacity=".08"><path d="M8 60 C30 30 60 30 70 10 C60 50 30 64 8 60 Z"/><path d="M196 120 C170 100 160 70 176 44 C190 76 200 96 196 120 Z"/><path d="M150 12 C170 8 186 18 192 34 C174 34 158 26 150 12 Z"/></g>`;
  else if (s.motif === 'tissage') { for (let i = -4; i < 12; i++) m += `<path d="M${i * 22} 0 L${i * 22 + 80} 200"/><path d="M${i * 22 + 80} 0 L${i * 22} 200"/>`; m = `<g stroke="${pal.a}" stroke-opacity=".07" stroke-width="5">${m}</g>`; }
  return `<rect width="200" height="200" rx="44" fill="url(#${u}bg)"/>${m}<circle class="kv-halo" cx="100" cy="92" r="70" fill="none" stroke="${pal.glow}" stroke-opacity=".55" stroke-width="1.4" stroke-dasharray="3 7"/><circle cx="100" cy="88" r="62" fill="url(#${u}g)"/>`;
}
function accessory(s, pal) {
  switch (s.accessory) {
    case 'visiere': return `<g class="kv-visor"><rect x="70" y="84" width="60" height="18" rx="9" fill="${pal.glow}" fill-opacity=".28" stroke="${pal.glow}" stroke-width="1.6"/><path d="M76 88 H104" stroke="#fff" stroke-opacity=".7" stroke-width="1.6" stroke-linecap="round"/><rect class="kv-scan" x="72" y="86" width="6" height="14" rx="3" fill="#fff" opacity=".35"/></g>`;
    case 'oreillette': return `<g><rect x="132" y="92" width="7" height="13" rx="3.5" fill="${pal.ink}"/><circle class="kv-led" cx="135.5" cy="96" r="1.8" fill="${pal.glow}"/><path d="M134 105 C130 114 124 118 116 119" stroke="${pal.ink}" stroke-width="1.4" fill="none" opacity=".7"/></g>`;
    case 'lunettes': return `<g fill="none" stroke="${pal.ink}" stroke-width="2"><circle cx="86" cy="94" r="9"/><circle cx="114" cy="94" r="9"/><path d="M95 94 Q100 91 105 94 M77 92 L67 89 M123 92 L133 89"/></g><path d="M80 90 L84 88" stroke="#fff" stroke-width="1.5" stroke-linecap="round" opacity=".8"/>`;
    case 'circuit': return `<g class="kv-circuit" stroke="${pal.glow}" stroke-width="1.3" fill="none" stroke-linecap="round"><path d="M124 74 L130 80 L130 90"/><path d="M128 102 L124 108 L124 114"/></g><g fill="${pal.glow}"><circle cx="124" cy="74" r="1.8"/><circle cx="130" cy="90" r="1.8"/><circle cx="124" cy="114" r="1.8"/></g>`;
    case 'casque': return `<g fill="none" stroke="${pal.ink}" stroke-width="4" stroke-linecap="round"><path d="M64 96 C60 54 80 40 100 40 C120 40 140 54 136 96"/></g><rect x="58" y="88" width="10" height="20" rx="5" fill="${pal.a}"/><rect x="132" y="88" width="10" height="20" rx="5" fill="${pal.a}"/><path d="M64 106 C66 120 80 126 92 124" stroke="${pal.ink}" stroke-width="2" fill="none"/><circle class="kv-led" cx="93" cy="124" r="2.6" fill="${pal.glow}"/>`;
    default: return '';
  }
}

/**
 * Rendu SVG. options : uid (identifiant unique des dégradés), title, animated (micro-mouvements intégrés),
 * bg (fond et halo). Les animations (classe kv-anim) et les états « réflexion » / « parole » (classes kv-think / kv-talk)
 * sont définis dans /css/app.css.
 */
export function renderAvatar(input, { uid = 'kv', title = '', animated = false, bg = true } = {}) {
  const s = normalize(input);
  const u = esc(uid);
  const pal = PALETTES[s.palette];
  const sk = SKIN[s.skin];
  const hc = HAIR_TONES[s.hairTone];
  const ex = s.expression;
  const browY = ex === 'joyeux' ? 81 : ex === 'concentre' ? 84 : 82.5;
  const brow = ex === 'concentre'
    ? `M77 ${browY} Q85 ${browY - 3} 93 ${browY + 1} M107 ${browY + 1} Q115 ${browY - 3} 123 ${browY}`
    : `M77 ${browY + 1} Q85 ${browY - 3.5} 93 ${browY} M107 ${browY} Q115 ${browY - 3.5} 123 ${browY + 1}`;
  const mouth = ex === 'joyeux'
    ? `<path class="kv-mouth" d="M88 114 Q100 126 112 114 Q100 119 88 114 Z" fill="#5A1E16"/><path d="M91 115.5 Q100 119 109 115.5" stroke="#fff" stroke-width="2" fill="none" opacity=".9"/>`
    : ex === 'concentre' ? `<path class="kv-mouth" d="M91 116 Q100 119 109 116" stroke="#4A1F15" stroke-width="2.4" fill="none" stroke-linecap="round"/>`
      : `<path class="kv-mouth" d="M89 114.5 Q100 123 111 114.5" stroke="#4A1F15" stroke-width="2.4" fill="none" stroke-linecap="round"/><path d="M92 117 Q100 121 108 117" stroke="${sk[1]}" stroke-width="1.2" fill="none" opacity=".6"/>`;
  const eyes = [86, 114].map((x) => `<g class="kv-eye"><path d="M${x - 7} 94 Q${x} ${ex === 'joyeux' ? 88.5 : 88} ${x + 7} 94 Q${x} ${ex === 'joyeux' ? 97.5 : 99} ${x - 7} 94 Z" fill="#FBF8F3"/><g class="kv-iris"><circle cx="${x}" cy="94" r="3.6" fill="#2A170F"/><circle cx="${x + 1.2}" cy="92.8" r="1.1" fill="#fff"/></g><path d="M${x - 7.5} 93.6 Q${x} 87.5 ${x + 7.5} 93.6" stroke="#1B0F0A" stroke-width="1.6" fill="none" stroke-linecap="round"/></g>`).join('');
  const beard = s.beard === 'courte' ? `<path d="M70 104 C72 124 86 134 100 135 C114 134 128 124 130 104 C126 118 116 126 100 127 C84 126 74 118 70 104 Z" fill="${hc}" opacity=".85"/><path d="M90 111 Q100 108 110 111" stroke="${hc}" stroke-width="3" fill="none" stroke-linecap="round"/>`
    : s.beard === 'bouc' ? `<path d="M92 124 Q100 134 108 124 Q100 128 92 124 Z" fill="${hc}"/><path d="M90 111 Q100 108 110 111" stroke="${hc}" stroke-width="2.6" fill="none" stroke-linecap="round"/>` : '';
  const earrings = s.earrings ? `<g fill="none" stroke="#E3B341" stroke-width="1.8"><circle cx="67" cy="110" r="4"/><circle cx="133" cy="110" r="4"/></g>` : '';
  // Animations : règles statiques de la feuille de style (aucun style en ligne, compatible avec la CSP du site).
  const style = '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" class="kv-avatar kv-${u}${animated ? ' kv-anim' : ''}" role="img"${title ? ` aria-label="${String(title).replace(/[<>"&]/g, '')}"` : ' aria-hidden="true"'}>${style}
<defs>
  <linearGradient id="${u}bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.soft}"/><stop offset="1" stop-color="${pal.b}" stop-opacity=".35"/></linearGradient>
  <radialGradient id="${u}g" cx=".5" cy=".45" r=".5"><stop offset="0" stop-color="#fff" stop-opacity=".85"/><stop offset=".6" stop-color="${pal.glow}" stop-opacity=".25"/><stop offset="1" stop-color="${pal.glow}" stop-opacity="0"/></radialGradient>
  <radialGradient id="${u}s" cx=".38" cy=".32" r=".78"><stop offset="0" stop-color="${sk[1]}"/><stop offset=".55" stop-color="${sk[0]}"/><stop offset="1" stop-color="${sk[2]}"/></radialGradient>
  <linearGradient id="${u}n" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${sk[2]}"/><stop offset=".5" stop-color="${sk[0]}"/></linearGradient>
  <linearGradient id="${u}h" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3A2A22"/><stop offset=".35" stop-color="${hc}"/><stop offset="1" stop-color="#050302"/></linearGradient>
  <linearGradient id="${u}c" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.b}"/><stop offset="1" stop-color="${pal.a}"/></linearGradient>
  <linearGradient id="${u}w" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${pal.b}"/><stop offset=".5" stop-color="${pal.a}"/><stop offset="1" stop-color="${pal.ink}"/></linearGradient>
  <clipPath id="${u}clip"><rect width="200" height="200" rx="44"/></clipPath>
</defs>
<g clip-path="url(#${u}clip)">${bg ? background(s, pal, u) : ''}
<g class="kv-bust"><g transform="translate(100 118) scale(1.12) translate(-100 -118) rotate(${s.tilt} 100 140)">
  ${hairBack(s, hc, u)}
  <path d="M86 118 L86 150 Q100 160 114 150 L114 118 Z" fill="url(#${u}n)"/>
  ${clothes(s, pal, u, sk)}
  <ellipse cx="66.5" cy="98" rx="5.5" ry="9" fill="${sk[0]}"/><ellipse cx="133.5" cy="98" rx="5.5" ry="9" fill="${sk[0]}"/>
  <path d="${facePath(s.face)}" fill="url(#${u}s)"/>
  <path d="${facePath(s.face)}" fill="none" stroke="${pal.glow}" stroke-opacity=".45" stroke-width="1.4" transform="translate(1.2 0)" clip-path="url(#${u}clip)"/>
  <ellipse cx="82" cy="106" rx="7" ry="4" fill="#C8604A" opacity=".16"/><ellipse cx="118" cy="106" rx="7" ry="4" fill="#C8604A" opacity=".16"/>
  <path d="M92 66 C96 63 104 63 108 66" stroke="#fff" stroke-opacity=".18" stroke-width="6" fill="none" stroke-linecap="round"/>
  ${eyes}
  <path class="kv-brows" d="${brow}" stroke="${hc}" stroke-width="3" fill="none" stroke-linecap="round"/>
  <path d="M100 96 C99 101 97 104 95.5 106.5 Q100 109.5 104.5 106.5" stroke="${sk[2]}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <path d="M101 97 C101.5 100 102 102 102.5 103" stroke="#fff" stroke-opacity=".25" stroke-width="1.2" fill="none" stroke-linecap="round"/>
  ${beard}${mouth}${earrings}
  ${hairFront(s, hc, u, pal)}
  ${accessory(s, pal)}
</g></g></g>
</svg>`;
}
