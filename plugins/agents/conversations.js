'use strict';

/**
 * Conversations utiles : une ligne par (installation, discussion), avec une fenêtre glissante des derniers
 * messages et un résumé. Les mises à jour sont gardées en mémoire puis écrites par lots (upsert groupé),
 * jamais à chaque message. L'historique complet n'est pas conservé.
 */
const settings = require('../../settings');
const db = require('../core/db');
const { log, unrefTimer, nowIso, cleanText } = require('../core/util');

const KEEP = settings.retention.conversationMessagesKept || 14;
const MAX_MEM = 3000;
const mem = new Map(); // key -> state (ordre = LRU)
const dirty = new Set();
const loading = new Map();
const keyOf = (installationId, jid) => `${installationId}|${jid}`;

async function get(inst, jid, { contactName, isGroup } = {}) {
    const k = keyOf(inst.id, jid);
    let c = mem.get(k);
    if (c) { mem.delete(k); mem.set(k, c); }
    else {
        if (!loading.has(k)) loading.set(k, db.run(db.from('conversations').select('*').eq('installation_id', inst.id).eq('chat_jid', jid).maybeSingle(), 'conv.get').finally(() => loading.delete(k)));
        let row = null;
        try { row = await loading.get(k); } catch (e) { if (!e.net) throw e; }
        c = mem.get(k) || {
            owner_id: inst.owner_id, installation_id: inst.id, chat_jid: jid, contact_name: null, is_group: !!isGroup, summary: null,
            messages: [], message_count: 0, needs_human: false, paused_until: null, pending_since: null, last_at: nowIso(), notes: [],
            ...(row || {})
        };
        if (!Array.isArray(c.messages)) c.messages = [];
        mem.set(k, c);
        evict();
    }
    if (contactName && contactName !== c.contact_name) { c.contact_name = cleanText(contactName, 80); dirty.add(k); }
    return c;
}
function evict() {
    while (mem.size > MAX_MEM) {
        const [k] = mem.keys();
        if (dirty.has(k)) { flush().catch(() => {}); break; }
        mem.delete(k);
    }
}
function push(c, role, text) {
    c.messages.push({ r: role, t: cleanText(text, 1500), at: Date.now() });
    if (c.messages.length > KEEP) c.messages.splice(0, c.messages.length - KEEP);
    c.message_count = (c.message_count || 0) + 1;
    c.last_at = nowIso();
    dirty.add(keyOf(c.installation_id, c.chat_jid));
    schedule();
}
function patch(c, fields) { Object.assign(c, fields); dirty.add(keyOf(c.installation_id, c.chat_jid)); schedule(); }
const isPaused = (c) => !!(c.paused_until && new Date(c.paused_until).getTime() > Date.now());

let timer = null;
function schedule() { if (!timer) timer = unrefTimer(setTimeout(() => { timer = null; flush().catch(() => {}); }, 5000)); }
async function flush() {
    if (!dirty.size) return;
    const keys = [...dirty];
    dirty.clear();
    const rows = keys.map((k) => mem.get(k)).filter(Boolean).map((c) => ({
        owner_id: c.owner_id, installation_id: c.installation_id, chat_jid: c.chat_jid, contact_name: c.contact_name, is_group: c.is_group,
        summary: c.summary, messages: c.messages, message_count: c.message_count, needs_human: c.needs_human, paused_until: c.paused_until, pending_since: c.pending_since || null, last_at: c.last_at
    }));
    for (let i = 0; i < rows.length; i += 100) {
        const chunk = rows.slice(i, i + 100);
        const { error } = await db.from('conversations').upsert(chunk, { onConflict: 'installation_id,chat_jid' });
        if (error) {
            log.warn('Conversations non enregistrées :', error.message);
            if (db.isNetErr(error)) { for (const r of chunk) dirty.add(keyOf(r.installation_id, r.chat_jid)); schedule(); }
        }
    }
}
// Oubli en mémoire quand une installation est supprimée.
function forgetInstallation(installationId) { for (const k of [...mem.keys()]) if (k.startsWith(`${installationId}|`)) { mem.delete(k); dirty.delete(k); } }

// ---- Espace propriétaire ----
async function list(ownerId, { installationId, needsHuman, before, limit = 30 } = {}) {
    await flush().catch(() => {});
    let q = db.from('conversations').select('id,installation_id,chat_jid,contact_name,is_group,summary,message_count,needs_human,paused_until,pending_since,last_at,messages').eq('owner_id', ownerId).order('last_at', { ascending: false }).limit(Math.min(60, limit));
    if (installationId) q = q.eq('installation_id', installationId);
    if (needsHuman) q = q.eq('needs_human', true);
    if (before) q = q.lt('last_at', before);
    return (await db.run(q, 'conv.list')) || [];
}
async function ownerUpdate(ownerId, id, { needsHuman, pauseMinutes }) {
    const row = await db.run(db.from('conversations').select('*').eq('id', id).eq('owner_id', ownerId).maybeSingle(), 'conv.ownerGet');
    if (!row) return null;
    const c = await get({ id: row.installation_id, owner_id: ownerId }, row.chat_jid);
    const fields = {};
    if (needsHuman !== undefined) fields.needs_human = !!needsHuman;
    if (pauseMinutes !== undefined) fields.paused_until = pauseMinutes > 0 ? new Date(Date.now() + pauseMinutes * 60000).toISOString() : null;
    patch(c, fields);
    await flush();
    return { ...row, ...fields };
}

module.exports = { get, push, patch, isPaused, flush, list, ownerUpdate, forgetInstallation };
