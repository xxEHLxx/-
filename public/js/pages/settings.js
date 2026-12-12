// Paramètres du compte : profil, apparence, e-mail, mot de passe facultatif, 2FA facultative, sessions.
import { h, icon, api, busy, modal, toast, toastError, confirmDialog, store, applyTheme, applyMotion, ago, copy, go, fill, add } from '../core.js';
import { pageHead, field, input, seg, toggle, tabs, errorBox } from '../ui.js';
import { refreshSession, updateNav, logout } from '../main.js';

export default async function settings(ctx) {
  const acc = await api('/api/account');
  let u = acc.user;
  const resetMode = ctx.query.get('reset') === '1' && acc.resetGrant;
  let section = ['profil', 'securite', 'sessions'].includes(ctx.query.get('section')) ? ctx.query.get('section') : (resetMode ? 'securite' : 'profil');
  const body = h('div');

  function profile() {
    const name = input({ value: u.name || '', maxlength: 60 });
    const theme = (u.preferences && u.preferences.theme) || localStorage.getItem('kewa-theme') || 'light';
    const motion = toggle('Réduire les animations', !!(u.preferences && u.preferences.reducedMotion), async (v) => {
      applyMotion(v);
      try { await api('/api/account', { method: 'PATCH', body: { preferences: { reducedMotion: v } } }); } catch (e) { toastError(e); }
    });
    const newEmail = input({ type: 'email', placeholder: 'nouvelle@adresse.ga' });
    return h('div.stack.l',
      h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Profil'),
        field({ label: 'Nom', control: name }),
        h('dl.kv', h('dt', 'Adresse e-mail'), h('dd', u.email, u.emailVerified ? h('span.tag.ok', { style: { 'margin-left': '8px' } }, 'vérifiée') : null),
          h('dt', 'Rôle'), h('dd', acc.roles[u.role] || u.role), h('dt', 'Membre depuis'), h('dd', u.createdAt ? new Date(u.createdAt).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—')),
        h('div.row', { style: { 'justify-content': 'flex-end', 'margin-top': '14px' } }, h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, async () => { u = (await api('/api/account', { method: 'PATCH', body: { name: name.value } })).user; store.user = { ...store.user, ...u }; updateNav(); toast('Profil enregistré.', 'ok'); }) } }, 'Enregistrer'))),
      h('div.card', h('h2', { style: { 'margin-bottom': '14px' } }, 'Apparence'),
        h('div.field', h('span.label', 'Thème'), seg([['light', 'Clair (recommandé)'], ['system', 'Automatique'], ['dark', 'Sombre']], theme, async (v) => { applyTheme(v); try { await api('/api/account', { method: 'PATCH', body: { preferences: { theme: v } } }); } catch (e) { toastError(e); } })),
        motion),
      h('div.card', h('h2', { style: { 'margin-bottom': '6px' } }, 'Changer d’adresse e-mail'), h('p.small.muted', { style: { 'margin-bottom': '12px' } }, 'Double validation : l’adresse actuelle approuve d’abord, puis la nouvelle confirme.'),
        h('form.row', { on: { submit: (e) => { e.preventDefault(); const b = e.target.querySelector('button'); busy(b, async () => { const r = await api('/api/account/email', { method: 'POST', body: { email: newEmail.value } }); emailWait(r, newEmail.value); }); } } },
          h('div', { style: { flex: '1', 'min-width': '220px' } }, newEmail), h('button.btn', { type: 'submit' }, icon('mail', 's'), 'Demander le changement'))));
  }

  function emailWait(req) {
    let timer = null;
    const status = h('p.muted', `Un e-mail a été envoyé à ${req.email}. Approuvez-le, puis confirmez depuis la nouvelle adresse.`);
    const m = modal({ title: 'Validation en cours', body: h('div.wait', h('div.wait-ring', icon('mail', 'l')), status), onClose: () => clearTimeout(timer) });
    const tick = async () => {
      let r; try { r = await api('/auth/email/status', { method: 'POST', body: { id: req.requestId, secret: req.secret } }); } catch (e) { timer = setTimeout(tick, 5000); return; }
      if (r.status === 'pending') { if (r.stage === 'new') status.textContent = 'Première validation reçue. Confirmez maintenant depuis la nouvelle adresse.'; timer = setTimeout(tick, 3000); return; }
      m.close();
      if (r.status === 'approved') { toast('Adresse e-mail modifiée. Reconnectez-vous.', 'ok'); await refreshSession(); go('/connexion'); }
      else toast('Le changement d’adresse n’a pas abouti.', 'err');
    };
    tick();
  }

  function security() {
    const box = h('div.stack.l');
    const cur = input({ type: 'password', autocomplete: 'current-password' });
    const pw = input({ type: 'password', autocomplete: 'new-password', minlength: 10 });
    const pw2 = input({ type: 'password', autocomplete: 'new-password' });
    const pwCard = h('div.card', h('h2', { style: { 'margin-bottom': '6px' } }, 'Mot de passe (facultatif)'),
      h('p.small.muted', { style: { 'margin-bottom': '12px' } }, u.hasPassword ? 'Vous pouvez vous connecter par mot de passe ou par lien e-mail.' : 'Sans mot de passe, vous vous connectez par lien d’approbation e-mail. Définissez-en un pour une connexion plus rapide.'),
      resetMode ? h('div.notice.ok', { style: { 'margin-bottom': '12px' } }, icon('key'), h('div.small', 'Accès récupéré : définissez un nouveau mot de passe dans les 15 minutes, sans saisir l’ancien.')) : null,
      h('form', { on: { submit: (e) => { e.preventDefault(); const b = e.target.querySelector('button[type=submit]'); busy(b, async () => {
        if (pw.value !== pw2.value) throw new Error('Les deux mots de passe ne correspondent pas.');
        await api('/api/account/password', { method: 'POST', body: { current: cur.value || undefined, password: pw.value } });
        toast('Mot de passe enregistré.', 'ok'); history.replaceState({}, '', '/parametres?section=securite'); ctx.rerender();
      }); } } },
        u.hasPassword && !resetMode ? field({ label: 'Mot de passe actuel', control: cur }) : null,
        h('div.grid.cols-2', field({ label: 'Nouveau mot de passe', control: pw, hint: '10 caractères minimum.' }), field({ label: 'Confirmation', control: pw2 })),
        h('div.row', { style: { 'justify-content': 'flex-end' } },
          u.hasPassword ? h('button.btn.ghost', { type: 'button', on: { click: removePassword } }, 'Supprimer le mot de passe') : null,
          h('button.btn.primary', { type: 'submit' }, u.hasPassword ? 'Changer' : 'Définir'))));
    async function removePassword() {
      const c = input({ type: 'password', autocomplete: 'current-password' });
      modal({ title: 'Supprimer le mot de passe ?', body: h('div', h('p.muted', { style: { 'margin-bottom': '12px' } }, 'Vous vous connecterez uniquement par lien e-mail.'), field({ label: 'Mot de passe actuel', control: c })),
        actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Supprimer', kind: 'danger', onClick: async (close) => { try { await api('/api/account/password', { method: 'DELETE', body: { current: c.value } }); close(); toast('Mot de passe supprimé.', 'ok'); ctx.rerender(); } catch (e) { toastError(e); } } }] });
    }
    const tfa = h('div.card', h('div.card-head', h('h2', 'Double authentification (facultative)'), h('span.tag', { class: u.totpEnabled ? 'ok' : '' }, u.totpEnabled ? 'Activée' : 'Désactivée')),
      h('p.small.muted', { style: { 'margin-bottom': '12px' } }, 'Un code à 6 chiffres d’une application d’authentification (Google Authenticator, Aegis, 2FAS…) est demandé après l’e-mail ou le mot de passe.'),
      u.totpEnabled ? h('button.btn', { on: { click: () => codeDialog('Désactiver la double authentification', '/api/account/2fa/disable', 'Double authentification désactivée.') } }, 'Désactiver')
        : h('button.btn.primary', { on: { click: (e) => busy(e.currentTarget, setup2fa) } }, icon('shield-check', 's'), 'Activer'));
    async function setup2fa() {
      const r = await api('/api/account/2fa/setup', { method: 'POST' });
      const code = input({ inputmode: 'numeric', maxlength: 8, class: 'code-input', placeholder: '000000' });
      const grouped = r.secret.replace(/(.{4})/g, '$1 ').trim();
      modal({ title: 'Activer la double authentification', wide: true,
        body: h('div.stack', h('ol.steps',
          h('li', h('div', 'Sur mobile, ', h('a', { href: r.uri }, 'ouvrez ce lien dans votre application'), ' ; sinon ajoutez un compte manuellement avec la clé :')),
          h('li', h('div.stack.s', h('div.pair-code', { style: { 'font-size': '18px' } }, grouped), h('button.btn.sm', { on: { click: () => copy(r.secret) } }, icon('copy', 's'), 'Copier la clé'))),
          h('li', 'Saisissez le code affiché par l’application.')), field({ label: 'Code', control: code })),
        actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Activer', kind: 'primary', onClick: async (close) => { try { await api('/api/account/2fa/enable', { method: 'POST', body: { code: code.value.replace(/\s/g, '') } }); close(); toast('Double authentification activée.', 'ok'); await refreshSession(); ctx.rerender(); } catch (e) { toastError(e); } } }] });
    }
    function codeDialog(title, path, ok) {
      const code = input({ inputmode: 'numeric', maxlength: 8, class: 'code-input', placeholder: '000000' });
      modal({ title, body: field({ label: 'Code actuel de votre application', control: code }), actions: [{ label: 'Annuler', kind: 'ghost' }, { label: 'Confirmer', kind: 'primary', onClick: async (close) => { try { await api(path, { method: 'POST', body: { code: code.value.replace(/\s/g, '') } }); close(); toast(ok, 'ok'); await refreshSession(); ctx.rerender(); } catch (e) { toastError(e); } } }] });
    }
    add(box, pwCard, tfa);
    return box;
  }

  async function sessions() {
    const { sessions: list } = await api('/api/account/sessions');
    return h('div.card', h('div.card-head', h('h2', 'Appareils connectés'), h('button.btn.sm', { on: { click: async (e) => {
      if (!(await confirmDialog({ title: 'Déconnecter tous les appareils ?', message: 'Toutes les sessions, y compris celle-ci, seront fermées.', confirm: 'Tout déconnecter', danger: true }))) return;
      busy(e.currentTarget, async () => { await api('/api/account/sessions/revoke-all', { method: 'POST' }); await logout(); });
    } } }, icon('logout', 's'), 'Tout déconnecter')),
      h('div.list', list.map((s) => h('div.list-item', h('div.timeline-icon', { class: s.current ? 'ok' : '' }, icon('monitor')),
        h('div.li-main', h('div.li-title', s.device || 'Appareil', s.current ? h('span.tag.ok', { style: { 'margin-left': '8px' } }, 'cet appareil') : null), h('div.li-meta', `${s.method || ''} · ${s.ip || ''} · actif ${ago(s.lastSeenAt)} · ouvert ${ago(s.createdAt)}`)),
        s.current ? null : h('button.btn.sm.ghost', { on: { click: (e) => busy(e.currentTarget, async () => { await api(`/api/account/sessions/${encodeURIComponent(s.id)}`, { method: 'DELETE' }); toast('Session fermée.', 'ok'); show('sessions'); }) } }, 'Déconnecter')))));
  }

  const panels = { profil: profile, securite: security, sessions };
  async function show(k) {
    section = k;
    fill(body, h('div.skeleton', { style: { height: '200px' } }));
    try { fill(body, await panels[k]()); } catch (e) { fill(body, errorBox(e, () => show(k))); }
  }
  show(section);
  return h('div', pageHead({ module: 'module.settings', lead: 'Votre compte, votre sécurité et vos préférences.' }),
    tabs([['profil', 'Profil', 'user'], ['securite', 'Sécurité', 'lock'], ['sessions', 'Sessions', 'monitor']], section, show), body);
}
