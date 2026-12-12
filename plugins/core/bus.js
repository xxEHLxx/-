'use strict';

// Événements temps réel vers le navigateur (Server-Sent Events), cloisonnés par utilisateur.
const { unrefTimer } = require('./util');

const subscribers = new Map(); // ownerId -> Set(res)
const MAX_PER_USER = 6;

function subscribe(req, res) {
    const ownerId = String(req.user.id);
    let set = subscribers.get(ownerId);
    if (!set) { set = new Set(); subscribers.set(ownerId, set); }
    if (set.size >= MAX_PER_USER) { const oldest = set.values().next().value; try { oldest.end(); } catch (e) { /* fermé */ } set.delete(oldest); }
    res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.flushHeaders();
    res.write('retry: 5000\n\n');
    set.add(res);
    req.on('close', () => { set.delete(res); if (!set.size) subscribers.delete(ownerId); });
}
function publish(ownerId, event, data) {
    const set = subscribers.get(String(ownerId));
    if (!set) return;
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const res of set) { try { res.write(payload); } catch (e) { set.delete(res); } }
}
// Battement léger pour garder les connexions ouvertes derrière les proxys.
unrefTimer(setInterval(() => { for (const set of subscribers.values()) for (const res of set) { try { res.write(': ping\n\n'); } catch (e) { set.delete(res); } } }, 25000));

module.exports = { subscribe, publish, count: () => [...subscribers.values()].reduce((n, s) => n + s.size, 0) };
