import { site } from '../data/site.js';
import { projects } from '../data/projects.js';
import { languages } from '../data/skills.js';
import { interference } from '../components/visuals.js';
import { button } from '../templates/layout.js';
import { pageHero, sectionHead } from '../templates/partials.js';

const interestArt = {
  sciences: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><circle cx="24" cy="24" r="4"/><ellipse cx="24" cy="24" rx="20" ry="8"/><ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(60 24 24)"/><ellipse cx="24" cy="24" rx="20" ry="8" transform="rotate(-60 24 24)"/></svg>',
  dev: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M16 14L6 24l10 10M32 14l10 10-10 10M27 9l-6 30"/></svg>',
  auto: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><path d="M38 24a14 14 0 1 1-4.1-9.9"/><path d="M36 8v7h-7"/><rect x="19" y="19" width="10" height="10"/></svg>',
  tech: '<svg viewBox="0 0 48 48" aria-hidden="true" focusable="false"><rect x="12" y="12" width="24" height="24"/><rect x="19" y="19" width="10" height="10"/><path d="M18 12V5M24 12V5M30 12V5M18 43v-7M24 43v-7M30 43v-7M12 18H5M12 24H5M12 30H5M43 18h-7M43 24h-7M43 30h-7"/></svg>',
};

const interests = [
  { id: 'sciences', title: 'Sciences', text: 'Les mathématiques et la physique, cœur de ses études à Orléans&#8239;: le goût de la démonstration et du modèle.' },
  { id: 'dev', title: 'Développement', text: 'Six langages pratiqués, du C au CSS, pour passer de l’idée au programme qui tourne.' },
  { id: 'auto', title: 'Automatisation', text: 'Des bots et des outils qui prennent en charge les tâches à la place de l’humain.' },
  { id: 'tech', title: 'Nouvelles technologies', text: 'L’intelligence artificielle en tête, avec un agent autonome piloté en langage naturel.' },
];

const facts = () => {
  const rows = [
    ['Études', site.studies],
    ['Université', site.university],
    ['Ville', `${site.city}, ${site.country}`],
    ['Langages', languages.map((l) => l.name).join(', ')],
    ['Domaines', 'Bots de messagerie, automatisation, intelligence artificielle, déploiement sur VPS'],
    ['Réalisations', `${projects.length} présentées dans ce portfolio`],
    ['Contact', `<a class="link" href="mailto:${site.email}">${site.email}</a>`],
    ['Réseaux sociaux', 'Aucun — l’e-mail est le seul canal'],
  ];
  return `
<section class="facts wrap">
  ${sectionHead({ index: '§3', label: 'Repères', title: 'En <em>quelques lignes</em>' })}
  <dl class="facts__list">
    ${rows.map(([k, v], i) => `<div class="facts__row" data-reveal><dt class="mono"><span>${String(i + 1).padStart(2, '0')}</span>${k}</dt><dd>${v}</dd></div>`).join('')}
  </dl>
</section>`;
};

const body = () => `
${pageHero({
  index: '01',
  label: 'À propos',
  title: 'Entre <em>sciences</em><br>et systèmes',
  lede: `${site.name} étudie les mathématiques et la physique à l’${site.university}. En parallèle, il développe des bots, des outils d’automatisation et un agent IA autonome.`,
})}

<section class="about wrap">
  <figure class="about__figure" data-interference>
    ${interference()}
    <figcaption class="mono">Fig. 1 — Interférence de deux sources. Deux ondes superposées produisent une figure nouvelle&#8239;: une image possible d’un profil à double culture. Déplacez le curseur pour déplacer la seconde source.</figcaption>
  </figure>
  <div class="about__text">
    <p class="label mono" data-reveal><span>§1</span> — Profil</p>
    <p class="about__lead" data-split>Un profil polyvalent, à la croisée des sciences, du développement informatique, de l’automatisation et des nouvelles technologies.</p>
    <div class="about__cols">
      <p data-reveal>À l’${site.university}, Exaucé étudie les mathématiques et la physique&#8239;: deux disciplines qui apprennent à formaliser un problème, à construire un modèle et à le confronter au réel.</p>
      <p data-reveal>Ses réalisations prolongent cette démarche du côté du code&#8239;: Sillon, un projet de plateforme musicale numérique&#8239;; un projet IPTV&#8239;; KEWAA, consacré à l’automatisation et aux bots WhatsApp&#8239;; plusieurs bots WhatsApp développés avec Baileys&#8239;; des bots Telegram&#8239;; et un agent IA autonome déployé sur VPS.</p>
    </div>
  </div>
</section>

<section class="interests wrap">
  ${sectionHead({ index: '§2', label: 'Centres d’intérêt', title: 'Quatre <em>terrains de jeu</em>' })}
  <ol class="interests__list">
    ${interests
      .map(
        (it, i) => `<li class="interest" data-reveal>
        <span class="interest__num mono">0${i + 1}</span>
        <span class="interest__icon">${interestArt[it.id]}</span>
        <h3 class="interest__title">${it.title}</h3>
        <p class="interest__text">${it.text}</p>
      </li>`,
      )
      .join('')}
  </ol>
</section>

${facts()}

<section class="next-step wrap">
  <p class="next-step__text" data-split>La suite se lit dans les réalisations.</p>
  <div class="next-step__actions" data-reveal>
    ${button({ href: '/projets', label: 'Voir les projets' })}
    ${button({ href: '/competences', label: 'Compétences', variant: 'ghost' })}
  </div>
</section>`;

export default {
  id: 'about',
  path: '/a-propos',
  navPath: '/a-propos',
  title: `À propos — ${site.name}`,
  description: `${site.name}, étudiant en mathématiques et physique à l’${site.university} : un profil entre sciences, développement, automatisation et intelligence artificielle.`,
  render: body,
};

