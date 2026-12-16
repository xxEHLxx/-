import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { exLabel } from '../templates/partials.js';
import { socialLinks } from '../templates/layout.js';

/* ——— Croquis de la méthode de Newton pour f(x) = x² − 2, calculé au build ——— */
function newtonSketch() {
  const W = 360, H = 270, L = 18, R = 342, T = 18, B = 232;
  const X = [0.95, 2.2], Y = [-0.9, 2.9];
  const sx = (x) => L + ((x - X[0]) / (X[1] - X[0])) * (R - L);
  const sy = (y) => B - ((y - Y[0]) / (Y[1] - Y[0])) * (B - T);
  const f = (x) => x * x - 2;
  const df = (x) => 2 * x;
  const n = (v) => v.toFixed(1);

  let curve = '';
  for (let k = 0; k <= 80; k++) {
    const x = X[0] + (k / 80) * (X[1] - X[0]);
    curve += `${k ? 'L' : 'M'}${n(sx(x))} ${n(sy(f(x)))}`;
  }
  const xs = [2];
  for (let i = 0; i < 2; i++) xs.push(xs[i] - f(xs[i]) / df(xs[i]));
  const y0 = sy(0);

  let steps = '';
  xs.slice(0, 2).forEach((x, i) => {
    const next = xs[i + 1];
    steps += `<path class="ns-tan" data-draw d="M${n(sx(x))} ${n(sy(f(x)))}L${n(sx(next))} ${n(y0)}"/>`;
    steps += `<path class="ns-drop" d="M${n(sx(x))} ${n(y0)}V${n(sy(f(x)))}"/>`;
    steps += `<circle class="ns-pt" cx="${n(sx(x))}" cy="${n(sy(f(x)))}" r="3.2"/>`;
  });
  const label = (x, i, dx = 0) =>
    `<text class="ns-label" x="${n(sx(x) + dx)}" y="${n(y0 + 22)}" text-anchor="middle">x<tspan dy="4" font-size="12">${i}</tspan></text>`;

  return `<svg class="newton-sketch__svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Croquis de la méthode de Newton sur la courbe de x² − 2 : deux tangentes successives se rapprochent de racine de 2" focusable="false">
  <path class="ns-axis" d="M${L} ${n(y0)}H${R}"/>
  <path class="ns-curve" data-draw d="${curve}"/>
  ${steps}
  <circle class="ns-root" cx="${n(sx(xs[2]))}" cy="${n(y0)}" r="3.2"/>
  ${label(xs[0], 0)}${label(xs[1], 1, 4)}${label(xs[2], 2, -12)}
  <text class="ns-label ns-label--f" x="${n(sx(2.12))}" y="${n(sy(f(2.12)) + 4)}" text-anchor="end">x² − 2&#8202;</text>
</svg>`;
}

const exercises = () =>
  projects
    .map(
      (p) => `<li data-reveal>
    <a class="ex" href="/projets/${p.slug}">
      <span class="ex__n">${exLabel(p)}</span>
      <span class="ex__title">${p.title}</span>
      <span class="ex__text">${p.summary}</span>
    </a>
  </li>`,
    )
    .join('');

export default {
  id: 'home',
  path: '/',
  navPath: '/',
  title: `${site.name} — étudiant en mathématiques et physique, Orléans`,
  description: site.description,
  hideFooterCta: true,
  render: () => `
<section class="hero wrap">
  <div class="hero__text">
    <h1 class="hero__name" data-ink>${site.name}</h1>
    <div class="hero__rule" aria-hidden="true"></div>
    <p class="hero__lede">Licence de mathématiques et physique à l’${site.university}. En dehors des cours, j’écris du code, surtout pour automatiser des choses&#8239;: des bots de messagerie, et un agent IA qui travaille seul sur un serveur.</p>
    <p class="hero__langs"><strong>Rappel.</strong> C, C++, Python, JavaScript, HTML, CSS. <a href="/competences">Les langages</a></p>
    <p class="hero__play"><a class="arrow-link" href="/explorer">Explorer le portfolio en jouant</a></p>
  </div>
  <div class="hero__fig">
  <figure class="newton-sketch">
    ${newtonSketch()}
    <figcaption>
      <span class="newton-sketch__eq">x<sub>n+1</sub> = x<sub>n</sub> − f(x<sub>n</sub>) / f′(x<sub>n</sub>)</span>
      <span class="newton-sketch__note">Newton pour √2, depuis x<sub>0</sub> = 2&#8239;: x<sub>1</sub> = 1,5, puis x<sub>2</sub> ≈ 1,4167. Le nombre de décimales justes double à peu près à chaque pas.</span>
    </figcaption>
  </figure>
  </div>
</section>

<section class="section wrap" id="projets" aria-labelledby="t-projets">
  <h2 class="h2" id="t-projets">Projets</h2>
  <ol class="ex-grid">${exercises()}</ol>
</section>

<section class="section wrap remark" aria-labelledby="t-remarque">
  <h2 class="h2" id="t-remarque">Remarque</h2>
  <p>Pour une question, un projet ou un stage, écrivez-moi&#8239;:</p>
  <p class="remark__mail"><a class="big-mail" href="mailto:${site.email}">${site.email}</a></p>
  <p><button class="text-btn" type="button" data-copy="${site.email}">Copier l’adresse</button></p>
  <p class="remark__also">Je suis aussi sur ${socialLinks(', ').replace(/, (?=[^,]*$)/, ' et ')}.</p>
</section>`,
};
