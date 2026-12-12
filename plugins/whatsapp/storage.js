'use strict';

/**
 * Stockage des sessions WhatsApp.
 * - format natif du fork : useMultiFileAuthState(dossier) (écritures atomiques, creds synchronisés sur disque) ;
 * - reprise des sessions de l'ancien KEWA : dossiers sessions/KEWA-xx/<numéro> rapatriés, fichiers chiffrés « KEWA1: »
 *   déchiffrés une seule fois avec security.sessionKey (sinon le fork les mettrait en quarantaine) ;
 * - sauvegarde chiffrée unique de creds.json par numéro, restaurée seulement si creds.json a disparu ;
 * - suppression UNIQUEMENT sur action explicite de l'utilisateur (déconnexion du numéro ou nouvel appairage d'une session non enregistrée).
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const settings = require('../../settings');
const { log, cleanNum } = require('../core/util');

const ROOT = path.resolve(__dirname, '..', '..');
const SESSIONS = path.resolve(ROOT, settings.whatsapp.sessionsDir || 'sessions');
const BACKUPS = path.resolve(ROOT, settings.whatsapp.backupsDir || 'sessions/.backups');
const DIR_MODE = settings.security.dirMode || 0o700;
const FILE_MODE = settings.security.fileMode || 0o600;

// Même dérivation de clé que l'ancien KEWA (compatibilité des fichiers chiffrés existants).
const LEGACY_KEY = crypto.createHash('sha256').update(String(settings.security.sessionKey || settings.auth.jwtSecret)).digest();
const SEAL = 'KEWA1:';
function sealText(text) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', LEGACY_KEY, iv);
    const enc = Buffer.concat([c.update(Buffer.from(String(text), 'utf8')), c.final()]);
    return SEAL + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function openSealed(text) {
    const t = String(text);
    if (!t.startsWith(SEAL)) return t;
    const raw = Buffer.from(t.slice(SEAL.length), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', LEGACY_KEY, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

const mkdir = (dir) => { try { fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE }); fs.chmodSync(dir, DIR_MODE); } catch (e) { /* existe */ } };
const sessionDir = (number) => path.join(SESSIONS, cleanNum(number));
const backupFile = (number) => path.join(BACKUPS, `${cleanNum(number)}.bak`);

function writeAtomicSync(file, content) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, content, { mode: FILE_MODE });
    fs.renameSync(tmp, file);
}

// Déchiffre une fois les fichiers « KEWA1: » d'une session (lecture des premiers octets seulement).
function unsealDirectory(dir) {
    let converted = 0;
    let entries = [];
    try { entries = fs.readdirSync(dir); } catch (e) { return 0; }
    const head = Buffer.alloc(SEAL.length);
    for (const f of entries) {
        if (!f.endsWith('.json')) continue;
        const p = path.join(dir, f);
        let n = 0;
        try { const fd = fs.openSync(p, 'r'); try { n = fs.readSync(fd, head, 0, head.length, 0); } finally { fs.closeSync(fd); } } catch (e) { continue; }
        if (head.toString('utf8', 0, n) !== SEAL) continue;
        try { writeAtomicSync(p, openSealed(fs.readFileSync(p, 'utf8'))); converted++; }
        catch (e) { log.error(`Session ${path.basename(dir)} : fichier ${f} illisible avec security.sessionKey (${e.message}). Fichier conservé tel quel.`); }
    }
    return converted;
}

// Migration de l'ancienne arborescence (nœuds logiques KEWA-xx) : déplacement sans perte, jamais de suppression.
function migrateLegacyLayout() {
    mkdir(SESSIONS); mkdir(BACKUPS);
    let moved = 0, unsealed = 0;
    let entries = [];
    try { entries = fs.readdirSync(SESSIONS, { withFileTypes: true }); } catch (e) { return { moved, unsealed }; }
    for (const e of entries) {
        if (!e.isDirectory() || !/^KEWA-\d+$/i.test(e.name)) continue;
        const nodeDir = path.join(SESSIONS, e.name);
        for (const n of fs.readdirSync(nodeDir)) {
            if (!/^\d{6,16}$/.test(n)) continue;
            const from = path.join(nodeDir, n), to = sessionDir(n);
            if (fs.existsSync(path.join(to, 'creds.json'))) { log.warn(`Session ${n} présente à la fois dans ${e.name} et à la racine : la version racine est utilisée, l’autre est conservée.`); continue; }
            try { if (fs.existsSync(to)) fs.rmSync(to, { recursive: true }); fs.renameSync(from, to); moved++; } catch (err) { log.error(`Migration de la session ${n} impossible :`, err.message); }
        }
    }
    for (const n of listLocal()) unsealed += unsealDirectory(sessionDir(n));
    if (moved || unsealed) log.info(`Sessions WhatsApp reprises : ${moved} dossier(s) déplacé(s), ${unsealed} fichier(s) convertis au format du fork.`);
    return { moved, unsealed };
}

function listLocal() {
    try {
        return fs.readdirSync(SESSIONS).filter((d) => /^\d{6,16}$/.test(d) && fs.existsSync(path.join(SESSIONS, d, 'creds.json')));
    } catch (e) { return []; }
}
function readCreds(number) {
    try { return JSON.parse(openSealed(fs.readFileSync(path.join(sessionDir(number), 'creds.json'), 'utf8'))); } catch (e) { return null; }
}
const isRegistered = (creds) => !!(creds && creds.registered && creds.me && creds.me.id);
const isPaired = (creds) => !!(creds && creds.me && creds.me.id && creds.account);

// Restaure creds.json depuis la sauvegarde si (et seulement si) il a disparu.
function restoreIfMissing(number) {
    const dir = sessionDir(number);
    const creds = path.join(dir, 'creds.json');
    if (fs.existsSync(creds)) return false;
    const bak = backupFile(number);
    if (!fs.existsSync(bak)) return false;
    try {
        mkdir(dir);
        writeAtomicSync(creds, openSealed(fs.readFileSync(bak, 'utf8')));
        log.warn(`Session ${number} : creds.json absent, restauré depuis la sauvegarde chiffrée.`);
        return true;
    } catch (e) { log.error(`Restauration de ${number} impossible :`, e.message); return false; }
}
const lastBackup = new Map();
async function backup(number) {
    try {
        const content = await fsp.readFile(path.join(sessionDir(number), 'creds.json'), 'utf8');
        const parsed = JSON.parse(content);
        if (!isPaired(parsed)) return false; // seule une session appairée mérite une sauvegarde
        const sha = crypto.createHash('sha256').update(content).digest('hex');
        if (lastBackup.get(number) === sha) return false;
        mkdir(BACKUPS);
        writeAtomicSync(backupFile(number), sealText(content));
        lastBackup.set(number, sha);
        return true;
    } catch (e) { return false; }
}

// Suppression explicite (action utilisateur uniquement).
function removeSession(number, { keepBackup = false } = {}) {
    const dir = sessionDir(number);
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { log.error(`Suppression de la session ${number} :`, e.message); }
    if (!keepBackup) { try { fs.rmSync(backupFile(number), { force: true }); } catch (e) { /* absent */ } }
    lastBackup.delete(number);
}

// Verrou de processus : deux processus sur les mêmes sessions provoqueraient des conflits (440) en boucle.
const LOCK = path.join(SESSIONS, '.kewa.lock');
function acquireProcessLock() {
    mkdir(SESSIONS);
    try {
        const pid = parseInt(fs.readFileSync(LOCK, 'utf8'), 10);
        if (pid && pid !== process.pid) {
            try { process.kill(pid, 0); return { ok: false, pid }; } catch (e) { /* processus disparu */ }
        }
    } catch (e) { /* pas de verrou */ }
    fs.writeFileSync(LOCK, String(process.pid), { mode: FILE_MODE });
    const release = () => { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.unlinkSync(LOCK); } catch (e) { /* ignoré */ } };
    process.on('exit', release);
    return { ok: true };
}

module.exports = { SESSIONS, sessionDir, migrateLegacyLayout, listLocal, readCreds, isRegistered, isPaired, restoreIfMissing, backup, removeSession, unsealDirectory, mkdir, acquireProcessLock };
