import { projectVisual } from '../components/visuals.js';
import { exNum } from '../data/projects.js';

/** Titre de page : petite ligne en rouge (facultative), titre, chapeau. */
export const pageHead = ({ label = '', title, lede = '' }) => `
<header class="page-head">
  ${label ? `<p class="page-head__label">${label}</p>` : ''}
  <h1 class="page-head__title" data-ink>${title}</h1>
  ${lede ? `<p class="page-head__lede">${lede}</p>` : ''}
</header>`;

/** Figure d’un projet, à l’encre. */
export const projectFigure = (p, cls = '') =>
  `<div class="pfig ${cls}" aria-hidden="true">${projectVisual(p.visual)}</div>`;

/** Libellé « Ex. n ». */
export const exLabel = (p) => `Ex.&#8239;${exNum(p)}`;
