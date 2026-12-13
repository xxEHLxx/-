'use strict';

/**
 * Client FreeModel.in (API compatible OpenAI : https://freemodel.in/v1).
 * - modèles réellement disponibles via GET /models (cache), aucune liste inventée ;
 * - file d'attente bornée et limite d'appels simultanés ;
 * - délais d'expiration, nouvelles tentatives uniquement sur 429/502/503/529 en respectant Retry-After ;
 * - pause automatique quand le quota est épuisé (402) ou la clé refusée (401), levée toute seule à l'échéance
 *   (pauses progressives si le quota reste épuisé) avec notification des tâches en attente de reprise ;
 * - streaming SSE (ping ignorés, erreurs en cours de flux détectées, réponses incomplètes signalées).
 */
const settings = require('../../settings');
const platform = require('../core/platform');
const { log, httpErr, sleep, TTLCache, parseJsonLoose } = require('../core/util');

const AI = settings.ai || {};
const BASE = String(AI.baseUrl || 'https://freemodel.in/v1').replace(/\/+$/, '');
const modelsCache = new TTLCache(AI.modelsCacheMs || 600000, 4);

const state = {
    active: 0, queue: [], pausedUntil: 0, pauseReason: null, pauseStreak: 0, resumeTimer: null,
    lastError: null, lastOkAt: 0, calls: 0, failures: 0, tokens: 0,
    rate: { limit: null, remaining: null, reset: null, tokensRemaining: null }
};
const configured = () => !!AI.apiKey;

// Clé expirée ou absente : settings.js est relu à chaud. Remplacer la clé suffit, sans redémarrer KEWA ;
// les tâches en attente reprennent aussitôt.
const fs = require('fs');
const SETTINGS_PATH = require.resolve('../../settings');
function readKeyFromDisk() {
    const cached = require.cache[SETTINGS_PATH];
    try { delete require.cache[SETTINGS_PATH]; const fresh = require(SETTINGS_PATH); return String((fresh.ai && fresh.ai.apiKey) || ''); }
    catch (e) { log.warn('Relecture de settings.js impossible :', e.message); return null; }
    finally { if (cached) require.cache[SETTINGS_PATH] = cached; }
}
// Seule une clé effectivement modifiée dans le fichier est appliquée (jamais d'effacement de la clé en mémoire).
let diskKey = readKeyFromDisk();
function reloadKey() {
    const key = readKeyFromDisk();
    if (key === null || key === diskKey) return false;
    diskKey = key;
    if (!key || key === AI.apiKey) return false;
    AI.apiKey = key;
    modelsCache.clear();
    log.info('Nouvelle clé FreeModel chargée depuis settings.js.');
    return true;
}
try { fs.watchFile(SETTINGS_PATH, { interval: 5000, persistent: false }, () => { if (reloadKey() && AI.apiKey) resume(); }); } catch (e) { /* surveillance facultative */ }

// ---------- File d'attente / concurrence ----------
function acquire() {
    if (state.active < (AI.maxConcurrent || 3)) { state.active++; return Promise.resolve(); }
    if (state.queue.length >= (AI.queueMax || 200)) return Promise.reject(httpErr(503, 'L’IA est très sollicitée, réessayez dans un instant.', 'ai_busy'));
    return new Promise((resolve, reject) => {
        const item = { resolve, reject, timer: null };
        item.timer = setTimeout(() => {
            const i = state.queue.indexOf(item);
            if (i !== -1) state.queue.splice(i, 1);
            reject(httpErr(503, 'Temps d’attente de l’IA dépassé.', 'ai_queue_timeout'));
        }, AI.queueTimeoutMs || 45000);
        state.queue.push(item);
    });
}
function release() {
    const next = state.queue.shift();
    if (next) { clearTimeout(next.timer); next.resolve(); } else state.active = Math.max(0, state.active - 1);
}

function readRate(res) {
    const h = (k) => res.headers.get(k);
    const n = (v) => (v == null || v === '' ? null : Number(v));
    if (h('x-ratelimit-limit')) {
        state.rate = { limit: n(h('x-ratelimit-limit')), remaining: n(h('x-ratelimit-remaining')), reset: n(h('x-ratelimit-reset')), tokensRemaining: n(h('x-ratelimit-remaining-tokens')) };
    }
}

// Message d'erreur lisible pour l'utilisateur à partir de l'enveloppe FreeModel.
function describe(status, body) {
    const e = (body && body.error) || {};
    const code = e.code || e.type || '';
    const map = {
        401: 'Clé API FreeModel invalide ou expirée.',
        402: 'Quota de jetons FreeModel épuisé.',
        403: code === 'upgrade_required' ? 'Ce modèle n’est pas inclus dans l’offre FreeModel actuelle.' : code === 'telegram_verification_required' ? 'Le compte FreeModel doit être vérifié (Telegram) avant usage.' : 'Accès refusé par FreeModel.',
        404: 'Modèle introuvable ou indisponible chez FreeModel.',
        413: 'Conversation trop longue pour ce modèle.',
        429: 'Limite de requêtes FreeModel atteinte.',
        502: 'Le fournisseur du modèle a renvoyé une réponse invalide.',
        503: 'Modèle momentanément indisponible.'
    };
    return { code: String(code || status), message: map[status] || e.message || `Erreur FreeModel (${status}).` };
}
// Pause automatique, levée seule à l'échéance. Si le quota est toujours épuisé à la reprise, la pause suivante
// s'allonge (×2, plafonnée) ; le premier appel réussi remet tout à zéro.
const resumeListeners = new Set();
function onResume(fn) { resumeListeners.add(fn); return () => resumeListeners.delete(fn); }
function notifyResume() { for (const fn of resumeListeners) { try { fn(); } catch (e) { log.warn('Reprise IA :', e.message); } } }
function pause(ms, reason, { escalate = false } = {}) {
    if (escalate) { ms = Math.min(ms * 2 ** state.pauseStreak, AI.maxPauseMs || 3600000); state.pauseStreak++; }
    state.pausedUntil = Date.now() + ms;
    state.pauseReason = reason;
    if (state.resumeTimer) clearTimeout(state.resumeTimer);
    state.resumeTimer = setTimeout(() => { state.resumeTimer = null; reloadKey(); log.info('IA : reprise automatique après la pause.'); notifyResume(); }, ms + 250);
    if (state.resumeTimer.unref) state.resumeTimer.unref();
    log.warn(`IA en pause ${Math.round(ms / 1000)} s (reprise automatique) : ${reason}`);
}
function succeeded() { state.lastOkAt = Date.now(); state.lastError = null; state.pauseStreak = 0; }
function resume() { state.pausedUntil = 0; state.pauseStreak = 0; if (state.resumeTimer) { clearTimeout(state.resumeTimer); state.resumeTimer = null; } notifyResume(); }
const pausedFor = () => Math.max(0, state.pausedUntil - Date.now());
function assertAvailable() {
    if (!configured()) throw httpErr(503, 'L’IA n’est pas configurée : ajoutez la clé FreeModel dans settings.js (ai.apiKey).', 'ai_unconfigured');
    if (state.pausedUntil > Date.now()) throw httpErr(503, `IA indisponible : ${state.pauseReason}`, 'ai_paused', { retryAfter: Math.ceil((state.pausedUntil - Date.now()) / 1000) });
}

async function request(path, { method = 'GET', body, timeoutMs, signal, stream = false } = {}) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(new Error('timeout')), timeoutMs || AI.requestTimeoutMs || 60000);
    const onAbort = () => ctrl.abort(new Error('aborted'));
    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    try {
        const res = await fetch(`${BASE}${path}`, {
            method,
            headers: { Authorization: `Bearer ${AI.apiKey}`, 'Content-Type': 'application/json', Accept: stream ? 'text/event-stream' : 'application/json' },
            body: body ? JSON.stringify(body) : undefined,
            signal: ctrl.signal
        });
        return { res, done: () => { clearTimeout(timer); if (signal) signal.removeEventListener('abort', onAbort); } };
    } catch (e) {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
        const aborted = ctrl.signal.aborted;
        const reason = aborted && ctrl.signal.reason && ctrl.signal.reason.message === 'aborted' ? 'aborted' : aborted ? 'timeout' : 'network';
        throw httpErr(reason === 'aborted' ? 499 : 504, reason === 'timeout' ? 'L’IA n’a pas répondu à temps.' : reason === 'aborted' ? 'Requête interrompue.' : 'FreeModel est injoignable.', `ai_${reason}`);
    }
}

// Appel avec file d'attente et nouvelles tentatives contrôlées.
async function call(path, body, opts = {}) {
    assertAvailable();
    await acquire();
    let handed = false;
    try {
        let attempt = 0;
        for (;;) {
            const { res, done } = await request(path, { method: 'POST', body, timeoutMs: opts.timeoutMs, signal: opts.signal, stream: !!body.stream });
            readRate(res);
            if (res.ok) {
                if (body.stream) { handed = true; return { res, done }; }
                // Corps lu en texte puis analysé : une page HTML ou un corps vide (proxy, passerelle) ne doit jamais
                // remonter en exception brute « Unexpected token » ; c'est une erreur fournisseur, réessayée en nombre limité.
                let raw = '';
                try { raw = await res.text(); } finally { done(); }
                let json = null;
                try { json = raw ? JSON.parse(raw) : null; } catch (e) { json = null; }
                if (!json || typeof json !== 'object') {
                    state.failures++;
                    const ctype = String(res.headers.get('content-type') || 'inconnu').split(';')[0];
                    state.lastError = { at: Date.now(), status: res.status, code: 'bad_response', message: `Réponse non JSON du fournisseur IA (${ctype}).` };
                    log.warn(`FreeModel : réponse non JSON (${ctype}, ${raw.length} octets), tentative ${attempt + 1}/${(AI.maxRetries ?? 2) + 1}.`);
                    if (attempt < (AI.maxRetries ?? 2) && !(opts.signal && opts.signal.aborted)) { attempt++; await sleep(Math.min(1500 * 2 ** attempt, 10000)); continue; }
                    throw httpErr(502, 'Le service IA a renvoyé une réponse illisible. Réessayez dans un instant.', 'ai_bad_response');
                }
                state.calls++; succeeded();
                if (json && json.usage) state.tokens += json.usage.total_tokens || 0;
                return { json };
            }
            const err = await res.json().catch(() => null);
            done();
            const d = describe(res.status, err);
            state.failures++; state.lastError = { at: Date.now(), status: res.status, ...d };
            const retryAfter = Number(res.headers.get('retry-after')) || 0;
            if (res.status === 402) pause(AI.quotaPauseMs || 5 * 60000, d.message, { escalate: true });
            if (res.status === 401) pause(10 * 60000, d.message, { escalate: true });
            if (res.status === 503 && retryAfter >= 300) pause(retryAfter * 1000, d.message);
            const retriable = [429, 502, 503, 529].includes(res.status);
            if (retriable && attempt < (AI.maxRetries ?? 2) && !(opts.signal && opts.signal.aborted)) {
                attempt++;
                const wait = Math.min(retryAfter ? retryAfter * 1000 : 1500 * 2 ** attempt, 20000);
                await sleep(wait);
                continue;
            }
            throw httpErr(res.status === 429 ? 429 : 502, d.message, `ai_${d.code}`, { providerStatus: res.status, ...(retryAfter || pausedFor() ? { retryAfter: retryAfter || Math.ceil(pausedFor() / 1000) } : {}) });
        }
    } finally { if (!handed) release(); }
}

// ---------- Modèles ----------
async function listModels({ fresh = false } = {}) {
    if (!configured()) return [];
    if (fresh) modelsCache.delete('models');
    return modelsCache.wrap('models', async () => {
        const { res, done } = await request('/models', { timeoutMs: 20000 });
        let json;
        try { json = await res.json().catch(() => null); } finally { done(); }
        if (!res.ok) { const d = describe(res.status, json); if (res.status === 401) pause(10 * 60000, d.message, { escalate: true }); throw httpErr(502, d.message, `ai_${d.code}`, { providerStatus: res.status }); }
        return ((json && json.data) || []).filter((m) => m && m.id && (!m.type || m.type === 'chat')).map((m) => ({
            id: String(m.id), name: m.name || m.id, description: m.description || '', ownedBy: m.owned_by || null,
            contextWindow: m.context_window || null, capabilities: Array.isArray(m.capabilities) ? m.capabilities : [],
            pricing: m.pricing || null
        }));
    });
}
async function getModel(id) { return (await listModels()).find((m) => m.id === id) || null; }

// Modèle effectif : demandé (s'il existe) > global plateforme > settings > premier modèle compatible.
async function resolveModel(preferred, { needTools = false, needJson = false } = {}) {
    const models = await listModels();
    if (!models.length) throw httpErr(503, 'Aucun modèle n’est disponible chez FreeModel pour cette clé.', 'ai_no_model');
    const fits = (m) => m && (!needTools || !m.capabilities.length || m.capabilities.includes('tools'));
    for (const id of [preferred, platform.get('aiModel'), AI.defaultModel]) {
        if (!id) continue;
        const m = models.find((x) => x.id === id);
        if (fits(m)) return { model: m.id, json: !needJson || m.capabilities.includes('json_mode') };
    }
    const m = models.find(fits) || models[0];
    return { model: m.id, json: !needJson || m.capabilities.includes('json_mode') };
}

// ---------- Complétions ----------
async function chat({ model, messages, tools, toolChoice, json = false, temperature, maxTokens, timeoutMs, signal }) {
    const body = { model, messages, max_tokens: Math.max(2048, maxTokens || AI.replyMaxTokens || 2048), temperature: temperature ?? AI.temperature ?? 0.6 };
    if (tools && tools.length) { body.tools = tools; body.tool_choice = toolChoice || 'auto'; }
    if (json) body.response_format = { type: 'json_object' };
    const { json: out } = await call('/chat/completions', body, { timeoutMs, signal });
    const choice = out && out.choices && out.choices[0];
    if (!choice || !choice.message) throw httpErr(502, 'Réponse de l’IA vide ou incomplète.', 'ai_empty');
    return {
        message: choice.message,
        content: typeof choice.message.content === 'string' ? choice.message.content : '',
        toolCalls: choice.message.tool_calls || [],
        finishReason: choice.finish_reason,
        truncated: choice.finish_reason === 'length',
        usage: out.usage || null,
        model: out.model || model
    };
}

// Génération structurée : JSON demandé, analysé et validé côté serveur (FreeModel ne valide pas la sortie).
// En cas de sortie non conforme : un tour de correction est envoyé (message précis, sans recopier de données sensibles),
// le nombre de tentatives est borné et chaque échec est journalisé avec sa cause. Aucune sortie non validée n'est renvoyée.
function why(r, data, checkErr) {
    if (r.truncated) return 'réponse tronquée (limite de longueur atteinte)';
    if (!r.content || !String(r.content).trim()) return 'réponse vide';
    if (!data) return 'texte qui n’est pas un JSON valide';
    if (Array.isArray(data)) return 'tableau JSON au lieu d’un objet';
    if (checkErr) return `structure inattendue (${String(checkErr.message || checkErr).slice(0, 80)})`;
    return 'champs attendus absents ou mal typés';
}
async function structured({ purpose = 'builder', model, system, user, temperature = 0.8, check, attempts = 2, shape }) {
    const pref = model || platform.get('builderModel') || null;
    const { model: m, json } = await resolveModel(pref, { needJson: true });
    const max = Math.max(1, Math.min(3, attempts));
    const messages = [
        { role: 'system', content: `${system}\nRéponds uniquement avec un objet JSON valide, sans texte autour, sans balises Markdown.${shape ? `\nForme attendue : ${shape}` : ''}` },
        { role: 'user', content: user }
    ];
    let lastErr = null;
    for (let i = 0; i < max; i++) {
        let r;
        try { r = await chat({ model: m, json, temperature: i ? Math.min(temperature, 0.4) : temperature, messages }); }
        catch (e) { lastErr = e; if (e.status === 429 || e.code === 'ai_paused') throw e; log.warn(`IA structurée (${purpose}) : appel en échec, tentative ${i + 1}/${max} : ${e.message}`); continue; }
        const data = parseJsonLoose(r.content);
        let ok = false, checkErr = null;
        if (data && typeof data === 'object' && !Array.isArray(data)) {
            try { ok = !check || !!check(data); } catch (e) { checkErr = e; }
        }
        if (ok) { if (i) log.info(`IA structurée (${purpose}) : sortie valide après ${i + 1} tentatives.`); return { data, model: r.model, usage: r.usage }; }
        const reason = why(r, data, checkErr);
        log.warn(`IA structurée (${purpose}) : ${reason}, tentative ${i + 1}/${max}.`);
        lastErr = httpErr(502, 'L’IA a renvoyé une réponse inexploitable. Réessayez dans un instant.', 'ai_bad_json', { reason });
        if (i + 1 < max) {
            messages.push({ role: 'assistant', content: String(r.content || '').slice(0, 4000) });
            messages.push({ role: 'user', content: `Ta réponse précédente est inutilisable : ${reason}. Renvoie uniquement l’objet JSON complet et valide demandé${r.truncated ? ', plus court' : ''}, sans aucun texte autour.` });
        }
    }
    throw lastErr;
}

// Diffusion en continu : appelle onDelta(texte) au fil de l'eau ; renvoie le texte complet.
async function chatStream({ model, messages, temperature, maxTokens, signal, onDelta }) {
    const body = { model, messages, stream: true, max_tokens: Math.max(2048, maxTokens || AI.replyMaxTokens || 2048), temperature: temperature ?? AI.temperature ?? 0.6 };
    const { res, done } = await call('/chat/completions', body, { timeoutMs: AI.streamTimeoutMs || 180000, signal });
    let text = '', finish = null, usage = null, buffer = '';
    try {
        const decoder = new TextDecoder();
        for await (const chunk of res.body) {
            buffer += decoder.decode(chunk, { stream: true });
            let idx;
            while ((idx = buffer.indexOf('\n')) !== -1) {
                const line = buffer.slice(0, idx).trim();
                buffer = buffer.slice(idx + 1);
                if (!line.startsWith('data:')) continue; // commentaires « : ping » et lignes event:
                const data = line.slice(5).trim();
                if (data === '[DONE]') { finish = finish || 'stop'; continue; }
                let j; try { j = JSON.parse(data); } catch (e) { continue; }
                if (j.error) throw httpErr(502, describe(j.error.code || 502, j).message, 'ai_stream_error');
                const c = j.choices && j.choices[0];
                if (c && c.delta && typeof c.delta.content === 'string' && c.delta.content) { text += c.delta.content; onDelta && onDelta(c.delta.content); }
                if (c && c.finish_reason) finish = c.finish_reason;
                if (j.usage) usage = j.usage;
            }
        }
        state.calls++; succeeded();
        if (usage) state.tokens += usage.total_tokens || 0;
    } catch (e) {
        if (e.status) throw e;
        throw httpErr(504, signal && signal.aborted ? 'Diffusion interrompue.' : 'Diffusion de la réponse interrompue.', 'ai_stream_interrupted', { partial: text });
    } finally { done(); release(); }
    return { content: text, finishReason: finish, truncated: !finish || finish === 'length', usage };
}

function status() {
    return {
        configured: configured(), baseUrl: BASE,
        paused: state.pausedUntil > Date.now() ? { until: state.pausedUntil, reason: state.pauseReason } : null,
        active: state.active, queued: state.queue.length, maxConcurrent: AI.maxConcurrent || 3,
        calls: state.calls, failures: state.failures, tokens: state.tokens, lastOkAt: state.lastOkAt || null,
        lastError: state.lastError, rate: state.rate,
        globalModel: platform.get('aiModel') || AI.defaultModel || null, builderModel: platform.get('builderModel') || null
    };
}

module.exports = { configured, listModels, getModel, resolveModel, chat, chatStream, structured, status, resume, onResume, pausedFor };
