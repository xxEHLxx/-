import { site } from '../data/site.js';
import { getProject } from '../data/projects.js';
import { languages, relations, domains, snippets } from '../data/skills.js';
import { highlight } from '../components/highlight.js';
import { icons } from '../components/icons.js';
import { pageHero, sectionHead } from '../templates/partials.js';

/* ——— Géométrie de la carte des langages (desktop : années en abscisse ; mobile : en ordonnée) ——— */
const Y0 = 1968, Y1 = 2000;
const D = { w: 1000, h: 520, x0: 90, x1: 930, bands: [410, 260, 110] };
const M = { w: 400, h: 760, y0: 70, y1: 700, bands: [104, 218, 326] };
const pos = (l) => {
  const t = (l.year - Y0) / (Y1 - Y0);
  return {
    dx: D.x0 + t * (D.x1 - D.x0),
    dy: D.bands[l.band],
    mx: M.bands[l.band],
    my: M.y0 + t * (M.y1 - M.y0),
  };
};
const byId = Object.fromEntries(languages.map((l) => [l.id, { ...l, ...pos(l) }]));
const f1 = (n) => n.toFixed(1);

function chartSvg(mode) {
  const G = mode === 'd' ? D : M;
  const P = (id) => (mode === 'd' ? [byId[id].dx, byId[id].dy] : [byId[id].mx, byId[id].my]);
  const edges = relations
    .map((r) => {
      const [x1, y1] = P(r.from), [x2, y2] = P(r.to);
      const d = mode === 'd'
        ? `M${f1(x1)} ${f1(y1)} C ${f1((x1 + x2) / 2)} ${f1(y1)}, ${f1((x1 + x2) / 2)} ${f1(y2)}, ${f1(x2)} ${f1(y2)}`
        : `M${f1(x1)} ${f1(y1)} C ${f1(x1)} ${f1((y1 + y2) / 2)}, ${f1(x2)} ${f1((y1 + y2) / 2)}, ${f1(x2)} ${f1(y2)}`;
      return `<path class="lmap__edge" data-edge="${r.from} ${r.to}" d="${d}"/>`;
    })
    .join('');
  let grid = '';
  for (let y = 1970; y <= Y1; y += 5) {
    const t = (y - Y0) / (Y1 - Y0);
    if (mode === 'd') {
      const x = D.x0 + t * (D.x1 - D.x0);
      grid += `<path class="lmap__tick" d="M${f1(x)} 40V470"/><text class="lmap__year" x="${f1(x)}" y="500" text-anchor="middle">${y}</text>`;
    } else {
      const yy = M.y0 + t * (M.y1 - M.y0);
      grid += `<path class="lmap__tick" d="M50 ${f1(yy)}H380"/><text class="lmap__year" x="44" y="${f1(yy + 4)}" text-anchor="end">${y}</text>`;
    }
  }
  const bandLabels = ['Proche de la machine', 'Haut niveau', 'Web déclaratif'];
  const bands = G.bands
    .map((b, i) =>
      mode === 'd'
        ? `<text class="lmap__band" x="${D.x0 - 70}" y="${b - 30}">${bandLabels[i]}</text><path class="lmap__bandline" d="M${D.x0 - 70} ${b}H${D.x1 + 40}"/>`
        : `<text class="lmap__band" x="${b}" y="40" text-anchor="middle">${bandLabels[i].replace('Proche de la machine', 'Machine')}</text><path class="lmap__bandline" d="M${b} 52V${M.y1 + 20}"/>`,
    )
    .join('');
  return `<svg class="lmap__svg lmap__svg--${mode}" viewBox="0 0 ${G.w} ${G.h}" aria-hidden="true" focusable="false">${grid}${bands}${edges}</svg>`;
}

const langPanel = (l) => {
  const rels = relations.filter((r) => r.from === l.id || r.to === l.id);
  return `
<div class="lpanel" id="langage-${l.id}" data-lang-panel="${l.id}" tabindex="-1">
  <p class="lpanel__meta mono"><span>${l.year}</span><span>${l.familyLabel}</span></p>
  <h3 class="lpanel__name">${l.name}</h3>
  <p class="lpanel__essence">${l.essence}</p>
  <dl class="lpanel__list">
    <div><dt class="mono">Paradigme</dt><dd>${l.paradigm}</dd></div>
    <div><dt class="mono">Typage</dt><dd>${l.typing === '—' ? 'Sans objet (langage non impératif)' : l.typing}</dd></div>
    <div><dt class="mono">Origine</dt><dd>${l.origin}</dd></div>
  </dl>
  ${rels.length ? `<div class="lpanel__rels"><p class="mono">Relations</p><ul>${rels.map((r) => `<li>${r.text}</li>`).join('')}</ul></div>` : ''}
</div>`;
};

const map = () => `
<section class="lmap-sec wrap" id="langages">
  ${sectionHead({ index: '§1', label: 'Carte des langages', title: 'Une généalogie, <em>pas un classement</em>' })}
  <p class="lmap__intro" data-reveal>Chaque langage est placé selon son année de création et son niveau d’abstraction. Les liaisons indiquent des relations techniques réelles. Sélectionnez un langage pour afficher sa fiche.</p>
  <div class="lmap" data-lmap data-reveal>
    <div class="lmap__chart">
      ${chartSvg('d')}${chartSvg('m')}
      <div class="lmap__nodes" role="group" aria-label="Langages">
        ${languages
          .map((l) => {
            const p = byId[l.id];
            return `<button type="button" class="lnode lnode--b${l.band}${l.id === 'python' ? ' lnode--flip' : ''}" data-lang="${l.id}" aria-pressed="${l.id === 'c'}" aria-controls="langage-${l.id}" style="--dx:${f1((p.dx / D.w) * 100)}%;--dy:${f1((p.dy / D.h) * 100)}%;--mx:${f1((p.mx / M.w) * 100)}%;--my:${f1((p.my / M.h) * 100)}%"><span class="lnode__dot" aria-hidden="true"></span><span class="lnode__name">${l.name}</span><span class="lnode__year mono">${l.year}</span></button>`;
          })
          .join('')}
      </div>
    </div>
    <div class="lmap__panels" aria-live="polite">${languages.map(langPanel).join('')}</div>
  </div>
</section>`;

const code = () => `
<section class="code-sec wrap" id="newton">
  ${sectionHead({ index: '§2', label: 'Une idée, six écritures', title: 'La méthode de Newton, <em>six fois</em>' })}
  <p class="code-sec__intro" data-reveal>Un même problème — approcher √2 — exprimé dans chacun des six langages. Exemples illustratifs rédigés pour ce portfolio&#8239;; la version JavaScript s’exécute réellement ci-contre.</p>
  <div class="code-grid">
    <div class="codebox" data-tabs data-reveal>
      <div class="codebox__tabs" role="tablist" aria-label="Langage de l’exemple">
        ${snippets.map((s, i) => `<button type="button" role="tab" class="codebox__tab mono" id="tab-${s.id}" aria-controls="code-${s.id}" aria-selected="${i === 3}" tabindex="${i === 3 ? 0 : -1}">${s.label}</button>`).join('')}
      </div>
      ${snippets
        .map(
          (s) => `<div class="codebox__panel" role="tabpanel" id="code-${s.id}" aria-labelledby="tab-${s.id}" tabindex="0">
        <p class="codebox__file mono"><span>${s.file}</span><span>${s.label}</span></p>
        <pre class="codebox__pre"><code>${highlight(s.code, s.lang)}</code></pre>
      </div>`,
        )
        .join('')}
    </div>
    <figure class="newton" data-newton data-reveal>
      <div class="newton__head mono"><span>f(x) = x² − 2</span><span>racine exacte √2 ≈ 1.41421356237</span></div>
      <svg class="newton__plot" viewBox="0 0 480 340" role="img" aria-label="Graphe de f(x) = x² − 2 et tangentes successives de la méthode de Newton" focusable="false">
        <g data-newton-axes></g><g data-newton-tangents></g><path data-newton-curve fill="none" stroke="currentColor" stroke-width="1.5"/><g data-newton-points></g>
      </svg>
      <div class="newton__controls">
        <label class="range"><span class="range__label mono">Point de départ x₀ = <output data-newton-x0>3.00</output></span><input type="range" min="0.6" max="3.2" step="0.05" value="3" data-newton-range></label>
        <div class="newton__btns">
          <button type="button" class="btn btn--solid btn--sm" data-newton-step><span class="roll"><span class="roll__inner"><span class="roll__a">Itérer</span><span class="roll__b" aria-hidden="true">Itérer</span></span></span><span class="btn__icon">${icons.arrowRight()}</span></button>
          <button type="button" class="btn btn--ghost btn--sm" data-newton-reset><span class="roll"><span class="roll__inner"><span class="roll__a">Réinitialiser</span><span class="roll__b" aria-hidden="true">Réinitialiser</span></span></span></button>
        </div>
      </div>
      <table class="newton__table mono">
        <caption class="visually-hidden">Valeurs successives de la méthode de Newton</caption>
        <thead><tr><th scope="col">n</th><th scope="col">xₙ</th><th scope="col">|xₙ − √2|</th></tr></thead>
        <tbody data-newton-rows><tr><td>0</td><td>3.000000000000</td><td>1.59e+0</td></tr></tbody>
      </table>
      <figcaption class="mono">Chaque tangente coupe l’axe des abscisses au point suivant&#8239;: le nombre de décimales exactes double environ à chaque itération (convergence quadratique). Grandeurs sans dimension.</figcaption>
    </figure>
  </div>
</section>`;

const domainArt = {
  bots: '<path d="M8 10h32v22H20l-8 7v-7H8z"/><path d="M16 21h2M24 21h2M32 21h0"/>',
  automatisation: '<circle cx="24" cy="24" r="6"/><path d="M24 6v6M24 36v6M6 24h6M36 24h6M11.3 11.3l4.2 4.2M32.5 32.5l4.2 4.2M11.3 36.7l4.2-4.2M32.5 15.5l4.2-4.2"/>',
  ia: '<rect x="12" y="12" width="24" height="24"/><path d="M18 30l6-12 6 12M20.5 25h7"/><path d="M18 12V6M30 12V6M18 42v-6M30 42v-6"/>',
  vps: '<rect x="8" y="8" width="32" height="12"/><rect x="8" y="28" width="32" height="12"/><path d="M14 14h2M14 34h2M22 14h12M22 34h12"/>',
};

const domainsSec = () => `
<section class="domains wrap">
  ${sectionHead({ index: '§3', label: 'Domaines', title: 'Des domaines, <em>des preuves</em>' })}
  <ul class="domains__list">
    ${domains
      .map(
        (d, i) => `<li class="domain" data-reveal>
      <svg class="domain__icon" viewBox="0 0 48 48" aria-hidden="true" focusable="false">${domainArt[d.id]}</svg>
      <span class="domain__num mono">0${i + 1}</span>
      <h3 class="domain__title">${d.title}</h3>
      <p class="domain__text">${d.text}</p>
      <p class="domain__proof mono">Attesté par</p>
      <ul class="domain__links">${d.proof
        .map(getProject)
        .map((p) => `<li><a class="tag tag--link mono" href="/projets/${p.slug}" style="--p:${p.hue}"><i aria-hidden="true"></i>${p.shortTitle}</a></li>`)
        .join('')}</ul>
    </li>`,
      )
      .join('')}
  </ul>
</section>`;

const science = () => `
<section class="science wrap">
  ${sectionHead({ index: '§4', label: 'Fondations', title: 'Mathématiques <em>&amp;</em> physique' })}
  <div class="science__grid">
    <p class="science__text" data-reveal>Les deux disciplines étudiées à l’${site.university} forment le socle du reste&#8239;: raisonner rigoureusement, modéliser un phénomène, vérifier un résultat. Elles se prolongent naturellement dans le code — calcul numérique, simulation, algorithmique.</p>
    <svg class="science__art" viewBox="0 0 400 160" aria-hidden="true" focusable="false" data-reveal>
      <path class="d-draw" d="${(() => {
        let d = '';
        for (let k = 0; k <= 200; k++) {
          const x = k * 2;
          const y = 80 - 60 * Math.exp(-k / 90) * Math.sin(k / 6);
          d += `${k ? 'L' : 'M'}${x} ${y.toFixed(1)}`;
        }
        return d;
      })()}" fill="none" stroke="var(--accent)" stroke-width="1.5"/>
      <path d="M0 80H400" stroke="currentColor" stroke-opacity=".25"/>
      <text x="0" y="154" class="v-mono" fill="currentColor" fill-opacity=".6">x(t) = A·e^(−t/τ)·sin(ωt) — oscillateur amorti</text>
    </svg>
  </div>
</section>`;

export default {
  id: 'skills',
  path: '/competences',
  navPath: '/competences',
  title: `Compétences & technologies — ${site.name}`,
  description: `C, C++, Python, JavaScript, HTML et CSS, et les domaines pratiqués par ${site.name} : bots de messagerie, automatisation, intelligence artificielle et déploiement sur VPS.`,
  render: () => `
${pageHero({
  index: '03',
  label: 'Compétences',
  title: 'Langages <br>&amp; <em>domaines</em>',
  lede: 'Six langages, quatre domaines de pratique. Ni jauges ni pourcentages&#8239;: chaque langage est décrit pour ce qu’il est, chaque domaine renvoie aux réalisations qui l’attestent.',
})}
${map()}${code()}${domainsSec()}${science()}`,
};
