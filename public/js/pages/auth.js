// Connexion, inscription et récupération : approbation par e-mail (flux d'origine conservé), mot de passe facultatif, 2FA facultative.
import { h, icon, link, api, go, busy, toastError, store, fill } from '../core.js';
import { field, input, seg } from '../ui.js';
import { refreshSession } from '../main.js';
import { logoNode } from '../site.js';
import { liveAvatar } from '../stage.js';
import { SLOGAN, SIGNATURE } from '../brand.js';

const KEY = 'kewa-pending-auth';
const TEXT = {
  login: { title: 'Connexion', sub: 'Recevez un lien d’approbation par e-mail, ou utilisez votre mot de passe si vous en avez défini un.' },
  create: { title: 'Créer un compte', sub: 'Pas de mot de passe obligatoire : vous validez simplement la création depuis votre boîte e-mail.' },
  reset: { title: 'Récupérer l’accès', sub: 'Nous envoyons un lien d’approbation. Une fois validé, vous pourrez définir un nouveau mot de passe.' }
};
const REASONS = {
  refused: 'La demande a été refusée depuis l’e-mail.', unknown: 'Aucun compte n’est associé à cette adresse. Créez un compte.',
  disabled: 'Ce compte est désactivé.', registration_closed: 'Les inscriptions sont momentanément fermées.', create_limit: 'Trop de comptes créés depuis ce réseau aujourd’hui.',
  superseded: 'Une demande plus récente a remplacé celle-ci.', expired: 'La demande a expiré.'
};

export default async function auth(ctx) {
  const mode = ctx.opts.mode;
  const next = ctx.query.get('next') || '/tableau-de-bord';
  const body = h('div');
  const card = h('div.auth-card', h('h1', TEXT[mode].title), h('p.sub', TEXT[mode].sub), body);
  let timer = null;
  ctx.cleanup(() => clearTimeout(timer));

  const done = async (r) => {
    sessionStorage.removeItem(KEY);
    await refreshSession();
    if (r && r.reset) return go('/parametres?section=securite&reset=1', { replace: true });
    go(r && r.created ? '/tableau-de-bord?bienvenue=1' : next, { replace: true });
  };

  function mfaStep(ticket, reset) {
    const code = input({ inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: 8, class: 'code-input', placeholder: '000000' });
    const btn = h('button.btn.primary.block', { type: 'submit' }, 'Valider');
    fill(body, h('form', { on: { submit: (e) => { e.preventDefault(); busy(btn, async () => { const r = await api('/auth/mfa', { method: 'POST', body: { ticket, code: code.value.replace(/\s/g, '') } }); await done({ ...r, reset: reset || r.reset }); }); } } },
      h('div.notice', icon('shield-check'), h('div', 'Double authentification activée : saisissez le code à 6 chiffres de votre application d’authentification.')),
      h('div', { style: { height: '14px' } }),
      field({ label: 'Code de vérification', control: code }), btn));
    code.focus();
  }

  function waiting(req) {
    sessionStorage.setItem(KEY, JSON.stringify({ ...req, mode }));
    const left = h('span.mono');
    const status = h('p.muted', 'En attente de votre approbation…');
    const resend = h('button.btn.ghost.sm', { type: 'button', disabled: true, on: { click: () => { cancel(false); form(req.rawEmail); } } }, 'Renvoyer un e-mail');
    fill(body, h('div.wait',
      h('div.wait-ring', icon('mail', 'l')),
      h('h2', 'Vérifiez votre boîte e-mail'),
      h('p', 'Un message a été envoyé à ', h('strong', req.email), '. Ouvrez-le et choisissez « Accepter ». Cette page se mettra à jour toute seule.'),
      status, h('p.small.faint', 'Expire dans ', left),
      h('div.row', { style: { 'justify-content': 'center' } }, resend, h('button.btn.ghost.sm', { type: 'button', on: { click: () => cancel(true) } }, 'Annuler')),
      h('p.tiny.faint', 'Vous ne trouvez pas l’e-mail ? Regardez dans les courriers indésirables.')));
    setTimeout(() => { resend.disabled = false; }, req.cooldownMs || 45000);
    const tick = async () => {
      const ms = req.expiresAt - Date.now();
      left.textContent = ms > 0 ? `${Math.floor(ms / 60000)} min ${String(Math.floor((ms % 60000) / 1000)).padStart(2, '0')} s` : 'expiré';
      let r;
      try { r = await api('/auth/email/status', { method: 'POST', body: { id: req.requestId, secret: req.secret } }); }
      catch (e) { status.textContent = e.message; timer = setTimeout(tick, 5000); return; }
      if (r.status === 'pending') { timer = setTimeout(tick, 2500); return; }
      sessionStorage.removeItem(KEY);
      if (r.status === 'approved') return done(r);
      if (r.status === 'mfa_required') return mfaStep(r.ticket, req.mode === 'reset');
      const msg = REASONS[r.reason] || REASONS[r.status] || 'La demande n’est plus valide.';
      fill(body, h('div.notice.err', icon('alert'), h('div', msg)), h('div', { style: { height: '14px' } }), h('button.btn.primary.block', { on: { click: () => form(req.rawEmail) } }, 'Recommencer'));
    };
    tick();
    async function cancel(back) {
      clearTimeout(timer);
      sessionStorage.removeItem(KEY);
      api('/auth/email/cancel', { method: 'POST', body: { id: req.requestId, secret: req.secret } }).catch(() => {});
      if (back) form(req.rawEmail);
    }
  }

  function form(prefill = '', method = 'email') {
    const email = input({ type: 'email', autocomplete: 'email', required: true, value: prefill, placeholder: 'vous@exemple.ga' });
    const name = input({ autocomplete: 'name', maxlength: 60, placeholder: 'Votre nom ou celui de votre activité' });
    const pw = input({ type: 'password', autocomplete: 'current-password', required: true });
    const btn = h('button.btn.primary.block', { type: 'submit' }, method === 'password' ? 'Se connecter' : mode === 'create' ? 'Recevoir le lien de création' : 'Recevoir le lien de connexion');
    const submit = (e) => {
      e.preventDefault();
      busy(btn, async () => {
        if (method === 'password') {
          const r = await api('/auth/password/login', { method: 'POST', body: { email: email.value, password: pw.value } });
          if (r.status === 'mfa_required') return mfaStep(r.ticket);
          return done(r);
        }
        const r = await api('/auth/email/request', { method: 'POST', body: { email: email.value, purpose: mode, ...(mode === 'create' ? { name: name.value } : {}) } });
        waiting({ ...r, rawEmail: email.value });
      });
    };
    fill(body, 
      mode === 'login' ? h('div', { style: { 'margin-bottom': '16px' } }, seg([['email', 'Lien par e-mail'], ['password', 'Mot de passe']], method, (m) => form(email.value, m))) : null,
      h('form', { on: { submit } },
        mode === 'create' ? field({ label: 'Nom', control: name, required: true }) : null,
        field({ label: 'Adresse e-mail', control: email, required: true }),
        method === 'password' ? field({ label: 'Mot de passe', control: pw, required: true }) : null,
        btn),
      h('div.stack.s', { style: { 'margin-top': '18px' } },
        mode !== 'login' ? h('p.small', 'Déjà un compte ? ', link('/connexion', 'Se connecter')) : h('p.small', 'Nouveau sur KEWA ? ', link('/inscription', 'Créer un compte')),
        mode !== 'reset' ? h('p.small', 'Accès perdu ? ', link('/recuperation', 'Récupérer mon compte')) : null));
    (mode === 'create' ? name : email).focus();
  }

  const saved = (() => { try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch (e) { return null; } })();
  if (saved && saved.mode === mode && saved.expiresAt > Date.now()) waiting(saved); else form();

  // Quelques agents réellement publiés accueillent le visiteur (aucun visage inventé pour l'occasion).
  const faces = h('div.auth-avatars', { 'aria-hidden': 'true' });
  api('/api/marketplace?size=6&sort=popular').then((r) => (r.items || []).slice(0, 4).forEach((a, i) => { const f = h('div', liveAvatar(a, { animated: i === 0 })); f.style.setProperty('--i', i); faces.appendChild(f); })).catch(() => {});
  return h('div.auth-wrap',
    h('aside.auth-side',
      link('/', { class: 'logo', 'aria-label': 'KEWA — accueil' }, logoNode({ variant: 'horizontal', tone: 'light' })),
      h('div.as-hide-m', h('h2', SLOGAN), h('p', 'Vos agents travaillent sur WhatsApp ; vous gardez la main depuis le web. Aucune commande à retenir.'), faces),
      h('p.small.as-hide-m', { style: { opacity: '.7' } }, SIGNATURE)),
    h('main.auth-main', card));
}
