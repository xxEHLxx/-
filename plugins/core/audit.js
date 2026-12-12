'use strict';

// Journal d'audit des opérations sensibles (écritures groupées).
const db = require('./db');
const { nowIso } = require('./util');

const buf = db.batcher({ table: 'audit_log', flushMs: 5000, max: 50 });
function audit(req, action, target, details = {}) {
    buf.push({
        actor_id: req && req.user ? req.user.id : null,
        action, target: target ? String(target).slice(0, 200) : null,
        ip: req ? String(req.ip || '').replace(/^::ffff:/, '').slice(0, 64) : null,
        details, created_at: nowIso()
    });
}
module.exports = { audit, flush: () => buf.flush() };
