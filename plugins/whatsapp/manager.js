'use strict';

/**
 * Gestionnaire centralisé des comptes WhatsApp — moteur unique : Baileys 7.2.0 (@whiskeysockets/baileys), appareil lié.
 *
 * Multi-comptes : chaque numéro a son propre objet Connection, son propre dossier de session, son propre socket
 * Baileys et ses propres minuteurs. Aucune opération sur un numéro ne touche un autre numéro.
 *
 * Liaison (deux voies officielles de WhatsApp pour un appareil lié) :
 *  - QR : connection.update { qr } — série de références fournie par WhatsApp, renouvelée dans une fenêtre bornée ;
 *  - code : requestPairingCode(numéro, code) une fois la connexion prête — code à 8 caractères saisi sur le téléphone.
 *  Si le téléphone demande une vérification (passkey, biométrie, code PIN), elle se fait sur le téléphone lui-même :
 *  WhatsApp ne délègue pas cette vérification à un appareil lié, et KEWA ne la contourne pas.
 *
 * Règles de sûreté :
 *  1. Une session liée n'est JAMAIS supprimée automatiquement (déconnexion, redémarrage, erreur, refus d'authentification) :
 *     un retrait confirmé par WhatsApp (401 répété) passe le numéro en « liaison révoquée » et arrête les tentatives.
 *  2. Un seul socket par numéro, créé en mode autoConnect:false : il garde ses écouteurs pour toute sa vie et se
 *     reconnecte selon la politique ci-dessous. Les écouteurs ne sont donc jamais ré-enregistrés à chaque reconnexion.
 *  3. Un socket remplacé est détruit (destroy) : Baileys retire alors tous ses écouteurs.
 *  4. Fermeture propre à l'arrêt du processus, sans déliaison.
 */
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
const QR_MS = W.qrTimeoutMs || 30000;

let B = null; // module Baileys (ESM), chargé une seule fois
async function lib() {
    if (!B) B = await import('@whiskeysockets/baileys');
    return B;
}

const conns = new Map(); // numéro -> Connection
const subscribers = { message: new Set(), ownMessage: new Set(), participants: new Set(), groupUpdate: new Set() };
let legacy = { onMessage: null, onOwnMessage: null, onGroupParticipants: null };
let shuttingDown = false;
let processLockOk = true;

const jidUser = (jid) => String(jid || '').split('@')[0].split(':')[0];
const bareJid = (jid) => { const s = String(jid || ''); const at = s.indexOf('@'); return at < 0 ? s : `${jidUser(s)}${s.slice(at)}`; };
const isPn = (jid) => String(jid || '').endsWith('@s.whatsapp.net');
const isLid = (jid) => String(jid || '').endsWith('@lid');
const safeMsg = (e) => String((e && e.message) || e || 'erreur').replace(/\s+/g, ' ').slice(0, 240);
const codeOf = (e) => (e && e.output && e.output.statusCode) || (e && e.data && Number(e.data.code)) || null;

// Journal Baileys : silencieux, sauf les erreurs (message seul, jamais d'objet : aucune clé ne peut fuiter).
function makeLogger(number) {
    let last = 0;
    const logger = {
        level: 'error',
        child() { return logger; },
        trace() {}, debug() {}, info() {}, warn() {},
        error(obj, msg) {
            if (Date.now() - last < 30000) return;
            last = Date.now();
            const text = typeof obj === 'string' ? obj : (msg || (obj && obj.err && obj.err.message) || 'erreur');
            log.warn(`[${number}] WhatsApp : ${String(text).replace(/\s+/g, ' ').slice(0, 160)}`);
        }
    };
    return logger;
}

function customCode() {
    const prefix = String(W.pairingCodePrefix || '').toUpperCase();
    if (!prefix || !/^[1-9A-HJ-NP-TV-Z]{1,8}$/.test(prefix)) return undefined; // code entièrement aléatoire
    let s = prefix.slice(0, 8);
    const rnd = require('crypto').randomBytes(8);
    for (let i = 0; s.length < 8; i++) s += CROCKFORD[rnd[i] % CROCKFORD.length];
    return s;
}

// Messages d'erreur WhatsApp lisibles (codes réels renvoyés par les serveurs).
const WA_ERRORS = {
    400: 'WhatsApp a refusé la requête (paramètre invalide).',
    401: 'WhatsApp refuse l’action : ce numéro n’en a pas le droit (administrateur requis ?).',
    403: 'WhatsApp refuse l’action : droits insuffisants dans ce groupe ou réglage de confidentialité du membre.',
    404: 'WhatsApp ne trouve pas cet élément (groupe, membre ou message).',
    406: 'WhatsApp refuse cette valeur (format non accepté).',
    408: 'WhatsApp n’a pas répondu à temps. Réessayez.',
    409: 'Conflit : l’état demandé est déjà en place (déjà membre, déjà administrateur…).',
    428: 'Connexion WhatsApp interrompue. Réessayez dans quelques secondes.',
    429: 'WhatsApp limite le nombre de requêtes : patientez quelques minutes.',
    500: 'Erreur interne de WhatsApp. Réessayez plus tard.',
    503: 'Service WhatsApp momentanément indisponible.'
};
function waError(e, fallback) {
    const code = codeOf(e);
    const text = (code && WA_ERRORS[code]) || (fallback ? `${fallback} WhatsApp : ${safeMsg(e)}` : `WhatsApp : ${safeMsg(e)}`);
    return httpErr(code === 429 ? 429 : code === 404 ? 404 : code && code < 500 ? 422 : 502, `${text}${code ? ` (code ${code})` : ''}`, 'wa_error', { waCode: code || null });
}

class Connection {
    constructor(number, ownerId) {
        this.number = number;
        this.ownerId = ownerId;
        this.sock = null;
        this.auth = null;            // { state, saveCreds }
        this.linked = storage.isLinked(number);
        this.gen = 0;
        this.status = 'offline';
        this.method = null;          // 'qr' | 'code' pendant une liaison
        this.code = null;
        this.codeExpiresAt = 0;
        this.codeRequested = false;
        this.qr = null;              // image SVG (data URL) du QR courant
        this.qrExpiresAt = 0;
        this.qrCycles = 0;
        this.linkUntil = 0;
        this.mismatch = null;
        this.timers = {};
        this.attempts = 0;
        this.authFailures = 0;
        this.intentional = false;
        this.lastError = null;
        this.connectedAt = 0;
        this.waName = null;
        this.sent = [];
        this.ownIds = new TTLCache(30 * 60000, 3000);       // identifiants des messages envoyés par KEWA
        this.sentMsgs = new TTLCache(30 * 60000, 500);      // contenu des messages envoyés (renvois demandés par WhatsApp)
        this.groupCache = new TTLCache(10 * 60000, 300);    // métadonnées de groupes
        this.recent = new Map();                            // groupe -> derniers messages (mémoire, pour la modération)
    }
    snapshot() {
        const pairing = this.status === 'pairing';
        return {
            number: this.number, status: this.status, linked: this.linked, method: this.method,
            pairingCode: pairing ? this.code : null, pairingExpiresAt: pairing ? this.codeExpiresAt : null,
            qr: this.status === 'qr' ? this.qr : null, qrExpiresAt: this.status === 'qr' ? this.qrExpiresAt : null,
            linkUntil: ['qr', 'pairing', 'connecting'].includes(this.status) && this.linkUntil ? this.linkUntil : null,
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
        const status = ['qr', 'pairing', 'linking'].includes(c.status) ? 'pairing' : c.status;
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
    c.method = null; c.code = null; c.codeExpiresAt = 0; c.codeRequested = false; c.qr = null; c.qrExpiresAt = 0; c.qrCycles = 0; c.mismatch = null;
}

// Détruit le socket courant sans toucher aux fichiers de session (la liaison survit). Baileys retire ses écouteurs.
async function dropSocket(c) {
    const sock = c.sock;
    c.sock = null;
    c.auth = null;
    c.gen++;
    if (sock) { try { await Promise.race([sock.destroy(), sleep(5000)]); } catch (e) { /* déjà fermé */ } }
}

const backoff = (n) => Math.min((W.reconnectBaseMs || 5000) * 2 ** Math.max(0, n - 1), W.reconnectMaxMs || 300000) + Math.floor(Math.random() * 1000);

// ---------- Messages entrants : forme neutre transmise aux agents et à la modération ----------
const SKIP_TYPES = new Set(['protocolMessage', 'reactionMessage', 'senderKeyDistributionMessage', 'pollUpdateMessage', 'messageContextInfo', 'keepInChatMessage', 'pinInChatMessage', 'encReactionMessage', 'encEventResponseMessage']);
const TYPE_MAP = { conversation: 'text', extendedTextMessage: 'text', imageMessage: 'image', videoMessage: 'video', audioMessage: 'audio', documentMessage: 'document', documentWithCaptionMessage: 'document', stickerMessage: 'sticker', contactMessage: 'contact', contactsArrayMessage: 'contact', locationMessage: 'location', liveLocationMessage: 'location', pollCreationMessage: 'poll', pollCreationMessageV2: 'poll', pollCreationMessageV3: 'poll', buttonsResponseMessage: 'text', listResponseMessage: 'text', templateButtonReplyMessage: 'text' };
function textOf(type, content) {
    const v = content && content[type];
    if (!v) return '';
    if (type === 'conversation') return String(v);
    if (type === 'extendedTextMessage') return String(v.text || '');
    if (['imageMessage', 'videoMessage', 'documentMessage'].includes(type)) return String(v.caption || '');
    if (type === 'buttonsResponseMessage') return String(v.selectedDisplayText || '');
    if (type === 'listResponseMessage') return String(v.title || '');
    if (type === 'templateButtonReplyMessage') return String(v.selectedDisplayText || '');
    if (type.startsWith('pollCreationMessage')) return String(v.name || '');
    return '';
}
async function phoneOf(c, jid, alt) {
    if (isPn(alt)) return cleanNum(jidUser(alt));
    if (isPn(jid)) return cleanNum(jidUser(jid));
    if (isLid(jid) && c.sock) {
        try { const pn = await c.sock.signalRepository.lidMapping.getPNForLID(jid); if (pn) return cleanNum(jidUser(pn)); } catch (e) { /* inconnu */ }
    }
    return null;
}
async function normalize(c, msg) {
    const { normalizeMessageContent, getContentType, toNumber } = B;
    const content = normalizeMessageContent(msg.message);
    const type = getContentType(content);
    if (!type || SKIP_TYPES.has(type)) return null;
    const key = msg.key || {};
    const chat = bareJid(key.remoteJid);
    const group = chat.endsWith('@g.us');
    const me = c.sock && c.sock.authState.creds.me;
    const senderRaw = group ? (key.participant || '') : (key.fromMe ? (me && me.id) : key.remoteJid);
    const sender = bareJid(senderRaw);
    const senderAlt = group ? key.participantAlt : key.remoteJidAlt;
    const ctx = (content[type] && content[type].contextInfo) || {};
    return {
        id: String(key.id || ''),
        chat, group, sender,
        senderAlt: senderAlt ? bareJid(senderAlt) : null,
        senderPhone: await phoneOf(c, sender, senderAlt),
        fromMe: !!key.fromMe,
        pushName: msg.pushName ? String(msg.pushName).slice(0, 80) : null,
        ts: toNumber(msg.messageTimestamp) || Math.floor(Date.now() / 1000),
        type: TYPE_MAP[type] || type.replace(/Message$/, ''),
        text: textOf(type, content),
        mentioned: (ctx.mentionedJid || []).map(String),
        quoted: ctx.stanzaId ? { id: ctx.stanzaId, sender: ctx.participant || null } : null,
        forwarded: !!(ctx.isForwarded || (ctx.forwardingScore || 0) > 0),
        key: { remoteJid: key.remoteJid, id: key.id, fromMe: !!key.fromMe, participant: key.participant || undefined }
    };
}
function remember(c, m) {
    if (!m.group) return;
    let list = c.recent.get(m.chat);
    if (!list) { list = []; c.recent.set(m.chat, list); if (c.recent.size > 300) c.recent.delete(c.recent.keys().next().value); }
    list.push({ id: m.id, sender: m.sender, senderPhone: m.senderPhone, pushName: m.pushName, ts: m.ts, type: m.type, text: String(m.text || '').slice(0, 280), fromMe: m.fromMe, key: m.key, deleted: false });
    if (list.length > 60) list.shift();
}
function emit(set, ...args) {
    for (const fn of set) Promise.resolve().then(() => fn(...args)).catch((e) => log.warn('Traitement WhatsApp :', safeMsg(e)));
}
async function onUpsert(c, { messages, type }) {
    if (type !== 'notify') return; // « append » = historique synchronisé, jamais traité comme nouveau message
    for (const msg of messages || []) {
        const jid = msg.key && msg.key.remoteJid;
        if (!jid || !msg.message || B.isJidBroadcast(jid) || B.isJidNewsletter(jid) || B.isJidStatusBroadcast(jid)) continue;
        try {
            const m = await normalize(c, msg);
            if (!m) continue;
            remember(c, m);
            if (m.fromMe) {
                if (c.ownIds.get(m.id)) continue;
                emit(subscribers.ownMessage, c, m);
                if (legacy.onOwnMessage) emit(new Set([legacy.onOwnMessage]), c, m);
                continue;
            }
            emit(subscribers.message, c, m);
            if (legacy.onMessage) emit(new Set([legacy.onMessage]), c, m);
        } catch (e) { log.warn(`[${c.number}] message ignoré :`, safeMsg(e)); }
    }
}

// ---------- Politique de reconnexion (appelée par Baileys quand une connexion se termine d'elle-même) ----------
function policy(c, gen) {
    const { DisconnectReason } = B;
    return ({ statusCode, initiatedBy, error }) => {
        if (gen !== c.gen || shuttingDown || c.intentional) return false;
        const linked = !!(c.sock && storage.isLinkedCreds(c.sock.authState.creds));
        c.linked = linked;
        if (statusCode === DisconnectReason.restartRequired) { // 515 : normal juste après la liaison
            if (c.status !== 'online') c.setStatus('linking', { error: null });
            return 0;
        }
        if (!linked) {
            // Liaison en cours : série de QR épuisée (408) -> nouvelle série tant que la fenêtre le permet.
            if (c.method === 'qr' && statusCode === DisconnectReason.timedOut && c.qrCycles < (W.qrRefreshCycles ?? 2) && Date.now() < c.linkUntil) {
                c.qrCycles++;
                return 300;
            }
            if (statusCode === DisconnectReason.loggedOut && c.method) { endLink(c, 'WhatsApp a refusé la liaison. Générez un nouveau QR ou un nouveau code.'); return false; }
            endLink(c, c.method === 'code' ? 'Le code n’a pas été saisi à temps. Demandez un nouveau code.'
                : c.method === 'qr' ? 'Le QR n’a pas été scanné à temps. Générez-en un nouveau.'
                    : `Connexion interrompue pendant la liaison (${safeMsg(error)}).`);
            return false;
        }
        if (statusCode === DisconnectReason.loggedOut) { // 401 : appareil retiré depuis le téléphone (ou refus passager)
            clearTimer(c, 'stable');
            c.authFailures++;
            if (c.authFailures >= (W.logoutConfirmations || 2)) {
                c.setStatus('logged_out', { error: 'WhatsApp a retiré cet appareil lié (déconnecté depuis le téléphone). Les fichiers sont conservés ; reliez le numéro à nouveau pour reprendre.' });
                activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.logged_out', level: 'error', message: 'Liaison révoquée par WhatsApp. Nouvelle liaison nécessaire.' });
                return false;
            }
            c.attempts++;
            c.setStatus('reconnecting', { error: 'Authentification refusée par WhatsApp (401), nouvelle vérification.' });
            return 15000;
        }
        if (statusCode === DisconnectReason.connectionReplaced) { // 440
            c.setStatus('replaced', { error: 'Une autre session a pris la place de celle-ci (code 440). Fermez l’autre application puis reconnectez depuis KEWA.' });
            return false;
        }
        if (statusCode === DisconnectReason.forbidden) { // 403
            c.setStatus('error', { error: 'WhatsApp refuse l’accès à ce compte (code 403 : compte restreint ou banni).' });
            activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.error', level: 'error', message: 'WhatsApp refuse l’accès au compte (403).' });
            return false;
        }
        if (statusCode === DisconnectReason.multideviceMismatch) { // 411
            c.setStatus('error', { error: 'Incompatibilité multi-appareils (code 411) : mettez WhatsApp à jour sur le téléphone puis reliez à nouveau.' });
            return false;
        }
        c.attempts++;
        const wait = backoff(c.attempts);
        c.setStatus('reconnecting', { error: `Connexion interrompue${statusCode ? ` (code ${statusCode})` : ''}, reconnexion automatique dans ${Math.round(wait / 1000)} s.` });
        return wait;
    };
}

// ---------- Socket Baileys ----------
async function createSocket(c) {
    await dropSocket(c);
    const { makeWASocket, useMultiFileAuthState, makeCacheableSignalKeyStore, Browsers } = await lib();
    storage.prepare(c.number);
    const gen = ++c.gen;
    const auth = await useMultiFileAuthState(storage.sessionDir(c.number));
    if (gen !== c.gen) return null;
    const logger = makeLogger(c.number);
    const b = W.browser || ['Ubuntu', 'Chrome', '22.04.4'];
    const sock = makeWASocket({
        auth: { creds: auth.state.creds, keys: makeCacheableSignalKeyStore(auth.state.keys, logger) },
        logger,
        // WhatsApp n'accepte la liaison par code qu'avec un couple système/navigateur reconnu (affiché « Chrome (Ubuntu) »).
        browser: Array.isArray(b) && b.length === 3 ? b : Browsers.ubuntu('Chrome'),
        autoConnect: false,
        reconnect: policy(c, gen), // politique KEWA (ci-dessus), propre à ce numéro et à cette génération de socket
        markOnlineOnConnect: false,
        syncFullHistory: !!W.syncFullHistory,
        shouldSyncHistoryMessage: () => !!W.syncFullHistory,
        fireInitQueries: true,
        qrTimeout: QR_MS,
        connectTimeoutMs: W.connectTimeoutMs || 30000,
        defaultQueryTimeoutMs: W.queryTimeoutMs || 60000,
        keepAliveIntervalMs: W.keepAliveMs || 25000,
        generateHighQualityLinkPreview: false,
        linkPreviewImageThumbnailWidth: 0,
        shouldIgnoreJid: (jid) => B.isJidBroadcast(jid) || B.isJidNewsletter(jid),
        getMessage: async (key) => (c.sentMsgs.get(key.id) || undefined),
        cachedGroupMetadata: async (jid) => c.groupCache.get(`raw:${jid}`)
    });
    c.sock = sock;
    c.auth = auth;
    attach(c, sock, gen);
    return sock;
}

function attach(c, sock, gen) {
    const live = () => gen === c.gen && c.sock === sock;
    const on = (ev, fn) => sock.ev.on(ev, async (p) => { if (!live()) return; try { await fn(p); } catch (e) { log.warn(`[${c.number}] événement ${ev} :`, safeMsg(e)); } });

    on('creds.update', async () => { await c.auth.saveCreds(); storage.tighten(c.number); });
    on('connection.update', async (u) => {
        if (u.qr) {
            if (!c.method) return;
            if (c.method === 'qr') {
                c.qr = qrImage.toDataUrl(u.qr);
                c.qrExpiresAt = Date.now() + QR_MS;
                c.setStatus('qr', { error: null });
            } else if (!c.codeRequested) {
                c.codeRequested = true;
                await requestCode(c, sock, gen);
            }
        }
        if (u.isNewLogin) {
            const me = sock.authState.creds.me;
            if (me && jidUser(me.id) !== c.number) c.mismatch = jidUser(me.id);
            clearTimer(c, 'code'); clearTimer(c, 'window');
            c.qr = null; c.code = null;
            c.setStatus('linking', { error: null });
        }
        if (u.connection === 'connecting' && c.linked && c.status !== 'online') c.setStatus(c.attempts ? 'reconnecting' : 'connecting');
        if (u.connection === 'open') await onOpen(c, sock);
        if (u.connection === 'close' && c.status === 'online' && !c.intentional && !shuttingDown) c.setStatus('reconnecting', { error: 'Connexion interrompue, reconnexion automatique.' });
    });
    on('messages.upsert', (p) => onUpsert(c, p));
    on('group-participants.update', (u) => {
        c.groupCache.delete(`raw:${u.id}`); c.groupCache.delete('__all');
        const ev = { id: u.id, action: u.action, author: u.author || null, authorPn: u.authorPn || null, participants: (u.participants || []).map((p) => (typeof p === 'string' ? { id: p } : { id: p.id, phoneNumber: p.phoneNumber || null, lid: p.lid || null })) };
        emit(subscribers.participants, c, ev);
        if (legacy.onGroupParticipants) emit(new Set([legacy.onGroupParticipants]), c, { ...ev, participants: ev.participants.map((p) => p.phoneNumber || p.id) });
    });
    on('groups.update', (list) => {
        for (const g of list || []) { if (g.id) c.groupCache.delete(`raw:${g.id}`); emit(subscribers.groupUpdate, c, g); }
        c.groupCache.delete('__all');
    });
    on('groups.upsert', () => c.groupCache.delete('__all'));
    sock.ev.on('call', () => {}); // aucun traitement des appels
}

async function onOpen(c, sock) {
    clearLink(c);
    clearTimer(c, 'retry');
    c.linked = true;
    c.attempts = 0;
    // Les refus d'authentification ne sont oubliés qu'après une connexion stable.
    setTimer(c, 'stable', 2 * 60000, () => { c.authFailures = 0; });
    const me = sock.authState.creds.me || {};
    if (c.mismatch || (me.id && jidUser(me.id) !== c.number)) {
        // Le QR a été scanné par un autre téléphone : cette liaison ne correspond pas au numéro déclaré -> on la retire.
        const other = c.mismatch || jidUser(me.id);
        c.intentional = true;
        try { await Promise.race([sock.logout('Numéro différent du numéro déclaré'), sleep(8000)]); } catch (e) { /* déjà retiré */ }
        await dropSocket(c);
        storage.removeSession(c.number, { keepBackup: false });
        c.linked = false;
        c.intentional = false;
        c.setStatus('error', { error: `Le QR ou le code a été validé par un autre numéro (+${other}). Recommencez avec le téléphone du +${c.number}.` });
        return;
    }
    c.connectedAt = Date.now();
    c.waName = (me.name && me.name !== '~' && me.name) || me.verifiedName || c.waName;
    c.setStatus('online', { error: null });
    activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.online', level: 'success', message: 'Numéro connecté.' });
    storage.tighten(c.number);
    storage.backup(c.number).catch(() => {});
}

async function requestCode(c, sock, gen) {
    try {
        const code = await sock.requestPairingCode(c.number, customCode());
        if (gen !== c.gen) return;
        c.code = String(code || '').toUpperCase();
        c.codeExpiresAt = Math.min(Date.now() + PAIRING_MS, c.linkUntil || Infinity);
        c.setStatus('pairing', { error: null });
        activity.record({ ownerId: c.ownerId, number: c.number, type: 'whatsapp.pairing', message: 'Code de liaison généré.' });
        setTimer(c, 'code', Math.max(5000, c.codeExpiresAt - Date.now()), () => { if (c.status === 'pairing') expireLink(c, 'Le code n’a pas été saisi à temps. Demandez un nouveau code.'); });
    } catch (e) {
        if (gen !== c.gen) return;
        const code = codeOf(e);
        const msg = code === 429 || /rate/i.test(safeMsg(e)) ? 'WhatsApp limite les demandes de code : patientez quelques minutes avant de réessayer.'
            : code === 400 || /bad-request/i.test(safeMsg(e)) ? 'WhatsApp a refusé la demande de code : vérifiez le numéro (indicatif pays compris, compte WhatsApp actif).'
                : `Demande de code refusée par WhatsApp : ${safeMsg(e)}${code ? ` (code ${code})` : ''}.`;
        await endLinkHard(c, msg);
    }
}

function endLink(c, message) {
    clearLink(c);
    c.linkUntil = 0;
    c.setStatus('pairing_expired', { error: message });
}
async function endLinkHard(c, message) {
    c.intentional = true;
    await dropSocket(c);
    c.intentional = false;
    clearLink(c);
    c.linkUntil = 0;
    c.setStatus('error', { error: message });
}
async function expireLink(c, message) {
    c.intentional = true;
    await dropSocket(c);
    c.intentional = false;
    endLink(c, message);
}

// Ouvre une session déjà liée (un seul démarrage à la fois par numéro).
async function open(c) {
    if (shuttingDown) return;
    if (c.starting) return c.starting;
    c.starting = (async () => {
        clearTimer(c, 'retry');
        c.intentional = false;
        storage.prepare(c.number);
        c.linked = storage.isLinked(c.number);
        if (!c.linked) { c.setStatus('unpaired', { error: null }); return; }
        const sock = await createSocket(c);
        if (!sock) return;
        c.setStatus('connecting');
        sock.connect().catch((e) => {
            // La politique a déjà décidé (reconnexion programmée ou arrêt) ; on ne fait que tracer.
            if (c.sock === sock && !['logged_out', 'replaced', 'error', 'reconnecting', 'online'].includes(c.status)) c.setStatus('reconnecting', { error: `Connexion impossible (${safeMsg(e)}).` });
        });
    })();
    try { await c.starting; } finally { c.starting = null; }
}
// Démarre une liaison (QR ou code) sur une session non liée, dans un dossier vierge.
async function link(c, method) {
    c.intentional = true;
    await dropSocket(c);
    c.intentional = false;
    storage.prepare(c.number);
    if (storage.isLinked(c.number)) return open(c); // copie chiffrée restaurée : la liaison existait déjà
    storage.removeSession(c.number, { keepBackup: true }); // identifiants non liés (tentative précédente) : jamais une session valide
    clearLink(c);
    c.method = method;
    c.linkUntil = Date.now() + LINK_WINDOW_MS;
    const sock = await createSocket(c);
    if (!sock) return;
    c.setStatus('connecting', { error: null });
    setTimer(c, 'window', LINK_WINDOW_MS, () => {
        if (['qr', 'pairing', 'connecting'].includes(c.status)) expireLink(c, method === 'qr' ? 'Le QR n’a pas été scanné à temps. Générez-en un nouveau.' : 'Le code n’a pas été saisi à temps. Demandez un nouveau code.');
    });
    sock.connect().catch(() => { /* issue gérée par la politique et les événements */ });
    // Attend le premier QR ou le code (ou une erreur) pour répondre à l'interface avec un état utile.
    const until = Date.now() + 20000;
    while (Date.now() < until && c.sock === sock && c.status === 'connecting') await sleep(150);
    if (c.status === 'error') throw httpErr(422, c.lastError || 'Liaison impossible.', 'link_failed');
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
function isLinked(number) { return storage.isLinked(number); }
function guard() { if (!processLockOk) throw httpErr(503, 'Un autre processus KEWA gère déjà les sessions WhatsApp sur ce serveur.', 'wa_locked'); }

// Reconnecte un numéro déjà lié.
async function connect(number, ownerId) {
    guard();
    await lib();
    const c = ensure(number, ownerId);
    if (!isLinked(c.number)) throw httpErr(409, 'Ce numéro n’est pas encore lié : générez un QR ou un code.', 'not_paired');
    if (c.status === 'online' && c.sock) return c.snapshot();
    c.authFailures = 0; c.attempts = 0;
    await open(c);
    return c.snapshot();
}
// Lie un numéro par QR ou par code. Une liaison en cours avec la même méthode est simplement renvoyée.
async function startLink(number, ownerId, method = 'qr', { fresh = false } = {}) {
    guard();
    await lib();
    if (!['qr', 'code'].includes(method)) throw httpErr(400, 'Méthode de liaison inconnue.', 'validation');
    const c = ensure(number, ownerId);
    if (isLinked(c.number)) {
        if (c.status === 'logged_out') throw httpErr(409, 'Cette liaison a été révoquée : utilisez « Relier à nouveau ».', 'logged_out');
        return connect(number, ownerId);
    }
    if (!fresh && c.method === method && c.sock && ((method === 'qr' && ['qr', 'connecting'].includes(c.status)) || (method === 'code' && c.status === 'pairing' && c.codeExpiresAt - Date.now() > 20000))) return c.snapshot();
    // Passage du QR au code sur la même connexion : WhatsApp accepte une demande de code tant que la connexion est prête.
    if (!fresh && method === 'code' && c.method === 'qr' && c.sock && c.status === 'qr') {
        c.method = 'code'; c.qr = null; c.codeRequested = true;
        await requestCode(c, c.sock, c.gen);
        if (c.status === 'error') throw httpErr(422, c.lastError, 'link_failed');
        return c.snapshot();
    }
    clearTimers(c);
    await link(c, method);
    return c.snapshot();
}
// Nouvelle liaison d'un numéro dont la liaison a été révoquée : action explicite de l'utilisateur.
async function relink(number, ownerId, method = 'qr') {
    guard();
    const c = ensure(number, ownerId);
    if (c.status === 'online' && c.sock) throw httpErr(409, 'Ce numéro est connecté : aucune nouvelle liaison n’est nécessaire.', 'already_linked');
    c.intentional = true;
    clearTimers(c);
    await dropSocket(c);
    clearLink(c);
    storage.removeSession(c.number, { keepBackup: false });
    c.linked = false;
    c.authFailures = 0; c.attempts = 0;
    c.intentional = false;
    return startLink(number, ownerId, method, { fresh: true });
}
async function stop(number) {
    const c = get(number);
    if (!c) return;
    c.intentional = true;
    clearTimers(c);
    clearLink(c);
    await dropSocket(c);
    c.setStatus(isLinked(c.number) ? 'stopped' : 'unpaired', { error: null });
}
// Retrait définitif du numéro (action utilisateur) : déliaison côté WhatsApp puis suppression de SES fichiers uniquement.
async function remove(number) {
    const c = get(number);
    if (c) {
        c.intentional = true;
        clearTimers(c);
        if (c.sock && c.status === 'online') { try { await Promise.race([c.sock.logout(), sleep(8000)]); } catch (e) { /* déjà délié */ } }
        await dropSocket(c);
        conns.delete(c.number);
    }
    storage.removeSession(cleanNum(number));
}

function onlineConn(number) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') throw httpErr(409, 'Ce numéro WhatsApp est hors ligne : reconnectez-le avant cette action.', 'offline');
    return c;
}
async function throttle(c) {
    const limit = W.sendsPerMinute || 25;
    for (let i = 0; i < 30; i++) {
        const now = Date.now();
        c.sent = c.sent.filter((t) => now - t < 60000);
        if (c.sent.length < limit) break;
        await sleep(1000);
    }
    c.sent.push(Date.now());
}
async function sendRaw(c, jid, content, options = {}) {
    await throttle(c);
    const id = B.generateMessageID();
    c.ownIds.set(id, 1);
    try {
        const msg = await c.sock.sendMessage(jid, content, { ...options, messageId: id });
        if (msg && msg.message) c.sentMsgs.set(id, msg.message);
        return { id, key: msg && msg.key };
    } catch (e) { throw waError(e, 'Envoi refusé par WhatsApp.'); }
}
// Envoi texte avec limitation par numéro. opts : { quoted: { id, sender } }.
async function send(number, jid, content, opts = {}) {
    const c = onlineConn(number);
    const body = { text: String(content.text || '') };
    if (content.mentions && content.mentions.length) body.mentions = content.mentions;
    const options = {};
    if (opts.quoted && opts.quoted.id) {
        options.quoted = { key: { remoteJid: jid, id: opts.quoted.id, fromMe: false, participant: jid.endsWith('@g.us') ? (opts.quoted.sender || undefined) : undefined }, message: { conversation: '' } };
    }
    return sendRaw(c, jid, body, options);
}
async function sendPoll(number, jid, { name, values, selectableCount = 1 }) {
    const c = onlineConn(number);
    return sendRaw(c, jid, { poll: { name: String(name).slice(0, 255), values: values.map((v) => String(v).slice(0, 100)), selectableCount } });
}
async function typing(number, jid, on = true) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') return;
    try { await c.sock.sendPresenceUpdate(on ? 'composing' : 'paused', jid); } catch (e) { /* facultatif */ }
}
function selfIds(number) {
    const c = get(number);
    const me = c && c.sock && c.sock.authState.creds.me;
    if (!me) return [];
    return [me.id, me.lid].filter(Boolean).map(bareJid);
}
const sameUser = (a, b) => !!a && !!b && jidUser(a) === jidUser(b);
const isSelf = (ids, jid) => ids.some((x) => sameUser(x, jid));
function participantView(p) {
    return {
        id: bareJid(p.id),
        phoneNumber: p.phoneNumber ? bareJid(p.phoneNumber) : (isPn(p.id) ? bareJid(p.id) : null),
        lid: p.lid ? bareJid(p.lid) : (isLid(p.id) ? bareJid(p.id) : null),
        admin: p.admin === 'admin' || p.admin === 'superadmin' || !!(p.isAdmin || p.isSuperAdmin),
        superAdmin: p.admin === 'superadmin' || !!p.isSuperAdmin
    };
}
async function rawMeta(c, jid, fresh = false) {
    const key = `raw:${jid}`;
    if (fresh) c.groupCache.delete(key);
    return c.groupCache.wrap(key, async () => {
        try { return await c.sock.groupMetadata(jid); } catch (e) { throw waError(e, 'Impossible de lire ce groupe.'); }
    });
}
function metaView(c, g) {
    const parts = (g.participants || []).map(participantView);
    const me = selfIds(c.number);
    const self = parts.find((p) => isSelf(me, p.id) || isSelf(me, p.phoneNumber) || isSelf(me, p.lid));
    return {
        id: g.id, subject: g.subject || 'Groupe', desc: g.desc || '', owner: g.ownerPn || g.owner || null, creation: g.creation || null,
        size: g.size || parts.length, announce: !!g.announce, restrict: !!g.restrict, memberAddMode: !!g.memberAddMode, joinApprovalMode: !!g.joinApprovalMode,
        ephemeralDuration: g.ephemeralDuration || 0, isCommunity: !!g.isCommunity, linkedParent: g.linkedParent || null,
        botAdmin: !!(self && self.admin), botSuperAdmin: !!(self && self.superAdmin), participants: parts
    };
}
async function groupMeta(number, jid, { fresh = false } = {}) {
    const c = get(number);
    if (!c || !c.sock || c.status !== 'online') return null;
    return metaView(c, await rawMeta(c, jid, fresh));
}
async function groups(number) {
    const c = onlineConn(number);
    return c.groupCache.wrap('__all', async () => {
        let all;
        try { all = await c.sock.groupFetchAllParticipating(); } catch (e) { throw waError(e, 'Impossible de lister les groupes.'); }
        return Object.values(all || {}).map((g) => {
            c.groupCache.set(`raw:${g.id}`, g);
            const v = metaView(c, g);
            return { id: v.id, subject: v.subject, size: v.size, botAdmin: v.botAdmin, announce: v.announce, restrict: v.restrict, isCommunity: v.isCommunity };
        }).sort((a, b) => a.subject.localeCompare(b.subject));
    }, 2 * 60000);
}
function recentMessages(number, groupJid) {
    const c = get(number);
    return c ? (c.recent.get(groupJid) || []).slice().reverse() : [];
}

// Statuts par participant renvoyés par WhatsApp pour add/remove/promote/demote.
const PART_STATUS = {
    200: 'ok', 401: 'refusé (non autorisé)', 403: 'refusé : ses réglages de confidentialité exigent une invitation', 404: 'numéro introuvable sur WhatsApp',
    408: 'a quitté le groupe récemment : WhatsApp bloque un ajout immédiat', 409: 'déjà dans cet état (déjà membre ou déjà administrateur)', 500: 'groupe plein ou erreur WhatsApp'
};
/**
 * Actions de groupe exécutées par le numéro lié. Chaque action vérifie d'abord que le numéro est en ligne et, si
 * WhatsApp l'exige, administrateur du groupe ; l'erreur réelle de WhatsApp est renvoyée sinon.
 */
async function groupAction(number, groupJid, action, p = {}) {
    const c = onlineConn(number);
    const sock = c.sock;
    const meta = metaView(c, await rawMeta(c, groupJid, true));
    const needsAdmin = !['leave', 'poll', 'send', 'info'].includes(action);
    if (needsAdmin && !meta.botAdmin) throw httpErr(403, `Le numéro +${c.number} n’est pas administrateur de « ${meta.subject} » : WhatsApp n’autorise cette action qu’aux administrateurs.`, 'not_admin');
    const done = (r) => { c.groupCache.delete(`raw:${groupJid}`); c.groupCache.delete('__all'); return r; };
    try {
        switch (action) {
            case 'add': case 'remove': case 'promote': case 'demote': {
                const jids = (p.participants || []).map(String).filter(Boolean).slice(0, 50);
                if (!jids.length) throw httpErr(400, 'Aucun membre indiqué.', 'validation');
                if (action !== 'add' && jids.some((j) => isSelf(selfIds(c.number), j))) throw httpErr(400, 'Action impossible sur le numéro KEWA lui-même.', 'validation');
                const owner = meta.participants.find((x) => x.superAdmin);
                if (['remove', 'demote'].includes(action) && owner && jids.some((j) => [owner.id, owner.phoneNumber, owner.lid].some((x) => sameUser(x, j)))) throw httpErr(403, 'WhatsApp n’autorise pas à retirer ou rétrograder le créateur du groupe.', 'owner_protected');
                const res = await sock.groupParticipantsUpdate(groupJid, jids, action);
                return done({ results: (res || []).map((r) => ({ jid: r.jid, status: String(r.status), ok: String(r.status) === '200', message: PART_STATUS[r.status] || `code ${r.status}` })) });
            }
            case 'announce': await sock.groupSettingUpdate(groupJid, p.on ? 'announcement' : 'not_announcement'); return done({ ok: true });
            case 'restrict': await sock.groupSettingUpdate(groupJid, p.on ? 'locked' : 'unlocked'); return done({ ok: true });
            case 'memberAddMode': await sock.groupMemberAddMode(groupJid, p.on ? 'all_member_add' : 'admin_add'); return done({ ok: true });
            case 'joinApproval': await sock.groupJoinApprovalMode(groupJid, p.on ? 'on' : 'off'); return done({ ok: true });
            case 'ephemeral': await sock.groupToggleEphemeral(groupJid, [0, 86400, 604800, 7776000].includes(Number(p.seconds)) ? Number(p.seconds) : 0); return done({ ok: true });
            case 'subject': await sock.groupUpdateSubject(groupJid, String(p.subject || '').slice(0, 100)); return done({ ok: true });
            case 'description': await sock.groupUpdateDescription(groupJid, p.description ? String(p.description).slice(0, 2048) : undefined); return done({ ok: true });
            case 'inviteCode': return { code: await sock.groupInviteCode(groupJid) };
            case 'revokeInvite': return done({ code: await sock.groupRevokeInvite(groupJid) });
            case 'requests': return { requests: (await sock.groupRequestParticipantsList(groupJid) || []).map((r) => ({ jid: r.jid, phoneNumber: r.phone_number || null, requestedAt: r.request_time ? Number(r.request_time) : null, method: r.request_method || null })) };
            case 'approve': case 'reject': {
                const jids = (p.participants || []).map(String).filter(Boolean).slice(0, 50);
                const res = await sock.groupRequestParticipantsUpdate(groupJid, jids, action);
                return done({ results: (res || []).map((r) => ({ jid: r.jid, status: String(r.status), ok: String(r.status) === '200', message: PART_STATUS[r.status] || `code ${r.status}` })) });
            }
            case 'delete': {
                const k = p.key || {};
                if (!k.id) throw httpErr(400, 'Message introuvable.', 'validation');
                const fromMe = !!k.fromMe || isSelf(selfIds(c.number), k.participant);
                await sock.sendMessage(groupJid, { delete: { remoteJid: groupJid, id: k.id, fromMe, participant: fromMe ? undefined : k.participant } });
                const list = c.recent.get(groupJid) || [];
                const hit = list.find((x) => x.id === k.id);
                if (hit) hit.deleted = true;
                return { ok: true };
            }
            case 'leave': await sock.groupLeave(groupJid); return done({ ok: true });
            default: throw httpErr(400, 'Action de groupe inconnue.', 'validation');
        }
    } catch (e) {
        if (e && e.status && e.code) throw e; // erreur KEWA déjà formulée
        throw waError(e);
    }
}
// Compatibilité : ancienne API de modération utilisée par le moteur d'agents.
async function moderate(number, action, groupJid, payload) {
    if (action === 'delete') return groupAction(number, groupJid, 'delete', { key: { id: payload.id, participant: payload.sender, fromMe: false } });
    if (action === 'remove') return groupAction(number, groupJid, 'remove', { participants: [payload] });
    throw new Error('action inconnue');
}

// Restauration au démarrage : uniquement les numéros connus en base dont la session locale est liée.
async function restoreAll() {
    const lock = storage.acquireProcessLock();
    if (!lock.ok) { processLockOk = false; log.error(`Sessions WhatsApp déjà utilisées par le processus ${lock.pid} : restauration annulée (évite les déconnexions mutuelles).`); return 0; }
    await lib();
    let rows = [];
    try { rows = (await db.run(db.from('connections').select('number,owner_id,status'), 'wa.restore')) || []; }
    catch (e) { log.error('Restauration des numéros impossible (Supabase) :', safeMsg(e)); return 0; }
    const linked = new Set(storage.listLinked());
    const legacyDirs = new Set(storage.legacySessions());
    const todo = rows.filter((r) => linked.has(r.number) && !['stopped', 'logged_out'].includes(r.status));
    for (const r of rows) {
        if (todo.includes(r)) continue;
        const c = ensure(r.number, r.owner_id);
        c.status = linked.has(r.number) ? (r.status === 'logged_out' ? 'logged_out' : r.status === 'stopped' ? 'stopped' : 'offline') : 'unpaired';
        if (!linked.has(r.number) && legacyDirs.has(r.number)) c.lastError = 'Le moteur WhatsApp a changé : reliez ce numéro une fois (QR ou code). L’ancienne session est conservée sur le serveur.';
    }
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
    if (todo.length) log.info(`WhatsApp (Baileys) : ${todo.length} numéro(s) en cours de reconnexion.`);
    // Copie chiffrée légère des identifiants (seulement s'ils ont changé).
    unrefTimer(setInterval(() => { for (const c of conns.values()) if (c.status === 'online') storage.backup(c.number).catch(() => {}); }, 6 * 3600000));
    return todo.length;
}

async function shutdown() {
    shuttingDown = true;
    await Promise.all([...conns.values()].map(async (c) => { clearTimers(c); c.intentional = true; await dropSocket(c); }));
    storage.releaseProcessLock();
}

// Abonnements : chaque fonction n'est enregistrée qu'une fois (Set), quel que soit le nombre d'appels.
function subscribe(event, fn) {
    if (!subscribers[event]) throw new Error(`événement inconnu : ${event}`);
    subscribers[event].add(fn);
    return () => subscribers[event].delete(fn);
}
function setHandlers(h) { legacy = { ...legacy, ...h }; }
function forOwner(ownerId) { return [...conns.values()].filter((c) => c.ownerId === String(ownerId)).map((c) => c.snapshot()); }
function summary() { const s = {}; for (const c of conns.values()) s[c.status] = (s[c.status] || 0) + 1; return s; }

module.exports = {
    connect, startLink, relink, stop, remove, status, isLinked, get, send, sendPoll, typing, groups, groupMeta, groupAction, moderate,
    recentMessages, selfIds, restoreAll, shutdown, setHandlers, subscribe, forOwner, summary,
    // Tests uniquement : injection d'un module Baileys simulé (aucun réseau).
    _internal: { normalize, waError, policy, setLib: (mod) => { B = mod; } }
};
