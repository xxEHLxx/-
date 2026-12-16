import { site } from '../data/site.js';
import { projects, categories } from '../data/projects.js';
import { pageHead, projectFigure, exLabel } from '../templates/partials.js';

const catLabel = (p) => p.tags.map((t) => categories.find((c) => c.id === t).label).join(' · ');

export default {
  id: 'projects',
  path: '/projets',
  navPath: '/projets',
  title: `Projets — ${site.name}`,
  description: `Les projets d’${site.name} : agent IA autonome, Sillon, KEWAA, bots WhatsApp et Telegram, IPTV.`,
  render: () => `
<div class="wrap">
  ${pageHead({ title: 'Projets', lede: 'Six projets, présentés comme des exercices. Chacun a sa page, avec ce qui est confirmé et rien de plus.' })}
  <ol class="ex-list">
    ${projects
      .map(
        (p) => `<li data-reveal>
      <a class="ex-row" href="/projets/${p.slug}">
        <span class="ex-row__n">${exLabel(p)}</span>
        <span class="ex-row__body">
          <span class="ex-row__title">${p.title}</span>
          <span class="ex-row__text">${p.summary}</span>
          <span class="ex-row__cat">${catLabel(p)}${p.url ? ` · en ligne sur ${p.url.replace(/^https?:\/\//, '')}` : ''}</span>
        </span>
        ${projectFigure(p, 'ex-row__fig')}
      </a>
    </li>`,
      )
      .join('')}
  </ol>
</div>`,
};
