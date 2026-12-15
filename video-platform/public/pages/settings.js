import { h, icon, clear, avatarEl, fmtDate, fmtDateTime, fmtAgo } from '/assets/js/dom.js';
import { get, post, patch, del, api } from '/assets/js/api.js';
import { state, setUser, setPref, applyTheme, refreshMe } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { toast, toastError, confirmDialog, busy, formError, modal } from '/assets/js/ui.js';
import { passwordInput, strengthMeter } from './_auth.js';

const SECTIONS = [
  ['profile', 'user', 'Profil'],
  ['channel', 'film', 'Chaîne'],
  ['security', 'key', 'Sécurité et appareils'],
  ['notifications', 'bell', 'Notifications'],
  ['playback', 'play', 'Lecture et affichage'],
  ['privacy', 'eye', 'Confidentialité'],
  ['blocked', 'block', 'Utilisateurs bloqués'],
  ['data', 'download', 'Vos données'],
  ['moderation', 'shield', 'Modération et recours'],
];

const row = (title, desc, control) => h('div.setting-row', h('div', h('div', { style: { fontWeight: 700 } }, title), desc ? h('div.desc', desc) : null), control);
function toggle(checked, onChange, label) {
  const input = h('input', { type: 'checkbox', checked, 'aria-label': label });
  input.addEventListener('change', async () => {
    input.disabled = true;
    try { await onChange(input.checked); } catch (err) { input.checked = !input.checked; toastError(err); } finally { input.disabled = false; }
  });
  return h('label.switch', input);
}
function imageUpload(endpoint, onDone) {
  return () => {
    const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
    input.addEventListener('change', async () => {
      const f = input.files[0];
      input.remove();
      if (!f) return;
      if (f.size > state.config.images.maxUploadBytes) { toast('Image trop lourde.', { error: true }); return; }
      try { const r = await api('POST', endpoint, f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } }); await onDone(r.url); toast('Image mise à jour.'); } catch (err) { toastError(err); }
    });
    document.body.append(input);
    input.click();
  };
}

/* ------------------------------------------------------------------ */
async function profileSection() {
  const u = state.user;
  const err = formError();
  const avatarBox = h('span', avatarEl(u.avatar, u.displayName, 'avatar-xl'));
  const bannerBox = h('div.banner-preview', u.banner ? h('img', { src: u.banner, alt: '' }) : null);
  const displayName = h('input.input', { id: 'dn', value: u.displayName, maxlength: 60 });
  const username = h('input.input', { id: 'un', value: u.username, maxlength: 30, autocapitalize: 'off' });
  const bio = h('textarea.textarea', { id: 'bio', rows: 4, maxlength: 1000 }, u.biography || '');
  const save = h('button.btn.btn-primary', { type: 'submit' }, 'Enregistrer');
  const form = h('form', { novalidate: true }, err.el,
    h('div.field', h('label', { for: 'dn' }, 'Nom affiché'), displayName),
    h('div.field', h('label', { for: 'un' }, 'Identifiant'), username, h('span.hint', `Adresse du profil : ${location.origin}/u/${u.username}`)),
    h('div.field', h('label', { for: 'bio' }, 'Biographie'), bio),
    h('div.form-actions', save));
  form.addEventListener('submit', (e) => {
    e.preventDefault(); err.hide();
    busy(save, async () => {
      try { const r = await patch('/api/me/profile', { display_name: displayName.value, username: username.value.trim().toLowerCase(), biography: bio.value }); setUser(r.user); toast('Profil enregistré.'); } catch (e2) { err.show(e2.message); }
    });
  });
  const refreshImgs = async () => { const user = await refreshMe(); clear(avatarBox).append(avatarEl(user.avatar, user.displayName, 'avatar-xl')); clear(bannerBox).append(user.banner ? h('img', { src: user.banner, alt: '' }) : ''); };
  return h('div',
    h('div.image-edit', { style: { marginBottom: '20px' } }, avatarBox,
      h('div.row-wrap',
        h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: imageUpload('/api/me/avatar', refreshImgs) }, 'Changer la photo'),
        u.avatar ? h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { try { await del('/api/me/avatar'); await refreshImgs(); } catch (e) { toastError(e); } } }, 'Retirer') : null)),
    h('div.field', h('div.label', 'Bannière du profil'), bannerBox,
      h('div.row-wrap', { style: { marginTop: '8px' } },
        h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: imageUpload('/api/me/banner', refreshImgs) }, 'Changer la bannière'),
        u.banner ? h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { try { await del('/api/me/banner'); await refreshImgs(); } catch (e) { toastError(e); } } }, 'Retirer') : null)),
    form);
}

async function channelSection() {
  if (!state.user.channel) return h('p.muted', 'Aucune chaîne associée à ce compte.');
  const { channel: c } = await get(`/api/channels/${encodeURIComponent(state.user.channel.slug)}`);
  const err = formError();
  const name = h('input.input', { id: 'cn', value: c.name, maxlength: 60 });
  const slug = h('input.input', { id: 'cs', value: c.slug, maxlength: 40, autocapitalize: 'off' });
  const desc = h('textarea.textarea', { id: 'cd', rows: 6, maxlength: 5000 }, c.description || '');
  const links = h('div.stack', { style: { gap: '8px' } });
  const addLink = (l = { title: '', url: '' }) => {
    if (links.children.length >= 5) return;
    const r = h('div.row', h('input.input', { value: l.title, placeholder: 'Titre', maxlength: 40, 'aria-label': 'Titre du lien', style: { maxWidth: '180px' } }),
      h('input.input', { value: l.url, placeholder: 'https://…', type: 'url', 'aria-label': 'Adresse du lien' }),
      h('button.icon-btn', { type: 'button', 'aria-label': 'Retirer ce lien', onclick: () => r.remove() }, icon('close', 'i-sm')));
    links.append(r);
  };
  (c.links || []).forEach(addLink);
  const save = h('button.btn.btn-primary', { type: 'submit' }, 'Enregistrer');
  const avatarBox = h('span', avatarEl(c.avatar, c.name, 'avatar-xl'));
  const bannerBox = h('div.banner-preview', c.banner ? h('img', { src: c.banner, alt: '' }) : null);
  const reload = async () => {
    const { channel: fresh } = await get(`/api/channels/${encodeURIComponent(state.user.channel.slug)}`);
    clear(avatarBox).append(avatarEl(fresh.avatar, fresh.name, 'avatar-xl'));
    clear(bannerBox).append(fresh.banner ? h('img', { src: fresh.banner, alt: '' }) : '');
    refreshMe().catch(() => {});
  };
  const form = h('form', { novalidate: true }, err.el,
    h('div.field', h('label', { for: 'cn' }, 'Nom de la chaîne'), name),
    h('div.field', h('label', { for: 'cs' }, 'Adresse'), slug, h('span.hint', `${location.origin}/c/…`)),
    h('div.field', h('label', { for: 'cd' }, 'Description'), desc),
    h('div.field', h('div.label', 'Liens (5 au maximum)'), links, h('button.btn.btn-ghost.btn-sm', { type: 'button', style: { alignSelf: 'flex-start' }, onclick: () => addLink() }, icon('plus', 'i-sm'), 'Ajouter un lien')),
    h('div.form-actions', save));
  form.addEventListener('submit', (e) => {
    e.preventDefault(); err.hide();
    const l = [...links.children].map((r) => ({ title: r.children[0].value.trim(), url: r.children[1].value.trim() })).filter((x) => x.title || x.url);
    busy(save, async () => {
      try {
        const r = await patch('/api/me/channel', { name: name.value, slug: slug.value.trim().toLowerCase(), description: desc.value, links: l });
        await refreshMe();
        toast('Chaîne enregistrée.');
        if (r.channel.slug !== c.slug) c.slug = r.channel.slug;
      } catch (e2) { err.show(e2.message); }
    });
  });
  return h('div',
    h('div.image-edit', { style: { marginBottom: '20px' } }, avatarBox,
      h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: imageUpload('/api/me/channel/avatar', reload) }, 'Changer l’avatar de la chaîne')),
    h('div.field', h('div.label', 'Bannière de la chaîne'), bannerBox,
      h('div.row-wrap', { style: { marginTop: '8px' } }, h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: imageUpload('/api/me/channel/banner', reload) }, 'Changer la bannière'),
        c.banner ? h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { try { await del('/api/me/channel/banner'); await reload(); } catch (e) { toastError(e); } } }, 'Retirer') : null)),
    form,
    h('p.small', { style: { marginTop: '12px' } }, h('a.link', { href: `/c/${c.slug}` }, 'Voir la chaîne')));
}

function deviceLabel(ua) {
  if (!ua) return 'Appareil inconnu';
  const os = /iPhone|iPad/.test(ua) ? 'iOS' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'macOS' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Système inconnu';
  const br = /Edg\//.test(ua) ? 'Edge' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : 'Navigateur';
  return `${br} sur ${os}`;
}

async function securitySection() {
  const err = formError();
  const current = passwordInput({ name: 'current', id: 'current', autocomplete: 'current-password', label: 'Mot de passe actuel' });
  const next = passwordInput({ name: 'new', id: 'newpw', autocomplete: 'new-password', label: 'Nouveau mot de passe' });
  const confirm = passwordInput({ name: 'confirm', id: 'confirmpw', autocomplete: 'new-password', label: 'Confirmer le nouveau mot de passe' });
  const meter = strengthMeter();
  next.field.append(meter.el);
  meter.update('', []);
  next.input.addEventListener('input', () => meter.update(next.input.value, [state.user.username]));
  const save = h('button.btn.btn-primary', { type: 'submit' }, 'Changer le mot de passe');
  const pwForm = h('form', { novalidate: true }, err.el, current.field, next.field, confirm.field, h('div.form-actions', save));
  pwForm.addEventListener('submit', (e) => {
    e.preventDefault(); err.hide();
    const s = meter.update(next.input.value, [state.user.username]);
    if (s.problems.length) return err.show(`Mot de passe trop faible : il faut ${s.problems.join(' ; ')}.`);
    if (next.input.value !== confirm.input.value) return err.show('Les deux mots de passe ne correspondent pas.');
    return busy(save, async () => {
      try {
        await post('/api/auth/password', { current_password: current.input.value, new_password: next.input.value });
        pwForm.reset(); meter.update('', []);
        toast('Mot de passe modifié. Vos autres appareils ont été déconnectés.');
        loadSessions();
      } catch (e2) { err.show(e2.message); }
    });
  });

  const sessions = h('div');
  async function loadSessions() {
    try {
      const { sessions: list } = await get('/api/auth/sessions');
      clear(sessions);
      for (const s of list) {
        sessions.append(h('div.session-item', icon(/Mobile|Android|iPhone/.test(s.userAgent || '') ? 'devices' : 'devices'),
          h('div.grow', h('div', { style: { fontWeight: 700 } }, deviceLabel(s.userAgent), s.current ? h('span.badge.badge-accent', { style: { marginLeft: '8px' } }, 'Cet appareil') : null),
            h('div.small.muted', `Connexion le ${fmtDateTime(s.createdAt)} · dernière activité ${fmtAgo(s.lastActiveAt)}${s.ip ? ` · IP ${s.ip}` : ''}`)),
          h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
            if (s.current && !(await confirmDialog({ title: 'Déconnecter cet appareil', message: 'Vous allez être déconnecté de cet appareil.', confirmLabel: 'Déconnecter' }))) return;
            try {
              await del(`/api/auth/sessions/${s.id}`);
              if (s.current) { setUser(null); navigate('/login'); return; }
              toast('Appareil déconnecté (effectif sous 30 secondes au plus).'); loadSessions();
            } catch (e2) { toastError(e2); }
          } }, 'Déconnecter')));
      }
    } catch (e2) { clear(sessions).append(h('p.form-error', e2.message)); }
  }
  await loadSessions();
  return h('div',
    h('h3', { style: { marginBottom: '12px' } }, 'Mot de passe'), pwForm,
    h('h3', { style: { margin: '28px 0 8px' } }, 'Appareils connectés'),
    h('p.small.muted', 'Déconnectez un appareil que vous ne reconnaissez pas, puis changez votre mot de passe.'),
    sessions,
    h('div.form-actions', { style: { justifyContent: 'flex-start' } },
      h('button.btn.btn-danger', { type: 'button', onclick: async () => {
        if (!(await confirmDialog({ title: 'Se déconnecter partout', message: 'Tous vos appareils, y compris celui-ci, seront déconnectés.', confirmLabel: 'Tout déconnecter', danger: true }))) return;
        try { await post('/api/auth/logout-all'); setUser(null); navigate('/login'); } catch (e2) { toastError(e2); }
      } }, icon('logout', 'i-sm'), 'Se déconnecter de tous les appareils')));
}

async function notificationsSection() {
  const { preferences: p } = await get('/api/me/preferences');
  const np = { ...p.notification_prefs };
  const types = [
    ['new_video', 'Nouvelles vidéos', 'Des chaînes auxquelles vous êtes abonné (si la cloche de la chaîne est active).'],
    ['comment_reply', 'Réponses', 'Quand quelqu’un répond à vos commentaires.'],
    ['new_comment', 'Commentaires sur vos vidéos', null],
    ['reaction', 'Réactions', 'Quand vos vidéos ou commentaires plaisent (regroupées).'],
    ['new_subscriber', 'Nouveaux abonnés', null],
    ['appeal', 'Recours', 'Résultat de vos contestations de décisions de modération.'],
    ['account', 'Compte et partages', 'Sécurité du compte, vidéos privées partagées avec vous.'],
  ];
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const browserToggle = toggle(Boolean(p.browser_notifications), async (on) => {
    if (on) {
      if (!('Notification' in window)) throw new Error('Ce navigateur ne prend pas en charge les notifications.');
      const res = await Notification.requestPermission();
      if (res !== 'granted') throw new Error('Autorisation refusée par le navigateur. Vous pouvez la modifier dans les réglages du site.');
    }
    await setPref('browser_notifications', on);
  }, 'Notifications du navigateur');
  return h('div',
    row('Notifications du navigateur', perm === 'unsupported'
      ? 'Non prises en charge par ce navigateur.'
      : 'Affichées par votre navigateur quand le site est ouvert dans un onglet (aucune application à installer). Sur iPhone, Safari ne les affiche que pour les sites ajoutés à l’écran d’accueil ; le centre de notifications reste disponible.', browserToggle),
    h('h3', { style: { margin: '24px 0 4px' } }, 'Types de notifications'),
    ...types.map(([k, title, desc]) => row(title, desc, toggle(np[k] !== false, async (on) => { np[k] = on; await patch('/api/me/preferences', { notification_prefs: { [k]: on } }); state.user.preferences.notification_prefs = { ...np }; }, title))));
}

async function playbackSection() {
  const p = state.user.preferences || {};
  const sel = (value, options, onChange, label) => {
    const s = h('select.select', { 'aria-label': label, style: { width: 'auto' } }, options.map(([k, l]) => h('option', { value: String(k), selected: String(k) === String(value) }, l)));
    s.addEventListener('change', () => onChange(s.value));
    return s;
  };
  return h('div',
    row('Lecture automatique', 'Lancer la vidéo suivante à la fin de la vidéo en cours.', toggle(p.autoplay !== false, (on) => setPref('autoplay', on), 'Lecture automatique')),
    row('Qualité par défaut', 'Automatique adapte la qualité à votre connexion. Une qualité indisponible pour une vidéo est remplacée par la plus proche.',
      sel(p.default_quality || 'auto', [['auto', 'Automatique'], ['2160', '2160p (4K)'], ['1440', '1440p'], ['native', 'Qualité d’origine'], ['360', '360p (économie de données)']], (v) => setPref('default_quality', v), 'Qualité par défaut')),
    row('Vitesse de lecture', null, sel(p.playback_speed || 1, [[0.5, '0,5×'], [0.75, '0,75×'], [1, 'Normale'], [1.25, '1,25×'], [1.5, '1,5×'], [2, '2×']], (v) => setPref('playback_speed', Number(v)), 'Vitesse')),
    row('Sous-titres', 'Afficher les sous-titres quand ils sont disponibles.', toggle(Boolean(p.captions_enabled), (on) => setPref('captions_enabled', on), 'Sous-titres')),
    row('Thème', null, sel(p.theme || 'system', [['system', 'Comme l’appareil'], ['dark', 'Sombre'], ['light', 'Clair']], async (v) => { applyTheme(v); await setPref('theme', v); }, 'Thème')));
}

async function privacySection() {
  const u = state.user;
  const rp = { ...(u.preferences?.recommendation_prefs || {}) };
  const pv = { show_subscriptions: false, show_playlists: true, ...(u.privacy || {}) };
  const setPrivacy = async (k, on) => { pv[k] = on; const r = await patch('/api/me/profile', { privacy_settings: pv }); setUser(r.user); };
  const setReco = async (k, on) => { rp[k] = on; await setPref('recommendation_prefs', { ...rp }); };
  return h('div',
    row('Afficher mes abonnements', 'Sur votre profil public.', toggle(pv.show_subscriptions, (on) => setPrivacy('show_subscriptions', on), 'Afficher mes abonnements')),
    row('Afficher mes playlists publiques', 'Sur votre chaîne.', toggle(pv.show_playlists !== false, (on) => setPrivacy('show_playlists', on), 'Afficher mes playlists')),
    row('Recommandations personnalisées', 'Basées sur votre historique et vos abonnements. Désactivées : recommandations générales, toujours variées.', toggle(rp.personalized !== false, (on) => setReco('personalized', on), 'Recommandations personnalisées')),
    row('Suspendre l’historique de lecture', 'Les vidéos regardées ne sont plus enregistrées.', toggle(Boolean(rp.history_paused), (on) => setReco('history_paused', on), 'Suspendre l’historique')),
    row('Suspendre l’historique de recherche', null, toggle(Boolean(rp.search_history_paused), (on) => setReco('search_history_paused', on), 'Suspendre l’historique de recherche')),
    h('div.row-wrap', { style: { marginTop: '16px' } },
      h('a.btn.btn-outline.btn-sm', { href: '/history' }, 'Gérer l’historique de lecture'),
      h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: async () => { try { await del('/api/me/search-history'); toast('Historique de recherche effacé.'); } catch (e) { toastError(e); } } }, 'Effacer l’historique de recherche')),
    h('p.small.muted', { style: { marginTop: '16px' } }, 'Votre adresse e-mail n’est jamais affichée publiquement. ', h('a.link', { href: '/privacy' }, 'Politique de confidentialité')));
}

async function blockedSection() {
  const { blocks } = await get('/api/me/blocks');
  if (!blocks.length) return h('p.muted', 'Vous n’avez bloqué personne. Bloquer quelqu’un masque ses commentaires et l’empêche d’interagir avec vos contenus.');
  return h('div', blocks.map((b) => {
    const r = h('div.session-item', avatarEl(b.avatar, b.displayName, 'avatar-sm'), h('div.grow', h('strong', b.displayName), h('div.small.muted', `@${b.username} · bloqué le ${fmtDate(b.createdAt)}`)),
      h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: async () => { try { await del(`/api/users/${b.id}/block`); r.remove(); toast('Utilisateur débloqué.'); } catch (e) { toastError(e); } } }, 'Débloquer'));
    return r;
  }));
}

async function dataSection() {
  const exportBtn = h('a.btn.btn-outline', { href: '/api/me/export', download: '', 'data-external': '' }, icon('download', 'i-sm'), 'Télécharger mes données (JSON)');
  const deleteBtn = h('button.btn.btn-danger', { type: 'button' }, icon('trash', 'i-sm'), 'Supprimer mon compte');
  deleteBtn.addEventListener('click', () => {
    modal({
      title: 'Supprimer définitivement le compte',
      content: (m) => {
        const err = formError();
        const pw = passwordInput({ name: 'delpw', id: 'delpw', label: 'Mot de passe' });
        const confirmIn = h('input.input', { id: 'delconfirm', autocomplete: 'off', placeholder: 'SUPPRIMER' });
        const go = h('button.btn.btn-danger', { type: 'submit' }, 'Supprimer mon compte');
        const f = h('form', { novalidate: true }, err.el,
          h('p.muted', 'Votre profil, votre chaîne, vos vidéos (fichiers compris), commentaires, playlists, abonnements et historiques seront supprimés. Cette action est irréversible. Pensez à télécharger vos données avant.'),
          pw.field, h('div.field', h('label', { for: 'delconfirm' }, 'Saisissez SUPPRIMER pour confirmer'), confirmIn),
          h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => m.close() }, 'Annuler'), go));
        f.addEventListener('submit', (e) => {
          e.preventDefault(); err.hide();
          busy(go, async () => {
            try { const r = await del('/api/me', { password: pw.input.value, confirm: confirmIn.value.trim() }); m.close(); setUser(null); toast(r.message, { duration: 8000 }); navigate('/'); } catch (e2) { err.show(e2.message); }
          });
        });
        return f;
      },
    });
  });
  return h('div',
    row('Exporter vos données', 'Profil, préférences, chaîne, vidéos (métadonnées), commentaires, playlists, abonnements, historiques, signalements et décisions de modération.', exportBtn),
    row('Supprimer votre compte', 'Suppression définitive de toutes vos données et de vos vidéos.', deleteBtn));
}

const DECISION = {
  warn: 'Avertissement', limit: 'Diffusion limitée', hide: 'Contenu masqué', remove: 'Contenu retiré', restrict: 'Restriction temporaire',
  suspend: 'Suspension temporaire', ban: 'Fermeture du compte', reject: 'Publication refusée', block: 'Publication bloquée', restore: 'Contenu rétabli',
};
const TARGET = { video: 'Vidéo', comment: 'Commentaire', channel: 'Chaîne', profile: 'Profil', image: 'Image', playlist: 'Playlist' };
const APPEAL = { pending: ['badge-warn', 'Recours en cours d’examen'], reviewing: ['badge-warn', 'Recours en cours d’examen'], overturned: ['badge-accent', 'Recours accepté : décision annulée'], upheld: ['badge-danger', 'Recours rejeté : décision confirmée'] };

async function moderationSection() {
  const data = await get('/api/me/moderation');
  const acc = data.account;
  const restr = Object.entries(acc.restrictions || {}).filter(([, until]) => until && new Date(until) > new Date());
  const status = acc.status === 'active' && !restr.length
    ? h('div.notice.notice-accent', icon('check'), h('div', h('strong', 'Compte en règle. '), 'Aucune restriction en cours.'))
    : h('div.notice.notice-warn', icon('shield'), h('div',
      h('strong', acc.status === 'suspended' ? `Compte suspendu${acc.until ? ` jusqu’au ${fmtDateTime(acc.until)}` : ''}. ` : acc.status === 'limited' ? 'Compte limité. ' : ''),
      acc.reason || '',
      restr.length ? h('div.small', { style: { marginTop: '4px' } }, `Restrictions : ${restr.map(([k, until]) => `${{ upload: 'envoi de vidéos', comment: 'commentaires' }[k] || k} jusqu’au ${fmtDateTime(until)}`).join(', ')}.`) : null));
  const list = h('div');
  if (!data.events.length) list.append(h('p.muted', { style: { marginTop: '16px' } }, 'Aucune décision de modération ne concerne vos contenus.'));
  for (const e of data.events) {
    const appealBox = h('div');
    if (e.appeal) {
      const [cls, label] = APPEAL[e.appeal.status] || ['', e.appeal.status];
      appealBox.append(h(`span.badge.${cls}`, label));
      if (e.appeal.outcome) appealBox.append(h('p.small.muted', { style: { marginTop: '4px' } }, e.appeal.outcome));
    } else if (e.appealable) {
      appealBox.append(h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: () => {
        modal({
          title: 'Contester la décision',
          content: (m) => {
            const err = formError();
            const msg = h('textarea.textarea', { rows: 5, maxlength: 2000, minlength: 10, placeholder: 'Expliquez pourquoi cette décision vous semble erronée (contexte, intention, source…).', 'aria-label': 'Votre message' });
            const send = h('button.btn.btn-primary', { type: 'submit' }, 'Envoyer le recours');
            const f = h('form', { novalidate: true }, err.el, h('p.small.muted', 'Votre recours est réexaminé automatiquement avec une analyse plus approfondie ; la décision est annulée si elle n’est pas confirmée avec un haut niveau de certitude.'), msg,
              h('div.form-actions', h('button.btn.btn-ghost', { type: 'button', onclick: () => m.close() }, 'Annuler'), send));
            f.addEventListener('submit', (ev) => {
              ev.preventDefault(); err.hide();
              if (msg.value.trim().length < 10) { err.show('Votre message doit contenir au moins 10 caractères.'); return; }
              busy(send, async () => {
                try { const r = await post('/api/appeals', { event_id: e.id, message: msg.value.trim() }); m.close(); toast(r.message, { duration: 7000 }); clear(appealBox).append(h('span.badge.badge-warn', APPEAL.pending[1])); } catch (e2) { err.show(e2.message); }
              });
            });
            return f;
          },
        });
      } }, 'Contester'));
    }
    list.append(h('div.session-item', { style: { alignItems: 'flex-start' } }, icon('shield'),
      h('div.grow',
        h('div', { style: { fontWeight: 700 } }, `${DECISION[e.decision] || e.decision} · ${TARGET[e.targetType] || e.targetType}`, e.reversedAt ? h('span.badge.badge-accent', { style: { marginLeft: '8px' } }, 'Annulée') : null),
        h('div.small', e.reason || 'Raison non précisée.'),
        h('div.tiny.faint', `${fmtDateTime(e.createdAt)}${e.category ? ` · catégorie : ${e.category}` : ''}`),
        e.targetType === 'video' ? h('a.small.link', { href: `/studio/videos/${e.targetId}` }, 'Voir la vidéo dans le studio') : null),
      appealBox));
  }
  return h('div', status,
    h('p.small.muted', { style: { margin: '16px 0' } }, 'La modération est entièrement automatisée et graduée. Un signalement ne suffit jamais à lui seul à retirer un contenu. Chaque décision est expliquée et peut être contestée pendant 90 jours. ', h('a.link', { href: '/rules' }, 'Règles communautaires')),
    list);
}

const RENDER = { profile: profileSection, channel: channelSection, security: securitySection, notifications: notificationsSection, playback: playbackSection, privacy: privacySection, blocked: blockedSection, data: dataSection, moderation: moderationSection };

export default async function settings({ params }) {
  const section = RENDER[params.section] ? params.section : 'profile';
  const [, , title] = SECTIONS.find(([k]) => k === section);
  const content = await RENDER[section]();
  const node = h('div.settings-layout',
    h('nav.settings-nav', { 'aria-label': 'Sections des paramètres' },
      SECTIONS.map(([k, ic, label]) => h('a.nav-link', { href: k === 'moderation' ? '/account/moderation' : `/settings/${k}`, 'aria-current': k === section ? 'page' : null }, icon(ic), h('span', label)))),
    h('div', h('section.settings-section', h('h1', { style: { marginBottom: '20px', fontSize: '1.6rem' } }, title), content)));
  return { title: `Paramètres · ${title}`, node };
}
