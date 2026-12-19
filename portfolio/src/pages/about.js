import { site } from '../data/site.js';
import { languages } from '../data/skills.js';
import { interference } from '../components/visuals.js';
import { pageHead } from '../templates/partials.js';
import { socialLinks } from '../templates/layout.js';

const facts = [
  ['Études', 'Licence de mathématiques et physique'],
  ['Université', site.university],
  ['Ville', `${site.city}, ${site.country}`],
  ['Langages', languages.map((l) => l.name).join(', ')],
  ['Contact', `<a href="mailto:${site.email}">${site.email}</a>`],
  ['Réseaux', socialLinks(', ')],
];

export default {
  id: 'about',
  path: '/a-propos',
  navPath: '/a-propos',
  title: `Parcours — ${site.name}`,
  description: `${site.name}, étudiant en licence de mathématiques et physique à l’${site.university}, écrit des bots, des automatisations et un agent IA.`,
  render: () => `
<div class="wrap">
  ${pageHead({ title: 'Parcours', lede: 'Mathématiques et physique à Orléans, et du code à côté.' })}

  <div class="two-col">
    <div class="prose">
      <p data-reveal>Je suis en licence de mathématiques et physique à l’${site.university}.</p>
      <p data-reveal>À côté des cours, j’écris du code. Surtout des programmes qui automatisent des tâches&#8239;: des <a href="/projets/bots-whatsapp">bots WhatsApp</a> avec Baileys, des <a href="/projets/bots-telegram">bots Telegram</a>, et un <a href="/projets/agent-ia">agent IA</a> installé sur un VPS.</p>
      <p data-reveal><a href="/projets/kewaa">KEWAA</a> est une plateforme d’agents IA qui travaillent sur WhatsApp. Elle est en ligne sur <a href="https://kewaa.site">kewaa.site</a>.</p>
      <p data-reveal>Deux projets touchent aux médias&#8239;: <a href="/projets/sillon">Sillon</a>, une plateforme musicale en ligne sur <a href="https://xillon.site">xillon.site</a>, et un projet <a href="/projets/iptv">IPTV</a>.</p>

      <h2 class="h3">En bref</h2>
      <dl class="facts">
        ${facts.map(([k, v]) => `<div data-reveal><dt>${k}</dt><dd>${v}</dd></div>`).join('')}
      </dl>

      <p class="more"><a class="arrow-link" href="/projets">Les projets</a> <a class="arrow-link" href="/competences">Les langages</a></p>
    </div>

    <figure class="margin-fig" data-interference>
      ${interference()}
      <figcaption><span class="fig-n">Fig. 1</span> Deux sources, deux familles de cercles. Leurs croisements dessinent des franges, comme en interférence. La seconde source suit la souris, ou le doigt sur un écran tactile.</figcaption>
    </figure>
  </div>
</div>`,
};
