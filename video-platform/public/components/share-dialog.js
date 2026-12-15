/**
 * Partage : lien direct (avec horodatage facultatif), partage natif du système, envoi par e-mail.
 */
import { h, icon, fmtDuration, copyText } from '/assets/js/dom.js';
import { modal, toast } from '/assets/js/ui.js';

export function shareDialog({ url, title, currentTime }) {
  modal({
    title: 'Partager',
    content: () => {
      const input = h('input.input', { value: url, readonly: true, 'aria-label': 'Lien à partager', onfocus: (e) => e.target.select() });
      let withTime = false;
      const update = () => { input.value = withTime && currentTime ? `${url}?t=${Math.floor(currentTime)}` : url; };
      const timeToggle = currentTime && currentTime > 1
        ? h('label.check', h('input', { type: 'checkbox', onchange: (e) => { withTime = e.target.checked; update(); } }), `Commencer à ${fmtDuration(currentTime)}`)
        : null;
      const native = navigator.share
        ? h('button.btn.btn-outline', { type: 'button', onclick: () => navigator.share({ title, url: input.value }).catch(() => {}) }, icon('share', 'i-sm'), 'Partager via…')
        : null;
      return h('div.stack',
        h('div.row', input, h('button.btn.btn-primary', { type: 'button', onclick: () => copyText(input.value).then(() => toast('Lien copié')) }, icon('copy', 'i-sm'), 'Copier')),
        timeToggle,
        h('div.row-wrap',
          native,
          h('a.btn.btn-outline', { href: `mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(input.value)}`, 'data-external': '', onclick: () => update() }, icon('external', 'i-sm'), 'E-mail')));
    },
  });
}
