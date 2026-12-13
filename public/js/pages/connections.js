// Comptes WhatsApp (moteur Baileys, appareil lié) : plusieurs numéros par utilisateur, chacun avec sa liaison (QR ou code),
// son état en direct, sa reconnexion, sa pause, ses agents et ses groupes. Aucune suppression automatique de session.
import { h, icon, link, api, on, busy, modal, toast, toastError, confirmDialog, phone, ago, copy, num, fill, can } from '../core.js';
import { pageHead, tag, CONN, field, input, empty, stagger, skeleton, errorBox } from '../ui.js';

const LINKING = ['unpaired', 'pairing_expired', 'qr', 'pairing', 'connecting', 'linking'];
const INCIDENT = ['logged_out', 'replaced', 'error'];
const cleanNumber = (v) => String(v || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
const clock = (ms) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) % 60000) / 1000)).padStart(2, '0')}`;

export default async function connections(ctx) {
  const root = h('div.conn-page');
  const head = pageHead({ module: 'module.connections', title: 'Comptes WhatsApp',
    lead: 'Reliez un ou plusieurs numéros comme appareils liés (QR ou code). Chaque compte a sa propre session, ses agents et ses groupes : une action sur l’un n’affecte jamais les autres.',
    actions: [h('button.btn.primary.add-btn', { on: { click: () => addDialog() } }, icon('plus', 's'), 'Ajouter un compte')] });
  const summary = h('div.conn-summary', { 'aria-live': 'polite' });
  const grid = h('div.conn-grid');
  root.append(head, summary, grid);
  grid.append(skeleton(2, 260));

  let list = [], max = 5, installs = [];
  const cards = new Map(); // numéro -> { el, timers }
  ctx.cleanup(() => { for (const c of cards.values()) c.timers.forEach(clearInterval); });
  const addBtn = head.querySelector('.add-btn');

  async function load() {
    try {
      const [r, inst] = await Promise.all([api('/api/connections'), api('/api/installations').catch(() => ({ installations: [] }))]);
      list = r.connections; max = r.max; installs = inst.installations || inst.items || [];
      paintAll();
    } catch (e) { fill(grid, errorBox(e, load)); }
  }

  function paintSummary() {
    const count = (f) => list.filter(f).length;
    const items = [
      ['online', 'ok', 'En ligne', count((c) => c.status === 'online')],
      ['link', 'gold', 'À relier', count((c) => LINKING.includes(c.status) || (!c.linked && c.status !== 'online'))],
      ['pause', '', 'En pause', count((c) => ['stopped', 'offline'].includes(c.status) && c.linked)],
      ['alert', 'err', 'Incidents', count((c) => INCIDENT.includes(c.status) || c.status === 'reconnecting')]
    ];
    fill(summary,
      h('div.cs-total', h('b', `${num(list.length)}`), h('span', ` / ${num(max)} compte${max > 1 ? 's' : ''}`)),
      ...items.map(([ic, tone, label, n]) => h('div.cs-item', { class: `${tone} ${n ? '' : 'zero'}` }, h('span.cs-ico', icon(ic === 'online' ? 'whatsapp' : ic === 'link' ? 'qr' : ic, 's')), h('b', num(n)), h('span', label))));
    addBtn.disabled = list.length >= max;
    addBtn.title = list.length >= max ? `Limite atteinte : ${max} compte(s).` : '';
  }

  function paintAll() {
    for (const c of cards.values()) c.timers.forEach(clearInterval);
    cards.clear();
    paintSummary();
    if (!list.length) {
      fill(grid, empty({ icon: 'whatsapp', title: 'Aucun compte WhatsApp', text: 'Ajoutez votre premier numéro puis scannez le QR (WhatsApp → Appareils connectés) ou saisissez le code de liaison sur le téléphone.', action: h('button.btn.primary', { on: { click: () => addDialog() } }, icon('plus', 's'), 'Ajouter un compte') }));
      return;
    }
    fill(grid, ...list.map((c) => renderCard(c)));
    stagger(grid);
  }
  // Remplace uniquement la carte concernée (une rotation de QR ne redessine pas la page).
  function paintOne(c) {
    const old = cards.get(c.number);
    if (!old) return paintAll();
    old.timers.forEach(clearInterval);
    const el = renderCard(c);
    old.el.replaceWith(el);
    paintSummary();
  }
  const upsert = (snap) => {
    const i = list.findIndex((c) => c.number === snap.number);
    if (i >= 0) { list[i] = { ...list[i], ...snap }; paintOne(list[i]); } else { list.push(snap); paintAll(); }
  };
  ctx.cleanup(on('connection', (snap) => {
    const c = list.find((x) => x.number === snap.number);
    if (!c) return;
    const was = c.status;
    Object.assign(c, snap);
    paintOne(c);
    if (snap.status === 'online' && was !== 'online') toast(`${c.label || phone(snap.number)} est connecté.`, 'ok');
    if (snap.status === 'logged_out' && was !== 'logged_out') toast(`${c.label || phone(snap.number)} : liaison retirée depuis le téléphone.`, 'err', 7000);
  }));
  const post = (c, path, body) => api(`/api/connections/${c.number}/${path}`, { method: 'POST', body: body || {} }).then((r) => { upsert(r.connection); return r; });
  const act = (c, path, body, done) => (e) => busy(e.currentTarget, async () => { await post(c, path, body); if (done) toast(done, 'ok'); });

  function renderCard(c) {
    const timers = new Set();
    const st = c.status;
    const linkingNow = (LINKING.includes(st) && !(st === 'connecting' && !c.method)) || (!c.linked && !['online', 'logged_out'].includes(st));
    const incident = INCIDENT.includes(st);
    const hint = {
      logged_out: 'WhatsApp a retiré cet appareil lié (déconnexion depuis le téléphone). Les fichiers sont conservés ; reliez le compte à nouveau pour reprendre.',
      replaced: c.lastError || 'Cette session est ouverte ailleurs (code 440). Fermez l’autre application, puis reconnectez.',
      pairing_expired: c.lastError || 'La liaison n’a pas été validée à temps.',
      reconnecting: c.lastError || 'Coupure temporaire : KEWA se reconnecte automatiquement.',
      stopped: 'En pause : les agents et la modération ne reçoivent plus les messages de ce compte.',
      linking: 'Le téléphone a accepté la liaison : finalisation…',
      error: c.lastError || 'Erreur de connexion.',
      unpaired: c.lastError || null
    }[st];
    const actions = [];
    if (st === 'online') {
      if (can('groups.moderate')) actions.push(link(`/moderation?compte=${c.number}`, { class: 'btn sm primary' }, icon('shield', 's'), 'Groupes'));
      actions.push(h('button.btn.sm', { on: { click: act(c, 'stop', null, 'Compte mis en pause.') } }, icon('pause', 's'), 'Pause'));
    }
    if (c.linked && ['offline', 'stopped', 'reconnecting', 'replaced', 'error'].includes(st)) actions.push(h('button.btn.sm.primary', { on: { click: act(c, 'reconnect') } }, icon('refresh', 's'), 'Reconnecter'));
    if (st === 'logged_out') actions.push(h('button.btn.sm.primary', { on: { click: async (e) => {
      const btn = e.currentTarget;
      if (!(await confirmDialog({ title: 'Relier ce compte à nouveau ?', message: 'L’ancienne liaison, retirée par WhatsApp, sera remplacée. Un QR s’affichera : scannez-le avec le téléphone de ce numéro.', confirm: 'Relier à nouveau' }))) return;
      busy(btn, () => post(c, 'repair', { method: 'qr' }), 'Génération…');
    } } }, icon('qr', 's'), 'Relier à nouveau'));
    const more = h('div.menu-wrap',
      h('button.btn.sm.ghost.icon-only', { type: 'button', 'aria-label': 'Plus d’actions', 'aria-haspopup': 'menu', on: { click: (e) => toggleMenu(e.currentTarget) } }, icon('more', 's')),
      h('div.menu', { role: 'menu', hidden: true },
        h('button', { role: 'menuitem', type: 'button', on: { click: () => rename(c) } }, icon('edit', 's'), 'Renommer'),
        h('button', { role: 'menuitem', type: 'button', on: { click: () => assignDialog(c) } }, icon('bot', 's'), 'Attribuer des agents'),
        h('button.danger', { role: 'menuitem', type: 'button', on: { click: (e) => removeDialog(c, e.currentTarget) } }, icon('trash', 's'), 'Retirer le compte')));
    actions.push(more);

    const agents = c.agents || [];
    const el = h('article.card.conn-card', { class: `st-${st}`, dataset: { number: c.number } },
      h('header.conn-head',
        h('div.conn-id',
          h('span.conn-ico', { class: st === 'online' ? 'ok' : incident ? 'err' : LINKING.includes(st) ? 'gold' : '' }, icon('whatsapp'), st === 'online' ? h('span.pulse-ring') : null),
          h('div.min0', h('div.conn-name', c.label || phone(c.number)), h('div.tiny.faint.ellipsis', c.label ? phone(c.number) : (c.waName || 'Appareil lié WhatsApp')))),
        tag(CONN, st)),
      hint ? h('div.notice', { class: incident ? 'err' : ['pairing_expired', 'unpaired'].includes(st) ? 'warn' : '' }, icon(incident ? 'alert' : 'info'), h('div.small', hint)) : null,
      linkingNow ? linkPanel(c, timers) : null,
      h('dl.kv.small',
        c.waName ? [h('dt', 'Nom WhatsApp'), h('dd', c.waName)] : null,
        h('dt', c.connectedAt ? 'Connecté' : 'Dernière connexion'), h('dd', c.connectedAt ? ago(new Date(c.connectedAt).toISOString()) : c.lastConnectedAt ? ago(c.lastConnectedAt) : 'jamais'),
        h('dt', 'Agents'), h('dd', agents.length ? h('span.chips', agents.map((a) => link(`/mes-agents/${a.id}`, { class: 'tag' }, a.name))) : h('button.link-btn', { type: 'button', on: { click: () => assignDialog(c) } }, 'Attribuer un agent'))),
      h('div.actions', actions));
    cards.set(c.number, { el, timers });
    return el;
  }
  function toggleMenu(btn) {
    const menu = btn.nextElementSibling;
    const open = menu.hidden;
    document.querySelectorAll('.conn-card .menu').forEach((m) => { m.hidden = true; });
    menu.hidden = !open;
    if (open) {
      const close = (e) => { if (!menu.contains(e.target) && e.target !== btn) { menu.hidden = true; document.removeEventListener('click', close, true); } };
      setTimeout(() => document.addEventListener('click', close, true));
      menu.querySelector('button').focus();
    }
  }

  // Panneau de liaison : choix QR / code, affichage, compte à rebours, renouvellement.
  function linkPanel(c, timers) {
    const method = c.method || 'qr';
    const choose = (m) => (e) => {
      if (m === method && ((m === 'qr' && ['qr', 'connecting'].includes(c.status)) || (m === 'code' && c.status === 'pairing'))) return;
      busy(e.currentTarget, () => post(c, 'pair', { method: m }), m === 'qr' ? 'Génération du QR…' : 'Demande du code…');
    };
    const started = ['qr', 'pairing', 'connecting', 'linking'].includes(c.status);
    const seg = h('div.seg.conn-seg', { role: 'group', 'aria-label': 'Méthode de liaison' },
      h('button', { type: 'button', 'aria-pressed': String(started && method === 'qr'), on: { click: choose('qr') } }, icon('qr', 's'), 'QR code'),
      h('button', { type: 'button', 'aria-pressed': String(started && method === 'code'), on: { click: choose('code') } }, icon('key', 's'), 'Code'));
    let body;
    if (c.status === 'linking') body = h('div.conn-wait', h('span.spin.lg'), h('div.small', 'Liaison acceptée par le téléphone, finalisation…'));
    else if (!started) {
      body = h('div.conn-start',
        h('p.small.muted', 'Choisissez comment relier ce numéro. Les deux méthodes créent un appareil lié, comme WhatsApp Web.'),
        h('div.row.wrap',
          h('button.btn.primary', { on: { click: choose('qr') } }, icon('qr', 's'), c.status === 'pairing_expired' ? 'Nouveau QR' : 'Afficher le QR'),
          h('button.btn', { on: { click: choose('code') } }, icon('key', 's'), c.status === 'pairing_expired' && c.method === 'code' ? 'Nouveau code' : 'Recevoir un code')));
    } else if (method === 'qr') body = qrPanel(c, timers);
    else body = codePanel(c, timers);
    return h('section.conn-link', started ? seg : null, body,
      h('p.tiny.faint.verify-note', icon('shield', 's'), 'Si le téléphone demande une vérification (empreinte, visage, code ou passkey), elle se fait sur le téléphone lui-même : KEWA n’y a jamais accès.'));
  }

  function countdown(until, total, timers, label, onEnd) {
    const bar = h('div'); const left = h('span.mono');
    let ended = false;
    const tick = () => {
      const ms = (until || 0) - Date.now();
      left.textContent = clock(ms);
      bar.style.setProperty('width', `${Math.max(0, Math.min(100, (ms / total) * 100))}%`);
      if (ms <= 0 && !ended) { ended = true; if (onEnd) onEnd(); }
    };
    tick(); timers.add(setInterval(tick, 1000));
    return h('div.stack.xs', h('div.row.between.tiny.faint', h('span', label), left), h('div.progress.thin', bar));
  }

  function qrPanel(c, timers) {
    const steps = h('ol.howto.small', h('li', 'Ouvrez WhatsApp sur le téléphone du ', h('b', phone(c.number)), '.'), h('li', 'Réglages (ou ⋮) → Appareils connectés → Connecter un appareil.'), h('li', 'Visez ce QR avec l’appareil photo.'));
    if (!c.qr) return h('div.conn-qr', h('div.qr-frame.loading', h('span.spin.lg'), h('span.tiny.faint', 'Génération du QR…')), steps);
    const total = 30000;
    const frame = h('div.qr-frame.fresh', h('img', { src: c.qr, alt: `QR de liaison WhatsApp pour ${phone(c.number)}`, width: 232, height: 232 }));
    return h('div.conn-qr', frame,
      h('div.stack.s', steps,
        countdown(c.qrExpiresAt, total, timers, 'Nouveau QR dans', () => frame.classList.add('stale')),
        c.linkUntil ? countdown(c.linkUntil, 6 * 60000, timers, 'Fin de la tentative dans') : null,
        h('div.row', h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, () => post(c, 'pair', { method: 'qr', fresh: true }), 'Génération…') } }, icon('refresh', 's'), 'Régénérer'))));
  }

  function codePanel(c, timers) {
    if (!c.pairingCode) return h('div.conn-wait', h('span.spin.lg'), h('div.small', 'Demande du code à WhatsApp…'));
    const code = String(c.pairingCode);
    const shown = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
    const total = Math.max(1000, (c.pairingExpiresAt || Date.now()) - Date.now());
    return h('div.stack.s',
      h('div.pair-row', h('div.pair-code', { 'aria-label': `Code de liaison ${shown.split('').join(' ')}` }, [...shown].map((ch, i) => h('span', { style: { '--i': i } }, ch))),
        h('button.btn.sm', { on: { click: () => copy(code) } }, icon('copy', 's'), 'Copier')),
      countdown(c.pairingExpiresAt, total, timers, 'Expire dans'),
      h('ol.howto.small', h('li', 'Sur le téléphone du ', h('b', phone(c.number)), ' : WhatsApp → Réglages → Appareils connectés.'), h('li', 'Connecter un appareil → « Connecter avec le numéro de téléphone ».'), h('li', 'Saisissez le code ci-dessus (8 caractères).')),
      h('div.row', h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, () => post(c, 'pair', { method: 'code', fresh: true }), 'Génération…') } }, icon('refresh', 's'), 'Nouveau code')));
  }

  // Attribution des agents installés à ce compte (un agent = un compte ; changement immédiat, vérifié par le serveur).
  function assignDialog(c) {
    if (!installs.length) {
      modal({ title: 'Attribuer des agents', body: empty({ icon: 'bot', title: 'Aucun agent installé', text: 'Installez un agent depuis la marketplace, puis attribuez-le à ce compte.', action: link('/marketplace', { class: 'btn primary' }, icon('store', 's'), 'Ouvrir la marketplace') }), actions: [{ label: 'Fermer', kind: 'ghost' }] });
      return;
    }
    const rows = installs.map((a) => {
      const here = a.connection === c.number;
      const elsewhere = a.connection && !here ? list.find((x) => x.number === a.connection) : null;
      const box = h('input', { type: 'checkbox', checked: here });
      return { a, box, el: h('label.assign-row', box, h('div.min0', h('div.ellipsis', h('b', a.name || 'Agent')), h('div.tiny.faint', elsewhere ? `Actuellement sur ${elsewhere.label || phone(elsewhere.number)}` : a.connection ? 'Sur ce compte' : 'Aucun compte')), tag({ active: ['Actif', 'ok'], paused: ['Suspendu', ''], setup: ['À configurer', 'warn'] }, a.status)) };
    });
    modal({ title: `Agents de ${c.label || phone(c.number)}`, body: h('div.stack.s', h('p.small.muted', 'Cochez les agents qui répondent sur ce compte. Un agent ne peut être relié qu’à un seul compte à la fois.'), h('div.assign-list', rows.map((r) => r.el))),
      actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', loading: 'Enregistrement…', onClick: async (close) => {
        const changes = rows.filter((r) => r.box.checked !== (r.a.connection === c.number));
        try {
          for (const r of changes) {
            await api(`/api/installations/${r.a.id}`, { method: 'PATCH', body: { connection: r.box.checked ? c.number : null } });
            r.a.connection = r.box.checked ? c.number : null;
          }
          close();
          const fresh = await api('/api/connections'); list = fresh.connections; paintAll();
          toast(changes.length ? 'Attribution enregistrée.' : 'Aucun changement.', 'ok');
        } catch (e) { toastError(e); }
      } }] });
  }

  function rename(c) {
    const label = input({ value: c.label || '', maxlength: 40, placeholder: 'ex. Boutique Akanda' });
    modal({ title: 'Nom du compte', body: field({ label: 'Nom affiché dans KEWA', control: label }), actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', loading: 'Enregistrement…', onClick: async (close) => {
      try { await api(`/api/connections/${c.number}`, { method: 'PATCH', body: { label: label.value } }); c.label = label.value.trim() || null; close(); paintOne(c); toast('Nom enregistré.', 'ok'); } catch (e) { toastError(e); }
    } }] });
  }
  async function removeDialog(c, btn) {
    if (!(await confirmDialog({ title: `Retirer ${c.label || phone(c.number)} ?`, message: 'KEWA retire l’appareil lié dans WhatsApp et supprime la session de CE compte uniquement. Les autres comptes ne sont pas touchés. Les agents reliés passeront « à configurer ».', confirm: 'Retirer le compte', danger: true }))) return;
    busy(btn, async () => { await api(`/api/connections/${c.number}`, { method: 'DELETE' }); list = list.filter((x) => x.number !== c.number); paintAll(); toast('Compte retiré.', 'ok'); }, 'Suppression…');
  }
  function addDialog() {
    const number = input({ inputmode: 'tel', autocomplete: 'tel', placeholder: '+241 07 12 34 56', maxlength: 24, 'aria-describedby': 'num-preview' });
    const label = input({ maxlength: 40, placeholder: 'ex. Boutique Akanda' });
    const preview = h('div.tiny.faint#num-preview', 'Indicatif pays obligatoire (ex. 241 pour le Gabon, 33 pour la France).');
    let method = 'qr';
    const pick = h('div.seg', { role: 'group', 'aria-label': 'Méthode de liaison' },
      ...[['qr', 'qr', 'QR code'], ['code', 'key', 'Code à 8 caractères']].map(([m, ic, t]) => h('button', { type: 'button', 'aria-pressed': String(m === method), on: { click: (e) => { method = m; for (const b of pick.children) b.setAttribute('aria-pressed', String(b === e.currentTarget)); } } }, icon(ic, 's'), t)));
    const check = () => {
      const n = cleanNumber(number.value);
      const ok = /^[1-9]\d{7,14}$/.test(n);
      preview.textContent = !number.value.trim() ? 'Indicatif pays obligatoire (ex. 241 pour le Gabon, 33 pour la France).' : ok ? `Numéro international : ${phone(n)}` : 'Format attendu : indicatif pays puis numéro, 8 à 15 chiffres.';
      preview.classList.toggle('err-text', !!number.value.trim() && !ok);
      return ok ? n : null;
    };
    number.addEventListener('input', check);
    modal({ title: 'Ajouter un compte WhatsApp',
      body: h('div.stack', field({ label: 'Numéro WhatsApp (international)', control: h('div.stack.xs', number, preview), required: true }), field({ label: 'Nom (facultatif)', control: label }),
        field({ label: 'Méthode de liaison', control: pick }),
        h('div.notice', icon('shield'), h('div.small', 'KEWA devient un appareil lié de ce numéro, comme WhatsApp Web. La session reste sur le serveur KEWA, isolée des autres comptes, et n’est jamais supprimée sans votre action.'))),
      actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Continuer', kind: 'primary', loading: 'Connexion…', onClick: async (close) => {
        const n = check();
        if (!n) { number.focus(); return; }
        try {
          const r = await api('/api/connections', { method: 'POST', body: { number: n, label: label.value, method } });
          close();
          const fresh = await api('/api/connections'); list = fresh.connections; max = fresh.max;
          paintAll(); upsert(r.connection);
          const card = cards.get(n); if (card) card.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch (e) { toastError(e); }
      } }] });
  }

  load();
  return root;
}
