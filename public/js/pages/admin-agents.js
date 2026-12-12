// Administration des agents : propositions de l'IA à valider, édition des agents officiels, publication,
// retrait, suspension, suppression, régénération des visuels. L'IA propose ; seule une personne décide.
import { h, icon, link, api, busy, modal, toast, toastError, confirmDialog, num, ago, fill, debounce } from '../core.js';
import { field, input, textarea, select, toggle, seg, avatar, tag, PUB, empty, listEditor } from '../ui.js';
import { HAIR, FACES, EXPRESSIONS, ACCESSORIES, CLOTHES, BEARDS, MOTIFS, PALETTES, SKIN } from '../avatar.js';
import { LAYOUTS, MOTIONS, MOTIFS as SCENE_MOTIFS, ENTRANCES } from '../scene.js';
import { stage } from '../stage.js';

const STATUS = { ...PUB, proposed: ['Proposition IA', 'info'] };
const ORIGIN = { ai: 'Proposé par l’IA', system: 'Catalogue KEWA', user: 'Membre' };
const LABELS = {
  hair: { afro: 'Afro', hightop: 'Coupe haute', locs: 'Locks', braids: 'Tresses', puffs: 'Deux puffs', wrap: 'Foulard noué', shaved: 'Rasé', twists: 'Vanilles', bun: 'Chignon', fade: 'Dégradé' },
  face: { oval: 'Ovale', round: 'Rond', long: 'Allongé', heart: 'Cœur' },
  expression: { serein: 'Serein', joyeux: 'Joyeux', concentre: 'Concentré', chaleureux: 'Chaleureux' },
  accessory: { aucun: 'Aucun', visiere: 'Visière holographique', oreillette: 'Oreillette', lunettes: 'Lunettes', circuit: 'Tracé lumineux', casque: 'Casque audio' },
  clothes: { 'col-rond': 'Col rond', 'col-v': 'Col V', 'col-tech': 'Col technique', veste: 'Veste', drape: 'Drapé' },
  beard: { aucune: 'Aucune', courte: 'Courte', bouc: 'Bouc' },
  motif: { halo: 'Halo', grille: 'Grille', ondes: 'Ondes', feuilles: 'Feuilles', tissage: 'Tissage' },
  palette: { foret: 'Forêt', ocean: 'Océan', soleil: 'Soleil', lagune: 'Lagune', laterite: 'Latérite', okoume: 'Okoumé', crepuscule: 'Crépuscule', mangrove: 'Mangrove' },
  layout: { duo: 'Duo', orbite: 'Orbite', focus: 'Focus' },
  motion: { calme: 'Calme', vif: 'Vif', precis: 'Précis' },
  sceneMotif: { canopee: 'Canopée', maree: 'Marée', circuit: 'Circuit', rayons: 'Rayons', tissage: 'Tissage' },
  entrance: { eclosion: 'Éclosion', balayage: 'Balayage', elevation: 'Élévation' }
};
const opts = (list, map) => list.map((k) => [k, (map && map[k]) || k]);

// ---------- Liste ----------
export async function agentsPanel({ proposals = false } = {}) {
  const state = { q: '', status: proposals ? 'proposed' : '', origin: '' };
  const listEl = h('div');
  const head = h('div');

  async function load() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.status) p.set('status', state.status);
    if (state.origin) p.set('origin', state.origin);
    fill(listEl, h('div.skeleton', { style: { height: '200px' } }));
    let r;
    try { r = await api(`/api/admin/agents?${p}`); } catch (e) { fill(listEl, h('div.notice.err', icon('alert'), h('div', e.message))); return; }
    if (proposals) paintCurator(r);
    const items = proposals ? r.items.filter((a) => a.status === 'proposed') : r.items;
    fill(listEl, items.length ? h('div.stack', items.map((a) => rowCard(a, load)))
      : empty({ icon: proposals ? 'sparkles' : 'bot', title: proposals ? 'Aucune proposition en attente' : 'Aucun agent', text: proposals ? 'Demandez à l’IA d’imaginer de nouveaux agents : ils apparaîtront ici en attente de votre décision.' : 'Aucun agent ne correspond à ces filtres.' }));
  }

  function paintCurator(r) {
    const count = select([['1', '1 agent'], ['2', '2 agents'], ['3', '3 agents'], ['4', '4 agents']], '2');
    const focus = input({ maxlength: 400, placeholder: 'Facultatif : un secteur ou un besoin (ex. pharmacies, transport, écoles…)' });
    const btn = h('button.btn.primary', { disabled: r.curatorBusy, on: { click: (e) => busy(e.currentTarget, async () => {
      const res = await api('/api/admin/agents/proposals', { method: 'POST', body: { count: Number(count.value), focus: focus.value || undefined } });
      toast(`${res.items.length} proposition(s) prête(s) à relire.`, 'ok'); load();
    }) } }, icon('sparkles', 's'), r.curatorBusy ? 'L’IA travaille déjà…' : 'Demander des propositions');
    fill(head, h('div.card', h('div.stack',
      h('div.row', h('div.f-icon.sun', icon('sparkles')), h('div', h('h3', 'Propositions de l’IA'), h('p.small.muted', 'L’IA imagine des agents complets (prénom, mission, compétences, consignes, avatar, présentation). Rien n’est publié sans votre validation ; chaque décision est tracée dans le journal d’audit.'))),
      h('div.row', h('div', { style: { flex: '1 1 320px' } }, focus), count, btn),
      h('div.chips', Object.entries(r.counts || {}).map(([k, n]) => h('span.tag', { class: (STATUS[k] || ['', ''])[1] }, `${(STATUS[k] || [k])[0]} : ${num(n)}`))))));
  }

  if (!proposals) {
    fill(head, h('div.row', { style: { 'margin-bottom': '14px' } },
      h('div.input-wrap', { style: { flex: '1 1 260px' } }, icon('search', 's'), input({ type: 'search', placeholder: 'Rechercher un agent…', 'aria-label': 'Rechercher', on: { input: debounce((e) => { state.q = e.target.value.trim(); load(); }, 300) } })),
      select([['', 'Tous les statuts'], ['proposed', 'Propositions IA'], ['draft', 'Brouillons'], ['pending', 'En modération'], ['published', 'Publiés'], ['suspended', 'Suspendus'], ['rejected', 'Refusés']], '', { 'aria-label': 'Statut', on: { change: (e) => { state.status = e.target.value; load(); } } }),
      seg([['', 'Tous'], ['official', 'Officiels'], ['community', 'Membres']], '', (v) => { state.origin = v; load(); })));
  }
  load();
  return h('div.stack', head, listEl);
}

function rowCard(a, reload) {
  const st = STATUS[a.status] || [a.status, ''];
  const p = a.personaFull || {};
  const prop = a.proposal;
  return h('div.card.admin-agent',
    h('div.row.top',
      avatar(a.icon, 'l', ''),
      h('div', { style: { flex: '1', 'min-width': '0' } },
        h('div.row', h('h3', a.name), h('span.tag', { class: st[1] }, st[0]), h('span.tag', ORIGIN[a.origin] || a.origin)),
        h('div.small.muted', [p.role || a.tagline, p.community ? `prénom ${p.community}${p.originVerified ? ' (vérifié)' : ' (non vérifié)'}` : null, `par ${a.author}`, ago(a.updatedAt)].filter(Boolean).join(' · ')),
        h('p.small', { style: { 'margin-top': '6px' } }, a.description || ''),
        prop && prop.rationale ? h('div.notice', { style: { 'margin-top': '8px' } }, icon('sparkles'), h('div.small', h('strong', 'Pourquoi l’IA le propose : '), prop.rationale)) : null,
        prop && prop.decision ? h('p.tiny.faint', `Décision : ${prop.decision.action} · ${ago(prop.decision.at)}${prop.decision.note ? ` · « ${prop.decision.note} »` : ''}`) : null,
        a.moderationNote ? h('p.tiny.faint', `Note : ${a.moderationNote}`) : null)),
    h('div.row', { style: { 'margin-top': '12px' } },
      a.official ? h('button.btn.sm.primary', { on: { click: () => editor(a.id, reload) } }, icon('edit', 's'), a.status === 'proposed' ? 'Relire et décider' : 'Modifier') : null,
      a.status === 'published' ? link(`/agents/${a.slug}`, { class: 'btn sm' }, icon('eye', 's'), 'Page publique') : null,
      statusButtons(a, reload)));
}

function statusButtons(a, reload) {
  const act = (action, label, kind = '', needNote = false) => h('button.btn.sm', { class: kind, on: { click: async (e) => {
    const btn = e.currentTarget;
    let note;
    if (needNote) { note = await askNote(label); if (!note) return; }
    busy(btn, async () => { await api(`/api/admin/agents/${a.id}/status`, { method: 'POST', body: { action, note } }); toast('Décision enregistrée.', 'ok'); reload(); });
  } } }, label);
  const community = !a.official;
  const out = [];
  if (community) {
    if (a.status === 'suspended') out.push(act('restore', 'Rétablir'));
    else if (a.status === 'published') out.push(act('suspend', 'Suspendre', 'danger', true));
    return out;
  }
  if (['proposed', 'draft', 'rejected'].includes(a.status)) out.push(act('publish', 'Publier', 'primary'));
  if (a.status === 'proposed') out.push(act('reject', 'Refuser', '', true));
  if (a.status === 'published') out.push(act('unpublish', 'Retirer de la marketplace'), act('suspend', 'Suspendre', 'danger', true));
  if (a.status === 'suspended') out.push(act('restore', 'Rétablir en brouillon'));
  if (!a.installs) out.push(h('button.btn.sm.ghost', { on: { click: async (e) => {
    const btn = e.currentTarget;
    if (!(await confirmDialog({ title: `Supprimer ${a.name} ?`, message: 'L’agent et son historique de versions seront supprimés définitivement.', confirm: 'Supprimer', danger: true }))) return;
    busy(btn, async () => { await api(`/api/admin/agents/${a.id}`, { method: 'DELETE' }); toast('Agent supprimé.', 'ok'); reload(); });
  } } }, icon('trash', 's'), 'Supprimer'));
  return out;
}

function askNote(label) {
  return new Promise((resolve) => {
    const t = textarea({ rows: 3, maxlength: 500, placeholder: 'Raison de la décision (visible dans le journal)' });
    modal({ title: label, body: field({ label: 'Raison', control: t, required: true }), onClose: (v) => resolve(v),
      actions: [{ label: 'Annuler', kind: 'ghost', value: null }, { label, kind: 'primary', onClick: (close) => { if (!t.value.trim()) { toast('Indiquez une raison.', 'err'); return; } close(t.value.trim()); } }] });
  });
}

// ---------- Éditeur ----------
async function editor(id, reload) {
  let data;
  try { data = await api(`/api/admin/agents/${id}`); } catch (e) { toastError(e); return; }
  const a = data.agent;
  const p = a.personaFull || {};
  const name = input({ value: a.name, maxlength: 30 });
  const role = input({ value: p.role || '', maxlength: 80 });
  const specialty = input({ value: p.specialty || '', maxlength: 80 });
  const tagline = input({ value: a.tagline || '', maxlength: 90 });
  const description = textarea({ value: a.description || '', rows: 3, maxlength: 600 });
  const mission = textarea({ value: a.mission || '', rows: 3, maxlength: 1200 });
  const instructions = textarea({ value: a.instructions || '', rows: 8, maxlength: 6000 });
  const skills = listEditor(p.skills || [], { placeholder: 'Compétence', max: 6 });
  const capabilities = listEditor(a.capabilities || [], { placeholder: 'Capacité', max: 12 });
  const community = select([['', 'Non précisée'], ...data.communities.map((c) => [c, c])], p.community || '');
  const meaning = input({ value: p.meaning || '', maxlength: 140, placeholder: 'Uniquement si la signification est sûre' });
  const verified = toggle('Origine et signification vérifiées par une personne (affichées publiquement)', !!p.originVerified);
  const tools = data.tools.map((t) => { const cb = h('input', { type: 'checkbox', value: t.key, checked: (a.tools || []).includes(t.key) }); return h('label.check', cb, h('span', t.functional)); });
  const exBox = h('div.stack.s');
  const addEx = (e = {}) => {
    const c = input({ value: e.client || '', maxlength: 200, placeholder: 'Message du client' });
    const r = textarea({ value: e.agent || '', rows: 2, maxlength: 400, placeholder: 'Réponse de l’agent' });
    const row = h('div.example', h('div.stack.s', c, r, h('button.btn.ghost.sm', { type: 'button', on: { click: () => row.remove() } }, icon('x', 's'), 'Retirer')));
    row.read = () => ({ client: c.value.trim(), agent: r.value.trim() });
    exBox.appendChild(row);
  };
  (a.examples || []).forEach(addEx);

  // Avatar et mise en scène : modifications visibles immédiatement dans l'aperçu.
  const av = { ...a.avatarSpec };
  const sc = { ...a.scene };
  const preview = h('div');
  const paint = debounce(() => fill(preview, stage({ ...a, name: name.value || a.name, persona: { ...p, firstName: name.value || a.name, role: role.value, skills: skills.read() }, tagline: tagline.value, avatarSpec: av, scene: sc, examples: exBox.children.length ? [...exBox.children].map((x) => x.read()) : a.examples }, { compact: true })), 150);
  const pick = (obj, key, list, map, label) => field({ label, control: select(opts(list, map), obj[key], { on: { change: (e) => { obj[key] = e.target.value; paint(); } } }) });
  const skinSel = field({ label: 'Teint', control: select(SKIN.map((_, i) => [String(i), `Teint ${i + 1}`]), String(av.skin), { on: { change: (e) => { av.skin = Number(e.target.value); paint(); } } }) });
  [name, role, tagline].forEach((el) => el.addEventListener('input', paint));
  paint();

  const regen = (what, label) => h('button.btn.sm', { type: 'button', on: { click: (e) => busy(e.currentTarget, async () => {
    await api(`/api/admin/agents/${id}/regenerate`, { method: 'POST', body: { what } });
    toast(`${label} régénéré${what === 'persona' ? 'e' : ''}.`, 'ok'); m.close(); reload(); editor(id, reload);
  }) } }, icon('refresh', 's'), label);

  const m = modal({
    title: a.status === 'proposed' ? `Proposition : ${a.name}` : `Modifier ${a.name}`, wide: true,
    body: h('div.stack.l',
      a.proposal && a.proposal.rationale ? h('div.notice', icon('sparkles'), h('div', h('strong', 'Proposition de l’IA. '), a.proposal.rationale, a.proposal.focus ? ` (demande : ${a.proposal.focus})` : '')) : null,
      preview,
      h('div.row', regen('avatar', 'Nouvel avatar'), regen('scene', 'Nouvelle mise en scène'), a.official ? regen('persona', 'Nouvelle persona (IA)') : null),
      h('h3', 'Identité'),
      h('div.grid.cols-2', field({ label: 'Prénom', control: name, required: true, hint: 'Prénom gabonais réel ; ni lieu, ni fleuve, ni province.' }), field({ label: 'Rôle', control: role }),
        field({ label: 'Spécialité', control: specialty }), field({ label: 'Accroche', control: tagline }),
        field({ label: 'Communauté d’origine du prénom', control: community }), field({ label: 'Signification', control: meaning })),
      verified,
      h('h3', 'Métier'),
      field({ label: 'Description publique', control: description }),
      field({ label: 'Mission', control: mission }),
      field({ label: 'Consignes (privées, jamais publiées)', control: instructions }),
      h('div.grid.cols-2', field({ label: 'Compétences affichées', control: skills }), field({ label: 'Capacités', control: capabilities })),
      h('div.field', h('span.label', 'Outils'), h('div.grid.cols-2', tools)),
      h('div.field', h('span.label', 'Exemples d’échanges (illustratifs)'), exBox, h('button.btn.sm', { type: 'button', on: { click: () => { if (exBox.children.length < 3) addEx(); } } }, icon('plus', 's'), 'Ajouter un exemple')),
      h('h3', 'Avatar'),
      h('div.grid.cols-3', skinSel, pick(av, 'face', FACES, LABELS.face, 'Visage'), pick(av, 'hair', HAIR, LABELS.hair, 'Coiffure'),
        pick(av, 'expression', EXPRESSIONS, LABELS.expression, 'Expression'), pick(av, 'accessory', ACCESSORIES, LABELS.accessory, 'Accessoire'), pick(av, 'clothes', CLOTHES, LABELS.clothes, 'Tenue'),
        pick(av, 'beard', BEARDS, LABELS.beard, 'Barbe'), pick(av, 'palette', Object.keys(PALETTES), LABELS.palette, 'Couleur'), pick(av, 'motif', MOTIFS, LABELS.motif, 'Motif')),
      h('h3', 'Présentation animée'),
      h('div.grid.cols-3', pick(sc, 'layout', LAYOUTS, LABELS.layout, 'Disposition'), pick(sc, 'motion', MOTIONS, LABELS.motion, 'Rythme'), pick(sc, 'motif', SCENE_MOTIFS, LABELS.sceneMotif, 'Motif de fond'),
        pick(sc, 'entrance', ENTRANCES, LABELS.entrance, 'Entrée'), pick(sc, 'palette', Object.keys(PALETTES), LABELS.palette, 'Couleur'))),
    actions: [{ label: 'Fermer', kind: 'ghost' }, h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      const body = {
        name: name.value, tagline: tagline.value, description: description.value, mission: mission.value, instructions: instructions.value,
        capabilities: capabilities.read(), tools: tools.map((l) => l.querySelector('input')).filter((c) => c.checked).map((c) => c.value),
        persona: { firstName: name.value, role: role.value, specialty: specialty.value, skills: skills.read(), community: community.value, meaning: meaning.value, originVerified: verified.input.checked },
        examples: [...exBox.children].map((x) => x.read()).filter((x) => x.client && x.agent),
        avatar: av, scene: sc, changelog: 'Relu et modifié par l’administration.'
      };
      await api(`/api/admin/agents/${id}`, { method: 'PATCH', body });
      toast('Modifications enregistrées. La publication reste une décision séparée.', 'ok'); m.close(); reload();
    }) } }, 'Enregistrer')]
  });
}
