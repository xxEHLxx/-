// Identité KEWA : symbole, logotype et déclinaisons (module pur, utilisé par l'interface et pour produire les fichiers /brand).
// Le symbole est un K : la tige et la feuille (forêt), la vague (océan), le point solaire (soleil) niché entre les deux.
export const COLORS = { forest: '#0B6B47', leaf: '#17A26B', ocean: '#0E5FA8', sun: '#F2B705', ink: '#14201A', paper: '#FAFAF7' };
export const SLOGAN = 'Des agents IA qui ont un nom, un visage et un métier.';
export const SIGNATURE = 'KEWA — l’intelligence à visage humain.';

const SYMBOL = {
  stem: 'M14 14 Q14 9 19 9 Q24 9 24 14 V50 Q24 55 19 55 Q14 55 14 50 Z',
  leaf: 'M24 33 C27 19 38 10 53 8 C52 23 41 32 24 33 Z',
  vein: 'M27 30 C34 24 41 18 47 14',
  wave: 'M24 34 C33 34 39 39 43 45 C46 50 50 53 55 55 L44 55 C40 54 37 51 34 47 C31 42 28 39 24 38 Z',
  sun: { cx: 46, cy: 33.5, r: 4.6 }
};
// Logotype dessiné au trait (largeur constante, terminaisons arrondies). Le A n'a pas de barre : un point solaire la remplace.
const WORD = [
  { d: 'M5 6 V36 M25 6 L11 21 L25 36', w: 30 },
  { d: 'M51 6 H36 V36 H51 M36 21 H48', w: 24 },
  { d: 'M59 6 L65 36 L73 16 L81 36 L87 6', w: 34 },
  { d: 'M93 36 L104 6 L115 36', w: 26, dot: { cx: 104, cy: 28.5, r: 3.1 } }
];

function symbolMarkup(tone, anim) {
  const c = tone === 'mono' ? { stem: 'currentColor', leaf: 'currentColor', wave: 'currentColor', sun: 'currentColor', vein: 'var(--kw-bg, #fff)' }
    : tone === 'light' ? { stem: '#FFFFFF', leaf: '#BFF0D7', wave: '#9FD3FF', sun: COLORS.sun, vein: COLORS.forest }
      : { stem: COLORS.forest, leaf: COLORS.leaf, wave: COLORS.ocean, sun: COLORS.sun, vein: '#FFFFFF' };
  const a = (cls) => (anim ? ` class="${cls}"` : '');
  return `<path${a('kw-stem')} d="${SYMBOL.stem}" fill="${c.stem}"/>`
    + `<path${a('kw-leaf')} d="${SYMBOL.leaf}" fill="${c.leaf}"/>`
    + `<path${a('kw-vein')} d="${SYMBOL.vein}" stroke="${c.vein}" stroke-width="1.6" stroke-linecap="round" fill="none" opacity=".55"/>`
    + `<path${a('kw-wave')} d="${SYMBOL.wave}" fill="${c.wave}"/>`
    + `<circle${a('kw-sun')} cx="${SYMBOL.sun.cx}" cy="${SYMBOL.sun.cy}" r="${SYMBOL.sun.r}" fill="${c.sun}"/>`;
}
function wordMarkup(color, sun, anim) {
  return WORD.map((l, i) => `<path${anim ? ` class="kw-l kw-l${i}"` : ''} d="${l.d}" stroke="${color}" stroke-width="6.4" stroke-linecap="round" stroke-linejoin="round" fill="none" pathLength="100"/>`
    + (l.dot ? `<circle${anim ? ' class="kw-dot"' : ''} cx="${l.dot.cx}" cy="${l.dot.cy}" r="${l.dot.r}" fill="${sun}"/>` : '')).join('');
}
const ANIM = `<style>
.kw-stem{transform-box:fill-box;transform-origin:50% 100%;animation:kw-grow .7s cubic-bezier(.2,.8,.2,1) both}
.kw-leaf{transform-box:fill-box;transform-origin:0% 100%;animation:kw-unfurl .8s .35s cubic-bezier(.34,1.4,.5,1) both}
.kw-vein{stroke-dasharray:40;stroke-dashoffset:40;animation:kw-draw .6s .9s ease-out forwards}
.kw-wave{transform-box:fill-box;transform-origin:0% 0%;animation:kw-unfurl .8s .55s cubic-bezier(.34,1.4,.5,1) both}
.kw-sun{transform-box:fill-box;transform-origin:center;animation:kw-pop .6s 1s cubic-bezier(.34,1.8,.5,1) both,kw-shine 3.6s 1.8s ease-in-out infinite}
.kw-l{stroke-dasharray:100;stroke-dashoffset:100;animation:kw-draw .7s .7s cubic-bezier(.65,0,.35,1) forwards}.kw-l1{animation-delay:.82s}.kw-l2{animation-delay:.94s}.kw-l3{animation-delay:1.06s}
.kw-dot{transform-box:fill-box;transform-origin:center;animation:kw-pop .5s 1.5s cubic-bezier(.34,1.8,.5,1) both}
@keyframes kw-grow{from{transform:scaleY(0)}}
@keyframes kw-unfurl{from{transform:scale(0) rotate(-12deg);opacity:0}}
@keyframes kw-pop{from{transform:scale(0)}}
@keyframes kw-draw{to{stroke-dashoffset:0}}
@keyframes kw-shine{0%,100%{opacity:1}50%{opacity:.78}}
@media (prefers-reduced-motion:reduce){.kw-stem,.kw-leaf,.kw-wave,.kw-sun,.kw-dot,.kw-l,.kw-vein{animation:none!important;stroke-dashoffset:0!important}}
</style>`;

/**
 * variant : 'horizontal' | 'symbol' | 'wordmark' | 'app'
 * tone : 'color' (fonds clairs) | 'light' (fonds foncés) | 'mono' (une couleur, currentColor)
 */
// inline : intègre les règles d'animation (fichiers SVG autonomes). Dans le site, elles viennent de /css/app.css.
export function logo({ variant = 'horizontal', tone = 'color', animated = false, title = 'KEWA', inline = false } = {}) {
  const t = String(title).replace(/[<>"&]/g, '');
  const ink = tone === 'mono' ? 'currentColor' : tone === 'light' ? '#FFFFFF' : COLORS.ink;
  const sun = tone === 'mono' ? 'currentColor' : COLORS.sun;
  const open = (vb, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vb}" role="img" aria-label="${t}" class="kw-logo${animated ? ' kw-anim' : ''}"${extra}>${animated && inline ? ANIM : ''}`;
  if (variant === 'symbol') return `${open('0 0 64 64')}${symbolMarkup(tone, animated)}</svg>`;
  if (variant === 'wordmark') return `${open('0 0 120 42')}${wordMarkup(ink, sun, animated)}</svg>`;
  if (variant === 'app') {
    return `${open('0 0 512 512')}<defs><linearGradient id="kwbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#12865A"/><stop offset="1" stop-color="#074D33"/></linearGradient>`
      + `<radialGradient id="kwgl" cx=".72" cy=".28" r=".7"><stop offset="0" stop-color="#FFFFFF" stop-opacity=".22"/><stop offset="1" stop-color="#FFFFFF" stop-opacity="0"/></radialGradient></defs>`
      + `<rect width="512" height="512" rx="116" fill="url(#kwbg)"/><rect width="512" height="512" rx="116" fill="url(#kwgl)"/>`
      + `<g transform="translate(80 80) scale(5.5)">${symbolMarkup('light', animated)}</g></svg>`;
  }
  return `${open('0 0 200 64')}<g>${symbolMarkup(tone, animated)}</g><g transform="translate(72 11)">${wordMarkup(ink, sun, animated)}</g></svg>`;
}
