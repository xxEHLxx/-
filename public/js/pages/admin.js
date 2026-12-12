// Administration : chaque onglet n'apparaît qu'avec la permission correspondante (vérifiée aussi côté serveur).
import { h, icon, link, api, busy, modal, toast, toastError, confirmDialog, can, store, num, ago, dateTime, debounce, fill, add, clear } from '../core.js';
import { agentsPanel } from './admin-agents.js';
import { pageHead, tabs, field, input, textarea, select, toggle, seg, avatar, tag, PUB, empty, errorBox } from '../ui.js';

const SCOPE_LABEL = { module: 'Modules', feature: 'Fonctionnalités', category: 'Catégories', tool: 'Outils' };

export default async function admin(ctx) {
  const defs = [
    can('agents.curate') && ['propositions', 'Propositions IA', 'sparkles'],
    can('agents.curate') && ['agents', 'Agents', 'bot'],
    can('marketplace.moderate') && ['moderation', 'Modération', 'shield'],
    can('users.manage') && ['comptes', 'Comptes', 'users'],
    can('identity.manage') && ['vocabulaire', 'Vocabulaire', 'globe'],
    can('users.manage') && ['plateforme', 'Plateforme', 'settings'],
    can('audit.read') && ['audit', 'Journal d’audit', 'history']
  ].filter(Boolean);
  let current = defs.some(([k]) => k === ctx.query.get('onglet')) ? ctx.query.get('onglet') : defs[0][0];
  const body = h('div');

  // ---------- Modération ----------
  async function moderation() {
    const { items } = await api('/api/admin/moderation');
    if (!items.length) return empty({ icon: 'shield-check', title: 'Rien à modérer', text: 'Les agents soumis à la publication apparaîtront ici.' });
    return h('div.stack', items.map((a) => {
      const note = textarea({ rows: 2, maxlength: 500, placeholder: 'Message à l’auteur (obligatoire pour refuser ou suspendre)' });
      const decide = (decision) => (e) => busy(e.currentTarget, async () => { await api(`/api/admin/moderation/${a.id}`, { method: 'POST', body: { decision, note: note.value || undefined } }); toast('Décision enregistrée.', 'ok'); show('moderation'); });
      return h('div.card', h('div.row.top', avatar(a.icon), h('div', { style: { flex: '1', 'min-width': '0' } }, h('h3', a.name), h('div.small.muted', `${a.tagline || ''} · par ${a.author} · ${ago(a.updatedAt)}`)), link(`/agents/${a.slug}`, { class: 'btn sm' }, 'Fiche')),
        h('dl.kv.small', { style: { margin: '12px 0' } }, h('dt', 'Mission'), h('dd', a.mission || '—'), h('dt', 'Description'), h('dd', a.description || '—'),
          h('dt', 'Outils'), h('dd', (a.tools || []).join(', ') || '—'), h('dt', 'Permissions'), h('dd', (a.permissions || []).join(', ')),
          h('dt', 'Consignes'), h('dd', h('div.small', { style: { 'white-space': 'pre-wrap', 'max-height': '160px', overflow: 'auto' } }, a.instructions || '—'))),
        note, h('div.row', { style: { 'margin-top': '10px' } }, h('button.btn.primary.sm', { on: { click: decide('approve') } }, icon('check', 's'), 'Publier'), h('button.btn.sm', { on: { click: decide('reject') } }, 'Refuser'), h('button.btn.danger.sm', { on: { click: decide('suspend') } }, 'Suspendre')));
    }));
  }

  // ---------- Comptes ----------
  async function accounts() {
    let q = '', page = 1;
    const box = h('div');
    const load = async () => {
      const r = await api(`/api/admin/users?page=${page}${q ? `&q=${encodeURIComponent(q)}` : ''}`);
      fill(box, h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Compte'), h('th', 'Rôle'), h('th', 'Numéros max.'), h('th', 'Dernière connexion'), h('th', 'État'))),
        h('tbody', r.items.map((o) => {
          const self = String(o.id) === String(store.user.id);
          const role = select(Object.entries(r.roles), o.role, { disabled: self, 'aria-label': 'Rôle' });
          role.addEventListener('change', async () => { try { await api(`/api/admin/users/${o.id}`, { method: 'PATCH', body: { role: role.value } }); toast('Rôle mis à jour.', 'ok'); } catch (e) { toastError(e); role.value = o.role; } });
          const maxN = input({ type: 'number', min: 1, max: 20, value: o.max_numbers || '', placeholder: 'défaut', disabled: self, style: { width: '90px' } });
          maxN.addEventListener('change', async () => { try { await api(`/api/admin/users/${o.id}`, { method: 'PATCH', body: { maxNumbers: Number(maxN.value) } }); toast('Limite mise à jour.', 'ok'); } catch (e) { toastError(e); } });
          const dis = self ? h('span.faint.small', 'vous') : h('button.btn.sm', { class: o.disabled_at ? '' : 'ghost', on: { click: async (e) => {
            const disable = !o.disabled_at;
            if (disable && !(await confirmDialog({ title: `Désactiver ${o.email} ?`, message: 'Ses sessions sont fermées et ses numéros mis en pause (les sessions WhatsApp sont conservées).', confirm: 'Désactiver', danger: true }))) return;
            busy(e.currentTarget, async () => { await api(`/api/admin/users/${o.id}`, { method: 'PATCH', body: { disabled: disable } }); load(); });
          } } }, o.disabled_at ? 'Réactiver' : 'Désactiver');
          return h('tr', h('td', h('div', { style: { 'font-weight': '600' } }, o.name || '—'), h('div.tiny.faint', o.email), o.totp_enabled ? h('span.tag.ok', '2FA') : null), h('td', role), h('td', maxN), h('td.small', o.last_login_at ? ago(o.last_login_at) : 'jamais'), h('td', o.disabled_at ? h('span.tag.err', 'Désactivé') : h('span.tag.ok', 'Actif'), ' ', dis));
        })))),
        h('div.row.between', { style: { 'margin-top': '12px' } }, h('span.small.faint', `${num(r.total)} compte(s)`),
          h('div.row', h('button.btn.sm', { disabled: page <= 1, on: { click: () => { page--; load(); } } }, icon('chevron-left', 's')), h('span.small', `${page} / ${r.pages}`), h('button.btn.sm', { disabled: page >= r.pages, on: { click: () => { page++; load(); } } }, icon('chevron-right', 's')))));
    };
    await load();
    const search = h('input.input', { type: 'search', placeholder: 'Rechercher un nom ou un e-mail', on: { input: debounce((e) => { q = e.target.value.trim(); page = 1; load(); }, 300) } });
    return h('div.stack', search, box);
  }

  // ---------- Vocabulaire (moteur d'identité) ----------
  async function vocabulary() {
    const { vocabulary: v, aiReady } = await api('/api/identity/vocabulary');
    const refreshVocab = async () => { const r = await api('/api/identity/vocabulary'); store.vocab = r.vocabulary; show('vocabulaire'); };
    const row = (scope, key, it) => h('tr',
      h('td', h('div', { style: { 'font-weight': '600' } }, it.label), h('div.tiny.faint', it.functional || key), it.previousLabel ? h('div.tiny.faint', `avant : ${it.previousLabel}`) : null),
      h('td.small', it.origin || '—', it.rationale ? h('div.tiny.faint', it.rationale) : null),
      h('td', h('span.tag', { class: it.source === 'pending' ? 'warn' : it.source === 'manual' ? 'info' : 'brand' }, it.source === 'pending' ? 'à générer' : it.source === 'manual' ? 'manuel' : 'IA'), it.locked ? h('span.tag', { style: { 'margin-left': '4px' } }, icon('lock', 's'), 'verrouillé') : null),
      h('td', h('div.row', { style: { gap: '4px', 'flex-wrap': 'nowrap' } },
        aiReady ? h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, () => alternatives(scope, key, it)) } }, icon('spark', 's'), 'Alternatives') : null,
        h('button.btn.sm.ghost.icon-only', { 'aria-label': 'Renommer', on: { click: () => rename(scope, key, it) } }, icon('edit', 's')),
        it.locked ? h('button.btn.sm.ghost.icon-only', { 'aria-label': 'Déverrouiller', title: 'Permettre à l’IA de faire évoluer ce nom', on: { click: (e) => busy(e.currentTarget, async () => { await api('/api/identity/unlock', { method: 'POST', body: { scope, key } }); refreshVocab(); }) } }, icon('key', 's')) : null)));
    async function alternatives(scope, key, it) {
      const { proposals } = await api('/api/identity/alternatives', { method: 'POST', body: { scope, key, count: 4 } });
      const m = modal({ title: `Alternatives pour « ${it.label} »`, wide: true, body: proposals.length ? h('div.grid.cols-2', proposals.map((p) => h('div.card.tight', h('strong', p.label), p.tagline ? h('div.small.muted', p.tagline) : null,
        p.origin ? h('div.origin', { style: { 'margin-top': '6px' } }, icon('compass', 's'), p.origin) : null, p.rationale ? h('p.tiny.faint', { style: { 'margin-top': '6px' } }, p.rationale) : null,
        h('div.row', { style: { 'margin-top': '10px' } }, h('button.btn.sm.primary', { on: { click: (e) => busy(e.currentTarget, async () => { await api('/api/identity/apply', { method: 'POST', body: { scope, key, proposal: p, lock: true } }); m.close(); toast('Nom appliqué. L’ancien nom reste affiché quelque temps pour vos utilisateurs.', 'ok'); refreshVocab(); }) } }, 'Adopter'))))) : h('p.muted', 'Aucune proposition unique.') });
    }
    function rename(scope, key, it) {
      const l = input({ value: it.label, maxlength: 28 });
      modal({ title: 'Renommer', body: field({ label: 'Nouveau nom', control: l, hint: 'Unique, 2 à 28 caractères. Le nom sera verrouillé contre la régénération automatique.' }),
        actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', onClick: async (close) => { try { await api('/api/identity/rename', { method: 'PUT', body: { scope, key, label: l.value } }); close(); refreshVocab(); } catch (e) { toastError(e); } } }] });
    }
    async function evolution(btn) {
      await busy(btn, async () => {
        const targets = Object.entries(v.module).filter(([, it]) => !it.locked && it.source !== 'pending').map(([key]) => ({ scope: 'module', key }));
        if (!targets.length) return toast('Aucun module éligible (déjà verrouillés ou non générés).', 'info');
        const { proposals } = await api('/api/identity/evolution', { method: 'POST', body: { targets } });
        const m = modal({ title: 'Évolution proposée', wide: true, body: proposals.length ? h('div.list', proposals.map((p) => h('div.list-item', h('div.li-main', h('div.li-title', `${p.current || p.key} → ${p.proposal.label}`), h('div.li-meta', p.proposal.rationale || p.proposal.origin || '')),
          h('button.btn.sm', { on: { click: (e) => { const b = e.currentTarget; busy(b, async () => { await api('/api/identity/apply', { method: 'POST', body: { scope: p.scope, key: p.key, proposal: p.proposal } }); b.closest('.list-item').remove(); toast('Évolution appliquée.', 'ok'); }); } } }, 'Appliquer')))) : h('p.muted', 'Aucune évolution proposée.'),
          onClose: () => refreshVocab() });
      });
    }
    async function proposeCategories(btn) {
      await busy(btn, async () => {
        const { proposals } = await api('/api/identity/categories/propose', { method: 'POST' });
        modal({ title: 'Nouvelles catégories proposées', wide: true, body: proposals.length ? h('div.list', proposals.map((c) => h('div.list-item', h('div.timeline-icon', icon(c.glyph)), h('div.li-main', h('div.li-title', c.functional), h('div.li-meta', c.role)),
          h('button.btn.sm', { on: { click: (e) => { const b = e.currentTarget; busy(b, async () => { await api('/api/identity/categories', { method: 'POST', body: c }); b.closest('.list-item').remove(); toast('Catégorie créée et nommée.', 'ok'); }); } } }, 'Créer')))) : h('p.muted', 'L’IA ne voit pas de nouvelle catégorie utile pour le moment.'),
          onClose: () => refreshVocab() });
      });
    }
    return h('div.stack.l',
      h('div.notice', icon('globe'), h('div.small', 'Le moteur d’identité nomme modules, fonctionnalités, catégories et outils à partir de références gabonaises ; les agents portent un nom de marque « KEWA + mot anglais ». Les noms sont enregistrés et réutilisés ; un renommage garde la mémoire de l’ancien nom.')),
      aiReady ? h('div.actions', h('button.btn', { on: { click: (e) => busy(e.currentTarget, async () => { const r = await api('/api/identity/generate', { method: 'POST' }); toast(`${r.generated} identité(s) et ${r.agents} agent(s) nommé(s).`, 'ok'); refreshVocab(); }) } }, icon('spark', 's'), 'Générer les noms manquants'),
        h('button.btn', { on: { click: (e) => evolution(e.currentTarget) } }, icon('refresh', 's'), 'Faire évoluer les modules'),
        h('button.btn', { on: { click: (e) => proposeCategories(e.currentTarget) } }, icon('plus', 's'), 'Proposer des catégories')) : h('div.notice.warn', icon('alert'), h('div.small', 'IA non configurée : renommage manuel uniquement.')),
      ...Object.keys(SCOPE_LABEL).map((scope) => h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, SCOPE_LABEL[scope]),
        h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Nom'), h('th', 'Origine'), h('th', 'Source'), h('th', ''))), h('tbody', Object.entries(v[scope] || {}).map(([key, it]) => row(scope, key, it))))))));
  }

  // ---------- Plateforme ----------
  async function platform() {
    const p = await api('/api/admin/platform');
    const t = (key, label, hint) => { const el = toggle(label, !!p.settings[key], async (val) => { try { await api('/api/admin/platform', { method: 'PATCH', body: { [key]: val } }); toast('Réglage enregistré.', 'ok'); } catch (e) { toastError(e); el.input.checked = !val; } }); return h('div.field', el, h('div.hint', hint)); };
    const wa = Object.entries(p.whatsapp || {});
    return h('div.stack.l',
      h('div.grid.cols-4', [['Comptes', p.counts.owners], ['Agents', `${p.counts.published} publiés / ${p.counts.agents}`], ['Installations', `${p.counts.active} actives / ${p.counts.installs}`], ['Numéros', p.counts.numbers]].map(([k, v]) => h('div.card.tight', h('div.stat', h('span.k', k), h('span.v', { style: { 'font-size': '22px' } }, typeof v === 'number' ? num(v) : v))))),
      h('div.grid.cols-2',
        h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Réglages'),
          t('registrationOpen', 'Inscriptions ouvertes', 'Désactivé : seuls les comptes existants peuvent se connecter.'),
          t('maintenance', 'Mode maintenance', 'Les membres consultent mais ne modifient plus rien ; les agents continuent de répondre.')),
        h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Serveur'),
          h('dl.kv', h('dt', 'Mémoire'), h('dd', `${num(p.memory)} Mo`), h('dt', 'En service depuis'), h('dd', `${Math.floor(p.uptime / 3600)} h ${Math.floor((p.uptime % 3600) / 60)} min`),
            h('dt', 'Sessions WhatsApp'), h('dd', wa.length ? wa.map(([k, n]) => `${k} : ${n}`).join(' · ') : 'aucune'),
            h('dt', 'IA'), h('dd', p.ai.configured ? `${num(p.ai.calls)} appels · ${num(p.ai.failures)} échecs` : 'non configurée'),
            h('dt', 'En modération'), h('dd', num(p.counts.pending))))));
  }

  // ---------- Audit ----------
  async function audit() {
    const listEl = h('tbody');
    const more = h('div.row', { style: { 'justify-content': 'center', 'margin-top': '12px' } });
    let next = null;
    const load = async (append) => {
      const r = await api(`/api/admin/audit${append && next ? `?before=${next}` : ''}`);
      if (!append) clear(listEl);
      add(listEl, ...r.items.map((x) => h('tr', h('td.small.nowrap', dateTime(x.created_at)), h('td.small', x.actor || '—'), h('td', h('span.tag', x.action)), h('td.small.mono', x.target || ''), h('td.tiny.faint', JSON.stringify(x.details || {}).slice(0, 160)), h('td.tiny.faint', x.ip || ''))));
      next = r.next;
      fill(more, r.items.length >= 50 ? h('button.btn.sm', { on: { click: () => load(true) } }, 'Plus ancien') : '');
    };
    await load();
    return h('div', h('div.table-wrap', h('table.table', h('thead', h('tr', h('th', 'Date'), h('th', 'Acteur'), h('th', 'Action'), h('th', 'Cible'), h('th', 'Détails'), h('th', 'IP'))), listEl)), more);
  }

  const panels = { propositions: () => agentsPanel({ proposals: true }), agents: () => agentsPanel(), moderation, comptes: accounts, vocabulaire: vocabulary, plateforme: platform, audit };
  async function show(k) {
    current = k;
    history.replaceState({}, '', `/admin?onglet=${k}`);
    fill(body, h('div.skeleton', { style: { height: '240px' } }));
    try { fill(body, await panels[k]()); } catch (e) { fill(body, errorBox(e, () => show(k))); }
  }
  show(current);
  return h('div', pageHead({ title: 'Administration', lead: 'Agents, propositions de l’IA, modération, comptes, vocabulaire, plateforme et journal : chaque décision est tracée.' }), tabs(defs, current, show), body);
}
