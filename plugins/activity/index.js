'use strict';

/**
 * Activité et statistiques.
 * - activity_events : seulement les événements importants (connexion, commande, relais humain, erreur…), insérés par lots ;
 * - daily_stats : compteurs agrégés par jour et par installation, cumulés en mémoire puis incrémentés en base
 *   par un seul appel RPC groupé (aucune écriture par message) ;
 * - purge périodique selon settings.retention.
 */
const express = require('express');
const settings = require('../../settings');
const db = require('../core/db');
const { log, dayKey, unrefTimer, nowIso, httpErr } = require('../core/util');
const { wrap, validate } = require('../core/http');
const bus = require('../core/bus');

const TZ = settings.server.timezone;
const events = db.batcher({ table: 'activity_events', flushMs: 8000, max: 100 });

function record(ev) {
    const row = {
        owner_id: ev.ownerId || null, installation_id: ev.installationId || null, number: ev.number || null,
        type: ev.type, level: ev.level || 'info', message: String(ev.message || '').slice(0, 500), meta: ev.meta || {}, created_at: nowIso()
    };
    events.push(row);
    if (ev.ownerId) bus.publish(ev.ownerId, 'activity', { type: row.type, level: row.level, message: row.message, installationId: row.installation_id, number: row.number, at: row.created_at });
}

// ---- Compteurs ----
const counters = new Map(); // `${installationId}|${day}` -> ligne
const contactsSeen = new Map(); // `${installationId}|${day}` -> Set(contacts)
function bump(ownerId, installationId, field, n = 1) {
    if (!ownerId || !installationId) return;
    const day = dayKey(new Date(), TZ);
    const k = `${installationId}|${day}`;
    let row = counters.get(k);
    if (!row) { row = { owner_id: ownerId, installation_id: installationId, day, messages_in: 0, messages_out: 0, ai_calls: 0, tokens: 0, tool_calls: 0, errors: 0, contacts: 0 }; counters.set(k, row); }
    row[field] = (row[field] || 0) + n;
}
function seeContact(ownerId, installationId, contact) {
    const day = dayKey(new Date(), TZ);
    const k = `${installationId}|${day}`;
    let s = contactsSeen.get(k);
    if (!s) { s = new Set(); contactsSeen.set(k, s); for (const key of contactsSeen.keys()) if (!key.endsWith(day)) contactsSeen.delete(key); }
    if (s.has(contact)) return;
    s.add(contact);
    bump(ownerId, installationId, 'contacts');
}
async function flushCounters() {
    if (!counters.size) return;
    const rows = [...counters.values()];
    counters.clear();
    try {
        const { error } = await db.supabase().rpc('kewa_bump_stats', { rows });
        if (error) throw error;
    } catch (e) {
        log.warn('Statistiques reportées :', e.message || e);
        if (db.isNetErr(e)) for (const r of rows) { const k = `${r.installation_id}|${r.day}`; const cur = counters.get(k); if (!cur) counters.set(k, r); else for (const f of ['messages_in', 'messages_out', 'ai_calls', 'tokens', 'tool_calls', 'errors', 'contacts']) cur[f] += r[f]; }
    }
}
unrefTimer(setInterval(() => { flushCounters().catch(() => {}); }, 60000));

// ---- Purge (une requête par table, toutes les 6 h) ----
async function cleanup() {
    const R = settings.retention;
    const before = (days) => new Date(Date.now() - days * 86400000).toISOString();
    const jobs = [
        db.from('activity_events').delete().lt('created_at', before(R.activityDays)),
        db.from('conversations').delete().lt('last_at', before(R.conversationIdleDays)),
        db.from('agent_records').delete().in('status', ['done', 'cancelled', 'closed', 'lost', 'failed']).lt('updated_at', before(R.recordsClosedDays)),
        db.from('owner_sessions').delete().lt('expires_at', nowIso()),
        db.from('daily_stats').delete().lt('day', before(400).slice(0, 10)),
        db.from('audit_log').delete().lt('created_at', before(365))
    ];
    const res = await Promise.allSettled(jobs.map((q) => q.then((r) => { if (r.error) throw r.error; })));
    const failed = res.filter((r) => r.status === 'rejected').length;
    if (failed) log.warn(`Nettoyage : ${failed} opération(s) reportée(s).`);
}
let cleanupTimer = null;
function startCleanup() {
    if (cleanupTimer) return;
    cleanupTimer = unrefTimer(setInterval(() => cleanup().catch(() => {}), settings.retention.cleanupIntervalMs || 6 * 3600000));
    unrefTimer(setTimeout(() => cleanup().catch(() => {}), 5 * 60000));
}

// ---- Lecture (tableau de bord, historique) ----
async function stats(ownerId, days = 14, installationId = null) {
    const since = dayKey(new Date(Date.now() - (days - 1) * 86400000), TZ);
    let q = db.from('daily_stats').select('installation_id,day,messages_in,messages_out,ai_calls,tokens,tool_calls,errors,contacts').eq('owner_id', ownerId).gte('day', since).order('day', { ascending: true }).limit(days * 40);
    if (installationId) q = q.eq('installation_id', installationId);
    const rows = (await db.run(q, 'stats')) || [];
    // Ajoute les compteurs pas encore écrits (données du jour en mémoire).
    for (const r of counters.values()) if (String(r.owner_id) === String(ownerId) && (!installationId || r.installation_id === installationId)) rows.push({ ...r });
    const byDay = new Map();
    for (const r of rows) {
        const d = byDay.get(r.day) || { day: r.day, messages_in: 0, messages_out: 0, ai_calls: 0, tokens: 0, tool_calls: 0, errors: 0, contacts: 0 };
        for (const f of ['messages_in', 'messages_out', 'ai_calls', 'tokens', 'tool_calls', 'errors', 'contacts']) d[f] += r[f] || 0;
        byDay.set(r.day, d);
    }
    const series = [];
    for (let i = days - 1; i >= 0; i--) { const d = dayKey(new Date(Date.now() - i * 86400000), TZ); series.push(byDay.get(d) || { day: d, messages_in: 0, messages_out: 0, ai_calls: 0, tokens: 0, tool_calls: 0, errors: 0, contacts: 0 }); }
    const totals = series.reduce((a, d) => { for (const f of Object.keys(a)) a[f] += d[f]; return a; }, { messages_in: 0, messages_out: 0, ai_calls: 0, tokens: 0, tool_calls: 0, errors: 0, contacts: 0 });
    const perInstallation = {};
    for (const r of rows) { const p = perInstallation[r.installation_id] || (perInstallation[r.installation_id] = { messages_in: 0, messages_out: 0, contacts: 0, errors: 0 }); p.messages_in += r.messages_in || 0; p.messages_out += r.messages_out || 0; p.contacts += r.contacts || 0; p.errors += r.errors || 0; }
    return { days, series, totals, perInstallation };
}
async function list(ownerId, { before, type, installationId, limit = 40 } = {}) {
    let q = db.from('activity_events').select('id,installation_id,number,type,level,message,meta,created_at').eq('owner_id', ownerId).order('id', { ascending: false }).limit(Math.min(100, limit));
    if (before) q = q.lt('id', before);
    if (type) q = q.like('type', `${type}%`);
    if (installationId) q = q.eq('installation_id', installationId);
    return (await db.run(q, 'activity.list')) || [];
}

function routes() {
    const r = express.Router();
    r.get('/', wrap(async (req, res) => {
        const b = validate(req.query, { before: { type: 'int', min: 1 }, type: { type: 'string', max: 40, pattern: /^[a-z_.]+$/ }, installation: { type: 'uuid' }, limit: { type: 'int', min: 1, max: 100 } }, { partial: true });
        const items = await list(req.user.id, { before: b.before, type: b.type, installationId: b.installation, limit: b.limit || 40 });
        res.send({ items, next: items.length ? items[items.length - 1].id : null });
    }));
    r.get('/stats', wrap(async (req, res) => {
        const b = validate(req.query, { days: { type: 'int', min: 1, max: 90 }, installation: { type: 'uuid' } }, { partial: true });
        res.send(await stats(req.user.id, b.days || 14, b.installation || null));
    }));
    return r;
}

module.exports = { record, bump, seeContact, flush: async () => { await events.flush(); await flushCounters(); }, startCleanup, stats, list, routes, cleanup, _httpErr: httpErr };
