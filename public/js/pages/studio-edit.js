// Atelier : conception d'un agent avec l'IA (besoin → configuration + identité), édition, amélioration, publication.
import { h, icon, link, api, stream, go, busy, modal, toast, toastError, copy, ago, vocab, store, can, fill, add, clear } from '../core.js';
import { pageHead, avatar, tag, PUB, VIS, field, input, textarea, select, seg, toggle, listEditor, empty, errorBox } from '../ui.js';

const ORIGIN = { province: 'Province', city: 'Ville', quarter: 'Quartier', park: 'Parc national', water: 'Eau', fauna: 'Faune', flora: 'Flore', culture: 'Culture', language: 'Langue' };
const STYLE = [['court', 'Court'], ['équilibré', 'Équilibré'], ['détaillé', 'Détaillé']];
const REPLY = [['always', 'Toujours'], ['business_hours', 'Pendant les horaires'], ['outside_hours', 'Hors horaires']];

export default async function studioEdit(ctx) {
  const id = ctx.params.id || null;
  const meta = await api('/api/studio');
  const kinds = Object.fromEntries(meta.kinds.map((k) => [k.key, k]));
  let agent = null, detail = null;
  if (id) { const r = await api(`/api/studio/agents/${id}`); agent = r.agent; detail = r.detail; }
  const models = await api('/api/ai/models').then((r) => r.models).catch(() => []);

  // État de travail (brouillon).
  const f = agent ? {
    name: agent.name, tagline: agent.tagline || '', description: agent.description || '', mission: agent.mission || '', kind: agent.kind, category: agent.category_key || '',
    capabilities: agent.capabilities || [], tools: agent.tools || [], groups: (agent.permissions || []).includes('groups.read'),
    personality: { tone: '', traits: [], greeting: '', style: 'équilibré', signature: '', ...(agent.personality || {}) }, instructions: agent.instructions || '',
    limits: { dailyReplies: 300, forbidden: [], notes: [], ...(agent.limits || {}) }, params: { temperature: 0.6, maxReplyChars: 900, replyMode: 'always', ...(agent.params || {}) },
    extraFields: (agent.config_schema || []).filter((x) => !(kinds[agent.kind] ? kinds[agent.kind].configKeys : []).includes(x.key)).map((x) => ({ key: x.key, label: x.label, type: x.type, hint: x.hint || '' })),
    icon: agent.icon || { glyph: 'spark', palette: 'foret' }, model: agent.model || '', knowledgeHint: agent.knowledge_hint || '',
    identity: agent.identity ? { origin: agent.identity.origin, origin_type: agent.identity.originType, rationale: agent.identity.rationale } : null
  } : {
    name: '', tagline: '', description: '', mission: '', kind: 'custom', category: '', capabilities: [], tools: ['knowledge_search', 'handoff_human'], groups: false,
    personality: { tone: '', traits: [], greeting: '', style: 'équilibré', signature: '' }, instructions: '', limits: { dailyReplies: 300, forbidden: [], notes: [] },
    params: { temperature: 0.6, maxReplyChars: 900, replyMode: 'always' }, extraFields: [], icon: { glyph: 'spark', palette: 'foret' }, model: '', knowledgeHint: '', identity: null
  };

  const root = h('div');
  const editorBox = h('div');
  let readers = {};

  // ---------- Étape 1 : besoin en langage naturel ----------
  function designStep() {
    const need = textarea({ rows: 5, maxlength: 2000, placeholder: 'Ex. : « Je tiens un salon de coiffure à Nzeng-Ayong. Je veux un agent qui donne mes tarifs, prend les rendez-vous du mardi au samedi et me prévient à chaque réservation. »' });
    const answers = textarea({ rows: 3, maxlength: 1500, placeholder: 'Vos réponses aux questions de l’IA…' });
    const qBox = h('div');
    const go1 = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      const r = await api('/api/studio/design', { method: 'POST', body: { request: need.value, answers: answers.value || undefined } });
      applyDraft(r.draft, r.identity);
      if (r.draft.questions.length) fill(qBox, h('div.notice', icon('info'), h('div.stack.s', h('strong', 'Pour affiner, l’IA aimerait savoir :'), h('ul.bullets', r.draft.questions.map((q) => h('li', icon('chevron-right'), q))),
        field({ label: 'Vos précisions', control: answers }), h('div', h('button.btn.sm', { on: { click: () => go1.click() } }, icon('refresh', 's'), 'Affiner la proposition')))));
      else clear(qBox);
      renderEditor();
      toast('Proposition prête : relisez et ajustez avant d’enregistrer.', 'ok');
      editorBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }) } }, icon('spark', 's'), 'Proposer une configuration');
    const manualKind = select([['', 'Partir d’un plan existant…'], ...meta.kinds.filter((k) => k.key !== 'custom').map((k) => [k.key, k.functional])], '');
    manualKind.addEventListener('change', () => {
      const k = kinds[manualKind.value]; if (!k) return;
      Object.assign(f, { kind: k.key, category: k.category, tools: [...k.tools], capabilities: [...k.capabilities], instructions: k.instructions, mission: f.mission || k.role, groups: k.groups });
      renderEditor(); toast(`Plan « ${k.functional} » appliqué.`, 'ok');
    });
    return h('div.card', h('div.card-head', h('div', h('h2', 'Décrivez votre besoin'), h('div.sub', 'L’IA comprend votre demande, choisit les bons outils, propose une identité et signale ce qui manque.'))),
      meta.ai ? h('div', field({ control: need }), h('div.row', go1, h('span.faint.small', 'ou'), h('div', { style: { 'min-width': '240px' } }, manualKind)), qBox)
        : h('div', h('div.notice.warn', icon('alert'), h('div', 'Assistant IA indisponible : partez d’un plan existant.')), h('div', { style: { height: '12px' } }), manualKind));
  }

  function applyDraft(d, ident) {
    Object.assign(f, {
      kind: d.kind, category: d.category, mission: d.mission, description: d.description, capabilities: d.capabilities, tools: d.tools, groups: d.groups,
      personality: { ...f.personality, ...d.personality }, instructions: d.instructions, limits: { ...f.limits, forbidden: d.limits.forbidden, notes: d.limits.notes },
      params: { ...f.params, temperature: d.params.temperature, maxReplyChars: d.params.maxReplyChars }, extraFields: d.extraFields
    });
    if (d.knowledgeIdeas.length) f.knowledgeHint = `À ajouter : ${d.knowledgeIdeas.join(', ')}`.slice(0, 200);
    if (ident) applyIdentity(ident);
  }
  function applyIdentity(p) {
    f.name = p.label; f.tagline = p.tagline || f.tagline;
    if (p.description && !f.description) f.description = p.description;
    if (p.personality) f.personality = { ...f.personality, ...Object.fromEntries(Object.entries(p.personality).filter(([, v]) => v && (!Array.isArray(v) || v.length))) };
    if (p.icon) f.icon = { glyph: p.icon.glyph || f.icon.glyph, palette: p.icon.palette || f.icon.palette };
    f.identity = { origin: p.origin, origin_type: p.origin_type, rationale: p.rationale };
  }

  // ---------- Éditeur ----------
  function collect() { for (const fn of Object.values(readers)) fn(); return f; }
  function renderEditor() {
    readers = {};
    const bind = (key, control, read) => { readers[key] = () => read(control); return control; };
    const name = bind('name', input({ value: f.name, maxlength: 40 }), (c) => { f.name = c.value.trim(); });
    const tagline = bind('tagline', input({ value: f.tagline, maxlength: 90 }), (c) => { f.tagline = c.value.trim(); });
    const description = bind('description', textarea({ value: f.description, rows: 3, maxlength: 800 }), (c) => { f.description = c.value.trim(); });
    const mission = bind('mission', textarea({ value: f.mission, rows: 3, maxlength: 600 }), (c) => { f.mission = c.value.trim(); });
    const kind = bind('kind', select(meta.kinds.map((k) => [k.key, k.functional]), f.kind), (c) => { f.kind = c.value; });
    const cats = Object.entries((store.vocab && store.vocab.category) || {}).map(([k, v]) => [k, v.label || v.functional]);
    const category = bind('category', select([['', '—'], ...cats], f.category), (c) => { f.category = c.value; });
    const caps = bind('caps', listEditor(f.capabilities, { placeholder: 'Ce que l’agent sait faire' }), (c) => { f.capabilities = c.read(); });
    const toolBoxes = meta.tools.map((t) => { const cb = h('input', { type: 'checkbox', checked: f.tools.includes(t.key), value: t.key }); return { cb, el: h('label.check', cb, h('div', h('div', vocab('tool', t.key).label || t.functional), h('div.tiny.faint', t.role))) }; });
    readers.tools = () => { f.tools = toolBoxes.filter((b) => b.cb.checked).map((b) => b.cb.value); };
    const groupsT = toggle('Peut travailler dans les groupes WhatsApp', f.groups); readers.groups = () => { f.groups = groupsT.input.checked; };
    const tone = bind('tone', input({ value: f.personality.tone || '', maxlength: 80, placeholder: 'ex. chaleureux et direct' }), (c) => { f.personality.tone = c.value.trim(); });
    const traits = bind('traits', listEditor(f.personality.traits || [], { placeholder: 'Trait de caractère', max: 6 }), (c) => { f.personality.traits = c.read(); });
    const greeting = bind('greeting', textarea({ value: f.personality.greeting || '', rows: 2, maxlength: 300 }), (c) => { f.personality.greeting = c.value.trim(); });
    let style = f.personality.style || 'équilibré'; readers.style = () => { f.personality.style = style; };
    const instructions = bind('instructions', textarea({ value: f.instructions, rows: 8, maxlength: 6000 }), (c) => { f.instructions = c.value.trim(); });
    const forbidden = bind('forbidden', listEditor(f.limits.forbidden || [], { placeholder: 'Sujet ou action interdits' }), (c) => { f.limits.forbidden = c.read(); });
    const notes = bind('notes', listEditor(f.limits.notes || [], { placeholder: 'Limite affichée sur la fiche' }), (c) => { f.limits.notes = c.read(); });
    const daily = bind('daily', input({ type: 'number', min: 10, max: 2000, value: f.limits.dailyReplies || 300 }), (c) => { f.limits.dailyReplies = Number(c.value) || 300; });
    const temp = bind('temp', input({ type: 'number', min: 0, max: 1.5, step: 0.1, value: f.params.temperature }), (c) => { f.params.temperature = Number(c.value); });
    const maxc = bind('maxc', input({ type: 'number', min: 120, max: 4000, value: f.params.maxReplyChars }), (c) => { f.params.maxReplyChars = Number(c.value); });
    const replyMode = bind('reply', select(REPLY, f.params.replyMode), (c) => { f.params.replyMode = c.value; });
    const model = bind('model', select([['', 'Modèle global de la plateforme'], ...models.map((m) => [m.id, m.name])], f.model), (c) => { f.model = c.value; });
    const khint = bind('khint', input({ value: f.knowledgeHint, maxlength: 200 }), (c) => { f.knowledgeHint = c.value.trim(); });

    // Champs de réglage supplémentaires
    const extraBox = h('div.stack.s');
    const extraRows = [];
    const addExtra = (x = { key: '', label: '', type: 'text', hint: '' }) => {
      const k = input({ value: x.key, placeholder: 'cle_technique', pattern: '[a-z][a-z0-9_]{1,30}' });
      const l = input({ value: x.label, placeholder: 'Libellé affiché' });
      const t = select([['text', 'Texte court'], ['textarea', 'Texte long'], ['number', 'Nombre'], ['toggle', 'Oui / non'], ['list', 'Liste']], x.type);
      const row = h('div.grid.cols-4', { style: { 'align-items': 'center' } }, k, l, t, h('button.btn.ghost.sm', { type: 'button', on: { click: () => { row.remove(); extraRows.splice(extraRows.indexOf(entry), 1); } } }, icon('x', 's'), 'Retirer'));
      const entry = { k, l, t, hint: x.hint };
      extraRows.push(entry); extraBox.appendChild(row);
    };
    f.extraFields.forEach(addExtra);
    readers.extra = () => { f.extraFields = extraRows.map((e) => ({ key: e.k.value.trim(), label: e.l.value.trim(), type: e.t.value, hint: e.hint || '' })).filter((e) => /^[a-z][a-z0-9_]{1,30}$/.test(e.key)); };

    // Apparence
    const preview = h('div');
    const paintPreview = () => fill(preview, avatar(f.icon, 'l'));
    paintPreview();
    const glyphs = h('div.chips', meta.glyphs.map((g) => h('button.chip', { type: 'button', 'aria-pressed': String(f.icon.glyph === g), 'aria-label': g, on: { click: (e) => { f.icon.glyph = g; for (const c of glyphs.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); paintPreview(); } } }, icon(g, 's'))));
    const palettes = h('div.chips', meta.palettes.map((p) => h('button.chip', { type: 'button', 'aria-pressed': String(f.icon.palette === p), on: { click: (e) => { f.icon.palette = p; for (const c of palettes.children) c.setAttribute('aria-pressed', String(c === e.currentTarget)); paintPreview(); } } }, h('span.avatar.s', { class: `pal-${p}`, style: { width: '18px', height: '18px', 'border-radius': '6px' } }), p)));

    const ident = f.identity && f.identity.origin ? h('div.origin', icon('compass', 's'), `${f.identity.origin}${f.identity.origin_type ? ` · ${ORIGIN[f.identity.origin_type] || ''}` : ''}`) : null;

    fill(editorBox, h('div.layout-2',
      h('div.stack.l',
        h('div.card', h('div.card-head', h('h2', 'Identité'), meta.ai ? h('button.btn.sm', { on: { click: identityDialog } }, icon('spark', 's'), 'Autres propositions') : null),
          h('div.row.top', preview, h('div', { style: { flex: '1', 'min-width': '220px' } }, field({ label: 'Nom', control: name, required: true }), field({ label: 'Accroche', control: tagline }))),
          ident, f.identity && f.identity.rationale ? h('p.small.muted', { style: { 'margin-top': '6px' } }, f.identity.rationale) : null,
          h('div', { style: { height: '10px' } }), field({ label: 'Pictogramme', control: glyphs }), field({ label: 'Couleurs', control: palettes })),
        h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Mission et description'),
          field({ label: 'Mission', control: mission, required: true, hint: 'Ce que l’agent doit accomplir, en une ou deux phrases.' }),
          field({ label: 'Description (fiche marketplace)', control: description, hint: '40 caractères minimum pour publier.' }),
          h('div.grid.cols-2', field({ label: 'Plan fonctionnel', control: kind }), field({ label: 'Catégorie', control: category })),
          field({ label: 'Capacités', control: caps })),
        h('div.card', h('h2', { style: { 'margin-bottom': '6px' } }, 'Outils'), h('p.small.muted', { style: { 'margin-bottom': '12px' } }, 'Les permissions demandées à l’installation découlent des outils choisis.'),
          h('div.grid.cols-2', toolBoxes.map((b) => b.el)), h('div', { style: { height: '12px' } }), groupsT),
        h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Personnalité et consignes'),
          h('div.grid.cols-2', field({ label: 'Ton', control: tone }), h('div.field', h('span.label', 'Style de réponse'), seg(STYLE, style, (v) => { style = v; }))),
          field({ label: 'Traits', control: traits }), field({ label: 'Message d’accueil', control: greeting }),
          field({ label: 'Consignes détaillées', control: instructions, hint: 'Écrites à la deuxième personne (« Tu… »). Les règles de sécurité de KEWA restent prioritaires.' })),
        h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Limites et paramètres'),
          field({ label: 'Interdits', control: forbidden }), field({ label: 'Limites affichées', control: notes }),
          h('div.grid.cols-3', field({ label: 'Réponses max. par jour', control: daily }), field({ label: 'Créativité (0 – 1,5)', control: temp }), field({ label: 'Longueur max. (caractères)', control: maxc })),
          h('div.grid.cols-2', field({ label: 'Répond', control: replyMode }), field({ label: 'Modèle IA', control: model })),
          field({ label: 'Connaissances conseillées', control: khint, hint: 'Affiché à l’installation pour guider l’utilisateur.' })),
        h('div.card', h('div.card-head', h('div', h('h2', 'Réglages demandés à l’installation'), h('div.sub', 'Champs supplémentaires que l’utilisateur remplira (en plus de ceux du plan).')), h('button.btn.sm', { type: 'button', on: { click: () => addExtra() } }, icon('plus', 's'), 'Ajouter un champ')), extraBox)),
      sidePanel()));
  }

  function sidePanel() {
    const saveBtn = h('button.btn.primary.block', { on: { click: (e) => busy(e.currentTarget, save) } }, icon('check', 's'), agent ? 'Enregistrer une nouvelle version' : 'Créer l’agent');
    const changelog = input({ maxlength: 200, placeholder: 'Ce qui change (facultatif)' });
    let bump = 'minor';
    async function save() {
      collect();
      const body = { ...f, limits: f.limits, extraFields: f.extraFields, identity: f.identity || undefined, model: f.model || null, changelog: changelog.value, bump };
      if (agent) { await api(`/api/studio/agents/${agent.id}`, { method: 'PATCH', body }); toast('Nouvelle version enregistrée.', 'ok'); ctx.rerender(); }
      else { const r = await api('/api/studio/agents', { method: 'POST', body }); toast('Agent créé. Installez-le pour le tester.', 'ok'); go(`/atelier/${r.agent.id}`); }
    }
    const coach = coachPanel();
    return h('div.stack.sticky',
      h('div.card', h('div.stack',
        agent ? h('div.row.between', tag(PUB, agent.publication_status), h('span.small.faint', `v${agent.version}`)) : null,
        agent && agent.moderation_note ? h('div.notice.warn', icon('info'), h('div.small', agent.moderation_note)) : null,
        agent ? field({ label: 'Note de version', control: changelog }) : null,
        agent ? seg([['patch', 'Correctif'], ['minor', 'Évolution'], ['major', 'Refonte']], bump, (v) => { bump = v; }) : null,
        saveBtn,
        agent && meta.ai ? h('button.btn.block', { on: { click: (e) => busy(e.currentTarget, improve) } }, icon('spark', 's'), 'Analyser et améliorer') : null,
        agent ? link(`/marketplace/${agent.slug}${agent.share_token && agent.visibility === 'shared' ? `?share=${agent.share_token}` : ''}`, { class: 'btn block' }, icon('eye', 's'), 'Voir la fiche et installer') : null)),
      agent ? visibilityCard() : null,
      agent && detail ? h('div.card', h('h3', { style: { 'margin-bottom': '8px' } }, 'Versions'), h('div.list', detail.versions.slice(0, 6).map((v) => h('div.list-item', h('span.tag.info', v.version), h('div.li-main', h('div.small', v.changelog || '—'), h('div.li-meta', ago(v.created_at))))))) : null,
      meta.ai ? coach : null);
  }

  function visibilityCard() {
    let vis = agent.visibility;
    const shareBox = h('div');
    const paintShare = () => fill(shareBox, agent.visibility === 'shared' && agent.share_token ? h('button.btn.sm.block', { on: { click: () => copy(`${location.origin}/marketplace/${agent.slug}?share=${agent.share_token}`) } }, icon('link', 's'), 'Copier le lien de partage') : '');
    paintShare();
    const apply = h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => {
      const r = await api(`/api/studio/agents/${agent.id}/visibility`, { method: 'POST', body: { visibility: vis } });
      agent = { ...agent, ...r.agent }; toast(vis === 'public' ? (r.agent.publication_status === 'published' ? 'Agent public.' : 'Soumis à la modération.') : 'Visibilité mise à jour.', 'ok'); ctx.rerender();
    }) } }, 'Appliquer');
    return h('div.card', h('h3', { style: { 'margin-bottom': '8px' } }, 'Visibilité'),
      can('agents.publish') ? h('div.stack.s', seg([['private', 'Privé'], ['shared', 'Lien'], ['public', 'Public']], vis, (v) => { vis = v; }), apply, shareBox,
        h('p.tiny.faint', `Actuellement : ${VIS[agent.visibility]}. Public = soumis à modération avant publication.`)) : h('p.small.muted', 'Votre rôle ne permet pas de publier.'));
  }

  async function identityDialog() {
    collect();
    const box = h('div', h('div.skeleton', { style: { height: '160px' } }));
    const m = modal({ title: 'Propositions d’identité', wide: true, body: box });
    try {
      const { proposals } = await api('/api/studio/identity', { method: 'POST', body: { functional: (kinds[f.kind] || {}).functional || 'Agent personnalisé', mission: f.mission || f.description || 'Agent WhatsApp', count: 4 } });
      fill(box, proposals.length ? h('div.grid.cols-2', proposals.map((p) => h('div.card.tight.link', { role: 'button', tabindex: '0', on: { click: () => choose(p), keydown: (e) => { if (e.key === 'Enter') choose(p); } } },
        h('div.row', avatar(p.icon && p.icon.glyph ? p.icon : f.icon, 's'), h('div', h('strong', p.label), h('div.small.muted', p.tagline || ''))),
        p.origin ? h('div.origin', { style: { 'margin-top': '8px' } }, icon('compass', 's'), p.origin) : null, p.rationale ? h('p.tiny.faint', { style: { 'margin-top': '6px' } }, p.rationale) : null)))
        : h('p.muted', 'Aucune proposition unique pour le moment. Réessayez.'));
    } catch (e) { fill(box, errorBox(e)); }
    async function choose(p) {
      if (agent) {
        try { await api(`/api/studio/agents/${agent.id}/identity`, { method: 'POST', body: { proposal: { ...p, glyph: p.icon && p.icon.glyph, palette: p.icon && p.icon.palette } } }); m.close(); toast('Nouvelle identité appliquée.', 'ok'); ctx.rerender(); }
        catch (e) { toastError(e); }
      } else { applyIdentity(p); m.close(); renderEditor(); }
    }
  }

  async function improve() {
    collect();
    const r = await api(`/api/studio/agents/${agent.id}/improve`, { method: 'POST' });
    const lvl = { manque: 'warn', risque: 'err', amélioration: 'info' };
    const hasPatch = Object.keys(r.patch).length;
    modal({ title: `Analyse : ${r.score}/100`, wide: true,
      body: h('div.stack', h('div.list', r.findings.map((x) => h('div.list-item', h('span.tag', { class: lvl[x.level] }, x.level), h('div.li-main', h('div.li-title', x.title), h('div.li-meta', x.detail))))),
        hasPatch ? h('div.notice', icon('spark'), h('div.small', `L’IA propose de modifier : ${Object.keys(r.patch).join(', ')}. Les changements seront visibles dans le formulaire avant enregistrement.`)) : null),
      actions: [{ label: 'Fermer', kind: 'ghost' }, ...(hasPatch ? [{ label: 'Appliquer au formulaire', kind: 'primary', onClick: (close) => {
        const p = r.patch;
        if (p.mission) f.mission = p.mission; if (p.instructions) f.instructions = p.instructions; if (p.capabilities) f.capabilities = p.capabilities;
        if (p.tools) f.tools = p.tools; if (p.forbidden) f.limits.forbidden = p.forbidden; if (p.greeting) f.personality.greeting = p.greeting;
        close(); renderEditor(); toast('Suggestions appliquées : relisez puis enregistrez.', 'ok');
      } }] : [])] });
  }

  function coachPanel() {
    const out = h('div.small', { style: { 'white-space': 'pre-wrap', 'max-height': '280px', 'overflow-y': 'auto' } });
    const q = input({ placeholder: 'Ex. : comment gérer les clients qui négocient ?', maxlength: 1500 });
    let ctrl = null;
    ctx.cleanup(() => ctrl && ctrl.abort());
    const ask = h('button.btn.sm', { type: 'submit' }, icon('send', 's'), 'Demander');
    const submit = async (e) => {
      e.preventDefault();
      if (!q.value.trim() || ctrl) return;
      collect();
      out.textContent = ''; ctrl = new AbortController(); ask.classList.add('loading');
      try {
        await stream('/api/studio/coach', { question: q.value, draft: { name: f.name, kind: f.kind, mission: f.mission, tools: f.tools, instructions: f.instructions.slice(0, 3000), personality: f.personality } }, (ev, d) => {
          if (ev === 'delta') out.textContent += d.text;
          if (ev === 'error') out.textContent += `\n\n${d.error}`;
          if (ev === 'done' && d.truncated) out.textContent += '\n\n(réponse incomplète)';
        }, ctrl.signal);
      } catch (x) { if (x.name !== 'AbortError') toastError(x); }
      finally { ctrl = null; ask.classList.remove('loading'); }
    };
    return h('div.card', h('h3', { style: { 'margin-bottom': '8px' } }, 'Conseiller IA'), h('p.tiny.faint', { style: { 'margin-bottom': '10px' } }, 'Posez une question sur la conception de l’agent : réponse en direct.'),
      h('form.stack.s', { on: { submit } }, q, ask), out);
  }

  const studioV = vocab('module', 'module.studio');
  add(root, 
    pageHead({ title: agent ? agent.name : 'Nouvel agent', back: { href: '/atelier', label: studioV.label }, lead: agent ? 'Chaque enregistrement crée une version. Vos installations suivent automatiquement votre dernière version.' : null }),
    agent ? null : designStep(),
    h('div', { style: { height: '20px' } }),
    editorBox);
  renderEditor();
  return root;
}
