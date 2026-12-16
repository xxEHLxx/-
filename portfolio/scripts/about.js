/**
 * about.js — optional portrait, set in settings.js (identity.photo).
 */
import { settings } from '../settings.js';
import { $, esc } from './utilities.js';

export async function init() {
  const slot = $('[data-photo]');
  const photo = settings.identity.photo;
  if (!slot || !photo?.src) return;
  slot.innerHTML = `<img src="${esc(photo.src)}" alt="${esc(photo.alt || settings.identity.name)}" width="${photo.width || 800}" height="${photo.height || 1000}">`;
  slot.hidden = false;
}
