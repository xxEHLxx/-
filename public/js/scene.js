// Fiche de mise en scène d'un agent (module pur, partagé navigateur / serveur).
// Une seule mécanique de présentation (stage.js) est personnalisée par cette fiche : disposition, rythme,
// motif graphique, couleur, entrée et ordre des séquences. La fiche est enregistrée avec l'agent.
import { hash, PALETTES } from './avatar.js';

export const LAYOUTS = ['duo', 'orbite', 'focus'];
export const MOTIONS = ['calme', 'vif', 'precis'];
export const MOTIFS = ['canopee', 'maree', 'circuit', 'rayons', 'tissage'];
export const ENTRANCES = ['eclosion', 'balayage', 'elevation'];
export const SEQUENCES = ['identite', 'competences', 'demonstration', 'activite'];

// Rythme : durées et courbes de chaque tempérament (ms).
export const TEMPO = {
  calme: { enter: 900, stagger: 140, type: 34, pause: 1600, ease: 'cubic-bezier(.22,.9,.24,1)' },
  vif: { enter: 560, stagger: 70, type: 18, pause: 900, ease: 'cubic-bezier(.34,1.4,.5,1)' },
  precis: { enter: 700, stagger: 100, type: 24, pause: 1200, ease: 'cubic-bezier(.65,0,.35,1)' }
};

// Métier de l'agent -> motif et palette par défaut (cohérence visuelle de la marketplace).
const KIND_HINTS = {
  sales: { motif: 'rayons', palette: 'soleil', accessory: 'oreillette' }, orders: { motif: 'circuit', palette: 'okoume', accessory: 'visiere' },
  prospecting: { motif: 'rayons', palette: 'laterite', accessory: 'oreillette' }, customer_service: { motif: 'maree', palette: 'ocean', accessory: 'casque' },
  autoreply: { motif: 'maree', palette: 'lagune', accessory: 'circuit' }, support: { motif: 'circuit', palette: 'ocean', accessory: 'casque' },
  followup: { motif: 'maree', palette: 'crepuscule', accessory: 'lunettes' }, booking: { motif: 'circuit', palette: 'lagune', accessory: 'visiere' },
  appointments: { motif: 'canopee', palette: 'lagune', accessory: 'lunettes' }, group_manager: { motif: 'tissage', palette: 'foret', accessory: 'oreillette' },
  moderator: { motif: 'tissage', palette: 'mangrove', accessory: 'visiere' }, reception: { motif: 'canopee', palette: 'foret', accessory: 'aucun' },
  requests: { motif: 'circuit', palette: 'crepuscule', accessory: 'circuit' }
};
export function kindHints(kind) {
  return KIND_HINTS[kind] || { motif: 'canopee', palette: 'foret' };
}

export function sceneFor(agent = {}, hint = {}) {
  const seed = hash(`${agent.id || agent.slug || agent.name}|scene`);
  const k = kindHints(agent.kind);
  const traits = ((agent.personality && agent.personality.traits) || []).join(' ').toLowerCase();
  const motion = MOTIONS.includes(hint.motion) ? hint.motion
    : /dynam|enthous|énerg|vif|rapide/.test(traits) ? 'vif' : /précis|rigour|méthod|organis|fiable/.test(traits) ? 'precis' : MOTIONS[seed % 3];
  return normalizeScene({
    layout: LAYOUTS[(seed >> 3) % LAYOUTS.length], motion, motif: hint.motif || k.motif,
    palette: (agent.avatar && agent.avatar.palette) || hint.palette || k.palette, entrance: ENTRANCES[(seed >> 5) % ENTRANCES.length],
    sequence: SEQUENCES.slice()
  });
}
export function normalizeScene(s = {}) {
  const inList = (v, list, d) => (list.includes(v) ? v : d);
  const seq = Array.isArray(s.sequence) ? s.sequence.filter((x) => SEQUENCES.includes(x)) : [];
  return {
    v: 1, layout: inList(s.layout, LAYOUTS, 'duo'), motion: inList(s.motion, MOTIONS, 'calme'), motif: inList(s.motif, MOTIFS, 'canopee'),
    palette: inList(s.palette, Object.keys(PALETTES), 'foret'), entrance: inList(s.entrance, ENTRANCES, 'eclosion'),
    sequence: seq.length ? [...new Set(seq)] : SEQUENCES.slice()
  };
}
