// Numéros WhatsApp : ajout, code d'appairage, état en direct, pause, reconnexion, retrait. Aucune suppression automatique.
import { h, icon, link, api, on, busy, modal, toast, toastError, confirmDialog, phone, ago, copy, num, fill, add, clear } from '../core.js';
import { pageHead, tag, CONN, field, input, empty, stagger } from '../ui.js';

export default async function connections(ctx) {
  let { connections: list, max } = await api('/api/connections');
  const grid = h('div');
  const timers = new Set();
  ctx.cleanup(() => timers.forEach(clearInterval));

  const paint = () => {
    timers.forEach(clearInterval); timers.clear();
    fill(grid, list.length ? stagger(h('div.grid.cols-2', list.map(card)))
      : empty({ icon: 'phone', title: 'Aucun numéro connecté', text: 'Ajoutez votre numéro WhatsApp : KEWA affiche un code à saisir dans l’application, rubrique « Appareils connectés ».', action: h('button.btn.primary', { on: { click: addDialog } }, icon('plus', 's'), 'Connecter un numéro') }));
  };
  const upsert = (snap) => { const i = list.findIndex((c) => c.number === snap.number); if (i >= 0) list[i] = { ...list[i], ...snap }; else list.push(snap); paint(); };
  ctx.cleanup(on('connection', (snap) => { const c = list.find((x) => x.number === snap.number); if (c) { Object.assign(c, snap); paint(); if (snap.status === 'online') toast(`+${snap.number} est connecté.`, 'ok'); } }));
  const act = (c, path, label) => async (e) => busy(e.currentTarget, async () => { const r = await api(`/api/connections/${c.number}/${path}`, { method: 'POST' }); upsert(r.connection); if (label) toast(label, 'ok'); });

  function card(c) {
    const actions = [];
    const st = c.status;
    let pairing = null;
    if (st === 'pairing' && c.pairingCode) {
      const code = String(c.pairingCode);
      const shown = code.length === 8 ? `${code.slice(0, 4)}-${code.slice(4)}` : code;
      const bar = h('i'); const left = h('span.mono');
      const total = Math.max(1, (c.pairingExpiresAt || Date.now()) - Date.now());
      const tick = () => { const ms = (c.pairingExpiresAt || 0) - Date.now(); left.textContent = ms > 0 ? `${Math.floor(ms / 60000)}:${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')}` : '0:00'; bar.style.width = `${Math.max(0, Math.min(100, (ms / total) * 100))}%`; };
      tick(); timers.add(setInterval(tick, 1000));
      pairing = h('div.stack', h('div.pair-code', { 'aria-label': `Code d’appairage ${shown}` }, shown),
        h('div.row.between', h('span.small.faint', 'Expire dans ', left), h('button.btn.sm', { on: { click: () => copy(code) } }, icon('copy', 's'), 'Copier')),
        h('div.progress', bar),
        h('ol.steps.small', h('li', 'Ouvrez WhatsApp sur le téléphone de ce numéro.'), h('li', 'Menu ⋮ ou Réglages → Appareils connectés → Connecter un appareil.'), h('li', 'Choisissez « Connecter avec le numéro de téléphone » et saisissez le code.')));
    }
    if (st === 'online') actions.push(h('button.btn.sm', { on: { click: act(c, 'stop', 'Numéro mis en pause.') } }, icon('pause', 's'), 'Mettre en pause'));
    if (['offline', 'stopped', 'reconnecting', 'error', 'replaced'].includes(st)) actions.push(h('button.btn.sm.primary', { on: { click: act(c, 'reconnect') } }, icon('refresh', 's'), 'Reconnecter'));
    if (['unpaired', 'pairing_expired', 'pairing'].includes(st)) actions.push(h('button.btn.sm', { class: st === 'pairing' ? '' : 'primary', on: { click: act(c, 'pair') } }, icon('key', 's'), st === 'pairing' ? 'Nouveau code' : 'Obtenir un code'));
    if (['logged_out', 'replaced', 'error'].includes(st)) actions.push(h('button.btn.sm', { on: { click: async (e) => {
      if (!(await confirmDialog({ title: 'Réappairer ce numéro ?', message: 'L’ancienne session liée sera remplacée par une nouvelle. Vous devrez saisir un nouveau code dans WhatsApp.', confirm: 'Réappairer' }))) return;
      act(c, 'repair')(e);
    } } }, icon('qr', 's'), 'Réappairer'));
    actions.push(h('button.btn.sm.ghost', { on: { click: () => rename(c) } }, icon('edit', 's'), 'Renommer'));
    actions.push(h('button.btn.sm.ghost', { on: { click: () => removeDialog(c) } }, icon('trash', 's'), 'Retirer'));
    const hint = {
      logged_out: 'WhatsApp a fermé la session liée (déconnexion depuis le téléphone). Les fichiers de session sont conservés ; réappairez pour reprendre.',
      replaced: 'Ce numéro a été ouvert dans une autre session KEWA ou un autre outil.',
      pairing_expired: 'Le code n’a pas été saisi à temps. Demandez-en un nouveau.',
      unpaired: 'Ce numéro n’est pas encore relié. Obtenez un code d’appairage.',
      reconnecting: 'Coupure temporaire : KEWA se reconnecte automatiquement.',
      stopped: 'En pause : les agents ne reçoivent plus les messages de ce numéro.',
      error: c.lastError || 'Erreur de connexion.'
    }[st];
    return h('div.card', h('div.stack',
      h('div.row.between', h('div.row', h('div.timeline-icon', { class: st === 'online' ? 'ok' : ['logged_out', 'error', 'replaced'].includes(st) ? 'error' : '' }, icon('phone')),
        h('div', h('div', { style: { 'font-weight': '700' } }, c.label || phone(c.number)), h('div.small.faint', c.label ? phone(c.number) : (c.waName || '')))), tag(CONN, st)),
      hint ? h('div.notice', { class: ['logged_out', 'error', 'replaced'].includes(st) ? 'err' : st === 'pairing_expired' || st === 'unpaired' ? 'warn' : '' }, icon('info'), h('div.small', hint)) : null,
      pairing,
      h('dl.kv.small', c.waName ? [h('dt', 'Nom WhatsApp'), h('dd', c.waName)] : null,
        h('dt', c.connectedAt ? 'Connecté' : 'Dernière connexion'), h('dd', c.connectedAt ? ago(new Date(c.connectedAt).toISOString()) : c.lastConnectedAt ? ago(c.lastConnectedAt) : 'jamais'),
        h('dt', 'Agents reliés'), h('dd', (c.agents || []).length ? h('span.chips', c.agents.map((a) => link(`/mes-agents/${a.id}`, { class: 'tag' }, a.name))) : 'aucun')),
      h('div.actions', actions)));
  }

  function rename(c) {
    const label = input({ value: c.label || '', maxlength: 40, placeholder: 'ex. Boutique Akanda' });
    modal({ title: 'Nom du numéro', body: field({ label: 'Nom affiché dans KEWA', control: label }), actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Enregistrer', kind: 'primary', onClick: async (close) => {
      try { await api(`/api/connections/${c.number}`, { method: 'PATCH', body: { label: label.value } }); c.label = label.value.trim() || null; close(); paint(); } catch (e) { toastError(e); }
    } }] });
  }
  async function removeDialog(c) {
    if (!(await confirmDialog({ title: `Retirer ${phone(c.number)} ?`, message: 'KEWA se déconnecte de WhatsApp et supprime la session de ce numéro. Les agents reliés passeront « à configurer ». Cette action est définitive ; vous pourrez reconnecter le numéro plus tard avec un nouveau code.', confirm: 'Retirer le numéro', danger: true }))) return;
    try { await api(`/api/connections/${c.number}`, { method: 'DELETE' }); list = list.filter((x) => x.number !== c.number); paint(); toast('Numéro retiré.', 'ok'); } catch (e) { toastError(e); }
  }
  function addDialog() {
    const number = input({ inputmode: 'numeric', autocomplete: 'tel', placeholder: '241 07 12 34 56', maxlength: 24 });
    const label = input({ maxlength: 40, placeholder: 'ex. Boutique Akanda' });
    modal({ title: 'Connecter un numéro WhatsApp',
      body: h('div', field({ label: 'Numéro avec indicatif pays', control: number, required: true, hint: 'Sans « + » ni zéro initial après l’indicatif. Exemple Gabon : 241 suivi du numéro.' }), field({ label: 'Nom (facultatif)', control: label }),
        h('div.notice', icon('shield'), h('div.small', 'Un code d’appairage s’affichera. La session reste stockée sur le serveur KEWA et n’est jamais supprimée sans votre action.'))),
      actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Obtenir le code', kind: 'primary', onClick: async (close) => {
        try { const r = await api('/api/connections', { method: 'POST', body: { number: number.value, label: label.value } }); close(); const fresh = await api('/api/connections'); list = fresh.connections; upsert(r.connection); } catch (e) { toastError(e); }
      } }] });
  }

  paint();
  return h('div',
    pageHead({ module: 'module.connections', lead: 'Reliez vos numéros par code d’appairage. Une coupure ou un redémarrage ne supprime jamais une session : KEWA se reconnecte seul.',
      actions: [h('span.small.faint', `${num(list.length)} / ${num(max)} numéro(s)`), h('button.btn.primary', { on: { click: addDialog }, disabled: list.length >= max }, icon('plus', 's'), 'Connecter un numéro')] }),
    grid);
}
