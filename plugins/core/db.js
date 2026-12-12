'use strict';

const { createClient } = require('@supabase/supabase-js');
const settings = require('../../settings');
const { log, httpErr, unrefTimer } = require('./util');

const SB = settings.supabase || {};
let client = null;
function supabase() {
    if (client) return client;
    if (!SB.url || !SB.serviceKey) throw new Error('Supabase non configuré : renseignez supabase.url et supabase.serviceKey dans settings.js.');
    client = createClient(SB.url, SB.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
        global: { headers: { 'x-application-name': 'kewa' } }
    });
    return client;
}
// Remplacement possible (tests locaux uniquement).
function setClient(c) { client = c; }

const from = (table) => supabase().from(table);

function isNetErr(err) {
    if (!err) return false;
    if (err.code && /^[0-9A-Z]{5}$/.test(String(err.code))) return false; // erreur SQL : le service répond
    return /fetch failed|network|timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|socket|50[234]|bad gateway|unavailable/i.test(String(err.message || err));
}

// Exécute une requête Supabase et lève une erreur exploitable.
async function run(query, label) {
    const { data, error, count } = await query;
    if (error) {
        const e = new Error(`${label || 'supabase'}: ${error.message}`);
        e.dbCode = error.code;
        e.net = isNetErr(error);
        if (error.code === '23505') { e.status = 409; e.code = 'duplicate'; }
        throw e;
    }
    return count !== undefined && count !== null ? { data, count } : data;
}
const isDuplicate = (e) => !!e && (e.dbCode === '23505' || e.code === 'duplicate');

// File d'écritures groupées : insertions par lots, upserts fusionnés par clé. Aucun appel par événement.
function batcher({ table, mode = 'insert', onConflict, flushMs = 10000, max = 100, merge }) {
    let rows = mode === 'upsert' ? new Map() : [];
    let timer = null, running = null;
    const size = () => (mode === 'upsert' ? rows.size : rows.length);
    async function flush() {
        if (timer) { clearTimeout(timer); timer = null; }
        if (running) await running;
        if (!size()) return;
        const batch = mode === 'upsert' ? [...rows.entries()] : rows;
        rows = mode === 'upsert' ? new Map() : [];
        running = (async () => {
            for (let i = 0; i < batch.length; i += max) {
                const chunk = batch.slice(i, i + max);
                try {
                    const q = mode === 'upsert' ? from(table).upsert(chunk.map((e) => e[1]), { onConflict }) : from(table).insert(chunk);
                    const { error } = await q;
                    if (error) throw error;
                } catch (e) {
                    log.warn(`Écriture groupée ${table} reportée :`, e.message || e);
                    if (isNetErr(e)) { // réessai plus tard, sans dépasser une taille raisonnable
                        if (mode === 'upsert') for (const [k, r] of chunk) { if (!rows.has(k)) rows.set(k, r); }
                        else if (rows.length < 2000) rows.push(...chunk);
                        schedule(30000);
                    }
                }
            }
        })();
        try { await running; } finally { running = null; }
    }
    function schedule(ms) { if (!timer) timer = unrefTimer(setTimeout(() => { timer = null; flush().catch(() => {}); }, ms || flushMs)); }
    return {
        push(row, key) {
            if (mode === 'upsert') {
                const prev = rows.get(key);
                rows.set(key, prev && merge ? merge(prev, row) : row);
            } else rows.push(row);
            if (size() >= max) flush().catch(() => {}); else schedule();
        },
        flush,
        get pending() { return size(); }
    };
}

// Vérification au démarrage : tables attendues présentes (une requête légère par table).
const REQUIRED_TABLES = ['owners', 'connections', 'owner_sessions', 'agents', 'agent_versions', 'agent_categories', 'agent_installations',
    'agent_favorites', 'agent_reviews', 'knowledge_items', 'agent_records', 'conversations', 'activity_events', 'daily_stats', 'identities',
    'platform_settings', 'audit_log'];
async function checkSchema() {
    const missing = [];
    await Promise.all(REQUIRED_TABLES.map(async (t) => {
        const { error } = await from(t).select('*', { head: true, count: 'planned' }).limit(1);
        if (error && !isNetErr(error)) missing.push(t);
    }));
    const { error: colErr } = await from('owners').select('id,email,role,password_hash,totp_enabled', { head: true }).limit(1);
    if (colErr && !isNetErr(colErr) && !missing.includes('owners')) missing.push('owners (colonnes KEWA 2)');
    const { error: agErr } = await from('agents').select('id,persona,avatar,presentation,examples,origin,proposal', { head: true }).limit(1);
    if (agErr && !isNetErr(agErr) && !missing.includes('agents')) missing.push('agents (persona, avatar, présentation)');
    const { error: convErr } = await from('conversations').select('id,pending_since', { head: true }).limit(1);
    if (convErr && !isNetErr(convErr) && !missing.includes('conversations')) missing.push('conversations.pending_since');
    return missing;
}

function requireRow(row, message = 'Introuvable.') { if (!row) throw httpErr(404, message, 'not_found'); return row; }

module.exports = { supabase, setClient, from, run, isNetErr, isDuplicate, batcher, checkSchema, requireRow };
