'use strict';

/**
 * Modération des groupes WhatsApp, pilotée uniquement depuis le tableau de bord (aucune commande tapée dans les groupes).
 *
 * Réglages indépendants par numéro et par groupe (table group_settings) ; règles automatiques appliquées à chaque message
 * de groupe reçu par le numéro : anti-lien (domaines autorisés / interdits, invitations), anti-spam (mots, mentions,
 * longueur, transferts), anti-flood (seuil et fenêtre), protection anti-arnaque (heuristiques), avertissements et
 * sanction automatique, messages d'accueil et de départ, protection des réglages du groupe.
 *
 * Chaque action vérifie : numéro en ligne, numéro administrateur du groupe quand WhatsApp l'exige ; sinon l'action est
 * journalisée « ignorée » avec la raison réelle, jamais présentée comme réussie. Historique : table moderation_log.
 */
const settings = require('../../settings');
const db = require('../core/db');
const bus = require('../core/bus');
const manager = require('../whatsapp/manager');
const { log, cleanText, cleanLine, TTLCache, unrefTimer, nowIso, httpErr } = require('../core/util');

const ACTIONS = ['delete_warn', 'delete', 'warn', 'remove', 'log'];
const DEFAULTS = {
    exemptAdmins: true,
    antiLink: { on: false, mode: 'block_all', allow: [], deny: [], blockInvites: true, action: 'delete_warn' },
    antiSpam: { on: false, words: [], maxMentions: 8, maxLength: 0, blockForwarded: false, action: 'delete_warn' },
    antiFlood: { on: false, max: 6, seconds: 10, action: 'delete_warn' },
    antiScam: { on: false, action: 'delete_warn' },
    warnings: { max: 3, sanction: 'remove', resetDays: 30, notify: true, text: '{membre}, avertissement {n}/{max} : {raison}.', removeText: '{membre} a été retiré du groupe après {n} avertissements ({raison}).' },
    welcome: { on: false, text: 'Bienvenue {membres} dans *{groupe}* ! Merci de lire les règles.', rules: [] },
    goodbye: { on: false, text: 'Au revoir {membre}.' },
    protect: { on: false, subject: true, description: true, settings: true, snapshot: null }
};
const REASONS = { antiLink: 'lien non autorisé', invite: 'lien d’invitation vers un autre groupe', antiSpam: 'spam', words: 'mot interdit', mentions: 'trop de mentions', length: 'message trop long', forwarded: 'message transféré', antiFlood: 'messages en rafale', antiScam: 'tentative d’arnaque probable' };

// ---------- Réglages : validation stricte et valeurs par défaut ----------
const bool = (v, d) => (typeof v === 'boolean' ? v : d);
const int = (v, d, min, max) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const act = (v, d) => (ACTIONS.includes(v) ? v : d);
const list = (v, max = 100, len = 80) => (Array.isArray(v) ? [...new Set(v.map((x) => cleanLine(x, len).toLowerCase()).filter(Boolean))].slice(0, max) : []);
const domain = (d) => String(d || '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#\s]/)[0].replace(/[^a-z0-9.-]/g, '');
const domains = (v) => [...new Set((Array.isArray(v) ? v : []).map(domain).filter((d) => /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d)))].slice(0, 100);
const tpl = (v, d, max = 700) => { const t = cleanText(v == null ? d : v, max); return t || d; };
function sanitize(input) {
    const s = input && typeof input === 'object' ? input : {};
    const g = (k) => (s[k] && typeof s[k] === 'object' ? s[k] : {});
    const D = DEFAULTS;
    return {
        exemptAdmins: bool(s.exemptAdmins, D.exemptAdmins),
        antiLink: { on: bool(g('antiLink').on, false), mode: g('antiLink').mode === 'deny_list' ? 'deny_list' : 'block_all', allow: domains(g('antiLink').allow), deny: domains(g('antiLink').deny), blockInvites: bool(g('antiLink').blockInvites, true), action: act(g('antiLink').action, D.antiLink.action) },
        antiSpam: { on: bool(g('antiSpam').on, false), words: list(g('antiSpam').words, 200, 60), maxMentions: int(g('antiSpam').maxMentions, 8, 0, 256), maxLength: int(g('antiSpam').maxLength, 0, 0, 65000), blockForwarded: bool(g('antiSpam').blockForwarded, false), action: act(g('antiSpam').action, D.antiSpam.action) },
        antiFlood: { on: bool(g('antiFlood').on, false), max: int(g('antiFlood').max, 6, 2, 60), seconds: int(g('antiFlood').seconds, 10, 3, 300), action: act(g('antiFlood').action, D.antiFlood.action) },
        antiScam: { on: bool(g('antiScam').on, false), action: act(g('antiScam').action, D.antiScam.action) },
        warnings: { max: int(g('warnings').max, 3, 0, 20), sanction: g('warnings').sanction === 'none' ? 'none' : 'remove', resetDays: int(g('warnings').resetDays, 30, 0, 365), notify: bool(g('warnings').notify, true), text: tpl(g('warnings').text, D.warnings.text, 400), removeText: tpl(g('warnings').removeText, D.warnings.removeText, 400) },
        welcome: { on: bool(g('welcome').on, false), text: tpl(g('welcome').text, D.welcome.text), rules: (Array.isArray(g('welcome').rules) ? g('welcome').rules : []).map((r) => cleanLine(r, 160)).filter(Boolean).slice(0, 20) },
        goodbye: { on: bool(g('goodbye').on, false), text: tpl(g('goodbye').text, D.goodbye.text, 400) },
        protect: { on: bool(g('protect').on, false), subject: bool(g('protect').subject, true), description: bool(g('protect').description, true), settings: bool(g('protect').settings, true), snapshot: g('protect').snapshot && typeof g('protect').snapshot === 'object' ? { subject: cleanLine(g('protect').snapshot.subject, 100) || null, desc: cleanText(g('protect').snapshot.desc, 2048), announce: !!g('protect').snapshot.announce, restrict: !!g('protect').snapshot.restrict } : null }
    };
}
const activeRules = (s) => ['antiLink', 'antiSpam', 'antiFlood', 'antiScam', 'welcome', 'goodbye', 'protect'].filter((k) => s[k] && s[k].on);

// ---------- Disponibilité des tables (migration 002) ----------
let ready = null;
async function checkReady() {
    const missing = [];
    for (const t of ['group_settings', 'group_warnings', 'moderation_log']) {
        const { error } = await db.from(t).select('*', { head: true }).limit(1);
        if (error && !db.isNetErr(error)) missing.push(t);
    }
    ready = !missing.length;
    if (!ready) log.warn(`Modération des groupes inactive : tables manquantes (${missing.join(', ')}). Exécutez migrations/002_baileys_moderation.sql dans Supabase.`);
    return ready;
}
function requireReady() {
    if (ready === false) throw httpErr(503, 'La modération nécessite la migration SQL 002 (migrations/002_baileys_moderation.sql) dans Supabase.', 'migration_required');
}

// ---------- Cache des réglages par numéro ----------
const cache = new TTLCache(60000, 500); // numéro -> Map(groupe -> ligne)
async function rowsFor(number) {
    return cache.wrap(number, async () => {
        const rows = await db.run(db.from('group_settings').select('*').eq('number', number), 'mod.rows').catch(() => []);
        return new Map((rows || []).map((r) => [r.group_jid, { ...r, settings: sanitize(r.settings) }]));
    });
}
async function rowFor(number, jid) { return (await rowsFor(number)).get(jid) || null; }
function invalidate(number) { cache.delete(number); }

async function saveSettings({ ownerId, number, jid, subject, enabled, settings: raw }) {
    requireReady();
    const clean = sanitize(raw);
    const row = { number, group_jid: jid, owner_id: String(ownerId), subject: subject ? cleanLine(subject, 100) : null, enabled: enabled !== false, settings: clean, updated_at: nowIso() };
    await db.run(db.from('group_settings').upsert(row, { onConflict: 'number,group_jid' }), 'mod.save');
    invalidate(number);
    return { ...row, settings: clean };
}

// ---------- Journal ----------
async function record(e) {
    const entry = {
        owner_id: String(e.ownerId), number: e.number, group_jid: e.jid, group_subject: e.subject ? cleanLine(e.subject, 100) : null,
        actor: e.actorId ? 'user' : 'auto', actor_id: e.actorId ? String(e.actorId) : null, action: e.action,
        target: e.target ? String(e.target).slice(0, 120) : null, target_name: e.targetName ? cleanLine(e.targetName, 80) : null,
        reason: e.reason ? cleanLine(e.reason, 200) : null, result: e.result || 'ok', error: e.error ? cleanLine(e.error, 300) : null,
        meta: e.meta || {}, created_at: nowIso()
    };
    bus.publish(entry.owner_id, 'moderation', entry);
    if (ready === false) return entry;
    try { await db.run(db.from('moderation_log').insert(entry), 'mod.log'); } catch (err) { log.warn('Journal de modération :', err.message); }
    return entry;
}

// ---------- Détection ----------
const URL_RE = /\b(?:https?:\/\/)?(?:www\.)?((?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,24}))(?::\d+)?(?:\/[^\s]*)?/gi;
const TLDS = new Set('com net org io me ga fr info xyz site online link app ly co tv gg to cc biz us uk ca de es it be ch pt nl ru cn in br africa store shop club top live pro dev page tech news blog vip win bet money cash click buzz icu cyou sbs cfd lat rest ml tk cf gq gl gd sh ws la am fm ai so st cm ci sn cd bj tg bf ne ml'.split(' '));
const SHORTENERS = new Set(['bit.ly', 'tinyurl.com', 'cutt.ly', 't.ly', 'rb.gy', 'shorturl.at', 'is.gd', 'goo.gl', 's.id', 'ow.ly', 'tiny.cc', 'shorte.st', 'adf.ly', 'bitly.com', 'rebrand.ly', 'v.gd', 'qr.ae', 'lnkd.in']);
function linksOf(text) {
    const out = [];
    for (const m of String(text || '').matchAll(URL_RE)) {
        const host = m[1].toLowerCase().replace(/^www\./, '');
        const tld = host.split('.').pop();
        if (!/^https?:\/\//i.test(m[0]) && !/^www\./i.test(m[0]) && !TLDS.has(tld)) continue; // « fin.de phrase » n'est pas un lien
        out.push({ host, url: m[0] });
    }
    return out;
}
const matchDomain = (host, d) => host === d || host.endsWith(`.${d}`);
const fold = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const SCAM_PATTERNS = [
    /\b(envoie|envoyez|renvoie|renvoyez|donne|donnez|partage|transf[eè]re)[^.\n]{0,40}\bcode\b/, // demande de code de vérification
    /\bcode (de|a) (verification|confirmation|6 chiffres|six chiffres)\b/,
    /\b(double[rz]?|tripler?|multiplie[rz]?) (ton|votre|vos|ton argent|votre argent|vos gains|son argent)/,
    /\b(gagne[rz]?|gains?) (de )?\d[\d\s.,]*\s?(€|eur|euros|fcfa|xaf|cfa|\$|usd|dollars)\b.{0,40}\b(par|chaque) (jour|semaine|heure)/,
    /\b(investissement|placement|trading|forex|crypto|bitcoin|usdt|airdrop)\b.{0,60}\b(garanti|sans risque|rentable|benefice|profit)/,
    /\b(compte|whatsapp)\b.{0,30}\b(sera|va etre) (suspendu|bloque|desactive|supprime)/,
    /\b(felicitations|bravo)\b.{0,60}\b(gagne|remporte|selectionne)\b.{0,60}\b(cliquez|clique|lien|reclamer|recuperer)/,
    /\b(western union|moneygram|carte cadeau|gift ?card|recharge|transfert mobile money)\b.{0,60}\b(envoie|envoyez|payer|payez|frais)/
];
function scamScore(text, links) {
    const t = fold(text);
    let score = 0;
    for (const re of SCAM_PATTERNS) if (re.test(t)) score += 2;
    if (links.some((l) => SHORTENERS.has(l.host))) score += 1;
    if (links.length && /\b(urgent|vite|maintenant|limite|dernier delai|offre speciale)\b/.test(t)) score += 1;
    return score;
}
const flood = new Map(); // numéro|groupe|membre -> horodatages
function floodHit(key, seconds) {
    const now = Date.now();
    const hits = (flood.get(key) || []).filter((x) => now - x < seconds * 1000);
    hits.push(now);
    flood.set(key, hits);
    if (flood.size > 30000) flood.clear();
    return hits.length;
}

// Évalue un message contre les règles actives ; renvoie la première infraction trouvée.
function evaluate(s, m, floodKey) {
    const text = m.text || '';
    const links = linksOf(text);
    if (s.antiScam.on && scamScore(text, links) >= 2) return { rule: 'antiScam', reason: REASONS.antiScam, action: s.antiScam.action };
    if (s.antiLink.on && links.length) {
        const invite = links.find((l) => l.host === 'chat.whatsapp.com');
        if (invite && s.antiLink.blockInvites && !s.antiLink.allow.includes('chat.whatsapp.com')) return { rule: 'antiLink', reason: REASONS.invite, action: s.antiLink.action };
        const others = links.filter((l) => l.host !== 'chat.whatsapp.com');
        const bad = s.antiLink.mode === 'deny_list'
            ? others.find((l) => s.antiLink.deny.some((d) => matchDomain(l.host, d)))
            : others.find((l) => !s.antiLink.allow.some((d) => matchDomain(l.host, d)) || s.antiLink.deny.some((d) => matchDomain(l.host, d)));
        if (bad) return { rule: 'antiLink', reason: `${REASONS.antiLink} (${bad.host})`, action: s.antiLink.action };
    }
    if (s.antiSpam.on) {
        const n = fold(text);
        const word = s.antiSpam.words.find((w) => w && new RegExp(`(^|[^\\p{L}\\p{N}])${fold(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^\\p{L}\\p{N}])`, 'u').test(n));
        if (word) return { rule: 'antiSpam', reason: REASONS.words, action: s.antiSpam.action };
        if (s.antiSpam.maxMentions > 0 && (m.mentioned || []).length > s.antiSpam.maxMentions) return { rule: 'antiSpam', reason: `${REASONS.mentions} (${m.mentioned.length})`, action: s.antiSpam.action };
        if (s.antiSpam.maxLength > 0 && text.length > s.antiSpam.maxLength) return { rule: 'antiSpam', reason: REASONS.length, action: s.antiSpam.action };
        if (s.antiSpam.blockForwarded && m.forwarded) return { rule: 'antiSpam', reason: REASONS.forwarded, action: s.antiSpam.action };
    }
    if (s.antiFlood.on && floodHit(floodKey, s.antiFlood.seconds) > s.antiFlood.max) {
        flood.set(floodKey, []);
        return { rule: 'antiFlood', reason: REASONS.antiFlood, action: s.antiFlood.action };
    }
    return null;
}

// ---------- Exécution ----------
const jidUser = (jid) => String(jid || '').split('@')[0].split(':')[0];
const fill = (t, vars) => String(t).replace(/\{(\w+)\}/g, (all, k) => (vars[k] !== undefined ? String(vars[k]) : all));
const memberKey = (m) => m.senderPhone || jidUser(m.sender);

async function addWarning(conn, row, meta, m, reason) {
    const member = memberKey(m);
    const s = row.settings;
    let prev = null;
    if (ready !== false) prev = await db.run(db.from('group_warnings').select('*').eq('number', conn.number).eq('group_jid', m.chat).eq('member', member).maybeSingle(), 'mod.warn.get').catch(() => null);
    const expired = prev && s.warnings.resetDays > 0 && prev.last_at && Date.now() - new Date(prev.last_at).getTime() > s.warnings.resetDays * 86400000;
    const count = (prev && !expired ? prev.count : 0) + 1;
    const reasons = [...((prev && !expired && prev.reasons) || []), { reason, at: nowIso() }].slice(-20);
    if (ready !== false) {
        await db.run(db.from('group_warnings').upsert({ owner_id: String(conn.ownerId), number: conn.number, group_jid: m.chat, member, member_jid: m.sender, member_name: m.pushName || null, count, reasons, last_at: nowIso(), updated_at: nowIso() }, { onConflict: 'number,group_jid,member' }), 'mod.warn.set').catch((e) => log.warn('Avertissement non enregistré :', e.message));
    }
    return count;
}
async function resetWarning(number, jid, member) {
    await db.run(db.from('group_warnings').update({ count: 0, reasons: [], updated_at: nowIso() }).eq('number', number).eq('group_jid', jid).eq('member', member), 'mod.warn.reset').catch(() => {});
}

async function enforce(conn, row, meta, m, v) {
    const base = { ownerId: conn.ownerId, number: conn.number, jid: m.chat, subject: meta.subject, target: m.senderPhone || m.sender, targetName: m.pushName, reason: v.reason, meta: { rule: v.rule, text: String(m.text || '').slice(0, 200) } };
    const s = row.settings;
    const notAdmin = `Le numéro +${conn.number} n’est pas administrateur de ce groupe : WhatsApp refuse cette action.`;
    const del = v.action === 'delete' || v.action === 'delete_warn';
    if (del) {
        if (!meta.botAdmin) await record({ ...base, action: 'delete_message', result: 'skipped', error: notAdmin });
        else {
            try { await manager.groupAction(conn.number, m.chat, 'delete', { key: m.key }); await record({ ...base, action: 'delete_message' }); }
            catch (e) { await record({ ...base, action: 'delete_message', result: 'failed', error: e.message }); }
        }
    }
    if (v.action === 'remove') return removeMember(conn, meta, m, base, notAdmin);
    if (v.action === 'log') return record({ ...base, action: 'detected' });
    if (v.action === 'warn' || v.action === 'delete_warn') {
        const count = await addWarning(conn, row, meta, m, v.reason);
        const max = s.warnings.max;
        await record({ ...base, action: 'warn', meta: { ...base.meta, count, max } });
        const sanction = max > 0 && count >= max && s.warnings.sanction === 'remove';
        const vars = { membre: `@${jidUser(m.sender)}`, n: count, max: max || '∞', raison: v.reason, groupe: meta.subject };
        if (sanction) {
            const ok = await removeMember(conn, meta, m, { ...base, reason: `${count} avertissements (${v.reason})` }, notAdmin);
            if (ok) {
                await resetWarning(conn.number, m.chat, memberKey(m));
                if (s.warnings.notify) await manager.send(conn.number, m.chat, { text: fill(s.warnings.removeText, vars), mentions: [m.sender] }).catch(() => {});
                return;
            }
        }
        if (s.warnings.notify) await manager.send(conn.number, m.chat, { text: fill(s.warnings.text, vars), mentions: [m.sender] }).catch((e) => record({ ...base, action: 'notify', result: 'failed', error: e.message }));
    }
}
async function removeMember(conn, meta, m, base, notAdmin) {
    if (!meta.botAdmin) { await record({ ...base, action: 'remove_member', result: 'skipped', error: notAdmin }); return false; }
    try {
        const r = await manager.groupAction(conn.number, m.chat, 'remove', { participants: [m.sender] });
        const res = (r.results || [])[0];
        if (res && !res.ok) { await record({ ...base, action: 'remove_member', result: 'failed', error: `WhatsApp : ${res.message}` }); return false; }
        await record({ ...base, action: 'remove_member' });
        return true;
    } catch (e) { await record({ ...base, action: 'remove_member', result: 'failed', error: e.message }); return false; }
}

// Importe la configuration d'un agent modérateur installé sur ce numéro (ancienne modération par agent).
let installations = null;
async function importFromAgent(conn, jid) {
    installations = installations || require('../agents/installations');
    const entries = (await installations.activeForNumber(conn.number).catch(() => [])).filter((e) => String(e.inst.owner_id) === String(conn.ownerId) && (e.inst.granted_permissions || []).includes('groups.moderate') && e.bp && e.bp.mode === 'observer');
    const e = entries.find((x) => !((x.inst.scope || {}).groups || []).length || x.inst.scope.groups.includes(jid));
    if (!e) return null;
    const cfg = e.inst.config || {};
    const max = Number(cfg.warnings_before_remove ?? 3);
    const s = sanitize({
        exemptAdmins: cfg.exempt_admins !== false,
        antiLink: { on: cfg.block_links !== false, mode: 'block_all', allow: cfg.allowed_domains || [], action: 'delete_warn' },
        antiSpam: { on: (cfg.banned_words || []).length > 0, words: cfg.banned_words || [], action: 'delete_warn' },
        antiFlood: { on: true, max: Number(cfg.flood_max) || 6, seconds: 10, action: 'delete_warn' },
        warnings: { max, sanction: max > 0 ? 'remove' : 'none' }
    });
    const meta = await manager.groupMeta(conn.number, jid).catch(() => null);
    const row = await saveSettings({ ownerId: conn.ownerId, number: conn.number, jid, subject: meta && meta.subject, enabled: true, settings: s }).catch(() => null);
    if (row) await record({ ownerId: conn.ownerId, number: conn.number, jid, subject: meta && meta.subject, action: 'settings_imported', reason: `Réglages repris de l’agent « ${cleanLine(e.inst.name || 'modérateur', 60)} »` });
    return row;
}
const imported = new TTLCache(30 * 60000, 2000);

// ---------- Abonnements WhatsApp ----------
async function onMessage(conn, m) {
    if (!m.group || m.fromMe || ready === false) return;
    let row = await rowFor(conn.number, m.chat);
    if (!row && !imported.get(`${conn.number}|${m.chat}`)) { imported.set(`${conn.number}|${m.chat}`, 1); row = await importFromAgent(conn, m.chat); }
    if (!row || !row.enabled) return;
    const s = row.settings;
    if (!['antiLink', 'antiSpam', 'antiFlood', 'antiScam'].some((k) => s[k].on)) return;
    const meta = await manager.groupMeta(conn.number, m.chat).catch(() => null);
    if (!meta) return;
    if (s.exemptAdmins) {
        const p = meta.participants.find((x) => [x.id, x.phoneNumber, x.lid].some((j) => j && (jidUser(j) === jidUser(m.sender) || (m.senderAlt && jidUser(j) === jidUser(m.senderAlt)))));
        if (p && p.admin) return;
    }
    const v = evaluate(s, m, `${conn.number}|${m.chat}|${memberKey(m)}`);
    if (v) await enforce(conn, row, meta, m, v);
}

async function onParticipants(conn, u) {
    if (ready === false) return;
    const row = await rowFor(conn.number, u.id);
    if (!row || !row.enabled) return;
    const s = row.settings;
    const meta = await manager.groupMeta(conn.number, u.id).catch(() => null);
    const subject = (meta && meta.subject) || row.subject || 'le groupe';
    const self = manager.selfIds(conn.number);
    const people = (u.participants || []).filter((p) => !self.some((x) => jidUser(x) === jidUser(p.id) || (p.phoneNumber && jidUser(x) === jidUser(p.phoneNumber)))).slice(0, 15);
    if (!people.length) return;
    const mentions = people.map((p) => p.id);
    const names = mentions.map((j) => `@${jidUser(j)}`).join(', ');
    if (u.action === 'add' && s.welcome.on) {
        const rules = s.welcome.rules.length ? `\n\n*Règles du groupe*\n${s.welcome.rules.map((r, i) => `${i + 1}. ${r}`).join('\n')}` : '';
        try {
            await manager.send(conn.number, u.id, { text: `${fill(s.welcome.text, { membres: names, membre: names, groupe: subject })}${rules}`, mentions });
            await record({ ownerId: conn.ownerId, number: conn.number, jid: u.id, subject, action: 'welcome', target: people.map((p) => p.phoneNumber || p.id).join(', ') });
        } catch (e) { await record({ ownerId: conn.ownerId, number: conn.number, jid: u.id, subject, action: 'welcome', result: 'failed', error: e.message }); }
    }
    if (u.action === 'remove' && s.goodbye.on) {
        try {
            await manager.send(conn.number, u.id, { text: fill(s.goodbye.text, { membre: names, membres: names, groupe: subject }), mentions });
            await record({ ownerId: conn.ownerId, number: conn.number, jid: u.id, subject, action: 'goodbye', target: people.map((p) => p.phoneNumber || p.id).join(', ') });
        } catch (e) { await record({ ownerId: conn.ownerId, number: conn.number, jid: u.id, subject, action: 'goodbye', result: 'failed', error: e.message }); }
    }
}

// Protection des réglages : toute modification faite hors de KEWA est annulée (si le numéro est administrateur).
async function onGroupUpdate(conn, g) {
    if (ready === false || !g || !g.id) return;
    const row = await rowFor(conn.number, g.id);
    if (!row || !row.enabled || !row.settings.protect.on || !row.settings.protect.snapshot) return;
    const self = manager.selfIds(conn.number);
    if (g.author && self.some((x) => jidUser(x) === jidUser(g.author) || (g.authorPn && jidUser(x) === jidUser(g.authorPn)))) return;
    const p = row.settings.protect;
    const snap = p.snapshot;
    const meta = await manager.groupMeta(conn.number, g.id, { fresh: true }).catch(() => null);
    if (!meta) return;
    const todo = [];
    if (p.subject && g.subject !== undefined && snap.subject && g.subject !== snap.subject) todo.push(['subject', { subject: snap.subject }, 'nom du groupe']);
    if (p.description && g.desc !== undefined && (g.desc || '') !== (snap.desc || '')) todo.push(['description', { description: snap.desc || '' }, 'description']);
    if (p.settings && g.announce !== undefined && !!g.announce !== snap.announce) todo.push(['announce', { on: snap.announce }, 'envoi réservé aux admins']);
    if (p.settings && g.restrict !== undefined && !!g.restrict !== snap.restrict) todo.push(['restrict', { on: snap.restrict }, 'modification des infos réservée aux admins']);
    for (const [action, params, label] of todo) {
        const base = { ownerId: conn.ownerId, number: conn.number, jid: g.id, subject: meta.subject, target: g.authorPn || g.author || null, reason: `Protection : ${label} modifié hors de KEWA` };
        if (!meta.botAdmin) { await record({ ...base, action: `restore_${action}`, result: 'skipped', error: `Le numéro +${conn.number} n’est pas administrateur : impossible de rétablir.` }); continue; }
        try { await manager.groupAction(conn.number, g.id, action, params); await record({ ...base, action: `restore_${action}` }); }
        catch (e) { await record({ ...base, action: `restore_${action}`, result: 'failed', error: e.message }); }
    }
}

// ---------- Purge de l'historique ----------
async function purge() {
    if (ready === false) return;
    const days = (settings.retention && settings.retention.moderationDays) || 90;
    await db.run(db.from('moderation_log').delete().lt('created_at', new Date(Date.now() - days * 86400000).toISOString()), 'mod.purge').catch(() => {});
}

let started = false;
async function start() {
    if (started) return; // abonnements enregistrés une seule fois
    started = true;
    await checkReady().catch(() => { ready = null; });
    manager.subscribe('message', (c, m) => onMessage(c, m).catch((e) => log.warn('Modération :', e.message)));
    manager.subscribe('participants', (c, u) => onParticipants(c, u).catch((e) => log.warn('Accueil/départ :', e.message)));
    manager.subscribe('groupUpdate', (c, g) => onGroupUpdate(c, g).catch((e) => log.warn('Protection du groupe :', e.message)));
    unrefTimer(setInterval(purge, 12 * 3600000));
}
// Utilisé par le moteur d'agents : un groupe dont l'accueil est géré ici ne reçoit pas un second message d'accueil.
async function welcomeManaged(number, jid) { const r = await rowFor(number, jid).catch(() => null); return !!(r && r.enabled && r.settings.welcome.on); }
// Utilisé par le moteur d'agents : la modération par agent est remplacée par la modération du tableau de bord.
const isReady = () => ready !== false;

module.exports = { DEFAULTS, ACTIONS, sanitize, activeRules, evaluate, linksOf, scamScore, saveSettings, rowsFor, rowFor, invalidate, record, resetWarning, start, welcomeManaged, isReady, requireReady, checkReady };
