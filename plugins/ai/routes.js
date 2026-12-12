'use strict';

// État du fournisseur d'IA et choix des modèles (liste toujours lue depuis FreeModel /models).
const express = require('express');
const ai = require('./freemodel');
const platform = require('../core/platform');
const roles = require('../auth/roles');
const { audit } = require('../core/audit');
const { wrap, validate } = require('../core/http');
const { httpErr } = require('../core/util');
const { requirePerm } = require('../auth');

function routes() {
    const r = express.Router();
    r.get('/status', (req, res) => {
        const s = ai.status();
        const admin = roles.can(req.owner, 'platform.ai');
        res.send({
            configured: s.configured, paused: s.paused, globalModel: s.globalModel, builderModel: s.builderModel,
            busy: { active: s.active, queued: s.queued, maxConcurrent: s.maxConcurrent },
            ...(admin ? { calls: s.calls, failures: s.failures, tokens: s.tokens, lastOkAt: s.lastOkAt, lastError: s.lastError, rate: s.rate, baseUrl: s.baseUrl } : {}),
            canManage: admin
        });
    });
    r.get('/models', wrap(async (req, res) => {
        if (!ai.configured()) return res.send({ models: [], configured: false });
        const fresh = req.query.fresh === '1' && roles.can(req.owner, 'platform.ai');
        try { res.send({ models: await ai.listModels({ fresh }), configured: true }); }
        catch (e) { res.send({ models: [], configured: true, error: e.message }); }
    }));
    r.put('/global', requirePerm('platform.ai'), wrap(async (req, res) => {
        const b = validate(req.body, { aiModel: { type: 'string', max: 120 }, builderModel: { type: 'string', max: 120 } }, { partial: true });
        const models = await ai.listModels();
        for (const k of ['aiModel', 'builderModel']) {
            if (b[k] && !models.some((m) => m.id === b[k])) throw httpErr(400, `Modèle inconnu chez FreeModel : ${b[k]}.`, 'validation', { field: k });
        }
        const patch = {};
        if ('aiModel' in b) patch.aiModel = b.aiModel || '';
        if ('builderModel' in b) patch.builderModel = b.builderModel || '';
        const out = await platform.set(patch, req.user.id);
        audit(req, 'ai.global', null, patch);
        res.send({ aiModel: out.aiModel, builderModel: out.builderModel });
    }));
    r.post('/resume', requirePerm('platform.ai'), (req, res) => { ai.resume(); audit(req, 'ai.resume'); res.send({ status: 'ok' }); });
    return r;
}

module.exports = { routes };
