'use strict';

/**
 * Stockage des sessions WhatsApp (format natif Whalibmob, mode compagnon WhatsApp Web).
 * - un dossier par numéro : <sessionsDir>/<numéro>/<numéro>.web*.json, écrit par Whalibmob lui-même ;
 * - dossiers en 0700 : les clés ne sont lisibles que par l'utilisateur du processus ;
 * - Whalibmob réécrit <numéro>.web.json sans écriture atomique : une copie chiffrée (security.sessionKey) de ce
 *   fichier est gardée dès que la liaison est établie, et restaurée seulement si le fichier a disparu ou est illisible ;
 * - suppression UNIQUEMENT sur action explicite de l'utilisateur (retrait du numéro ou nouvelle liaison demandée).
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const settings = require('../../settings');
const { log, cleanNum } = require('../core/util');

const ROOT = path.resolve(__dirname, '..', '..');
const W = settings.whatsapp;
const SESSIONS = path.resolve(ROOT, W.sessionsDir || 'sessions/whalibmob');
const BACKUPS = path.resolve(ROOT, W.backupsDir || 'sessions/whalibmob/.backups');
const DIR_MODE = settings.security.dirMode || 0o700;
const FILE_MODE = settings.security.fileMode || 0o600;

const KEY = crypto.createHash('sha256').update(String(settings.security.sessionKey || settings.auth.jwtSecret)).digest();
const SEAL = 'KEWA1:';
function sealText(text) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
    const enc = Buffer.concat([c.update(Buffer.from(String(text), 'utf8')), c.final()]);
    return SEAL + Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function openSealed(text) {
    const t = String(text);
    if (!t.startsWith(SEAL)) return t;
    const raw = Buffer.from(t.slice(SEAL.length), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

const mkdir = (dir) => { try { fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE }); fs.chmodSync(dir, DIR_MODE); } catch (e) { /* existe */ } };
const sessionDir = (number) => path.join(SESSIONS, cleanNum(number));
const storeFile = (number) => path.join(sessionDir(number), `${cleanNum(number)}.web.json`);
const backupFile = (number) => path.join(BACKUPS, `${cleanNum(number)}.web.bak`);

function writeAtomicSync(file, content) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, content, { mode: FILE_MODE });
    fs.renameSync(tmp, file);
}

function readStore(number) {
    try { return JSON.parse(fs.readFileSync(storeFile(number), 'utf8')); } catch (e) { return null; }
}
// Une session est liée quand WhatsApp a attribué un emplacement d'appareil compagnon à ce dossier.
const isLinked = (store) => !!(store && store.registered && store.me && store.me.id);

function prepare(number) {
    mkdir(SESSIONS);
    mkdir(sessionDir(number));
    restoreIfBroken(number);
}

// Restaure <numéro>.web.json depuis la copie chiffrée s'il a disparu ou ne se lit plus (écriture interrompue).
function restoreIfBroken(number) {
    const file = storeFile(number);
    let broken = !fs.existsSync(file);
    if (!broken) { try { JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { broken = true; } }
    if (!broken) return false;
    const bak = backupFile(number);
    if (!fs.existsSync(bak)) return false;
    try {
        writeAtomicSync(file, openSealed(fs.readFileSync(bak, 'utf8')));
        log.warn(`Session ${cleanNum(number)} : fichier de liaison absent ou illisible, restauré depuis la copie chiffrée.`);
        return true;
    } catch (e) { log.error(`Restauration de la session ${cleanNum(number)} impossible :`, e.message); return false; }
}

const lastBackup = new Map();
async function backup(number) {
    try {
        const content = await fsp.readFile(storeFile(number), 'utf8');
        if (!isLinked(JSON.parse(content))) return false; // seule une session liée mérite une copie
        const sha = crypto.createHash('sha256').update(content).digest('hex');
        if (lastBackup.get(number) === sha) return false;
        mkdir(BACKUPS);
        writeAtomicSync(backupFile(number), sealText(content));
        lastBackup.set(number, sha);
        return true;
    } catch (e) { return false; }
}

function listLinked() {
    try { return fs.readdirSync(SESSIONS).filter((d) => /^\d{6,16}$/.test(d) && isLinked(readStore(d))); } catch (e) { return []; }
}

// Suppression explicite (action utilisateur uniquement).
function removeSession(number, { keepBackup = false } = {}) {
    try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch (e) { log.error(`Suppression de la session ${cleanNum(number)} :`, e.message); }
    if (!keepBackup) { try { fs.rmSync(backupFile(number), { force: true }); } catch (e) { /* absent */ } }
    lastBackup.delete(cleanNum(number));
}

// Verrou de processus : deux processus sur les mêmes sessions se déconnecteraient mutuellement en boucle.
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

module.exports = { SESSIONS, sessionDir, prepare, readStore, isLinked, backup, listLinked, removeSession, acquireProcessLock };
