'use strict';

/**
 * Authentification KEWA par adresse e-mail (système d'origine conservé) :
 *  - chaque connexion, création de compte, récupération d'accès ou changement d'adresse est approuvée
 *    depuis la boîte de réception (Accepter / Refuser), l'appareil demandeur attend l'approbation ;
 *  - aucune session n'existe avant l'approbation, les jetons sont à usage unique et liés à l'appareil ;
 *  - ajouts : mot de passe facultatif (connexion directe), récupération par e-mail, 2FA TOTP facultative,
 *    liste et révocation des sessions.
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const settings = require('../../settings');
const db = require('../core/db');
const { log, httpErr, TTLCache, cleanLine, nowIso, unrefTimer, escapeLike } = require('../core/util');
const { EMAIL_RE } = require('../core/http');
const mailer = require('./mailer');
const kc = require('./crypto');
const roles = require('./roles');

const CFG = settings.auth.cfg;
const JWT_SECRET = settings.auth.jwtSecret;
const ownerCache = new TTLCache(30000, 3000);
const sessionCache = new TTLCache(60000, 5000);

// ---------- Comptes ----------
const normalizeEmail = (v) => { const e = String(v == null ? '' : v).trim().toLowerCase(); return e.length <= 254 && EMAIL_RE.test(e) ? e : null; };
const maskEmail = (e) => { const [l, d] = String(e).split('@'); return `${l.slice(0, 2)}${'•'.repeat(Math.max(1, Math.min(6, l.length - 2)))}@${d}`; };

async function getOwner(id, { fresh = false } = {}) {
    const key = String(id);
    if (!fresh) { const hit = ownerCache.get(key); if (hit !== undefined) return hit; }
    const row = await db.run(db.from('owners').select('*').eq('id', key).maybeSingle(), 'getOwner');
    ownerCache.set(key, row || null);
    return row || null;
}
async function findOwnerByEmail(email) {
    const rows = await db.run(db.from('owners').select('*').ilike('email', escapeLike(email)).limit(5), 'findOwnerByEmail');
    return (rows || []).find((o) => !o.disabled_at) || (rows || [])[0] || null;
}
async function updateOwner(id, patch) {
    const row = await db.run(db.from('owners').update({ ...patch, updated_at: nowIso() }).eq('id', String(id)).select().single(), 'updateOwner');
    ownerCache.set(String(id), row);
    return row;
}
const isConfiguredAdmin = (email) => ((settings.admin && settings.admin.emails) || []).map(normalizeEmail).includes(normalizeEmail(email));
async function createOwner({ email, name, lang }) {
    // Les adresses listées dans settings.admin.emails reçoivent le rôle administrateur dès la création du compte.
    const role = isConfiguredAdmin(email) ? 'admin' : 'user';
    // Identifiant fourni par le serveur : compatible avec owners.id TEXT (sans valeur par défaut) comme avec uuid.
    return db.run(db.from('owners').insert({ id: crypto.randomUUID(), email, name: cleanLine(name, 60) || null, lang: lang === 'en' ? 'en' : 'fr', role, email_verified_at: nowIso() }).select().single(), 'createOwner');
}
function publicOwner(o) {
    if (!o) return null;
    return {
        id: o.id, email: o.email || null, name: o.name || null, lang: o.lang || 'fr', role: roles.roleOf(o),
        permissions: roles.permissionsOf(o), hasPassword: !!o.password_hash, totpEnabled: !!o.totp_enabled,
        emailVerified: !!o.email_verified_at, createdAt: o.created_at, preferences: o.preferences || {}
    };
}

// ---------- Sessions ----------
function describeDevice(ua) {
    const s = String(ua || '');
    const browser = /Edg\//.test(s) ? 'Edge' : /OPR\/|Opera/.test(s) ? 'Opera' : /Firefox\//.test(s) ? 'Firefox' : /Chrome\//.test(s) ? 'Chrome' : /Safari\//.test(s) ? 'Safari' : null;
    const os = /Windows/.test(s) ? 'Windows' : /Android/.test(s) ? 'Android' : /iPhone|iPad|iOS/.test(s) ? 'iOS' : /Mac OS X|Macintosh/.test(s) ? 'macOS' : /Linux/.test(s) ? 'Linux' : null;
    return [browser, os].filter(Boolean).join(' · ') || 'Appareil inconnu';
}
const cleanIp = (ip) => String(ip || '').replace(/^::ffff:/, '').slice(0, 64);

async function issueSession(res, owner, { ip, ua, method }) {
    const jti = crypto.randomBytes(18).toString('base64url');
    const expiresAt = new Date(Date.now() + CFG.SESSION_MAX_AGE_MS).toISOString();
    await db.run(db.from('owner_sessions').insert({ id: jti, owner_id: owner.id, device: describeDevice(ua), ip: cleanIp(ip), method, expires_at: expiresAt }), 'issueSession');
    const token = jwt.sign({ sub: owner.id, jti, mfa: true }, JWT_SECRET, { expiresIn: CFG.SESSION_TTL });
    res.cookie(CFG.SESSION_COOKIE, token, { httpOnly: true, secure: settings.server.nodeEnv === 'production', sameSite: 'lax', maxAge: CFG.SESSION_MAX_AGE_MS, path: '/' });
    updateOwner(owner.id, { last_login_at: nowIso(), ...(owner.email_verified_at ? {} : { email_verified_at: nowIso() }) }).catch(() => {});
    return jti;
}
// Renouvellement glissant : une session utilisée est prolongée (nouveau jeton, même identifiant) au plus une fois
// par jour ; seule une session inutilisée pendant SESSION_MAX_AGE_MS expire.
async function renewSession(res, claims, owner) {
    if (!claims || !claims.jti || !claims.iat || Date.now() - claims.iat * 1000 < (CFG.SESSION_RENEW_MS || 86400000)) return false;
    const expiresAt = new Date(Date.now() + CFG.SESSION_MAX_AGE_MS).toISOString();
    try { await db.run(db.from('owner_sessions').update({ expires_at: expiresAt, last_seen_at: nowIso() }).eq('id', claims.jti).eq('owner_id', owner.id).is('revoked_at', null), 'renewSession'); }
    catch (e) { return false; } // Supabase indisponible : l'ancien jeton reste valable, nouvel essai à la requête suivante
    const s = sessionCache.get(claims.jti);
    if (s) s.expires_at = expiresAt;
    const token = jwt.sign({ sub: owner.id, jti: claims.jti, mfa: true }, JWT_SECRET, { expiresIn: CFG.SESSION_TTL });
    res.cookie(CFG.SESSION_COOKIE, token, { httpOnly: true, secure: settings.server.nodeEnv === 'production', sameSite: 'lax', maxAge: CFG.SESSION_MAX_AGE_MS, path: '/' });
    return true;
}
function clearSession(res) { res.clearCookie(CFG.SESSION_COOKIE, { path: '/' }); }
function readToken(req) {
    const token = (req.cookies && req.cookies[CFG.SESSION_COOKIE]) || '';
    if (!token) return null;
    try { return jwt.verify(token, JWT_SECRET); } catch (e) { return null; }
}
// Retourne le propriétaire si la session est valide ; tolère une indisponibilité passagère de Supabase.
async function resolveSession(claims) {
    if (!claims || !claims.sub || !claims.mfa) return null;
    let owner;
    try { owner = await getOwner(claims.sub); } catch (e) { if (e.net) { const c = ownerCache.map.get(String(claims.sub)); return c ? c.value : null; } throw e; }
    if (!owner || owner.disabled_at) return null;
    if (owner.session_epoch && claims.iat * 1000 < new Date(owner.session_epoch).getTime() - 1000) return null;
    if (claims.jti) {
        let s = sessionCache.get(claims.jti);
        if (s === undefined) {
            try { s = await db.run(db.from('owner_sessions').select('id,owner_id,revoked_at,expires_at,last_seen_at').eq('id', claims.jti).maybeSingle(), 'session'); }
            catch (e) { if (e.net) return owner; throw e; }
            sessionCache.set(claims.jti, s || null);
        }
        if (!s || s.revoked_at || String(s.owner_id) !== String(owner.id) || new Date(s.expires_at) < new Date()) return null;
        if (Date.now() - new Date(s.last_seen_at).getTime() > CFG.SESSION_TOUCH_MS) {
            s.last_seen_at = nowIso();
            db.from('owner_sessions').update({ last_seen_at: s.last_seen_at }).eq('id', claims.jti).then(() => {}, () => {});
        }
    }
    return owner;
}
async function listSessions(ownerId, currentJti) {
    const rows = await db.run(db.from('owner_sessions').select('id,device,ip,method,created_at,last_seen_at,expires_at')
        .eq('owner_id', ownerId).is('revoked_at', null).gt('expires_at', nowIso()).order('last_seen_at', { ascending: false }).limit(30), 'listSessions');
    return (rows || []).map((r) => ({ id: r.id, device: r.device, ip: r.ip, method: r.method, createdAt: r.created_at, lastSeenAt: r.last_seen_at, current: r.id === currentJti }));
}
async function revokeSession(ownerId, id) {
    await db.run(db.from('owner_sessions').update({ revoked_at: nowIso() }).eq('id', String(id)).eq('owner_id', ownerId), 'revokeSession');
    sessionCache.delete(String(id));
}
async function revokeAll(ownerId) {
    await updateOwner(ownerId, { session_epoch: nowIso() });
    await db.run(db.from('owner_sessions').update({ revoked_at: nowIso() }).eq('owner_id', ownerId).is('revoked_at', null), 'revokeAll');
    sessionCache.clear();
}

// ---------- Limitations (e-mails, échecs) ----------
const emailSends = new Map();
const createsByIp = new Map();
const failures = new Map(); // clé -> { n, until }
function checkMailQuota(email) {
    const now = Date.now();
    const hits = (emailSends.get(email) || []).filter((t) => now - t < 3600000);
    if (hits.length >= CFG.EMAIL_PER_HOUR) throw httpErr(429, 'Trop d’e-mails envoyés à cette adresse. Réessayez plus tard.', 'email_limit');
    const last = hits.length ? hits[hits.length - 1] : 0;
    if (now - last < CFG.EMAIL_COOLDOWN_MS) {
        const s = Math.max(1, Math.ceil((CFG.EMAIL_COOLDOWN_MS - (now - last)) / 1000));
        throw httpErr(429, `Un e-mail vient d’être envoyé. Réessayez dans ${s} s.`, 'email_cooldown', { retryAfter: s });
    }
}
const noteMail = (email) => { const h = emailSends.get(email) || []; h.push(Date.now()); emailSends.set(email, h); };
function assertNotLocked(key) {
    const f = failures.get(key);
    if (f && f.until > Date.now()) throw httpErr(429, `Trop d’échecs. Réessayez dans ${Math.ceil((f.until - Date.now()) / 60000)} min.`, 'locked');
}
function noteFailure(key) {
    const f = failures.get(key) || { n: 0, until: 0 };
    f.n++;
    if (f.n >= CFG.LOGIN_FAILS_BEFORE_LOCK) { f.until = Date.now() + CFG.LOCK_MS; f.n = 0; }
    failures.set(key, f);
}

// ---------- Demandes approuvées par e-mail ----------
const REQ_KEY = crypto.createHash('sha256').update(`${JWT_SECRET}:login-requests`).digest();
const hmac = (v) => crypto.createHmac('sha256', REQ_KEY).update(String(v)).digest('hex');
const eqHex = (a, b) => { const x = Buffer.from(String(a), 'hex'), y = Buffer.from(String(b), 'hex'); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
const newSecret = () => crypto.randomBytes(32).toString('base64url');
const requests = new Map();
const tokens = new Map();
const mfaTickets = new Map();
const resetGrants = new Map(); // ownerId -> expiration

const release = (r) => { if (r.tokenHash) { tokens.delete(r.tokenHash); r.tokenHash = null; } };
const finish = (r, status, reason) => { r.status = status; r.reason = reason || null; r.endedAt = Date.now(); release(r); };
const drop = (r) => { release(r); requests.delete(r.id); };
unrefTimer(setInterval(() => {
    const now = Date.now();
    for (const r of requests.values()) if ((r.endedAt && now - r.endedAt > 120000) || now > r.expiresAt + 60000) drop(r);
    for (const [k, v] of emailSends) { const keep = v.filter((t) => now - t < 3600000); if (keep.length) emailSends.set(k, keep); else emailSends.delete(k); }
    for (const [k, v] of createsByIp) { const keep = v.filter((t) => now - t < 86400000); if (keep.length) createsByIp.set(k, keep); else createsByIp.delete(k); }
    for (const [k, v] of failures) if (v.until < now && !v.n) failures.delete(k);
    for (const [k, t] of mfaTickets) if (t.exp < now) mfaTickets.delete(k);
    for (const [k, exp] of resetGrants) if (exp < now) resetGrants.delete(k);
}, 30000));

function baseUrl() {
    let b = String(settings.server.publicBaseUrl || '').trim().replace(/\/+$/, '');
    if (!b) return `http://localhost:${settings.server.port}`;
    if (!/^https?:\/\//i.test(b)) b = `https://${b}`;
    return b;
}
const decisionUrl = (token, action) => `${baseUrl()}/auth/approve?t=${encodeURIComponent(token)}&a=${action}`;

function buildMail(kind, r, links) {
    const mins = Math.round(CFG.REQUEST_TTL_MS / 60000);
    const when = new Intl.DateTimeFormat('fr-FR', { timeZone: settings.server.timezone, dateStyle: 'short', timeStyle: 'short' }).format(new Date());
    const device = [['Appareil', describeDevice(r.ua)], ['Adresse IP', cleanIp(r.ip) || '—'], ['Heure', when]];
    const pair = links ? [{ label: 'Accepter', url: links.accept, primary: true }, { label: 'Refuser', url: links.deny }] : [];
    const T = {
        login: { subject: 'Autoriser cette connexion à KEWA ?', title: 'Autoriser cette connexion ?', intro: 'Un appareil demande l’accès à votre espace KEWA. Appuyez sur Accepter pour le connecter, ou sur Refuser pour invalider la demande.', note: `Demande à usage unique, valable ${mins} minutes. Si vous n’êtes pas à l’origine de cette demande, appuyez sur Refuser : aucun accès ne sera accordé.` },
        create: { subject: 'Confirmer la création de votre espace KEWA', title: 'Créer votre espace KEWA ?', intro: 'Cette adresse e-mail a été utilisée pour créer un espace KEWA. Appuyez sur Accepter pour confirmer votre adresse, créer l’espace et connecter l’appareil demandeur.', note: `Demande à usage unique, valable ${mins} minutes. Si vous n’êtes pas à l’origine de cette demande, appuyez sur Refuser ou ignorez ce message.` },
        reset: { subject: 'Récupérer l’accès à votre espace KEWA', title: 'Récupérer votre accès ?', intro: 'Une demande de récupération d’accès a été faite pour votre espace KEWA. Appuyez sur Accepter pour connecter l’appareil demandeur et définir un nouveau mot de passe.', note: `Demande à usage unique, valable ${mins} minutes. Si vous n’êtes pas à l’origine de cette demande, appuyez sur Refuser : votre mot de passe actuel reste inchangé.` },
        change_current: { subject: 'Autoriser le changement d’adresse e-mail KEWA ?', title: 'Changer votre adresse e-mail ?', intro: 'Un changement de l’adresse e-mail de votre compte a été demandé depuis votre espace. Première validation : confirmez depuis votre adresse actuelle.', note: `La nouvelle adresse devra ensuite confirmer à son tour. Demande valable ${mins} minutes.` },
        change_new: { subject: 'Confirmer cette adresse pour votre compte KEWA', title: 'Confirmer cette adresse ?', intro: 'Cette adresse a été proposée comme adresse de connexion d’un compte KEWA. Appuyez sur Accepter pour la confirmer. Les autres appareils devront se reconnecter.', note: `Demande valable ${mins} minutes. Si vous ne connaissez pas KEWA, ignorez ce message.` },
        changed: { subject: 'L’adresse e-mail de votre compte KEWA a été modifiée', title: 'Adresse e-mail modifiée', intro: `L’adresse de connexion de votre compte KEWA est désormais ${r.newEmail}.`, note: 'Si vous n’êtes pas à l’origine de ce changement, contactez l’administration KEWA.' },
        unknown: { subject: 'Demande de connexion à KEWA', title: 'Aucun espace avec cette adresse', intro: 'Une demande d’accès a été faite avec cette adresse, mais aucun espace KEWA ne lui est associé. Pour en créer un, utilisez « Créer un compte » sur la page d’inscription.', note: 'Si vous n’êtes pas à l’origine de cette demande, ignorez ce message : aucun accès n’a été accordé.' }
    }[kind];
    const facts = kind === 'change_current' ? [['Nouvelle adresse', r.newEmail], ...device] : (kind === 'changed' || kind === 'unknown') ? [] : device;
    const { html, text } = mailer.layout({ title: T.title, intro: T.intro, facts, buttons: pair, note: T.note });
    return { subject: T.subject, html, text };
}
async function sendFor(r, kind, token, to) {
    const mail = buildMail(kind, r, token ? { accept: decisionUrl(token, 'accept'), deny: decisionUrl(token, 'deny') } : null);
    noteMail(to);
    try { await mailer.sendMail({ to, ...mail }); }
    catch (e) { log.warn('Envoi e-mail impossible :', e.message); throw httpErr(502, 'Impossible d’envoyer l’e-mail pour le moment. Réessayez.', 'mail_failed'); }
}
function newRequest(fields) {
    if (requests.size >= 5000) throw httpErr(503, 'Service occupé, réessayez.', 'busy');
    const now = Date.now();
    const secret = newSecret(), token = newSecret();
    const r = { id: crypto.randomBytes(16).toString('base64url'), status: 'pending', stage: 'current', reason: null,
        deviceHash: hmac(secret), tokenHash: hmac(token), createdAt: now, expiresAt: now + CFG.REQUEST_TTL_MS, endedAt: 0, ...fields };
    requests.set(r.id, r);
    tokens.set(r.tokenHash, r.id);
    return { r, secret, token };
}
const pendingOf = (match) => [...requests.values()].filter(match).sort((a, b) => a.createdAt - b.createdAt);

// Connexion / création / récupération : la réponse est identique que le compte existe ou non (pas d'énumération).
async function startEmailRequest({ email, purpose, name, ip, ua, registrationOpen }) {
    const addr = normalizeEmail(email);
    if (!addr) throw httpErr(400, 'Adresse e-mail invalide.', 'email_invalid');
    if (!mailer.configured()) throw httpErr(503, 'L’envoi d’e-mails n’est pas configuré sur ce serveur.', 'mail_unconfigured');
    const owner = await findOwnerByEmail(addr);
    if (purpose === 'create' && !owner && registrationOpen === false) throw httpErr(403, 'Les inscriptions sont momentanément fermées.', 'registration_closed');
    checkMailQuota(addr);
    const kind = purpose === 'reset' ? 'reset' : 'login';
    const open = pendingOf((x) => x.kind === kind && x.email === addr && x.status === 'pending');
    while (open.length >= CFG.MAX_PENDING_PER_EMAIL) finish(open.shift(), 'denied', 'superseded');
    const usable = !!(owner && !owner.disabled_at);
    const create = !owner && purpose === 'create' ? { name: cleanLine(name, 60) } : null;
    const { r, secret, token } = newRequest({ kind, email: addr, ownerId: owner ? owner.id : null, ip, ua, create });
    const withLinks = usable || !!create;
    if (!withLinks) release(r);
    try {
        if (withLinks) await sendFor(r, create ? 'create' : (kind === 'reset' ? 'reset' : 'login'), token, addr);
        else if (!owner) await sendFor(r, 'unknown', null, addr);
    } catch (e) { drop(r); throw e; }
    return { requestId: r.id, secret, expiresAt: r.expiresAt, email: maskEmail(addr), cooldownMs: CFG.EMAIL_COOLDOWN_MS, kind };
}

async function startEmailChange(ownerId, email, { ip, ua }) {
    const owner = await getOwner(ownerId, { fresh: true });
    if (!owner || owner.disabled_at) throw httpErr(401, 'Connexion requise.', 'auth_required');
    const next = normalizeEmail(email);
    if (!next) throw httpErr(400, 'Adresse e-mail invalide.', 'email_invalid');
    const current = normalizeEmail(owner.email);
    if (current === next) throw httpErr(409, 'C’est déjà l’adresse de ce compte.', 'email_same');
    const clash = await findOwnerByEmail(next);
    if (clash && String(clash.id) !== String(owner.id)) throw httpErr(409, 'Cette adresse est déjà utilisée par un autre compte.', 'email_taken');
    const target = current || next;
    checkMailQuota(target);
    for (const old of pendingOf((x) => x.kind === 'email_change' && String(x.ownerId) === String(owner.id) && x.status === 'pending')) finish(old, 'denied', 'superseded');
    const { r, secret, token } = newRequest({ kind: 'email_change', email: current, newEmail: next, ownerId: owner.id, ip, ua, create: null });
    r.stage = current ? 'current' : 'new';
    try { await sendFor(r, current ? 'change_current' : 'change_new', token, target); } catch (e) { drop(r); throw e; }
    return { requestId: r.id, secret, expiresAt: r.expiresAt, stage: r.stage, email: maskEmail(target), cooldownMs: CFG.EMAIL_COOLDOWN_MS };
}

// Décision depuis l'e-mail (jeton consommé au premier usage).
async function decide(token, action, { registrationOpen } = {}) {
    const th = hmac(token);
    const id = tokens.get(th);
    const r = id && requests.get(id);
    if (!r || r.tokenHash !== th || r.status !== 'pending') throw httpErr(410, 'Ce lien est invalide, expiré ou déjà utilisé.', 'request_invalid');
    if (Date.now() > r.expiresAt) { finish(r, 'expired'); throw httpErr(410, 'Ce lien a expiré.', 'request_invalid'); }
    release(r);
    const kind = r.kind;
    if (action !== 'accept') { finish(r, 'denied', 'refused'); return { result: 'denied', kind }; }
    r.status = 'working';
    const deny = (reason) => { finish(r, 'denied', reason); return { result: 'denied', kind, reason }; };
    try {
        if (kind === 'login' || kind === 'reset') {
            let owner = r.ownerId ? await getOwner(r.ownerId, { fresh: true }) : await findOwnerByEmail(r.email);
            if (owner && owner.disabled_at) return deny('disabled');
            if (!owner) {
                if (!r.create) return deny('unknown');
                if (registrationOpen === false) return deny('registration_closed');
                const now = Date.now();
                const hits = (createsByIp.get(r.ip) || []).filter((t) => now - t < 86400000);
                if (hits.length >= (CFG.CREATE_PER_IP_PER_DAY || 3)) return deny('create_limit');
                try { owner = await createOwner({ email: r.email, name: r.create.name, lang: 'fr' }); }
                catch (e) { if (!db.isDuplicate(e)) throw e; owner = await findOwnerByEmail(r.email); if (!owner) throw e; }
                hits.push(now); createsByIp.set(r.ip, hits);
                r.created = true;
            }
            r.ownerId = owner.id; r.status = 'approved'; r.endedAt = 0; r.expiresAt = Date.now() + CFG.APPROVED_GRACE_MS;
            return { result: 'approved', kind };
        }
        const owner = await getOwner(r.ownerId, { fresh: true });
        if (!owner || owner.disabled_at) return deny('changed');
        if (normalizeEmail(owner.email) !== (r.email || null)) return deny('changed');
        const clash = await findOwnerByEmail(r.newEmail);
        if (clash && String(clash.id) !== String(owner.id)) return deny('email_taken');
        if (r.stage === 'current') {
            const t2 = newSecret();
            r.tokenHash = hmac(t2); tokens.set(r.tokenHash, r.id);
            r.stage = 'new'; r.status = 'pending'; r.expiresAt = Date.now() + CFG.REQUEST_TTL_MS;
            try { await sendFor(r, 'change_new', t2, r.newEmail); } catch (e) { finish(r, 'denied', 'mail_failed'); throw e; }
            return { result: 'step', kind };
        }
        try { await updateOwner(owner.id, { email: r.newEmail, email_verified_at: nowIso(), session_epoch: nowIso() }); }
        catch (e) { if (db.isDuplicate(e)) return deny('email_taken'); throw e; }
        sessionCache.clear();
        r.status = 'approved'; r.endedAt = 0; r.expiresAt = Date.now() + CFG.APPROVED_GRACE_MS;
        if (r.email) sendFor(r, 'changed', null, r.email).catch(() => {});
        return { result: 'approved', kind };
    } catch (e) {
        if (r.status === 'working') finish(r, 'denied', 'error');
        throw e;
    }
}

function newMfaTicket(owner, method, extra = {}) {
    const ticket = crypto.randomBytes(24).toString('base64url');
    mfaTickets.set(ticket, { ownerId: owner.id, method, exp: Date.now() + 5 * 60000, tries: 0, ...extra });
    return ticket;
}

// Interrogée par l'appareil demandeur : la session n'est émise qu'ici, une seule fois.
async function poll(id, secret, res, { ip, ua }) {
    const r = requests.get(String(id || ''));
    if (!r || !eqHex(hmac(secret || ''), r.deviceHash)) return { status: 'unknown' };
    if (Date.now() > r.expiresAt && r.status !== 'consumed' && r.status !== 'denied') finish(r, 'expired');
    const base = { kind: r.kind, stage: r.stage, expiresAt: r.expiresAt };
    if (r.status === 'pending' || r.status === 'working') return { status: 'pending', ...base };
    if (r.status === 'denied') return { status: 'denied', reason: r.reason, ...base };
    if (r.status !== 'approved') return { status: 'expired', ...base };
    r.status = 'consumed';
    try {
        const owner = await getOwner(r.ownerId, { fresh: true });
        if (!owner || owner.disabled_at) { finish(r, 'denied', 'disabled'); return { status: 'denied', reason: 'disabled', ...base }; }
        r.endedAt = Date.now();
        if (r.kind === 'email_change') return { status: 'approved', ...base, email: r.newEmail };
        if (owner.totp_enabled) return { status: 'mfa_required', ticket: newMfaTicket(owner, r.kind === 'reset' ? 'reset' : 'email'), ...base };
        await issueSession(res, owner, { ip, ua, method: r.kind === 'reset' ? 'récupération e-mail' : 'e-mail' });
        if (r.kind === 'reset') resetGrants.set(String(owner.id), Date.now() + 15 * 60000);
        return { status: 'approved', ...base, created: !!r.created, reset: r.kind === 'reset' };
    } catch (e) { r.status = 'approved'; throw e; }
}
function cancel(id, secret) {
    const r = requests.get(String(id || ''));
    if (!r || !eqHex(hmac(secret || ''), r.deviceHash)) return false;
    if (r.status === 'pending' || r.status === 'working') finish(r, 'denied', 'cancelled');
    return true;
}

// ---------- Mot de passe (facultatif) ----------
async function passwordLogin({ email, password, ip, ua }, res) {
    const addr = normalizeEmail(email);
    if (!addr || !password) throw httpErr(400, 'Adresse e-mail et mot de passe requis.', 'validation');
    const key = `pw:${addr}`;
    assertNotLocked(key); assertNotLocked(`ip:${cleanIp(ip)}`);
    const owner = await findOwnerByEmail(addr);
    const ok = owner && !owner.disabled_at && owner.password_hash && await kc.verifyPassword(password, owner.password_hash);
    if (!ok) {
        noteFailure(key); noteFailure(`ip:${cleanIp(ip)}`);
        throw httpErr(401, owner && !owner.password_hash
            ? 'Aucun mot de passe n’est défini pour ce compte : utilisez la connexion par e-mail.'
            : 'Adresse e-mail ou mot de passe incorrect.', 'bad_credentials');
    }
    failures.delete(key);
    if (owner.totp_enabled) return { status: 'mfa_required', ticket: newMfaTicket(owner, 'password') };
    await issueSession(res, owner, { ip, ua, method: 'mot de passe' });
    return { status: 'approved' };
}
async function completeMfa({ ticket, code, ip, ua }, res) {
    const t = mfaTickets.get(String(ticket || ''));
    if (!t || t.exp < Date.now()) throw httpErr(410, 'Vérification expirée, recommencez la connexion.', 'mfa_expired');
    const owner = await getOwner(t.ownerId, { fresh: true });
    if (!owner || owner.disabled_at || !owner.totp_enabled) { mfaTickets.delete(ticket); throw httpErr(401, 'Connexion impossible.', 'auth_required'); }
    const secret = kc.unseal(owner.totp_secret);
    const step = secret ? kc.verifyTotp(secret, code, (owner.preferences && owner.preferences.totpLastStep) || -1) : -1;
    if (step < 0) {
        if (++t.tries >= 5) mfaTickets.delete(ticket);
        throw httpErr(401, 'Code de vérification incorrect.', 'mfa_invalid');
    }
    mfaTickets.delete(ticket);
    await updateOwner(owner.id, { preferences: { ...(owner.preferences || {}), totpLastStep: step } });
    await issueSession(res, owner, { ip, ua, method: `${t.method === 'password' ? 'mot de passe' : 'e-mail'} + 2FA` });
    if (t.method === 'reset') resetGrants.set(String(owner.id), Date.now() + 15 * 60000);
    return { status: 'approved', reset: t.method === 'reset' };
}
async function setPassword(ownerId, { current, password }) {
    const owner = await getOwner(ownerId, { fresh: true });
    const grant = resetGrants.get(String(ownerId));
    const hasGrant = grant && grant > Date.now();
    if (owner.password_hash && !hasGrant) {
        if (!current || !(await kc.verifyPassword(current, owner.password_hash))) throw httpErr(403, 'Mot de passe actuel incorrect.', 'bad_credentials');
    }
    const pw = String(password || '');
    if (pw.length < CFG.PASSWORD_MIN) throw httpErr(400, `Le mot de passe doit contenir au moins ${CFG.PASSWORD_MIN} caractères.`, 'validation');
    if (pw.length > 200) throw httpErr(400, 'Mot de passe trop long.', 'validation');
    if (/^(.)\1+$/.test(pw) || owner.email && pw.toLowerCase().includes(String(owner.email).split('@')[0].toLowerCase())) throw httpErr(400, 'Mot de passe trop facile à deviner.', 'validation');
    await updateOwner(ownerId, { password_hash: await kc.hashPassword(pw), password_updated_at: nowIso() });
    resetGrants.delete(String(ownerId));
}
async function removePassword(ownerId, current) {
    const owner = await getOwner(ownerId, { fresh: true });
    if (!owner.password_hash) return;
    if (!(await kc.verifyPassword(current || '', owner.password_hash))) throw httpErr(403, 'Mot de passe actuel incorrect.', 'bad_credentials');
    await updateOwner(ownerId, { password_hash: null, password_updated_at: nowIso() });
}
const hasResetGrant = (ownerId) => (resetGrants.get(String(ownerId)) || 0) > Date.now();

// ---------- 2FA TOTP (facultative) ----------
const totpPending = new Map(); // ownerId -> { secret, exp }
async function totpSetup(ownerId) {
    const owner = await getOwner(ownerId, { fresh: true });
    if (owner.totp_enabled) throw httpErr(409, 'La double authentification est déjà active.', 'totp_active');
    const secret = kc.newTotpSecret();
    totpPending.set(String(ownerId), { secret, exp: Date.now() + 10 * 60000 });
    return { secret, uri: kc.totpUri(secret, owner.email) };
}
async function totpEnable(ownerId, code) {
    const p = totpPending.get(String(ownerId));
    if (!p || p.exp < Date.now()) throw httpErr(410, 'Configuration expirée, recommencez.', 'totp_expired');
    const step = kc.verifyTotp(p.secret, code);
    if (step < 0) throw httpErr(400, 'Code incorrect. Vérifiez l’heure de votre téléphone.', 'mfa_invalid');
    const owner = await getOwner(ownerId, { fresh: true });
    await updateOwner(ownerId, { totp_secret: kc.seal(p.secret), totp_enabled: true, preferences: { ...(owner.preferences || {}), totpLastStep: step } });
    totpPending.delete(String(ownerId));
}
async function totpDisable(ownerId, code) {
    const owner = await getOwner(ownerId, { fresh: true });
    if (!owner.totp_enabled) return;
    const secret = kc.unseal(owner.totp_secret);
    if (!secret || kc.verifyTotp(secret, code) < 0) throw httpErr(400, 'Code incorrect.', 'mfa_invalid');
    await updateOwner(ownerId, { totp_secret: null, totp_enabled: false });
}

// Promotion des administrateurs déclarés dans settings.admin.emails.
async function syncAdmins() {
    const emails = ((settings.admin && settings.admin.emails) || []).map(normalizeEmail).filter(Boolean);
    for (const e of emails) {
        try {
            const o = await findOwnerByEmail(e);
            if (o && o.role !== 'admin') { await updateOwner(o.id, { role: 'admin' }); log.info(`Rôle administrateur attribué à ${maskEmail(e)}.`); }
        } catch (err) { log.warn('syncAdmins :', err.message); }
    }
}

module.exports = {
    normalizeEmail, maskEmail, getOwner, findOwnerByEmail, updateOwner, publicOwner, describeDevice,
    issueSession, renewSession, clearSession, readToken, resolveSession, listSessions, revokeSession, revokeAll,
    startEmailRequest, startEmailChange, decide, poll, cancel, passwordLogin, completeMfa,
    setPassword, removePassword, hasResetGrant, totpSetup, totpEnable, totpDisable, syncAdmins, ownerCache
};
