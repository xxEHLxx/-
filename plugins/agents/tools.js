'use strict';

/**
 * Outils des agents. L'IA ne fait que demander un outil ; le serveur vérifie la permission accordée,
 * valide les arguments, applique les limites et n'agit que sur les données de l'installation et du contact courant.
 */
const settings = require('../../settings');
const registry = require('./registry');
const knowledge = require('./knowledge');
const records = require('./records');
const { cleanLine, cleanText, httpErr } = require('../core/util');

const TZ = settings.server.timezone || 'Africa/Libreville';
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_FR = { mon: 'lundi', tue: 'mardi', wed: 'mercredi', thu: 'jeudi', fri: 'vendredi', sat: 'samedi', sun: 'dimanche' };

// ---------- Fuseau horaire ----------
function tzParts(date) {
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, weekday: 'short' });
    const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
    return { y: +p.year, m: +p.month, d: +p.day, h: +p.hour % 24, mi: +p.minute, s: +p.second, wd: p.weekday.toLowerCase().slice(0, 3) };
}
function zonedToUtc(dateStr, timeStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const [h, mi] = timeStr.split(':').map(Number);
    const guess = Date.UTC(y, m - 1, d, h, mi);
    const p = tzParts(new Date(guess));
    const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.mi, p.s);
    return new Date(guess - (asUtc - guess));
}
const localDate = (date = new Date()) => { const p = tzParts(date); return `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}`; };
const localTime = (date) => { const p = tzParts(date); return `${String(p.h).padStart(2, '0')}:${String(p.mi).padStart(2, '0')}`; };
const weekdayOf = (dateStr) => DAYS[new Date(`${dateStr}T12:00:00Z`).getUTCDay()];
const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const ref = (id) => String(id).replace(/-/g, '').slice(0, 6).toUpperCase();
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function formatHours(h) {
    if (!h || typeof h !== 'object') return null;
    return ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((d) => `${DAY_FR[d]} : ${h[d] ? `${h[d].open}–${h[d].close}` : 'fermé'}`).join(' ; ');
}
function isOpenNow(h, date = new Date()) {
    if (!h || typeof h !== 'object') return true;
    const p = tzParts(date);
    const day = h[p.wd];
    if (!day) return false;
    const now = p.h * 60 + p.mi;
    return now >= toMin(day.open) && now < toMin(day.close);
}
function serviceDuration(cfg, name) {
    const list = Array.isArray(cfg.services) ? cfg.services : [];
    const parsed = list.map((s) => { const m = String(s).match(/^(.*?)\s*[:–-]\s*(\d{1,3})\s*(?:min)?\s*$/i); return m ? { name: m[1].trim(), minutes: +m[2] } : { name: String(s).trim(), minutes: null }; });
    if (!name) return { service: parsed[0] || null, list: parsed };
    const n = String(name).toLowerCase();
    return { service: parsed.find((s) => s.name.toLowerCase() === n) || parsed.find((s) => s.name.toLowerCase().includes(n) || n.includes(s.name.toLowerCase())) || null, list: parsed };
}

// ---------- Définitions (format OpenAI / FreeModel) ----------
const DEFS = {
    knowledge_search: { description: 'Cherche dans les informations du propriétaire (produits, prix, stock, FAQ, règles, horaires). À utiliser avant toute réponse factuelle.', parameters: { type: 'object', properties: { query: { type: 'string', description: 'Ce que tu cherches, en quelques mots.' } }, required: ['query'] } },
    create_order: { description: 'Enregistre une commande APRÈS confirmation explicite du client sur le récapitulatif.', parameters: { type: 'object', properties: { items: { type: 'array', items: { type: 'object', properties: { name: { type: 'string' }, quantity: { type: 'number' }, unit_price: { type: 'number' } }, required: ['name', 'quantity'] } }, customer_name: { type: 'string' }, delivery: { type: 'string', description: 'Adresse ou mode de retrait.' }, payment: { type: 'string' }, notes: { type: 'string' }, details: { type: 'object', description: 'Autres informations demandées.' } }, required: ['items'] } },
    order_status: { description: 'Liste les commandes récentes du client actuel et leur état.', parameters: { type: 'object', properties: {} } },
    check_availability: { description: 'Donne les créneaux libres pour une date (AAAA-MM-JJ).', parameters: { type: 'object', properties: { date: { type: 'string' }, service: { type: 'string', description: 'Prestation demandée (rendez-vous).' }, party_size: { type: 'number' } }, required: ['date'] } },
    book_slot: { description: 'Réserve un créneau vérifié pour le client.', parameters: { type: 'object', properties: { date: { type: 'string' }, time: { type: 'string', description: 'HH:MM' }, service: { type: 'string' }, party_size: { type: 'number' }, customer_name: { type: 'string' }, notes: { type: 'string' } }, required: ['date', 'time', 'customer_name'] } },
    cancel_booking: { description: 'Annule une réservation du client à partir de sa référence.', parameters: { type: 'object', properties: { reference: { type: 'string' } }, required: ['reference'] } },
    create_ticket: { description: 'Crée une demande suivie par le propriétaire.', parameters: { type: 'object', properties: { subject: { type: 'string' }, details: { type: 'string' }, priority: { type: 'string', enum: ['basse', 'normale', 'haute'] }, department: { type: 'string' }, fields: { type: 'object' } }, required: ['subject', 'details'] } },
    ticket_status: { description: 'Liste les demandes récentes du client actuel et leur état.', parameters: { type: 'object', properties: {} } },
    capture_lead: { description: 'Enregistre un prospect qualifié.', parameters: { type: 'object', properties: { name: { type: 'string' }, need: { type: 'string' }, budget: { type: 'string' }, timeline: { type: 'string' }, temperature: { type: 'string', enum: ['chaud', 'tiède', 'froid'] }, notes: { type: 'string' } }, required: ['need'] } },
    schedule_followup: { description: 'Programme une relance au client (seulement s’il l’accepte).', parameters: { type: 'object', properties: { in_days: { type: 'number' }, message: { type: 'string', description: 'Message de relance à envoyer.' } }, required: ['in_days', 'message'] } },
    save_note: { description: 'Mémorise une information utile sur le client (préférence, contexte).', parameters: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] } },
    handoff_human: { description: 'Passe la main au propriétaire : il est prévenu et tu te mets en retrait dans cette discussion.', parameters: { type: 'object', properties: { reason: { type: 'string' }, summary: { type: 'string', description: 'Résumé de la situation pour le propriétaire.' } }, required: ['reason', 'summary'] } }
};

// Outils effectivement disponibles : déclarés par l'agent ET permission accordée par l'utilisateur.
function allowed(snap, inst) {
    const granted = new Set(inst.granted_permissions || []);
    return (snap.tools || []).filter((t) => registry.TOOLS[t] && DEFS[t] && granted.has(registry.TOOLS[t].permission));
}
function definitions(names) { return names.map((n) => ({ type: 'function', function: { name: n, description: DEFS[n].description, parameters: DEFS[n].parameters } })); }

// ---------- Exécution ----------
// ctx : { inst, snap, contact, contactName, chatJid, dryRun, notifyOwner(text), handoff(reason, summary) }
async function execute(name, rawArgs, ctx) {
    if (!allowed(ctx.snap, ctx.inst).includes(name)) return { error: 'Outil non autorisé pour cet agent.' };
    let args = rawArgs;
    if (typeof args === 'string') { try { args = JSON.parse(args || '{}'); } catch (e) { return { error: 'Arguments illisibles.' }; } }
    args = args && typeof args === 'object' ? args : {};
    const cfg = ctx.inst.config || {};
    const contact = ctx.contact;
    const write = async (data) => (ctx.dryRun ? { id: `test${Math.random().toString(16).slice(2, 10)}`, simulated: true } : records.create(ctx.inst, data));
    switch (name) {
        case 'knowledge_search': {
            const found = await knowledge.search(ctx.inst.id, cleanLine(args.query, 200), 5);
            return found.length ? { results: found } : { results: [], note: 'Aucune information enregistrée sur ce sujet : ne l’invente pas.' };
        }
        case 'create_order': {
            const items = (Array.isArray(args.items) ? args.items : []).slice(0, 30).map((i) => ({ name: cleanLine(i.name, 120), quantity: Math.max(1, Math.min(10000, Number(i.quantity) || 1)), unit_price: Number.isFinite(Number(i.unit_price)) ? Number(i.unit_price) : null })).filter((i) => i.name);
            if (!items.length) return { error: 'Aucun article valide.' };
            const total = items.every((i) => i.unit_price !== null) ? items.reduce((s, i) => s + i.unit_price * i.quantity, 0) : null;
            const row = await write({ type: 'order', status: 'open', contact, contactName: args.customer_name || ctx.contactName, title: items.map((i) => `${i.quantity} × ${i.name}`).join(', ').slice(0, 160), data: { items, total, currency: cfg.currency || 'FCFA', delivery: cleanText(args.delivery, 300), payment: cleanLine(args.payment, 80), notes: cleanText(args.notes, 500), details: sanitizeObj(args.details) } });
            ctx.notifyOwner && ctx.notifyOwner(`Nouvelle commande ${ref(row.id)} de ${args.customer_name || ctx.contactName || contact} : ${items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}${total !== null ? ` — total ${total} ${cfg.currency || 'FCFA'}` : ''}.`, 'order');
            return { ok: true, reference: ref(row.id), total, currency: cfg.currency || 'FCFA', simulated: !!row.simulated };
        }
        case 'order_status': {
            const rows = ctx.dryRun ? [] : await records.forContact(ctx.inst.id, contact, 'order', 5);
            return { orders: rows.map((r) => ({ reference: ref(r.id), status: r.status, summary: r.title, date: localDate(new Date(r.created_at)) })) };
        }
        case 'check_availability': return availability(ctx, args);
        case 'book_slot': {
            if (!DATE_RE.test(args.date || '') || !TIME_RE.test(args.time || '')) return { error: 'Date (AAAA-MM-JJ) ou heure (HH:MM) invalide.' };
            const av = await availability(ctx, { date: args.date, service: args.service, party_size: args.party_size });
            if (av.error) return av;
            if (!av.free.includes(args.time)) return { error: `Le créneau ${args.time} n’est pas disponible.`, free: av.free.slice(0, 12) };
            const start = zonedToUtc(args.date, args.time);
            const party = Math.max(1, Math.min(Number(cfg.max_party) || 500, Number(args.party_size) || 1));
            const pending = !!cfg.require_confirmation;
            const row = await write({ type: 'booking', status: pending ? 'pending' : 'confirmed', contact, contactName: args.customer_name || ctx.contactName, title: `${args.date} ${args.time}${av.service ? ` · ${av.service}` : ''}${party > 1 ? ` · ${party} pers.` : ''}`, dueAt: start.toISOString(), data: { date: args.date, time: args.time, duration: av.duration, service: av.service, party, notes: cleanText(args.notes, 400) } });
            ctx.notifyOwner && ctx.notifyOwner(`${pending ? 'Réservation à confirmer' : 'Nouvelle réservation'} ${ref(row.id)} : ${args.customer_name || ctx.contactName || contact}, ${args.date} à ${args.time}${av.service ? ` (${av.service})` : ''}${party > 1 ? `, ${party} pers.` : ''}.`, 'booking');
            return { ok: true, reference: ref(row.id), status: pending ? 'en attente de confirmation par l’établissement' : 'confirmée', date: args.date, time: args.time, simulated: !!row.simulated };
        }
        case 'cancel_booking': {
            if (ctx.dryRun) return { ok: true, simulated: true };
            const code = cleanLine(args.reference, 12).toUpperCase();
            const mine = await records.forContact(ctx.inst.id, contact, 'booking', 20);
            const target = mine.find((r) => ref(r.id) === code && ['pending', 'confirmed'].includes(r.status));
            if (!target) return { error: 'Aucune réservation active avec cette référence pour ce client.' };
            await records.setStatusForContact(ctx.inst.id, contact, target.id, 'booking', 'cancelled');
            ctx.notifyOwner && ctx.notifyOwner(`Réservation ${code} annulée par le client (${target.title}).`, 'booking');
            return { ok: true, reference: code, status: 'annulée' };
        }
        case 'create_ticket': {
            const row = await write({ type: 'ticket', status: 'open', contact, contactName: ctx.contactName, title: cleanLine(args.subject, 160), data: { details: cleanText(args.details, 2000), priority: ['basse', 'normale', 'haute'].includes(args.priority) ? args.priority : 'normale', department: cleanLine(args.department, 80), fields: sanitizeObj(args.fields) } });
            ctx.notifyOwner && ctx.notifyOwner(`Nouvelle demande ${ref(row.id)}${args.department ? ` (${cleanLine(args.department, 40)})` : ''} : ${cleanLine(args.subject, 120)}.`, 'ticket');
            return { ok: true, reference: ref(row.id), simulated: !!row.simulated };
        }
        case 'ticket_status': {
            const rows = ctx.dryRun ? [] : await records.forContact(ctx.inst.id, contact, 'ticket', 5);
            return { requests: rows.map((r) => ({ reference: ref(r.id), status: r.status, subject: r.title, date: localDate(new Date(r.created_at)) })) };
        }
        case 'capture_lead': {
            const row = await write({ type: 'lead', status: 'new', contact, contactName: args.name || ctx.contactName, title: cleanLine(args.need, 160), data: { need: cleanText(args.need, 600), budget: cleanLine(args.budget, 80), timeline: cleanLine(args.timeline, 80), temperature: ['chaud', 'tiède', 'froid'].includes(args.temperature) ? args.temperature : null, notes: cleanText(args.notes, 600) } });
            if (args.temperature === 'chaud') ctx.notifyOwner && ctx.notifyOwner(`Prospect chaud : ${args.name || ctx.contactName || contact} — ${cleanLine(args.need, 120)}.`, 'lead');
            return { ok: true, simulated: !!row.simulated };
        }
        case 'schedule_followup': {
            const days = Math.max(1, Math.min(30, Math.round(Number(args.in_days) || 3)));
            const msg = cleanText(args.message, 600);
            if (!msg) return { error: 'Message de relance vide.' };
            if (!ctx.dryRun) {
                const open = (await records.forContact(ctx.inst.id, contact, 'followup', 10)).filter((r) => r.status === 'open');
                if (open.length >= 2) return { error: 'Deux relances sont déjà programmées pour ce client.' };
            }
            const due = new Date(Date.now() + days * 86400000);
            const p = tzParts(due);
            if (p.h < 9 || p.h >= 19) due.setTime(zonedToUtc(localDate(due), '10:00').getTime());
            const row = await write({ type: 'followup', status: 'open', contact, contactName: ctx.contactName, title: `Relance dans ${days} j`, dueAt: due.toISOString(), data: { message: msg, chat: ctx.chatJid } });
            return { ok: true, date: localDate(due), simulated: !!row.simulated };
        }
        case 'save_note': {
            const note = cleanText(args.note, 500);
            if (!note) return { error: 'Note vide.' };
            await write({ type: 'note', status: 'open', contact, contactName: ctx.contactName, title: note.slice(0, 160), data: { note } });
            return { ok: true };
        }
        case 'handoff_human': {
            if (ctx.handoff) await ctx.handoff(cleanLine(args.reason, 200), cleanText(args.summary, 800));
            return { ok: true, note: 'Le propriétaire est prévenu. Dis au client qu’une personne va lui répondre, sans promettre de délai précis.' };
        }
        default: return { error: 'Outil inconnu.' };
    }
}
function sanitizeObj(o) {
    if (!o || typeof o !== 'object') return {};
    const out = {};
    for (const [k, v] of Object.entries(o).slice(0, 20)) out[cleanLine(k, 40)] = typeof v === 'number' ? v : cleanText(typeof v === 'string' ? v : JSON.stringify(v), 400);
    return out;
}

async function availability(ctx, args) {
    const cfg = ctx.inst.config || {};
    if (!DATE_RE.test(args.date || '')) return { error: 'Date invalide : utilise le format AAAA-MM-JJ.' };
    const today = localDate();
    if (args.date < today) return { error: 'Cette date est passée.' };
    const maxDate = localDate(new Date(Date.now() + (Number(cfg.days_ahead) || 30) * 86400000));
    if (args.date > maxDate) return { error: `Réservations possibles jusqu’au ${maxDate}.` };
    const hours = cfg.opening_hours;
    const day = hours && hours[weekdayOf(args.date)];
    if (hours && !day) return { date: args.date, free: [], note: `Fermé le ${DAY_FR[weekdayOf(args.date)]}.` };
    const open = toMin(day ? day.open : '08:00'), close = toMin(day ? day.close : '18:00');
    const step = Math.max(5, Number(cfg.slot_minutes) || 60);
    const { service, list } = serviceDuration(cfg, args.service);
    if (list.length && args.service && !service) return { error: 'Prestation inconnue.', services: list.map((s) => s.name) };
    const duration = (service && service.minutes) || step;
    const capacity = Math.max(1, Number(cfg.capacity) || 1);
    const party = Number(args.party_size) || 1;
    if (cfg.max_party && party > Number(cfg.max_party)) return { error: `Au-delà de ${cfg.max_party} personnes, contactez directement l’établissement.` };
    const dayStart = zonedToUtc(args.date, '00:00'), dayEnd = new Date(dayStart.getTime() + 86400000);
    const taken = ctx.dryRun ? [] : await records.inSlot(ctx.inst.id, dayStart.toISOString(), dayEnd.toISOString());
    const busy = taken.map((r) => { const s = toMin(localTime(new Date(r.due_at))); return [s, s + (Number((r.data || {}).duration) || step)]; });
    const nowMin = args.date === today ? (() => { const p = tzParts(new Date()); return p.h * 60 + p.mi + 30; })() : -1;
    const free = [];
    for (let t = open; t + duration <= close; t += step) {
        if (t < nowMin) continue;
        const overlapping = busy.filter(([s, e]) => s < t + duration && e > t).length;
        if (overlapping < capacity) free.push(fromMin(t));
    }
    return { date: args.date, day: DAY_FR[weekdayOf(args.date)], free, duration, service: service ? service.name : null };
}

module.exports = { allowed, definitions, execute, formatHours, isOpenNow, localDate, localTime, tzParts, ref, DEFS, _availability: availability, zonedToUtc };
// Garde-fou : un outil sans permission enregistrée ne peut pas exister.
for (const t of Object.keys(DEFS)) if (!registry.TOOLS[t]) throw httpErr(500, `Outil ${t} sans entrée dans le registre.`);
