// CAMP CHAOS — Node server (HTTP + WebSocket realtime, single port). Railway ready.
// Serves the built client and the same API as the Sites Worker: guest sessions,
// username accounts, menu chat with strikes/ban/unban, friends, FFA + 4v4 TDM lobbies.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MAP_COUNT, getMap } from './shared/maps.js';
import { normalizeEquipped } from './shared/cosmetics.js';
import { containsProfanity, censorText } from './shared/profanity.js';
import { usernameError, displayNameError, passwordError, cleanDisplayName } from './shared/validate.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const STORE_FILE = path.join(DATA_DIR, 'chaos.json');
const OWNER_USERNAME = String(process.env.OWNER_USERNAME || '').trim().toLowerCase();

const MAX_HUMANS = 5;
const TDM_MAX_HUMANS = 8;
const TDM_TEAM_SIZE = 4;
const TARGET_OPTIONS = [15, 25, 40];
const ROOM_DURATION = 300;
const MAX_ACTIVE_LOBBIES = 30;
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GUEST_COOKIE = 'chaos_guest';
const SESSION_COOKIE = 'chaos_session';
const SESSION_DAYS = 60;
const PBKDF2_ITER = 100000;
const CHAT_MAX = 240;
const CHAT_FETCH = 60;
const CHAT_KEEP = 200;
const STRIKE_LIMIT = 3;
const BAN_MS = 30 * 24 * 3600 * 1000; // one month
const ONLINE_WINDOW_MS = 150000;

// Realtime limits (same shape as the Sites realtime helper).
const RT_PATH = '/api/realtime';
const RT_TICKET_MS = 30000;
const RT_SESSION_MS = 300000;
const RT_MAX_CONNECTIONS = 128;
const RT_MAX_ROOM_CONNECTIONS = 32;
const RT_MAX_ROOMS = 32;
const RT_MAX_MESSAGE = 16384;
const RT_MAX_PRESENCE = 1024;

let lastCleanup = 0;

// ----------------------------------------------------------------------------- store
function emptyDb() {
  return { guests: {}, accounts: [], sessions: {}, chat: [], strikes: {}, friendships: [], meta: {}, lobbies: [] };
}
fs.mkdirSync(DATA_DIR, { recursive: true });
let db = emptyDb();
try {
  if (fs.existsSync(STORE_FILE)) {
    const raw = JSON.parse(fs.readFileSync(STORE_FILE, 'utf8'));
    if (raw && typeof raw === 'object') db = { ...emptyDb(), ...raw };
  }
} catch (err) {
  console.error('Could not read store, starting fresh:', err.message);
  db = emptyDb();
}
let dirty = false;
function touch() { dirty = true; }
function saveDb() {
  if (!dirty) return;
  dirty = false;
  try {
    const tmp = STORE_FILE + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, STORE_FILE);
  } catch (err) { console.error('Store save failed:', err.message); }
}

// ----------------------------------------------------------------------------- helpers
function cleanText(s, max = 20, fallback = 'Recruit') {
  if (typeof s !== 'string') return fallback;
  const out = censorText(s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max)).trim();
  return out || fallback;
}
function cleanId(v, max = 96) {
  return typeof v === 'string' ? v.replace(/[^\w:.-]/g, '').slice(0, max) : '';
}
function clampInt(v, lo, hi, fallback) {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : fallback;
}
function randomHex(n) { return crypto.randomBytes(n).toString('hex'); }
function makeId() {
  const bytes = crypto.randomBytes(4);
  let out = '';
  for (let i = 0; i < 4; i++) out += ID_CHARS[bytes[i] % ID_CHARS.length];
  return out;
}
function sha256Hex(text) { return crypto.createHash('sha256').update(text).digest('hex'); }
function parseCos(raw) {
  try { return normalizeEquipped(typeof raw === 'string' ? JSON.parse(raw || '{}') : (raw || {})); }
  catch { return normalizeEquipped({}); }
}
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  try { return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b)); } catch { return false; }
}
function derivePassword(password, saltB64, iterations) {
  return crypto.pbkdf2Sync(String(password), Buffer.from(saltB64, 'base64'), iterations || PBKDF2_ITER, 32, 'sha256').toString('base64');
}
function readCookie(req, name) {
  const raw = req.headers.cookie || '';
  const m = raw.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}
function reqIsHttps(req) {
  return req.headers['x-forwarded-proto'] === 'https' || String(process.env.APP_ORIGIN || '').startsWith('https:');
}
function publicHost(req) {
  const xfh = req.headers['x-forwarded-host'];
  if (xfh) return String(xfh).split(',')[0].trim();
  if (req.headers['x-forwarded-proto'] && req.headers.origin) {
    try { const oh = new URL(req.headers.origin).host; if (oh) return oh; } catch { /* ignore */ }
  }
  return req.headers.host || 'localhost';
}
// Same-origin check for writes: the Origin host must match the request host, the forwarded host,
// the configured APP_ORIGIN, or come through a TLS proxy that rewrites Host (cookies are SameSite=Lax).
function originAllowed(req) {
  const origin = req.headers.origin;
  if (!origin) return true;
  let oh;
  try { oh = new URL(origin).host; } catch { return false; }
  const candidates = [req.headers.host, req.headers['x-forwarded-host'] ? String(req.headers['x-forwarded-host']).split(',')[0].trim() : '', String(process.env.APP_ORIGIN || '')];
  for (const c of candidates) {
    if (!c) continue;
    try { if (new URL(c.includes('://') ? c : 'http://' + c).host === oh) return true; } catch { /* ignore */ }
  }
  return !!req.headers['x-forwarded-proto'];
}
function guestCookieHeader(gid, req) {
  return GUEST_COOKIE + '=' + gid + '; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax' + (reqIsHttps(req) ? '; Secure' : '');
}
function sessionCookieHeader(token, req) {
  return SESSION_COOKIE + '=' + token + '; Path=/; Max-Age=' + (SESSION_DAYS * 86400) + '; HttpOnly; SameSite=Lax' + (reqIsHttps(req) ? '; Secure' : '');
}
function clearSessionCookieHeader(req) {
  return SESSION_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' + (reqIsHttps(req) ? '; Secure' : '');
}

function jsonRes(data, status = 200, cookies = []) {
  if (dirty) saveDb();
  const list = (cookies || []).filter(Boolean);
  return { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', ...(list.length ? { 'Set-Cookie': list } : {}) }, body: JSON.stringify(data) };
}

function publicAccount(row, isOwner) {
  return {
    sub: row.id, name: row.display_name, guest: false, account: true,
    username: row.username, displayName: row.display_name, isOwner: !!isOwner, createdAt: row.created_at,
  };
}
function publicUser(user) {
  return {
    sub: user.sub, name: user.name || null, guest: !!user.guest, account: !!user.account,
    username: user.username || null, displayName: user.displayName || null, isOwner: !!user.isOwner,
    createdAt: user.createdAt || null,
  };
}
function findAccountByUsername(username) {
  const lc = String(username || '').trim().toLowerCase();
  if (!lc) return null;
  return db.accounts.find((a) => a.username_lc === lc) || null;
}
function findAccountById(id) { return db.accounts.find((a) => a.id === id) || null; }
function isOwnerRow(row) {
  if (OWNER_USERNAME) return row.username_lc === OWNER_USERNAME;
  return !!db.meta.owner_id && db.meta.owner_id === row.id;
}
function createSession(accountId) {
  const token = randomHex(32);
  const now = Date.now();
  db.sessions[sha256Hex(token)] = { user_id: accountId, created_at: now, expires_at: now + SESSION_DAYS * 86400 * 1000 };
  touch();
  return token;
}
function ownerForUser(user) {
  if (!user || !user.account) return false;
  const row = findAccountById(user.sub);
  return row ? isOwnerRow(row) : !!user.isOwner;
}

// Account session first, then guest cookie, then a brand-new guest.
function resolveUser(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (/^[a-f0-9]{64}$/.test(token)) {
    const now = Date.now();
    const sess = db.sessions[sha256Hex(token)];
    if (sess && sess.expires_at > now) {
      const row = findAccountById(sess.user_id);
      if (row) {
        if (!row.last_seen || now - row.last_seen > 60000) { row.last_seen = now; touch(); }
        return { user: { sub: row.id, name: row.display_name, guest: false, account: true, username: row.username, displayName: row.display_name, isOwner: isOwnerRow(row), createdAt: row.created_at }, setCookies: [] };
      }
    }
  }
  const existing = readCookie(req, GUEST_COOKIE);
  if (/^[a-f0-9]{32}$/.test(existing) && Object.prototype.hasOwnProperty.call(db.guests, existing)) {
    return { user: { sub: 'g_' + existing, name: null, guest: true, account: false, isOwner: false }, setCookies: [] };
  }
  const gid = randomHex(16);
  db.guests[gid] = Date.now();
  touch();
  return { user: { sub: 'g_' + gid, name: null, guest: true, account: false, isOwner: false }, setCookies: [guestCookieHeader(gid, req)] };
}

function readJson(req) {
  return new Promise((resolve) => {
    const ct = String(req.headers['content-type'] || '').toLowerCase();
    if (!ct.startsWith('application/json')) { resolve({ error: 'Expected a JSON request.' }); return; }
    const chunks = [];
    let size = 0, done = false;
    const finish = (val) => { if (done) return; done = true; resolve(val); };
    req.on('data', (c) => {
      size += c.length;
      if (size > 32768) { finish({ error: 'Request body is too large.' }); req.resume(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (done) return;
      const text = Buffer.concat(chunks).toString('utf8');
      try {
        const body = JSON.parse(text);
        if (!body || typeof body !== 'object' || Array.isArray(body)) finish({ error: 'Expected a JSON object.' });
        else finish({ body });
      } catch { finish({ error: 'Invalid JSON.' }); }
    });
    req.on('error', () => finish({ error: 'Invalid JSON.' }));
  });
}

// ----------------------------------------------------------------------------- lobbies
function cleanMode(v) { return v === 'tdm' ? 'tdm' : 'ffa'; }
function maxHumansFor(mode) { return mode === 'tdm' ? TDM_MAX_HUMANS : MAX_HUMANS; }
function getLobby(id) { return db.lobbies.find((l) => l.id === id) || null; }
function roomPayload(lobby) {
  const map = getMap(lobby.map_id);
  const mode = cleanMode(lobby.mode);
  let results = null;
  if (lobby.state === 'ended' && lobby.results_json) { try { results = JSON.parse(lobby.results_json); } catch { results = null; } }
  return {
    id: lobby.id, name: lobby.name, hostId: lobby.host_id, state: lobby.state,
    mode, teamSize: TDM_TEAM_SIZE,
    mapId: lobby.map_id, mapName: map.name, mapShort: map.short, mapTheme: map.theme,
    botCount: mode === 'tdm' ? 0 : lobby.bots, targetKills: lobby.target_kills, duration: ROOM_DURATION, max: maxHumansFor(mode),
    players: (lobby.members || []).map((m) => ({
      id: m.user_id, name: m.name, isHost: m.user_id === lobby.host_id, cos: parseCos(m.cos_json),
      team: mode === 'tdm' ? (m.team === 0 || m.team === 1 ? m.team : 0) : null,
    })),
    results, winnerId: lobby.winner_id || null, winnerTeam: lobby.winner_team === 0 || lobby.winner_team === 1 ? lobby.winner_team : null,
    reason: lobby.end_reason || null,
  };
}
function loadRoom(id) {
  const lobby = getLobby(id);
  return lobby ? roomPayload(lobby) : null;
}
function publishLobby(id, data) {
  publishRoom('lobby:' + id, 'lobby', data);
}

// Remove a user from every lobby they belong to before they create or join another.
function leaveUserFromAll(userId) {
  for (const lobby of [...db.lobbies]) {
    if (!(lobby.members || []).some((m) => m.user_id === userId)) continue;
    if (lobby.host_id === userId) {
      db.lobbies = db.lobbies.filter((l) => l.id !== lobby.id);
      touch();
      publishLobby(lobby.id, { type: 'closed', reason: 'host-left' });
    } else {
      lobby.members = lobby.members.filter((m) => m.user_id !== userId);
      lobby.updated_at = Date.now();
      touch();
      publishLobby(lobby.id, { type: 'update' });
    }
  }
}

function lobbySummary(lobby, humans) {
  const map = getMap(lobby.map_id);
  const mode = cleanMode(lobby.mode);
  return {
    id: lobby.id, name: lobby.name, mode, mapId: lobby.map_id, mapName: map.name, mapShort: map.short,
    hostName: lobby.host_name || 'Host', humans, max: maxHumansFor(mode), bots: mode === 'tdm' ? 0 : lobby.bots, targetKills: lobby.target_kills,
    state: lobby.state, duration: ROOM_DURATION, fill: lobby.state === 'waiting' ? humans + (mode === 'tdm' ? 0 : lobby.bots) : humans,
  };
}
function listLobbies() {
  const lobbies = [];
  for (const l of db.lobbies) {
    if (l.state === 'ended') continue;
    lobbies.push(lobbySummary(l, (l.members || []).length));
  }
  lobbies.sort((a, b) => (a.state === 'waiting' ? 0 : 1) - (b.state === 'waiting' ? 0 : 1) || b.humans - a.humans);
  let online = 0;
  for (const l of db.lobbies) online += (l.members || []).length;
  return { lobbies, online };
}
function nextTeam(lobbyId) {
  const lobby = getLobby(lobbyId);
  const counts = [0, 0];
  for (const m of (lobby && lobby.members) || []) if (m.team === 0 || m.team === 1) counts[m.team]++;
  return counts[0] <= counts[1] ? 0 : 1;
}
function cleanupStale() {
  const now = Date.now();
  if (now - lastCleanup < 60000) return;
  lastCleanup = now;
  const stale = now - 6 * 3600 * 1000;
  const ended = now - 20 * 60 * 1000;
  const before = db.lobbies.length;
  db.lobbies = db.lobbies.filter((l) => !(l.updated_at < stale || (l.state === 'ended' && l.updated_at < ended)));
  if (db.lobbies.length !== before) touch();
  for (const [hash, s] of Object.entries(db.sessions)) if (s.expires_at < now) { delete db.sessions[hash]; touch(); }
  if (db.chat.length > CHAT_KEEP) { db.chat = db.chat.slice(-CHAT_KEEP); touch(); }
}

// ----------------------------------------------------------------------------- chat
function chatStateFor(user) {
  const now = Date.now();
  const row = db.strikes[user.sub];
  let strikes = row ? Number(row.strikes) || 0 : 0;
  let bannedUntil = row && row.banned_until ? Number(row.banned_until) : 0;
  if (bannedUntil && bannedUntil <= now) {
    db.strikes[user.sub] = { strikes: 0, banned_until: null, updated_at: now };
    touch();
    strikes = 0; bannedUntil = 0;
  }
  return { strikes, bannedUntil, banned: bannedUntil > now, canChat: !!user.account && !(bannedUntil > now), limit: STRIKE_LIMIT };
}
function chatMessageOut(row) {
  return { id: row.id, userId: row.user_id, name: row.display_name, username: row.username, text: row.text, at: row.created_at };
}
function chatBans() {
  const now = Date.now();
  return Object.entries(db.strikes)
    .filter(([, s]) => s && s.banned_until)
    .map(([userId, s]) => {
      const a = findAccountById(userId);
      return { userId, username: a ? a.username : 'unknown', displayName: (a && a.display_name) || (a && a.username) || 'Unknown', strikes: Number(s.strikes) || STRIKE_LIMIT, bannedUntil: Number(s.banned_until) || 0, active: Number(s.banned_until) > now };
    })
    .sort((a, b) => b.bannedUntil - a.bannedUntil)
    .slice(0, 100);
}

// ----------------------------------------------------------------------------- friends
function friendsPayload(userId) {
  const now = Date.now();
  const friends = [], incoming = [], outgoing = [];
  for (const f of db.friendships) {
    if (f.requester_id !== userId && f.addressee_id !== userId) continue;
    const theyAsked = f.requester_id === userId;
    const otherId = theyAsked ? f.addressee_id : f.requester_id;
    const otherRow = findAccountById(otherId);
    if (!otherRow) continue;
    const other = { userId: otherId, username: otherRow.username, displayName: otherRow.display_name, lastSeen: otherRow.last_seen, since: f.updated_at };
    other.online = !!other.lastSeen && now - other.lastSeen < ONLINE_WINDOW_MS;
    if (f.status === 'accepted') friends.push(other);
    else if (theyAsked) outgoing.push(other);
    else incoming.push(other);
  }
  const byName = (a, b) => String(a.displayName).localeCompare(String(b.displayName));
  friends.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || byName(a, b));
  incoming.sort(byName); outgoing.sort(byName);
  return { friends, incoming, outgoing };
}
function nextFriendshipId() { return db.friendships.reduce((m, f) => Math.max(m, Number(f.id) || 0), 0) + 1; }

// ----------------------------------------------------------------------------- API routes
async function routeApi(req, user, url, setCookies) {
  const method = req.method;
  const p = url.pathname;

  if ((p === '/api/session' || p === '/api/me') && method === 'GET') {
    return jsonRes({ user: publicUser(user) }, 200, []);
  }

  // ---------------- accounts
  if (p === '/api/auth/register' && method === 'POST') {
    if (user.account) return jsonRes({ error: 'You are already signed in. Sign out first.' }, 400);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const uErr = usernameError(username);
    if (uErr) return jsonRes({ error: uErr }, 400);
    const password = typeof body.password === 'string' ? body.password : '';
    const pErr = passwordError(password);
    if (pErr) return jsonRes({ error: pErr }, 400);
    let displayName = username;
    if (body.displayName !== undefined && String(body.displayName).trim() !== '') {
      const dErr = displayNameError(body.displayName);
      if (dErr) return jsonRes({ error: dErr }, 400);
      displayName = cleanDisplayName(body.displayName);
    }
    if (findAccountByUsername(username)) return jsonRes({ error: 'That username is taken.' }, 409);
    const salt = crypto.randomBytes(16).toString('base64');
    const iter = PBKDF2_ITER;
    const hash = derivePassword(password, salt, iter);
    const id = 'u_' + randomHex(12);
    const now = Date.now();
    const account = { id, username, username_lc: username.toLowerCase(), display_name: displayName, pass_hash: hash, pass_salt: salt, pass_iter: iter, created_at: now, last_seen: now };
    db.accounts.push(account);
    if (!db.meta.owner_id) db.meta.owner_id = id;
    touch();
    const token = createSession(id);
    return jsonRes({ user: publicAccount(account, isOwnerRow(account)) }, 200, [sessionCookieHeader(token, req)]);
  }

  if (p === '/api/auth/login' && method === 'POST') {
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) return jsonRes({ error: 'Enter your username and password.' }, 400);
    const account = findAccountByUsername(username);
    const wrong = () => jsonRes({ error: 'Wrong username or password.' }, 401);
    if (!account) return wrong();
    const hash = derivePassword(password, account.pass_salt, account.pass_iter || PBKDF2_ITER);
    if (!timingSafeEqual(hash, account.pass_hash)) return wrong();
    account.last_seen = Date.now();
    touch();
    const token = createSession(account.id);
    return jsonRes({ user: publicAccount(account, isOwnerRow(account)) }, 200, [sessionCookieHeader(token, req)]);
  }

  if (p === '/api/auth/logout' && method === 'POST') {
    const token = readCookie(req, SESSION_COOKIE);
    if (/^[a-f0-9]{64}$/.test(token)) {
      const hash = sha256Hex(token);
      if (db.sessions[hash]) { delete db.sessions[hash]; touch(); }
    }
    return jsonRes({ ok: true }, 200, [clearSessionCookieHeader(req)]);
  }

  if (p === '/api/account/display-name' && method === 'POST') {
    if (!user.account) return jsonRes({ error: 'Sign in first.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const dErr = displayNameError(body.displayName);
    if (dErr) return jsonRes({ error: dErr }, 400);
    const displayName = cleanDisplayName(body.displayName);
    const row = findAccountById(user.sub);
    if (!row) return jsonRes({ error: 'Sign in first.' }, 403);
    row.display_name = displayName;
    touch();
    // Keep the name on a lobby seat in sync if the player is waiting in one.
    for (const lobby of db.lobbies) {
      if (lobby.state !== 'waiting') continue;
      let changed = false;
      for (const m of lobby.members || []) if (m.user_id === row.id && m.name === cleanText(user.displayName, 18, 'Recruit')) { m.name = cleanText(displayName, 18, 'Recruit'); changed = true; }
      if (changed) { touch(); publishLobby(lobby.id, { type: 'update' }); }
    }
    return jsonRes({ ok: true, user: publicAccount(row, isOwnerRow(row)) });
  }

  // ---------------- menu chat
  if (p === '/api/chat' && method === 'GET') {
    const since = clampInt(url.searchParams.get('since'), 0, Number.MAX_SAFE_INTEGER, 0);
    let rows;
    if (since > 0) rows = db.chat.filter((m) => m.id > since).sort((a, b) => a.id - b.id).slice(0, 100);
    else rows = db.chat.slice(-CHAT_FETCH).sort((a, b) => a.id - b.id);
    const me = chatStateFor(user);
    const payload = { messages: rows.map(chatMessageOut), me: { ...me, guest: !user.account, isOwner: !!ownerForUser(user) } };
    if (ownerForUser(user)) payload.bans = chatBans();
    return jsonRes(payload);
  }

  if (p === '/api/chat' && method === 'POST') {
    if (!user.account) return jsonRes({ error: 'Sign in to send chat messages.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const now = Date.now();
    const state = chatStateFor(user);
    if (state.banned) {
      return jsonRes({ error: 'Chat is locked until ' + new Date(state.bannedUntil).toUTCString() + '.', bannedUntil: state.bannedUntil, strikes: state.strikes, banned: true }, 403);
    }
    const text = typeof body.text === 'string' ? body.text.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!text) return jsonRes({ error: 'Type a message first.' }, 400);
    if (text.length > CHAT_MAX) return jsonRes({ error: `Messages can be at most ${CHAT_MAX} characters.` }, 400);
    if (containsProfanity(text)) {
      const strikes = state.strikes + 1;
      let bannedUntil = state.bannedUntil, banned = false;
      if (strikes >= STRIKE_LIMIT) {
        bannedUntil = now + BAN_MS; banned = true;
        db.strikes[user.sub] = { strikes: STRIKE_LIMIT, banned_until: bannedUntil, updated_at: now };
      } else {
        db.strikes[user.sub] = { strikes, banned_until: null, updated_at: now };
      }
      touch();
      const msg = banned ? 'Strike 3 of 3. Chat is locked for 30 days.' : `Profanity filter: keep it clean. Strike ${strikes} of ${STRIKE_LIMIT}.`;
      return jsonRes({ error: msg, strikes: banned ? STRIKE_LIMIT : strikes, bannedUntil, banned, filtered: true }, 400);
    }
    const name = user.displayName || user.username || 'Trooper';
    const username = user.username || '';
    const id = db.chat.reduce((m, x) => Math.max(m, Number(x.id) || 0), 0) + 1;
    const message = { id, userId: user.sub, name, username, text, at: now };
    db.chat.push({ id, user_id: user.sub, display_name: name, username, text, created_at: now });
    if (db.chat.length > CHAT_KEEP * 2) db.chat = db.chat.slice(-CHAT_KEEP);
    touch();
    publishRoom('chat:global', 'chat', { message });
    return jsonRes({ ok: true, message, strikes: state.strikes, bannedUntil: 0, banned: false });
  }

  if (p === '/api/chat/unban' && method === 'POST') {
    if (!ownerForUser(user)) return jsonRes({ error: 'Only the owner can unban players.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const target = cleanId(body.userId);
    if (!target) return jsonRes({ error: 'Missing player.' }, 400);
    if (db.strikes[target]) { db.strikes[target] = { strikes: 0, banned_until: null, updated_at: Date.now() }; touch(); }
    return jsonRes({ ok: true, bans: chatBans() });
  }

  // ---------------- friends
  if (p === '/api/friends' && method === 'GET') {
    if (!user.account) return jsonRes({ error: 'Sign in to use friends.' }, 403);
    return jsonRes(friendsPayload(user.sub));
  }

  if (p === '/api/friends/request' && method === 'POST') {
    if (!user.account) return jsonRes({ error: 'Sign in to add friends.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!username) return jsonRes({ error: 'Enter a username.' }, 400);
    const target = findAccountByUsername(username);
    if (!target) return jsonRes({ error: 'No player with that username.' }, 404);
    if (target.id === user.sub) return jsonRes({ error: 'You cannot add yourself.' }, 400);
    const existing = db.friendships.find((f) => (f.requester_id === user.sub && f.addressee_id === target.id) || (f.requester_id === target.id && f.addressee_id === user.sub));
    const now = Date.now();
    if (existing) {
      if (existing.status === 'accepted') return jsonRes({ error: 'You are already friends.' }, 409);
      if (existing.requester_id === target.id) {
        existing.status = 'accepted'; existing.updated_at = now; touch();
        return jsonRes({ ok: true, accepted: true, ...friendsPayload(user.sub) });
      }
      existing.updated_at = now; touch();
      return jsonRes({ ok: true, pending: true, ...friendsPayload(user.sub) });
    }
    db.friendships.push({ id: nextFriendshipId(), requester_id: user.sub, addressee_id: target.id, status: 'pending', created_at: now, updated_at: now });
    touch();
    return jsonRes({ ok: true, pending: true, ...friendsPayload(user.sub) });
  }

  if (p === '/api/friends/respond' && method === 'POST') {
    if (!user.account) return jsonRes({ error: 'Sign in to use friends.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const requester = cleanId(body.userId);
    if (!requester) return jsonRes({ error: 'Missing friend request.' }, 400);
    const row = db.friendships.find((f) => f.requester_id === requester && f.addressee_id === user.sub && f.status === 'pending');
    if (!row) return jsonRes({ error: 'That friend request is gone.' }, 404);
    if (body.accept) { row.status = 'accepted'; row.updated_at = Date.now(); touch(); }
    else { db.friendships = db.friendships.filter((f) => f.id !== row.id); touch(); }
    return jsonRes({ ok: true, ...friendsPayload(user.sub) });
  }

  if (p === '/api/friends/remove' && method === 'POST') {
    if (!user.account) return jsonRes({ error: 'Sign in to use friends.' }, 403);
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const other = cleanId(body.userId);
    if (!other) return jsonRes({ error: 'Missing player.' }, 400);
    const before = db.friendships.length;
    db.friendships = db.friendships.filter((f) => !((f.requester_id === user.sub && f.addressee_id === other) || (f.requester_id === other && f.addressee_id === user.sub)));
    if (db.friendships.length !== before) touch();
    return jsonRes({ ok: true, ...friendsPayload(user.sub) });
  }

  // ---------------- lobbies
  if (p === '/api/lobbies' && method === 'GET') {
    cleanupStale();
    return jsonRes(listLobbies());
  }

  if (p === '/api/lobbies' && method === 'POST') {
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    cleanupStale();
    leaveUserFromAll(user.sub);
    if (db.lobbies.filter((l) => l.state !== 'ended').length >= MAX_ACTIVE_LOBBIES) {
      return jsonRes({ error: 'Too many lobbies right now. Try joining one.' }, 409);
    }
    const mode = cleanMode(body.mode);
    const mapId = clampInt(body.mapId, 0, MAP_COUNT - 1, 0);
    const bots = mode === 'tdm' ? 0 : clampInt(body.bots, 0, 8, 3);
    const targetKills = TARGET_OPTIONS.includes(Number(body.targetKills)) ? Number(body.targetKills) : 25;
    const callsign = cleanText(body.callsign, 18, cleanText(user.name, 18, 'Recruit'));
    const name = cleanText(body.name, 26, `${callsign}'s Squad`);
    const cosJson = JSON.stringify(normalizeEquipped(body.cos));
    const now = Date.now();
    let id = null;
    for (let i = 0; i < 20; i++) {
      const candidate = makeId();
      if (!getLobby(candidate)) { id = candidate; break; }
    }
    if (!id) return jsonRes({ error: 'Could not open a lobby. Try again.' }, 503);
    db.lobbies.push({
      id, name, host_id: user.sub, host_name: callsign, map_id: mapId, bots, target_kills: targetKills,
      state: 'waiting', mode, results_json: null, winner_id: null, winner_team: null, end_reason: null,
      created_at: now, updated_at: now,
      members: [{ user_id: user.sub, name: callsign, cos_json: cosJson, team: mode === 'tdm' ? 0 : null, joined_at: now }],
    });
    touch();
    return jsonRes({ room: loadRoom(id) });
  }

  const lobbyMatch = p.match(/^\/api\/lobbies\/([A-Z0-9]{4})(?:\/([a-z]+))?$/);
  if (lobbyMatch) {
    const id = lobbyMatch[1];
    const action = lobbyMatch[2] || '';
    const lobby = getLobby(id);
    if (!lobby) return jsonRes({ error: 'Lobby not found. It may have closed.' }, 404);
    const memberRow = (lobby.members || []).find((m) => m.user_id === user.sub) || null;
    const isMember = !!memberRow;
    const isHost = lobby.host_id === user.sub;
    const mode = cleanMode(lobby.mode);

    if (!action && method === 'GET') {
      if (!isMember) return jsonRes({ error: 'You are not in that lobby.' }, 403);
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'join' && method === 'POST') {
      const { body, error } = await readJson(req);
      if (error) return jsonRes({ error }, 400);
      const callsign = cleanText(body.callsign, 18, cleanText(user.name, 18, 'Recruit'));
      const cosJson = JSON.stringify(normalizeEquipped(body.cos));
      if (isMember) {
        memberRow.name = callsign; memberRow.cos_json = cosJson; touch();
        if (lobby.state === 'waiting') publishLobby(id, { type: 'update' });
        return jsonRes({ room: loadRoom(id) });
      }
      if (lobby.state !== 'waiting') return jsonRes({ error: 'That lobby is already deployed.' }, 409);
      const max = maxHumansFor(mode);
      if ((lobby.members || []).length >= max) return jsonRes({ error: mode === 'tdm' ? 'That 4v4 lobby is full.' : 'That lobby is full.' }, 409);
      leaveUserFromAll(user.sub);
      const fresh = getLobby(id);
      if (!fresh) return jsonRes({ error: 'Lobby not found. It may have closed.' }, 404);
      if (fresh.state !== 'waiting') return jsonRes({ error: 'That lobby is already deployed.' }, 409);
      if ((fresh.members || []).length >= max) return jsonRes({ error: mode === 'tdm' ? 'That 4v4 lobby is full.' : 'That lobby is full.' }, 409);
      const team = mode === 'tdm' ? nextTeam(id) : null;
      fresh.members.push({ user_id: user.sub, name: callsign, cos_json: cosJson, team, joined_at: Date.now() });
      fresh.updated_at = Date.now();
      touch();
      publishLobby(id, { type: 'update' });
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'leave' && method === 'POST') {
      if (!isMember) return jsonRes({ ok: true });
      if (isHost) {
        db.lobbies = db.lobbies.filter((l) => l.id !== id);
        touch();
        publishLobby(id, { type: 'closed', reason: 'host-left' });
      } else {
        lobby.members = lobby.members.filter((m) => m.user_id !== user.sub);
        lobby.updated_at = Date.now();
        touch();
        publishLobby(id, { type: 'update' });
      }
      return jsonRes({ ok: true });
    }

    if (action === 'loadout' && method === 'POST') {
      if (!isMember) return jsonRes({ error: 'You are not in that lobby.' }, 403);
      const { body, error } = await readJson(req);
      if (error) return jsonRes({ error }, 400);
      const callsign = cleanText(body.callsign, 18, cleanText(user.name, 18, 'Recruit'));
      const cosJson = JSON.stringify(normalizeEquipped(body.cos));
      memberRow.name = callsign; memberRow.cos_json = cosJson; touch();
      if (lobby.state === 'waiting') {
        lobby.updated_at = Date.now(); touch();
        publishLobby(id, { type: 'update' });
      }
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'update' && method === 'POST') {
      if (!isHost) return jsonRes({ error: 'Only the host can change settings.' }, 403);
      if (lobby.state !== 'waiting') return jsonRes({ error: 'Settings are locked during deployment.' }, 409);
      const { body, error } = await readJson(req);
      if (error) return jsonRes({ error }, 400);
      const newMode = body.mode !== undefined ? cleanMode(body.mode) : mode;
      const name = body.name !== undefined ? cleanText(body.name, 26, lobby.name) : lobby.name;
      const mapId = body.mapId !== undefined ? clampInt(body.mapId, 0, MAP_COUNT - 1, lobby.map_id) : lobby.map_id;
      const bots = newMode === 'tdm' ? 0 : (body.bots !== undefined ? clampInt(body.bots, 0, 8, lobby.bots) : lobby.bots);
      const targetKills = body.targetKills !== undefined && TARGET_OPTIONS.includes(Number(body.targetKills)) ? Number(body.targetKills) : lobby.target_kills;
      if (newMode !== mode) {
        if (newMode === 'ffa') {
          if (lobby.members.length > MAX_HUMANS) return jsonRes({ error: `Free-for-all holds ${MAX_HUMANS} players. Keep TDM for this squad.` }, 409);
          for (const m of lobby.members) m.team = null;
        } else {
          // Spread the current members across ALPHA and BRAVO when switching to TDM.
          let n0 = 0, n1 = 0;
          for (const m of [...lobby.members].sort((a, b) => a.joined_at - b.joined_at)) {
            const team = n0 <= n1 ? 0 : 1;
            if (team === 0) n0++; else n1++;
            m.team = team;
          }
        }
      }
      lobby.name = name; lobby.map_id = mapId; lobby.bots = bots; lobby.target_kills = targetKills; lobby.mode = newMode; lobby.updated_at = Date.now();
      touch();
      publishLobby(id, { type: 'update' });
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'start' && method === 'POST') {
      if (!isHost) return jsonRes({ error: 'Only the host can start the match.' }, 403);
      if (lobby.state !== 'waiting') return jsonRes({ error: 'That match already started.' }, 409);
      lobby.state = 'playing'; lobby.results_json = null; lobby.winner_id = null; lobby.winner_team = null; lobby.end_reason = null; lobby.updated_at = Date.now();
      touch();
      publishLobby(id, { type: 'started' });
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'rematch' && method === 'POST') {
      if (!isHost) return jsonRes({ error: 'Only the host can call a rematch.' }, 403);
      if (lobby.state !== 'ended') return jsonRes({ error: 'The match is still running.' }, 409);
      lobby.state = 'waiting'; lobby.results_json = null; lobby.winner_id = null; lobby.winner_team = null; lobby.end_reason = null; lobby.updated_at = Date.now();
      touch();
      publishLobby(id, { type: 'waiting' });
      return jsonRes({ room: loadRoom(id) });
    }

    if (action === 'end' && method === 'POST') {
      if (!isHost) return jsonRes({ error: 'Only the host can end the match.' }, 403);
      const { body, error } = await readJson(req);
      if (error) return jsonRes({ error }, 400);
      const rawResults = Array.isArray(body.results) ? body.results.slice(0, 16) : [];
      const results = rawResults.map((r) => ({
        id: cleanId(typeof r.id === 'string' ? r.id : '') || 'unknown',
        name: cleanText(r.name, 20, 'Recruit'),
        isBot: !!r.isBot,
        team: mode === 'tdm' ? (r.team === 1 ? 1 : 0) : null,
        kills: clampInt(r.kills, 0, 9999, 0),
        deaths: clampInt(r.deaths, 0, 9999, 0),
        hsKills: clampInt(r.hsKills, 0, 9999, 0),
        bestStreak: clampInt(r.bestStreak, 0, 9999, 0),
        winner: false,
      }));
      const reason = body.reason === 'kills' ? 'kills' : 'time';
      let winnerId = cleanId(typeof body.winnerId === 'string' ? body.winnerId : '');
      let winnerTeam = null;
      if (mode === 'tdm') {
        const wt = Number(body.winnerTeam);
        winnerTeam = wt === 0 || wt === 1 ? wt : null;
        for (const r of results) r.winner = winnerTeam !== null && r.team === winnerTeam;
        if (winnerTeam === null) winnerId = null;
        else if (!results.some((r) => r.id === winnerId && r.team === winnerTeam)) {
          const top = results.filter((r) => r.team === winnerTeam).sort((a, b) => b.kills - a.kills)[0];
          winnerId = top ? top.id : null;
        }
      } else {
        if (!results.some((r) => r.id === winnerId)) winnerId = results[0] ? results[0].id : null;
        for (const r of results) r.winner = r.id === winnerId;
      }
      lobby.state = 'ended'; lobby.results_json = JSON.stringify(results); lobby.winner_id = winnerId;
      lobby.winner_team = winnerTeam; lobby.end_reason = reason; lobby.updated_at = Date.now();
      touch();
      publishLobby(id, { type: 'ended', results, winnerId, winnerTeam, reason });
      return jsonRes({ ok: true });
    }

    return jsonRes({ error: 'Not found.' }, 404);
  }

  // ---------------- realtime tickets
  if (p === '/api/realtime/ticket' && method === 'POST') {
    const { body, error } = await readJson(req);
    if (error) return jsonRes({ error }, 400);
    const room = typeof body.room === 'string' ? body.room : '';
    let publish = false, presence = false;
    if (room === 'chat:global') {
      // Chat is read-only over realtime; messages go through POST /api/chat so the server owns them.
      publish = false; presence = false;
    } else {
      const m = room.match(/^lobby:([A-Z0-9]{4})$/);
      if (!m) return jsonRes({ error: 'Invalid room.' }, 400);
      const lobby = getLobby(m[1]);
      if (!lobby) return jsonRes({ error: 'Lobby not found.' }, 403);
      if (!(lobby.members || []).some((x) => x.user_id === user.sub)) return jsonRes({ error: 'You are not a member of that room.' }, 403);
      publish = true; presence = true;
    }
    const raw = randomHex(32);
    const now = Date.now();
    rtTickets.set(sha256Hex(raw), { room, userId: user.sub, publish, presence, expiresAt: now + RT_TICKET_MS, sessionExpiresAt: now + RT_SESSION_MS });
    const wsUrl = (reqIsHttps(req) ? 'wss' : 'ws') + '://' + publicHost(req) + RT_PATH + '?ticket=' + raw;
    return jsonRes({ ticket: raw, expiresAt: Math.min(now + RT_TICKET_MS, now + RT_SESSION_MS), websocketUrl: wsUrl });
  }

  return jsonRes({ error: 'Not found.' }, 404);
}

// ----------------------------------------------------------------------------- realtime hub
const rtTickets = new Map(); // token hash -> ticket
const rtRooms = new Map(); // room name -> Set<ws>
const rtClients = new Set(); // ws
const wsMeta = new Map(); // ws -> meta
const encoderText = (s) => Buffer.byteLength(s, 'utf8');

function rtFanout(room, value) {
  const set = rtRooms.get(room);
  if (!set || !set.size) return false;
  const encoded = JSON.stringify(value);
  for (const ws of set) {
    if (ws.readyState === 1) { try { ws.send(encoded); } catch { /* disconnected */ } }
  }
  return true;
}
function publishRoom(room, event, data) {
  rtFanout(room, { type: 'broadcast', event, data, userId: null, connectionId: null });
}
function broadcastPresence(room) {
  const set = rtRooms.get(room);
  if (!set) return;
  const members = [];
  for (const ws of set) {
    const meta = wsMeta.get(ws);
    if (meta) members.push({ connectionId: meta.connectionId, userId: meta.userId, data: meta.data });
  }
  rtFanout(room, { type: 'presence', members });
}
function validEventName(v) {
  return typeof v === 'string' && /^[A-Za-z0-9][A-Za-z0-9_:./-]{0,95}$/.test(v);
}
function rejectUpgrade(socket, status, code) {
  const text = { 401: 'Unauthorized', 403: 'Forbidden', 429: 'Too Many Requests' }[status] || 'Bad Request';
  try { socket.write(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${code.length}\r\n\r\n${code}`); } catch { /* gone */ }
  try { socket.destroy(); } catch { /* gone */ }
}

function rtOnMessage(ws) {
  const meta = wsMeta.get(ws);
  if (!meta) return;
  if (meta.expiresAt <= Date.now()) { try { ws.close(4001, 'Authorization expired'); } catch { /* ignore */ } return; }
  ws.on('message', (raw) => {
    const text = raw.toString();
    if (encoderText(text) > RT_MAX_MESSAGE) { try { ws.close(1009, 'Message too large'); } catch { /* ignore */ } return; }
    const now = Date.now();
    meta.tokens = Math.min(40, meta.tokens + ((now - meta.at) * 20) / 1000); meta.at = now;
    if (meta.tokens < 1) { try { ws.close(1008, 'Rate limited'); } catch { /* ignore */ } return; }
    meta.tokens -= 1;
    let value;
    try { value = JSON.parse(text); } catch { try { ws.close(1008, 'Invalid message'); } catch { /* ignore */ } return; }
    if (!value || typeof value !== 'object' || Array.isArray(value)) { try { ws.close(1008, 'Invalid message'); } catch { /* ignore */ } return; }
    if (value.type === 'broadcast' && meta.publish && validEventName(value.event) && Object.prototype.hasOwnProperty.call(value, 'data')) {
      rtFanout(meta.room, { type: 'broadcast', event: value.event, data: value.data, userId: meta.userId, connectionId: meta.connectionId });
    } else if (value.type === 'presence' && meta.presence && Object.prototype.hasOwnProperty.call(value, 'data') && encoderText(JSON.stringify(value.data)) <= RT_MAX_PRESENCE) {
      meta.data = value.data;
      rtFanout(meta.room, { type: 'presence_update', member: { connectionId: meta.connectionId, userId: meta.userId, data: meta.data } });
      broadcastPresence(meta.room);
    } else {
      try { ws.close(1008, 'Message not permitted'); } catch { /* ignore */ }
    }
  });
}

function setupRtClient(ws, saved) {
  const now = Date.now();
  const meta = {
    room: saved.room, userId: saved.userId, connectionId: crypto.randomUUID(),
    publish: !!saved.publish, presence: !!saved.presence, expiresAt: saved.sessionExpiresAt,
    data: null, tokens: 40, at: now,
  };
  wsMeta.set(ws, meta);
  rtClients.add(ws);
  if (!rtRooms.has(saved.room)) rtRooms.set(saved.room, new Set());
  rtRooms.get(saved.room).add(ws);
  ws.on('close', () => {
    wsMeta.delete(ws);
    rtClients.delete(ws);
    clearTimeout(meta.timer);
    const set = rtRooms.get(saved.room);
    if (set) {
      set.delete(ws);
      if (!set.size) rtRooms.delete(saved.room); else broadcastPresence(saved.room);
    }
  });
  ws.on('error', () => { try { ws.terminate(); } catch { /* ignore */ } });
  rtOnMessage(ws);
  try {
    ws.send(JSON.stringify({ type: 'ready', room: meta.room, userId: meta.userId, connectionId: meta.connectionId, expiresAt: meta.expiresAt, expiresInMs: Math.max(0, meta.expiresAt - Date.now()) }));
  } catch { /* ignore */ }
  broadcastPresence(meta.room);
  meta.timer = setTimeout(() => { try { ws.close(4001, 'Authorization expired'); } catch { /* ignore */ } }, Math.max(1000, meta.expiresAt - Date.now()));
  meta.timer.unref?.();
}

// ----------------------------------------------------------------------------- http + upgrade
function sendResult(res, result) {
  res.writeHead(result.status, result.headers);
  res.end(result.body);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;

    if (p === '/health') {
      let online = 0;
      for (const l of db.lobbies) online += (l.members || []).length;
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, online, lobbies: db.lobbies.filter((l) => l.state !== 'ended').length, rooms: rtRooms.size }));
      return;
    }

    if (p.startsWith('/api/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD' && !originAllowed(req)) {
        sendResult(res, jsonRes({ error: 'Cross-origin request denied.' }, 403));
        return;
      }
      const resolved = resolveUser(req);
      try {
        const result = await routeApi(req, resolved.user, url, resolved.setCookies);
        if (resolved.setCookies && resolved.setCookies.length) {
          const existing = result.headers['Set-Cookie'];
          const list = (Array.isArray(existing) ? existing : existing ? [existing] : []).concat(resolved.setCookies);
          result.headers['Set-Cookie'] = list;
        }
        sendResult(res, result);
      } catch (err) {
        console.error('API error:', (err && err.stack) || err);
        sendResult(res, jsonRes({ error: 'Server error. Try that again.' }, 500));
      }
      return;
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      res.end('Method Not Allowed');
      return;
    }
    let file = path.join(PUBLIC_DIR, p === '/' ? 'index.html' : p);
    const resolvedFile = path.resolve(file);
    if (resolvedFile !== path.resolve(PUBLIC_DIR, 'index.html') && !resolvedFile.startsWith(path.resolve(PUBLIC_DIR) + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'text/plain' });
      res.end('Forbidden');
      return;
    }
    file = resolvedFile;
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // SPA fallback to the single-file client.
      file = path.join(PUBLIC_DIR, 'index.html');
      if (!fs.existsSync(file)) {
        res.writeHead(503, { 'Content-Type': 'text/plain' });
        res.end('Client not built. Run: npm run build');
        return;
      }
    }
    const ext = path.extname(file);
    const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.ico': 'image/x-icon' };
    const stat = fs.statSync(file);
    res.writeHead(200, {
      'Content-Type': types[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    console.error('Request error:', err && err.message);
    try { res.writeHead(500, { 'Content-Type': 'text/plain' }); res.end('Server error'); } catch { /* ignore */ }
  }
});

const wss = new WebSocketServer({ noServer: true, maxPayload: RT_MAX_MESSAGE });

server.on('upgrade', (req, socket, head) => {
  let url;
  try { url = new URL(req.url, 'http://localhost'); } catch { socket.destroy(); return; }
  if (url.pathname !== RT_PATH) { socket.destroy(); return; }
  const raw = url.searchParams.get('ticket') || '';
  if (!/^[a-f0-9]{64}$/.test(raw)) { rejectUpgrade(socket, 401, 'invalid_ticket'); return; }
  const hash = sha256Hex(raw);
  const saved = rtTickets.get(hash);
  if (!saved || saved.expiresAt <= Date.now()) { rtTickets.delete(hash); rejectUpgrade(socket, 401, 'invalid_ticket'); return; }
  if (!originAllowed(req)) { rejectUpgrade(socket, 403, 'origin_denied'); return; }
  const roomSet = rtRooms.get(saved.room);
  if (rtClients.size >= RT_MAX_CONNECTIONS || (roomSet && roomSet.size >= RT_MAX_ROOM_CONNECTIONS) || (!roomSet && rtRooms.size >= RT_MAX_ROOMS)) {
    rejectUpgrade(socket, 429, 'room_capacity');
    return;
  }
  rtTickets.delete(hash);
  wss.handleUpgrade(req, socket, head, (ws) => setupRtClient(ws, saved));
});

// Realtime housekeeping: drop expired tickets, close expired sockets, keep connections warm.
const rtSweep = setInterval(() => {
  const now = Date.now();
  for (const [hash, t] of rtTickets) if (t.expiresAt <= now) rtTickets.delete(hash);
  for (const ws of rtClients) {
    const meta = wsMeta.get(ws);
    if (!meta) continue;
    if (meta.expiresAt <= now) { try { ws.close(4001, 'Authorization expired'); } catch { /* ignore */ } continue; }
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 25000);
rtSweep.unref?.();

const lobbySweep = setInterval(() => {
  lastCleanup = 0;
  cleanupStale();
  if (dirty) saveDb();
}, 60000);
lobbySweep.unref?.();

// ----------------------------------------------------------------------------- boot
server.listen(PORT, HOST, () => {
  console.log(`CAMP CHAOS server listening on http://${HOST}:${PORT}`);
  console.log(`Health: /health   API: /api/*   Realtime: ${RT_PATH}   Store: ${STORE_FILE}`);
});

function shutdown() {
  clearInterval(rtSweep); clearInterval(lobbySweep);
  for (const ws of rtClients) { try { ws.close(1001, 'Server shutting down'); } catch { /* ignore */ } }
  try { dirty = true; saveDb(); } catch { /* ignore */ }
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
