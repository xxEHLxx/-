/**
 * Mini-lecteur : la vidéo continue dans un coin de l'écran pendant la navigation.
 * Le même élément <video> est déplacé (aucun rechargement, aucune coupure de lecture).
 */
import { h, icon, clear } from '/assets/js/dom.js';
import { navigate } from '/assets/js/router.js';

let held = null; // { player, info }

function root() { return document.getElementById('mini-player-root'); }

/** Place le lecteur dans le mini-lecteur. info : { title, channelName, href } */
export function adoptPlayer(player, info) {
  closeMini();
  held = { player, info };
  player.setOptions({ onMini: null, onCinema: null });
  const expand = h('button.icon-btn', { type: 'button', 'aria-label': 'Agrandir', onclick: () => navigate(info.href) }, icon('expand'));
  const close = h('button.icon-btn', { type: 'button', 'aria-label': 'Fermer le mini-lecteur', onclick: () => closeMini() }, icon('close'));
  const box = h('div.mini-player', { role: 'region', 'aria-label': 'Mini-lecteur' },
    player.el,
    h('div.mini-info',
      h('a.grow.ellipsis', { href: info.href, title: info.title }, info.title, info.channelName ? h('div.small.muted.ellipsis', { style: { fontWeight: 500 } }, info.channelName) : null),
      expand, close));
  clear(root()).append(box);
}

/** Récupère le lecteur s'il lit la vidéo demandée (retour sur la page de lecture). */
export function takeMiniPlayer(videoId) {
  if (!held || held.player.meta.id !== videoId) return null;
  const { player } = held;
  held = null;
  clear(root());
  return player;
}

export function closeMini() {
  if (!held) return;
  const { player } = held;
  held = null;
  player.destroy();
  clear(root());
}

export const miniActive = () => Boolean(held);
