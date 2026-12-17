// CAMP CHAOS — Sites Worker: static assets, Freebuff sign-in, D1 lobbies and realtime tickets.
import { createFreebuffAuth, isSameOriginRequest } from '@freebuff/auth';
import { createRealtimeTicket, publishRealtime } from '../freebuff-realtime/server.js';
import { MAP_COUNT, getMap } from '../shared/maps.js';
import { normalizeEquipped } from '../shared/cosmetics.js';

const MAX_HUMANS = 5;
const TARGET_OPTIONS = [15, 25, 40];
const ROOM_DURATION = 300;
const MAX_ACTIVE_LOBBIES = 30;
const ID_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const GUEST_COOKIE = 'chaos_guest';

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

function cleanText(s, max = 20, fallback = 'Recruit') {
  if (typeof s !== 'string') return fallback;
  const out = s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  return out || fallback;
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
function withCookie(response, cookie) {
  if (!cookie) return response;
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', cookie);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}
// No sign-in required: use a Freebuff user when present, otherwise a server-issued guest cookie.
async function resolveUser(request, env, authUser) {
  if (authUser && authUser.sub) {
    return { user: { sub: String(authUser.sub), name: authUser.name || null, guest: false }, setCookie: null };
  }
  const existing = readCookie(request, GUEST_COOKIE);
  if (/^[a-f0-9]{32}$/.test(existing)) {
    const row = await env.DB.prepare('SELECT id FROM guests WHERE id = ?').bind(existing).first();
    if (row) return { user: { sub: 'g_' + existing, name: null, guest: true }, setCookie: null };
  }
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  let gid = '';
  for (const b of bytes) gid += b.toString(16).padStart(2, '0');
  await env.DB.prepare('INSERT OR IGNORE INTO guests (id, created_at) VALUES (?, ?)').bind(gid, Date.now()).run();
  return { user: { sub: 'g_' + gid, name: null, guest: true }, setCookie: guestCookieHeader(gid, env) };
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

async function ensureSchema(env) {
  if (!env.DB) throw new Error('D1 binding DB is missing.');
  if (!schemaPromise) {
    schemaPromise = env.DB.batch([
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
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_lobby_members_user ON lobby_members(user_id)'),
      env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_lobbies_updated ON lobbies(updated_at)'),
    ]).catch((err) => { schemaPromise = null; throw err; });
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
    ]);
  } catch (err) { console.error('Lobby cleanup failed:', err && err.message); }
}

async function publish(env, lobbyId, data) {
  try { await publishRealtime(env, { room: 'lobby:' + lobbyId, event: 'lobby', data }); }
  catch (err) { console.error('Realtime publish failed:', err && err.message); }
}

async function getLobby(env, id) {
  return env.DB.prepare('SELECT * FROM lobbies WHERE id = ?').bind(id).first();
}
async function getMembers(env, id) {
  const res = await env.DB.prepare('SELECT user_id, name, cos_json FROM lobby_members WHERE lobby_id = ? ORDER BY joined_at ASC').bind(id).all();
  return res.results || [];
}
function roomPayload(lobby, members) {
  const map = getMap(lobby.map_id);
  let results = null;
  if (lobby.state === 'ended' && lobby.results_json) { try { results = JSON.parse(lobby.results_json); } catch { results = null; } }
  return {
    id: lobby.id, name: lobby.name, hostId: lobby.host_id, state: lobby.state,
    mapId: lobby.map_id, mapName: map.name, mapShort: map.short, mapTheme: map.theme,
    botCount: lobby.bots, targetKills: lobby.target_kills, duration: ROOM_DURATION, max: MAX_HUMANS,
    players: members.map((m) => ({ id: m.user_id, name: m.name, isHost: m.user_id === lobby.host_id, cos: parseCos(m.cos_json) })),
    results, winnerId: lobby.winner_id || null, reason: lobby.end_reason || null,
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
  return {
    id: lobby.id, name: lobby.name, mapId: lobby.map_id, mapName: map.name, mapShort: map.short,
    hostName: lobby.host_name || 'Host', humans, max: MAX_HUMANS, bots: lobby.bots, targetKills: lobby.target_kills,
    state: lobby.state, duration: ROOM_DURATION, fill: lobby.state === 'waiting' ? humans + lobby.bots : humans,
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

// ----------------------------------------------------------------------------- API routes
async function routeApi(request, env, user, url) {
  const method = request.method;
  const path = url.pathname;

  if ((path === '/api/session' || path === '/api/me') && method === 'GET') {
    return json({ user: { sub: user.sub, name: user.name || null, guest: !!user.guest } });
  }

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
    const mapId = clampInt(body.mapId, 0, MAP_COUNT - 1, 0);
    const bots = clampInt(body.bots, 0, 8, 3);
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
        env.DB.prepare('INSERT INTO lobbies (id, name, host_id, host_name, map_id, bots, target_kills, state, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(id, name, user.sub, callsign, mapId, bots, targetKills, 'waiting', now, now),
        env.DB.prepare('INSERT INTO lobby_members (lobby_id, user_id, name, cos_json, joined_at) VALUES (?, ?, ?, ?, ?)')
          .bind(id, user.sub, callsign, cosJson, now),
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
      const countRow = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members WHERE lobby_id = ?').bind(id).first();
      if ((Number(countRow && countRow.n) || 0) >= MAX_HUMANS) return json({ error: 'That lobby is full.' }, 409);
      await leaveUserFromAll(env, user.sub);
      const fresh = await getLobby(env, id);
      if (!fresh) return json({ error: 'Lobby not found. It may have closed.' }, 404);
      if (fresh.state !== 'waiting') return json({ error: 'That lobby is already deployed.' }, 409);
      const count2 = await env.DB.prepare('SELECT COUNT(*) AS n FROM lobby_members WHERE lobby_id = ?').bind(id).first();
      if ((Number(count2 && count2.n) || 0) >= MAX_HUMANS) return json({ error: 'That lobby is full.' }, 409);
      await env.DB.batch([
        env.DB.prepare('INSERT INTO lobby_members (lobby_id, user_id, name, cos_json, joined_at) VALUES (?, ?, ?, ?, ?)').bind(id, user.sub, callsign, cosJson, Date.now()),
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
      const name = body.name !== undefined ? cleanText(body.name, 26, lobby.name) : lobby.name;
      const mapId = body.mapId !== undefined ? clampInt(body.mapId, 0, MAP_COUNT - 1, lobby.map_id) : lobby.map_id;
      const bots = body.bots !== undefined ? clampInt(body.bots, 0, 8, lobby.bots) : lobby.bots;
      const targetKills = body.targetKills !== undefined && TARGET_OPTIONS.includes(Number(body.targetKills)) ? Number(body.targetKills) : lobby.target_kills;
      await env.DB.prepare('UPDATE lobbies SET name = ?, map_id = ?, bots = ?, target_kills = ?, updated_at = ? WHERE id = ?').bind(name, mapId, bots, targetKills, Date.now(), id).run();
      await publish(env, id, { type: 'update' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'start' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can start the match.' }, 403);
      if (lobby.state !== 'waiting') return json({ error: 'That match already started.' }, 409);
      await env.DB.prepare("UPDATE lobbies SET state = 'playing', results_json = NULL, winner_id = NULL, end_reason = NULL, updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
      await publish(env, id, { type: 'started' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'rematch' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can call a rematch.' }, 403);
      if (lobby.state !== 'ended') return json({ error: 'The match is still running.' }, 409);
      await env.DB.prepare("UPDATE lobbies SET state = 'waiting', results_json = NULL, winner_id = NULL, end_reason = NULL, updated_at = ? WHERE id = ?").bind(Date.now(), id).run();
      await publish(env, id, { type: 'waiting' });
      return json({ room: await loadRoom(env, id) });
    }

    if (action === 'end' && method === 'POST') {
      if (!isHost) return json({ error: 'Only the host can end the match.' }, 403);
      const { body, error } = await readJson(request);
      if (error) return json({ error }, 400);
      const rawResults = Array.isArray(body.results) ? body.results.slice(0, 16) : [];
      const results = rawResults.map((r) => ({
        id: cleanText(typeof r.id === 'string' ? r.id : '', 96, 'unknown'),
        name: cleanText(r.name, 20, 'Recruit'),
        isBot: !!r.isBot,
        kills: clampInt(r.kills, 0, 9999, 0),
        deaths: clampInt(r.deaths, 0, 9999, 0),
        hsKills: clampInt(r.hsKills, 0, 9999, 0),
        bestStreak: clampInt(r.bestStreak, 0, 9999, 0),
        winner: !!r.winner,
      }));
      const winnerId = cleanText(typeof body.winnerId === 'string' ? body.winnerId : '', 96, results.length ? results[0].id : '');
      const reason = body.reason === 'kills' ? 'kills' : 'time';
      const payload = { results, winnerId: results.some((r) => r.id === winnerId) ? winnerId : (results[0] ? results[0].id : null), reason };
      await env.DB.prepare("UPDATE lobbies SET state = 'ended', results_json = ?, winner_id = ?, end_reason = ?, updated_at = ? WHERE id = ?")
        .bind(JSON.stringify(payload.results), payload.winnerId, payload.reason, Date.now(), id).run();
      await publish(env, id, { type: 'ended', ...payload });
      return json({ ok: true });
    }

    return json({ error: 'Not found.' }, 404);
  }

  if (path === '/api/realtime/ticket' && method === 'POST') {
    const { body, error } = await readJson(request);
    if (error) return json({ error }, 400);
    const room = typeof body.room === 'string' ? body.room : '';
    const m = room.match(/^lobby:([A-Z0-9]{4})$/);
    if (!m) return json({ error: 'Invalid room.' }, 400);
    const lobbyId = m[1];
    const lobby = await getLobby(env, lobbyId);
    if (!lobby) return json({ error: 'Lobby not found.' }, 403);
    const member = await env.DB.prepare('SELECT 1 AS ok FROM lobby_members WHERE lobby_id = ? AND user_id = ?').bind(lobbyId, user.sub).first();
    if (!member) return json({ error: 'You are not a member of that room.' }, 403);
    try {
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
      return withCookie(response, resolved.setCookie);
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
