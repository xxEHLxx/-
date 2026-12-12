'use strict';

// Données produites par les agents (commandes, réservations, demandes, prospects, notes, relances), cloisonnées par installation.
const db = require('../core/db');
const { httpErr, nowIso, cleanLine } = require('../core/util');

const TYPES = ['order', 'booking', 'ticket', 'lead', 'note', 'followup'];
const STATUSES = {
    order: ['open', 'confirmed', 'preparing', 'shipped', 'done', 'cancelled'],
    booking: ['pending', 'confirmed', 'done', 'cancelled'],
    ticket: ['open', 'in_progress', 'waiting', 'closed'],
    lead: ['new', 'qualified', 'won', 'lost'],
    note: ['open'],
    followup: ['open', 'done', 'cancelled', 'failed']
};

async function create(inst, { type, status, contact, contactName, title, data, dueAt }) {
    return db.run(db.from('agent_records').insert({
        owner_id: inst.owner_id, installation_id: inst.id, type, status: status || STATUSES[type][0],
        contact: contact || null, contact_name: contactName ? cleanLine(contactName, 80) : null, title: title ? cleanLine(title, 160) : null,
        data: data || {}, due_at: dueAt || null
    }).select().single(), 'records.create');
}
// Lecture limitée aux enregistrements du contact courant (outil de suivi côté client).
async function forContact(installationId, contact, type, limit = 5) {
    return (await db.run(db.from('agent_records').select('id,type,status,title,data,created_at,due_at').eq('installation_id', installationId).eq('contact', contact).eq('type', type).order('created_at', { ascending: false }).limit(limit), 'records.contact')) || [];
}
async function inSlot(installationId, startIso, endIso) {
    return (await db.run(db.from('agent_records').select('id,data,status,due_at').eq('installation_id', installationId).eq('type', 'booking').in('status', ['pending', 'confirmed']).gte('due_at', startIso).lt('due_at', endIso).limit(1000), 'records.slot')) || [];
}
async function setStatusForContact(installationId, contact, id, type, status) {
    const row = await db.run(db.from('agent_records').update({ status, updated_at: nowIso() }).eq('id', id).eq('installation_id', installationId).eq('contact', contact).eq('type', type).select().maybeSingle(), 'records.contactStatus');
    return row;
}

// ---- Espace propriétaire ----
async function list(ownerId, { installationId, type, status, before, limit = 30 } = {}) {
    let q = db.from('agent_records').select('*').eq('owner_id', ownerId).order('created_at', { ascending: false }).limit(Math.min(100, limit));
    if (installationId) q = q.eq('installation_id', installationId);
    if (type) q = q.eq('type', type);
    if (status) q = q.eq('status', status);
    if (before) q = q.lt('created_at', before);
    return (await db.run(q, 'records.list')) || [];
}
async function update(ownerId, id, { status, note }) {
    const cur = await db.run(db.from('agent_records').select('*').eq('id', id).eq('owner_id', ownerId).maybeSingle(), 'records.get');
    if (!cur) throw httpErr(404, 'Élément introuvable.', 'not_found');
    const patch = { updated_at: nowIso() };
    if (status) {
        if (!(STATUSES[cur.type] || []).includes(status)) throw httpErr(400, 'Statut invalide pour ce type.', 'validation');
        patch.status = status;
    }
    if (note !== undefined) patch.data = { ...(cur.data || {}), owner_note: cleanLine(note, 500) };
    return db.run(db.from('agent_records').update(patch).eq('id', id).eq('owner_id', ownerId).select().single(), 'records.update');
}
async function counts(ownerId) {
    const rows = await db.run(db.from('agent_records').select('type,status').eq('owner_id', ownerId).in('status', ['open', 'pending', 'new', 'in_progress', 'confirmed', 'waiting']).limit(5000), 'records.counts');
    const out = {};
    for (const r of rows || []) out[r.type] = (out[r.type] || 0) + 1;
    return out;
}
async function dueFollowups(untilIso, limit = 200) {
    return (await db.run(db.from('agent_records').select('*').eq('type', 'followup').eq('status', 'open').lte('due_at', untilIso).order('due_at', { ascending: true }).limit(limit), 'records.due')) || [];
}
async function markFollowup(row, status, info) {
    const data = info ? { ...(row.data || {}), result: cleanLine(info, 200) } : row.data;
    await db.run(db.from('agent_records').update({ status, data, updated_at: nowIso() }).eq('id', row.id), 'records.followup');
}

module.exports = { TYPES, STATUSES, create, forContact, inSlot, setStatusForContact, list, update, counts, dueFollowups, markFollowup };
