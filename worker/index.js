// CAMP CHAOS — Sites Worker: static assets, guest sessions, username accounts, D1 lobbies,
// menu chat with strikes/bans, friends and realtime tickets.
import { createFreebuffAuth, isSameOriginRequest } from '@freebuff/auth';
import { createRealtimeTicket, publishRealtime } from '../freebuff-realtime/server.js';
import { MAP_COUNT, getMap } from '../shared/maps.js';
import { normalizeEquipped } from '../shared/cosmetics.js';
import { containsProfanity, censorText } from '../shared/profanity.js';
import { usernameError, displayNameError, passwordError, cleanDisplayName } from '../shared/validate.js';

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

let cachedEnv = null, cachedAuth = null, cachedWrapped = null;
let schemaPromise = null;
let lastCleanup = 0;

function authFor(env) {
  if (cachedEnv !== env) {
    cachedEnv = env;
    cachedAuth = createFreebuffAuth({
      clientId: env.FREEBUFF_CLIENT_ID,
      issuer: env.FREEBUFF_ISSUER,
      baseUrl: env.APP_ORIGIN,
    });
    cachedWrapped = cachedAuth.wrap(async (request, e) => {
      let user = null;
      if (new URL(request.url).pathname.startsWith('/api/')) {
        try { user = await cachedAuth.getUser(request); }
        catch (err) { console.error('Auth check failed:', err && err.message); }
      }
      return handleRequest(request, e, user);
    });
  }
  return cachedAuth;
}

export default {
  fetch(request, env) {
    authFor(env);
    return cachedWrapped(request, env);
  },
};

// ----------------------------------------------------------------------------- helpers
const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });

// Strip control characters and angle brackets, collapse spaces, then mask profanity.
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
function makeId() {
  const bytes = crypto.getRandomValues(new Uint8Array(4));
  let out = '';
  for (let i = 0; i < 4; i++) out += ID_CHARS[bytes[i] % ID_CHARS.length];
  return out;
}
function parseCos(raw) {
  try { return normalizeEquipped(JSON.parse(raw || '{}')); } catch { return normalizeEquipped({}); }
}
function readCookie(request, name) {
  const raw = request.headers.get('cookie') || '';
  const m = raw.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? m[1] : '';
}
function guestCookieHeader(id, env) {
  const secure = String(env.APP_ORIGIN || '').startsWith('https:') ? '; Secure' : '';
  return GUEST_COOKIE + '=' + id + '; Path=/; Max-Age=2592000; HttpOnly; SameSite=Lax' + secure;
}
function sessionCookieHeader(token, env) {
  const secure = String(env.APP_ORIGIN || '').startsWith('https:') ? '; Secure' : '';
  return SESSION_COOKIE + '=' + token + '; Path=/; Max-Age=' + (SESSION_DAYS * 86400) + '; HttpOnly; SameSite=Lax' + secure;
}
function clearSessionCookieHeader(env) {
  const secure = String(env.APP_ORIGIN || '').startsWith('https:') ? '; Secure' : '';
  return SESSION_COOKIE + '=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' + secure;
}
function withCookies(response, cookies) {
  const list = (cookies || []).filter(Boolean);
  if (!list.length) return response;
  const headers = new Headers(response.headers);
  for (const c of list) headers.append('Set-Cookie', c);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

// ----------------------------------------------------------------------------- crypto
const encoder = new TextEncoder();
function bytesToB64(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}
function b64ToBytes(b64) {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
function bytesToHex(bytes) {
  let out = '';
  for (const b of bytes) out += b.toString(16).padStart(2, '0');
  return out;
}
function randomHex(n) { return bytesToHex(crypto.getRandomValues(new Uint8Array(n))); }
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', encoder.encode(text));
  return bytesToHex(new Uint8Array(buf));
}
async function derivePassword(password, saltB64, iterations) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: b64ToBytes(saltB64), iterations, hash: 'SHA-256' }, key, 256,
  );
  return bytesToB64(new Uint8Array(bits));
}
function timingSafeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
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
async function findAccountByUsername(env, username) {
  const lc = String(username || '').trim().toLowerCase();
  if (!lc) return null;
  return env.DB.prepare('SELECT * FROM accounts WHERE username_lc = ?').bind(lc).first();
}
async function isOwnerAccount(env, row) {
  const envOwner = String(env.OWNER_USERNAME || '').trim().toLowerCase();
  if (envOwner) return row.username_lc === envOwner;
  const meta = await env.DB.prepare("SELECT value FROM meta WHERE key = 'owner_id'").first();
  return !!meta && meta.value === row.id;
}
async function createSession(env, accountId) {
  const token = randomHex(32);
  const now = Date.now();
  await env.DB.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)')
    .bind(await sha256Hex(token), accountId, now, now + SESSION_DAYS * 86400 * 1000).run();
  return token;
}

// Account session first, then guest cookie, then a Freebuff preview user, then a brand-new guest.
async function resolveUser(request, env, authUser) {
  const token = readCookie(request, SESSION_COOKIE);
  if (/^[a-f0-9]{64}$/.test(token)) {
    const now = Date.now();
    const row = await env.DB.prepare(
      `SELECT a.*, (SELECT value FROM meta WHERE key = 'owner_id') AS owner_id
       FROM sessions s JOIN accounts a ON a.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ?`
    ).bind(await sha256Hex(token), now).first();
    if (row) {
      if (!row.last_seen || now - row.last_seen > 60000) {
        try { await env.DB.prepare('UPDATE accounts SET last_seen = ? WHERE id = ?').bind(now, row.id).run(); } catch { /* ignore */ }
      }
      const envOwner = String(env.OWNER_USERNAME || '').trim().toLowerCase();
      const isOwner = envOwner ? row.username_lc === envOwner : row.owner_id === row.id;
      return { user: { sub: row.id, name: row.display_name, guest: false, account: true, username: row.username, displayName: row.display_name, isOwner, createdAt: row.created_at }, setCookies: [] };
    }
  }
  const existing = readCookie(request, GUEST_COOKIE);
  if (/^[a-f0-9]{32}$/.test(existing)) {
    const row = await env.DB.prepare('SELECT id FROM guests WHERE id = ?').bind(existing).first();
    if (row) return { user: { sub: 'g_' + existing, name: null, guest: true, account: false, isOwner: false }, setCookies: [] };
  }
  if (authUser && authUser.sub) {
    return { user: { sub: String(authUser.sub), name: authUser.name || null, guest: false, account: false, isOwner: false }, setCookies: [] };
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let gid = '';
  for (const b of bytes) gid += b.toString(16).padStart(2, '0');
  await env.DB.prepare('INSERT OR IGNORE INTO guests (id, created_at) VALUES (?, ?)').bind(gid, Date.now()).run();
  return { user: { sub: 'g_' + gid, name: null, guest: true, account: false, isOwner: false }, setCookies: [guestCookieHeader(gid, env)] };
}

async function readJson(request) {
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (!ct.startsWith('application/json')) return { error: 'Expected a JSON request.' };
  const text = await request.text();
  if (text.length > 32768) return { error: 'Request body is too large.' };
  try {
    const body = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? { body } : { error: 'Expected a JSON object.' };
  } catch { return { error: 'Invalid JSON.' }; }
}

// ----------------------------------------------------------------------------- schema
async function ensureSchema(env) {
  if (!env.DB) throw new Error('D1 binding DB is missing.');
  if (!schemaPromise) {
    schemaPromise = (async () => {
      await env.DB.batch([
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS lobbies (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          host_id TEXT NOT NULL,
          host_name TEXT NOT NULL,
          map_id INTEGER NOT NULL DEFAULT 0,
          bots INTEGER NOT NULL DEFAULT 3,
          target_kills INTEGER NOT NULL DEFAULT 25,
          state TEXT NOT NULL DEFAULT 'waiting',
          results_json TEXT,
          winner_id TEXT,
          end_reason TEXT,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS lobby_members (
          lobby_id TEXT NOT NULL,
          user_id TEXT NOT NULL,
          name TEXT NOT NULL,
          cos_json TEXT NOT NULL DEFAULT '{}',
          joined_at INTEGER NOT NULL,
          PRIMARY KEY (lobby_id, user_id)
        )`),
        env.DB.prepare('CREATE TABLE IF NOT EXISTS guests (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)'),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS accounts (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL,
          username_lc TEXT NOT NULL UNIQUE,
          display_name TEXT NOT NULL,
          pass_hash TEXT NOT NULL,
          pass_salt TEXT NOT NULL,
          pass_iter INTEGER NOT NULL,
          created_at INTEGER NOT NULL,
          last_seen INTEGER NOT NULL
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS sessions (
          token_hash TEXT PRIMARY KEY,
          user_id TEXT NOT NULL,
          created_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS chat_messages (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id TEXT NOT NULL,
          display_name TEXT NOT NULL,
          username TEXT NOT NULL,
          text TEXT NOT NULL,
          created_at INTEGER NOT NULL
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS chat_strikes (
          user_id TEXT PRIMARY KEY,
          strikes INTEGER NOT NULL DEFAULT 0,
          banned_until INTEGER,
          updated_at INTEGER NOT NULL
        )`),
        env.DB.prepare(`CREATE TABLE IF NOT EXISTS friendships (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          requester_id TEXT NOT NULL,
          addressee_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          UNIQUE(requester_id, addressee_id)
        )`),
        env.DB.prepare('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_lobby_members_user ON lobby_members(user_id)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_lobbies_updated ON lobbies(updated_at)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_chat_created ON chat_messages(created_at)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_friends_requester ON friendships(requester_id)'),
        env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_friends_addressee ON friendships(addressee_id)'),
      ]);
      // Older databases predate TDM and account features: add the new columns in place.
      for (const sql of [
        "ALTER TABLE lobbies ADD COLUMN mode TEXT NOT NULL DEFAULT 'ffa'",
        'ALTER TABLE lobbies ADD COLUMN winner_team INTEGER',
        'ALTER TABLE lobby_members ADD COLUMN team INTEGER',
      ]) {
        try { await env.DB.prepare(sql).run(); } catch { /* column already exists */ }
      }
    })().catch((err) => { schemaPromise = null; throw err; });
  }
  return schemaPromise;
}

async function cleanupStale(env) {
  const now = Date.now();
  if (now - lastCleanup < 60000) return;
  lastCleanup = now;
  const stale = now - 6 * 3600 * 1000;
  const ended = now - 20 * 60 * 1000;
  try {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM lobby_members WHERE lobby_id IN (SELECT id FROM lobbies WHERE updated_at < ? OR (state = 'ended' AND updated_at < ?))").bind(stale, ended),
      env.DB.prepare("DELETE FROM lobbies WHERE updated_at < ? OR (state = 'ended' AND updated_at < ?)").bind(stale, ended),
      env.DB.prepare('DELETE FROM sessions WHERE expires_at < ?').bind(now),
      env.DB.prepare('DELETE FROM chat_messages WHERE id <= (SELECT MAX(id) - ? FROM chat_messages)').bind(CHAT_KEEP),
    ]);
  } catch (err) { console.error('Cleanup failed:', err && err.message); }
}

// ----------------------------------------------------------------------------- lobbies
async function publish(env, lobbyId, data) {
  try { await publishRealtime(env, { room: 'lobby:' + lobbyId, event: 'lobby', data }); }
  catch (err) { console.error('Realtime publish failed:', err && err.message); }
}

function cleanMode(v) { return v === 'tdm' ? 'tdm' : 'ffa'; }
function maxHumansFor(mode) { return mode === 'tdm' ? TDM_MAX_HUMANS : MAX_HUMANS; }

async function getLobby(env, id) {
  return env.DB.prepare('SELECT * FROM lobbies WHERE id = ?').bind(id).first();
}
async function getMembers(env, id) {
  const res = await env.DB.prepare('SELECT user_id, name, cos_json, team FROM lobby_members WHERE lobby_id = ? ORDER BY joined_at ASC').bind(id).all();
  return res.results || [];
}
function roomPayload(lobby, members) {
  const map = getMap(lobby.map_id);
  const mode = cleanMode(lobby.mode);
  let results = null;
  if (lobby.state === 'ended' && lobby.results_json) { try { results = JSON.parse(lobby.results_json); } catch { results = null; } }
  return {
    id: lobby.id, name: lobby.name, hostId: lobby.host_id, state: lobby.state,
    mode, teamSize: TDM_TEAM_SIZE,
    mapId: lobby.map_id, mapName: map.name, mapShort: map.short, mapTheme: map.theme,
    botCount: mode === 'tdm' ? 0 : lobby.bots, targetKills: lobby.target_kills, duration: ROOM_DURATION, max: maxHumansFor(mode),
    players: members.map((m) => ({
      id: m.user_id, name: m.name, isHost: m.user_id === lobby.host_id, cos: parseCos(m.cos_json),
      team: mode === 'tdm' ? (m.team === 0 || m.team === 1 ? m.team : 0) : null,
    })),
    results, winnerId: lobby.winner_id || null, winnerTeam: lobby.winner_team === 0 || lobby.winner_team === 1 ? lobby.winner_team : null,
    reason: lobby.end_reason || null,
  };
}
async function loadRoom(env, id) {
  const lobby = await getLobby(env, id);
  if (!lobby) return null;
  const members = await getMembers(env, id);
  return roomPayload(lobby, members);
}

// Remove a user from every lobby they belong to before they create or join another.
async function leaveUserFromAll(env, userId) {
  const rows = await env.DB.prepare(
    'SELECT l.id, l.host_id FROM lobbies l JOIN lobby_members m ON m.lobby_id = l.id WHERE m.user_id = ?'
  ).bind(userId).all();
  for (const row of rows.results || []) {
    if (row.host_id === userId) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM lobby_members WHERE lobby_id = ?').bind(row.id),
        env.DB.prepare('DELETE FROM lobbies WHERE id = ?').bind(row.id),
      ]);
      await publish(env, row.id, { type: 'closed', reason: 'host-left' });
    } else {
      await env.DB.prepare('DELETE FROM lobby_members WHERE lobby_id = ? AND user_id = ?').bind(row.id, userId).run();
      await env.DB.prepare('UPDATE lobbies SET updated_at = ? WHERE id = ?').bind(Date.now(), row.id).run();
      await publish(env, row.id, { type: 'update' });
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

async function listLobbies(env) {
  const lobbyIds = new Set();
  const lobbies = [];
  const res = await env.DB.prepare(
    "SELECT l.*, (SELECT COUNT(*) FROM lobby_members m WHERE m.lobby_id = l.id) AS humans FROM lobbies l WHERE l.state != 'ended' ORDER BY l.created_at DESC LIMIT 60"
  ).all();
  for (const row of res.results || []) {
    if (lobbyIds.has(row.id)) continue;
    lobbyIds.add(row.id);
    lobbies.push(lobbySummary(row, Number(row.humans) || 0));
  }
  lobbies.sort((a, b) => (a.state === 'waiting' ? 0 : 1) - (b.state === 'waiting' ? 0 : 1) || b.humans - a.humans);
  const onlineRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members').first();
  return { lobbies, online: Number(onlineRow && onlineRow.n) || 0 };
}

async function nextTeam(env, lobbyId) {
  const rows = await env.DB.prepare('SELECT team, COUNT(*) AS n FROM lobby_members WHERE lobby_id = ? GROUP BY team').bind(lobbyId).all();
  const counts = [0, 0];
  for (const r of rows.results || []) if (r.team === 0 || r.team === 1) counts[r.team] = Number(r.n) || 0;
  return counts[0] <= counts[1] ? 0 : 1;
}

// ----------------------------------------------------------------------------- chat
async function chatStateFor(env, user) {
  const now = Date.now();
  const row = await env.DB.prepare('SELECT strikes, banned_until FROM chat_strikes WHERE user_id = ?').bind(user.sub).first();
  let strikes = row ? Number(row.strikes) || 0 : 0;
  let bannedUntil = row && row.banned_until ? Number(row.banned_until) : 0;
  if (bannedUntil && bannedUntil <= now) {
    // The month is served: clear the ban and the strike count.
    await env.DB.prepare('UPDATE chat_strikes SET strikes = 0, banned_until = NULL, updated_at = ? WHERE user_id = ?').bind(now, user.sub).run();
    strikes = 0; bannedUntil = 0;
  }
  return { strikes, bannedUntil, banned: bannedUntil > now, canChat: !!user.account && !(bannedUntil > now), limit: STRIKE_LIMIT };
}
function chatMessageOut(row) {
  return { id: row.id, userId: row.user_id, name: row.display_name, username: row.username, text: row.text, at: row.created_at };
}
async function chatBans(env) {
  const now = Date.now();
  const rows = await env.DB.prepare(
    `SELECT s.user_id, s.strikes, s.banned_until, a.username, a.display_name
     FROM chat_strikes s LEFT JOIN accounts a ON a.id = s.user_id
     WHERE s.banned_until IS NOT NULL ORDER BY s.banned_until DESC LIMIT 100`
  ).all();
  return (rows.results || []).map((r) => ({
    userId: r.user_id, username: r.username || 'unknown', displayName: r.display_name || r.username || 'Unknown',
    strikes: Number(r.strikes) || STRIKE_LIMIT, bannedUntil: Number(r.banned_until) || 0, active: Number(r.banned_until) > now,
  }));
}

// ----------------------------------------------------------------------------- friends
async function friendsPayload(env, userId) {
  const now = Date.now();
  const rows = await env.DB.prepare(
    `SELECT f.requester_id, f.addressee_id, f.status, f.updated_at,
            a.username AS a_username, a.display_name AS a_display, a.last_seen AS a_seen,
            b.username AS b_username, b.display_name AS b_display, b.last_seen AS b_seen
     FROM friendships f
     JOIN accounts a ON a.id = f.requester_id
     JOIN accounts b ON b.id = f.addressee_id
     WHERE f.requester_id = ? OR f.addressee_id = ?
     ORDER BY f.updated_at DESC`
  ).bind(userId, userId).all();
  const friends = [], incoming = [], outgoing = [];
  for (const r of rows.results || []) {
    const theyAsked = r.requester_id === userId;
    const other = theyAsked
      ? { userId: r.addressee_id, username: r.b_username, displayName: r.b_display, lastSeen: r.b_seen, since: r.updated_at }
      : { userId: r.requester_id, username: r.a_username, displayName: r.a_display, lastSeen: r.a_seen, since: r.updated_at };
    other.online = !!other.lastSeen && now - other.lastSeen < ONLINE_WINDOW_MS;
    if (r.status === 'accepted') friends.push(other);
    else if (theyAsked) outgoing.push(other);
    else incoming.push(other);
  }
  const byName = (a, b) => String(a.displayName).localeCompare(String(b.displayName));
  friends.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || byName(a, b));
  incoming.sort(byName); outgoing.sort(byName);
  return { friends, incoming, outgoing };
}

// ----------------------------------------------------------------------------- API routes
async function routeApi(request, env, user, url) {
  const method = request.method;
  const path = url.pathname;

  if ((path === '/api/session' || path === '/api/me') && method === 'GET') {
    return json({ user: publicUser(user) });
  }

  // ---------------- accounts
  if (path === '/api/auth/register' && method === 'POST') {
    if (user.account) return json({ error: 'You are already signed in. Sign out first.' }, 400);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const uErr = usernameError(username);
    if (uErr) return json({ error: uErr }, 400);
    const password = typeof body.password === 'string' ? body.password : '';
    const pErr = passwordError(password);
    if (pErr) return json({ error: pErr }, 400);
    let displayName = username;
    if (body.displayName !== undefined && String(body.displayName).trim() !== '') {
      const dErr = displayNameError(body.displayName);
      if (dErr) return json({ error: dErr }, 400);
      displayName = cleanDisplayName(body.displayName);
    }
    if (await findAccountByUsername(env, username)) return json({ error: 'That username is taken.' }, 409);
    const salt = bytesToB64(crypto.getRandomValues(new Uint8Array(16)));
    const iter = PBKDF2_ITER;
    const hash = await derivePassword(password, salt, iter);
    const id = 'u_' + randomHex(12);
    const now = Date.now();
    let account;
    try {
      await env.DB.prepare('INSERT INTO accounts (id, username, username_lc, display_name, pass_hash, pass_salt, pass_iter, created_at, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, username, username.toLowerCase(), displayName, hash, salt, iter, now, now).run();
      await env.DB.prepare("INSERT OR IGNORE INTO meta (key, value) SELECT 'owner_id', ? WHERE NOT EXISTS (SELECT 1 FROM meta WHERE key = 'owner_id')").bind(id).run();
      account = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(id).first();
    } catch (err) {
      console.error('Register failed:', err && err.message);
      if (await findAccountByUsername(env, username)) return json({ error: 'That username is taken.' }, 409);
      return json({ error: 'Could not create the account. Try again.' }, 500);
    }
    const token = await createSession(env, id);
    const isOwner = await isOwnerAccount(env, account);
    return withCookies(json({ user: publicAccount(account, isOwner) }), [sessionCookieHeader(token, env)]);
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (!username || !password) return json({ error: 'Enter your username and password.' }, 400);
    const account = await findAccountByUsername(env, username);
    const wrong = () => json({ error: 'Wrong username or password.' }, 401);
    if (!account) return wrong();
    const hash = await derivePassword(password, account.pass_salt, account.pass_iter || PBKDF2_ITER);
    if (!timingSafeEqual(hash, account.pass_hash)) return wrong();
    const now = Date.now();
    await env.DB.prepare('UPDATE accounts SET last_seen = ? WHERE id = ?').bind(now, account.id).run();
    const token = await createSession(env, account.id);
    const isOwner = await isOwnerAccount(env, account);
    return withCookies(json({ user: publicAccount(account, isOwner) }), [sessionCookieHeader(token, env)]);
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    const token = readCookie(request, SESSION_COOKIE);
    if (/^[a-f0-9]{64}$/.test(token)) {
      await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256Hex(token)).run();
    }
    return withCookies(json({ ok: true }), [clearSessionCookieHeader(env)]);
  }

  if (path === '/api/account/display-name' && method === 'POST') {
    if (!user.account) return json({ error: 'Sign in first.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const dErr = displayNameError(body.displayName);
    if (dErr) return json({ error: dErr }, 400);
    const displayName = cleanDisplayName(body.displayName);
    await env.DB.prepare('UPDATE accounts SET display_name = ? WHERE id = ?').bind(displayName, user.sub).run();
    const row = await env.DB.prepare('SELECT * FROM accounts WHERE id = ?').bind(user.sub).first();
    return json({ ok: true, user: publicAccount(row, user.isOwner) });
  }

  // ---------------- menu chat
  if (path === '/api/chat' && method === 'GET') {
    const since = clampInt(url.searchParams.get('since'), 0, Number.MAX_SAFE_INTEGER, 0);
    let rows;
    if (since > 0) {
      const res = await env.DB.prepare('SELECT * FROM chat_messages WHERE id > ? ORDER BY id ASC LIMIT 100').bind(since).all();
      rows = res.results || [];
    } else {
      const res = await env.DB.prepare('SELECT * FROM (SELECT * FROM chat_messages ORDER BY id DESC LIMIT ?) ORDER BY id ASC').bind(CHAT_FETCH).all();
      rows = res.results || [];
    }
    const me = await chatStateFor(env, user);
    const payload = { messages: rows.map(chatMessageOut), me: { ...me, guest: !user.account, isOwner: !!user.isOwner } };
    if (user.isOwner) payload.bans = await chatBans(env);
    return json(payload);
  }

  if (path === '/api/chat' && method === 'POST') {
    if (!user.account) return json({ error: 'Sign in to send chat messages.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const now = Date.now();
    const state = await chatStateFor(env, user);
    if (state.banned) {
      return json({ error: 'Chat is locked until ' + new Date(state.bannedUntil).toUTCString() + '.', bannedUntil: state.bannedUntil, strikes: state.strikes, banned: true }, 403);
    }
    const text = typeof body.text === 'string' ? body.text.replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!text) return json({ error: 'Type a message first.' }, 400);
    if (text.length > CHAT_MAX) return json({ error: `Messages can be at most ${CHAT_MAX} characters.` }, 400);
    if (containsProfanity(text)) {
      const strikes = state.strikes + 1;
      let bannedUntil = state.bannedUntil, banned = false;
      if (strikes >= STRIKE_LIMIT) {
        bannedUntil = now + BAN_MS; banned = true;
        await env.DB.prepare('INSERT INTO chat_strikes (user_id, strikes, banned_until, updated_at) VALUES (?, ?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET strikes = excluded.strikes, banned_until = excluded.banned_until, updated_at = excluded.updated_at')
          .bind(user.sub, STRIKE_LIMIT, bannedUntil, now).run();
      } else {
        await env.DB.prepare('INSERT INTO chat_strikes (user_id, strikes, banned_until, updated_at) VALUES (?, ?, NULL, ?) ON CONFLICT(user_id) DO UPDATE SET strikes = excluded.strikes, updated_at = excluded.updated_at')
          .bind(user.sub, strikes, now).run();
      }
      const msg = banned
        ? 'Strike 3 of 3. Chat is locked for 30 days.'
        : `Profanity filter: keep it clean. Strike ${strikes} of ${STRIKE_LIMIT}.`;
      return json({ error: msg, strikes: banned ? STRIKE_LIMIT : strikes, bannedUntil, banned, filtered: true }, 400);
    }
    const name = user.displayName || user.username || 'Trooper';
    const username = user.username || '';
    const ins = await env.DB.prepare('INSERT INTO chat_messages (user_id, display_name, username, text, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(user.sub, name, username, text, now).run();
    const id = ins.meta && ins.meta.last_row_id ? Number(ins.meta.last_row_id) : null;
    const message = { id, userId: user.sub, name, username, text, at: now };
    try { await publishRealtime(env, { room: 'chat:global', event: 'chat', data: { message } }); }
    catch (err) { console.error('Chat publish failed:', err && err.message); }
    return json({ ok: true, message, strikes: state.strikes, bannedUntil: 0, banned: false });
  }

  if (path === '/api/chat/unban' && method === 'POST') {
    if (!user.isOwner) return json({ error: 'Only the owner can unban players.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const target = cleanId(body.userId);
    if (!target) return json({ error: 'Missing player.' }, 400);
    await env.DB.prepare('UPDATE chat_strikes SET strikes = 0, banned_until = NULL, updated_at = ? WHERE user_id = ?').bind(Date.now(), target).run();
    return json({ ok: true, bans: await chatBans(env) });
  }

  // ---------------- friends
  if (path === '/api/friends' && method === 'GET') {
    if (!user.account) return json({ error: 'Sign in to use friends.' }, 403);
    return json(await friendsPayload(env, user.sub));
  }

  if (path === '/api/friends/request' && method === 'POST') {
    if (!user.account) return json({ error: 'Sign in to add friends.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    if (!username) return json({ error: 'Enter a username.' }, 400);
    const target = await findAccountByUsername(env, username);
    if (!target) return json({ error: 'No player with that username.' }, 404);
    if (target.id === user.sub) return json({ error: 'You cannot add yourself.' }, 400);
    const existing = await env.DB.prepare('SELECT * FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)')
      .bind(user.sub, target.id, target.id, user.sub).first();
    const now = Date.now();
    if (existing) {
      if (existing.status === 'accepted') return json({ error: 'You are already friends.' }, 409);
      if (existing.requester_id === target.id) {
        // They asked first: this request accepts it.
        await env.DB.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").bind(now, existing.id).run();
        return json({ ok: true, accepted: true, ...(await friendsPayload(env, user.sub)) });
      }
      await env.DB.prepare('UPDATE friendships SET updated_at = ? WHERE id = ?').bind(now, existing.id).run();
      return json({ ok: true, pending: true, ...(await friendsPayload(env, user.sub)) });
    }
    await env.DB.prepare("INSERT INTO friendships (requester_id, addressee_id, status, created_at, updated_at) VALUES (?, ?, 'pending', ?, ?)").bind(user.sub, target.id, now, now).run();
    return json({ ok: true, pending: true, ...(await friendsPayload(env, user.sub)) });
  }

  if (path === '/api/friends/respond' && method === 'POST') {
    if (!user.account) return json({ error: 'Sign in to use friends.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const requester = cleanId(body.userId);
    if (!requester) return json({ error: 'Missing friend request.' }, 400);
    const row = await env.DB.prepare("SELECT id FROM friendships WHERE requester_id = ? AND addressee_id = ? AND status = 'pending'").bind(requester, user.sub).first();
    if (!row) return json({ error: 'That friend request is gone.' }, 404);
    if (body.accept) await env.DB.prepare("UPDATE friendships SET status = 'accepted', updated_at = ? WHERE id = ?").bind(Date.now(), row.id).run();
    else await env.DB.prepare('DELETE FROM friendships WHERE id = ?').bind(row.id).run();
    return json({ ok: true, ...(await friendsPayload(env, user.sub)) });
  }

  if (path === '/api/friends/remove' && method === 'POST') {
    if (!user.account) return json({ error: 'Sign in to use friends.' }, 403);
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const other = cleanId(body.userId);
    if (!other) return json({ error: 'Missing player.' }, 400);
    await env.DB.prepare('DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)').bind(user.sub, other, other, user.sub).run();
    return json({ ok: true, ...(await friendsPayload(env, user.sub)) });
  }

  // ---------------- lobbies
  if (path === '/api/lobbies' && method === 'GET') {
    await cleanupStale(env);
    const data = await listLobbies(env);
    return json(data);
  }

  if (path === '/api/lobbies' && method === 'POST') {
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    await cleanupStale(env);
    await leaveUserFromAll(env, user.sub);
    const countRow = await env.DB.prepare("SELECT COUNT(*) AS n FROM lobbies WHERE state != 'ended'").first();
    if ((Number(countRow && countRow.n) || 0) >= MAX_ACTIVE_LOBBIES) {
      return json({ error: 'Too many lobbies right now. Try joining one.' }, 409);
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
    for (let i = 0; i < 12; i++) {
      const candidate = makeId();
      const exists = await getLobby(env, candidate);
      if (!exists) { id = candidate; break; }
    }
    if (!id) return json({ error: 'Could not open a lobby. Try again.' }, 503);
    try {
      await env.DB.batch([
        env.DB.prepare('INSERT INTO lobbies (id, name, host_id, host_name, map_id, bots, target_kills, state, mode, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, name, user.sub, callsign, mapId, bots, targetKills, 'waiting', mode, now, now),
        env.DB.prepare('INSERT INTO lobby_members (lobby_id, user_id, name, cos_json, team, joined_at) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(id, user.sub, callsign, cosJson, mode === 'tdm' ? 0 : null, now),
      ]);
    } catch (err) {
      console.error('Create lobby failed:', err && err.message);
      return json({ error: 'Could not open a lobby. Try again.' }, 500);
    }
    const room = await loadRoom(env, id);
    return json({ room });
  }

  const lobbyMatch = path.match(/^\/api\/lobbies\/([A-Z0-9]{4})(?:\/([a-z]+))?$/);
  if (lobbyMatch) {
    const id = lobbyMatch[1];
    const action = lobbyMatch[2] || '';
    const lobby = await getLobby(env, id);
    if (!lobby) return json({ error: 'Lobby not found. It may have closed.' }, 404);
    const memberRow = await env.DB.prepare('SELECT user_id FROM lobby_members WHERE lobby_id = ? AND user_id = ?').bind(id, user.sub).first();
    const isMember = !!memberRow;
    const isHost = lobby.host_id === user.sub;
    const mode = cleanMode(lobby.mode);

    if (!action && method === 'GET') {
      if (!isMember) return json({ error: 'You are not in that lobby.' }, 403);
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'join' && method === 'POST') {
      const { body, error } = await readJson(request);
      if (error) return json({ error }, 400);
      const callsign = cleanText(body.callsign, 18, cleanText(user.name, 18, 'Recruit'));
      const cosJson = JSON.stringify(normalizeEquipped(body.cos));
      if (isMember) {
        await env.DB.prepare('UPDATE lobby_members SET name = ?, cos_json = ? WHERE lobby_id = ? AND user_id = ?').bind(callsign, cosJson, id, user.sub).run();
        if (lobby.state === 'waiting') await publish(env, id, { type: 'update' });
        return json({ room: await loadRoom(env, id) });
      }
      if (lobby.state !== 'waiting') return json({ error: 'That lobby is already deployed.' }, 409);
      const max = maxHumansFor(mode);
      const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members WHERE lobby_id = ?').bind(id).first();
      if ((Number(countRow && countRow.n) || 0) >= max) return json({ error: mode === 'tdm' ? 'That 4v4 lobby is full.' : 'That lobby is full.' }, 409);
      await leaveUserFromAll(env, user.sub);
      const fresh = await getLobby(env, id);
      if (!fresh) return json({ error: 'Lobby not found. It may have closed.' }, 404);
      if (fresh.state !== 'waiting') return json({ error: 'That lobby is already deployed.' }, 409);
      const count2 = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members WHERE lobby_id = ?').bind(id).first();
      if ((Number(count2 && count2.n) || 0) >= max) return json({ error: mode === 'tdm' ? 'That 4v4 lobby is full.' : 'That lobby is full.' }, 409);
      const team = mode === 'tdm' ? await nextTeam(env, id) : null;
      await env.DB.batch([
        env.DB.prepare('INSERT INTO lobby_members (lobby_id, user_id, name, cos_json, team, joined_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, user.sub, callsign, cosJson, team, Date.now()),
        env.DB.prepare('UPDATE lobbies SET updated_at = ? WHERE id = ?').bind(Date.now(), id),
      ]);
      await publish(env, id, { type: 'update' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'leave' && method === 'POST') {
      if (!isMember) return json({ ok: true });
      if (isHost) {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM lobby_members WHERE lobby_id = ?').bind(id),
          env.DB.prepare('DELETE FROM lobbies WHERE id = ?').bind(id),
        ]);
        await publish(env, id, { type: 'closed', reason: 'host-left' });
      } else {
        await env.DB.prepare('DELETE FROM lobby_members WHERE lobby_id = ? AND user_id = ?').bind(id, user.sub).run();
        await env.DB.prepare('UPDATE lobbies SET updated_at = ? WHERE id = ?').bind(Date.now(), id).run();
        await publish(env, id, { type: 'update' });
      }
      return json({ ok: true });
    }

    if (action === 'loadout' && method === 'POST') {
      if (!isMember) return json({ error: 'You are not in that lobby.' }, 403);
      const { body, error } = await readJson(request);
      if (error) return json({ error }, 400);
      const callsign = cleanText(body.callsign, 18, cleanText(user.name, 18, 'Recruit'));
      const cosJson = JSON.stringify(normalizeEquipped(body.cos));
      await env.DB.prepare('UPDATE lobby_members SET name = ?, cos_json = ? WHERE lobby_id = ? AND user_id = ?').bind(callsign, cosJson, id, user.sub).run();
      if (lobby.state === 'waiting') {
        await env.DB.prepare('UPDATE lobbies SET updated_at = ? WHERE id = ?').bind(Date.now(), id).run();
        await publish(env, id, { type: 'update' });
      }
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'update' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can change settings.' }, 403);
      if (lobby.state !== 'waiting') return json({ error: 'Settings are locked during deployment.' }, 409);
      const { body, error } = await readJson(request);
      if (error) return json({ error }, 400);
      const newMode = body.mode !== undefined ? cleanMode(body.mode) : mode;
      const name = body.name !== undefined ? cleanText(body.name, 26, lobby.name) : lobby.name;
      const mapId = body.mapId !== undefined ? clampInt(body.mapId, 0, MAP_COUNT - 1, lobby.map_id) : lobby.map_id;
      const bots = newMode === 'tdm' ? 0 : (body.bots !== undefined ? clampInt(body.bots, 0, 8, lobby.bots) : lobby.bots);
      const targetKills = body.targetKills !== undefined && TARGET_OPTIONS.includes(Number(body.targetKills)) ? Number(body.targetKills) : lobby.target_kills;
      if (newMode !== mode) {
        if (newMode === 'ffa') {
          const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members WHERE lobby_id = ?').bind(id).first();
          if ((Number(countRow && countRow.n) || 0) > MAX_HUMANS) {
            return json({ error: `Free-for-all holds ${MAX_HUMANS} players. Keep TDM for this squad.` }, 409);
          }
          await env.DB.prepare('UPDATE lobby_members SET team = NULL WHERE lobby_id = ?').bind(id).run();
        } else {
          // Spread the current members across ALPHA and BRAVO when switching to TDM.
          const members = await env.DB.prepare('SELECT user_id FROM lobby_members WHERE lobby_id = ? ORDER BY joined_at ASC').bind(id).all();
          const stmts = [];
          let n0 = 0, n1 = 0;
          for (const m of members.results || []) {
            const team = n0 <= n1 ? 0 : 1;
            if (team === 0) n0++; else n1++;
            stmts.push(env.DB.prepare('UPDATE lobby_members SET team = ? WHERE lobby_id = ? AND user_id = ?').bind(team, id, m.user_id));
          }
          if (stmts.length) await env.DB.batch(stmts);
        }
      }
      await env.DB.prepare('UPDATE lobbies SET name = ?, map_id = ?, bots = ?, target_kills = ?, mode = ?, updated_at = ? WHERE id = ?')
        .bind(name, mapId, bots, targetKills, newMode, Date.now(), id).run();
      await publish(env, id, { type: 'update' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'start' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can start the match.' }, 403);
      if (lobby.state !== 'waiting') return json({ error: 'That match already started.' }, 409);
      await env.DB.prepare("UPDATE lobbies SET state = 'playing', results_json = NULL, winner_id = NULL, winner_team = NULL, end_reason = NULL, updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
      await publish(env, id, { type: 'started' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'rematch' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can call a rematch.' }, 403);
      if (lobby.state !== 'ended') return json({ error: 'The match is still running.' }, 409);
      await env.DB.prepare("UPDATE lobbies SET state = 'waiting', results_json = NULL, winner_id = NULL, winner_team = NULL, end_reason = NULL, updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
      await publish(env, id, { type: 'waiting' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'end' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can end the match.' }, 403);
      const { body, error } = await readJson(request);
      if (error) return json({ error }, 400);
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
      await env.DB.prepare("UPDATE lobbies SET state = 'ended', results_json = ?, winner_id = ?, winner_team = ?, end_reason = ?, updated_at = ? WHERE id = ?")
        .bind(JSON.stringify(results), winnerId, winnerTeam, reason, Date.now(), id).run();
      await publish(env, id, { type: 'ended', results, winnerId, winnerTeam, reason });
      return json({ ok: true });
    }

    return json({ error: 'Not found.' }, 404);
  }

  // ---------------- realtime tickets
  if (path === '/api/realtime/ticket' && method === 'POST') {
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const room = typeof body.room === 'string' ? body.room : '';
    try {
      if (room === 'chat:global') {
        // Chat is read-only over realtime; messages go through POST /api/chat so the server owns them.
        const ticket = await createRealtimeTicket(env, {
          room, userId: user.sub, origin: env.APP_ORIGIN, publish: false, presence: false,
        });
        return json(ticket);
      }
      const m = room.match(/^lobby:([A-Z0-9]{4})$/);
      if (!m) return json({ error: 'Invalid room.' }, 400);
      const lobbyId = m[1];
      const lobby = await getLobby(env, lobbyId);
      if (!lobby) return json({ error: 'Lobby not found.' }, 403);
      const member = await env.DB.prepare('SELECT 1 AS ok FROM lobby_members WHERE lobby_id = ? AND user_id = ?').bind(lobbyId, user.sub).first();
      if (!member) return json({ error: 'You are not a member of that room.' }, 403);
      const ticket = await createRealtimeTicket(env, {
        room, userId: user.sub, origin: env.APP_ORIGIN, publish: true, presence: true,
      });
      return json(ticket);
    } catch (err) {
      console.error('Realtime ticket failed:', err && err.message);
      return json({ error: 'Realtime is unavailable right now.' }, 503);
    }
  }

  return json({ error: 'Not found.' }, 404);
}

// ----------------------------------------------------------------------------- fetch entry
export async function handleRequest(request, env, user) {
  const url = new URL(request.url);
  if (url.pathname.startsWith('/api/')) {
    try {
      if (!env.DB) return json({ error: 'Storage is unavailable right now.' }, 503);
      await ensureSchema(env);
      if (request.method !== 'GET' && request.method !== 'HEAD' && !isSameOriginRequest(request, env.APP_ORIGIN)) {
        return json({ error: 'Cross-origin request denied.' }, 403);
      }
      const resolved = await resolveUser(request, env, user);
      const response = await routeApi(request, env, resolved.user, url);
      return withCookies(response, resolved.setCookies);
    } catch (err) {
      console.error('API error:', (err && err.stack) || err);
      return json({ error: 'Server error. Try that again.' }, 500);
    }
  }
  if (!env.ASSETS) return new Response('Assets are unavailable.', { status: 503 });
  const response = await env.ASSETS.fetch(request);
  if (response.status === 404 && request.method === 'GET' && !url.pathname.includes('.')) {
    return env.ASSETS.fetch(new Request(new URL('/index.html', url), { method: 'GET', headers: request.headers }));
  }
  return response;
}
