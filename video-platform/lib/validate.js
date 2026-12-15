/**
 * Validation stricte des entrées. Chaque fonction retourne la valeur normalisée
 * ou lève une AppError 400 avec un message compréhensible.
 */
import settings from '../settings.js';
import { badRequest } from './errors.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
// Caractères de contrôle (hors \n et \t) et caractères bidirectionnels invisibles utilisés pour tromper l'affichage.
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩​﻿]/g;

export const isUuid = (v) => typeof v === 'string' && UUID.test(v);

export function uuid(v, field = 'identifiant') {
  if (!isUuid(v)) throw badRequest('invalid_id', `${field} invalide.`);
  return v.toLowerCase();
}

export function text(v, { field = 'texte', min = 0, max = 1000, multiline = false, optional = false } = {}) {
  if (v === undefined || v === null) {
    if (optional) return undefined;
    v = '';
  }
  if (typeof v !== 'string') throw badRequest('invalid_input', `Le champ « ${field} » est invalide.`);
  let s = v.normalize('NFC').replace(CONTROL, '');
  s = multiline ? s.replace(/\r\n?/g, '\n').replace(/\n{4,}/g, '\n\n\n').trim() : s.replace(/\s+/g, ' ').trim();
  if (s.length < min) throw badRequest('too_short', min <= 1 ? `Le champ « ${field} » est requis.` : `Le champ « ${field} » doit contenir au moins ${min} caractères.`);
  if (s.length > max) throw badRequest('too_long', `Le champ « ${field} » ne doit pas dépasser ${max} caractères.`);
  return s;
}

export function oneOf(v, allowed, field = 'valeur', fallback) {
  if ((v === undefined || v === null || v === '') && fallback !== undefined) return fallback;
  if (!allowed.includes(v)) throw badRequest('invalid_choice', `Valeur invalide pour « ${field} ».`);
  return v;
}

export function int(v, { field = 'nombre', min = -Infinity, max = Infinity, fallback } = {}) {
  if ((v === undefined || v === null || v === '') && fallback !== undefined) return fallback;
  const n = typeof v === 'number' ? v : Number.parseInt(v, 10);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest('invalid_number', `Valeur numérique invalide pour « ${field} ».`);
  return n;
}

export function num(v, { field = 'nombre', min = -Infinity, max = Infinity } = {}) {
  const n = typeof v === 'number' ? v : Number.parseFloat(v);
  if (!Number.isFinite(n) || n < min || n > max) throw badRequest('invalid_number', `Valeur numérique invalide pour « ${field} ».`);
  return n;
}

export function bool(v, fallback) {
  if (typeof v === 'boolean') return v;
  if (v === undefined && fallback !== undefined) return fallback;
  throw badRequest('invalid_input', 'Valeur booléenne attendue.');
}

export function email(v) {
  const s = text(v, { field: 'adresse e-mail', min: 3, max: 254 }).toLowerCase();
  // Validation pragmatique : partie locale, domaine avec au moins un point, pas d'espace.
  if (!/^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(s) || s.includes('..')) {
    throw badRequest('invalid_email', "L'adresse e-mail n'est pas valide.");
  }
  return s;
}

/** Robustesse du mot de passe : longueur, diversité, motifs triviaux. */
export function passwordStrength(pw, context = []) {
  const cfg = settings.auth.password;
  const problems = [];
  if (typeof pw !== 'string') return { ok: false, problems: ['Mot de passe invalide.'] };
  if (pw.length < cfg.minLength) problems.push(`Au moins ${cfg.minLength} caractères.`);
  if (pw.length > cfg.maxLength) problems.push(`Au plus ${cfg.maxLength} caractères.`);
  const classes = [/[a-z]/, /[A-Z]/, /[0-9]/, /[^A-Za-z0-9]/].filter((r) => r.test(pw)).length;
  if (classes < cfg.minClasses && pw.length < 16) problems.push('Mélangez minuscules, majuscules, chiffres et symboles (ou utilisez une phrase de passe de 16 caractères ou plus).');
  if (/^(.)\1+$/.test(pw) || /(0123|1234|2345|3456|4567|5678|6789|abcd|qwer|azer|password|motdepasse|ondo)/i.test(pw)) {
    problems.push('Évitez les suites et mots trop prévisibles.');
  }
  const lower = pw.toLowerCase();
  for (const c of context.filter((x) => x && x.length >= 4)) {
    if (lower.includes(c.toLowerCase())) { problems.push("N'incluez pas votre identifiant ou votre adresse e-mail."); break; }
  }
  return { ok: problems.length === 0, problems };
}

export function password(v, context) {
  const r = passwordStrength(v, context);
  if (!r.ok) throw badRequest('weak_password', `Mot de passe trop faible : ${r.problems.join(' ')}`, { problems: r.problems });
  return v;
}

export function username(v) {
  const s = text(v, { field: 'identifiant', min: 3, max: 30 }).toLowerCase();
  if (!new RegExp(settings.auth.username.pattern).test(s)) {
    throw badRequest('invalid_username', "L'identifiant doit contenir 3 à 30 caractères : lettres minuscules, chiffres, points, tirets ou soulignés, sans commencer ni finir par un symbole.");
  }
  if (settings.auth.reserved.includes(s)) throw badRequest('reserved_username', 'Cet identifiant est réservé.');
  return s;
}

export function slug(v) {
  const s = text(v, { field: 'adresse de la chaîne', min: 3, max: 40 }).toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(s)) {
    throw badRequest('invalid_slug', "L'adresse de la chaîne doit contenir 3 à 40 caractères : lettres minuscules, chiffres et tirets.");
  }
  if (settings.auth.reserved.includes(s)) throw badRequest('reserved_slug', 'Cette adresse est réservée.');
  return s;
}

export function language(v) {
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string' || !/^[a-z]{2,3}(-[A-Za-z]{2,4})?$/.test(v)) throw badRequest('invalid_language', 'Code de langue invalide.');
  return v;
}

/** Tags : 0 à 15, normalisés en minuscules sans accents ni espaces. */
export function tags(v) {
  if (v === undefined || v === null) return [];
  const arr = Array.isArray(v) ? v : String(v).split(',');
  const out = new Set();
  for (const raw of arr) {
    if (typeof raw !== 'string') continue;
    const t = raw.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/^#/, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
    if (t.length >= 2) out.add(t);
  }
  if (out.size > 15) throw badRequest('too_many_tags', '15 tags au maximum.');
  return [...out];
}

export function page(query, { defaultLimit = 24, maxLimit = 60 } = {}) {
  const limit = int(query.limit, { min: 1, max: maxLimit, fallback: defaultLimit });
  const offset = int(query.offset, { min: 0, max: 10_000, fallback: 0 });
  return { limit, offset };
}
