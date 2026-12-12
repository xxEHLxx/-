// Numéros WhatsApp (moteur Whalibmob, appareil lié) : liaison par QR, code à 8 caractères ou passkey, état en direct,
// pause, reconnexion, retrait. Aucune suppression automatique de session.
import { h, icon, link, api, on, busy, modal, toast, toastError, confirmDialog, phone, ago, copy, num, fill } from '../core.js';
import { pageHead, tag, CONN, field, input, empty, stagger } from '../ui.js';

const LINKING = ['unpaired', 'pairing_expired', 'qr', 'pairing', 'passkey', 'connecting', 'linking'];
const cleanNumber = (v) => String(v || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
const clock = (ms) => `${Math.floor(Math.max(0, ms) / 60000)}:${String(Math.floor((Math.max(0, ms) % 60000) / 1000)).padStart(2, '0')}`;

// WebAuthn : décodage/encodage base64url pour les navigateurs sans parseRequestOptionsFromJSON / toJSON.
const b64uToBuf = (s) => { const b = atob(String(s).replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(String(s).length / 4) * 4, '=')); return Uint8Array.from(b, (c) => c.charCodeAt(0)).buffer; };
const bufToB64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
function requestOptions(json) {
  const pk = typeof json === 'string' ? JSON.parse(json) : json;
  if (window.PublicKeyCredential && PublicKeyCredential.parseRequestOptionsFromJSON) return PublicKeyCredential.parseRequestOptionsFromJSON(pk);
  return { ...pk, challenge: b64uToBuf(pk.challenge), allowCredentials: (pk.allowCredentials || []).map((c) => ({ ...c, id: b64uToBuf(c.id) })) };
}
function assertionJson(cred) {
  if (cred.toJSON) return cred.toJSON();
  const r = cred.response;
  return { id: cred.id, rawId: bufToB64u(cred.rawId), type: cred.type, response: { clientDataJSON: bufToB64u(r.clientDataJSON), authenticatorData: bufToB64u(r.authenticatorData), signature: bufToB64u(r.signature), userHandle: r.userHandle ? bufToB64u(r.userHandle) : null } };
}

export default async function connections(ctx) {
  let { connections: list, max } = await api('/api/connections');
  const grid = h('div.grid.cols-2.conn-grid');
  const cards = new Map(); // numéro -> { el, timers }
  ctx.cleanup(() => { for (const c of cards.values()) c.timers.forEach(clearInterval); });

  const head = pageHead({ module: 'module.connections', lead: 'Reliez vos numéros comme appareil lié WhatsApp : QR à scanner ou code à saisir. Une coupure ou un redémarrage ne supprime jamais une liaison : KEWA se reconnecte seul.',
    actions: [h('span.small.faint.count'), h('button.btn.primary', { on: { click: addDialog } }, icon('plus', 's'), 'Connecter un numéro')] });
  const counter = head.querySelector('.count');
  const addBtn = head.querySelector('.btn.primary');

  function paintAll() {
    for (const c of cards.values()) c.timers.forEach(clearInterval);
    cards.clear();
    counter.textContent = `${num(list.length)} / ${num(max)} numéro(s)`;
    addBtn.disabled = list.length >= max;
    if (!list.length) {
      fill(grid, empty({ icon: 'phone', title: 'Aucun numéro connecté', text: 'Ajoutez votre numéro WhatsApp puis scannez le QR depuis l’application (Réglages → Appareils connectés) ou saisissez le code de liaison.', action: h('button.btn.primary', { on: { click: addDialog } }, icon('plus', 's'), 'Connecter un numéro') }));
      return;
    }
    fill(grid, ...list.map((c) => renderCard(c)));
    stagger(grid);
  }
  // Remplace uniquement la carte concernée (les rotations de QR n'entraînent pas un rendu complet).
  function paintOne(c) {
    const old = cards.get(c.number);
    if (!old) return paintAll();
    old.timers.forEach(clearInterval);
    const el = renderCard(c);
    old.el.replaceWith(el);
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
    if (snap.status === 'online' && was !== 'online') toast(`${phone(snap.number)} est connecté.`, 'ok');
  }));
  const post = (c, path, body) => api(`/api/connections/${c.number}/${path}`, { method: 'POST', body: body || {} }).then((r) => { upsert(r.connection); return r; });
  const act = (c, path, body, label) => (e) => busy(e.currentTarget, async () => { await post(c, path, body); if (label) toast(label, 'ok'); });

  function renderCard(c) {
    const timers = new Set();
    const st = c.status;
    // Numéro jamais relié (ou liaison échouée) : le panneau de liaison reste proposé quel que soit l'état.
    const linkingNow = (LINKING.includes(st) && !(st === 'connecting' && !c.method)) || (!c.linked && !['online', 'logged_out'].includes(st));
    const hint = {
      logged_out: 'WhatsApp a retiré cet appareil lié (déconnexion depuis le téléphone). Les fichiers sont conservés ; reliez le numéro à nouveau pour reprendre.',
      replaced: 'Cette liaison est utilisée par une autre application ou un autre serveur. Fermez-la, puis reconnectez.',
      pairing_expired: c.lastError || 'La liaison n’a pas été validée à temps.',
      unpaired: 'Ce numéro n’est pas encore relié à KEWA.',
      reconnecting: c.lastError || 'Coupure temporaire : KEWA se reconnecte automatiquement.',
      stopped: 'En pause : les agents ne reçoivent plus les messages de ce numéro.',
      linking: 'Le téléphone a accepté la liaison : finalisation…',
      error: c.lastError || 'Erreur de connexion.'
    }[st];
    const errorTone = ['logged_out', 'error', 'replaced'].includes(st);
    const actions = [];
    if (st === 'online') actions.push(h('button.btn.sm', { on: { click: act(c, 'stop', null, 'Numéro mis en pause.') } }, icon('pause', 's'), 'Mettre en pause'));
    if (c.linked && ['offline', 'stopped', 'reconnecting', 'replaced', 'error'].includes(st)) actions.push(h('button.btn.sm.primary', { on: { click: act(c, 'reconnect') } }, icon('refresh', 's'), 'Reconnecter'));
    if (st === 'logged_out') actions.push(h('button.btn.sm.primary', { on: { click: async (e) => {
      const btn = e.currentTarget;
      if (!(await confirmDialog({ title: 'Relier ce numéro à nouveau ?', message: 'L’ancienne liaison révoquée sera remplacée. Un QR s’affichera : scannez-le avec le téléphone du numéro.', confirm: 'Relier à nouveau' }))) return;
      busy(btn, () => post(c, 'repair', { method: 'qr' }), 'Génération…');
    } } }, icon('qr', 's'), 'Relier à nouveau'));
    actions.push(h('button.btn.sm.ghost', { on: { click: () => rename(c) } }, icon('edit', 's'), 'Renommer'));
    actions.push(h('button.btn.sm.ghost', { on: { click: (e) => removeDialog(c, e.currentTarget) } }, icon('trash', 's'), 'Retirer'));

    const el = h('article.card.conn-card', { class: st === 'online' ? 'is-online' : '' },
      h('header.conn-head',
        h('div.conn-id', h('span.conn-ico', { class: st === 'online' ? 'ok' : errorTone ? 'err' : '' }, icon('whatsapp')),
          h('div.min0', h('div.conn-name', c.label || phone(c.number)), h('div.tiny.faint', c.label ? phone(c.number) : (c.waName || 'Appareil lié WhatsApp')))),
        tag(CONN, st)),
      hint && !(linkingNow && ['unpaired', 'pairing_expired'].includes(st) && !c.lastError) ? h('div.notice', { class: errorTone ? 'err' : ['pairing_expired', 'unpaired'].includes(st) ? 'warn' : '' }, icon(errorTone ? 'alert' : 'info'), h('div.small', hint)) : null,
      linkingNow ? linkPanel(c, timers) : null,
      h('dl.kv.small',
        c.waName ? [h('dt', 'Nom WhatsApp'), h('dd', c.waName)] : null,
        h('dt', c.connectedAt ? 'Connecté' : 'Dernière connexion'), h('dd', c.connectedAt ? ago(new Date(c.connectedAt).toISOString()) : c.lastConnectedAt ? ago(c.lastConnectedAt) : 'jamais'),
        h('dt', 'Agents reliés'), h('dd', (c.agents || []).length ? h('span.chips', c.agents.map((a) => link(`/mes-agents/${a.id}`, { class: 'tag' }, a.name))) : 'aucun')),
      h('div.actions', actions));
    cards.set(c.number, { el, timers });
    return el;
  }

  // Panneau de liaison : choix QR / code, affichage, compte à rebours, passkey.
  function linkPanel(c, timers) {
    const method = c.method || 'qr';
    const choose = (m) => (e) => {
      if (m === method && ['qr', 'pairing', 'connecting'].includes(c.status)) return;
      busy(e.currentTarget, () => post(c, 'pair', { method: m }), 'Génération…');
    };
    const started = ['qr', 'pairing', 'passkey', 'connecting', 'linking'].includes(c.status);
    const seg = h('div.seg.conn-seg', { role: 'group', 'aria-label': 'Méthode de liaison' },
      h('button', { type: 'button', 'aria-pressed': String(started && method === 'qr'), on: { click: choose('qr') } }, icon('qr', 's'), 'QR code'),
      h('button', { type: 'button', 'aria-pressed': String(started && method === 'code'), on: { click: choose('code') } }, icon('key', 's'), 'Code de liaison'));

    let body;
    if (c.status === 'linking') body = h('div.conn-wait', h('span.spin.lg'), h('div.small', 'Liaison acceptée par le téléphone, finalisation…'));
    else if (c.status === 'passkey' || (c.passkey && c.passkey.step !== 'request')) body = passkeyPanel(c);
    else if (!started) {
      body = h('div.conn-start',
        h('p.small.muted', 'Choisissez comment relier ce numéro. Les deux méthodes créent un appareil lié, comme WhatsApp Web.'),
        h('div.row.wrap',
          h('button.btn.primary', { on: { click: choose('qr') } }, icon('qr', 's'), c.status === 'pairing_expired' ? 'Générer un nouveau QR' : 'Afficher le QR'),
          h('button.btn', { on: { click: choose('code') } }, icon('key', 's'), c.status === 'pairing_expired' && c.method === 'code' ? 'Nouveau code' : 'Recevoir un code')));
    } else if (method === 'qr') body = qrPanel(c, timers);
    else body = codePanel(c, timers);
    return h('section.conn-link', started ? seg : null, body,
      c.passkey && c.passkey.step === 'request' && c.status !== 'passkey' ? passkeyOffer(c) : null);
  }

  function countdown(until, total, timers, label) {
    const bar = h('div'); const left = h('span.mono');
    const tick = () => { const ms = (until || 0) - Date.now(); left.textContent = clock(ms); bar.style.setProperty('width', `${Math.max(0, Math.min(100, (ms / total) * 100))}%`); };
    tick(); timers.add(setInterval(tick, 1000));
    return h('div.stack.xs', h('div.row.between.tiny.faint', h('span', label), left), h('div.progress.thin', bar));
  }

  function qrPanel(c, timers) {
    const steps = h('ol.howto.small', h('li', 'Ouvrez WhatsApp sur le téléphone du ', h('b', phone(c.number)), '.'), h('li', 'Réglages (ou menu ⋮) → Appareils connectés → Connecter un appareil.'), h('li', 'Visez ce QR avec l’appareil photo.'));
    if (!c.qr) return h('div.conn-qr', h('div.qr-frame.loading', h('span.spin.lg'), h('span.tiny.faint', 'Génération du QR…')), steps);
    const total = Math.max(1000, (c.qrExpiresAt || Date.now()) - Date.now());
    return h('div.conn-qr',
      h('div.qr-frame', h('img', { src: c.qr, alt: `QR de liaison WhatsApp pour ${phone(c.number)}`, width: 232, height: 232 })),
      h('div.stack.s',
        steps,
        countdown(c.qrExpiresAt, total, timers, 'Renouvelé automatiquement dans'),
        c.lastError ? h('div.notice.warn', icon('alert'), h('div.small', c.lastError)) : null));
  }

  function codePanel(c, timers) {
    if (!c.pairingCode) return h('div.conn-wait', h('span.spin.lg'), h('div.small', 'Demande du code à WhatsApp…'));
    const code = String(c.pairingCode);
    const shown = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
    const total = Math.max(1000, (c.pairingExpiresAt || Date.now()) - Date.now());
    return h('div.stack.s',
      h('div.pair-row', h('div.pair-code', { 'aria-label': `Code de liaison ${shown}` }, shown), h('button.btn.sm', { on: { click: () => copy(code) } }, icon('copy', 's'), 'Copier')),
      countdown(c.pairingExpiresAt, total, timers, 'Expire dans'),
      h('ol.howto.small', h('li', 'Sur le téléphone du ', h('b', phone(c.number)), ' : WhatsApp → Réglages → Appareils connectés.'), h('li', 'Connecter un appareil → « Connecter avec le numéro de téléphone ».'), h('li', 'Saisissez le code ci-dessus (8 caractères).')),
      h('div.row', h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, () => post(c, 'pair', { method: 'code', fresh: true }), 'Génération…') } }, icon('refresh', 's'), 'Nouveau code')));
  }

  // WhatsApp propose la passkey du compte : seule un appareil qui la détient peut signer (jamais le serveur KEWA).
  function passkeyOffer(c) {
    const pk = c.passkey.publicKey;
    let rp = '';
    try { rp = (typeof pk === 'string' ? JSON.parse(pk) : pk || {}).rpId || ''; } catch (x) { rp = ''; }
    const status = h('div.tiny.faint');
    const btn = h('button.btn.sm', { on: { click: () => busy(btn, async () => {
      if (!window.PublicKeyCredential || !navigator.credentials) { status.textContent = 'Ce navigateur ne gère pas les passkeys. Utilisez le QR ou le code.'; return; }
      try {
        const cred = await navigator.credentials.get({ publicKey: requestOptions(pk) });
        await post(c, 'passkey', { assertion: assertionJson(cred) });
      } catch (e) {
        status.textContent = e && e.name === 'SecurityError' ? `Ce navigateur refuse d’utiliser la passkey WhatsApp depuis KEWA${rp ? ` (elle est liée au domaine ${rp})` : ''}. Validez la liaison depuis le téléphone avec le QR ou le code.`
          : e && e.name === 'NotAllowedError' ? 'Opération annulée, ou aucune passkey WhatsApp sur cet appareil.' : (e && e.message) || 'Passkey refusée.';
      }
    }, 'Vérification…') } }, icon('key', 's'), 'Utiliser une passkey de cet appareil');
    return h('div.notice.conn-passkey', icon('shield'), h('div.stack.xs',
      h('div.small', h('b', 'WhatsApp propose aussi la liaison par passkey. '), 'La passkey reste sur l’appareil qui la détient (téléphone, clé de sécurité) : KEWA ne la voit jamais. Le QR ci-dessus reste valable.'),
      h('div.row.wrap', btn), status));
  }

  function passkeyPanel(c) {
    const p = c.passkey || {};
    if (p.step === 'confirm') {
      return h('div.stack.s',
        h('p.small', 'Vérifiez que le téléphone affiche exactement ce code, puis confirmez :'),
        h('div.pair-code', p.code || '—'),
        h('div.row.wrap',
          h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, () => post(c, 'passkey/confirm', { accept: true }), 'Validation…') } }, icon('check', 's'), 'Le code correspond'),
          h('button.btn', { on: { click: (e) => busy(e.currentTarget, () => post(c, 'passkey/confirm', { accept: false }), 'Annulation…') } }, icon('x', 's'), 'Il ne correspond pas')));
    }
    if (p.step === 'error') return h('div.notice.err', icon('alert'), h('div.small', p.error || 'La passkey a été refusée. Utilisez le QR ou le code.'));
    return h('div.conn-wait', h('span.spin.lg'), h('div.small', p.step === 'confirmed' ? 'Code confirmé, liaison en cours…' : 'Vérification de la passkey par WhatsApp…'));
  }

  function rename(c) {
    const label = input({ value: c.label || '', maxlength: 40, placeholder: 'ex. Boutique Akanda' });
    modal({ title: 'Nom du numéro', body: field({ label: 'Nom affiché dans KEWA', control: label }), actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', onClick: async (close) => {
      try { await api(`/api/connections/${c.number}`, { method: 'PATCH', body: { label: label.value } }); c.label = label.value.trim() || null; close(); paintOne(c); toast('Nom enregistré.', 'ok'); } catch (e) { toastError(e); }
    } }] });
  }
  async function removeDialog(c, btn) {
    if (!(await confirmDialog({ title: `Retirer ${phone(c.number)} ?`, message: 'KEWA retire l’appareil lié dans WhatsApp et supprime la liaison de ce numéro. Les agents reliés passeront « à configurer ». Action définitive ; vous pourrez relier le numéro plus tard.', confirm: 'Retirer le numéro', danger: true }))) return;
    busy(btn, async () => { await api(`/api/connections/${c.number}`, { method: 'DELETE' }); list = list.filter((x) => x.number !== c.number); paintAll(); toast('Numéro retiré.', 'ok'); }, 'Suppression…');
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
    modal({ title: 'Connecter un numéro WhatsApp',
      body: h('div.stack', field({ label: 'Numéro WhatsApp (international)', control: h('div.stack.xs', number, preview), required: true }), field({ label: 'Nom (facultatif)', control: label }),
        field({ label: 'Méthode de liaison', control: pick }),
        h('div.notice', icon('shield'), h('div.small', 'KEWA devient un appareil lié de ce numéro, comme WhatsApp Web. La liaison reste sur le serveur KEWA et n’est jamais supprimée sans votre action.'))),
      actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Connecter', kind: 'primary', loading: 'Connexion…', onClick: async (close) => {
        const n = check();
        if (!n) { number.focus(); return; }
        try {
          const r = await api('/api/connections', { method: 'POST', body: { number: n, label: label.value, method } });
          close();
          const fresh = await api('/api/connections'); list = fresh.connections; max = fresh.max;
          paintAll(); upsert(r.connection);
        } catch (e) { toastError(e); }
      } }] });
  }

  paintAll();
  return h('div', head, grid);
}
