import { site } from '../data/site.js';
import { projects, featuredSlugs, getProject } from '../data/projects.js';
import { languages } from '../data/skills.js';
import { icons } from '../components/icons.js';
import { button } from '../templates/layout.js';
import { sectionHead, visualFrame } from '../templates/partials.js';

const hero = () => `
<section class="hero" data-hero>
  <canvas class="hero__field" data-field aria-hidden="true"></canvas>
  <div class="hero__inner wrap">
    <div class="hero__top">
      <p class="hero__index label mono" data-hero-item><span>(00)</span> — Portfolio</p>
      <p class="hero__hud mono" aria-hidden="true" data-hero-item>
        <span>x&#8239;=&#8239;<b data-hud-x>0.000</b></span>
        <span>y&#8239;=&#8239;<b data-hud-y>0.000</b></span>
        <span>|E|&#8239;=&#8239;<b data-hud-e>0.000</b>&#8239;u.a.</span>
      </p>
    </div>
    <h1 class="hero__title" aria-label="${site.name}">
      <span class="hero__line" aria-hidden="true"><span class="hero__word hero__word--sans" data-hero-word>${site.firstName}</span></span>
      <span class="hero__line hero__line--2" aria-hidden="true">
        <span class="hero__caption mono" data-hero-item>Mathématiques<br>Physique<br>Code</span>
        <em class="hero__word hero__word--serif" data-hero-word>${site.lastName}</em>
      </span>
    </h1>
    <div class="hero__bottom">
      <p class="hero__lede" data-hero-item>Étudiant en mathématiques et en physique à l’${site.university}, Exaucé conçoit des bots, des automatisations et un agent IA autonome — là où le raisonnement scientifique rencontre le code.</p>
      <dl class="hero__meta mono" data-hero-item>
        <div><dt>Basé à</dt><dd>${site.city}, ${site.country}</dd></div>
        <div><dt>Études</dt><dd>${site.studies}</dd></div>
        <div><dt>Langages</dt><dd>C · C++ · Python · JavaScript · HTML · CSS</dd></div>
      </dl>
      <a class="hero__scroll mono" href="#manifeste" data-hero-item>
        <span>Défiler</span>
        <svg viewBox="0 0 12 48" width="12" height="48" aria-hidden="true" focusable="false"><path class="hero__scroll-line" d="M6 0v46" stroke="currentColor" fill="none"/><path d="M1 41l5 6 5-6" stroke="currentColor" fill="none"/></svg>
      </a>
    </div>
  </div>
  <p class="hero__legend mono" aria-hidden="true" data-hero-item>Fig. 0 — Lignes de champ de deux charges. Le curseur agit comme une troisième charge.</p>
</section>`;

const manifesto = () => `
<section class="manifesto wrap" id="manifeste">
  <p class="label mono" data-reveal><span>(01)</span> — Manifeste</p>
  <p class="manifesto__text" data-scrub-words>Entre l’équation et l’exécution. Les mathématiques apprennent à formaliser, la physique à modéliser&#8239;; le code rend les deux exécutables. Exaucé travaille dans cet intervalle&#8239;: écrire des programmes qui dialoguent, automatisent et agissent.</p>
  <div class="manifesto__aside">
    <figure class="formula" data-reveal>
      <div class="formula__eq" aria-label="x indice n plus 1 égale x indice n moins f de x n sur f prime de x n">
        <span>x<sub>n+1</sub></span><span class="formula__op">=</span><span>x<sub>n</sub></span><span class="formula__op">−</span>
        <span class="formula__frac"><span>f(x<sub>n</sub>)</span><span>f′(x<sub>n</sub>)</span></span>
      </div>
      <figcaption class="mono">Méthode de Newton — itérer jusqu’à converger. À retrouver, exécutable, sur la page Compétences.</figcaption>
    </figure>
    <div data-reveal>${button({ href: '/a-propos', label: 'Le profil d’Exaucé', variant: 'ghost' })}</div>
  </div>
</section>`;

const selection = () => {
  const items = featuredSlugs
    .map(getProject)
    .map(
      (p, i) => `
      <li class="sel sel--${i + 1}" style="--p:${p.hue}" data-sel-item data-hue="${p.hue}">
        <a class="sel__link" href="/projets/${p.slug}" data-cursor="Ouvrir">
          ${visualFrame(p, { cls: 'sel__visual' })}
          <div class="sel__body">
            <span class="sel__num mono">${String(projects.indexOf(p) + 1).padStart(2, '0')}</span>
            <h3 class="sel__title">${p.title}</h3>
            <p class="sel__kicker mono">${p.kicker}</p>
            <p class="sel__summary">${p.summary}</p>
            <span class="sel__cta link-arrow">Découvrir le projet${icons.arrowRight()}</span>
          </div>
        </a>
      </li>`,
    )
    .join('');
  return `
<section class="selection" data-selection>
  <div class="selection__head wrap">
    ${sectionHead({ index: '02', label: 'Sélection', title: 'Réalisations <em>choisies</em>', link: { href: '/projets', label: `Les ${projects.length} réalisations` } })}
    <p class="selection__count mono" aria-hidden="true"><span data-sel-current>01</span> / ${String(featuredSlugs.length).padStart(2, '0')}</p>
  </div>
  <div class="selection__viewport" data-sel-viewport>
    <ol class="selection__track" data-sel-track>${items}</ol>
  </div>
</section>`;
};

const axisArt = {
  a: `<svg viewBox="0 0 240 160" class="axis__art" aria-hidden="true" focusable="false">
      <path d="M20 140H228M30 150V12" stroke="currentColor" stroke-opacity=".4" fill="none"/>
      <path class="d-draw" d="M30 128 C 70 128, 80 30, 120 40 S 170 130, 220 60" stroke="var(--accent)" stroke-width="1.6" fill="none"/>
      <path class="d-draw" d="M78 100 L 170 6" stroke="currentColor" stroke-dasharray="3 5" fill="none"/>
      <circle cx="120" cy="40" r="4" fill="var(--accent)"/>
      <text x="196" y="156" class="v-mono" fill="currentColor" fill-opacity=".6">x</text><text x="36" y="22" class="v-mono" fill="currentColor" fill-opacity=".6">f(x)</text>
    </svg>`,
  b: `<svg viewBox="0 0 240 160" class="axis__art" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" stroke-opacity=".5">
        <rect class="d-draw" x="30" y="112" width="180" height="26"/><rect class="d-draw" x="50" y="76" width="140" height="26"/><rect class="d-draw" x="70" y="40" width="100" height="26"/>
      </g>
      <rect x="90" y="8" width="60" height="22" fill="var(--accent)" fill-opacity=".15" stroke="var(--accent)"/>
      <g class="v-mono" fill="currentColor" fill-opacity=".7"><text x="38" y="129">C · C++</text><text x="58" y="93">Python · JS</text><text x="78" y="57">HTML · CSS</text><text x="100" y="23" fill="var(--accent)" fill-opacity="1">UI</text></g>
    </svg>`,
  c: `<svg viewBox="0 0 240 160" class="axis__art" aria-hidden="true" focusable="false">
      <circle class="d-draw" cx="120" cy="80" r="52" stroke="currentColor" stroke-opacity=".4" fill="none" stroke-dasharray="4 6"/>
      <path class="d-draw" d="M120 28 A52 52 0 0 1 172 80" stroke="var(--accent)" stroke-width="1.6" fill="none"/>
      <path d="M166 70l6 10 8-8" stroke="var(--accent)" stroke-width="1.6" fill="none"/>
      <g fill="#060708" stroke="currentColor"><rect x="108" y="16" width="24" height="24"/><rect x="160" y="68" width="24" height="24"/><rect x="108" y="120" width="24" height="24"/><rect x="56" y="68" width="24" height="24"/></g>
      <circle cx="120" cy="80" r="5" fill="var(--accent)"/>
    </svg>`,
};

const universe = () => `
<section class="universe wrap" data-universe>
  ${sectionHead({ index: '03', label: 'Univers technique', title: 'Formaliser, programmer, <em>automatiser</em>' })}
  <svg class="universe__wire" viewBox="0 0 1000 40" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path data-wire d="M0 20 H1000" stroke="var(--accent)" stroke-width="1" fill="none" vector-effect="non-scaling-stroke"/></svg>
  <div class="universe__grid">
    <article class="axis" data-axis>
      ${axisArt.a}
      <p class="axis__key mono">A</p>
      <h3 class="axis__title">Formaliser</h3>
      <p class="axis__text">Mathématiques et physique, étudiées à l’${site.university}&#8239;: poser un problème, le modéliser, le résoudre.</p>
    </article>
    <article class="axis" data-axis>
      ${axisArt.b}
      <p class="axis__key mono">B</p>
      <h3 class="axis__title">Programmer</h3>
      <p class="axis__text">C, C++, Python, JavaScript, HTML et CSS&#8239;: du code proche de la machine jusqu’à l’interface du navigateur.</p>
    </article>
    <article class="axis" data-axis>
      ${axisArt.c}
      <p class="axis__key mono">C</p>
      <h3 class="axis__title">Automatiser</h3>
      <p class="axis__text">Bots WhatsApp et Telegram, KEWAA, agent IA sur VPS&#8239;: des programmes qui reçoivent, décident et agissent.</p>
    </article>
  </div>
</section>`;

const langs = () => {
  const sorted = [...languages].sort((a, b) => a.year - b.year || a.band - b.band);
  const rows = sorted
    .map(
      (l) => `
      <li class="lang-row" data-reveal>
        <a class="lang-row__link" href="/competences#langage-${l.id}" data-cursor="Fiche">
          <span class="lang-row__year mono">${l.year}</span>
          <span class="lang-row__name">${l.name}</span>
          <span class="lang-row__family mono">${l.familyLabel}</span>
          <span class="lang-row__essence">${l.essence}</span>
          <span class="lang-row__arrow">${icons.arrowUpRight()}</span>
        </a>
      </li>`,
    )
    .join('');
  return `
<section class="langs wrap">
  ${sectionHead({ index: '04', label: 'Langages', title: 'Six langages, <em>du transistor au pixel</em>', link: { href: '/competences', label: 'Compétences & domaines' } })}
  <p class="langs__note mono" data-reveal>Classés par année de création — sans jauge ni pourcentage.</p>
  <ul class="langs__list">${rows}</ul>
</section>`;
};

export default {
  id: 'home',
  path: '/',
  navPath: '/',
  title: `${site.name} — Mathématiques, physique, code & automatisation`,
  description: site.description,
  render: () => hero() + manifesto() + selection() + universe() + langs(),
};
