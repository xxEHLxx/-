/**
 * Gestionnaire d'envois : transfert direct navigateur → stockage (multipart présigné).
 *
 * - Le fichier n'est jamais lu entièrement en mémoire : chaque partie est découpée (Blob.slice)
 *   et envoyée par XMLHttpRequest (progression octet par octet).
 * - Plusieurs parties en parallèle, nouvelles tentatives avec attente progressive,
 *   pause automatique hors connexion et reprise au retour du réseau.
 * - Reprise après fermeture de l'onglet : la session est retrouvée grâce à l'empreinte du fichier
 *   (nom, taille, date de modification) ; seules les parties manquantes sont renvoyées.
 * - L'état vit au niveau du module : la navigation dans le site n'interrompt pas l'envoi.
 */
import { get, post, del, ApiError } from '/assets/js/api.js';

const CONCURRENCY = 4;
const MAX_RETRIES = 6;
const listeners = new Set();
const tasks = [];

export const fingerprintOf = (file) => `${file.name}|${file.size}|${file.lastModified}`;
export const onUploadsChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const uploadTasks = () => tasks.slice();
const emit = (task) => { for (const fn of listeners) fn(task); };

function warnBeforeUnload(e) {
  if (tasks.some((t) => ['preparing', 'uploading', 'completing', 'offline'].includes(t.status))) {
    e.preventDefault();
    e.returnValue = '';
  }
}
addEventListener('beforeunload', warnBeforeUnload);

class UploadTask {
  constructor(file) {
    this.file = file;
    this.fingerprint = fingerprintOf(file);
    this.status = 'preparing'; // preparing | uploading | paused | offline | completing | done | error | cancelled
    this.session = null;
    this.videoId = null;
    this.error = null;
    this.loaded = 0;          // octets confirmés
    this.inflight = new Map(); // n° de partie → octets envoyés en cours
    this.done = new Set();
    this.speed = 0;
    this.samples = [];
    this.urls = new Map();
    this.urlsExpireAt = 0;
    this.xhrs = new Set();
    this.startedAt = Date.now();
    this.onOnline = () => { if (this.status === 'offline') this.resume(); };
    addEventListener('online', this.onOnline);
  }

  get total() { return this.file.size; }
  get sent() { let s = this.loaded; for (const v of this.inflight.values()) s += v; return Math.min(s, this.total); }
  get percent() { return this.total ? (this.sent / this.total) * 100 : 0; }
  get eta() { return this.speed > 0 ? (this.total - this.sent) / this.speed : Infinity; }

  sample() {
    const now = performance.now();
    this.samples.push([now, this.sent]);
    while (this.samples.length > 2 && now - this.samples[0][0] > 6000) this.samples.shift();
    if (this.samples.length >= 2) {
      const [t0, b0] = this.samples[0];
      const dt = (now - t0) / 1000;
      if (dt > 0.5) this.speed = Math.max(0, (this.sent - b0) / dt);
    }
  }

  partRange(n) {
    const size = this.session.partSize;
    const start = (n - 1) * size;
    return [start, Math.min(start + size, this.total)];
  }

  async create({ title } = {}) {
    const r = await post('/api/uploads', {
      file_name: this.file.name, file_size: this.file.size, mime_type: this.file.type || undefined, fingerprint: this.fingerprint, title,
    });
    this.session = r.session;
    this.videoId = r.session.videoId;
    remember(this);
  }

  async attach(sessionId) {
    const r = await get(`/api/uploads/${sessionId}`);
    const s = r.session;
    if (s.fileSize !== this.file.size) throw new Error('Ce fichier ne correspond pas à l’envoi interrompu (taille différente).');
    if (!['active', 'completing'].includes(s.status)) throw new Error('Cet envoi n’est plus actif : recommencez-le.');
    this.session = s;
    this.videoId = s.videoId;
    for (const p of s.uploadedParts || []) {
      const [a, b] = this.partRange(p.n);
      if (Number(p.size) === b - a) { this.done.add(p.n); this.loaded += b - a; }
    }
    remember(this);
  }

  async ensureUrls(numbers) {
    const now = Date.now();
    if (now > this.urlsExpireAt - 60_000) { this.urls.clear(); }
    const missing = numbers.filter((n) => !this.urls.has(n));
    for (let i = 0; i < missing.length; i += 100) {
      const batch = missing.slice(i, i + 100);
      const r = await post(`/api/uploads/${this.session.id}/parts`, { part_numbers: batch });
      for (const [n, url] of Object.entries(r.urls)) this.urls.set(Number(n), url);
      this.urlsExpireAt = Date.now() + r.expiresIn * 1000;
    }
  }

  putPart(n, url) {
    const [a, b] = this.partRange(n);
    const blob = this.file.slice(a, b);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      this.xhrs.add(xhr);
      xhr.open('PUT', url);
      xhr.upload.onprogress = (e) => { this.inflight.set(n, e.loaded); this.sample(); emit(this); };
      xhr.onload = () => {
        this.xhrs.delete(xhr);
        if (xhr.status >= 200 && xhr.status < 300) resolve();
        else { const err = new Error(`Le stockage a refusé la partie ${n} (HTTP ${xhr.status}).`); err.status = xhr.status; reject(err); }
      };
      xhr.onerror = () => { this.xhrs.delete(xhr); const err = new Error('Connexion interrompue.'); err.network = true; reject(err); };
      xhr.onabort = () => { this.xhrs.delete(xhr); const err = new Error('aborted'); err.aborted = true; reject(err); };
      xhr.send(blob);
    });
  }

  async worker(queue, gen = this.gen) {
    while (queue.length && this.status === 'uploading' && gen === this.gen) {
      const n = queue.shift();
      let attempt = 0;
      for (;;) {
        if (this.status !== 'uploading' || gen !== this.gen) { queue.unshift(n); return; }
        try {
          await this.ensureUrls([n, ...queue.slice(0, 40)]);
          await this.putPart(n, this.urls.get(n));
          this.inflight.delete(n);
          this.done.add(n);
          const [a, b] = this.partRange(n);
          this.loaded += b - a;
          this.sample();
          emit(this);
          break;
        } catch (err) {
          this.inflight.delete(n);
          if (err.aborted) { queue.unshift(n); return; }
          if (err.status === 403) this.urls.delete(n); // URL expirée : une nouvelle est demandée
          if (!navigator.onLine) { this.status = 'offline'; queue.unshift(n); emit(this); return; }
          attempt += 1;
          if (attempt > MAX_RETRIES || (err instanceof ApiError && err.status >= 400 && err.status < 500)) throw err;
          await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** (attempt - 1))));
          if (gen !== this.gen) { queue.unshift(n); return; }
        }
      }
    }
  }

  async run() {
    this.gen = (this.gen || 0) + 1;
    this.status = 'uploading';
    this.error = null;
    this.samples = [];
    emit(this);
    const queue = [];
    for (let n = 1; n <= this.session.partCount; n++) if (!this.done.has(n)) queue.push(n);
    try {
      await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, () => this.worker(queue)));
      if (this.status !== 'uploading') return; // pause, hors connexion ou annulation
      await this.complete();
    } catch (err) {
      if (this.status === 'cancelled') return;
      this.status = 'error';
      this.error = err.message || String(err);
      emit(this);
    }
  }

  async complete() {
    this.status = 'completing';
    emit(this);
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await post(`/api/uploads/${this.session.id}/complete`);
        this.videoId = r.videoId;
        this.status = 'done';
        forget(this.fingerprint);
        removeEventListener('online', this.onOnline);
        emit(this);
        return;
      } catch (err) {
        if (err instanceof ApiError && err.code === 'parts_missing' && attempt < 2) {
          // Parties signalées manquantes par le stockage : elles sont renvoyées.
          for (const n of err.details?.missing || []) {
            if (this.done.delete(n)) { const [a, b] = this.partRange(n); this.loaded -= b - a; }
          }
          this.status = 'uploading';
          const queue = (err.details?.missing || []).slice();
          await Promise.all(Array.from({ length: Math.min(CONCURRENCY, queue.length || 1) }, () => this.worker(queue)));
          if (this.status !== 'uploading') return;
          this.status = 'completing';
          emit(this);
          continue;
        }
        if (err instanceof ApiError && (err.status === 0 || err.status >= 500) && attempt < 4) {
          await new Promise((r) => setTimeout(r, 2000 * (attempt + 1)));
          continue;
        }
        throw err;
      }
    }
  }

  pause() {
    if (this.status !== 'uploading') return;
    this.status = 'paused';
    for (const x of this.xhrs) x.abort();
    this.speed = 0;
    emit(this);
  }

  resume() {
    if (!['paused', 'offline', 'error'].includes(this.status)) return;
    this.run();
  }

  async cancel() {
    const prev = this.status;
    this.status = 'cancelled';
    for (const x of this.xhrs) x.abort();
    removeEventListener('online', this.onOnline);
    forget(this.fingerprint);
    emit(this);
    if (this.session && prev !== 'done') await del(`/api/uploads/${this.session.id}`).catch(() => {});
    const i = tasks.indexOf(this);
    if (i >= 0) tasks.splice(i, 1);
    emit(this);
  }
}

/* Mémorisation locale des sessions pour la reprise après rechargement. */
const STORE = 'ondo-uploads';
function readStore() { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch { return {}; } }
function remember(task) {
  const s = readStore();
  s[task.fingerprint] = { sessionId: task.session.id, at: Date.now() };
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* ignoré */ }
}
function forget(fp) {
  const s = readStore();
  delete s[fp];
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* ignoré */ }
}

/**
 * Démarre (ou reprend si une session interrompue correspond au fichier) l'envoi d'un fichier.
 * @param {File} file
 * @param {object} [opts] { title, resumeSessionId }
 */
export async function startUpload(file, opts = {}) {
  const existing = tasks.find((t) => t.fingerprint === fingerprintOf(file) && !['done', 'cancelled'].includes(t.status));
  if (existing) { existing.resume(); return existing; }
  const task = new UploadTask(file);
  tasks.unshift(task);
  emit(task);
  try {
    const known = opts.resumeSessionId || readStore()[task.fingerprint]?.sessionId;
    let attached = false;
    if (known) {
      try { await task.attach(known); attached = true; } catch { forget(task.fingerprint); }
    }
    if (!attached) await task.create({ title: opts.title });
  } catch (err) {
    task.status = 'error';
    task.error = err.message;
    emit(task);
    return task;
  }
  task.run();
  return task;
}

/** Sessions interrompues côté serveur (onglet fermé, appareil redémarré…). */
export async function pendingSessions() {
  const { sessions } = await get('/api/uploads');
  const local = new Set(tasks.map((t) => t.session?.id).filter(Boolean));
  return sessions.filter((s) => !local.has(s.id) && s.status === 'active');
}

export async function abandonSession(id) {
  await del(`/api/uploads/${id}`);
  const s = readStore();
  for (const [fp, v] of Object.entries(s)) if (v.sessionId === id) delete s[fp];
  try { localStorage.setItem(STORE, JSON.stringify(s)); } catch { /* ignoré */ }
}

/** Détection du format réel (signature binaire), pour un message immédiat avant l'envoi. */
export async function sniffFormat(file) {
  const head = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  const str = (a, b) => String.fromCharCode(...head.slice(a, b));
  if (str(4, 8) === 'ftyp') return str(8, 12).startsWith('qt') ? 'mov' : 'mp4';
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'matroska'; // MKV ou WebM
  if (str(0, 4) === 'RIFF' && str(8, 11) === 'AVI') return 'avi';
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(str(4, 8))) return 'mov';
  return null;
}
