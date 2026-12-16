/**
 * timeline.js — "Parcours": languages, technologies linked to projects,
 * and what each project taught me. Rendered from data/skills.js and
 * data/experience.js.
 */
import { languages, stacks } from '../data/skills.js';
import { lessons } from '../data/experience.js';
import { projects } from '../data/projects.js';
import { $, esc } from './utilities.js';
import { projectUrl, projectName } from './components.js';

const ref = (slug) => {
  const p = projects.find((x) => x.slug === slug);
  if (!p) return '';
  return p.detail ? `<a class="link" href="${projectUrl(slug)}">${esc(p.name)}</a>` : `<span>${esc(p.name)}</span>`;
};

export async function init() {
  const lang = $('[data-languages]');
  if (lang) {
    lang.innerHTML = languages
      .map(
        (l, i) => `
        <div class="lang" data-reveal style="--i:${i}">
          <h3 class="t-label">${esc(l.group)}</h3>
          <p class="lang__names">${l.names.map((n) => `<span>${esc(n)}</span>`).join('')}</p>
          <p class="t-muted">${esc(l.use)}</p>
        </div>`
      )
      .join('');
  }

  const table = $('[data-stacks]');
  if (table) {
    table.innerHTML = stacks
      .map(
        (group) => `
        <div class="stack-group" data-reveal>
          <h3 class="stack-group__label">${esc(group.label)}</h3>
          <dl class="stack-group__items">
            ${group.items.map((item) => `<div><dt>${esc(item.name)}</dt><dd>${item.refs.map(ref).join(', ')}</dd></div>`).join('')}
          </dl>
        </div>`
      )
      .join('');
  }

  const list = $('[data-lessons]');
  if (list) {
    list.innerHTML = lessons
      .map(
        (l) => `
        <li class="lesson" data-reveal>
          <div class="lesson__head">
            <p class="t-label"><a class="link link--quiet" href="${projectUrl(l.project)}">${esc(projectName(l.project))}</a>${l.period ? ` · ${esc(l.period)}` : ''}</p>
            <h3>${esc(l.title)}</h3>
          </div>
          <ul class="lesson__list" role="list">${l.learned.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        </li>`
      )
      .join('');
  }
}
