// Groupes et modération : tout se règle ici, sans aucune commande tapée dans WhatsApp.
// Liste des groupes de chaque compte, réglages indépendants par groupe, membres, messages récents, avertissements,
// actions de groupe et historique. Chaque action est vérifiée côté serveur (droits KEWA, numéro en ligne, numéro admin).
import { h, icon, link, api, on, busy, modal, toast, toastError, confirmDialog, phone, ago, dateTime, copy, num, fill, go, debounce } from '../core.js';
import { pageHead, tag, CONN, field, input, textarea, select, toggle, seg, listEditor, tabs, empty, stagger, skeleton, errorBox } from '../ui.js';

const RULE_LABELS = { antiLink: 'Anti-lien', antiSpam: 'Anti-spam', antiFlood: 'Anti-flood', antiScam: 'Anti-arnaque', welcome: 'Accueil', goodbye: 'Départ', protect: 'Protection' };
const ACTION_OPTS = [['delete_warn', 'Supprimer + avertir'], ['delete', 'Supprimer le message'], ['warn', 'Avertir seulement'], ['remove', 'Retirer le membre'], ['log', 'Journaliser seulement']];
const LOG_LABELS = {
  delete_message: 'Message supprimé', warn: 'Avertissement', remove_member: 'Membre retiré', detected: 'Infraction détectée', notify: 'Notification',
  welcome: 'Message d’accueil', goodbye: 'Message de départ', settings_updated: 'Règles modifiées', settings_imported: 'Règles importées d’un agent',
  warnings_reset: 'Avertissements remis à zéro', poll: 'Sondage envoyé', announcement: 'Annonce envoyée',
  add: 'Ajout de membres', remove: 'Retrait de membres', promote: 'Nomination admin', demote: 'Retrait admin', announce: 'Envoi réservé aux admins',
  restrict: 'Infos réservées aux admins', memberAddMode: 'Ajout par les membres', joinApproval: 'Approbation des demandes', ephemeral: 'Messages éphémères',
  subject: 'Nom du groupe', description: 'Description', revokeInvite: 'Lien d’invitation réinitialisé', approve: 'Demandes acceptées', reject: 'Demandes refusées',
  delete: 'Message supprimé', leave: 'Départ du groupe', restore_subject: 'Nom rétabli', restore_description: 'Description rétablie', restore_announce: 'Réglage rétabli', restore_restrict: 'Réglage rétabli'
};
const RESULT = { ok: ['Réussi', 'ok'], failed: ['Échec', 'err'], partial: ['Partiel', 'warn'], skipped: ['Ignoré', 'warn'] };
const EPHEMERAL = [[0, 'Désactivés'], [86400, '24 heures'], [604800, '7 jours'], [7776000, '90 jours']];
const user = (jid) => String(jid || '').split('@')[0].split(':')[0];
const who = (p) => (p.phoneNumber ? phone(user(p.phoneNumber)) : user(p.id).length > 15 ? `Membre ${user(p.id).slice(-4)}` : phone(user(p.id)));

export default async function moderation(ctx) {
  const number = ctx.query.get('compte');
  const jid = ctx.query.get('groupe');
  if (number && jid) return groupView(ctx, number, jid);
  return listView(ctx, number);
}

// ---------- Vue d'ensemble : comptes → groupes ----------
async function listView(ctx, focus) {
  const root = h('div.mod-page');
  const tabsBox = h('div');
  const body = h('div.stack');
  root.append(pageHead({ module: 'module.connections', title: 'Groupes et modération',
    lead: 'Choisissez un groupe pour régler sa modération automatique, gérer ses membres et ses paramètres. Chaque groupe a ses propres règles.' }), tabsBox, body);
  let view = 'groups';
  fill(tabsBox, tabs([['groups', 'Groupes', 'users'], ['log', 'Historique', 'history']], view, (k) => { view = k; paint(); }));
  let data = null;
  let q = '';
  async function load() {
    fill(body, skeleton(3, 84));
    try { data = await api('/api/moderation'); paint(); } catch (e) { fill(body, e.code === 'migration_required' ? migrationBox(e) : errorBox(e, load)); }
  }
  function paint() {
    if (view === 'log') return fill(body, logPanel({ ctx }));
    if (!data) return;
    const accounts = data.accounts.filter((a) => !focus || a.number === focus);
    if (!data.accounts.length) return fill(body, empty({ icon: 'whatsapp', title: 'Aucun compte WhatsApp', text: 'Reliez d’abord un numéro : ses groupes apparaîtront ici.', action: link('/whatsapp', { class: 'btn primary' }, icon('plus', 's'), 'Relier un compte') }));
    const search = h('div.input-wrap.mod-search', icon('search', 's'), h('input.input', { type: 'search', placeholder: 'Rechercher un groupe…', 'aria-label': 'Rechercher un groupe', value: q, on: { input: debounce((e) => { q = e.target.value.trim().toLowerCase(); paintGroups(); }, 120) } }));
    const filters = data.accounts.length > 1 ? seg([['', 'Tous les comptes'], ...data.accounts.map((a) => [a.number, a.label || phone(a.number)])], focus || '', (v) => { focus = v || null; go(v ? `/moderation?compte=${v}` : '/moderation', { replace: true }); }) : null;
    const list = h('div.stack');
    function paintGroups() {
      fill(list, ...accounts.map((a) => accountBlock(a)));
      stagger(list);
    }
    function accountBlock(a) {
      const groups = (a.groups || []).filter((g) => !q || g.subject.toLowerCase().includes(q));
      return h('section.card.mod-account',
        h('header.row.between.wrap',
          h('div.row', h('span.conn-ico', { class: a.status === 'online' ? 'ok' : '' }, icon('whatsapp')), h('div', h('b', a.label || phone(a.number)), h('div.tiny.faint', a.label ? phone(a.number) : `${num((a.groups || []).length)} groupe(s)`))),
          tag(CONN, a.status)),
        a.error ? h('div.notice.warn', icon('alert'), h('div.small', a.error, ' ', link('/whatsapp', 'Ouvrir les comptes WhatsApp'))) : null,
        a.groups && !a.groups.length ? h('p.small.muted', 'Ce numéro n’est membre d’aucun groupe.') : null,
        a.groups && a.groups.length && !groups.length ? h('p.small.muted', 'Aucun groupe ne correspond à la recherche.') : null,
        groups.length ? h('div.group-list', groups.map((g) => link(`/moderation?compte=${a.number}&groupe=${encodeURIComponent(g.id)}`, { class: 'group-row' },
          h('span.g-ava', icon(g.isCommunity ? 'layers' : 'users')),
          h('span.min0.g-main', h('span.g-name.ellipsis', g.subject), h('span.tiny.faint', `${num(g.size)} membre${g.size > 1 ? 's' : ''}`, g.announce ? ' · envoi réservé aux admins' : '')),
          h('span.g-tags', g.botAdmin ? h('span.tag.ok', icon('crown', 's'), 'Admin') : h('span.tag.warn', { title: 'Le numéro KEWA n’est pas administrateur : suppression et retrait impossibles.' }, 'Pas admin'),
            g.managed && g.enabled && g.rules.length ? h('span.tag.brand', icon('shield', 's'), `${g.rules.length} règle${g.rules.length > 1 ? 's' : ''}`) : h('span.tag', 'Aucune règle')),
          icon('chevron-right', 's g-chev')))) : null);
    }
    fill(body, h('div.row.wrap.mod-tools', search, filters), list);
    paintGroups();
  }
  load();
  return root;
}

function migrationBox(e) {
  return h('div.notice.warn', icon('database'), h('div.stack.xs', h('b', 'Migration SQL requise'), h('div.small', e.message), h('div.tiny.faint', 'Supabase → SQL Editor → exécutez le fichier migrations/002_baileys_moderation.sql, puis redémarrez KEWA.')));
}

// ---------- Historique ----------
function logPanel({ ctx, number, group, compact }) {
  const box = h('div.stack.s');
  const rows = h('div.log-list');
  let result = '';
  let last = null;
  const more = h('button.btn.sm.ghost', { type: 'button', hidden: true, on: { click: (e) => busy(e.currentTarget, () => load(true), 'Chargement…') } }, 'Plus ancien');
  async function load(append) {
    const p = new URLSearchParams({ limit: compact ? '30' : '50' });
    if (number) p.set('number', number);
    if (group) p.set('group', group);
    if (result) p.set('result', result);
    if (append && last) p.set('before', String(last));
    if (!append) fill(rows, skeleton(3, 54));
    try {
      const r = await api(`/api/moderation/log?${p}`);
      if (!append) fill(rows);
      if (!r.entries.length && !append) rows.append(empty({ icon: 'history', title: 'Aucune action enregistrée', text: 'Les actions automatiques et manuelles apparaîtront ici.' }));
      for (const e of r.entries) rows.append(logRow(e, !group));
      last = r.entries.length ? r.entries[r.entries.length - 1].id : last;
      more.hidden = r.entries.length < (compact ? 30 : 50);
    } catch (e) { fill(rows, e.code === 'migration_required' ? migrationBox(e) : errorBox(e, () => load())); }
  }
  box.append(h('div.row.wrap', seg([['', 'Tout'], ['ok', 'Réussies'], ['failed', 'Échecs'], ['skipped', 'Ignorées']], '', (v) => { result = v; last = null; load(); })), rows, h('div.row', more));
  if (ctx) ctx.cleanup(on('moderation', (e) => { if ((!number || e.number === number) && (!group || e.group_jid === group) && (!result || e.result === result)) { const x = rows.querySelector('.empty'); if (x) x.remove(); rows.prepend(logRow(e, !group, true)); } }));
  load();
  return box;
}
function logRow(e, showGroup, fresh) {
  const label = LOG_LABELS[e.action] || (e.meta && e.meta.label) || e.action;
  return h('div.log-row', { class: fresh ? 'fresh' : '' },
    h('span.log-ico', { class: RESULT[e.result] ? RESULT[e.result][1] : '' }, icon(e.actor === 'auto' ? 'bolt' : 'user', 's')),
    h('div.min0.stack.xxs',
      h('div.row.wrap.gap-s', h('b.small', label), tag(RESULT, e.result || 'ok'), h('span.tiny.faint', e.actor === 'auto' ? 'automatique' : 'depuis KEWA')),
      h('div.tiny.muted.ellipsis', [showGroup && e.group_subject ? `${e.group_subject} · ` : '', e.target_name || (e.target ? e.target.split(',').map((t) => phone(user(t))).join(', ') : ''), e.reason ? ` — ${e.reason}` : ''].join('')),
      e.error ? h('div.tiny.err-text', e.error) : null),
    h('time.tiny.faint', { datetime: e.created_at, title: dateTime(e.created_at) }, ago(e.created_at)));
}

// ---------- Détail d'un groupe ----------
async function groupView(ctx, number, jid) {
  const root = h('div.mod-page');
  const back = `/moderation?compte=${number}`;
  const headBox = h('div');
  const tabsBox = h('div.mod-tabs');
  const body = h('div.mod-body');
  root.append(headBox, tabsBox, body);
  fill(headBox, pageHead({ title: 'Chargement…', back: { href: back, label: 'Groupes' } }));
  fill(body, skeleton(2, 180));
  let d;
  let stale = false; // des actions automatiques ont eu lieu depuis le dernier chargement
  let tab = ctx.query.get('onglet') || 'rules';
  const base = `/api/moderation/${number}/groups/${encodeURIComponent(jid)}`;
  async function load(fresh) {
    try { d = await api(`${base}${fresh ? '?fresh=1' : ''}`); stale = false; paintHead(); paint(); }
    catch (e) { fill(body, e.code === 'migration_required' ? migrationBox(e) : errorBox(e, () => load(true))); fill(headBox, pageHead({ title: 'Groupe', back: { href: back, label: 'Groupes' } })); }
  }
  const run = (action, params = {}) => api(`${base}/actions`, { method: 'POST', body: { action, ...params } });
  function paintHead() {
    const g = d.group;
    const admins = g.participants.filter((p) => p.admin).length;
    fill(headBox, pageHead({ title: g.subject, back: { href: back, label: 'Groupes' },
      lead: `${num(g.size)} membres · ${num(admins)} admin${admins > 1 ? 's' : ''} · compte ${phone(number)}`,
      actions: [h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, () => load(true), 'Actualisation…') } }, icon('refresh', 's'), 'Actualiser')] }),
    !g.botAdmin ? h('div.notice.warn', icon('alert'), h('div.small', h('b', 'Le numéro KEWA n’est pas administrateur de ce groupe. '), 'WhatsApp n’autorise qu’aux administrateurs la suppression de messages, le retrait ou l’ajout de membres et le changement des réglages. Nommez ce numéro administrateur depuis un téléphone admin, puis actualisez.')) : null);
    fill(tabsBox, tabs([['rules', 'Règles', 'shield'], ['members', `Membres (${num(g.participants.length)})`, 'users'], ['messages', 'Messages', 'chat'], ['warnings', `Avertissements${d.warnings.length ? ` (${d.warnings.length})` : ''}`, 'warn'], ['group', 'Groupe', 'settings'], ['log', 'Historique', 'history']], tab, (k) => { tab = k; if (stale && k !== 'log') load(); else paint(); history.replaceState(history.state, '', `/moderation?compte=${number}&groupe=${encodeURIComponent(jid)}&onglet=${k}`); }));
  }
  function paint() {
    const views = { rules: rulesTab, members: membersTab, messages: messagesTab, warnings: warningsTab, group: groupTab, log: () => logPanel({ ctx, number, group: jid, compact: true }) };
    const el = (views[tab] || rulesTab)();
    el.classList.add('tab-enter');
    fill(body, el);
  }

  // --- Règles automatiques ---
  function rulesTab() {
    const s = JSON.parse(JSON.stringify(d.settings));
    let enabled = d.enabled;
    const sel = (value, opts, set) => select(opts, value, { on: { change: (e) => set(e.target.value) } });
    const numIn = (value, min, max, set, unit) => h('div.input-unit', h('input.input', { type: 'number', min, max, value, inputmode: 'numeric', on: { input: (e) => set(parseInt(e.target.value, 10) || 0) } }), unit ? h('span', unit) : null);
    const section = (key, title, desc, ic, ...content) => {
      const card = h('section.card.rule-card', { class: s[key].on ? 'on' : '' });
      const t = toggle('', s[key].on, (v) => { s[key].on = v; card.classList.toggle('on', v); });
      t.input.setAttribute('aria-label', `Activer : ${title}`);
      card.append(h('header.rule-head', h('span.rule-ico', icon(ic)), h('div.min0', h('h3', title), h('p.tiny.muted', desc)), t), h('div.rule-body', content));
      return card;
    };
    const allow = listEditor(s.antiLink.allow, { placeholder: 'ex. kewaa.site', max: 100 });
    const deny = listEditor(s.antiLink.deny, { placeholder: 'ex. site-douteux.com', max: 100 });
    const denyField = field({ label: 'Domaines interdits', hint: 'Seuls ces domaines sont bloqués.', control: deny });
    denyField.hidden = s.antiLink.mode !== 'deny_list';
    const words = listEditor(s.antiSpam.words, { placeholder: 'mot ou expression', max: 200 });
    const rules = listEditor(s.welcome.rules, { placeholder: 'ex. Pas de publicité', max: 20 });
    const ta = (value, set, rows = 2) => textarea({ value, rows, on: { input: (e) => set(e.target.value) } });
    const form = h('div.rules-grid',
      section('antiLink', 'Anti-lien', 'Bloque les liens envoyés par les membres.', 'link',
        field({ label: 'Mode', control: seg([['block_all', 'Tous sauf autorisés'], ['deny_list', 'Seulement les interdits']], s.antiLink.mode, (v) => { s.antiLink.mode = v; denyField.hidden = v !== 'deny_list'; }) }),
        field({ label: 'Domaines autorisés', hint: 'Toujours acceptés (sous-domaines inclus).', control: allow }), denyField,
        toggle('Bloquer les liens d’invitation vers d’autres groupes', s.antiLink.blockInvites, (v) => { s.antiLink.blockInvites = v; }),
        field({ label: 'Sanction', control: sel(s.antiLink.action, ACTION_OPTS, (v) => { s.antiLink.action = v; }) })),
      section('antiSpam', 'Anti-spam', 'Mots interdits, mentions de masse, messages trop longs ou transférés.', 'ban',
        field({ label: 'Mots interdits', control: words }),
        h('div.grid-2', field({ label: 'Mentions max. par message', hint: '0 = sans limite', control: numIn(s.antiSpam.maxMentions, 0, 256, (v) => { s.antiSpam.maxMentions = v; }) }),
          field({ label: 'Longueur max.', hint: '0 = sans limite', control: numIn(s.antiSpam.maxLength, 0, 65000, (v) => { s.antiSpam.maxLength = v; }, 'car.') })),
        toggle('Bloquer les messages transférés', s.antiSpam.blockForwarded, (v) => { s.antiSpam.blockForwarded = v; }),
        field({ label: 'Sanction', control: sel(s.antiSpam.action, ACTION_OPTS, (v) => { s.antiSpam.action = v; }) })),
      section('antiFlood', 'Anti-flood', 'Limite les rafales de messages d’un même membre.', 'bolt',
        h('div.grid-2', field({ label: 'Messages max.', control: numIn(s.antiFlood.max, 2, 60, (v) => { s.antiFlood.max = v; }) }),
          field({ label: 'Sur une durée de', control: numIn(s.antiFlood.seconds, 3, 300, (v) => { s.antiFlood.seconds = v; }, 's') })),
        field({ label: 'Sanction', control: sel(s.antiFlood.action, ACTION_OPTS, (v) => { s.antiFlood.action = v; }) })),
      section('antiScam', 'Anti-arnaque', 'Détection par indices (gains promis, paiement urgent, liens raccourcis, faux support…). Heuristique : vérifiez l’historique.', 'shield',
        field({ label: 'Sanction', control: sel(s.antiScam.action, ACTION_OPTS, (v) => { s.antiScam.action = v; }) })),
      h('section.card.rule-card.on',
        h('header.rule-head', h('span.rule-ico', icon('warn')), h('div.min0', h('h3', 'Avertissements et sanction'), h('p.tiny.muted', 'Appliqués par les règles réglées sur « avertir ». Variables : {membre} {n} {max} {raison} {groupe}.'))),
        h('div.rule-body',
          h('div.grid-2', field({ label: 'Avertissements avant sanction', hint: '0 = jamais de sanction', control: numIn(s.warnings.max, 0, 20, (v) => { s.warnings.max = v; }) }),
            field({ label: 'Sanction', control: sel(s.warnings.sanction, [['remove', 'Retirer du groupe'], ['none', 'Aucune']], (v) => { s.warnings.sanction = v; }) })),
          field({ label: 'Remise à zéro après', hint: '0 = jamais', control: numIn(s.warnings.resetDays, 0, 365, (v) => { s.warnings.resetDays = v; }, 'jours') }),
          toggle('Prévenir le membre dans le groupe', s.warnings.notify, (v) => { s.warnings.notify = v; }),
          field({ label: 'Message d’avertissement', control: ta(s.warnings.text, (v) => { s.warnings.text = v; }) }),
          field({ label: 'Message de retrait', control: ta(s.warnings.removeText, (v) => { s.warnings.removeText = v; }) }))),
      section('welcome', 'Message d’accueil', 'Envoyé à l’arrivée de nouveaux membres. Variables : {membres} {groupe} {regles}.', 'handshake',
        field({ label: 'Message', control: ta(s.welcome.text, (v) => { s.welcome.text = v; }, 3) }),
        field({ label: 'Règles du groupe (ajoutées au message)', control: rules })),
      section('goodbye', 'Message de départ', 'Envoyé quand un membre quitte le groupe. Variable : {membre}.', 'logout',
        field({ label: 'Message', control: ta(s.goodbye.text, (v) => { s.goodbye.text = v; }) })),
      section('protect', 'Protection du groupe', 'Rétablit automatiquement ce qui est modifié hors de KEWA. L’état de référence est celui du groupe à l’enregistrement.', 'lock',
        toggle('Nom du groupe', s.protect.subject, (v) => { s.protect.subject = v; }),
        toggle('Description', s.protect.description, (v) => { s.protect.description = v; }),
        toggle('Réglages (envoi et modification des infos)', s.protect.settings, (v) => { s.protect.settings = v; })));
    const master = toggle('Modération automatique active sur ce groupe', enabled, (v) => { enabled = v; });
    const exempt = toggle('Ne jamais sanctionner les administrateurs', s.exemptAdmins, (v) => { s.exemptAdmins = v; });
    const save = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      s.antiLink.allow = allow.read(); s.antiLink.deny = deny.read(); s.antiSpam.words = words.read(); s.welcome.rules = rules.read();
      const r = await api(`${base}/settings`, { method: 'PUT', body: { enabled, settings: s } });
      d.settings = r.settings; d.enabled = r.enabled; d.managed = true;
      toast('Règles enregistrées et appliquées immédiatement.', 'ok');
      if (r.warning) toast(r.warning, 'err', 9000);
    }) } }, icon('check', 's'), 'Enregistrer les règles');
    return h('div.stack',
      h('div.card.row.between.wrap.mod-master', h('div.stack.xs', master, exempt), d.managed ? h('span.tiny.faint', 'Réglages propres à ce groupe') : h('span.tag.gold', 'Pas encore configuré')),
      form,
      h('div.savebar', h('span.tiny.muted', 'Les changements s’appliquent dès l’enregistrement, uniquement à ce groupe.'), save));
  }

  // --- Membres ---
  function membersTab() {
    const g = d.group;
    const warnOf = (p) => d.warnings.find((w) => [user(p.phoneNumber), user(p.id), user(p.lid)].includes(user(w.member)));
    let q = '';
    let filter = 'all';
    const picked = new Set();
    const list = h('div.member-list');
    const bar = h('div.selbar', { hidden: true });
    const result = async (btn, action, jids, ok) => busy(btn, async () => {
      const r = await run(action, { participants: jids });
      const res = r.result.results || [];
      const bad = res.filter((x) => !x.ok);
      if (!bad.length) toast(ok, 'ok');
      else modal({ title: bad.length === res.length ? 'Action refusée par WhatsApp' : 'Action partiellement réussie', body: h('ul.result-list', res.map((x) => h('li', { class: x.ok ? 'ok' : 'err' }, icon(x.ok ? 'check' : 'x', 's'), h('b', phone(user(x.jid))), ' — ', x.ok ? 'effectué' : x.message))), actions: [{ label: 'Fermer', kind: 'primary' }] });
      picked.clear(); await load(true);
    });
    const ask = async (btn, action, jids, title, message, ok, danger) => { if (await confirmDialog({ title, message, confirm: title, danger })) result(btn, action, jids, ok); };
    function paintList() {
      const rows = g.participants
        .filter((p) => filter === 'all' || (filter === 'admins' ? p.admin : filter === 'warned' ? !!warnOf(p) : !p.admin))
        .filter((p) => !q || who(p).replace(/\s/g, '').includes(q.replace(/\s/g, '')) || user(p.id).includes(q))
        .sort((a, b) => (b.superAdmin - a.superAdmin) || (b.admin - a.admin));
      fill(list, rows.length ? rows.map((p) => {
        const w = warnOf(p);
        const box = h('input', { type: 'checkbox', 'aria-label': `Sélectionner ${who(p)}`, checked: picked.has(p.id), disabled: p.superAdmin, on: { change: (e) => { if (e.target.checked) picked.add(p.id); else picked.delete(p.id); paintBar(); } } });
        return h('div.member-row', { class: p.admin ? 'is-admin' : '' },
          box,
          h('span.m-ava', who(p).replace(/[^\dA-Za-z]/g, '').slice(-2)),
          h('div.min0', h('div.ellipsis', h('b', who(p))), h('div.row.wrap.gap-s',
            p.superAdmin ? h('span.tag.gold', icon('crown', 's'), 'Créateur') : p.admin ? h('span.tag.ok', 'Admin') : h('span.tiny.faint', 'Membre'),
            w ? h('span.tag.warn', `${w.count} avert.`) : null)),
          h('div.m-actions', [
            p.superAdmin ? null : p.admin
              ? h('button.btn.sm.ghost', { title: 'Retirer le rôle d’administrateur', on: { click: (e) => ask(e.currentTarget, 'demote', [p.id], 'Rétrograder', `${who(p)} ne sera plus administrateur.`, 'Rôle d’administrateur retiré.') } }, icon('user-minus', 's'), h('span.hide-sm', 'Rétrograder'))
              : h('button.btn.sm.ghost', { title: 'Nommer administrateur', on: { click: (e) => ask(e.currentTarget, 'promote', [p.id], 'Nommer admin', `${who(p)} deviendra administrateur du groupe.`, 'Membre nommé administrateur.') } }, icon('crown', 's'), h('span.hide-sm', 'Admin')),
            p.superAdmin ? null : h('button.btn.sm.ghost.danger-text', { title: 'Retirer du groupe', on: { click: (e) => ask(e.currentTarget, 'remove', [p.id], 'Retirer du groupe', `${who(p)} sera retiré de « ${g.subject} ».`, 'Membre retiré.', true) } }, icon('user-x', 's'), h('span.hide-sm', 'Retirer'))]));
      }) : empty({ icon: 'users', title: 'Aucun membre', text: 'Aucun membre ne correspond à ce filtre.' }));
    }
    function paintBar() {
      bar.hidden = !picked.size;
      fill(bar, h('b.small', `${picked.size} sélectionné(s)`),
        h('button.btn.sm', { on: { click: (e) => ask(e.currentTarget, 'promote', [...picked], 'Nommer admin', `${picked.size} membre(s) deviendront administrateurs.`, 'Membres nommés administrateurs.') } }, icon('crown', 's'), 'Nommer admin'),
        h('button.btn.sm', { on: { click: (e) => ask(e.currentTarget, 'demote', [...picked], 'Rétrograder', `${picked.size} membre(s) ne seront plus administrateurs.`, 'Rôles retirés.') } }, icon('user-minus', 's'), 'Rétrograder'),
        h('button.btn.sm.danger', { on: { click: (e) => ask(e.currentTarget, 'remove', [...picked], 'Retirer du groupe', `${picked.size} membre(s) seront retirés de « ${g.subject} ».`, 'Membres retirés.', true) } }, icon('user-x', 's'), 'Retirer'),
        h('button.btn.sm.ghost', { on: { click: () => { picked.clear(); paintList(); paintBar(); } } }, 'Annuler'));
    }
    const addBox = input({ placeholder: '+241 07 12 34 56, +33 6 12 34 56 78', inputmode: 'tel', 'aria-label': 'Numéros à ajouter' });
    const addBtn = h('button.btn.sm.primary', { on: { click: (e) => {
      const nums = addBox.value.split(/[,;\n]/).map((x) => x.replace(/[^\d]/g, '').replace(/^00/, '')).filter((x) => x.length >= 8 && x.length <= 15);
      if (!nums.length) { toast('Saisissez au moins un numéro international (indicatif pays inclus).', 'err'); addBox.focus(); return; }
      result(e.currentTarget, 'add', nums, `${nums.length} membre(s) ajouté(s).`).then(() => { addBox.value = ''; });
    } } }, icon('user-plus', 's'), 'Ajouter');
    paintList();
    return h('div.stack',
      h('div.card.stack.s', h('b.small', 'Ajouter des membres'), h('div.row.wrap.add-row', addBox, addBtn),
        h('p.tiny.faint', 'WhatsApp peut refuser un ajout direct si la personne n’accepte les groupes que sur invitation (code 403) : partagez alors le lien d’invitation (onglet Groupe).')),
      h('div.row.wrap.mod-tools',
        h('div.input-wrap.mod-search', icon('search', 's'), h('input.input', { type: 'search', placeholder: 'Rechercher un numéro…', 'aria-label': 'Rechercher un membre', on: { input: (e) => { q = e.target.value.trim(); paintList(); } } })),
        seg([['all', 'Tous'], ['admins', 'Admins'], ['members', 'Membres'], ['warned', 'Avertis']], filter, (v) => { filter = v; paintList(); })),
      bar, list);
  }

  // --- Messages récents ---
  function messagesTab() {
    const list = d.recent || [];
    return h('div.stack',
      h('p.tiny.faint', 'Derniers messages reçus par ce numéro depuis le démarrage de KEWA (conservés en mémoire uniquement, 60 au plus). WhatsApp ne fournit pas l’historique complet à un appareil lié.'),
      list.length ? h('div.msg-list', list.map((m) => {
        const row = h('div.msg-row', { class: m.deleted ? 'deleted' : '' },
          h('div.min0.stack.xxs', h('div.row.wrap.gap-s', h('b.small', m.pushName || phone(user(m.senderPhone || m.sender))), h('span.tiny.faint', m.ts ? ago(new Date(m.ts * 1000).toISOString()) : '')),
            h('div.small.msg-text', m.deleted ? 'Message supprimé' : (m.text || `[${m.type || 'média'}]`))),
          !m.deleted && !m.fromMe ? h('button.btn.sm.ghost.danger-text', { 'aria-label': 'Supprimer pour tous', on: { click: async (e) => {
            const btn = e.currentTarget;
            if (!(await confirmDialog({ title: 'Supprimer ce message ?', message: 'Le message sera supprimé pour tous les membres du groupe.', confirm: 'Supprimer', danger: true }))) return;
            busy(btn, async () => { await run('delete', { key: { id: m.key.id, participant: m.key.participant || m.sender, fromMe: false } }); m.deleted = true; row.classList.add('deleted'); btn.remove(); row.querySelector('.msg-text').textContent = 'Message supprimé'; toast('Message supprimé pour tous.', 'ok'); });
          } } }, icon('trash', 's'), h('span.hide-sm', 'Supprimer')) : null);
        return row;
      })) : empty({ icon: 'chat', title: 'Aucun message récent', text: 'Les messages du groupe s’afficheront ici dès leur réception.' }));
  }

  // --- Avertissements ---
  function warningsTab() {
    const max = d.settings.warnings.max;
    const reset = (member, all) => (e) => busy(e.currentTarget, async () => {
      await api(`${base}/warnings/reset`, { method: 'POST', body: all ? { all: true } : { member } });
      d.warnings = all ? [] : d.warnings.filter((w) => w.member !== member);
      toast('Avertissements remis à zéro.', 'ok'); paintHead(); paint();
    });
    if (!d.warnings.length) return empty({ icon: 'warn', title: 'Aucun avertissement', text: 'Les avertissements donnés automatiquement apparaîtront ici avec leurs raisons.' });
    return h('div.stack',
      h('div.row.between.wrap', h('span.small.muted', `Sanction à ${max || '∞'} avertissement(s) · remise à zéro après ${d.settings.warnings.resetDays || '∞'} jour(s).`),
        h('button.btn.sm.ghost', { on: { click: reset(null, true) } }, icon('refresh', 's'), 'Tout remettre à zéro')),
      h('div.warn-list', d.warnings.map((w) => h('div.card.warn-row',
        h('div.row.between.wrap', h('div.min0', h('b', w.name || phone(user(w.member))), h('div.tiny.faint', w.name ? phone(user(w.member)) : '', w.lastAt ? ` · dernier ${ago(w.lastAt)}` : '')),
          h('div.row', h('span.warn-count', { class: max && w.count >= max - 1 ? 'hot' : '' }, `${w.count}${max ? ` / ${max}` : ''}`), h('button.btn.sm.ghost', { on: { click: reset(w.member) } }, 'Remettre à zéro'))),
        max ? h('div.progress.thin', h('div', { style: { width: `${Math.min(100, (w.count / max) * 100)}%` } })) : null,
        h('ul.tiny.muted.reasons', (w.reasons || []).slice(-5).reverse().map((r) => h('li', r.reason, r.at ? ` · ${dateTime(r.at)}` : '')))))));
  }

  // --- Paramètres et actions du groupe ---
  function groupTab() {
    const g = d.group;
    const setting = (label, hint, value, action) => {
      const t = toggle(label, value, async (v) => {
        t.input.disabled = true;
        try { await run(action, { on: v }); toast('Réglage du groupe modifié.', 'ok'); await load(true); }
        catch (e) { t.input.checked = !v; toastError(e); }
        finally { t.input.disabled = false; }
      });
      return h('div.set-row', t, hint ? h('p.tiny.faint', hint) : null);
    };
    const subject = input({ value: g.subject, maxlength: 100, 'aria-label': 'Nom du groupe' });
    const desc = textarea({ value: g.desc || '', rows: 3, maxlength: 2048, 'aria-label': 'Description du groupe' });
    const eph = select(EPHEMERAL, g.ephemeralDuration || 0, { 'aria-label': 'Messages éphémères' });
    const invite = h('div.stack.xs');
    const requests = h('div.stack.xs');
    const pollQ = input({ maxlength: 255, placeholder: 'Question du sondage' });
    const pollOpts = listEditor(['', ''], { placeholder: 'Option', max: 12 });
    const multi = toggle('Plusieurs réponses possibles', false);
    const ann = textarea({ rows: 3, maxlength: 4000, placeholder: 'Message envoyé dans le groupe par le numéro KEWA' });
    const showInvite = (code) => fill(invite, h('div.invite', h('code.ellipsis', `https://chat.whatsapp.com/${code}`), h('button.btn.sm', { on: { click: () => copy(`https://chat.whatsapp.com/${code}`) } }, icon('copy', 's'), 'Copier')));
    const loadRequests = (btn) => busy(btn, async () => {
      const r = await run('requests');
      const list = r.result.requests || [];
      fill(requests, list.length ? list.map((x) => h('div.row.between.wrap.req-row', h('span', h('b', phone(user(x.phoneNumber || x.jid))), x.requestedAt ? h('span.tiny.faint', ` · ${ago(new Date(x.requestedAt * 1000).toISOString())}`) : null),
        h('div.row', h('button.btn.sm.primary', { on: { click: (e) => busy(e.currentTarget, async () => { await run('approve', { participants: [x.jid] }); toast('Demande acceptée.', 'ok'); loadRequests(); }) } }, 'Accepter'),
          h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, async () => { await run('reject', { participants: [x.jid] }); toast('Demande refusée.', 'ok'); loadRequests(); }) } }, 'Refuser'))))
        : h('p.small.muted', 'Aucune demande en attente.'));
    });
    return h('div.group-grid',
      h('section.card.stack.s', h('h3', icon('edit', 's'), 'Informations'),
        field({ label: 'Nom du groupe', control: subject }),
        h('div.row.end', h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await run('subject', { subject: subject.value }); toast('Nom du groupe modifié.', 'ok'); await load(true); }) } }, 'Enregistrer le nom')),
        field({ label: 'Description', control: desc }),
        h('div.row.end', h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await run('description', { description: desc.value }); toast('Description modifiée.', 'ok'); }) } }, 'Enregistrer la description'))),
      h('section.card.stack.s', h('h3', icon('sliders', 's'), 'Paramètres du groupe'),
        setting('Seuls les admins envoient des messages', 'Verrouille la discussion (annonces).', g.announce, 'announce'),
        setting('Seuls les admins modifient les infos', 'Nom, photo, description.', g.restrict, 'restrict'),
        setting('Les membres peuvent ajouter des participants', null, g.memberAddMode, 'memberAddMode'),
        setting('Approuver les nouvelles adhésions', 'Les demandes via lien attendent une validation.', g.joinApprovalMode, 'joinApproval'),
        field({ label: 'Messages éphémères', control: h('div.row.wrap', eph, h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await run('ephemeral', { seconds: Number(eph.value) }); toast('Messages éphémères modifiés.', 'ok'); }) } }, 'Appliquer')) })),
      h('section.card.stack.s', h('h3', icon('link', 's'), 'Invitation et demandes'),
        h('div.row.wrap',
          h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { const r = await run('inviteCode'); showInvite(r.result.code); }, 'Chargement…') } }, icon('link', 's'), 'Afficher le lien'),
          h('button.btn.sm.ghost', { on: { click: async (e) => { const btn = e.currentTarget; if (await confirmDialog({ title: 'Réinitialiser le lien ?', message: 'L’ancien lien d’invitation cessera de fonctionner.', confirm: 'Réinitialiser', danger: true })) busy(btn, async () => { const r = await run('revokeInvite'); showInvite(r.result.code); toast('Nouveau lien créé ; l’ancien est désactivé.', 'ok'); }); } } }, icon('refresh', 's'), 'Réinitialiser')),
        invite,
        h('div.row.wrap', h('button.btn.sm', { on: { click: (e) => loadRequests(e.currentTarget) } }, icon('inbox', 's'), 'Voir les demandes d’adhésion')),
        requests),
      h('section.card.stack.s', h('h3', icon('megaphone', 's'), 'Annonce'),
        ann,
        h('div.row.end', h('button.btn.sm.primary', { on: { click: (e) => { if (!ann.value.trim()) { ann.focus(); return; } busy(e.currentTarget, async () => { await api(`${base}/message`, { method: 'POST', body: { text: ann.value } }); ann.value = ''; toast('Annonce envoyée.', 'ok'); }); } } }, icon('send', 's'), 'Envoyer'))),
      h('section.card.stack.s', h('h3', icon('poll', 's'), 'Sondage'),
        pollQ, pollOpts, multi,
        h('div.row.end', h('button.btn.sm.primary', { on: { click: (e) => {
          const values = pollOpts.read();
          if (!pollQ.value.trim() || values.length < 2) { toast('Une question et au moins 2 options sont nécessaires.', 'err'); return; }
          busy(e.currentTarget, async () => { await api(`${base}/poll`, { method: 'POST', body: { name: pollQ.value, values, selectableCount: multi.input.checked ? values.length : 1 } }); pollQ.value = ''; toast('Sondage envoyé.', 'ok'); });
        } } }, icon('send', 's'), 'Envoyer le sondage'))),
      h('section.card.stack.s.danger-zone', h('h3', icon('logout', 's'), 'Quitter le groupe'),
        h('p.small.muted', 'Le numéro KEWA quittera ce groupe : la modération s’arrêtera pour ce groupe.'),
        h('div.row.end', h('button.btn.sm.danger', { on: { click: async (e) => { const btn = e.currentTarget; if (await confirmDialog({ title: 'Quitter ce groupe ?', message: `Le numéro ${phone(number)} quittera « ${g.subject} ». Il faudra y être ré-ajouté par un administrateur.`, confirm: 'Quitter le groupe', danger: true })) busy(btn, async () => { await run('leave'); toast('Le numéro a quitté le groupe.', 'ok'); go(back); }); } } }, 'Quitter le groupe'))));
  }

  const refresh = debounce(() => load(), 700);
  // Mise à jour en direct : nouvelles actions de modération sur ce groupe.
  ctx.cleanup(on('moderation', (e) => {
    if (e.number !== number || e.group_jid !== jid || !d) return;
    stale = true;
    // L'onglet Règles n'est jamais redessiné automatiquement (modifications en cours conservées).
    if (['warnings', 'messages'].includes(tab)) refresh();
  }));
  load();
  root.pageTitle = 'Groupe';
  return root;
}
