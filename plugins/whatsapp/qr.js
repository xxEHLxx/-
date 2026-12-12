'use strict';

// Rendu SVG du QR de liaison WhatsApp (encodeur de qrcode-terminal, sans dépendance supplémentaire).
const QRCode = require('qrcode-terminal/vendor/QRCode');
const QRErrorCorrectLevel = require('qrcode-terminal/vendor/QRCode/QRErrorCorrectLevel');

// Renvoie un SVG autonome (modules noirs sur fond blanc, marge de 4 modules exigée par les lecteurs).
function toSvg(text) {
    const qr = new QRCode(-1, QRErrorCorrectLevel.M);
    qr.addData(String(text));
    qr.make();
    const n = qr.getModuleCount();
    const m = 4;
    const size = n + m * 2;
    let d = '';
    for (let y = 0; y < n; y++) {
        let x = 0;
        while (x < n) {
            if (!qr.modules[y][x]) { x++; continue; }
            let run = 1;
            while (x + run < n && qr.modules[y][x + run]) run++;
            d += `M${x + m} ${y + m}h${run}v1h-${run}z`;
            x += run;
        }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#0b1410"/></svg>`;
}
const toDataUrl = (text) => `data:image/svg+xml;base64,${Buffer.from(toSvg(text)).toString('base64')}`;

module.exports = { toSvg, toDataUrl };
