import { h, icon, clear, append, fmtBytes, fmtEta, fmtAgo } from '/assets/js/dom.js';
import { get } from '/assets/js/api.js';
import { state } from '/assets/js/state.js';
import { toast, toastError, confirmDialog } from '/assets/js/ui.js';
import { startUpload, uploadTasks, onUploadsChange, pendingSessions, abandonSession, sniffFormat } from '/components/upload-manager.js';
import { videoForm } from '/components/video-form.js';
import { pageHead } from './_common.js';

const STATUS = {
  preparing: 'Préparation…', uploading: 'Envoi en cours', paused: 'En pause', offline: 'Connexion perdue : reprise automatique au retour du réseau',
  completing: 'Vérification du fichier reçu…', done: 'Envoi terminé', error: 'Envoi interrompu', cancelled: 'Annulé',
};

function speedText(bps) { return bps > 0 ? `${fmtBytes(bps)}/s` : '—'; }

function pickFile(accept, cb) {
  const input = h('input', { type: 'file', accept, hidden: true });
  input.addEventListener('change', () => { if (input.files[0]) cb(input.files[0]); input.remove(); });
  document.body.append(input);
  input.click();
}

/** Bloc de suivi d'un envoi : progression, actions, formulaire, état du traitement. */
function uploadItem(task, cleanup) {
  const bar = h('div.bar', h('span'));
  const pct = h('strong.tabular', '0 %');
  const status = h('span');
  const stats = h('div.upload-stats');
  const actions = h('div.row-wrap');
  const processing = h('div');
  let formEl = null;
  let pollTimer = null;
  const el = h('section.upload-item', { 'aria-label': `Envoi de ${task.file.name}` },
    h('div.row', icon('film'), h('strong.grow.ellipsis', task.file.name), h('span.small.muted', fmtBytes(task.file.size))),
    h('div.upload-progress', h('div.row', status, h('div.spacer'), pct), bar, stats, actions),
    processing);

  function paint() {
    const p = task.status === 'done' ? 100 : task.percent;
    bar.firstChild.style.width = `${p.toFixed(2)}%`;
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuenow', String(Math.round(p)));
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    pct.textContent = `${p.toFixed(p < 10 ? 1 : 0)} %`;
    status.textContent = task.status === 'error' ? `${STATUS.error} : ${task.error}` : STATUS[task.status];
    status.style.color = task.status === 'error' ? 'var(--danger)' : '';
    append(clear(stats), [
      h('span', `${fmtBytes(task.sent)} / ${fmtBytes(task.total)}`),
      task.status === 'uploading' ? h('span', `Vitesse : ${speedText(task.speed)}`) : null,
      task.status === 'uploading' ? h('span', `Temps restant : ${fmtEta(task.eta)}`) : null,
      task.session ? h('span', `${task.done.size} / ${task.session.partCount} parties`) : null]);
    clear(actions);
    if (task.status === 'uploading') actions.append(h('button.btn.btn-outline.btn-sm', { type: 'button', onclick: () => task.pause() }, icon('pause', 'i-sm'), 'Pause'));
    if (['paused', 'offline', 'error'].includes(task.status) && task.session) actions.append(h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => task.resume() }, icon('play', 'i-sm'), 'Reprendre'));
    if (task.status === 'error' && !task.session) actions.append(h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => { task.cancel(); startUpload(task.file); } }, icon('refresh', 'i-sm'), 'Réessayer'));
    if (!['done', 'cancelled', 'completing'].includes(task.status)) {
      actions.append(h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
        if (await confirmDialog({ title: 'Annuler l’envoi', message: 'Les données déjà transférées seront supprimées.', confirmLabel: 'Annuler l’envoi', danger: true })) { await task.cancel(); el.remove(); }
      } }, icon('close', 'i-sm'), 'Annuler'));
    }
    if (task.videoId && !formEl) {
      formEl = h('div', { style: { borderTop: '1px solid var(--line)', paddingTop: '16px' } },
        h('h2', { style: { fontSize: '1.05rem', marginBottom: '12px' } }, 'Informations de la vidéo'),
        h('p.small.muted', { style: { marginBottom: '12px' } }, 'Vous pouvez remplir ces informations pendant l’envoi. Après « Publier », la vidéo sera mise en ligne automatiquement dès la fin du traitement.'),
        videoForm({ id: task.videoId, title: task.session?.fileName?.replace(/\.[^.]+$/, '').replace(/_+/g, ' ') || '', visibility: 'public', allowComments: true }, { showPublish: true }));
      el.append(formEl);
    }
    if (task.status === 'done' && !pollTimer) watchProcessing();
  }

  async function watchProcessing() {
    const render = (v) => {
      const job = v.job;
      clear(processing);
      if (v.processingStatus === 'ready') {
        clearInterval(pollTimer);
        processing.append(h('div.notice.notice-accent', icon('check'), h('div',
          h('strong', 'Traitement terminé. '),
          `Qualités disponibles : ${(v.qualities || []).map((q) => q.label).join(', ') || '—'}. `,
          v.publicationStatus === 'published' ? 'La vidéo est en ligne. ' : 'La vidéo n’est pas encore publiée. ',
          h('a.link', { href: `/watch/${v.id}` }, 'Regarder'), ' · ', h('a.link', { href: `/studio/videos/${v.id}` }, 'Ouvrir dans le studio'))));
      } else if (v.processingStatus === 'failed') {
        clearInterval(pollTimer);
        processing.append(h('div.notice.notice-danger', icon('warning'), h('div', h('strong', 'Le traitement a échoué. '), v.processingError || '', ' ', h('a.link', { href: `/studio/videos/${v.id}` }, 'Voir dans le studio'))));
      } else {
        const p = job?.progress ? Math.round(job.progress) : 0;
        processing.append(h('div.notice', h('div.spinner', { style: { width: '18px', height: '18px' } }), h('div.grow',
          h('strong', v.processingStatus === 'queued' ? 'En file d’attente pour l’encodage' : `Traitement en cours${job?.stage ? ` : ${job.stage}` : ''}`),
          h('div.bar', { style: { marginTop: '8px' } }, h('span', { style: { width: `${p}%` } })),
          h('div.tiny.faint', { style: { marginTop: '4px' } }, 'Vous pouvez quitter cette page : le traitement continue sur le serveur et vous serez notifié à la fin.'))));
      }
    };
    const tick = async () => { try { render((await get(`/api/studio/videos/${task.videoId}`)).video); } catch { /* réessai au prochain tour */ } };
    pollTimer = setInterval(tick, 4000);
    tick();
  }

  const off = onUploadsChange((t) => { if (t === task) paint(); });
  cleanup.push(() => { off(); clearInterval(pollTimer); });
  paint();
  return el;
}

export default async function upload() {
  const cleanup = [];
  const accept = 'video/*,.mp4,.m4v,.mov,.mkv,.webm,.avi';
  const list = h('div');
  const pendingBox = h('div');

  async function handleFile(file, resumeSessionId) {
    const ext = file.name.split('.').pop().toLowerCase();
    const fmt = await sniffFormat(file).catch(() => null);
    if (!fmt) {
      toast(`« ${file.name} » n’est pas une vidéo reconnue. Formats acceptés : MP4, MOV, MKV, WebM, AVI (le format est vérifié d’après le contenu du fichier).`, { error: true, duration: 8000 });
      return;
    }
    if (!state.config.upload.acceptedExtensions.includes(ext)) {
      toast(`Extension « .${ext} » non acceptée : renommez le fichier avec l’extension correspondant à son format (${fmt === 'matroska' ? '.mkv ou .webm' : `.${fmt}`}).`, { error: true, duration: 8000 });
      return;
    }
    const task = await startUpload(file, { resumeSessionId });
    if (!list.querySelector(`[data-fp="${CSS.escape(task.fingerprint)}"]`)) {
      const item = uploadItem(task, cleanup);
      item.dataset.fp = task.fingerprint;
      list.prepend(item);
    }
    refreshPending();
  }

  async function refreshPending() {
    try {
      const sessions = await pendingSessions();
      clear(pendingBox);
      if (!sessions.length) return;
      pendingBox.append(h('section.section', h('div.section-head', h('h2', 'Envois interrompus')),
        h('p.small.muted', { style: { marginBottom: '12px' } }, 'Pour reprendre, sélectionnez à nouveau le même fichier : seules les parties manquantes seront envoyées.'),
        h('div.stack', sessions.map((s) => h('div.row.form-card', { style: { padding: '14px' } },
          icon('cloud-up'),
          h('div.grow', { style: { minWidth: 0 } }, h('div.ellipsis', { style: { fontWeight: 700 } }, s.title || s.fileName), h('div.small.muted', `${s.fileName} · ${fmtBytes(s.fileSize)} · commencé ${fmtAgo(s.createdAt)} · expire ${fmtAgo(s.expiresAt)}`)),
          h('button.btn.btn-primary.btn-sm', { type: 'button', onclick: () => pickFile(accept, (f) => {
            if (f.size !== s.fileSize) { toast('Ce fichier n’a pas la même taille que celui de l’envoi interrompu.', { error: true }); return; }
            handleFile(f, s.id);
          }) }, 'Reprendre'),
          h('button.btn.btn-ghost.btn-sm', { type: 'button', onclick: async () => {
            try { await abandonSession(s.id); refreshPending(); toast('Envoi abandonné.'); } catch (err) { toastError(err); }
          } }, 'Abandonner'))))));
    } catch { /* non bloquant */ }
  }

  const drop = h('div.dropzone', { tabindex: '0', role: 'button', 'aria-label': 'Sélectionner des vidéos à envoyer' },
    h('div.art', icon('cloud-up')),
    h('h2', 'Glissez-déposez vos vidéos ici'),
    h('p.muted', 'ou'),
    h('span.btn.btn-primary.btn-lg', 'Choisir des fichiers'),
    h('p.small.faint', { style: { maxWidth: '520px' } },
      'MP4, MOV, MKV, WebM ou AVI. Pas de limite arbitraire de taille ni de durée. Le fichier est envoyé directement vers le stockage, en parties : en cas de coupure, l’envoi reprend là où il s’était arrêté. ',
      'Qualités produites : 360p, 1440p et 2160p (4K) quand la source le permet — jamais d’agrandissement artificiel.'));
  const choose = () => {
    const input = h('input', { type: 'file', accept, multiple: true, hidden: true });
    input.addEventListener('change', () => { for (const f of input.files) handleFile(f); input.remove(); });
    document.body.append(input);
    input.click();
  };
  drop.addEventListener('click', choose);
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); choose(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); for (const f of e.dataTransfer.files) handleFile(f); });

  const restrictions = state.user.restrictions || {};
  const blocked = ['suspended', 'banned'].includes(state.user.accountStatus) || (restrictions.upload && new Date(restrictions.upload) > new Date());
  for (const t of uploadTasks()) {
    if (t.status === 'cancelled') continue;
    const item = uploadItem(t, cleanup);
    item.dataset.fp = t.fingerprint;
    list.append(item);
  }
  refreshPending();

  const node = h('div', { style: { maxWidth: '1100px' } },
    pageHead('Envoyer une vidéo', h('a.btn.btn-outline.btn-sm', { href: '/studio' }, icon('studio', 'i-sm'), 'Studio')),
    blocked
      ? h('div.notice.notice-danger', icon('shield'), h('div', 'L’envoi de vidéos est temporairement indisponible pour votre compte suite à une décision de modération automatique. ', h('a.link', { href: '/account/moderation' }, 'Voir le détail et contester')))
      : drop,
    h('div', { style: { marginTop: '24px' } }, list),
    pendingBox);
  return { title: 'Envoyer une vidéo', node, destroy: () => cleanup.forEach((fn) => fn()) };
}
