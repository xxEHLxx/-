'use strict';

/**
 * Gestionnaire centralisé des connexions WhatsApp (@itsliaaa/baileys).
 *
 * Règles de sûreté (corrigent le problème historique de sessions effacées après l'appairage) :
 *  1. Une session n'est JAMAIS supprimée automatiquement : ni à la déconnexion, ni au redémarrage, ni après une
 *     erreur, ni après un 401. Un 401 confirmé passe le numéro en « session révoquée » et arrête les tentatives ;
 *     seul l'utilisateur décide ensuite de relancer l'appairage ou de retirer le numéro.
 *  2. La fermeture 515 qui suit un appairage réussi déclenche une reconnexion immédiate (comportement normal).
 *  3. Un seul socket vivant par numéro, un seul processeur d'événements par socket (ev.process), retiré à la
 *     fermeture : aucun écouteur dupliqué, aucun écouteur recréé par requête HTTP.
 *  4. Reconnexions à délai progressif, sans tempête au démarrage (restauration échelonnée).
 *  5. Fermeture propre à l'arrêt du processus, sans logout.
 */
const baileys = require('@itsliaaa/baileys');
const settings = require('../../settings');
const db = require('../core/db');
const bus = require('../core/bus');
const activity = require('../activity');
const storage = require('./storage');
const { log, makeLogger, cleanNum, sleep, unrefTimer, nowIso, httpErr, TTLCache } = require('../core/util');

const { makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore, DisconnectReason, jidNormalizedUser, delay } = baileys;
const W = settings.whatsapp;
const waLogger = makeLogger(process.env.KEWA_WA_LOG || 'silent', { mod: 'wa' });
const CROCKFORD = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';

const conns = new Map(); // numéro -> Connection
let handlers = { onMessage: null, onGroupParticipants: null, onOwnMessage: null };
let shuttingDown = false;
let processLockOk = true;

function pairingCode() {
    const prefix = String(W.pairingCodePrefix || '').toUpperCase();
    const valid = /^[1-9A-HJ-NP-TV-Z]{0,8}$/.test(prefix) ? prefix.slice(0, 8) : '';
    if (!valid) return undefined; // code aléatoire du fork
    let s = valid;
    const rnd = require('crypto').randomBytes(8);
    for (let i = 0; s.length < 8; i++) s += CROCKFORD[rnd[i] % CROCKFORD.length];
    return s;
}
const textOf = (m) => {
    const msg = baileys.normalizeMessageContent ? baileys.normalizeMessageContent(m.message) : m.message;
    if (!msg) return { text: '', type: null };
    const type = baileys.getContentType ? baileys.getContentType(msg) : Object.keys(msg)[0];
    const c = msg[type];
    let text = '';
    if (type === 'conversation') text = msg.conversation;
    else if (c && typeof c === 'object') text = c.text || c.caption || (c.selectedDisplayText) || (c.singleSelectReply && c.singleSelectReply.selectedRowId) || '';
    if (type === 'buttonsResponseMessage') text = c.selectedDisplayText || c.selectedButtonId || '';
    if (type === 'listResponseMessage') text = (c.title || '') + (c.singleSelectReply ? ` ${c.singleSelectReply.selectedRowId}` : '');
    const ctx = c && c.contextInfo;
    return { text: String(text || ''), type, mentioned: (ctx && ctx.mentionedJid) || [], quotedParticipant: ctx && ctx.participant };
};

class Connection {
    constructor(number, ownerId) {
        this.number = number;
        this.ownerId = ownerId;
        this.sock = null;
        this.unsub = null;
        this.gen = 0;
        this.status = 'offline';
        this.code = null;
        this.codeAt = 0;
        this.pairingTimer = null;
        this.reconnectTimer = null;
        this.attempts = 0;
        this.unauthorized = 0;
        this.replaced = 0;
        this.intentional = false;
        this.lastError = null;
        this.connectedAt = 0;
        this.waName = null;
        this.sent = []; // horodatages d'envoi (limitation)
        this.ownIds = new Set(); // identifiants des messages envoyés par KEWA
        this.groupCache = new TTLCache(10 * 60000, 200);
        this.codeWaiters = [];
        this.starting = null;
    }
    snapshot() {
        return { number: this.number, status: this.status, pairingCode: this.status === 'pairing' ? this.code : null,
            pairingExpiresAt: this.status === 'pairing' ? this.codeAt + (W.pairingTimeoutMs || 180000) : null,
            connectedAt: this.connectedAt || null, waName: this.waName, lastError: this.lastError, attempts: this.attempts };
    }
    setStatus(status, extra = {}) {
        const changed = status !== this.status;
        this.status = status;
        if (extra.error !== undefined) this.lastError = extra.error;
        bus.publish(this.ownerId, 'connection', this.snapshot());
        if (changed) persist(this);
    }
}

// Écriture de l'état en base seulement quand il change, regroupée (3 s).
const persistTimers = new Map();
function persist(c) {
    if (persistTimers.has(c.number)) return;
    persistTimers.set(c.number, unrefTimer(setTimeout(async () => {
        persistTimers.delete(c.number);
        const patch = { status: c.status, last_error: c.lastError ? String(c.lastError).slice(0, 300) : null, updated_at: nowIso() };
        if (c.status === 'online') { patch.last_connected_at = nowIso(); if (c.waName) patch.wa_name = c.waName.slice(0, 80); }
        try { await db.run(db.from('connections').update(patch).eq('number', c.number), 'wa.persist'); } catch (e) { /* réessayé au prochain changement */ }
    }, 3000)));
}

function clearTimers(c) {
    if (c.pairingTimer) { clearTimeout(c.pairingTimer); c.pairingTimer = null; }
    if (c.reconnectTimer) { clearTimeout(c.reconnectTimer); c.reconnectTimer = null; }
}
// Ferme le socket courant sans toucher aux identifiants.
function closeSocket(c, reason) {
    const sock = c.sock;
    c.sock = null;
    c.gen++;
    if (c.unsub) { try { c.unsub(); } catch (e) { /* ignoré */ } c.unsub = null; }
    if (sock) {
        try { sock.ev.removeAllListeners(); } catch (e) { /* ignoré */ }
        try { sock.end(new Error(reason || 'fermeture')); } catch (e) { /* ignoré */ }
    }
}

function scheduleReconnect(c, ms, why) {
    if (shuttingDown || c.intentional) return;
    if (c.reconnectTimer) return;
    c.setStatus('reconnecting', { error: why || null });
    c.reconnectTimer = unrefTimer(setTimeout(() => { c.reconnectTimer = null; open(c).catch((e) => log.warn(`[${c.number}] reconnexion :`, e.message)); }, ms));
}
const backoff = (n) => Math.min((W.reconnectBaseMs || 5000) * 2 ** Math.max(0, n - 1), W.reconnectMaxMs || 300000);

// Ouvre un socket pour la connexion (session existante ou appairage).
async function open(c, { pair = false } = {}) {
    if (shuttingDown) return;
    if (c.starting) return c.starting;
    c.starting = (async () => {
        closeSocket(c, 'nouvelle connexion');
        clearTimers(c);
        c.intentional = false;
        const dir = storage.sessionDir(c.number);
        storage.mkdir(dir);
        storage.restoreIfMissing(c.number);
        storage.unsealDirectory(dir);
        const { state, saveCreds } = await useMultiFileAuthState(dir);
        const registered = storage.isRegistered(state.creds);
        if (!registered && !pair) { c.setStatus('offline', { error: 'Session non appairée : demandez un code d’appairage.' }); return; }
        const gen = ++c.gen;
        const sock = makeWASocket({
            auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, waLogger) },
            logger: waLogger,
            browser: W.browser || ['Ubuntu', 'Chrome', '22.04.4'],
            printQRInTerminal: false,
            markOnlineOnConnect: false,
            syncFullHistory: false,
            generateHighQualityLinkPreview: false,
            connectTimeoutMs: 60000,
            keepAliveIntervalMs: 25000,
            getMessage: async () => undefined
        });
        c.sock = sock;
        c.setStatus('connecting');
        let codeRequested = false;
        const requestCode = async () => {
            if (codeRequested || gen !== c.gen || sock.authState.creds.registered) return;
            codeRequested = true;
            try {
                await delay(1500);
                const custom = pairingCode();
                const code = await sock.requestPairingCode(c.number, custom);
                c.code = String(code || custom || '').toUpperCase();
                c.codeAt = Date.now();
                c.setStatus('pairing', { error: null });
                activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.pairing', message: 'Code d’appairage généré.' });
                c.codeWaiters.splice(0).forEach((w) => w.resolve(c.code));
                c.pairingTimer = unrefTimer(setTimeout(() => {
                    if (gen !== c.gen || c.status !== 'pairing') return;
                    closeSocket(c, 'appairage expiré');
                    c.code = null;
                    c.setStatus('pairing_expired', { error: 'Le code n’a pas été saisi à temps. Demandez un nouveau code.' });
                }, W.pairingTimeoutMs || 180000));
            } catch (e) {
                codeRequested = false;
                c.codeWaiters.splice(0).forEach((w) => w.reject(e));
                c.setStatus('error', { error: `Code d’appairage impossible : ${e.message}` });
                closeSocket(c, 'échec du code');
            }
        };
        if (!registered) unrefTimer(setTimeout(() => { if (gen === c.gen && !codeRequested) requestCode(); }, 4000));

        c.unsub = sock.ev.process(async (events) => { try {
            if (gen !== c.gen) return; // événement d'un ancien socket
            if (events['creds.update']) {
                try { await saveCreds(); } catch (e) { log.error(`[${c.number}] enregistrement des identifiants :`, e.message); }
            }
            if (events['connection.update']) await onConnectionUpdate(c, gen, events['connection.update'], requestCode);
            if (events['messages.upsert']) onMessages(c, events['messages.upsert']);
            if (events['group-participants.update'] && handlers.onGroupParticipants) {
                c.groupCache.delete(events['group-participants.update'].id);
                Promise.resolve(handlers.onGroupParticipants(c, events['group-participants.update'])).catch((e) => log.warn('participants :', e.message));
            }
            if (events['groups.update']) for (const g of events['groups.update']) c.groupCache.delete(g.id);
        } catch (e) { log.error(`[${c.number}] événement WhatsApp :`, e.message); } });
    })();
    try { await c.starting; } finally { c.starting = null; }
}

async function onConnectionUpdate(c, gen, u, requestCode) {
    if (u.qr && !c.sock.authState.creds.registered) requestCode();
    if (u.connection === 'connecting' && c.status !== 'pairing') c.setStatus('connecting');
    if (u.isNewLogin) {
        if (c.pairingTimer) { clearTimeout(c.pairingTimer); c.pairingTimer = null; }
        c.code = null;
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.paired', level: 'success', message: 'Appairage accepté par le téléphone.' });
    }
    if (u.connection === 'open') {
        clearTimers(c);
        c.attempts = 0; c.unauthorized = 0; c.replaced = 0; c.code = null;
        c.connectedAt = Date.now();
        try { c.waName = c.sock.user && (c.sock.user.name || c.sock.user.verifiedName) || null; } catch (e) { /* ignoré */ }
        c.setStatus('online', { error: null });
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.online', level: 'success', message: 'Numéro connecté.' });
        storage.backup(c.number).catch(() => {});
        return;
    }
    if (u.connection !== 'close' || gen !== c.gen) return;

    const err = u.lastDisconnect && u.lastDisconnect.error;
    const code = err && err.output ? err.output.statusCode : undefined;
    const creds = c.sock ? c.sock.authState.creds : null;
    closeSocket(c, 'fermée');
    if (c.intentional || shuttingDown) { c.setStatus('stopped'); return; }

    const reason = `${code || 'réseau'}${err && err.message ? ` — ${err.message}` : ''}`;
    // Appairage en cours (identifiants jamais enregistrés) : on attend une nouvelle demande, sans rien effacer.
    if (!storage.isRegistered(creds)) {
        if (code === DisconnectReason.restartRequired) return scheduleReconnect(c, 1000, 'redémarrage demandé');
        if (c.status === 'pairing' || c.status === 'connecting') {
            c.code = null;
            c.setStatus('pairing_expired', { error: `Appairage interrompu (${reason}). Demandez un nouveau code.` });
        }
        return;
    }
    if (code === DisconnectReason.restartRequired) { c.attempts = 0; return scheduleReconnect(c, 800, null); } // 515 après appairage : normal
    if (code === DisconnectReason.loggedOut || code === 401) {
        c.unauthorized++;
        if (c.unauthorized >= (W.logoutConfirmations || 2)) {
            c.setStatus('logged_out', { error: 'WhatsApp a révoqué cette session (appareil retiré ou déconnecté). Les fichiers sont conservés ; relancez l’appairage pour reconnecter.' });
            activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.logged_out', level: 'error', message: 'Session révoquée par WhatsApp. Nouvel appairage nécessaire.' });
            return;
        }
        return scheduleReconnect(c, 30000 * c.unauthorized, `401 non confirmé (${reason})`);
    }
    if (code === DisconnectReason.connectionReplaced || code === 440) {
        c.replaced++;
        if (c.replaced >= 2) { c.setStatus('replaced', { error: 'Une autre application utilise cette session. Fermez-la puis reconnectez depuis KEWA.' }); return; }
        return scheduleReconnect(c, 60000, 'session ouverte ailleurs');
    }
    if (code === DisconnectReason.forbidden || code === 403) { c.setStatus('error', { error: 'WhatsApp refuse l’accès à ce numéro (403).' }); return; }
    if (code === DisconnectReason.multideviceMismatch) { c.setStatus('error', { error: 'Version multi-appareils incompatible (411). Relancez l’appairage.' }); return; }
    c.attempts++;
    activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.disconnected', level: 'warn', message: `Connexion perdue (${reason}), nouvelle tentative.` });
    scheduleReconnect(c, backoff(c.attempts), `connexion perdue (${reason})`);
}

function onMessages(c, { messages, type }) {
    if (type !== 'notify' || !handlers.onMessage) return;
    for (const m of messages || []) {
        try {
            if (!m || !m.message || !m.key) continue;
            const jid = m.key.remoteJid || '';
            if (jid === 'status@broadcast' || jid.endsWith('@newsletter') || jid.endsWith('@broadcast')) continue;
            if (m.message.protocolMessage || m.message.reactionMessage) continue;
            const t = textOf(m);
            if (m.key.fromMe) {
                if (c.ownIds.has(m.key.id)) continue;
                if (handlers.onOwnMessage) Promise.resolve(handlers.onOwnMessage(c, m, t)).catch(() => {});
                continue;
            }
            Promise.resolve(handlers.onMessage(c, m, t)).catch((e) => log.warn(`[${c.number}] traitement du message :`, e.message));
        } catch (e) { log.warn(`[${c.number}] message ignoré :`, e.message); }
    }
}

// ---------- API ----------
function get(number) { return conns.get(cleanNum(number)) || null; }
function ensure(number, ownerId) {
    const n = cleanNum(number);
    let c = conns.get(n);
    if (!c) { c = new Connection(n, String(ownerId)); conns.set(n, c); }
    c.ownerId = String(ownerId);
    return c;
}
function status(number) { const c = get(number); return c ? c.snapshot() : { number: cleanNum(number), status: 'offline' }; }

// Démarre (ou reprend) un numéro. Avec pair=true, renvoie le code d'appairage quand il est prêt.
async function start(number, ownerId, { pair = false } = {}) {
    if (!processLockOk) throw httpErr(503, 'Un autre processus KEWA gère déjà les sessions WhatsApp sur ce serveur.', 'wa_locked');
    const c = ensure(number, ownerId);
    const creds = storage.readCreds(c.number);
    if (storage.isRegistered(creds)) {
        if (c.status === 'online' && c.sock) return c.snapshot();
        c.unauthorized = 0; c.replaced = 0; c.attempts = 0;
        await open(c);
        return c.snapshot();
    }
    if (!pair) throw httpErr(409, 'Ce numéro n’est pas encore appairé.', 'not_paired');
    // Identifiants jamais enregistrés : on repart d'un dossier vierge (ce n'est pas une session valide).
    if (c.status === 'pairing' && c.sock && c.code && Date.now() - c.codeAt < (W.pairingTimeoutMs || 180000) - 20000) return c.snapshot();
    closeSocket(c, 'nouvel appairage');
    clearTimers(c);
    if (creds) storage.removeSession(c.number, { keepBackup: true });
    const waitCode = new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(httpErr(504, 'WhatsApp n’a pas fourni de code à temps. Réessayez.', 'pairing_timeout')), 45000);
        c.codeWaiters.push({ resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
    });
    await open(c, { pair: true });
    await waitCode;
    return c.snapshot();
}
// Relance un appairage pour une session révoquée : action explicite de l'utilisateur.
async function repair(number, ownerId) {
    const c = ensure(number, ownerId);
    closeSocket(c, 'réappairage');
    clearTimers(c);
    storage.removeSession(c.number, { keepBackup: false });
    c.unauthorized = 0; c.replaced = 0; c.attempts = 0;
    return start(number, ownerId, { pair: true });
}
async function stop(number) {
    const c = get(number);
    if (!c) return;
    c.intentional = true;
    clearTimers(c);
    closeSocket(c, 'arrêt demandé');
    c.code = null;
    c.setStatus('stopped');
}
// Retrait définitif du numéro (action utilisateur) : déconnexion côté WhatsApp puis suppression des fichiers.
async function remove(number) {
    const c = get(number);
    if (c) {
        c.intentional = true;
        clearTimers(c);
        if (c.sock && c.status === 'online') { try { await Promise.race([c.sock.logout('Retiré depuis KEWA'), sleep(8000)]); } catch (e) { /* déjà fermé */ } }
        closeSocket(c, 'retiré');
        conns.delete(c.number);
    }
    storage.removeSession(cleanNum(number));
}

// Envoi avec limitation par numéro (protège contre les envois massifs et les blocages WhatsApp).
async function send(number, jid, content, opts = {}) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') throw httpErr(409, 'Numéro hors ligne.', 'offline');
    const limit = W.sendsPerMinute || 25;
    for (let i = 0; i < 30; i++) {
        const now = Date.now();
        c.sent = c.sent.filter((t) => now - t < 60000);
        if (c.sent.length < limit) break;
        await sleep(1000);
    }
    c.sent.push(Date.now());
    const msg = await c.sock.sendMessage(jid, content, opts);
    if (msg && msg.key && msg.key.id) { c.ownIds.add(msg.key.id); if (c.ownIds.size > 3000) c.ownIds.delete(c.ownIds.values().next().value); }
    return msg;
}
async function typing(number, jid, on = true) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') return;
    try { await c.sock.sendPresenceUpdate(on ? 'composing' : 'paused', jid); } catch (e) { /* facultatif */ }
}
async function groupMeta(number, jid) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') return null;
    return c.groupCache.wrap(jid, async () => c.sock.groupMetadata(jid));
}
async function groups(number) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') throw httpErr(409, 'Le numéro doit être en ligne pour lister ses groupes.', 'offline');
    return c.groupCache.wrap('__all', async () => {
        const all = await c.sock.groupFetchAllParticipating();
        const me = jidNormalizedUser(c.sock.user && c.sock.user.id);
        const meLid = c.sock.user && c.sock.user.lid ? jidNormalizedUser(c.sock.user.lid) : null;
        return Object.values(all || {}).map((g) => {
            const self = (g.participants || []).find((p) => [me, meLid].includes(jidNormalizedUser(p.id)) || [me, meLid].includes(p.phoneNumber && jidNormalizedUser(p.phoneNumber)));
            return { id: g.id, subject: g.subject || 'Groupe', size: (g.participants || []).length, botAdmin: !!(self && self.admin) };
        }).sort((a, b) => a.subject.localeCompare(b.subject));
    });
}
async function moderate(number, action, jid, payload) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') throw httpErr(409, 'Numéro hors ligne.', 'offline');
    if (action === 'delete') return c.sock.sendMessage(jid, { delete: payload });
    if (action === 'remove') return c.sock.groupParticipantsUpdate(jid, [payload], 'remove');
    throw new Error('action inconnue');
}
function selfIds(number) {
    const c = get(number);
    if (!c || !c.sock || !c.sock.user) return [];
    return [c.sock.user.id, c.sock.user.lid].filter(Boolean).map((j) => jidNormalizedUser(j));
}

// Restauration au démarrage : uniquement les numéros connus en base dont la session locale est appairée.
async function restoreAll() {
    const lock = storage.acquireProcessLock();
    if (!lock.ok) { processLockOk = false; log.error(`Sessions WhatsApp déjà utilisées par le processus ${lock.pid} : restauration annulée (évite les conflits 440).`); return 0; }
    storage.migrateLegacyLayout();
    let rows = [];
    try { rows = (await db.run(db.from('connections').select('number,owner_id,status'), 'wa.restore')) || []; }
    catch (e) { log.error('Restauration des numéros impossible (Supabase) :', e.message); return 0; }
    const local = new Set(storage.listLocal());
    const todo = rows.filter((r) => local.has(r.number) && r.status !== 'stopped' && storage.isRegistered(storage.readCreds(r.number)));
    for (const r of rows) if (!todo.includes(r)) { const c = ensure(r.number, r.owner_id); c.status = r.status === 'logged_out' ? 'logged_out' : r.status === 'stopped' ? 'stopped' : (local.has(r.number) ? 'offline' : 'offline'); }
    const orphans = [...local].filter((n) => !rows.some((r) => r.number === n));
    if (orphans.length) log.warn(`${orphans.length} session(s) locale(s) sans propriétaire en base, conservée(s) sans démarrage : ${orphans.join(', ')}`);
    const conc = Math.max(1, W.restoreConcurrency || 2);
    let i = 0;
    const worker = async () => {
        while (i < todo.length && !shuttingDown) {
            const r = todo[i++];
            try { await open(ensure(r.number, r.owner_id)); } catch (e) { log.warn(`[${r.number}] restauration :`, e.message); }
            await sleep(W.restoreSpacingMs || 1500);
        }
    };
    await Promise.all(Array.from({ length: conc }, worker));
    if (todo.length) log.info(`WhatsApp : ${todo.length} numéro(s) en cours de reconnexion.`);
    // Sauvegarde périodique légère (uniquement si creds.json a changé).
    unrefTimer(setInterval(() => { for (const c of conns.values()) if (c.status === 'online') storage.backup(c.number).catch(() => {}); }, 6 * 3600000));
    return todo.length;
}

async function shutdown() {
    shuttingDown = true;
    for (const c of conns.values()) { clearTimers(c); closeSocket(c, 'arrêt du serveur'); }
}

function setHandlers(h) { handlers = { ...handlers, ...h }; }
function forOwner(ownerId) { return [...conns.values()].filter((c) => c.ownerId === String(ownerId)).map((c) => c.snapshot()); }
function summary() { const s = {}; for (const c of conns.values()) s[c.status] = (s[c.status] || 0) + 1; return s; }

module.exports = { start, repair, stop, remove, status, get, send, typing, groups, groupMeta, moderate, selfIds, restoreAll, shutdown, setHandlers, forOwner, summary, textOf };
