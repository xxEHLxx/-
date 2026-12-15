/**
 * Signalement d'un contenu. Le traitement est automatique ; un signalement seul
 * ne retire jamais un contenu.
 */
import { h } from '/assets/js/dom.js';
import { post } from '/assets/js/api.js';
import { modal, toast, formError, busy } from '/assets/js/ui.js';

const REASONS = [
  ['spam', 'Spam ou contenu trompeur'],
  ['scam', 'Arnaque ou hameçonnage'],
  ['hate', 'Discours haineux'],
  ['harassment', 'Harcèlement ou intimidation'],
  ['violence', 'Violence ou menace'],
  ['sexual', 'Contenu sexuel'],
  ['child_safety', 'Mise en danger de mineurs'],
  ['dangerous', 'Actes dangereux ou illégaux'],
  ['self_harm', 'Suicide ou automutilation'],
  ['impersonation', 'Usurpation d’identité'],
  ['copyright', 'Atteinte aux droits d’auteur'],
  ['misinformation', 'Désinformation dangereuse'],
  ['other', 'Autre'],
];
const LABEL = { video: 'cette vidéo', comment: 'ce commentaire', channel: 'cette chaîne', profile: 'ce profil' };

export function reportDialog(targetType, targetId) {
  modal({
    title: `Signaler ${LABEL[targetType]}`,
    content: (m) => {
      const err = formError();
      const details = h('textarea.textarea', { maxlength: 2000, placeholder: 'Précisions utiles (facultatif) : moment de la vidéo, contexte…', 'aria-label': 'Précisions' });
      const radios = h('div.radio-cards', { role: 'radiogroup', 'aria-label': 'Motif' }, REASONS.map(([v, l], i) =>
        h('label.radio-card', h('input', { type: 'radio', name: 'reason', value: v, checked: i === 0 }), h('div', h('strong', l)))));
      const submit = h('button.btn.btn-primary', { type: 'submit' }, 'Envoyer le signalement');
      return h('form', {
        onsubmit: (e) => {
          e.preventDefault();
          busy(submit, async () => {
            try {
              const reason = radios.querySelector('input:checked').value;
              const res = await post('/api/reports', { target_type: targetType, target_id: targetId, reason, details: details.value });
              m.close();
              toast(res.message);
            } catch (e2) { err.show(e2.message); }
          });
        },
      }, err.el,
      h('p.small.muted', 'Les signalements sont analysés automatiquement, de façon confidentielle. Un signalement ne suffit jamais, à lui seul, à retirer un contenu : la décision repose sur l’analyse du contenu lui-même.'),
      radios, h('div.field', { style: { marginTop: '12px' } }, details),
      h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => m.close() }, 'Annuler'), submit));
    },
  });
}
