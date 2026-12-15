import { h, icon, clear, fmtBytes, fmtDate, fmtDuration, fmtCount, avatarEl } from '/assets/js/dom.js';
import { get, post, patch, del, api, qs } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { navigate } from '/assets/js/router.js';
import { toast, toastError, confirmDialog, busy } from '/assets/js/ui.js';
import { videoForm, LANGUAGES } from '/components/video-form.js';
import { statusBadge } from './_studio.js';

function card(title, ...content) {
  return h('section.form-card', { style: { marginBottom: '20px' } }, h('h2', { style: { fontSize: '1.1rem', marginBottom: '14px' } }, title), ...content);
}

/** Histogramme SVG des vues quotidiennes (30 jours). */
function dailyChart(daily) {
  const days = [];
  const byDay = new Map(daily.map((d) => [d.day, d]));
  for (let i = 29; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    days.push({ day: d, views: Number(byDay.get(d)?.views || 0) });
  }
  const max = Math.max(1, ...days.map((d) => d.views));
  const W = 600; const H = 160; const bw = W / days.length;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H + 18}`);
  svg.setAttribute('class', 'chart');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Vues des 30 derniers jours : ${days.reduce((a, d) => a + d.views, 0)} au total`);
  days.forEach((d, i) => {
    const r = document.createElementNS(svg.namespaceURI, 'rect');
    const hgt = (d.views / max) * H;
    r.setAttribute('x', String(i * bw + 2)); r.setAttribute('width', String(bw - 4));
    r.setAttribute('y', String(H - hgt)); r.setAttribute('height', String(Math.max(hgt, d.views ? 2 : 0)));
    r.setAttribute('rx', '3');
    const t = document.createElementNS(svg.namespaceURI, 'title');
    t.textContent = `${new Date(d.day).toLocaleDateString('fr-FR')} : ${d.views} vue${d.views > 1 ? 's' : ''}`;
    r.append(t);
    svg.append(r);
    if (i % 7 === 0) {
      const tx = document.createElementNS(svg.namespaceURI, 'text');
      tx.setAttribute('x', String(i * bw)); tx.setAttribute('y', String(H + 14));
      tx.textContent = new Date(d.day).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
      svg.append(tx);
    }
  });
  return svg;
}

export default async function studioVideo({ params, isCurrent }) {
  const { video: v } = await get(`/api/studio/videos/${params.id}`);
  let timer = null;
  const node = h('div', { style: { maxWidth: '1100px' } });
  const statusEl = h('span.small', statusBadge(v));

  node.append(h('div.page-head',
    h('a.icon-btn', { href: '/studio', 'aria-label': 'Retour au studio' }, icon('chevron-left')),
    h('div.grow', { style: { minWidth: 0 } }, h('h1.ellipsis', v.title), statusEl),
    v.processingStatus === 'ready' ? h('a.btn.btn-outline', { href: `/watch/${v.id}` }, icon('play', 'i-sm'), 'Regarder') : null));

  /* Traitement */
  if (v.processingStatus !== 'ready') {
    const box = h('div');
    const renderProc = (x) => {
      clear(box);
      if (x.processingStatus === 'failed') {
        const retry = h('button.btn.btn-primary', { type: 'button' }, icon('refresh', 'i-sm'), 'Relancer le traitement');
        retry.addEventListener('click', () => busy(retry, async () => {
          try { await post(`/api/videos/${v.id}/retry`); toast('Traitement relancé.'); poll(); } catch (err) { toastError(err); }
        }));
        box.append(h('div.notice.notice-danger', icon('warning'), h('div.grow', h('strong', 'Le traitement a échoué. '), x.processingError || 'Cause inconnue.',
          h('p.small', { style: { margin: '8px 0' } }, 'Si le fichier est endommagé ou dans un format non pris en charge, supprimez cette vidéo et envoyez un fichier valide.'), retry)));
      } else {
        const p = x.job?.progress ? Math.round(x.job.progress) : 0;
        box.append(h('div.notice', h('div.spinner', { style: { width: '18px', height: '18px' } }), h('div.grow',
          h('strong', x.processingStatus === 'uploading' ? 'Envoi du fichier en cours' : x.processingStatus === 'queued' ? 'En file d’attente' : `Traitement en cours${x.job?.stage ? ` : ${x.job.stage}` : ''}`),
          h('div.bar', { style: { marginTop: '8px' } }, h('span', { style: { width: `${p}%` } })))));
      }
    };
    const poll = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        if (!isCurrent()) return;
        try {
          const { video: x } = await get(`/api/studio/videos/${v.id}`);
          statusEl.replaceChildren(statusBadge(x));
          if (x.processingStatus === 'ready') { navigate(location.pathname, { replace: true }); return; }
          renderProc(x);
          if (x.processingStatus !== 'failed') poll();
        } catch { poll(); }
      }, 4000);
    };
    renderProc(v);
    if (v.processingStatus !== 'failed') poll();
    node.append(card('Traitement', box));
  }

  if (v.moderationStatus && !['approved', 'pending'].includes(v.moderationStatus) || v.publicationStatus === 'blocked') {
    node.append(h('div.notice.notice-warn', { style: { marginBottom: '20px' } }, icon('shield'), h('div',
      h('strong', 'Décision de modération automatique. '), v.moderationReason || '', ' ', h('a.link', { href: '/account/moderation' }, 'Voir le détail et contester'))));
  }

  /* Informations */
  const form = videoForm(
    { id: v.id, title: v.title, description: v.description, tags: v.tags, categoryId: v.categoryId, language: v.language, visibility: v.visibility, allowComments: v.allowComments },
    { showPublish: v.publicationStatus !== 'published', onSaved: (r) => { statusEl.replaceChildren(statusBadge({ ...v, publicationStatus: r.publicationStatus })); if (r.relocating) toast('La visibilité a changé : les fichiers sont déplacés vers le stockage adapté, la lecture reste possible pendant l’opération.'); } },
  );
  const unpublish = v.publicationStatus === 'published'
    ? h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
      if (!(await confirmDialog({ title: 'Repasser en brouillon', message: 'La vidéo ne sera plus visible par les autres personnes jusqu’à sa republication.', confirmLabel: 'Dépublier' }))) return;
      try { await patch(`/api/videos/${v.id}`, { publish: false }); toast('Vidéo repassée en brouillon.'); navigate(location.pathname, { replace: true }); } catch (err) { toastError(err); }
    } }, 'Repasser en brouillon')
    : null;
  node.append(card('Informations', form, unpublish));

  /* Miniature */
  if (v.processingStatus === 'ready') {
    let current = v.thumbnailPath;
    const picker = h('div.thumb-picker', { role: 'radiogroup', 'aria-label': 'Miniature' });
    const renderPicker = (cands) => {
      clear(picker).append(...cands.map((c) => {
        const b = h('button.thumb-option', { type: 'button', role: 'radio', 'aria-checked': String(c.path === current), 'aria-label': 'Choisir cette miniature' }, c.url ? h('img', { src: c.url, alt: '' }) : null);
        b.addEventListener('click', async () => {
          try { await patch(`/api/videos/${v.id}`, { thumbnail: c.path }); current = c.path; picker.querySelectorAll('.thumb-option').forEach((x) => x.setAttribute('aria-checked', String(x === b))); toast('Miniature mise à jour.'); } catch (err) { toastError(err); }
        });
        return b;
      }));
    };
    renderPicker(v.candidates);
    const uploadBtn = h('button.btn.btn-outline', { type: 'button' }, icon('image', 'i-sm'), 'Importer une miniature');
    uploadBtn.addEventListener('click', () => {
      const input = h('input', { type: 'file', accept: 'image/jpeg,image/png,image/webp', hidden: true });
      input.addEventListener('change', () => busy(uploadBtn, async () => {
        const f = input.files[0];
        input.remove();
        if (!f) return;
        if (f.size > state.config.images.maxUploadBytes) { toast(`Image trop lourde (maximum ${fmtBytes(state.config.images.maxUploadBytes)}).`, { error: true }); return; }
        try {
          const r = await api('POST', `/api/videos/${v.id}/thumbnail`, f, { headers: { 'Content-Type': f.type || 'application/octet-stream' } });
          current = r.path;
          const { video: fresh } = await get(`/api/studio/videos/${v.id}`);
          renderPicker(fresh.candidates);
          toast('Miniature importée et sélectionnée.');
        } catch (err) { toastError(err); }
      }));
      document.body.append(input);
      input.click();
    });
    node.append(card('Miniature', h('p.small.muted', { style: { marginBottom: '12px' } }, 'Choisissez une image extraite de la vidéo ou importez la vôtre (JPEG, PNG ou WebP, format 16:9 conseillé).'), picker, h('div', { style: { marginTop: '12px' } }, uploadBtn)));

    /* Sous-titres */
    const subList = h('div.stack', { style: { gap: '6px' } });
    const renderSubs = (subs) => {
      clear(subList);
      if (!subs.length) subList.append(h('p.small.muted', 'Aucune piste de sous-titres.'));
      for (const s of subs) {
        subList.append(h('div.row', icon('captions', 'i-sm'), h('span.grow', `${s.label} (${s.language})${s.isDefault ? ' · par défaut' : ''}`),
          h('button.icon-btn', { type: 'button', 'aria-label': `Supprimer les sous-titres ${s.label}`, onclick: async () => {
            try { await del(`/api/videos/${v.id}/subtitles/${s.id}`); v.subtitles = v.subtitles.filter((x) => x.id !== s.id); renderSubs(v.subtitles); toast('Sous-titres supprimés.'); } catch (err) { toastError(err); }
          } }, icon('trash', 'i-sm'))));
      }
    };
    renderSubs(v.subtitles);
    const lang = h('select.select', { 'aria-label': 'Langue des sous-titres' }, LANGUAGES.filter(([k]) => k).map(([k, l]) => h('option', { value: k, selected: k === (v.language || 'fr') }, l)));
    const label = h('input.input', { placeholder: 'Libellé (ex. Français)', maxlength: 60, 'aria-label': 'Libellé' });
    const file = h('input', { type: 'file', accept: '.vtt,.srt,text/vtt', 'aria-label': 'Fichier de sous-titres' });
    const add = h('button.btn.btn-primary', { type: 'submit' }, icon('plus', 'i-sm'), 'Ajouter');
    const subForm = h('form.row-wrap', { style: { marginTop: '12px', alignItems: 'end' } }, lang, label, file, add);
    subForm.addEventListener('submit', (e) => {
      e.preventDefault();
      busy(add, async () => {
        const f = file.files[0];
        if (!f) { toast('Choisissez un fichier .vtt ou .srt.', { error: true }); return; }
        try {
          const text = await f.text();
          const lbl = label.value.trim() || lang.selectedOptions[0].textContent;
          const r = await api('POST', `/api/videos/${v.id}/subtitles${qs({ language: lang.value, label: lbl })}`, text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
          v.subtitles.push(r.subtitle); renderSubs(v.subtitles);
          file.value = ''; label.value = '';
          toast('Sous-titres ajoutés.');
        } catch (err) { toastError(err); }
      });
    });
    node.append(card('Sous-titres', h('p.small.muted', { style: { marginBottom: '12px' } }, 'Importez des fichiers WebVTT (.vtt) ou SubRip (.srt, converti automatiquement). Aucun sous-titre n’est généré automatiquement.'), subList, subForm));
  }

  /* Accès aux vidéos privées */
  if (v.visibility === 'private') {
    const grants = h('div.stack', { style: { gap: '6px' } });
    const load = async () => {
      const { grants: list } = await get(`/api/videos/${v.id}/access`);
      clear(grants);
      if (!list.length) grants.append(h('p.small.muted', 'Personne d’autre que vous n’a accès à cette vidéo.'));
      for (const g of list) {
        grants.append(h('div.row', avatarEl(g.avatar, g.displayName, 'avatar-xs'), h('span.grow', `${g.displayName} (@${g.username})`),
          h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => { try { await del(`/api/videos/${v.id}/access/${g.userId}`); load(); } catch (err) { toastError(err); } } }, 'Retirer')));
      }
    };
    const who = h('input.input', { placeholder: 'Identifiant (ex. @camille)', 'aria-label': 'Identifiant de la personne à inviter' });
    const invite = h('button.btn.btn-primary', { type: 'submit' }, 'Inviter');
    const f = h('form.row', { style: { marginTop: '12px' } }, who, invite);
    f.addEventListener('submit', (e) => { e.preventDefault(); busy(invite, async () => { try { await post(`/api/videos/${v.id}/access`, { username: who.value }); who.value = ''; load(); toast('Accès accordé ; la personne a été notifiée.'); } catch (err) { toastError(err); } }); });
    await load().catch(() => {});
    node.append(card('Personnes autorisées', h('p.small.muted', { style: { marginBottom: '12px' } }, 'Une vidéo privée n’est lisible que par vous et les personnes invitées (50 au maximum), via des liens temporaires signés.'), grants, f));
  }

  /* Statistiques et fichier source */
  if (v.stats) {
    node.append(card('Statistiques',
      h('div.stat-grid', { style: { marginBottom: '16px' } },
        h('div.stat', h('div.v', fmtCount(v.stats.views)), h('div.k', 'Vues')),
        h('div.stat', h('div.v', String(v.stats.watchHours)), h('div.k', 'Heures regardées')),
        h('div.stat', h('div.v', fmtCount(v.stats.likes)), h('div.k', 'J’aime')),
        h('div.stat', h('div.v', fmtCount(v.stats.dislikes)), h('div.k', 'Je n’aime pas')),
        h('div.stat', h('div.v', fmtCount(v.stats.comments)), h('div.k', 'Commentaires'))),
      h('div.small.muted', { style: { marginBottom: '6px' } }, 'Vues par jour (30 derniers jours)'),
      dailyChart(v.daily)));
  }
  const si = v.sourceInfo || {};
  node.append(card('Fichier et qualités', h('dl.kv',
    h('dt', 'Ajoutée le'), h('dd', fmtDate(v.createdAt)),
    v.duration ? [h('dt', 'Durée'), h('dd', fmtDuration(v.duration))] : null,
    v.upload ? [h('dt', 'Fichier d’origine'), h('dd', `${v.upload.fileName} (${fmtBytes(v.upload.fileSize)})`)] : null,
    si.container ? [h('dt', 'Format détecté'), h('dd', `${si.container}${si.video_codec ? ` · ${si.video_codec}` : ''}${si.fps ? ` · ${Math.round(si.fps * 100) / 100} i/s` : ''}${si.hdr ? ' · HDR' : ''}`)] : null,
    h('dt', 'Qualités'), h('dd', (v.qualities || []).length ? v.qualities.map((q) => `${q.label} (${q.width}×${q.height}${q.codecs ? ` · ${q.codecs.map((c) => c.toUpperCase()).join('/')}` : ''})`).join(', ') : '—'),
    h('dt', 'Fichier d’origine conservé'), h('dd', v.processingStatus === 'ready' ? 'Non : supprimé après vérification des versions encodées' : 'Oui, jusqu’à la fin du traitement'))));

  /* Zone dangereuse */
  node.append(card('Supprimer la vidéo',
    h('p.small.muted', { style: { marginBottom: '12px' } }, 'La suppression est définitive : fichiers vidéo, miniatures, sous-titres, commentaires et statistiques.'),
    h('button.btn.btn-danger', { type: 'button', onclick: async () => {
      if (!(await confirmDialog({ title: 'Supprimer la vidéo', message: `« ${v.title} » sera supprimée définitivement.`, confirmLabel: 'Supprimer', danger: true, requireText: 'SUPPRIMER' }))) return;
      try { await del(`/api/videos/${v.id}`); toast('Vidéo supprimée.'); navigate('/studio'); } catch (err) { toastError(err); }
    } }, icon('trash', 'i-sm'), 'Supprimer définitivement')));

  return { title: `Studio · ${v.title}`, node, destroy: () => clearTimeout(timer) };
}
