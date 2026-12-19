import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { pageHead, exLabel } from '../templates/partials.js';

/* ——— Le portfolio comme un problème de mécanique ———
   Chaque destination est une masse posée sur le plan (coordonnées en mètres,
   un carreau = 1 m, axe y vers le haut). Le point matériel est piloté au
   clavier, à la souris ou au doigt ; le moteur est dans assets/js/modules/explorer.js. */

const positions = {
  'agent-ia': [-28, -4],
  sillon: [-20, 20],
  kewaa: [0, 24],
  'bots-whatsapp': [20, 20],
  'bots-telegram': [28, -4],
  iptv: [18, -18],
};

export const stations = [
  ...projects.map((p) => ({
    id: p.slug,
    label: exLabel(p).replace('&#8239;', ' '),
    title: p.title,
    kicker: p.kicker,
    text: p.summary,
    href: `/projets/${p.slug}`,
    x: positions[p.slug][0],
    y: positions[p.slug][1],
  })),
  { id: 'parcours', label: 'Page', title: 'Parcours', kicker: 'Études', text: 'Mathématiques et physique à Orléans, et du code à côté.', href: '/a-propos', x: -14, y: 8 },
  { id: 'langages', label: 'Page', title: 'Langages', kicker: 'C, C++, Python, JS, HTML, CSS', text: 'D’où viennent ces langages, comment ils se relient, et où je m’en sers.', href: '/competences', x: 14, y: 8 },
  { id: 'contact', label: 'Page', title: 'Contact', kicker: 'E-mail et réseaux', text: `Le plus simple est de m’écrire un e-mail : ${site.email}.`, href: '/contact', x: 0, y: -16 },
];

/** Paramètres du modèle, partagés avec le moteur (unités SI). */
export const model = {
  mass: 1, // kg
  thrust: 8, // N
  drag: 1.2, // s⁻¹
  brake: 5, // s⁻¹
  mu: 20, // m³·s⁻²
  soft: 1.5, // m
  reach: 8, // m
  capture: 2.5, // m
  restitution: 0.6,
  bounds: { x0: -36, x1: 36, y0: -26, y1: 30 }, // m
};

const fr = (v) => String(v).replace('.', ',');
const vmax = (model.thrust / (model.mass * model.drag)).toFixed(1);

export default {
  id: 'explorer',
  path: '/explorer',
  navPath: '/explorer',
  title: `Explorer — ${site.name}`,
  description: `Le portfolio d’${site.name} comme un problème de mécanique : un point matériel attiré par chaque projet, à piloter sur une feuille quadrillée.`,
  render: () => `
<div class="wrap explorer">
  ${pageHead({
    label: 'Exercice libre',
    title: 'Explorer',
    lede: 'Le portfolio comme un problème de mécanique&#8239;: un point matériel sur une feuille quadrillée, attiré par chaque projet. Pilotez-le jusqu’à un exercice pour l’ouvrir.',
  })}

  <section class="explorer__play" aria-labelledby="t-play">
    <h2 class="visually-hidden" id="t-play">Terrain</h2>
    <div class="stage" data-stage hidden>
      <canvas class="stage__canvas" data-stage-canvas aria-hidden="true"></canvas>
      <div class="stage__focus" data-stage-focus tabindex="0" role="application" aria-label="Terrain : déplacez le point avec les flèches, Espace pour freiner, Entrée pour ouvrir l’exercice proche" aria-describedby="stage-help"></div>
      <p class="stage__hud" data-hud aria-hidden="true"></p>
      <div class="stage__map">
        <canvas class="stage__mini" data-mini width="168" height="124" aria-hidden="true"></canvas>
        <p class="stage__count"><span data-visited>0</span>&#8239;/&#8239;${stations.length} visités</p>
      </div>
      <aside class="stage__card" data-card hidden aria-label="Exercice à proximité">
        <p class="stage__label" data-card-label></p>
        <p class="stage__title" data-card-title></p>
        <p class="stage__text" data-card-text></p>
        <a class="arrow-link" data-card-link href="/projets">Ouvrir</a>
      </aside>
      <div class="stage__start" data-start>
        <button class="ink-btn" type="button" data-start-btn>Jouer</button>
        <p>Pas le temps&#8239;? <a href="/projets">La liste des projets</a></p>
      </div>
    </div>
    <p class="stage__help note" id="stage-help" data-stage-help hidden><span class="stage__help-keys">Flèches, ZQSD ou WASD&#8239;: pousser. Espace&#8239;: freiner. Entrée&#8239;: ouvrir. À la souris&#8239;: glisser pour pousser, cliquer sur un exercice pour y aller. </span><span class="stage__help-touch">Glissez le doigt sur le terrain pour pousser le point, touchez un exercice pour y aller, puis «&#8239;Ouvrir&#8239;» sur la fiche. </span>La mini-carte et les boutons «&#8239;Y aller&#8239;» lancent le pilote automatique.</p>
    <p class="visually-hidden" data-announce aria-live="polite"></p>
  </section>

  <section class="section explorer__list" aria-labelledby="t-dest">
    <h2 class="h2" id="t-dest">Destinations</h2>
    <ol class="dest">
      ${stations
        .map(
          (s) => `<li class="dest__item" data-dest="${s.id}">
        <span class="dest__n">${s.label}</span>
        <a class="dest__title" href="${s.href}">${s.title}</a>
        <span class="dest__pos">(${fr(s.x)}&#8239;;&#8239;${fr(s.y)}) m</span>
        <button class="text-btn dest__go" type="button" data-goto="${s.id}" hidden>Y aller</button>
      </li>`,
        )
        .join('')}
    </ol>
  </section>

  <section class="section explorer__model" aria-labelledby="t-model">
    <h2 class="h2" id="t-model">Le modèle</h2>
    <div class="two-col two-col--flat">
      <div class="prose">
        <p class="explorer__eq">m&#8239;<span class="vec">a</span> = <span class="vec">F</span> − mλ&#8239;<span class="vec">v</span> + m&#8239;Σ<sub>i</sub>&#8239;<span class="vec">g</span><sub>i</sub></p>
        <p>Le point a une masse de 1&#8239;kg. Vos commandes le poussent avec une force <span class="vec">F</span>&#8239;; un frottement fluide le freine, proportionnel à sa vitesse. Chaque destination l’attire comme une petite planète, mais seulement dans un rayon de ${model.reach}&#8239;m.</p>
        <p>Avec une poussée de ${model.thrust}&#8239;N et λ = ${fr(model.drag)}&#8239;s<sup>−1</sup>, la vitesse limite vaut F/(mλ) ≈ ${fr(vmax)}&#8239;m/s, à peu près celle d’un coureur.</p>
        <p>Les valeurs sont choisies pour que le jeu soit maniable, pas pour imiter un système réel. Pour l’ordre de grandeur&#8239;: la pesanteur terrestre vaut 9,8&#8239;m/s², et l’attraction réelle d’une masse de 1&#8239;kg à 1&#8239;m de distance n’est que de 6,7&#8239;×&#8239;10<sup>−11</sup>&#8239;m/s².</p>
      </div>
      <dl class="facts facts--small">
        <div><dt>Échelle</dt><dd>1 carreau = 1&#8239;m</dd></div>
        <div><dt>Masse</dt><dd>m = ${model.mass}&#8239;kg</dd></div>
        <div><dt>Poussée</dt><dd>F ≤ ${model.thrust}&#8239;N</dd></div>
        <div><dt>Frottement</dt><dd>λ = ${fr(model.drag)}&#8239;s<sup>−1</sup> (${model.brake}&#8239;s<sup>−1</sup> en freinant)</dd></div>
        <div><dt>Attraction</dt><dd>g = μ&#8239;r&#8239;/&#8239;(r² + s²)<sup>3/2</sup>, μ = ${model.mu}&#8239;m³·s<sup>−2</sup>, s = ${fr(model.soft)}&#8239;m</dd></div>
        <div><dt>Bords</dt><dd>rebond, restitution e = ${fr(model.restitution)}</dd></div>
        <div><dt>Calcul</dt><dd>Euler semi-implicite, pas de 1/120&#8239;s</dd></div>
      </dl>
    </div>
  </section>

  <script type="application/json" id="explorer-data">${JSON.stringify({ stations, model }).replace(/</g, '\\u003c')}</script>
</div>`,
};

