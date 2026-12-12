'use strict';

// Paramètres de plateforme persistés dans Supabase (table platform_settings), chargés une fois puis gardés en mémoire.
const db = require('./db');
const { log, nowIso } = require('./util');

const DEFAULTS = {
    registrationOpen: true,
    aiModel: '',              // modèle global choisi parmi /models
    builderModel: '',         // modèle utilisé pour la conception d'agents et d'identités (vide = aiModel)
    maintenance: false
};
let cache = { ...DEFAULTS };
let loaded = false;

async function load() {
    try {
        const rows = await db.run(db.from('platform_settings').select('key,value'), 'platform.load');
        const next = { ...DEFAULTS };
        for (const r of rows || []) if (r.key in DEFAULTS) next[r.key] = r.value;
        cache = next;
        loaded = true;
    } catch (e) { log.warn('Paramètres de plateforme non chargés :', e.message); }
    return cache;
}
const get = (key) => (key ? cache[key] : { ...cache });
async function set(patch, actorId) {
    const rows = [];
    for (const [k, v] of Object.entries(patch)) {
        if (!(k in DEFAULTS)) continue;
        cache[k] = v;
        rows.push({ key: k, value: v, updated_at: nowIso(), updated_by: actorId || null });
    }
    if (rows.length) await db.run(db.from('platform_settings').upsert(rows, { onConflict: 'key' }), 'platform.set');
    return { ...cache };
}

module.exports = { load, get, set, isLoaded: () => loaded };
