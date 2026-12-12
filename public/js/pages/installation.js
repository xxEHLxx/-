// Agent installé : aperçu, réglages, numéro et portée, permissions, connaissances, bac d'essai, données, modèle IA.
import { h, icon, link, api, stream, go, busy, modal, toast, toastError, confirmDialog, num, ago, phone, vocab, store, dateTime, fill, add } from '../core.js';
import { pageHead, avatar, tag, INST, configForm, field, input, textarea, select, seg, toggle, listEditor, tabs, empty, barChart, activityItem, KNOW_KINDS, RECORD_TYPES, RECORD_STATUS, RECORD_STATUSES, errorBox } from '../ui.js';

const RISK = { low: ['faible', 'risk-low'], medium: ['modéré', 'risk-medium'], high: ['élevé', 'risk-high'] };

export default async function installation(ctx) {
  const id = ctx.params.id;
  let inst = (await api(`/api/installations/${id}`)).installation;
  const play = vocab('feature', 'feature.playground');
  const TABS = [['apercu', 'Aperçu', 'gauge'], ['reglages', 'Réglages', 'sliders'], ['numero', 'Numéro et portée', 'phone'], ['permissions', 'Permissions', 'lock'],
    ['connaissances', 'Connaissances', 'book'], ['essai', play.label, 'chat'], ['donnees', 'Données', 'inbox'], ['modele', 'Modèle IA', 'cpu']];
  let current = TABS.some(([k]) => k === ctx.query.get('onglet')) ? ctx.query.get('onglet') : 'apercu';
  const body = h('div');
  const head = h('div');

  const reload = async () => { inst = (await api(`/api/installations/${id}`)).installation; paintHead(); };
  function paintHead() {
    const actions = [];
    if (inst.updateAvailable) actions.push(h('button.btn', { on: { click: (e) => busy(e.currentTarget, async () => { inst = (await api(`/api/installations/${id}/upgrade`, { method: 'POST' })).installation; toast(`Mis à jour en version ${inst.version}.`, 'ok'); paintHead(); show(current); }) } }, icon('refresh', 's'), `Passer en ${inst.latestVersion}`));
    if (inst.status === 'active') actions.push(h('button.btn', { on: { click: (e) => setStatus(e.currentTarget, 'paused') } }, icon('pause', 's'), 'Suspendre'));
    else actions.push(h('button.btn.primary', { on: { click: (e) => setStatus(e.currentTarget, 'active') } }, icon('play', 's'), 'Activer'));
    actions.push(h('button.btn.ghost', { on: { click: uninstall } }, icon('trash', 's'), 'Désinstaller'));
    fill(head, 
      pageHead({ title: inst.name, back: { href: '/mes-agents', label: vocab('module', 'module.workspace').label }, actions }),
      h('div.row', { style: { 'margin-top': '-12px', 'margin-bottom': '18px' } }, avatar(inst.icon, 's'), tag(INST, inst.status),
        h('span.small.muted', inst.name !== inst.agentName ? `${inst.agentName} · ` : '', `version ${inst.version}`),
        inst.connection ? h('span.small.muted.row', { style: { gap: '4px' } }, icon('phone', 's'), phone(inst.connection)) : h('span.tag.warn', 'Aucun numéro'),
        inst.agentSlug ? link(`/agents/${inst.agentSlug}`, { class: 'small' }, 'Fiche marketplace') : null),
      inst.agentSuspended ? h('div.notice.err', { style: { 'margin-bottom': '16px' } }, icon('alert'), h('div', 'Cet agent a été suspendu par la modération : il ne répond plus. Vous pouvez le désinstaller.')) : null);
  }
  async function setStatus(btn, status) {
    await busy(btn, async () => {
      try { inst = (await api(`/api/installations/${id}`, { method: 'PATCH', body: { status } })).installation; toast(status === 'active' ? 'Agent activé.' : 'Agent suspendu.', 'ok'); paintHead(); }
      catch (e) { if (e.code === 'not_ready') { modal({ title: 'Encore quelques étapes', body: h('ul.bullets', (e.data.problems || []).map((p) => h('li', icon('info'), p))), actions: [{ label: 'Compris', kind: 'primary' }] }); } else throw e; }
    });
  }
  async function uninstall() {
    if (!(await confirmDialog({ title: 'Désinstaller cet agent ?', message: 'Sa configuration, ses connaissances et ses conversations seront supprimées. Les données déjà produites (commandes, réservations…) liées à cette installation seront aussi effacées.', confirm: 'Désinstaller', danger: true }))) return;
    try { await api(`/api/installations/${id}`, { method: 'DELETE' }); toast('Agent désinstallé.', 'ok'); go('/mes-agents'); } catch (e) { toastError(e); }
  }

  const panels = { apercu: overview, reglages: settings, numero: scope, permissions, connaissances: knowledge, essai: playground, donnees: data, modele: model };
  let panelCleanup = null;
  async function show(k) {
    current = k;
    history.replaceState({}, '', `/mes-agents/${id}${k === 'apercu' ? '' : `?onglet=${k}`}`);
    if (panelCleanup) { panelCleanup(); panelCleanup = null; }
    fill(body, h('div.skeleton', { style: { height: '220px' } }));
    try { const el = await panels[k]((fn) => { panelCleanup = fn; }); if (current === k) fill(body, el); }
    catch (e) { fill(body, errorBox(e, () => show(k))); }
  }
  ctx.cleanup(() => panelCleanup && panelCleanup());

  // ---------- Aperçu ----------
  async function overview() {
    const [stats, act] = await Promise.all([api(`/api/activity/stats?installation=${id}&days=14`), api(`/api/activity?installation=${id}&limit=10`)]);
    const problems = [];
    if (inst.missing.length) problems.push(['Réglages à compléter', inst.missing.join(', '), 'reglages']);
    if (!inst.connection) problems.push(['Aucun numéro relié', 'Choisissez le numéro WhatsApp sur lequel l’agent répond.', 'numero']);
    if (!inst.knowledgeCount && inst.tools.some((t) => t.key === 'knowledge_search')) problems.push(['Aucune connaissance', inst.knowledgeHint || 'Ajoutez les informations utiles à l’agent.', 'connaissances']);
    const t = stats.totals;
    return h('div.stack.l',
      problems.length ? h('div.card', h('h2', { style: { 'margin-bottom': '10px' } }, 'Pour que l’agent soit prêt'), h('div.list', problems.map(([a, b, k]) => h('div.list-item', h('div.timeline-icon.warn', icon('alert')), h('div.li-main', h('div.li-title', a), h('div.li-meta', b)), h('button.btn.sm', { on: { click: () => switchTo(k) } }, 'Ouvrir'))))) : h('div.notice.ok', icon('check'), h('div', inst.status === 'active' ? 'L’agent est configuré et actif.' : 'La configuration est complète : vous pouvez activer l’agent.')),
      h('div.grid.cols-4', [['Messages reçus · 14 j', t.messages_in], ['Réponses envoyées', t.messages_out], ['Actions d’outils', t.tool_calls], ['Erreurs', t.errors]].map(([k, v]) => h('div.card.tight', h('div.stat', h('span.k', k), h('span.v', num(v)))))),
      h('div.card', h('div.card-head', h('h2', 'Messages reçus par jour')), barChart(stats.series)),
      h('div.grid.cols-2',
        h('div.card', h('h2', { style: { 'margin-bottom': '10px' } }, 'Mission'), h('p', inst.mission), inst.capabilities.length ? h('ul.bullets', { style: { 'margin-top': '12px' } }, inst.capabilities.map((c) => h('li', icon('check'), c))) : null),
        h('div.card', h('div.card-head', h('h2', 'Activité'), link(`/activite?installation=${id}`, { class: 'btn ghost sm' }, 'Tout voir')), act.items.length ? h('div.list', act.items.map(activityItem)) : h('p.muted.small', 'Aucun événement pour le moment.'))));
  }

  // ---------- Réglages ----------
  async function settings() {
    const name = input({ value: inst.name, maxlength: 60 });
    const form = configForm(inst.configSchema, inst.config, { missing: inst.missing });
    const save = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      const r = await api(`/api/installations/${id}`, { method: 'PATCH', body: { name: name.value, config: form.read() } });
      inst = r.installation; toast('Réglages enregistrés.', 'ok'); paintHead();
      if (!inst.missing.length && inst.status === 'setup' && inst.connection) toast('Tout est prêt : vous pouvez activer l’agent.', 'info');
      show('reglages');
    }) } }, icon('check', 's'), 'Enregistrer');
    return h('div.card', h('div.card-head', h('div', h('h2', 'Réglages de l’agent'), h('div.sub', 'Ces informations sont propres à cette installation.'))),
      field({ label: 'Nom dans votre espace', control: name }), h('hr.divider'),
      inst.configSchema.length ? form : h('p.muted', 'Cet agent n’a pas de réglage particulier.'),
      h('div.row', { style: { 'justify-content': 'flex-end' } }, save));
  }

  // ---------- Numéro et portée ----------
  async function scope() {
    const { connections } = await api('/api/connections');
    const sc = { chats: 'private', groups: [], contactsMode: 'all', contacts: [], trigger: 'always', keywords: [], ...(inst.scope || {}) };
    const conn = select([['', 'Aucun numéro'], ...connections.map((c) => [c.number, `${c.label || phone(c.number)} · ${c.status === 'online' ? 'en ligne' : c.status}`])], inst.connection || '');
    const groupsBox = h('div.stack.s');
    const contacts = listEditor(sc.contacts, { placeholder: 'Numéro avec indicatif, ex. 24107123456' });
    const keywords = listEditor(sc.keywords, { placeholder: 'Mot-clé' });
    let chats = sc.chats, mode = sc.contactsMode, trigger = sc.trigger;
    let selectedGroups = new Set(sc.groups);
    const contactsField = h('div', field({ label: 'Liste de contacts', control: contacts, hint: 'Numéros au format international, sans « + ».' }));
    const kwField = h('div', field({ label: 'Mots-clés déclencheurs', control: keywords }));
    const refreshVis = () => { contactsField.hidden = mode === 'all'; kwField.hidden = trigger !== 'keyword'; groupSection.hidden = chats === 'private'; triggerSection.hidden = chats === 'private'; };
    async function loadGroups() {
      if (!conn.value) { fill(groupsBox, h('p.small.faint', 'Choisissez d’abord un numéro.')); return; }
      fill(groupsBox, h('div.skeleton', { style: { height: '60px' } }));
      try {
        const { groups } = await api(`/api/connections/${conn.value}/groups`);
        if (!groups.length) return fill(groupsBox, h('p.small.faint', 'Ce numéro ne participe à aucun groupe.'));
        fill(groupsBox, ...groups.map((g) => { const cb = h('input', { type: 'checkbox', checked: selectedGroups.has(g.id), on: { change: (e) => { if (e.target.checked) selectedGroups.add(g.id); else selectedGroups.delete(g.id); } } });
          return h('label.check', cb, h('div', h('div', g.subject || g.id), h('div.tiny.faint', `${num(g.size || 0)} membres${g.botAdmin ? ' · votre numéro est administrateur' : ''}`))); }));
      } catch (e) { fill(groupsBox, errorBox(e, loadGroups)); }
    }
    const groupSection = h('div.field', h('span.label', 'Groupes couverts'), groupsBox, h('button.btn.sm', { type: 'button', on: { click: loadGroups } }, icon('refresh', 's'), 'Charger les groupes du numéro'),
      sc.groups.length ? h('div.hint', `${sc.groups.length} groupe(s) sélectionné(s).`) : null);
    const triggerSection = h('div.field', h('span.label', 'Dans les groupes, l’agent intervient'), seg([['always', 'Toujours'], ['mention', 'Quand on le mentionne'], ['keyword', 'Sur mot-clé']], trigger, (v) => { trigger = v; refreshVis(); }), kwField);
    const save = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      const r = await api(`/api/installations/${id}`, { method: 'PATCH', body: { connection: conn.value || null, scope: { chats, groups: [...selectedGroups], contactsMode: mode, contacts: contacts.read(), trigger, keywords: keywords.read() } } });
      inst = r.installation; toast('Numéro et portée enregistrés.', 'ok'); paintHead();
    }) } }, icon('check', 's'), 'Enregistrer');
    conn.addEventListener('change', () => { selectedGroups = new Set(); if (chats !== 'private') loadGroups(); });
    const view = h('div.card',
      h('h2', { style: { 'margin-bottom': '14px' } }, 'Où l’agent travaille'),
      connections.length ? field({ label: 'Numéro WhatsApp', control: conn }) : h('div.notice.warn', icon('phone'), h('div', 'Aucun numéro connecté. ', link('/whatsapp', 'Connecter un numéro'))),
      inst.groupsAllowed ? h('div.field', h('span.label', 'Discussions'), seg([['private', 'Privées'], ['groups', 'Groupes'], ['both', 'Les deux']], chats, (v) => { chats = v; refreshVis(); if (v !== 'private' && !groupsBox.children.length) loadGroups(); })) : h('p.small.faint', 'Cet agent travaille dans les discussions privées.'),
      inst.groupsAllowed ? groupSection : null, inst.groupsAllowed ? triggerSection : null,
      h('div.field', h('span.label', 'Contacts'), seg([['all', 'Tout le monde'], ['allow', 'Seulement ces contacts'], ['block', 'Tous sauf ces contacts']], mode, (v) => { mode = v; refreshVis(); }), contactsField),
      h('div.row', { style: { 'justify-content': 'flex-end' } }, save));
    refreshVis();
    if (chats !== 'private' && inst.groupsAllowed) loadGroups();
    return view;
  }

  // ---------- Permissions ----------
  async function permissions() {
    const boxes = inst.permissions.map((p) => { const cb = h('input', { type: 'checkbox', checked: p.granted, value: p.key }); return { cb, el: h('label.check', cb, h('div', { style: { flex: '1' } }, h('div', p.label), h('div.tiny', { class: RISK[p.risk][1] }, `Risque ${RISK[p.risk][0]}`))) }; });
    const save = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => {
      inst = (await api(`/api/installations/${id}`, { method: 'PATCH', body: { permissions: boxes.filter((b) => b.cb.checked).map((b) => b.cb.value) } })).installation;
      toast('Permissions mises à jour.', 'ok'); paintHead(); show('permissions');
    }) } }, icon('check', 's'), 'Enregistrer');
    return h('div.grid.cols-2',
      h('div.card', h('h2', { style: { 'margin-bottom': '6px' } }, 'Permissions accordées'), h('p.small.muted', { style: { 'margin-bottom': '14px' } }, 'L’agent ne peut rien faire en dehors de ce que vous cochez. Les actions sont toujours exécutées et vérifiées par le serveur.'),
        h('div.stack.s', boxes.map((b) => b.el)), h('div.row', { style: { 'justify-content': 'flex-end', 'margin-top': '14px' } }, save)),
      h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, 'Outils'), inst.tools.length ? h('div.list', inst.tools.map((t) => h('div.list-item', h('div.timeline-icon', { class: t.enabled ? 'ok' : '' }, icon('tool')), h('div.li-main', h('div.li-title', vocab('tool', t.key).label || t.functional), h('div.li-meta', t.role)), t.enabled ? h('span.tag.ok', 'Disponible') : h('span.tag', 'Permission requise')))) : h('p.muted', 'Aucun outil.')));
  }

  // ---------- Connaissances ----------
  async function knowledge() {
    let kind = '';
    const listBox = h('div');
    const load = async () => {
      const { items } = await api(`/api/installations/${id}/knowledge${kind ? `?kind=${kind}` : ''}`);
      fill(listBox, items.length ? h('div.list', items.map((it) => h('div.list-item',
        h('div.timeline-icon', { class: it.enabled ? '' : 'warn' }, icon(it.kind === 'product' ? 'bag' : it.kind === 'service' ? 'spark' : it.kind === 'policy' ? 'shield' : 'book')),
        h('div.li-main', h('div.li-title', it.title), h('div.li-meta', `${KNOW_KINDS[it.kind]}${it.data && it.data.price !== undefined ? ` · ${it.data.price}` : ''}${it.enabled ? '' : ' · désactivée'}`), it.content ? h('p.small.muted', it.content.slice(0, 180)) : null),
        h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Modifier', on: { click: () => editItem(it) } }, icon('edit', 's')),
        h('button.btn.ghost.sm.icon-only', { 'aria-label': 'Supprimer', on: { click: async (e) => { const btn = e.currentTarget; if (!(await confirmDialog({ title: 'Supprimer cette connaissance ?', message: it.title, confirm: 'Supprimer', danger: true }))) return; busy(btn, async () => { await api(`/api/installations/${id}/knowledge/${it.id}`, { method: 'DELETE' }); load(); reload(); }); } } }, icon('trash', 's')))))
        : empty({ icon: 'book', title: 'Aucune connaissance', text: inst.knowledgeHint || 'Ajoutez ce que l’agent doit savoir : produits, prix, questions fréquentes, règles.' }));
    };
    function editItem(it) {
      const k = select(Object.entries(KNOW_KINDS), it ? it.kind : 'faq');
      const title = input({ value: it ? it.title : '', maxlength: 160 });
      const content = textarea({ value: it ? it.content : '', maxlength: 4000, rows: 6 });
      const price = input({ value: it && it.data && it.data.price !== undefined ? it.data.price : '', placeholder: 'ex. 15 000 FCFA' });
      const stock = input({ value: it && it.data && it.data.stock !== undefined ? it.data.stock : '', placeholder: 'ex. 12' });
      const duration = input({ value: it && it.data && it.data.duration !== undefined ? it.data.duration : '', placeholder: 'ex. 30 min' });
      const enabled = toggle('Utilisée par l’agent', it ? it.enabled : true);
      modal({ title: it ? 'Modifier la connaissance' : 'Nouvelle connaissance', wide: true,
        body: h('div', h('div.grid.cols-2', field({ label: 'Type', control: k }), field({ label: 'Titre', control: title, required: true })),
          field({ label: 'Contenu', control: content, hint: 'Réponse, description, conditions… Écrivez comme vous l’expliqueriez à un client.' }),
          h('div.grid.cols-3', field({ label: 'Prix', control: price }), field({ label: 'Stock', control: stock }), field({ label: 'Durée', control: duration })), enabled),
        actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', onClick: async (close) => {
          const data = {}; if (price.value.trim()) data.price = price.value.trim(); if (stock.value.trim()) data.stock = stock.value.trim(); if (duration.value.trim()) data.duration = duration.value.trim();
          const payload = { kind: k.value, title: title.value, content: content.value, data, enabled: enabled.input.checked };
          try { await api(`/api/installations/${id}/knowledge${it ? `/${it.id}` : ''}`, { method: it ? 'PATCH' : 'POST', body: payload }); close(); toast('Connaissance enregistrée.', 'ok'); load(); reload(); } catch (e) { toastError(e); }
        } }] });
    }
    function bulk() {
      const area = textarea({ rows: 10, placeholder: 'Une ligne par élément :\nTitre | contenu | prix (facultatif)\nPoulet braisé | Demi-poulet avec banane plantain | 5 000 FCFA' });
      const k = select(Object.entries(KNOW_KINDS), 'product');
      modal({ title: 'Import rapide', wide: true, body: h('div', field({ label: 'Type', control: k }), field({ label: 'Éléments', control: area, hint: '100 lignes maximum par import.' })),
        actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Importer', kind: 'primary', onClick: async (close) => {
          const items = area.value.split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((p) => p[0]).map(([t, c, p]) => ({ kind: k.value, title: t, content: c || '', data: p ? { price: p } : {} }));
          if (!items.length) return toast('Rien à importer.', 'err');
          try { const r = await api(`/api/installations/${id}/knowledge/bulk`, { method: 'POST', body: { items } }); close(); toast(`${r.items.length} élément(s) importé(s).`, 'ok'); load(); reload(); } catch (e) { toastError(e); }
        } }] });
    }
    async function draft(btn) {
      await busy(btn, async () => {
        const { items } = await api(`/api/installations/${id}/knowledge/draft`, { method: 'POST' });
        if (!items.length) return toast('L’IA n’a rien proposé. Complétez la présentation de votre activité.', 'info');
        const checks = items.map((it) => ({ it, cb: h('input', { type: 'checkbox', checked: true }) }));
        modal({ title: 'Propositions de l’IA', wide: true, body: h('div.stack', h('div.notice', icon('info'), h('div', 'Brouillons à vérifier : l’IA n’invente pas de prix, elle les marque « à compléter ». Modifiez-les ensuite si besoin.')),
          h('div.stack.s', checks.map(({ it, cb }) => h('label.check', cb, h('div', h('div', h('strong', it.title), h('span.tag', { style: { 'margin-left': '6px' } }, KNOW_KINDS[it.kind])), h('div.small.muted', it.content))))) ),
          actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Ajouter la sélection', kind: 'primary', onClick: async (close) => {
            const sel = checks.filter((c) => c.cb.checked).map((c) => c.it);
            if (!sel.length) return close();
            try { await api(`/api/installations/${id}/knowledge/bulk`, { method: 'POST', body: { items: sel } }); close(); toast(`${sel.length} connaissance(s) ajoutée(s).`, 'ok'); load(); reload(); } catch (e) { toastError(e); }
          } }] });
      });
    }
    await load();
    return h('div.card',
      h('div.card-head', h('div', h('h2', 'Connaissances'), h('div.sub', `${num(inst.knowledgeCount)} élément(s) · l’agent les consulte avant de répondre`)),
        h('div.actions', store.aiReady ? h('button.btn.sm', { on: { click: (e) => draft(e.currentTarget) } }, icon('spark', 's'), 'Suggérer avec l’IA') : null,
          h('button.btn.sm', { on: { click: bulk } }, icon('upload', 's'), 'Import rapide'), h('button.btn.sm.primary', { on: { click: () => editItem(null) } }, icon('plus', 's'), 'Ajouter'))),
      h('div', { style: { 'margin-bottom': '12px' } }, seg([['', 'Tout'], ...Object.entries(KNOW_KINDS)], kind, (v) => { kind = v; load(); })),
      listBox);
  }

  // ---------- Bac d'essai ----------
  async function playground(setCleanup) {
    const turns = [];
    const log = h('div.chat-log', { 'aria-live': 'polite' });
    const msg = h('input.input', { placeholder: 'Écrivez comme un client…', maxlength: 1500, 'aria-label': 'Message de test' });
    const send = h('button.btn.primary.icon-only', { type: 'submit', 'aria-label': 'Envoyer' }, icon('send'));
    let ctrl = null;
    setCleanup(() => ctrl && ctrl.abort());
    const greet = inst.personality && inst.personality.greeting;
    log.appendChild(h('div.chat-step', icon('shield', 's'), 'Bac d’essai : les actions sont simulées, rien n’est envoyé ni enregistré.'));
    if (greet) log.appendChild(h('div.bubble.out', greet));
    const submit = async (e) => {
      e.preventDefault();
      const text = msg.value.trim();
      if (!text || ctrl) return;
      msg.value = '';
      turns.push({ role: 'user', content: text });
      log.appendChild(h('div.bubble.in', text));
      const typing = h('div.bubble.out.typing', h('i'), h('i'), h('i'));
      log.appendChild(typing); log.scrollTop = log.scrollHeight;
      ctrl = new AbortController();
      await busy(send, async () => { try {
        await stream(`/api/installations/${id}/playground`, { messages: turns }, (ev, d) => {
          if (ev === 'step' && d.type === 'tool') log.insertBefore(h('div.chat-step', icon('tool', 's'), `Outil : ${vocab('tool', d.name).label || d.functional}`), typing);
          if (ev === 'step' && d.type === 'tool_result' && !d.ok) log.insertBefore(h('div.chat-step', icon('alert', 's'), 'L’outil a signalé un problème'), typing);
          if (ev === 'message') { typing.remove(); turns.push({ role: 'assistant', content: d.content }); log.appendChild(h('div.bubble.out', d.content)); }
          if (ev === 'error') { typing.remove(); log.appendChild(h('div.chat-step', icon('alert', 's'), d.error)); }
          log.scrollTop = log.scrollHeight;
        }, ctrl.signal);
      } catch (x) { if (x.name !== 'AbortError') { typing.remove(); log.appendChild(h('div.chat-step', icon('alert', 's'), x.message)); } }
      finally { typing.remove(); ctrl = null; } }, 'Envoi…');
      msg.focus();
    };
    return h('div.layout-2',
      h('div.chat', log, h('form.chat-form', { on: { submit } }, msg, send)),
      h('div.card', h('h2', { style: { 'margin-bottom': '10px' } }, play.label), h('p.small.muted', play.description || 'Testez l’agent comme le ferait un client : il utilise la même configuration, les mêmes connaissances et les mêmes outils qu’en conditions réelles.'),
        h('ul.bullets', { style: { 'margin-top': '12px' } }, h('li', icon('check'), 'Les commandes ou réservations sont simulées (référence « test… »).'), h('li', icon('check'), 'Aucun message WhatsApp n’est envoyé.'), h('li', icon('check'), 'Modifiez les réglages ou connaissances puis réessayez.')),
        h('button.btn.sm', { style: { 'margin-top': '14px' }, on: { click: () => { turns.length = 0; while (log.children.length > 1) log.lastChild.remove(); if (greet) log.appendChild(h('div.bubble.out', greet)); } } }, icon('refresh', 's'), 'Nouvelle conversation')));
  }

  // ---------- Données ----------
  async function data() {
    const [rec, conv] = await Promise.all([api(`/api/installations/${id}/records`), api(`/api/installations/${id}/conversations`)]);
    return h('div.grid.cols-2', recordsCard(rec.items, () => show('donnees')), conversationsCard(conv.items, () => show('donnees')));
  }

  // ---------- Modèle ----------
  async function model() {
    const [m, st] = await Promise.all([api('/api/ai/models'), api('/api/ai/status')]);
    const fallback = inst.agentModel ? `Modèle prévu par l’agent (${inst.agentModel})` : `Modèle global${st.globalModel ? ` (${st.globalModel})` : ''}`;
    const sel = select([['', fallback], ...m.models.map((x) => [x.id, `${x.name}${x.capabilities.includes('tools') ? ' · outils' : ''}${x.contextWindow ? ` · ${num(x.contextWindow)} jetons` : ''}`])], inst.model || '');
    const prio = input({ type: 'number', min: 1, max: 1000, value: inst.priority || 100 });
    const save = h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => { inst = (await api(`/api/installations/${id}`, { method: 'PATCH', body: { model: sel.value, priority: Number(prio.value) } })).installation; toast('Modèle enregistré.', 'ok'); }) } }, icon('check', 's'), 'Enregistrer');
    return h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Modèle IA de cet agent'),
      !m.configured ? h('div.notice.warn', icon('alert'), h('div', 'La clé FreeModel n’est pas configurée sur le serveur.')) : m.error ? h('div.notice.err', icon('alert'), h('div', m.error)) : null,
      field({ label: 'Modèle', control: sel, hint: 'Liste lue en direct chez FreeModel. Un modèle compatible « outils » est conseillé pour les agents qui enregistrent des commandes ou rendez-vous.' }),
      field({ label: 'Priorité sur le numéro', control: prio, hint: 'Si plusieurs agents couvrent la même discussion, celui dont la priorité est la plus haute répond.' }),
      h('div.row', { style: { 'justify-content': 'flex-end' } }, save));
  }

  function switchTo(k) { tabBar.querySelector(`[data-k="${k}"]`).click(); }
  const tabBar = tabs(TABS.map(([k, l, i]) => [k, l, i]), current, show);
  paintHead();
  show(current);
  return h('div', head, tabBar, body);
}

export function recordsCard(items, refresh, { showAgent } = {}) {
  return h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, 'Données produites'),
    items.length ? h('div.list', items.map((r) => {
      const statuses = RECORD_STATUSES[r.type] || Object.keys(RECORD_STATUS);
      const sel = select(statuses.map((s) => [s, RECORD_STATUS[s] || s]), r.status, { 'aria-label': 'Statut', class: 'select', style: { width: 'auto', 'min-height': '32px', padding: '4px 8px' } });
      sel.addEventListener('change', async () => { try { await api(`/api/data/records/${r.id}`, { method: 'PATCH', body: { status: sel.value } }); toast('Statut mis à jour.', 'ok'); } catch (e) { toastError(e); refresh(); } });
      const d = r.data || {};
      const details = [
        Array.isArray(d.items) ? d.items.map((x) => `${x.quantity || 1} × ${x.name || ''}`).join(', ') : null,
        d.total ? `Total : ${d.total} ${d.currency || ''}` : null, d.delivery || null, d.service || null, r.due_at ? dateTime(r.due_at) : null,
        typeof d.details === 'string' ? d.details : null, d.need && d.need !== r.title ? d.need : null, d.budget ? `Budget : ${d.budget}` : null,
        d.timeline ? `Échéance : ${d.timeline}` : null, d.message || null, d.result ? `Résultat : ${d.result}` : null, d.note && d.note !== r.title ? d.note : null, d.notes || null
      ].filter(Boolean).join(' · ');
      return h('div.list-item', h('span.tag.info', RECORD_TYPES[r.type] || r.type), h('div.li-main', h('div.li-title', r.title || r.contact_name || 'Sans titre'), h('div.li-meta', `${r.contact_name || ''}${r.contact ? ` (+${r.contact})` : ''} · ${ago(r.created_at)}`), details ? h('p.small.muted', details) : null), sel);
    })) : h('p.muted.small', 'Les commandes, réservations, demandes et prospects enregistrés par l’agent apparaîtront ici.'));
}
export function conversationsCard(items, refresh) {
  return h('div.card', h('h2', { style: { 'margin-bottom': '12px' } }, 'Conversations'),
    items.length ? h('div.list', items.map((c) => {
      const paused = c.paused_until && new Date(c.paused_until) > new Date();
      return h('div.list-item', h('div.timeline-icon', { class: c.needs_human ? 'warn' : '' }, icon(c.is_group ? 'users' : 'chat')),
        h('div.li-main', h('div.li-title', c.contact_name || (c.is_group ? 'Groupe' : 'Contact')), h('div.li-meta', `${num(c.message_count)} message(s) · ${ago(c.last_at)}${paused ? ' · agent en retrait' : ''}`),
          c.summary ? h('p.small.muted', c.summary) : null,
          c.needs_human ? h('span.tag.warn', 'Attend une personne') : null),
        h('div.stack.s',
          c.needs_human ? h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await api(`/api/data/conversations/${c.id}`, { method: 'PATCH', body: { needsHuman: false } }); refresh(); }) } }, 'Marquer traitée') : null,
          paused ? h('button.btn.sm', { on: { click: (e) => busy(e.currentTarget, async () => { await api(`/api/data/conversations/${c.id}`, { method: 'PATCH', body: { pauseMinutes: 0 } }); refresh(); }) } }, 'Reprendre l’agent')
            : h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, async () => { await api(`/api/data/conversations/${c.id}`, { method: 'PATCH', body: { pauseMinutes: 24 * 60 } }); toast('L’agent laisse cette conversation pendant 24 h.', 'ok'); refresh(); }) } }, 'Mettre l’agent en retrait 24 h')));
    })) : h('p.muted.small', 'Aucune conversation pour l’instant.'));
}
