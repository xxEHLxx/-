'use strict';

const crypto = require('crypto');
const settings = require('../../settings');

// ---- Mots de passe : scrypt (N=2^15) avec sel aléatoire ; comparaison à temps constant ----
const SCRYPT = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
function hashPassword(password) {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16);
        crypto.scrypt(String(password).normalize('NFKC'), salt, 32, SCRYPT, (err, key) => {
            if (err) return reject(err);
            resolve(`scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${key.toString('base64')}`);
        });
    });
}
function verifyPassword(password, stored) {
    return new Promise((resolve) => {
        const parts = String(stored || '').split('$');
        if (parts.length !== 6 || parts[0] !== 'scrypt') return resolve(false);
        const [, N, r, p, saltB64, keyB64] = parts;
        const expected = Buffer.from(keyB64, 'base64');
        crypto.scrypt(String(password).normalize('NFKC'), Buffer.from(saltB64, 'base64'), expected.length,
            { N: Number(N), r: Number(r), p: Number(p), maxmem: SCRYPT.maxmem }, (err, key) => {
                if (err) return resolve(false);
                resolve(key.length === expected.length && crypto.timingSafeEqual(key, expected));
            });
    });
}

// ---- Chiffrement des secrets au repos (secret TOTP) : AES-256-GCM ----
const KEY = crypto.createHash('sha256').update(`${settings.security.sessionKey || settings.auth.jwtSecret}:kewa-secrets`).digest();
function seal(text) {
    const iv = crypto.randomBytes(12);
    const c = crypto.createCipheriv('aes-256-gcm', KEY, iv);
    const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
    return `S1:${Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64')}`;
}
function unseal(text) {
    const t = String(text || '');
    if (!t.startsWith('S1:')) return null;
    const raw = Buffer.from(t.slice(3), 'base64');
    const d = crypto.createDecipheriv('aes-256-gcm', KEY, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
}

// ---- TOTP (RFC 6238, SHA-1, 6 chiffres, pas de 30 s) ----
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(buf) {
    let bits = 0, value = 0, out = '';
    for (const byte of buf) {
        value = (value << 8) | byte; bits += 8;
        while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
    }
    if (bits > 0) out += B32[(value << (5 - bits)) & 31];
    return out;
}
function base32Decode(str) {
    const s = String(str).toUpperCase().replace(/[^A-Z2-7]/g, '');
    let bits = 0, value = 0;
    const out = [];
    for (const ch of s) {
        value = (value << 5) | B32.indexOf(ch); bits += 5;
        if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
    }
    return Buffer.from(out);
}
function hotp(secret, counter) {
    const buf = Buffer.alloc(8);
    buf.writeBigUInt64BE(BigInt(counter));
    const h = crypto.createHmac('sha1', base32Decode(secret)).update(buf).digest();
    const off = h[h.length - 1] & 0xf;
    const code = ((h[off] & 0x7f) << 24) | (h[off + 1] << 16) | (h[off + 2] << 8) | h[off + 3];
    return String(code % 1e6).padStart(6, '0');
}
function newTotpSecret() { return base32Encode(crypto.randomBytes(20)); }
// Retourne le pas utilisé (pour refuser le rejeu) ou -1.
function verifyTotp(secret, code, lastStep = -1) {
    const c = String(code || '').replace(/\s+/g, '');
    if (!/^\d{6}$/.test(c)) return -1;
    const step = Math.floor(Date.now() / 30000);
    for (const d of [0, -1, 1]) {
        const s = step + d;
        if (s <= lastStep) continue;
        const expected = hotp(secret, s);
        if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(c))) return s;
    }
    return -1;
}
function totpUri(secret, email) {
    const issuer = settings.auth.totpIssuer || 'KEWA';
    return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email || 'compte')}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

module.exports = { hashPassword, verifyPassword, seal, unseal, newTotpSecret, verifyTotp, totpUri, hotp };
