// CAMP CHAOS — account field rules shared by the Worker and the browser UI.
import { containsProfanity } from './profanity.js';

const USERNAME_RE = /^[A-Za-z][A-Za-z0-9_]{2,15}$/;
const DISPLAY_RE = /^[A-Za-z0-9][A-Za-z0-9 _.'-]{0,17}$/;
const RESERVED = new Set([
  'admin', 'administrator', 'owner', 'mod', 'moderator', 'system', 'server', 'campchaos', 'staff', 'root',
  'null', 'undefined', 'recruit', 'support', 'official',
]);

export function usernameError(raw) {
  const u = typeof raw === 'string' ? raw.trim() : '';
  if (!u) return 'Enter a username.';
  if (u.length < 3 || u.length > 16) return 'Username must be 3 to 16 characters.';
  if (!USERNAME_RE.test(u)) return 'Username must start with a letter. Use letters, numbers and _ only.';
  if (RESERVED.has(u.toLowerCase())) return 'That username is reserved. Pick another one.';
  if (containsProfanity(u)) return 'Pick a cleaner username.';
  return '';
}

export function displayNameError(raw) {
  const d = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  if (!d) return 'Enter a display name.';
  if (d.length < 2 || d.length > 18) return 'Display name must be 2 to 18 characters.';
  if (!DISPLAY_RE.test(d)) return 'Display name can use letters, numbers, spaces and _ . - only.';
  if (containsProfanity(d)) return 'Pick a cleaner display name.';
  return '';
}

export function passwordError(raw) {
  if (typeof raw !== 'string' || raw.length < 6) return 'Password must be at least 6 characters.';
  if (raw.length > 128) return 'Password can be at most 128 characters.';
  return '';
}

export function cleanDisplayName(raw) {
  return typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ').slice(0, 18) : '';
}
