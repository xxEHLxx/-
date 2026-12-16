import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { icons } from '../components/icons.js';
import { projectVisual } from '../components/visuals.js';
import { visualFrame } from '../templates/partials.js';

const num = (i) => String(i + 1).padStart(2, '0');

/* ——— Démonstrations propres à chaque projet ———
   Ce sont des schémas de principe ou des expériences interactives sur le domaine,
   explicitement présentés comme tels. */

const showcases = {
  /** Agent IA : séquence illustrative instruction → actions. */
  terminal: () => `
<section class="p-show p-show--terminal" data-reveal>
  <h2 class="p-h mono">Principe</h2>
  <p class="p-show__intro">Une phrase en entrée, des opérations en sortie. La séquence ci-dessous illustre ce principe&#8239;: elle a été écrite pour cette page et ne reproduit pas une session réelle de l’agent.</p>
  <div class="term" data-terminal>
    <div class="term__bar mono"><span class="term__dots" aria-hidden="true"><i></i><i></i><i></i></span><span>agent — vps</span><span>illustration</span></div>
    <ol class="term__body mono" data-term-lines>
      <li class="term__line term__line--in"><span class="term__who">instruction</span><span class="term__txt">Range les fichiers du dossier « téléchargements » par type.</span></li>
      <li class="term__line"><span class="term__who">analyse</span><span class="term__txt">Objectif&#8239;: classer des fichiers selon leur extension.</span></li>
      <li class="term__line"><span class="term__who">commande</span><span class="term__txt">ls ~/telechargements</span></li>
      <li class="term__line"><span class="term__who">fichiers</span><span class="term__txt">Création des dossiers images/, documents/, archives/</span></li>
      <li class="term__line"><span class="term__who">commande</span><span class="term__txt">mv *.pdf documents/ &amp;&amp; mv *.zip archives/</span></li>
      <li class="term__line term__line--ok"><span class="term__who">terminé</span><span class="term__txt">Tâche accomplie — compte rendu renvoyé à l’utilisateur.</span></li>
    </ol>
  </div>
  <p class="p-show__note mono">Séquence fictive à visée explicative — les capacités illustrées (commandes, fichiers, automatisation) sont celles de l’agent.</p>
</section>`,

  /** Sillon : expérience interactive sur la modulation d'un sillon. */
  groove: () => `
<section class="p-show p-show--groove" data-reveal data-groove>
  <h2 class="p-h mono">Expérience</h2>
  <p class="p-show__intro">Une onde, enroulée autour d’un centre, devient un sillon. Faites varier la fréquence et l’amplitude du signal pour voir la trace se transformer.</p>
  <div class="groove">
    <svg class="groove__svg" viewBox="0 0 400 400" role="img" aria-label="Sillon circulaire modulé par une onde sinusoïdale réglable" focusable="false">
      <circle cx="200" cy="200" r="170" fill="none" stroke="currentColor" stroke-opacity=".12"/>
      <circle cx="200" cy="200" r="60" fill="none" stroke="currentColor" stroke-opacity=".12"/>
      <path data-groove-path fill="none" stroke="var(--p)" stroke-width="1.4"/>
      <circle cx="200" cy="200" r="4" fill="var(--p)"/>
    </svg>
    <div class="groove__controls">
      <label class="range"><span class="range__label mono">Fréquence <output data-groove-out="freq">24</output></span>
        <input type="range" min="4" max="96" step="1" value="24" data-groove-input="freq"></label>
      <label class="range"><span class="range__label mono">Amplitude <output data-groove-out="amp">6</output></span>
        <input type="range" min="0" max="16" step="0.5" value="6" data-groove-input="amp"></label>
      <label class="range"><span class="range__label mono">Spires <output data-groove-out="turns">7</output></span>
        <input type="range" min="1" max="14" step="1" value="7" data-groove-input="turns"></label>
      <p class="p-show__note mono">Grandeurs sans dimension&#8239;: fréquence en oscillations par tour, amplitude en unités du dessin.</p>
    </div>
  </div>
</section>`,

  /** KEWAA : schéma de principe d'un flux d'automatisation. */
  flow: () => `
<section class="p-show p-show--flow" data-reveal>
  <h2 class="p-h mono">Schéma de principe</h2>
  <p class="p-show__intro">Toute automatisation suit une même grammaire&#8239;: un événement, une décision, une action. Ce schéma générique décrit cette logique&#8239;; il ne détaille pas l’architecture interne de KEWAA.</p>
  <ol class="flow" data-flow>
    <li class="flow__step"><span class="flow__k mono">01</span><h3>Événement</h3><p>Un message arrive sur WhatsApp.</p></li>
    <li class="flow__step"><span class="flow__k mono">02</span><h3>Interprétation</h3><p>Le bot lit le contenu et identifie la demande.</p></li>
    <li class="flow__step"><span class="flow__k mono">03</span><h3>Décision</h3><p>Une logique définie à l’avance choisit la suite.</p></li>
    <li class="flow__step"><span class="flow__k mono">04</span><h3>Action</h3><p>Réponse ou tâche exécutée automatiquement.</p></li>
  </ol>
</section>`,

  /** Bots WhatsApp : fonctionnement général de Baileys. */
  stream: () => `
<section class="p-show p-show--stream" data-reveal>
  <h2 class="p-h mono">Schéma de principe</h2>
  <p class="p-show__intro">Le fonctionnement général d’un bot construit avec Baileys&#8239;: le programme se comporte comme un appareil lié au compte WhatsApp.</p>
  <div class="chain" data-chain>
    <div class="chain__node"><span class="mono">01</span><strong>Programme Node.js</strong><small>Logique du bot, bibliothèque Baileys</small></div>
    <div class="chain__link" aria-hidden="true"><span class="mono">WebSocket</span></div>
    <div class="chain__node"><span class="mono">02</span><strong>Serveurs WhatsApp</strong><small>Protocole de WhatsApp Web</small></div>
    <div class="chain__link" aria-hidden="true"><span class="mono">multi-appareil</span></div>
    <div class="chain__node"><span class="mono">03</span><strong>Conversations</strong><small>Messages reçus, réponses envoyées</small></div>
  </div>
</section>`,

  /** Bots Telegram : cycle général de la Bot API. */
  orbit: () => `
<section class="p-show p-show--orbit" data-reveal>
  <h2 class="p-h mono">Schéma de principe</h2>
  <p class="p-show__intro">Le cycle général d’un bot Telegram, tel que le définit la plateforme. Il décrit le cadre commun à tout bot, pas l’implémentation de ceux d’Exaucé.</p>
  <div class="cycle" data-cycle>
    <svg class="cycle__ring" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <circle cx="200" cy="200" r="150" fill="none" stroke="currentColor" stroke-opacity=".18"/>
      <circle class="cycle__arc" cx="200" cy="200" r="150" fill="none" stroke="var(--p)" stroke-width="1.6" stroke-dasharray="120 822" transform="rotate(-90 200 200)"/>
    </svg>
    <ol class="cycle__steps">
      <li style="--a:0"><span class="mono">01</span>Un utilisateur envoie un message ou une commande «&#8239;/&#8239;»</li>
      <li style="--a:1"><span class="mono">02</span>Telegram transmet la mise à jour au bot</li>
      <li style="--a:2"><span class="mono">03</span>Le programme du bot traite la demande</li>
      <li style="--a:3"><span class="mono">04</span>Il répond par une requête HTTP à la Bot API</li>
    </ol>
  </div>
</section>`,

  /** IPTV : chaîne générale de diffusion sur IP. */
  signal: () => `
<section class="p-show p-show--signal" data-reveal>
  <h2 class="p-h mono">Repère visuel</h2>
  <p class="p-show__intro">La chaîne générale d’une diffusion IPTV, de la source à l’écran. Un schéma de culture générale, sans lien avec des fonctionnalités particulières du projet.</p>
  <ol class="pipe" data-pipe>
    <li><span class="mono">01</span>Source vidéo</li>
    <li><span class="mono">02</span>Encodage</li>
    <li><span class="mono">03</span>Paquets IP</li>
    <li><span class="mono">04</span>Réseau</li>
    <li><span class="mono">05</span>Décodage</li>
    <li><span class="mono">06</span>Écran</li>
  </ol>
  <div class="pipe__packets" aria-hidden="true">${Array.from({ length: 18 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
</section>`,
};

function render(p) {
  const i = projects.indexOf(p);
  const next = projects[(i + 1) % projects.length];
  const prev = projects[(i - 1 + projects.length) % projects.length];
  const sheet = p.sheet.map(([k, v]) => `<div><dt class="mono">${k}</dt><dd>${v}</dd></div>`).join('');
  const stack = p.stack?.length
    ? `<div class="p-sheet__stack"><p class="mono">Technologies confirmées</p><ul>${p.stack.map((s) => `<li class="tag mono">${s}</li>`).join('')}</ul></div>`
    : '';
  const facts = p.facts?.length
    ? `<section class="p-sec" data-reveal><h2 class="p-h mono">Aspects connus</h2><ul class="p-facts">${p.facts
        .map((f, k) => `<li><span class="mono">${String(k + 1).padStart(2, '0')} — ${f.label}</span><strong>${f.text}</strong></li>`)
        .join('')}</ul></section>`
    : '';
  return `
<article class="project project--${p.layout}" data-project="${p.slug}">
  <header class="p-hero wrap">
    <nav class="p-hero__crumbs mono" aria-label="Fil d’Ariane" data-hero-item>
      <a class="link" href="/projets">Projets</a><span aria-hidden="true">/</span><span aria-current="page">${p.title}</span>
    </nav>
    <p class="p-hero__num mono" data-hero-item>${num(i)} <span>/ ${num(projects.length - 1)}</span></p>
    <h1 class="p-hero__title" data-split-lines>${p.title}</h1>
    <div class="p-hero__foot">
      <p class="p-hero__kicker mono" data-hero-item>${p.kicker}</p>
      <p class="p-hero__summary" data-hero-item>${p.summary}</p>
    </div>
  </header>

  <figure class="p-visual wrap" data-p-visual>
    <div class="p-visual__frame" data-parallax-frame>
      <div class="pv-frame pv-frame--hero"><div class="pv-frame__inner">${projectVisual(p.visual)}</div></div>
    </div>
    <figcaption class="p-visual__cap mono">Visuel conceptuel — composition originale réalisée pour ce portfolio, non une capture du projet.</figcaption>
  </figure>

  <div class="p-body wrap">
    <aside class="p-sheet" aria-labelledby="fiche-${p.slug}">
      <div class="p-sheet__inner" data-reveal>
        <h2 class="p-sheet__title mono" id="fiche-${p.slug}">Fiche</h2>
        <dl class="p-sheet__list">${sheet}</dl>
        ${stack}
        <p class="p-sheet__note">Fiche limitée aux informations confirmées.</p>
      </div>
    </aside>
    <div class="p-content">
      ${p.objective ? `<section class="p-sec" data-reveal><h2 class="p-h mono">Objectif</h2><p class="p-objective">${p.objective}</p></section>` : ''}
      <section class="p-sec" data-reveal><h2 class="p-h mono">Présentation</h2>${p.description.map((d) => `<p class="p-text">${d}</p>`).join('')}</section>
      ${facts}
      ${showcases[p.layout]()}
      <aside class="p-ref" data-reveal aria-label="Repère">
        <p class="p-ref__label mono">Repère</p>
        <h2 class="p-ref__title">${p.reference.title}</h2>
        <p class="p-ref__text">${p.reference.text}</p>
      </aside>
    </div>
  </div>

  <nav class="p-nav wrap" aria-label="Navigation entre projets">
    <a class="p-nav__prev link-arrow link-arrow--back" href="/projets/${prev.slug}">${icons.arrowLeft()}<span><small class="mono">Précédent</small>${prev.title}</span></a>
    <a class="p-nav__all link" href="/projets">Tous les projets</a>
    <a class="p-nav__next" href="/projets/${next.slug}" style="--p:${next.hue}" data-cursor="Suivant">
      <span class="p-nav__label mono">Projet suivant — ${num(projects.indexOf(next))}</span>
      <span class="p-nav__title">${next.title}</span>
      ${visualFrame(next, { badge: false, cls: 'p-nav__visual' })}
    </a>
  </nav>
</article>`;
}

export const projectPages = projects.map((p) => ({
  id: 'project',
  path: `/projets/${p.slug}`,
  navPath: '/projets',
  title: `${p.title} — Projet — ${site.name}`,
  description: `${p.title} : ${p.summary}`,
  style: `--p:${p.hue}`,
  ogImage: `/assets/img/og/og-${p.slug}.png`,
  ogAlt: `${p.title} — visuel conceptuel`,
  ogType: 'article',
  project: p,
  render: () => render(p),
}));
