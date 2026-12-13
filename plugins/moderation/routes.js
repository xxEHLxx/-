'use strict';

// API de la modération graphique : groupes de chaque numéro, réglages par groupe, actions, avertissements, historique.
// Toute route vérifie : utilisateur connecté + permission « groups.moderate » + numéro appartenant à l'utilisateur.
// Les actions WhatsApp vérifient en plus que le numéro est en ligne et administrateur du groupe (plugins/whatsapp/manager).
const express = require('express');
const db = require('../core/db');
const manager = require('../whatsapp/manager');
const engine = require('./engine');
const { ownedNumber } = require('../whatsapp/routes');
const { audit } = require('../core/audit');
const { wrap, rateLimit, validate } = require('../core/http');
const { httpErr, cleanNum, cleanLine, cleanText } = require('../core/util');
const { requirePerm } = require('../auth');

const GROUP_RE = /^[0-9]{5,40}(-[0-9]{5,20})?@g\.us$/;
const PART_RE = /^[0-9]{5,20}(:[0-9]{1,3})?@(s\.whatsapp\.net|lid)$/;
function groupParam(req, _res, next) {
    const jid = String(req.params.jid || '');
    if (!GROUP_RE.test(jid)) return next(httpErr(404, 'Groupe introuvable.', 'not_found'));
    req.groupJid = jid;
    next();
}
// Accepte un identifiant de membre (jid) ou un numéro de téléphone international.
function toJid(x) {
    const s = String(x || '').trim();
    if (PART_RE.test(s)) return s;
    const n = cleanNum(s);
    if (n.length >= 8 && n.length <= 15) return `${n}@s.whatsapp.net`;
    throw httpErr(400, `Membre invalide : ${cleanLine(s, 30)}.`, 'validation');
}

const ACTION_LABELS = {
    add: 'Ajout de membres', remove: 'Retrait de membres', promote: 'Nomination d’administrateurs', demote: 'Retrait du rôle d’administrateur',
    announce: 'Envoi réservé aux administrateurs', restrict: 'Modification des infos réservée aux administrateurs', memberAddMode: 'Ajout de membres par tous',
    joinApproval: 'Approbation des demandes d’adhésion', ephemeral: 'Messages éphémères', subject: 'Nom du groupe', description: 'Description du groupe',
    inviteCode: 'Lien d’invitation', revokeInvite: 'Réinitialisation du lien d’invitation', requests: 'Demandes d’adhésion', approve: 'Demandes acceptées',
    reject: 'Demandes refusées', delete: 'Suppression d’un message', leave: 'Départ du groupe'
};

function routes() {
    const r = express.Router();
    r.use(requirePerm('groups.moderate'));
    r.use((req, _res, next) => { try { engine.requireReady(); next(); } catch (e) { next(e); } });

    // Vue d'ensemble : tous les numéros de l'utilisateur et leurs groupes (numéros en ligne uniquement).
    r.get('/', wrap(async (req, res) => {
        const rows = (await db.run(db.from('connections').select('number,label,status').eq('owner_id', req.user.id).order('created_at', { ascending: true }), 'mod.conns')) || [];
        const accounts = await Promise.all(rows.map(async (row) => {
            const live = manager.status(row.number);
            const out = { number: row.number, label: row.label || null, status: live.status !== 'offline' ? live.status : row.status, groups: null, error: null };
            if (live.status !== 'online') { out.error = 'Numéro hors ligne : reconnectez-le pour gérer ses groupes.'; return out; }
            try {
                const [groups, settings] = await Promise.all([manager.groups(row.number), engine.rowsFor(row.number)]);
                out.groups = groups.map((g) => {
                    const s = settings.get(g.id);
                    return { ...g, managed: !!s, enabled: s ? s.enabled : false, rules: s ? engine.activeRules(s.settings) : [] };
                });
            } catch (e) { out.error = e.message; }
            return out;
        }));
        res.send({ accounts });
    }));

    // Détail d'un groupe : informations WhatsApp, membres, réglages, avertissements, messages récents, historique.
    r.get('/:number/groups/:jid', ownedNumber, groupParam, wrap(async (req, res) => {
        const meta = await manager.groupMeta(req.conn.number, req.groupJid, { fresh: req.query.fresh === '1' });
        if (!meta) throw httpErr(409, 'Ce numéro WhatsApp est hors ligne : reconnectez-le avant de gérer ce groupe.', 'offline');
        const [row, warnings, logRows] = await Promise.all([
            engine.rowFor(req.conn.number, req.groupJid),
            db.run(db.from('group_warnings').select('*').eq('number', req.conn.number).eq('group_jid', req.groupJid).gt('count', 0).order('updated_at', { ascending: false }).limit(200), 'mod.warns'),
            db.run(db.from('moderation_log').select('*').eq('number', req.conn.number).eq('group_jid', req.groupJid).order('created_at', { ascending: false }).limit(30), 'mod.glog')
        ]);
        res.send({
            group: meta,
            managed: !!row, enabled: row ? row.enabled : true,
            settings: row ? row.settings : engine.sanitize({}),
            defaults: engine.DEFAULTS,
            warnings: (warnings || []).map((w) => ({ member: w.member, memberJid: w.member_jid, name: w.member_name, count: w.count, reasons: w.reasons, lastAt: w.last_at })),
            recent: manager.recentMessages(req.conn.number, req.groupJid).slice(0, 40),
            log: logRows || []
        });
    }));

    r.put('/:number/groups/:jid/settings', ownedNumber, groupParam, rateLimit('mod-settings', 120, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { enabled: { type: 'bool', default: true }, settings: { type: 'object', required: true, maxBytes: 40000, label: 'Réglages' } });
        const meta = await manager.groupMeta(req.conn.number, req.groupJid, { fresh: true }).catch(() => null);
        const clean = engine.sanitize(b.settings);
        // Protection : l'état de référence est l'état actuel du groupe au moment de l'activation.
        if (clean.protect.on && meta) clean.protect.snapshot = { subject: meta.subject, desc: meta.desc || '', announce: meta.announce, restrict: meta.restrict };
        if (clean.protect.on && !meta) throw httpErr(409, 'Le numéro doit être en ligne pour activer la protection (lecture de l’état actuel du groupe).', 'offline');
        const row = await engine.saveSettings({ ownerId: req.user.id, number: req.conn.number, jid: req.groupJid, subject: meta && meta.subject, enabled: b.enabled, settings: clean });
        await engine.record({ ownerId: req.user.id, actorId: req.user.id, number: req.conn.number, jid: req.groupJid, subject: meta && meta.subject, action: 'settings_updated', reason: `Règles actives : ${engine.activeRules(clean).join(', ') || 'aucune'}` });
        audit(req, 'moderation.settings', `${req.conn.number}/${req.groupJid}`);
        const warn = meta && !meta.botAdmin && engine.activeRules(clean).some((k) => ['antiLink', 'antiSpam', 'antiFlood', 'antiScam', 'protect'].includes(k))
            ? `Le numéro +${req.conn.number} n’est pas administrateur de ce groupe : les messages ne pourront pas être supprimés ni les membres retirés tant qu’il ne l’est pas. Les avertissements restent envoyés.` : null;
        res.send({ settings: row.settings, enabled: row.enabled, warning: warn });
    }));

    // Actions immédiates sur le groupe (boutons du tableau de bord).
    r.post('/:number/groups/:jid/actions', ownedNumber, groupParam, rateLimit('mod-action', 60, 10 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, {
            action: { type: 'enum', values: Object.keys(ACTION_LABELS), required: true, label: 'Action' },
            participants: { type: 'array', max: 50, items: { type: 'string', max: 60 } },
            on: { type: 'bool' }, seconds: { type: 'int', min: 0, max: 7776000 },
            subject: { type: 'string', max: 100, singleLine: true }, description: { type: 'string', max: 2048 },
            key: { type: 'object', maxBytes: 600 }
        }, { partial: true });
        if (!b.action) throw httpErr(400, 'Champ requis : Action.', 'validation');
        const params = { ...b };
        if (b.participants) params.participants = b.participants.map(toJid);
        if (['add', 'remove', 'promote', 'demote', 'approve', 'reject'].includes(b.action) && !(params.participants || []).length) throw httpErr(400, 'Choisissez au moins un membre.', 'validation');
        if (b.action === 'subject' && !cleanLine(b.subject, 100)) throw httpErr(400, 'Le nom du groupe ne peut pas être vide.', 'validation');
        if (b.action === 'delete') params.key = { id: cleanLine(b.key && b.key.id, 80), participant: b.key && b.key.participant ? toJid(b.key.participant) : undefined, fromMe: !!(b.key && b.key.fromMe) };
        const meta = await manager.groupMeta(req.conn.number, req.groupJid).catch(() => null);
        const base = { ownerId: req.user.id, actorId: req.user.id, number: req.conn.number, jid: req.groupJid, subject: meta && meta.subject, action: b.action, target: (params.participants || []).join(', ') || null };
        let result;
        try { result = await manager.groupAction(req.conn.number, req.groupJid, b.action, params); }
        catch (e) { await engine.record({ ...base, result: 'failed', error: e.message }); throw e; }
        const failed = (result.results || []).filter((x) => !x.ok);
        if (!['inviteCode', 'requests'].includes(b.action)) {
            await engine.record({ ...base, result: failed.length ? (failed.length === (result.results || []).length ? 'failed' : 'partial') : 'ok', error: failed.length ? failed.map((x) => `${x.jid.split('@')[0]} : ${x.message}`).join(' ; ') : null, meta: { label: ACTION_LABELS[b.action] } });
            audit(req, `moderation.${b.action}`, `${req.conn.number}/${req.groupJid}`);
        }
        // Une modification volontaire depuis KEWA devient le nouvel état protégé.
        if (['subject', 'description', 'announce', 'restrict'].includes(b.action)) {
            const row = await engine.rowFor(req.conn.number, req.groupJid);
            if (row && row.settings.protect.on) {
                const m2 = await manager.groupMeta(req.conn.number, req.groupJid, { fresh: true }).catch(() => null);
                if (m2) await engine.saveSettings({ ownerId: req.user.id, number: req.conn.number, jid: req.groupJid, subject: m2.subject, enabled: row.enabled, settings: { ...row.settings, protect: { ...row.settings.protect, snapshot: { subject: m2.subject, desc: m2.desc || '', announce: m2.announce, restrict: m2.restrict } } } });
            }
        }
        res.send({ result, label: ACTION_LABELS[b.action] });
    }));

    r.post('/:number/groups/:jid/poll', ownedNumber, groupParam, rateLimit('mod-poll', 20, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { name: { type: 'string', required: true, max: 255, label: 'Question' }, values: { type: 'array', required: true, max: 12, items: { type: 'string', max: 100 }, unique: true, label: 'Options' }, selectableCount: { type: 'int', min: 0, max: 12, default: 1 } });
        const values = b.values.map((v) => cleanLine(v, 100)).filter(Boolean);
        if (values.length < 2) throw httpErr(400, 'Un sondage demande au moins 2 options.', 'validation');
        const r2 = await manager.sendPoll(req.conn.number, req.groupJid, { name: cleanLine(b.name, 255), values, selectableCount: Math.min(b.selectableCount, values.length) });
        await engine.record({ ownerId: req.user.id, actorId: req.user.id, number: req.conn.number, jid: req.groupJid, action: 'poll', reason: cleanLine(b.name, 120) });
        res.send({ ok: true, id: r2.id });
    }));

    r.post('/:number/groups/:jid/message', ownedNumber, groupParam, rateLimit('mod-message', 30, 60 * 60 * 1000), wrap(async (req, res) => {
        const b = validate(req.body, { text: { type: 'string', required: true, max: 4000, label: 'Message' } });
        const r2 = await manager.send(req.conn.number, req.groupJid, { text: cleanText(b.text, 4000) });
        await engine.record({ ownerId: req.user.id, actorId: req.user.id, number: req.conn.number, jid: req.groupJid, action: 'announcement', reason: cleanLine(b.text, 120) });
        res.send({ ok: true, id: r2.id });
    }));

    r.post('/:number/groups/:jid/warnings/reset', ownedNumber, groupParam, wrap(async (req, res) => {
        const b = validate(req.body, { member: { type: 'string', max: 60 }, all: { type: 'bool', default: false } });
        if (b.all) await db.run(db.from('group_warnings').update({ count: 0, reasons: [] }).eq('number', req.conn.number).eq('group_jid', req.groupJid), 'mod.warn.resetAll');
        else if (b.member) await engine.resetWarning(req.conn.number, req.groupJid, cleanLine(b.member, 60));
        else throw httpErr(400, 'Indiquez un membre.', 'validation');
        await engine.record({ ownerId: req.user.id, actorId: req.user.id, number: req.conn.number, jid: req.groupJid, action: 'warnings_reset', target: b.all ? 'tous' : b.member });
        res.send({ ok: true });
    }));

    // Historique (tous les groupes de l'utilisateur, filtrable par numéro et groupe).
    r.get('/log', wrap(async (req, res) => {
        const q = validate(req.query, { number: { type: 'string', max: 20 }, group: { type: 'string', max: 80 }, before: { type: 'int', min: 1 }, limit: { type: 'int', min: 1, max: 100 }, result: { type: 'enum', values: ['ok', 'failed', 'partial', 'skipped'] } }, { partial: true });
        let query = db.from('moderation_log').select('*').eq('owner_id', req.user.id).order('id', { ascending: false }).limit(q.limit || 50);
        if (q.number) query = query.eq('number', cleanNum(q.number));
        if (q.group && GROUP_RE.test(q.group)) query = query.eq('group_jid', q.group);
        if (q.before) query = query.lt('id', q.before);
        if (q.result) query = query.eq('result', q.result);
        res.send({ entries: (await db.run(query, 'mod.log.list')) || [] });
    }));
    return r;
}

module.exports = { routes };
