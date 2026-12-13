'use strict';

/**
 * Stockage des sessions WhatsApp (Baileys 7.2.0, appareil lié).
 * - un dossier isolé par numéro : <sessionsDir>/<numéro>/creds.json + une clé Signal par fichier ;
 * - lecture/écriture par l'état d'authentification fichier de Baileys (écriture atomique .tmp + rename, copie .bak
 *   relue en cas de fichier tronqué, verrou par fichier). SQLite (useSqliteAuthState) n'est volontairement pas utilisé :
 *   Supabase reste l'unique base et aucun moteur de base locale n'est ajouté ;
 * - dossiers en 0700 et fichiers en 0600 : les clés ne sont lisibles que par l'utilisateur du processus ;
 * - une copie chiffrée (AES-256-GCM, security.sessionKey) de creds.json est gardée dès que la liaison est établie,
 *   et restaurée seulement si creds.json et sa copie .bak ont disparu ou sont illisibles ;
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
const SESSIONS = path.resolve(ROOT, W.sessionsDir || 'sessions/baileys');
const BACKUPS = path.resolve(ROOT, W.backupsDir || path.join(W.sessionsDir || 'sessions/baileys', '.backups'));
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
const credsFile = (number) => path.join(sessionDir(number), 'creds.json');
const backupFile = (number) => path.join(BACKUPS, `${cleanNum(number)}.creds.bak`);

function writeAtomicSync(file, content) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, content, { mode: FILE_MODE });
    fs.renameSync(tmp, file);
}
function parseFile(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return null; } }

// creds.json (ou sa copie .bak écrite par Baileys pendant une écriture interrompue).
function readCreds(number) { return parseFile(credsFile(number)) || parseFile(`${credsFile(number)}.bak`); }
// Liée = WhatsApp a signé l'identité de cet appareil compagnon (pair-success). Un code demandé mais jamais saisi
// renseigne creds.me sans « account » : ce n'est pas une liaison.
const isLinkedCreds = (creds) => !!(creds && creds.me && creds.me.id && creds.account);
const isLinked = (number) => isLinkedCreds(readCreds(number));

function prepare(number) {
    mkdir(SESSIONS);
    mkdir(sessionDir(number));
    restoreIfBroken(number);
}

// Restaure creds.json depuis la copie chiffrée si ni creds.json ni creds.json.bak ne se lisent plus.
function restoreIfBroken(number) {
    if (readCreds(number)) return false;
    const bak = backupFile(number);
    if (!fs.existsSync(bak)) return false;
    try {
        writeAtomicSync(credsFile(number), openSealed(fs.readFileSync(bak, 'utf8')));
        log.warn(`Session ${cleanNum(number)} : identifiants absents ou illisibles, restaurés depuis la copie chiffrée.`);
        return true;
    } catch (e) { log.error(`Restauration de la session ${cleanNum(number)} impossible :`, e.message); return false; }
}

const lastBackup = new Map();
async function backup(number) {
    try {
        const content = await fsp.readFile(credsFile(number), 'utf8');
        if (!isLinkedCreds(JSON.parse(content))) return false; // seule une session liée mérite une copie
        const sha = crypto.createHash('sha256').update(content).digest('hex');
        if (lastBackup.get(number) === sha) return false;
        mkdir(BACKUPS);
        writeAtomicSync(backupFile(number), sealText(content));
        lastBackup.set(number, sha);
        return true;
    } catch (e) { return false; }
}

// Resserre les droits des fichiers écrits par Baileys (créés avec l'umask du processus).
function tighten(number) {
    const dir = sessionDir(number);
    try {
        fs.chmodSync(dir, DIR_MODE);
        for (const f of fs.readdirSync(dir)) { try { fs.chmodSync(path.join(dir, f), FILE_MODE); } catch (e) { /* fichier en cours de rotation */ } }
    } catch (e) { /* dossier absent */ }
}

function listLinked() {
    try { return fs.readdirSync(SESSIONS).filter((d) => /^\d{6,16}$/.test(d) && isLinked(d)); } catch (e) { return []; }
}

// Suppression explicite (action utilisateur uniquement).
function removeSession(number, { keepBackup = false } = {}) {
    try { fs.rmSync(sessionDir(number), { recursive: true, force: true }); } catch (e) { log.error(`Suppression de la session ${cleanNum(number)} :`, e.message); }
    if (!keepBackup) { try { fs.rmSync(backupFile(number), { force: true }); } catch (e) { /* absent */ } }
    lastBackup.delete(cleanNum(number));
}

// Verrou de processus : deux processus sur les mêmes sessions se déconnecteraient mutuellement (code 440) en boucle.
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
    return { ok: true };
}
function releaseProcessLock() { try { if (fs.readFileSync(LOCK, 'utf8') === String(process.pid)) fs.unlinkSync(LOCK); } catch (e) { /* ignoré */ } }

// Anciennes sessions Whalibmob : format incompatible avec Baileys, conservées telles quelles (jamais supprimées).
function legacySessions() {
    const dir = path.resolve(ROOT, 'sessions/whalibmob');
    try { return fs.readdirSync(dir).filter((d) => /^\d{6,16}$/.test(d)); } catch (e) { return []; }
}

module.exports = { SESSIONS, sessionDir, prepare, readCreds, isLinked, isLinkedCreds, backup, tighten, listLinked, removeSession, acquireProcessLock, releaseProcessLock, legacySessions };
