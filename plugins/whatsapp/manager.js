'use strict';

/**
 * Gestionnaire centralisé des connexions WhatsApp — moteur unique : Whalibmob, mode compagnon WhatsApp Web.
 *
 * Liaison d'un numéro (trois voies proposées par WhatsApp, toutes en appareil lié, jamais d'inscription SMS) :
 *  - QR : connectWeb() puis événements « qr » (rotation automatique), renouvellement limité de la série ;
 *  - code : connectWeb() puis requestPairingCode() — code à 8 caractères à saisir sur le téléphone ;
 *  - passkey : proposée par WhatsApp lui-même (passkey_request) ; la signature ne peut venir que d'un appareil qui
 *    détient la passkey du compte (le serveur ne l'a jamais), la confirmation du code est transmise au propriétaire.
 *
 * Règles de sûreté :
 *  1. Une session liée n'est JAMAIS supprimée automatiquement (déconnexion, redémarrage, erreur, refus d'authentification) :
 *     un refus confirmé passe le numéro en « liaison révoquée » et arrête les tentatives ; l'utilisateur décide ensuite.
 *  2. Un seul client Whalibmob vivant par numéro ; chaque client porte un numéro de génération et ses écouteurs
 *     ignorent tout événement d'une génération dépassée. Un client remplacé est fermé (disconnect) puis abandonné.
 *  3. Les reconnexions réseau sont faites par Whalibmob (délai progressif) ; KEWA ne relance lui-même qu'un démarrage
 *     qui a échoué avant d'aboutir, avec un délai progressif, sans tempête au démarrage (restauration échelonnée).
 *  4. Fermeture propre à l'arrêt du processus, sans déliaison.
 */
const { WhalibmobClient, MessageProto, generateMessageId } = require('whalibmob');
const settings = require('../../settings');
const db = require('../core/db');
const bus = require('../core/bus');
const activity = require('../activity');
const storage = require('./storage');
const qrImage = require('./qr');
const { log, cleanNum, sleep, unrefTimer, nowIso, httpErr, TTLCache } = require('../core/util');

const W = settings.whatsapp;
const CROCKFORD = '123456789ABCDEFGHJKLMNPQRSTVWXYZ';
const PAIRING_MS = W.pairingTimeoutMs || 180000;
const LINK_WINDOW_MS = W.linkWindowMs || 360000;

const conns = new Map(); // numéro -> Connection
let handlers = { onMessage: null, onGroupParticipants: null, onOwnMessage: null };
let shuttingDown = false;
let processLockOk = true;

const jidUser = (jid) => String(jid || '').split('@')[0].split(':')[0];
const bareJid = (jid) => { const s = String(jid || ''); const at = s.indexOf('@'); return at < 0 ? s : `${jidUser(s)}${s.slice(at)}`; };
const jidText = (j) => (j && typeof j === 'object' ? (j.user ? `${j.user}@${j.server || 's.whatsapp.net'}` : '') : String(j || ''));
const safeMsg = (e) => String((e && e.message) || e || 'erreur').replace(/\s+/g, ' ').slice(0, 240);

function customCode() {
    const prefix = String(W.pairingCodePrefix || '').toUpperCase();
    if (!/^[1-9A-HJ-NP-TV-Z]{0,8}$/.test(prefix) || !prefix) return undefined; // code aléatoire de Whalibmob
    let s = prefix.slice(0, 8);
    const rnd = require('crypto').randomBytes(8);
    for (let i = 0; s.length < 8; i++) s += CROCKFORD[rnd[i] % CROCKFORD.length];
    return s;
}

class Connection {
    constructor(number, ownerId) {
        this.number = number;
        this.ownerId = ownerId;
        this.client = null;
        this.linked = storage.isLinked(storage.readStore(number)); // liaison WhatsApp établie (fichier de session lié)
        this.gen = 0;
        this.status = 'offline';
        this.method = null;          // 'qr' | 'code' pendant une liaison
        this.code = null;
        this.codeExpiresAt = 0;
        this.qr = null;              // image SVG (data URL) du QR courant
        this.qrExpiresAt = 0;
        this.qrCycles = 0;
        this.linkUntil = 0;
        this.passkey = null;         // { step, publicKey, code, error }
        this.timers = {};
        this.attempts = 0;
        this.authFailures = 0;
        this.intentional = false;
        this.lastError = null;
        this.connectedAt = 0;
        this.waName = null;
        this.sent = [];
        this.ownIds = new TTLCache(30 * 60000, 3000); // identifiants des messages envoyés par KEWA
        this.groupCache = new TTLCache(10 * 60000, 200);
        this.starting = null;
    }
    snapshot() {
        const pairing = this.status === 'pairing';
        return {
            number: this.number, status: this.status, linked: this.linked, method: this.method,
            pairingCode: pairing ? this.code : null, pairingExpiresAt: pairing ? this.codeExpiresAt : null,
            qr: this.status === 'qr' ? this.qr : null, qrExpiresAt: this.status === 'qr' ? this.qrExpiresAt : null,
            passkey: this.passkey && this.status !== 'online' ? { step: this.passkey.step, code: this.passkey.code || null, error: this.passkey.error || null, publicKey: this.passkey.step === 'request' ? this.passkey.publicKey : null } : null,
            connectedAt: this.connectedAt || null, waName: this.waName, lastError: this.lastError, attempts: this.attempts
        };
    }
    setStatus(status, extra = {}) {
        const changed = status !== this.status;
        this.status = status;
        if (extra.error !== undefined) this.lastError = extra.error;
        bus.publish(this.ownerId, 'connection', this.snapshot());
        if (changed) persist(this);
    }
    publish() { bus.publish(this.ownerId, 'connection', this.snapshot()); }
}

// Écriture de l'état en base seulement quand il change, regroupée (3 s).
const persistTimers = new Map();
function persist(c) {
    if (persistTimers.has(c.number)) return;
    persistTimers.set(c.number, unrefTimer(setTimeout(async () => {
        persistTimers.delete(c.number);
        const status = ['qr', 'pairing', 'passkey', 'linking'].includes(c.status) ? 'pairing' : c.status;
        const patch = { status, last_error: c.lastError ? String(c.lastError).slice(0, 300) : null, updated_at: nowIso() };
        if (c.status === 'online') { patch.last_connected_at = nowIso(); if (c.waName) patch.wa_name = c.waName.slice(0, 80); }
        try { await db.run(db.from('connections').update(patch).eq('number', c.number), 'wa.persist'); } catch (e) { /* réessayé au prochain changement */ }
    }, 3000)));
}

function setTimer(c, name, ms, fn) {
    clearTimer(c, name);
    c.timers[name] = unrefTimer(setTimeout(() => { c.timers[name] = null; fn(); }, ms));
}
function clearTimer(c, name) { if (c.timers[name]) { clearTimeout(c.timers[name]); c.timers[name] = null; } }
function clearTimers(c) { for (const k of Object.keys(c.timers)) clearTimer(c, k); }
function clearLink(c) {
    clearTimer(c, 'code'); clearTimer(c, 'window');
    c.method = null; c.code = null; c.codeExpiresAt = 0; c.qr = null; c.qrExpiresAt = 0; c.qrCycles = 0; c.passkey = null;
}

// Ferme le client courant sans toucher aux fichiers de session (la liaison survit).
function closeClient(c) {
    const client = c.client;
    c.client = null;
    c.gen++;
    if (client) {
        try { client.disconnect(); } catch (e) { /* déjà fermé */ }
        // Les écouteurs restent attachés à l'ancien client mais ignorent tout : leur génération est dépassée.
    }
}

const backoff = (n) => Math.min((W.reconnectBaseMs || 5000) * 2 ** Math.max(0, n - 1), W.reconnectMaxMs || 300000);
function retryLater(c, why) {
    if (shuttingDown || c.intentional) return;
    c.attempts++;
    c.setStatus('reconnecting', { error: why || null });
    setTimer(c, 'retry', backoff(c.attempts), () => open(c).catch((e) => log.warn(`[${c.number}] reconnexion :`, safeMsg(e))));
}

// ---------- Messages entrants : forme neutre transmise aux agents ----------
function textOf(d) {
    if (!d) return '';
    if (d.type === 'text') return String(d.text || '');
    if (d.type === 'image' || d.type === 'video' || d.type === 'document') return String(d.caption || '');
    return '';
}
function phoneOf(client, jid, alt) {
    const a = jidText(alt);
    if (a.endsWith('@s.whatsapp.net')) return cleanNum(jidUser(a));
    if (String(jid).endsWith('@s.whatsapp.net')) return cleanNum(jidUser(jid));
    if (String(jid).endsWith('@lid')) { try { const pn = client.getPNForLID(jid); if (pn) return cleanNum(jidUser(pn)); } catch (e) { /* inconnu */ } }
    return null;
}
function normalize(c, client, msg) {
    const d = msg.decoded;
    const chat = bareJid(msg.chat || msg.from);
    const group = chat.endsWith('@g.us');
    const attrs = (msg.node && msg.node.attrs) || {};
    const sender = bareJid(group ? (msg.participant || '') : (msg.fromMe ? (client.store && client.store.me && client.store.me.id) : msg.from));
    const ctx = (d && d.contextInfo) || {};
    return {
        id: String(msg.id || ''),
        chat, group, sender,
        senderPhone: phoneOf(client, sender, group ? attrs.participant_pn : attrs.sender_pn),
        fromMe: !!msg.fromMe,
        pushName: attrs.notify ? String(attrs.notify).slice(0, 80) : null,
        ts: Number(msg.ts) || Math.floor(Date.now() / 1000),
        type: d ? d.type : 'unknown',
        text: textOf(d),
        mentioned: (ctx.mentionedJid || []).map(String),
        quoted: ctx.stanzaId ? { id: ctx.stanzaId, sender: ctx.participant || null } : null
    };
}
function onIncoming(c, client, msg) {
    if (!handlers.onMessage || !msg || !msg.decoded || msg.newsletter) return;
    const chat = String(msg.chat || msg.from || '');
    if (chat === 'status@broadcast' || chat.endsWith('@newsletter') || chat.endsWith('@broadcast')) return;
    const type = msg.decoded.type;
    if (['protocol', 'reaction', 'senderKeyDistribution', 'pollVote', 'unknown'].includes(type)) return;
    try {
        const m = normalize(c, client, msg);
        if (m.fromMe) {
            if (c.ownIds.get(m.id)) return;
            if (handlers.onOwnMessage) Promise.resolve(handlers.onOwnMessage(c, m)).catch(() => {});
            return;
        }
        Promise.resolve(handlers.onMessage(c, m)).catch((e) => log.warn(`[${c.number}] traitement du message :`, safeMsg(e)));
    } catch (e) { log.warn(`[${c.number}] message ignoré :`, safeMsg(e)); }
}

// ---------- Client Whalibmob ----------
function attach(c, client, gen) {
    const live = () => gen === c.gen && c.client === client;
    const on = (ev, fn) => client.on(ev, (p) => { if (!live()) return; try { fn(p || {}); } catch (e) { log.warn(`[${c.number}] événement ${ev} :`, safeMsg(e)); } });

    on('qr', ({ qr, ttlMs }) => {
        if (c.method !== 'qr') return; // une liaison par code ignore le QR que WhatsApp propose aussi
        c.qr = qrImage.toDataUrl(qr);
        c.qrExpiresAt = Date.now() + (Number(ttlMs) || 20000);
        c.setStatus('qr', { error: null });
    });
    on('qr_timeout', () => {
        if (c.method !== 'qr') return;
        if (c.qrCycles < (W.qrRefreshCycles ?? 2) && Date.now() < c.linkUntil) {
            c.qrCycles++;
            restartLink(c);
            return;
        }
        expireLink(c, 'Le QR n’a pas été scanné à temps. Générez-en un nouveau.');
    });
    on('qr_scanned_without_multidevice', () => c.setStatus(c.status, { error: 'Le téléphone a scanné le QR mais les appareils liés y sont désactivés. Activez-les puis scannez à nouveau.' }));
    on('passkey_request', ({ publicKey }) => {
        c.passkey = { step: 'request', publicKey: publicKey || null };
        c.publish();
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.passkey', message: 'WhatsApp propose une liaison par passkey.' });
    });
    on('passkey_confirmation', ({ code, autoConfirmed }) => {
        c.passkey = { step: autoConfirmed ? 'confirmed' : 'confirm', code: code || null };
        c.setStatus(autoConfirmed ? 'linking' : 'passkey', { error: null });
    });
    on('passkey_error', ({ err }) => {
        c.passkey = { step: 'error', error: `Passkey refusée : ${safeMsg(err)}` };
        c.publish();
    });
    on('pair_error', ({ err }) => {
        c.setStatus(c.method === 'qr' ? 'qr' : c.status, { error: `Liaison refusée : ${safeMsg(err)}` });
    });
    on('paired', ({ jid }) => {
        clearLink(c);
        c.linked = true;
        c.setStatus('linking', { error: null });
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.paired', level: 'success', message: `Liaison acceptée par le téléphone${jid ? ` (+${jidUser(jid)})` : ''}.` });
    });
    on('restart_required', () => { if (c.status !== 'online') c.setStatus('linking'); });
    on('connected', () => {
        clearTimers(c);
        clearLink(c);
        c.attempts = 0;
        c.linked = true;
        // Les refus d'authentification ne sont oubliés qu'après une connexion stable : un 401 répété juste après
        // chaque reconnexion finit donc bien par être reconnu comme un retrait de l'appareil.
        setTimer(c, 'stable', 2 * 60000, () => { c.authFailures = 0; });
        c.connectedAt = Date.now();
        try { const s = client.store; c.waName = (s && (s.pushName || (s.name && s.name !== 'User' && s.name))) || c.waName; } catch (e) { /* facultatif */ }
        c.setStatus('online', { error: null });
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.online', level: 'success', message: 'Numéro connecté.' });
        storage.backup(c.number).catch(() => {});
    });
    on('disconnected', () => { if (c.status === 'online' && !c.intentional && !shuttingDown) c.setStatus('reconnecting', { error: 'Connexion interrompue, reconnexion automatique.' }); });
    on('reconnecting', ({ attempt }) => { if (storage.isLinked(storage.readStore(c.number)) && c.status !== 'online') { c.attempts = attempt || c.attempts; c.setStatus('reconnecting'); } });
    on('auth_failure', ({ reason, loggedOut }) => {
        if (!loggedOut) return; // refus passager : Whalibmob se reconnecte seul
        clearTimer(c, 'stable');
        closeClient(c);
        c.authFailures++;
        if (c.authFailures >= (W.logoutConfirmations || 2)) {
            c.setStatus('logged_out', { error: 'WhatsApp a retiré cet appareil lié (déconnecté depuis le téléphone). Les fichiers sont conservés ; reliez le numéro à nouveau pour reprendre.' });
            activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.logged_out', level: 'error', message: 'Liaison révoquée par WhatsApp. Nouvelle liaison nécessaire.' });
            return;
        }
        retryLater(c, `Authentification refusée (${reason || '401'}), nouvelle vérification.`);
    });
    on('connection_replaced', () => {
        closeClient(c);
        c.setStatus('replaced', { error: 'Une autre application utilise cette liaison. Fermez-la puis reconnectez depuis KEWA.' });
    });
    on('client_rejected', () => {
        closeClient(c);
        retryLater(c, 'WhatsApp a refusé la version annoncée ; nouvelle tentative avec la version à jour.');
    });
    on('temporary_ban', ({ expiresAt }) => {
        closeClient(c);
        c.setStatus('error', { error: `WhatsApp suspend temporairement ce numéro${expiresAt ? ` jusqu’au ${new Date(expiresAt).toLocaleString('fr-FR', { timeZone: settings.server.timezone })}` : ''}.` });
        if (expiresAt) setTimer(c, 'retry', Math.max(60000, expiresAt - Date.now() + 30000), () => open(c).catch(() => {}));
    });
    on('message', (msg) => onIncoming(c, client, msg));
    on('group_update', (u) => {
        if (!u.groupJid) return;
        c.groupCache.delete(u.groupJid); c.groupCache.delete('__all');
        if (u.type === 'add' && handlers.onGroupParticipants) Promise.resolve(handlers.onGroupParticipants(c, { id: u.groupJid, action: 'add', participants: u.participants || [] })).catch((e) => log.warn('participants :', safeMsg(e)));
    });
    on('error', (e) => log.warn(`[${c.number}] WhatsApp :`, safeMsg(e)));
}

function newClient(c) {
    closeClient(c);
    storage.prepare(c.number);
    const client = new WhalibmobClient({ sessionDir: storage.SESSIONS });
    const gen = ++c.gen;
    c.client = client;
    attach(c, client, gen);
    return { client, gen };
}
const webOptions = (c) => ({
    syncFullHistory: !!W.syncFullHistory,
    browser: W.browser || ['KEWA', 'Chrome', '120.0.0.0'],
    // Dernier mot sur une liaison : seul le téléphone du numéro déclaré peut lier cet appareil.
    prePair: ({ jid }) => {
        const ok = jidUser(jid) === c.number;
        if (!ok) c.lastError = `Le QR a été scanné par un autre numéro (+${jidUser(jid)}). Scannez-le avec le téléphone du +${c.number}.`;
        return ok;
    }
});

// Ouvre une session déjà liée.
async function open(c) {
    if (shuttingDown) return;
    if (c.starting) return c.starting;
    c.starting = (async () => {
        clearTimer(c, 'retry');
        c.intentional = false;
        storage.prepare(c.number);
        c.linked = storage.isLinked(storage.readStore(c.number));
        if (!c.linked) { c.setStatus('unpaired', { error: null }); return; }
        const { client, gen } = newClient(c);
        c.setStatus('connecting');
        try {
            await client.connectWeb(c.number, webOptions(c));
        } catch (e) {
            if (gen !== c.gen) return;
            closeClient(c);
            if (c.status === 'logged_out' || c.status === 'replaced') return;
            retryLater(c, `Connexion impossible (${safeMsg(e)}).`);
        }
    })();
    try { await c.starting; } finally { c.starting = null; }
}

// Démarre une liaison (QR ou code) sur une session non liée.
async function link(c, method) {
    const { client, gen } = newClient(c);
    c.method = method;
    c.linkUntil = c.linkUntil && Date.now() < c.linkUntil ? c.linkUntil : Date.now() + LINK_WINDOW_MS;
    c.setStatus('connecting', { error: null });
    setTimer(c, 'window', Math.max(5000, c.linkUntil - Date.now()), () => {
        if (['qr', 'pairing', 'connecting', 'passkey'].includes(c.status)) expireLink(c, method === 'qr' ? 'Le QR n’a pas été scanné à temps. Générez-en un nouveau.' : 'Le code n’a pas été saisi à temps. Demandez un nouveau code.');
    });
    try {
        await client.connectWeb(c.number, webOptions(c));
        if (gen !== c.gen || method !== 'code') return;
        const code = await client.requestPairingCode(c.number, customCode());
        if (gen !== c.gen) return;
        c.code = String(code || '').toUpperCase();
        c.codeExpiresAt = Date.now() + PAIRING_MS;
        c.setStatus('pairing', { error: null });
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.pairing', message: 'Code de liaison généré.' });
        setTimer(c, 'code', PAIRING_MS, () => { if (c.status === 'pairing') expireLink(c, 'Le code n’a pas été saisi à temps. Demandez un nouveau code.'); });
    } catch (e) {
        if (gen !== c.gen) return;
        closeClient(c);
        clearLink(c);
        const refused = e && e.code === 'PAIRING_CODE_REFUSED';
        const msg = refused && String(e.serverCode) === '429' ? 'WhatsApp limite les demandes de code : patientez quelques minutes avant de réessayer.'
            : refused && String(e.serverCode) === '400' ? 'WhatsApp a refusé la demande : vérifiez le numéro (indicatif pays compris).'
                : e && e.code === 'PAIRING_CODE_NO_RESPONSE' ? 'WhatsApp n’a pas répondu à la demande de code. Réessayez.'
                    : `Liaison impossible : ${safeMsg(e)}`;
        c.setStatus('error', { error: msg });
        throw httpErr(refused ? (String(e.serverCode) === '429' ? 429 : 422) : 502, msg, 'link_failed');
    }
}
function restartLink(c) {
    const method = c.method;
    link(c, method).catch(() => {});
}
function expireLink(c, message) {
    closeClient(c);
    clearLink(c);
    c.linkUntil = 0;
    c.setStatus('pairing_expired', { error: message });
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
function isLinked(number) { return storage.isLinked(storage.readStore(number)); }
function guard() { if (!processLockOk) throw httpErr(503, 'Un autre processus KEWA gère déjà les sessions WhatsApp sur ce serveur.', 'wa_locked'); }

// Reconnecte un numéro déjà lié.
async function connect(number, ownerId) {
    guard();
    const c = ensure(number, ownerId);
    if (!isLinked(c.number)) throw httpErr(409, 'Ce numéro n’est pas encore lié : générez un QR ou un code.', 'not_paired');
    if (c.status === 'online' && c.client) return c.snapshot();
    c.authFailures = 0; c.attempts = 0;
    await open(c);
    return c.snapshot();
}
// Lie un numéro par QR ou par code. Une liaison en cours avec la même méthode est simplement renvoyée.
async function startLink(number, ownerId, method = 'qr', { fresh = false } = {}) {
    guard();
    if (!['qr', 'code'].includes(method)) throw httpErr(400, 'Méthode de liaison inconnue.', 'validation');
    const c = ensure(number, ownerId);
    if (isLinked(c.number)) {
        if (c.status === 'logged_out') throw httpErr(409, 'Cette liaison a été révoquée : utilisez « Relier à nouveau ».', 'logged_out');
        return connect(number, ownerId);
    }
    if (!fresh && c.method === method && c.client && ((method === 'qr' && ['qr', 'connecting'].includes(c.status)) || (method === 'code' && c.status === 'pairing' && c.codeExpiresAt - Date.now() > 20000))) return c.snapshot();
    clearTimers(c);
    c.intentional = false;
    c.linkUntil = 0; c.qrCycles = 0;
    await link(c, method);
    return c.snapshot();
}
// Nouvelle liaison d'un numéro dont la liaison a été révoquée : action explicite de l'utilisateur.
async function relink(number, ownerId, method = 'qr') {
    guard();
    const c = ensure(number, ownerId);
    if (c.status === 'online' && c.client) throw httpErr(409, 'Ce numéro est connecté : aucune nouvelle liaison n’est nécessaire.', 'already_linked');
    closeClient(c);
    clearTimers(c);
    clearLink(c);
    storage.removeSession(c.number, { keepBackup: false });
    c.linked = false;
    c.authFailures = 0; c.attempts = 0;
    return startLink(number, ownerId, method);
}
// Passkey : réponse signée par l'authentificateur de l'utilisateur, puis confirmation du code affiché.
async function passkeyResponse(number, assertion) {
    const c = get(number);
    if (!c || !c.client || !c.passkey || c.passkey.step !== 'request') throw httpErr(409, 'Aucune demande de passkey en attente.', 'passkey_not_pending');
    try {
        await c.client.sendPasskeyResponse(assertion);
        c.passkey = { step: 'waiting' };
        c.setStatus('passkey', { error: null });
    } catch (e) {
        c.passkey = { step: 'error', error: `Passkey refusée : ${safeMsg(e)}` };
        c.publish();
        throw httpErr(e && e.code === 'PASSKEY_REFUSED' ? 403 : 400, c.passkey.error, 'passkey_failed');
    }
    return c.snapshot();
}
async function passkeyConfirm(number, accept) {
    const c = get(number);
    if (!c || !c.client || !c.passkey || c.passkey.step !== 'confirm') throw httpErr(409, 'Aucun code de passkey à confirmer.', 'passkey_not_ready');
    if (!accept) {
        const method = c.method || 'qr';
        c.passkey = null;
        await startLink(number, c.ownerId, method).catch(() => {});
        c.setStatus(c.status, { error: 'Liaison par passkey annulée : les codes ne correspondaient pas.' });
        return c.snapshot();
    }
    try {
        await c.client.sendPasskeyConfirmation();
        c.passkey = { step: 'confirmed' };
        c.setStatus('linking', { error: null });
    } catch (e) {
        c.passkey = { step: 'error', error: `Confirmation refusée : ${safeMsg(e)}` };
        c.publish();
        throw httpErr(400, c.passkey.error, 'passkey_failed');
    }
    return c.snapshot();
}
async function stop(number) {
    const c = get(number);
    if (!c) return;
    c.intentional = true;
    clearTimers(c);
    clearLink(c);
    closeClient(c);
    c.setStatus(isLinked(c.number) ? 'stopped' : 'unpaired');
}
// Retrait définitif du numéro (action utilisateur) : déliaison côté WhatsApp puis suppression des fichiers.
async function remove(number) {
    const c = get(number);
    if (c) {
        c.intentional = true;
        clearTimers(c);
        if (c.client && c.status === 'online') { try { await Promise.race([c.client.logout(), sleep(8000)]); } catch (e) { /* déjà délié */ } }
        closeClient(c);
        conns.delete(c.number);
    }
    storage.removeSession(cleanNum(number));
}

function onlineClient(number) {
    const c = get(number);
    if (!c || !c.client || c.status !== 'online') throw httpErr(409, 'Numéro hors ligne.', 'offline');
    return c;
}
// Envoi texte avec limitation par numéro. opts : { mentions, quoted: { id, sender }, ai }.
async function send(number, jid, content, opts = {}) {
    const c = onlineClient(number);
    const limit = W.sendsPerMinute || 25;
    for (let i = 0; i < 30; i++) {
        const now = Date.now();
        c.sent = c.sent.filter((t) => now - t < 60000);
        if (c.sent.length < limit) break;
        await sleep(1000);
    }
    c.sent.push(Date.now());
    const id = generateMessageId();
    c.ownIds.set(id, 1);
    const o = { id };
    if (content.mentions && content.mentions.length) o.mentions = content.mentions;
    if (opts.quoted && opts.quoted.id) o.contextInfo = { quotedMessageId: opts.quoted.id, participant: opts.quoted.sender || jid, remoteJid: jid };
    // Libellé IA (discussions privées) : même nœud de stanza que l'application officielle pour les agents d'entreprise.
    if (content.ai && /@(s\.whatsapp\.net|lid)$/.test(jid)) o.additionalNodes = [{ tag: 'bot', attrs: { biz_bot: '1' } }];
    await c.client.sendText(jid, String(content.text || ''), o);
    return { id };
}
async function typing(number, jid, on = true) {
    const c = get(number);
    if (!c || !c.client || c.status !== 'online') return;
    try { c.client.setChatPresence(jid, on ? 'composing' : 'paused'); } catch (e) { /* facultatif */ }
}
function selfIds(number) {
    const c = get(number);
    const me = c && c.client && c.client.store && c.client.store.me;
    if (!me) return [];
    return [me.id, me.lid].filter(Boolean).map(bareJid);
}
const isSelf = (ids, jid) => ids.some((x) => jidUser(x) === jidUser(jid));
function participantView(p) {
    return { id: bareJid(p.jid || p.id), phoneNumber: p.phoneNumber ? bareJid(p.phoneNumber) : null, lid: p.lid ? bareJid(p.lid) : null, admin: !!(p.isAdmin || p.isSuperAdmin) };
}
async function groupMeta(number, jid) {
    const c = get(number);
    if (!c || !c.client || c.status !== 'online') return null;
    return c.groupCache.wrap(jid, async () => {
        const g = await c.client.getGroupMetadata(jid);
        return g ? { id: g.jid || jid, subject: g.subject || 'Groupe', participants: (g.participants || []).map(participantView) } : null;
    });
}
async function groups(number) {
    const c = get(number);
    if (!c || !c.client || c.status !== 'online') throw httpErr(409, 'Le numéro doit être en ligne pour lister ses groupes.', 'offline');
    return c.groupCache.wrap('__all', async () => {
        const all = await c.client.fetchAllGroups();
        const me = selfIds(number);
        return (all || []).map((g) => {
            const parts = (g.participants || []).map(participantView);
            const self = parts.find((p) => isSelf(me, p.id) || (p.phoneNumber && isSelf(me, p.phoneNumber)) || (p.lid && isSelf(me, p.lid)));
            return { id: g.jid, subject: g.subject || 'Groupe', size: g.size || parts.length, botAdmin: !!(self && self.admin) };
        }).sort((a, b) => a.subject.localeCompare(b.subject));
    });
}
// Modération de groupe : suppression d'un message d'un membre (révocation administrateur) ou retrait du membre.
async function moderate(number, action, groupJid, payload) {
    const c = onlineClient(number);
    if (action === 'delete') {
        const key = { remoteJid: groupJid, fromMe: false, id: payload.id, participant: payload.sender };
        const bytes = MessageProto.encodeMessage('protocol', MessageProto.encodeProtocolMessage({ type: MessageProto.PROTOCOL_MSG_REVOKE, key }));
        return c.client.sendRawMessage(groupJid, bytes, { type: 'text', edit: '8' });
    }
    if (action === 'remove') { c.groupCache.delete(groupJid); return c.client.removeGroupParticipants(groupJid, [payload]); }
    throw new Error('action inconnue');
}

// Restauration au démarrage : uniquement les numéros connus en base dont la session locale est liée.
async function restoreAll() {
    const lock = storage.acquireProcessLock();
    if (!lock.ok) { processLockOk = false; log.error(`Sessions WhatsApp déjà utilisées par le processus ${lock.pid} : restauration annulée (évite les déconnexions mutuelles).`); return 0; }
    let rows = [];
    try { rows = (await db.run(db.from('connections').select('number,owner_id,status'), 'wa.restore')) || []; }
    catch (e) { log.error('Restauration des numéros impossible (Supabase) :', safeMsg(e)); return 0; }
    const linked = new Set(storage.listLinked());
    const todo = rows.filter((r) => linked.has(r.number) && !['stopped', 'logged_out'].includes(r.status));
    for (const r of rows) if (!todo.includes(r)) { const c = ensure(r.number, r.owner_id); c.status = linked.has(r.number) ? (r.status === 'logged_out' ? 'logged_out' : r.status === 'stopped' ? 'stopped' : 'offline') : 'unpaired'; }
    const orphans = [...linked].filter((n) => !rows.some((r) => r.number === n));
    if (orphans.length) log.warn(`${orphans.length} session(s) locale(s) sans propriétaire en base, conservée(s) sans démarrage.`);
    const conc = Math.max(1, W.restoreConcurrency || 2);
    let i = 0;
    const worker = async () => {
        while (i < todo.length && !shuttingDown) {
            const r = todo[i++];
            try { await open(ensure(r.number, r.owner_id)); } catch (e) { log.warn(`[${r.number}] restauration :`, safeMsg(e)); }
            await sleep(W.restoreSpacingMs || 1500);
        }
    };
    await Promise.all(Array.from({ length: conc }, worker));
    if (todo.length) log.info(`WhatsApp (Whalibmob) : ${todo.length} numéro(s) en cours de reconnexion.`);
    // Copie chiffrée légère du fichier de liaison (seulement s'il a changé).
    unrefTimer(setInterval(() => { for (const c of conns.values()) if (c.status === 'online') storage.backup(c.number).catch(() => {}); }, 6 * 3600000));
    return todo.length;
}

async function shutdown() {
    shuttingDown = true;
    for (const c of conns.values()) { clearTimers(c); closeClient(c); }
}

function setHandlers(h) { handlers = { ...handlers, ...h }; }
function forOwner(ownerId) { return [...conns.values()].filter((c) => c.ownerId === String(ownerId)).map((c) => c.snapshot()); }
function summary() { const s = {}; for (const c of conns.values()) s[c.status] = (s[c.status] || 0) + 1; return s; }

module.exports = { connect, startLink, relink, passkeyResponse, passkeyConfirm, stop, remove, status, isLinked, get, send, typing, groups, groupMeta, moderate, selfIds, restoreAll, shutdown, setHandlers, forOwner, summary };
