'use strict';

const crypto = require('crypto');

// ---- Journalisation légère (aucune dépendance) ----
const LEVELS = { trace: 10, debug: 20, info: 30, warn: 40, error: 50, fatal: 60, silent: 100 };
function makeLogger(level = 'info', bindings = {}) {
    const min = LEVELS[level] || 30;
    const tag = Object.values(bindings).join(' ');
    const out = (lvl) => (...args) => {
        if (LEVELS[lvl] < min) return;
        const fn = lvl === 'error' || lvl === 'fatal' ? console.error : lvl === 'warn' ? console.warn : console.log;
        fn(`[${new Date().toISOString()}] ${lvl.toUpperCase()}${tag ? ` ${tag}` : ''}`, ...args.map((a) => (a instanceof Error ? a.message : a)));
    };
    const logger = { level };
    for (const l of Object.keys(LEVELS)) if (l !== 'silent') logger[l] = out(l);
    logger.child = (b) => makeLogger(level, { ...bindings, ...b });
    return logger;
}
const log = makeLogger(process.env.KEWA_LOG_LEVEL || 'info', { app: 'kewa' });

// ---- Erreurs HTTP ----
class HttpError extends Error {
    constructor(status, message, code, extra) {
        super(message);
        this.status = status;
        this.code = code || null;
        if (extra) this.extra = extra;
    }
}
const httpErr = (status, message, code, extra) => new HttpError(status, message, code, extra);

// ---- Cache mémoire avec expiration et taille bornée ----
class TTLCache {
    constructor(ttlMs, max = 1000) { this.ttl = ttlMs; this.max = max; this.map = new Map(); }
    get(key) {
        const hit = this.map.get(key);
        if (!hit) return undefined;
        if (Date.now() > hit.exp) { this.map.delete(key); return undefined; }
        return hit.value;
    }
    set(key, value, ttlMs) {
        if (this.map.has(key)) this.map.delete(key);
        this.map.set(key, { value, exp: Date.now() + (ttlMs || this.ttl) });
        while (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
        return value;
    }
    delete(key) { this.map.delete(key); }
    clear() { this.map.clear(); }
    deletePrefix(prefix) { for (const k of this.map.keys()) if (String(k).startsWith(prefix)) this.map.delete(k); }
    async wrap(key, fn, ttlMs) {
        const v = this.get(key);
        if (v !== undefined) return v;
        const inflight = this.map.get(`__p:${key}`);
        if (inflight) return inflight.value;
        const p = Promise.resolve().then(fn);
        this.map.set(`__p:${key}`, { value: p, exp: Date.now() + 60000 });
        try { const r = await p; this.set(key, r, ttlMs); return r; } finally { this.map.delete(`__p:${key}`); }
    }
}

// ---- Verrou par clé (sérialise les opérations concurrentes) ----
function keyedLock() {
    const chains = new Map();
    return (key, fn) => {
        const prev = chains.get(key) || Promise.resolve();
        const run = prev.then(fn, fn);
        const tail = run.catch(() => {});
        chains.set(key, tail);
        tail.then(() => { if (chains.get(key) === tail) chains.delete(key); });
        return run;
    };
}

// ---- Texte ----
const cleanText = (v, max = 200) => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]+/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
const cleanLine = (v, max = 120) => cleanText(v, max * 2).replace(/[\r\n<>]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const cleanNum = (n) => String(n || '').replace(/[^0-9]/g, '');
const escapeLike = (v) => String(v).replace(/[\\%_]/g, '\\$&');
// Recherche plein texte sûre pour PostgREST (or/ilike) : lettres, chiffres, espaces et tirets uniquement.
const safeSearch = (v, max = 60) => String(v || '').normalize('NFC').replace(/[^\p{L}\p{N} _'-]/gu, ' ').replace(/[,()]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const slugify = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
// Forme de comparaison des noms (doublons) : sans accents, casse, ponctuation.
const nameKey = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const sha256 = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const randomId = (bytes = 16) => crypto.randomBytes(bytes).toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const unrefTimer = (t) => { if (t && t.unref) t.unref(); return t; };
const nowIso = () => new Date().toISOString();
const dayKey = (d = new Date(), tz = 'Africa/Libreville') => {
    try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d); }
    catch (e) { return d.toISOString().slice(0, 10); }
};
const isUuid = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(v || ''));
function pick(obj, keys) { const o = {}; for (const k of keys) if (obj && obj[k] !== undefined) o[k] = obj[k]; return o; }

// Extraction tolérante d'un objet JSON dans une réponse de modèle.
function parseJsonLoose(text) {
    if (text == null) return null;
    if (typeof text === 'object') return text;
    let s = String(text).trim();
    const fence = s.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence) s = fence[1].trim();
    try { return JSON.parse(s); } catch (e) { /* continue */ }
    const start = s.search(/[[{]/);
    if (start === -1) return null;
    const open = s[start], close = open === '{' ? '}' : ']';
    let depth = 0, inStr = false, escNext = false;
    for (let i = start; i < s.length; i++) {
        const c = s[i];
        if (inStr) { if (escNext) escNext = false; else if (c === '\\') escNext = true; else if (c === '"') inStr = false; continue; }
        if (c === '"') inStr = true;
        else if (c === open) depth++;
        else if (c === close && --depth === 0) { try { return JSON.parse(s.slice(start, i + 1)); } catch (e) { return null; } }
    }
    return null;
}

module.exports = {
    log, makeLogger, HttpError, httpErr, TTLCache, keyedLock,
    cleanText, cleanLine, esc, cleanNum, escapeLike, safeSearch, slugify, nameKey, sha256, randomId, sleep, unrefTimer,
    nowIso, dayKey, isUuid, pick, parseJsonLoose
};
