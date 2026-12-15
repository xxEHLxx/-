/**
 * Journalisation structurée (JSON sur stdout/stderr), avec masquage des secrets.
 */
import settings from '../settings.js';

const LEVELS = { debug: 10, info: 20, warn: 30, error: 40 };
const threshold = LEVELS[settings.logging.level] ?? LEVELS.info;
const SECRET_KEY = /pass(word)?|secret|token|authorization|cookie|api[-_]?key|service[-_]?role|signature|x-amz-/i;
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function redact(value, depth = 0) {
  if (value == null || depth > 5) return value;
  if (typeof value === 'string') return value.replace(EMAIL, '[email]').slice(0, 2000);
  if (value instanceof Error) {
    return { name: value.name, message: redact(value.message), code: value.code, status: value.status, stack: settings.isProduction ? undefined : value.stack };
  }
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => redact(v, depth + 1));
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = SECRET_KEY.test(k) ? '[redacted]' : redact(v, depth + 1);
    return out;
  }
  return value;
}

function write(level, msg, data) {
  if (LEVELS[level] < threshold) return;
  const entry = { t: new Date().toISOString(), level, msg, ...(data ? redact(data) : {}) };
  const line = JSON.stringify(entry);
  if (LEVELS[level] >= LEVELS.warn) process.stderr.write(line + '\n');
  else process.stdout.write(line + '\n');
}

export const log = {
  debug: (msg, data) => write('debug', msg, data),
  info: (msg, data) => write('info', msg, data),
  warn: (msg, data) => write('warn', msg, data),
  error: (msg, data) => write('error', msg, data),
  child(bound) {
    return {
      debug: (m, d) => write('debug', m, { ...bound, ...d }),
      info: (m, d) => write('info', m, { ...bound, ...d }),
      warn: (m, d) => write('warn', m, { ...bound, ...d }),
      error: (m, d) => write('error', m, { ...bound, ...d }),
    };
  },
};

export { redact };
