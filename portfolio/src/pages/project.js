import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { projectFigure, exLabel } from '../templates/partials.js';

/* ——— Démonstrations propres à chaque projet ———
   Schémas de principe ou expériences sur le domaine, présentés comme tels. */

const showcases = {
  /** Agent IA : séquence d’exemple, instruction puis actions. */
  terminal: () => `
<section class="show" aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Exemple</h2>
  <p class="show__intro">Une instruction en entrée, des opérations en sortie. Séquence écrite pour cette page, pas une vraie session de l’agent.</p>
  <ol class="term" data-terminal>
    <li class="term__line term__line--in"><span class="term__who">instruction</span><span class="term__txt">Range les fichiers du dossier « téléchargements » par type.</span></li>
    <li class="term__line"><span class="term__who">analyse</span><span class="term__txt">Classer des fichiers selon leur extension.</span></li>
    <li class="term__line"><span class="term__who">commande</span><span class="term__txt">ls ~/telechargements</span></li>
    <li class="term__line"><span class="term__who">fichiers</span><span class="term__txt">Création de images/, documents/, archives/</span></li>
    <li class="term__line"><span class="term__who">commande</span><span class="term__txt">mv *.pdf documents/ &amp;&amp; mv *.zip archives/</span></li>
    <li class="term__line term__line--ok"><span class="term__who">fin</span><span class="term__txt">Tâche terminée, compte rendu envoyé.</span></li>
  </ol>
</section>`,

  /** Sillon : spirale modulée par une onde, réglable. */
  groove: () => `
<section class="show" data-groove aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Expérience</h2>
  <p class="show__intro">Enroulez une onde autour d’un centre&#8239;: elle devient un sillon. Faites varier le signal.</p>
  <div class="groove">
    <svg class="groove__svg" viewBox="0 0 400 400" role="img" aria-label="Spirale modulée par une onde sinusoïdale réglable" focusable="false">
      <circle cx="200" cy="200" r="170" class="g-guide"/>
      <circle cx="200" cy="200" r="60" class="g-guide"/>
      <path data-groove-path class="g-path"/>
      <circle cx="200" cy="200" r="3.5" class="g-center"/>
    </svg>
    <div class="groove__controls">
      <label class="range"><span class="range__label">Fréquence <output data-groove-out="freq">24</output></span>
        <input type="range" min="4" max="96" step="1" value="24" data-groove-input="freq"></label>
      <label class="range"><span class="range__label">Amplitude <output data-groove-out="amp">6</output></span>
        <input type="range" min="0" max="16" step="0.5" value="6" data-groove-input="amp"></label>
      <label class="range"><span class="range__label">Spires <output data-groove-out="turns">7</output></span>
        <input type="range" min="1" max="14" step="1" value="7" data-groove-input="turns"></label>
      <p class="note">Fréquence en oscillations par tour, amplitude en unités du dessin.</p>
    </div>
  </div>
</section>`,

  /** KEWAA : principe général d’un agent sur une messagerie. */
  flow: () => `
<section class="show" aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Schéma</h2>
  <p class="show__intro">Le principe général d’un agent qui travaille sur une messagerie. Ce n’est pas l’architecture de KEWAA.</p>
  <ol class="steps" data-steps>
    <li><span class="steps__n">1.</span> <strong>Un message arrive</strong> sur WhatsApp.</li>
    <li><span class="steps__n">2.</span> <strong>L’agent le lit</strong> et repère la demande.</li>
    <li><span class="steps__n">3.</span> <strong>Il décide</strong> de la suite.</li>
    <li><span class="steps__n">4.</span> <strong>Il répond</strong> ou exécute une tâche.</li>
  </ol>
</section>`,

  /** Bots WhatsApp : liaison générale d’un bot Baileys. */
  stream: () => `
<section class="show" aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Schéma</h2>
  <p class="show__intro">Comment un bot écrit avec Baileys est relié à WhatsApp.</p>
  <ol class="chain" data-steps>
    <li><strong>Programme Node.js</strong><span>logique du bot, Baileys</span></li>
    <li class="chain__arrow" aria-hidden="true"><span>WebSocket</span></li>
    <li><strong>Serveurs WhatsApp</strong><span>protocole de WhatsApp Web</span></li>
    <li class="chain__arrow" aria-hidden="true"><span>appareil lié</span></li>
    <li><strong>Conversations</strong><span>messages reçus, réponses</span></li>
  </ol>
</section>`,

  /** Bots Telegram : cycle général de la Bot API. */
  orbit: () => `
<section class="show" aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Schéma</h2>
  <p class="show__intro">Le cycle d’un bot Telegram, tel que la plateforme le définit. Il vaut pour tout bot, pas seulement les miens.</p>
  <div class="cycle">
    <svg class="cycle__svg" viewBox="0 0 220 220" aria-hidden="true" focusable="false">
      <circle cx="110" cy="110" r="80" class="c-ring"/>
      <path class="c-arrow" data-draw d="M110 30 A80 80 0 0 1 190 110"/>
      <path class="c-arrow" data-draw d="M190 110 A80 80 0 0 1 110 190"/>
      <path class="c-arrow" data-draw d="M110 190 A80 80 0 0 1 30 110"/>
      <path class="c-arrow" data-draw d="M30 110 A80 80 0 0 1 110 30"/>
      <text x="110" y="34" class="c-n" text-anchor="middle" dy="-8">1</text>
      <text x="194" y="114" class="c-n" dx="8">2</text>
      <text x="110" y="190" class="c-n" text-anchor="middle" dy="20">3</text>
      <text x="26" y="114" class="c-n" text-anchor="end" dx="-8">4</text>
    </svg>
    <ol class="steps">
      <li><span class="steps__n">1.</span> Quelqu’un envoie un message ou une commande «&#8239;/&#8239;».</li>
      <li><span class="steps__n">2.</span> Telegram transmet la mise à jour au bot.</li>
      <li><span class="steps__n">3.</span> Le programme traite la demande.</li>
      <li><span class="steps__n">4.</span> Il répond par une requête HTTP à la Bot API.</li>
    </ol>
  </div>
</section>`,

  /** IPTV : chaîne générale d’une diffusion sur IP. */
  signal: () => `
<section class="show" aria-labelledby="t-show">
  <h2 class="h3" id="t-show">Schéma</h2>
  <p class="show__intro">La chaîne d’une diffusion IPTV en général, de la source à l’écran.</p>
  <ol class="pipe">
    <li>Source vidéo</li><li>Encodage</li><li>Paquets IP</li><li>Réseau</li><li>Décodage</li><li>Écran</li>
  </ol>
</section>`,
};

function render(p) {
  const i = projects.indexOf(p);
  const next = projects[(i + 1) % projects.length];
  const prev = projects[(i - 1 + projects.length) % projects.length];
  const sheet = p.sheet.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  return `
<article class="wrap project" data-project="${p.slug}">
  <nav class="crumbs" aria-label="Fil d’Ariane"><a href="/projets">Projets</a> <span aria-hidden="true">/</span> <span aria-current="page">${exLabel(p)}</span></nav>
  <header class="page-head">
    <p class="page-head__label">${exLabel(p)} · ${p.kicker}</p>
    <h1 class="page-head__title" data-ink>${p.title}</h1>
    <p class="page-head__lede">${p.summary}</p>
    ${p.url ? `<p class="visit"><a class="arrow-link" href="${p.url}">Voir le site&#8239;: ${p.url.replace(/^https?:\/\//, '')}</a></p>` : ''}
  </header>

  <div class="two-col">
    <div class="prose">
      ${p.objective ? `<p data-reveal><strong class="runin">Énoncé.</strong> ${p.objective}</p>` : ''}
      ${p.description.map((d) => `<p data-reveal>${d}</p>`).join('')}
      ${p.facts?.length ? `<h2 class="h3">Ce qu’il fait</h2><ul class="dash-list">${p.facts.map((f) => `<li data-reveal>${f}</li>`).join('')}</ul>` : ''}
      ${showcases[p.layout]()}
    </div>

    <aside class="margin-notes" aria-label="Notes">
      <figure class="margin-fig">
        ${projectFigure(p)}
        <figcaption><span class="fig-n">Fig.</span> Dessin réalisé pour ce portfolio, pas une capture du projet.</figcaption>
      </figure>
      <dl class="facts facts--small">${sheet}</dl>
      <div class="rappel">
        <p class="rappel__label">Rappel</p>
        <p class="rappel__title">${p.reference.title}</p>
        <p>${p.reference.text}</p>
      </div>
    </aside>
  </div>

  <nav class="pager" aria-label="Autres projets">
    <a class="pager__prev" href="/projets/${prev.slug}"><span class="pager__k">← ${exLabel(prev)}</span><span class="pager__t">${prev.title}</span></a>
    <a class="pager__next" href="/projets/${next.slug}"><span class="pager__k">${exLabel(next)} →</span><span class="pager__t">${next.title}</span></a>
  </nav>
</article>`;
}

export const projectPages = projects.map((p) => ({
  id: 'project',
  path: `/projets/${p.slug}`,
  navPath: '/projets',
  title: `${p.title} — ${site.name}`,
  description: `${p.title} : ${p.summary}`,
  ogImage: `/assets/img/og/og-${p.slug}.jpg`,
  ogAlt: `${p.title} — ${site.name}`,
  ogType: 'article',
  project: p,
  render: () => render(p),
}));
