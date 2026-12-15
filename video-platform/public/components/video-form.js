/**
 * Formulaire des informations d'une vidéo (envoi et studio) : titre, description, tags,
 * catégorie, langue, visibilité, commentaires. Enregistre via PATCH /api/videos/:id.
 */
import { h, icon } from '/assets/js/dom.js';
import { patch } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { busy, toast, toastError, formError } from '/assets/js/ui.js';

export const LANGUAGES = [
  ['', 'Non précisée'], ['fr', 'Français'], ['en', 'Anglais'], ['es', 'Espagnol'], ['de', 'Allemand'], ['it', 'Italien'], ['pt', 'Portugais'],
  ['nl', 'Néerlandais'], ['ar', 'Arabe'], ['zh', 'Chinois'], ['ja', 'Japonais'], ['ko', 'Coréen'], ['ru', 'Russe'], ['tr', 'Turc'], ['pl', 'Polonais'],
  ['hi', 'Hindi'], ['sw', 'Swahili'], ['wo', 'Wolof'], ['br', 'Breton'], ['oc', 'Occitan'], ['eu', 'Basque'], ['ca', 'Catalan'],
];

export const VISIBILITY = [
  ['public', 'globe', 'Publique', 'Visible par tous, dans la recherche, les recommandations et sur votre chaîne.'],
  ['unlisted', 'link', 'Non répertoriée', 'Seules les personnes qui ont le lien peuvent la regarder.'],
  ['private', 'lock', 'Privée', 'Vous seul, et les personnes que vous invitez depuis le studio.'],
];

/**
 * @param {object} video { id, title, description, tags, categoryId, language, visibility, allowComments, publicationStatus }
 * @param {object} [o]  { submitLabel, showPublish, onSaved(result, values) }
 */
export function videoForm(video, { submitLabel = 'Enregistrer', showPublish = false, onSaved } = {}) {
  const err = formError();
  const title = h('input.input', { id: `title-${video.id}`, maxlength: 120, required: true, value: video.title || '' });
  const titleCount = h('span.counter.tiny.faint', `${(video.title || '').length} / 120`);
  title.addEventListener('input', () => { titleCount.textContent = `${title.value.length} / 120`; });
  const description = h('textarea.textarea', { id: `desc-${video.id}`, rows: 6, maxlength: 8000, placeholder: 'Présentez votre vidéo. Les horodatages (ex. 1:23) deviennent des liens vers ce moment.' }, video.description || '');
  const tags = h('input.input', { id: `tags-${video.id}`, value: (video.tags || []).join(', '), placeholder: 'ex. randonnée, alpes, bivouac' });
  const category = h('select.select', { id: `cat-${video.id}` },
    h('option', { value: '' }, 'Aucune'),
    (state.config.categories || []).map((c) => h('option', { value: String(c.id), selected: c.id === video.categoryId }, c.name)));
  const language = h('select.select', { id: `lang-${video.id}` }, LANGUAGES.map(([k, l]) => h('option', { value: k, selected: k === (video.language || '') }, l)));
  const allowComments = h('input', { type: 'checkbox', checked: video.allowComments !== false });
  const visName = `vis-${video.id}`;
  const visCards = h('div.radio-cards', { role: 'radiogroup', 'aria-label': 'Visibilité' },
    VISIBILITY.map(([k, ic, label, desc]) => h('label.radio-card',
      h('input', { type: 'radio', name: visName, value: k, checked: (video.visibility || 'public') === k }),
      h('div', h('strong', icon(ic, 'i-sm'), ` ${label}`), h('span', desc)))));
  const save = h('button.btn.btn-primary', { type: 'submit' }, submitLabel);
  const publishBtn = showPublish ? h('button.btn.btn-gradient', { type: 'button' }, icon('cloud-up', 'i-sm'), 'Publier') : null;

  const values = () => ({
    title: title.value.trim(), description: description.value, tags: tags.value,
    category_id: category.value ? Number(category.value) : null, language: language.value || null,
    visibility: visCards.querySelector('input:checked')?.value || 'public', allow_comments: allowComments.checked,
  });
  async function submit(extra = {}) {
    err.hide();
    const v = values();
    if (!v.title) { err.show('Le titre est obligatoire.'); title.focus(); return null; }
    try {
      const r = await patch(`/api/videos/${video.id}`, { ...v, ...extra });
      Object.assign(video, { title: v.title, description: v.description, visibility: v.visibility, categoryId: v.category_id, language: v.language, allowComments: v.allow_comments, publicationStatus: r.publicationStatus });
      onSaved?.(r, v);
      return r;
    } catch (e) { err.show(e.message); return null; }
  }

  const form = h('form.upload-form', { novalidate: true },
    h('div',
      err.el,
      h('div.field', h('label', { for: title.id }, 'Titre ', h('span.faint', '(obligatoire)')), title, titleCount),
      h('div.field', h('label', { for: description.id }, 'Description'), description),
      h('div.field', h('label', { for: tags.id }, 'Tags'), tags, h('span.hint', 'Séparés par des virgules, 15 au maximum. Ils aident la recherche.')),
      h('div.row-wrap', { style: { gap: '16px' } },
        h('div.field.grow', h('label', { for: category.id }, 'Catégorie'), category),
        h('div.field.grow', h('label', { for: language.id }, 'Langue'), language)),
      h('label.switch', { style: { margin: '4px 0 8px' } }, allowComments, h('span', 'Autoriser les commentaires'))),
    h('div',
      h('div.field', h('div.label', 'Visibilité'), visCards),
      h('div.form-actions', { style: { justifyContent: 'flex-start', flexWrap: 'wrap' } }, save, publishBtn)));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    busy(save, async () => { if (await submit()) toast('Modifications enregistrées.'); });
  });
  publishBtn?.addEventListener('click', () => busy(publishBtn, async () => {
    const r = await submit({ publish: true });
    if (!r) return;
    const msg = {
      published: 'Vidéo publiée !',
      pending: 'Publication programmée : elle aura lieu automatiquement dès la fin du traitement et des vérifications.',
      draft: 'Publication demandée : elle aura lieu automatiquement dès la fin du traitement.',
      blocked: 'Publication impossible : cette vidéo a été bloquée par la modération automatique. Consultez « Modération et recours ».',
    }[r.publicationStatus] || 'Publication demandée.';
    toast(msg, { error: r.publicationStatus === 'blocked', duration: 7000 });
  }).catch(toastError));
  form.submitValues = submit;
  return form;
}
