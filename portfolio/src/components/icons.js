/**
 * Icônes SVG dessinées pour le site (grille 24×24, trait 1.5).
 * Toutes héritent de currentColor et sont décoratives par défaut (aria-hidden).
 */
const svg = (inner, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="square" aria-hidden="true" focusable="false">${inner}</svg>`;

export const icons = {
  arrowRight: (cls = '') => svg('<path class="i-shaft" d="M3.5 12h16"/><path class="i-head" d="M13.5 6l6 6-6 6"/>', `icon-arrow ${cls}`),
  arrowUpRight: (cls = '') => svg('<path class="i-shaft" d="M6.5 17.5l11-11"/><path class="i-head" d="M8.5 6.5h9v9"/>', `icon-arrow-diag ${cls}`),
  arrowUp: (cls = '') => svg('<path d="M12 20V4.5"/><path d="M6 10.5l6-6 6 6"/>', `icon-up ${cls}`),
  arrowLeft: (cls = '') => svg('<path class="i-shaft" d="M20.5 12h-16"/><path class="i-head" d="M10.5 6l-6 6 6 6"/>', `icon-arrow-left ${cls}`),
  copy: (cls = '') =>
    svg(
      '<g class="i-copy"><rect x="8.5" y="8.5" width="11" height="11"/><path d="M15.5 8.5v-4h-11v11h4"/></g><path class="i-check" d="M5 12.5l4.5 4.5L19 7.5"/>',
      `icon-copy ${cls}`,
    ),
  mail: (cls = '') =>
    svg('<rect x="3" y="5.5" width="18" height="13"/><path class="i-flap" d="M3.5 6l8.5 7 8.5-7"/>', `icon-mail ${cls}`),
  plus: (cls = '') => svg('<path d="M12 4v16M4 12h16"/>', `icon-plus ${cls}`),
  grid: (cls = '') => svg('<rect x="4" y="4" width="6.5" height="6.5"/><rect x="13.5" y="4" width="6.5" height="6.5"/><rect x="4" y="13.5" width="6.5" height="6.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5"/>', cls),
  list: (cls = '') => svg('<path d="M4 6h16M4 12h16M4 18h16"/>', cls),
  pin: (cls = '') => svg('<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0113 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>', cls),
};

/** Monogramme EH — construit sur une grille, utilisé dans l'en-tête et le favicon. */
export const monogram = (cls = '') => `
<svg class="monogram ${cls}" viewBox="0 0 40 40" width="40" height="40" aria-hidden="true" focusable="false">
  <rect class="mono-frame" x="0.75" y="0.75" width="38.5" height="38.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
  <path class="mono-e" d="M9 11h9M9 20h7M9 29h9M9 11v18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
  <path class="mono-h" d="M23 11v18M31 11v18M23 20h8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="square"/>
  <circle class="mono-dot" cx="34.5" cy="5.5" r="1.6" fill="var(--accent)"/>
</svg>`;
