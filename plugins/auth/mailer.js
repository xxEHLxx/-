'use strict';

// Client SMTP minimal repris de KEWA (STARTTLS ou TLS implicite, AUTH LOGIN, rotation des comptes) : aucune dépendance.
const crypto = require('crypto');
const tls = require('tls');
const net = require('net');
const settings = require('../../settings');
const { log, esc } = require('../core/util');

const ACCOUNTS = ((settings.mail && Array.isArray(settings.mail.accounts)) ? settings.mail.accounts : []).filter((a) => a && a.user && a.pass && a.host);
const FROM_NAME = (settings.mail && settings.mail.fromName) || 'KEWA';
let rotation = 0;

const b64 = (s) => Buffer.from(String(s), 'utf8').toString('base64');
const mimeChunk = (s) => `${b64(s).replace(/(.{76})/g, '$1\r\n')}\r\n`;
const mimeHeader = (s) => (/^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`);

function buildMessage(acc, { to, subject, text, html }) {
    const boundary = `kewa_${crypto.randomBytes(12).toString('hex')}`;
    const domain = String(acc.user).split('@')[1] || 'localhost';
    return [
        `From: ${mimeHeader(FROM_NAME)} <${acc.user}>`,
        `To: <${to}>`,
        `Subject: ${mimeHeader(subject)}`,
        `Date: ${new Date().toUTCString()}`,
        `Message-ID: <${crypto.randomBytes(12).toString('hex')}@${domain}>`,
        'MIME-Version: 1.0',
        'X-Auto-Response-Suppress: All',
        `Content-Type: multipart/alternative; boundary="${boundary}"`,
        '',
        `--${boundary}`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', mimeChunk(text),
        `--${boundary}`, 'Content-Type: text/html; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', mimeChunk(html),
        `--${boundary}--`, ''
    ].join('\r\n');
}

function smtpDeliver(acc, to, message) {
    return new Promise((resolve, reject) => {
        let sock = null, buf = '', waiter = null, finished = false;
        const fail = (e) => { if (finished) return; finished = true; clearTimeout(timer); try { if (sock) sock.destroy(); } catch (x) { /* fermé */ } reject(e); };
        const timer = setTimeout(() => fail(new Error('SMTP : délai dépassé')), 25000);
        const flush = () => {
            if (!waiter) return;
            const lines = buf.split('\r\n');
            for (let i = 0; i < lines.length - 1; i++) {
                if (/^\d{3}( |$)/.test(lines[i])) {
                    const text = lines.slice(0, i + 1).join('\n');
                    buf = lines.slice(i + 1).join('\r\n');
                    const w = waiter; waiter = null;
                    return w.resolve({ code: parseInt(lines[i].slice(0, 3), 10), text });
                }
            }
        };
        const onData = (d) => { buf += d.toString('utf8'); flush(); };
        const onClose = () => { if (waiter) { const w = waiter; waiter = null; w.reject(new Error('SMTP : connexion fermée')); } };
        const attach = (s) => { sock = s; s.on('data', onData); s.on('error', fail); s.on('close', onClose); };
        const read = () => new Promise((res, rej) => { waiter = { resolve: res, reject: rej }; flush(); });
        const cmd = async (line, expect) => {
            sock.write(`${line}\r\n`);
            const r = await read();
            if (!expect.includes(r.code)) throw new Error(`SMTP ${r.code} : ${r.text.split('\n').pop().slice(0, 140)}`);
            return r;
        };
        (async () => {
            const port = Number(acc.port) || 587, implicit = port === 465;
            attach(implicit ? tls.connect({ host: acc.host, port, servername: acc.host }) : net.connect({ host: acc.host, port }));
            const hello = await read();
            if (hello.code !== 220) throw new Error(`SMTP ${hello.code} : accueil refusé`);
            await cmd('EHLO kewa', [250]);
            if (!implicit) {
                await cmd('STARTTLS', [220]);
                const plain = sock;
                plain.removeAllListeners('data'); plain.removeAllListeners('error'); plain.removeAllListeners('close');
                buf = '';
                const secure = tls.connect({ socket: plain, servername: acc.host });
                await new Promise((res, rej) => { secure.once('secureConnect', res); secure.once('error', rej); });
                attach(secure);
                await cmd('EHLO kewa', [250]);
            }
            await cmd('AUTH LOGIN', [334]);
            await cmd(b64(acc.user), [334]);
            await cmd(b64(String(acc.pass).replace(/\s+/g, '')), [235]);
            await cmd(`MAIL FROM:<${acc.user}>`, [250]);
            await cmd(`RCPT TO:<${to}>`, [250, 251]);
            await cmd('DATA', [354]);
            sock.write(`${message.replace(/^\./gm, '..')}\r\n.\r\n`);
            const done = await read();
            if (done.code !== 250) throw new Error(`SMTP ${done.code} : message refusé`);
            try { sock.write('QUIT\r\n'); } catch (x) { /* fermé */ }
            finished = true; clearTimeout(timer);
            try { sock.end(); } catch (x) { /* fermé */ }
            resolve();
        })().catch(fail);
    });
}

async function sendMail({ to, subject, text, html }) {
    if (!ACCOUNTS.length) throw new Error('Aucun compte SMTP configuré (settings.mail.accounts).');
    let lastErr = null;
    for (let i = 0; i < ACCOUNTS.length; i++) {
        const idx = (rotation + i) % ACCOUNTS.length, acc = ACCOUNTS[idx];
        try {
            await smtpDeliver(acc, to, buildMessage(acc, { to, subject, text, html }));
            rotation = (idx + 1) % ACCOUNTS.length;
            return acc.id || String(idx);
        } catch (e) { lastErr = e; log.warn(`SMTP ${acc.id || idx} :`, e.message); }
    }
    throw lastErr || new Error('Envoi impossible.');
}

// ---- Gabarit des e-mails (même identité visuelle que l'application) ----
function layout({ title, intro, facts = [], buttons = [], note, lang = 'fr' }) {
    const factRows = facts.map(([k, v]) => `<tr><td style="padding:8px 0;color:#6b7a70;font-size:13px;width:36%;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;color:#14231b;font-size:13px;font-weight:600;word-break:break-word">${esc(v)}</td></tr>`).join('');
    const btns = buttons.map((b) => `<a href="${esc(b.url)}" style="display:inline-block;margin:0 10px 10px 0;padding:13px 26px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;${b.primary ? 'background:#0f6b4b;border:1px solid #0f6b4b;color:#ffffff' : 'background:#ffffff;border:1px solid #d6ddd8;color:#14231b'}">${esc(b.label)}</a>`).join('');
    const html = `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f3f5f1"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f1"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;font-family:Segoe UI,Roboto,Arial,sans-serif"><tr><td style="padding:0 4px 18px;font-size:18px;font-weight:800;letter-spacing:.16em;color:#0f6b4b">KEWA</td></tr><tr><td style="background:#ffffff;border:1px solid #e3e8e3;border-radius:18px;padding:30px 28px"><h1 style="margin:0 0 12px;font-size:22px;line-height:1.25;color:#14231b;font-weight:700">${esc(title)}</h1><p style="margin:0 0 20px;font-size:14px;line-height:1.7;color:#3f4f45">${esc(intro)}</p>${factRows ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 22px;border-top:1px solid #e3e8e3;border-bottom:1px solid #e3e8e3">${factRows}</table>` : ''}${btns ? `<div style="margin:0 0 8px">${btns}</div>` : ''}${note ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.7;color:#6b7a70">${esc(note)}</p>` : ''}</td></tr><tr><td style="padding:16px 4px 0;font-size:11px;color:#8b978f">KEWA · Marketplace d’agents IA pour WhatsApp</td></tr></table></td></tr></table></body></html>`;
    const text = [title, '', intro, '', ...facts.map(([k, v]) => `${k} : ${v}`), '', ...buttons.map((b) => `${b.label} : ${b.url}`), '', note || ''].join('\n');
    return { html, text };
}

module.exports = { sendMail, layout, configured: () => ACCOUNTS.length > 0 };
