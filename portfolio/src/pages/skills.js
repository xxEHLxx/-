import { site } from '../data/site.js';
import { getProject } from '../data/projects.js';
import { languages, relations, domains, snippets } from '../data/skills.js';
import { highlight } from '../components/highlight.js';
import { pageHead } from '../templates/partials.js';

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
  <p class="lpanel__meta"><span>${l.year}</span><span>${l.familyLabel}</span></p>
  <h3 class="lpanel__name">${l.name}</h3>
  <p class="lpanel__essence">${l.essence}</p>
  <dl class="lpanel__list">
    <div><dt>Paradigme</dt><dd>${l.paradigm}</dd></div>
    <div><dt>Typage</dt><dd>${l.typing === '—' ? 'Sans objet (langage non impératif)' : l.typing}</dd></div>
    <div><dt>Origine</dt><dd>${l.origin}</dd></div>
  </dl>
  ${rels.length ? `<div class="lpanel__rels"><p class="lpanel__k">Relations</p><ul>${rels.map((r) => `<li>${r.text}</li>`).join('')}</ul></div>` : ''}
</div>`;
};

const map = () => `
<section class="section" id="langages">
  <h2 class="h2">D’où ils viennent</h2>
  <p class="sec-intro" data-reveal>Chaque langage est placé selon son année de création et son niveau d’abstraction. Les traits relient des langages qui dépendent vraiment l’un de l’autre. Choisissez-en un pour lire sa fiche.</p>
  <div class="lmap" data-lmap data-reveal>
    <div class="lmap__chart">
      ${chartSvg('d')}${chartSvg('m')}
      <div class="lmap__nodes" role="group" aria-label="Langages">
        ${languages
          .map((l) => {
            const p = byId[l.id];
            return `<button type="button" class="lnode lnode--b${l.band}${l.id === 'python' ? ' lnode--flip' : ''}" data-lang="${l.id}" aria-pressed="${l.id === 'c'}" aria-controls="langage-${l.id}" style="--dx:${f1((p.dx / D.w) * 100)}%;--dy:${f1((p.dy / D.h) * 100)}%;--mx:${f1((p.mx / M.w) * 100)}%;--my:${f1((p.my / M.h) * 100)}%"><span class="lnode__dot" aria-hidden="true"></span><span class="lnode__name">${l.name}</span><span class="lnode__year">${l.year}</span></button>`;
          })
          .join('')}
      </div>
    </div>
    <div class="lmap__panels" aria-live="polite">${languages.map(langPanel).join('')}</div>
  </div>
</section>`;

const code = () => `
<section class="section" id="newton">
  <h2 class="h2">Un même calcul, six fois</h2>
  <p class="sec-intro" data-reveal>Approcher √2 par la méthode de Newton, écrit dans chacun des six langages. Exemples rédigés pour cette page&#8239;; à côté, le même calcul tourne pour de vrai.</p>
  <div class="code-grid">
    <div class="codebox" data-tabs data-reveal>
      <div class="codebox__tabs" role="tablist" aria-label="Langage de l’exemple">
        ${snippets.map((s, i) => `<button type="button" role="tab" class="codebox__tab" id="tab-${s.id}" aria-controls="code-${s.id}" aria-selected="${i === 3}" tabindex="${i === 3 ? 0 : -1}">${s.label}</button>`).join('')}
      </div>
      ${snippets
        .map(
          (s) => `<div class="codebox__panel" role="tabpanel" id="code-${s.id}" aria-labelledby="tab-${s.id}" tabindex="0">
        <p class="codebox__file"><span>${s.file}</span><span>${s.label}</span></p>
        <pre class="codebox__pre"><code>${highlight(s.code, s.lang)}</code></pre>
      </div>`,
        )
        .join('')}
    </div>
    <figure class="newton" data-newton data-reveal>
      <p class="newton__head"><span>f(x) = x² − 2</span><span>√2 ≈ 1,41421356237</span></p>
      <svg class="newton__plot" viewBox="0 0 480 340" role="img" aria-label="Graphe de f(x) = x² − 2 et tangentes successives de la méthode de Newton" focusable="false">
        <g data-newton-axes></g><g data-newton-tangents></g><path data-newton-curve fill="none" stroke="currentColor" stroke-width="1.5"/><g data-newton-points></g>
      </svg>
      <div class="newton__controls">
        <label class="range"><span class="range__label">Point de départ x₀ = <output data-newton-x0>3.00</output></span><input type="range" min="0.6" max="3.2" step="0.05" value="3" data-newton-range></label>
        <div class="newton__btns">
          <button type="button" class="ink-btn" data-newton-step>Itérer</button>
          <button type="button" class="text-btn" data-newton-reset>Recommencer</button>
        </div>
      </div>
      <table class="newton__table">
        <caption class="visually-hidden">Valeurs successives de la méthode de Newton</caption>
        <thead><tr><th scope="col">n</th><th scope="col">xₙ</th><th scope="col">|xₙ − √2|</th></tr></thead>
        <tbody data-newton-rows><tr><td>0</td><td>3.000000000000</td><td>1.59e+0</td></tr></tbody>
      </table>
      <figcaption>Chaque tangente coupe l’axe au point suivant. Le nombre de décimales justes double à peu près à chaque itération&#8239;: c’est la convergence quadratique.</figcaption>
    </figure>
  </div>
</section>`;

const domainsSec = () => `
<section class="section">
  <h2 class="h2">Où je m’en sers</h2>
  <dl class="uses">
    ${domains
      .map(
        (d) => `<div data-reveal><dt>${d.title}</dt><dd>${d.text} <span class="uses__proof">${d.proof
          .map(getProject)
          .map((p) => `<a href="/projets/${p.slug}">${p.shortTitle}</a>`)
          .join(', ')}</span></dd></div>`,
      )
      .join('')}
  </dl>
</section>`;

export default {
  id: 'skills',
  path: '/competences',
  navPath: '/competences',
  title: `Langages — ${site.name}`,
  description: `C, C++, Python, JavaScript, HTML et CSS : d’où viennent ces langages, comment ils se relient, et où ${site.name} s’en sert.`,
  render: () => `
<div class="wrap">
${pageHead({
  title: 'Langages',
  lede: 'C, C++, Python, JavaScript, HTML, CSS. Pas de jauges ni de pourcentages&#8239;: plutôt d’où viennent ces langages, comment ils se relient, et où je m’en sers.',
})}
${map()}${code()}${domainsSec()}
</div>`,
};
