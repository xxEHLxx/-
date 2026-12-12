'use strict';

// Interface web des numéros WhatsApp (moteur Whalibmob) : ajout, liaison par QR, code ou passkey, pause, retrait.
const express = require('express');
const settings = require('../../settings');
const db = require('../core/db');
const manager = require('./manager');
const installations = require('../agents/installations');
const activity = require('../activity');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, cleanNum, cleanLine, nowIso } = require('../core/util');
const { requirePerm } = require('../auth');

const METHOD = { type: 'enum', values: ['qr', 'code'], default: 'qr', label: 'Méthode de liaison' };

async function ownedNumber(req, _res, next) {
    try {
        const n = cleanNum(req.params.number);
        const row = n && await db.run(db.from('connections').select('*').eq('number', n).maybeSingle(), 'conn.own');
        if (!row || String(row.owner_id) !== String(req.user.id)) throw httpErr(404, 'Numéro introuvable dans votre espace.', 'not_found');
        req.conn = row;
        next();
    } catch (e) { next(e); }
}
function view(row, agents) {
    const live = manager.status(row.number);
    const linked = manager.isLinked(row.number);
    const status = live.status !== 'offline' ? live.status : (!linked ? 'unpaired' : row.status === 'logged_out' ? 'logged_out' : row.status === 'stopped' ? 'stopped' : 'offline');
    return {
        number: row.number, label: row.label || null, status, linked, method: live.method || null,
        pairingCode: live.pairingCode || null, pairingExpiresAt: live.pairingExpiresAt || null,
        qr: live.qr || null, qrExpiresAt: live.qrExpiresAt || null, passkey: live.passkey || null,
        waName: live.waName || row.wa_name || null, lastError: live.lastError || (status === 'unpaired' ? null : row.last_error) || null,
        lastConnectedAt: row.last_connected_at || null, connectedAt: live.connectedAt || null, createdAt: row.created_at,
        agents: (agents || []).filter((a) => a.connection_number === row.number).map((a) => ({ id: a.id, name: a.name, status: a.status }))
    };
}
async function listFor(ownerId) {
    const [rows, insts] = await Promise.all([
        db.run(db.from('connections').select('*').eq('owner_id', ownerId).order('created_at', { ascending: true }), 'conn.list'),
        db.run(db.from('agent_installations').select('id,name,status,connection_number').eq('owner_id', ownerId).not('connection_number', 'is', null), 'conn.agents')
    ]);
    return (rows || []).map((r) => view(r, insts));
}
async function maxFor(owner) { return Math.max(1, Math.min(20, parseInt(owner.max_numbers, 10) || settings.limits.maxNumbersPerUser || 5)); }

function routes() {
    const r = express.Router();
    r.get('/', wrap(async (req, res) => res.send({ connections: await listFor(req.user.id), max: await maxFor(req.owner) })));

    r.post('/', requirePerm('whatsapp.connect'), rateLimit('wa-add', 10, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { number: { type: 'string', required: true, max: 24, label: 'Numéro' }, label: { type: 'string', max: 40, singleLine: true }, method: METHOD });
        const number = cleanNum(b.number);
        if (number.length < 8 || number.length > 15) throw httpErr(400, 'Numéro invalide : indiquez l’indicatif pays sans « + » (ex. 241 07 12 34 56).', 'validation', { field: 'number' });
        const existing = await db.run(db.from('connections').select('number,owner_id').eq('number', number).maybeSingle(), 'conn.exists');
        if (existing && String(existing.owner_id) !== String(req.user.id)) throw httpErr(409, 'Ce numéro est déjà relié à un autre compte KEWA.', 'number_taken');
        if (!existing) {
            const rows = await db.run(db.from('connections').select('slot').eq('owner_id', req.user.id), 'conn.slots');
            const max = await maxFor(req.owner);
            if ((rows || []).length >= max) throw httpErr(409, `Limite atteinte : ${max} numéro(s) par compte.`, 'limit');
            const used = new Set((rows || []).map((x) => x.slot));
            let slot = 1; while (used.has(slot)) slot++;
            await db.run(db.from('connections').insert({ number, owner_id: req.user.id, slot, status: 'offline', label: b.label ? cleanLine(b.label, 40) : null }), 'conn.insert');
            activity.record({ ownerId: req.user.id, number, type: 'whatsapp.added', message: 'Numéro ajouté à l’espace.' });
            audit(req, 'whatsapp.add', number);
        }
        const snap = await manager.startLink(number, req.user.id, b.method);
        res.send({ connection: snap });
    }));

    r.patch('/:number', ownedNumber, wrap(async (req, res) => {
        const b = validate(req.body, { label: { type: 'string', max: 40, singleLine: true } }, { partial: true });
        await db.run(db.from('connections').update({ label: b.label ? cleanLine(b.label, 40) : null, updated_at: nowIso() }).eq('number', req.conn.number).eq('owner_id', req.user.id), 'conn.label');
        res.send({ status: 'ok' });
    }));
    // Liaison par QR (par défaut) ou par code à 8 caractères ; renvoie la liaison en cours si elle est encore valable.
    r.post('/:number/pair', ownedNumber, requirePerm('whatsapp.connect'), rateLimit('wa-pair', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { method: METHOD, fresh: { type: 'bool', default: false } });
        res.send({ connection: await manager.startLink(req.conn.number, req.user.id, b.method, { fresh: b.fresh }) });
    }));
    // Nouvelle liaison après révocation : action explicite, les anciens fichiers de liaison sont remplacés.
    r.post('/:number/repair', ownedNumber, requirePerm('whatsapp.connect'), rateLimit('wa-pair', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { method: METHOD });
        audit(req, 'whatsapp.repair', req.conn.number);
        res.send({ connection: await manager.relink(req.conn.number, req.user.id, b.method) });
    }));
    r.post('/:number/reconnect', ownedNumber, rateLimit('wa-reconnect', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        res.send({ connection: await manager.connect(req.conn.number, req.user.id) });
    }));
    // Passkey : la signature vient de l'authentificateur de l'utilisateur (jamais du serveur), puis confirmation du code.
    r.post('/:number/passkey', ownedNumber, requirePerm('whatsapp.connect'), rateLimit('wa-passkey', 10, 10 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { assertion: { type: 'object', required: true, maxBytes: 16000, label: 'Réponse passkey' } });
        res.send({ connection: await manager.passkeyResponse(req.conn.number, b.assertion) });
    }));
    r.post('/:number/passkey/confirm', ownedNumber, requirePerm('whatsapp.connect'), rateLimit('wa-passkey', 10, 10 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { accept: { type: 'bool', required: true, label: 'Réponse' } });
        res.send({ connection: await manager.passkeyConfirm(req.conn.number, b.accept) });
    }));
    r.post('/:number/stop', ownedNumber, wrap(async (req, res) => {
        await manager.stop(req.conn.number);
        activity.record({ ownerId: req.user.id, number: req.conn.number, type: 'whatsapp.stopped', message: 'Numéro mis en pause depuis KEWA.' });
        res.send({ connection: manager.status(req.conn.number) });
    }));
    r.delete('/:number', ownedNumber, wrap(async (req, res) => {
        await manager.remove(req.conn.number);
        const linked = await installations.forOwnerNumber(req.user.id, req.conn.number);
        await db.run(db.from('agent_installations').update({ connection_number: null, status: 'setup', updated_at: nowIso() }).eq('owner_id', req.user.id).eq('connection_number', req.conn.number), 'conn.unlinkAgents');
        await db.run(db.from('connections').delete().eq('number', req.conn.number).eq('owner_id', req.user.id), 'conn.delete');
        installations.invalidateRoutes(req.conn.number);
        activity.record({ ownerId: req.user.id, number: req.conn.number, type: 'whatsapp.removed', level: 'warn', message: `Numéro retiré${linked.length ? ` (${linked.length} agent(s) à relier à un autre numéro)` : ''}.` });
        audit(req, 'whatsapp.remove', req.conn.number);
        res.send({ status: 'ok' });
    }));
    r.get('/:number/groups', ownedNumber, rateLimit('wa-groups', 30, 60 * 1000), wrap(async (req, res) => {
        res.send({ groups: await manager.groups(req.conn.number) });
    }));
    return r;
}

module.exports = { routes, listFor };
