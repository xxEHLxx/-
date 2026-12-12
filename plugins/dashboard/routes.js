'use strict';

// Tableau de bord : uniquement des données mesurées (installations, numéros, statistiques, activité, alertes).
const express = require('express');
const settings = require('../../settings');
const installations = require('../agents/installations');
const records = require('../agents/records');
const conversations = require('../agents/conversations');
const builder = require('../agents/builder');
const activity = require('../activity');
const ai = require('../ai/freemodel');
const runtime = require('../agents/runtime');
const wa = require('../whatsapp/routes');
const catalog = require('../marketplace/catalog');
const { wrap, rateLimit } = require('../core/http');
const { TTLCache, log } = require('../core/util');

const insightCache = new TTLCache(6 * 3600000, 2000);

async function gather(ownerId) {
    const [insts, conns, stats, recent, waiting, open] = await Promise.all([
        installations.listOwn(ownerId), wa.listFor(ownerId), activity.stats(ownerId, 14), activity.list(ownerId, { limit: 8 }),
        conversations.list(ownerId, { needsHuman: true, limit: 6 }), records.counts(ownerId)
    ]);
    return { insts, conns, stats, recent, waiting, open };
}

function alertsFor({ insts, conns, waiting, ownerId }) {
    const alerts = [];
    const delayed = ownerId ? runtime.pendingCount(ownerId) : 0;
    if (delayed) alerts.push({ level: 'info', code: 'ai_retry', title: `${delayed} réponse(s) en cours de reprise`, detail: 'L’IA était indisponible : KEWA relance automatiquement ces réponses jusqu’à ce qu’elles partent.', action: 'activity' });
    const aiState = ai.status();
    if (!aiState.configured) alerts.push({ level: 'warn', code: 'ai_missing', title: 'IA non configurée', detail: 'La clé FreeModel n’est pas renseignée côté serveur : les agents ne peuvent pas encore répondre.', action: 'ai' });
    else if (aiState.paused) alerts.push({ level: 'warn', code: 'ai_paused', title: 'IA momentanément en pause', detail: `${aiState.paused.reason || 'Le fournisseur a limité les requêtes.'} Reprise automatique à ${new Date(aiState.paused.until).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: settings.server.timezone })}.`, action: 'ai' });
    for (const c of conns) {
        if (c.status === 'logged_out') alerts.push({ level: 'error', code: 'wa_logged_out', title: `Numéro +${c.number} déconnecté`, detail: 'WhatsApp a retiré cet appareil lié. Reliez le numéro à nouveau (QR ou code).', action: 'connections', target: c.number });
        else if (['pairing_expired', 'unpaired'].includes(c.status)) alerts.push({ level: 'warn', code: 'wa_unpaired', title: `Numéro +${c.number} non relié`, detail: 'Scannez le QR ou saisissez le code de liaison dans WhatsApp → Appareils connectés.', action: 'connections', target: c.number });
        else if (['error', 'replaced'].includes(c.status)) alerts.push({ level: 'error', code: 'wa_error', title: `Numéro +${c.number} en erreur`, detail: c.lastError || 'La connexion a été interrompue.', action: 'connections', target: c.number });
    }
    for (const i of insts) {
        if (i.agentSuspended) alerts.push({ level: 'error', code: 'agent_suspended', title: `${i.name} indisponible`, detail: 'L’agent a été retiré de la marketplace par la modération.', action: 'agents', target: i.id });
        else if (i.status === 'setup') alerts.push({ level: 'info', code: 'agent_setup', title: `${i.name} à terminer`, detail: i.connection ? 'Il reste des réglages obligatoires.' : 'Reliez-le à un numéro WhatsApp et complétez sa configuration.', action: 'agents', target: i.id });
        else if (i.updateAvailable) alerts.push({ level: 'info', code: 'agent_update', title: `Mise à jour de ${i.name}`, detail: `Version ${i.latestVersion} disponible.`, action: 'agents', target: i.id });
        if (i.status === 'active' && i.connection && !conns.some((c) => c.number === i.connection && c.status === 'online')) alerts.push({ level: 'warn', code: 'agent_offline', title: `${i.name} ne reçoit rien`, detail: `Son numéro +${i.connection} n’est pas en ligne.`, action: 'connections', target: i.connection });
    }
    if (waiting.length) alerts.push({ level: 'warn', code: 'handoff', title: `${waiting.length} conversation(s) attendent une personne`, detail: 'Des clients ont demandé à parler à quelqu’un.', action: 'activity' });
    return alerts;
}

function routes() {
    const r = express.Router();
    r.get('/', wrap(async (req, res) => {
        const g = await gather(req.user.id);
        let suggestions = [];
        if (!g.insts.length) suggestions = (await catalog.list({ size: 6 }).catch(() => ({ items: [] }))).items.slice(0, 3);
        res.send({
            installations: g.insts.map((i) => ({ id: i.id, name: i.name, agentName: i.agentName, icon: i.icon, kind: i.kind, status: i.status, connection: i.connection, updateAvailable: i.updateAvailable })),
            connections: g.conns.map((c) => ({ number: c.number, label: c.label, status: c.status, waName: c.waName, agents: c.agents.length })),
            stats: g.stats, recent: g.recent, waiting: g.waiting, openRecords: g.open, alerts: alertsFor({ ...g, ownerId: req.user.id }), suggestions,
            insights: insightCache.get(String(req.user.id)) || null
        });
    }));
    // Recommandations IA, calculées sur les données réelles et gardées 6 h.
    r.post('/insights', rateLimit('ai-insights', 6, 60 * 60 * 1000), wrap(async (req, res) => {
        const key = String(req.user.id);
        const hit = insightCache.get(key);
        if (hit && !(req.body && req.body.refresh)) return res.send(hit);
        if (!ai.configured()) return res.send({ items: [], at: null, unavailable: 'IA non configurée.' });
        const g = await gather(req.user.id);
        if (!g.insts.length) return res.send({ items: [], at: null, unavailable: 'Installez un premier agent pour obtenir des recommandations.' });
        const facts = {
            totals: g.stats.totals,
            agents: g.insts.map((i) => ({ id: i.id, name: i.name, kind: i.kind, status: i.status, connected: !!i.connection, ...(g.stats.perInstallation[i.id] || {}) })),
            numbers: g.conns.map((c) => ({ status: c.status, agents: c.agents.length })),
            waitingHandoffs: g.waiting.length, openRecords: g.open
        };
        try {
            const out = { items: await builder.insights(facts), at: new Date().toISOString() };
            insightCache.set(key, out);
            res.send(out);
        } catch (e) { log.warn('Recommandations indisponibles :', e.message); res.send({ items: [], at: null, unavailable: e.message }); }
    }));
    return r;
}

module.exports = { routes };
