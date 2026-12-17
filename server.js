// CAMP CHAOS — multiplayer server (HTTP + WebSocket, single port). Railway ready.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { GameSim } from './shared/sim.js';
import { COSMETIC_BY_ID, FREE_ITEMS, STARTING_COINS, DEFAULT_EQUIPPED, normalizeEquipped } from './shared/cosmetics.js';
import { getMap, MAP_COUNT } from './shared/maps.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');
const PROFILE_FILE = path.join(DATA_DIR, 'profiles.json');
const MAX_HUMANS = 10;
const TARGET_OPTIONS = [15, 25, 40];
const ROOM_DURATION = 300;
const COUNTDOWN = 8.0;

// ----------------------------------------------------------------------------- profiles
fs.mkdirSync(DATA_DIR, { recursive: true });
let profiles = {};
try {
  if (fs.existsSync(PROFILE_FILE)) profiles = JSON.parse(fs.readFileSync(PROFILE_FILE, 'utf8')) || {};
} catch (err) {
  console.error('Could not read profiles, starting fresh:', err.message);
  profiles = {};
}
let saveTimer = null;
function saveProfiles() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      const tmp = PROFILE_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(profiles));
      fs.renameSync(tmp, PROFILE_FILE);
    } catch (err) { console.error('Profile save failed:', err.message); }
  }, 400);
}

function makeProfile() {
  const owned = new Set(FREE_ITEMS);
  return { coins: STARTING_COINS, owned: [...owned], equipped: { ...DEFAULT_EQUIPPED } };
}
function getProfile(pid) {
  let p = profiles[pid];
  if (!p || typeof p !== 'object') p = makeProfile();
  const owned = new Set(FREE_ITEMS);
  if (Array.isArray(p.owned)) for (const id of p.owned) if (COSMETIC_BY_ID[id]) owned.add(id);
  const coins = Number.isFinite(p.coins) ? Math.max(0, Math.floor(p.coins)) : STARTING_COINS;
  const equipped = normalizeEquipped(p.equipped);
  for (const [slot, id] of Object.entries(equipped)) {
    const item = COSMETIC_BY_ID[id];
    if (!item || !owned.has(id)) equipped[slot] = DEFAULT_EQUIPPED[slot];
  }
  const clean = { coins, owned: [...owned], equipped };
  profiles[pid] = clean;
  return clean;
}
function publicProfile(pid) {
  const p = getProfile(pid);
  return { coins: p.coins, owned: p.owned, equipped: p.equipped };
}

// ----------------------------------------------------------------------------- helpers
function cleanText(s, max = 20, fallback = 'Recruit') {
  if (typeof s !== 'string') return fallback;
  const out = s.replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, max);
  return out || fallback;
}
function rid(n = 4) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  const bytes = crypto.randomBytes(n);
  for (let i = 0; i < n; i++) out += chars[bytes[i] % chars.length];
  return out;
}

// ----------------------------------------------------------------------------- state
const rooms = new Map();
const conns = new Map(); // ws -> conn
let nextConnNum = 1;

function totalOnline() { return conns.size; }

function lobbyList() {
  const list = [];
  for (const r of rooms.values()) {
    if (r.state === 'ended') continue;
    list.push({
      id: r.id, name: r.name, mapId: r.mapId, mapName: getMap(r.mapId).name, mapShort: getMap(r.mapId).short,
      hostName: r.humans.values().next().value?.name || 'Host',
      humans: r.humans.size, max: MAX_HUMANS, bots: r.botCount, targetKills: r.targetKills,
      state: r.state, duration: ROOM_DURATION, fill: r.state === 'waiting' ? r.humans.size + r.botCount : r.humans.size,
    });
  }
  list.sort((a, b) => (a.state === 'waiting' ? 0 : 1) - (b.state === 'waiting' ? 0 : 1) || b.humans - a.humans);
  return list;
}
function send(conn, obj) {
  if (conn && conn.ws.readyState === 1) {
    try { conn.ws.send(JSON.stringify(obj)); } catch { /* disconnected */ }
  }
}
function broadcastRoom(room) {
  const payload = roomPayload(room);
  for (const c of room.humans.values()) send(c, { ...payload, you: c.id });
}
function broadcastLobbies() {
  const msg = { t: 'lobbies', lobbies: lobbyList(), online: totalOnline() };
  for (const c of conns.values()) {
    if (!c.room) send(c, msg);
  }
}
function roomPayload(room) {
  const map = getMap(room.mapId);
  return {
    t: 'room',
    room: {
      id: room.id, name: room.name, hostId: room.hostId, state: room.state,
      mapId: room.mapId, mapName: map.name, mapShort: map.short, mapTheme: map.theme,
      botCount: room.botCount, targetKills: room.targetKills, duration: ROOM_DURATION, max: MAX_HUMANS,
      players: [...room.humans.values()].map((c) => ({
        id: c.id, name: c.name, isHost: c.id === room.hostId,
        cos: getProfile(c.pid).equipped,
      })),
      results: room.state === 'ended' && room.results ? room.results : null,
    },
  };
}
function makeRoom(conn, data) {
  const mapId = Math.min(MAP_COUNT - 1, Math.max(0, Math.round(Number(data.mapId) || 0)));
  const bots = Math.min(8, Math.max(0, Math.round(Number(data.bots) || 0)));
  const targetKills = TARGET_OPTIONS.includes(Number(data.targetKills)) ? Number(data.targetKills) : 25;
  let id = rid(4);
  while (rooms.has(id)) id = rid(4);
  const room = {
    id, name: cleanText(data.name, 26, `${conn.name}'s Squad`), hostId: conn.id,
    state: 'waiting', mapId, botCount: bots, targetKills, duration: ROOM_DURATION,
    humans: new Map(), sim: null, results: null, lastTick: 0, createdAt: Date.now(),
  };
  room.humans.set(conn.id, conn);
  conn.room = room.id;
  rooms.set(id, room);
  return room;
}
function destroyRoom(room) {
  room.state = 'dead';
  rooms.delete(room.id);
  if (room.sim) room.sim.removeAll?.();
}
function handleLeave(conn) {
  if (!conn.room) return;
  const room = rooms.get(conn.room);
  conn.room = null;
  if (!room) return;
  room.humans.delete(conn.id);
  if (room.sim) room.sim.removePlayer(conn.id);
  if (room.sim && room.state === 'playing') {
    const evMsg = { t: 'ev', ev: [{ type: 'leave', id: conn.id }] };
    for (const c of room.humans.values()) send(c, evMsg);
  }
  if (room.humans.size === 0) {
    destroyRoom(room);
  } else {
    if (room.hostId === conn.id) room.hostId = room.humans.keys().next().value;
    if (room.state === 'waiting' || room.state === 'ended') broadcastRoom(room);
  }
  send(conn, { t: 'room', room: null });
  broadcastLobbies();
}

function finishMatch(room, endEv) {
  room.state = 'ended';
  const rewards = {};
  for (const r of endEv.results) {
    if (r.isBot || !r.pid) continue;
    const reward = 25 + r.kills * 8 + (r.winner ? 160 : 0) + (endEv.reason === 'kills' && r.kills >= room.targetKills ? 40 : 0);
    rewards[r.pid] = reward;
    const p = getProfile(r.pid);
    p.coins += reward;
  }
  saveProfiles();
  room.results = endEv.results.map((r) => ({ id: r.id, name: r.name, isBot: r.isBot, kills: r.kills, deaths: r.deaths, hsKills: r.hsKills, bestStreak: r.bestStreak, winner: r.winner }));
  for (const c of room.humans.values()) {
    const r = endEv.results.find((x) => x.id === c.id);
    const reward = r ? rewards[r.pid] || 0 : 0;
    send(c, {
      t: 'end', results: room.results, winnerId: endEv.winnerId, reason: endEv.reason,
      reward, you: c.id, coins: getProfile(c.pid).coins,
    });
  }
  broadcastLobbies();
}

function startMatch(room) {
  const players = [];
  for (const c of room.humans.values()) {
    players.push({ id: c.id, pid: c.pid, name: c.name, cos: getProfile(c.pid).equipped, isBot: false });
  }
  const sim = new GameSim({
    mapId: room.mapId, players, botCount: room.botCount, targetKills: room.targetKills,
    duration: room.duration, startsIn: COUNTDOWN,
  });
  room.sim = sim;
  room.state = 'playing';
  room.results = null;
  room.endedAt = null;
  room.lastTick = performance.now();
  const roster = [...sim.players.values()].map((e) => ({
    id: e.id, name: e.name, isBot: e.isBot, cos: e.cos,
  }));
  for (const c of room.humans.values()) {
    send(c, {
      t: 'gameStart', you: c.id, mapId: room.mapId, targetKills: room.targetKills, duration: room.duration,
      startsIn: COUNTDOWN, players: roster, roomName: room.name,
    });
  }
  broadcastLobbies();
}

// ----------------------------------------------------------------------------- websocket
const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, online: totalOnline(), lobbies: lobbyList().length, rooms: rooms.size }));
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain' });
      res.end('Method Not Allowed');
      return;
    }
    let file = path.join(PUBLIC_DIR, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file.startsWith(PUBLIC_DIR)) { res.writeHead(403); res.end('Forbidden'); return; }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
      // SPA fallback to the single-file client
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
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
  }
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16 * 1024 });

function onMessage(conn, raw) {
  let msg;
  try { msg = JSON.parse(raw.toString()); } catch { return; }
  if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') return;

  // Inputs are high-frequency; handle before anything else.
  if (msg.t === 'input') {
    if (!conn.room) return;
    const room = rooms.get(conn.room);
    if (room && room.state === 'playing' && room.sim) room.sim.setInput(conn.id, msg);
    return;
  }

  if (msg.t === 'hello') {
    let pid = typeof msg.pid === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(msg.pid) ? msg.pid : null;
    if (!pid) pid = 'p_' + crypto.randomBytes(10).toString('base64url');
    const name = cleanText(msg.name, 18, 'Recruit');
    const renamed = conn.pid !== null && conn.name !== name;
    conn.pid = pid; conn.name = name;
    getProfile(pid);
    send(conn, { t: 'welcome', pid, name, profile: publicProfile(pid), lobbies: lobbyList(), online: totalOnline() });
    if (renamed && conn.room) {
      const room = rooms.get(conn.room);
      if (room && room.state === 'waiting') broadcastRoom(room);
    }
    broadcastLobbies();
    return;
  }

  if (msg.t === 'ping') { send(conn, { t: 'pong', c: msg.c }); return; }
  if (!conn.pid) { send(conn, { t: 'error', msg: 'No callsign yet.' }); return; }
  const profile = getProfile(conn.pid);

  if (msg.t === 'buy' || msg.t === 'equip') {
    const room = conn.room ? rooms.get(conn.room) : null;
    if (room && (room.state === 'playing')) { send(conn, { t: 'error', msg: 'The shop is closed during deployment.' }); return; }
    const item = COSMETIC_BY_ID[msg.id];
    if (!item) { send(conn, { t: 'error', msg: 'Unknown item.' }); return; }
    if (msg.t === 'buy') {
      if (profile.owned.includes(item.id)) { send(conn, { t: 'error', msg: 'You already own that.' }); return; }
      if (profile.coins < item.price) { send(conn, { t: 'error', msg: 'Not enough credits. Go bonk some heads.' }); return; }
      profile.coins -= item.price;
      profile.owned.push(item.id);
      profile.equipped[item.slot] = item.id;
    } else {
      if (!profile.owned.includes(item.id)) { send(conn, { t: 'error', msg: 'Buy it first.' }); return; }
      profile.equipped[item.slot] = item.id;
    }
    saveProfiles();
    send(conn, { t: 'profile', profile: publicProfile(conn.pid), note: msg.t === 'buy' ? `Unlocked ${item.name}` : null });
    if (room && room.state === 'waiting') broadcastRoom(room);
    return;
  }

  if (msg.t === 'practiceReward') {
    // Offline practice rewards are reported by the client; keep them in the same online wallet.
    const room = conn.room ? rooms.get(conn.room) : null;
    if (room && room.state === 'playing') return;
    const kills = Math.max(0, Math.min(300, Math.floor(Number(msg.kills) || 0)));
    const reward = 25 + kills * 8 + (msg.winner ? 160 : 0) + (msg.reached ? 40 : 0);
    profile.coins += reward;
    saveProfiles();
    send(conn, { t: 'profile', profile: publicProfile(conn.pid), note: null, practiceReward: reward });
    return;
  }

  if (msg.t === 'createLobby') {
    if (conn.room) { send(conn, { t: 'error', msg: 'Leave your current lobby first.' }); return; }
    if ([...rooms.values()].filter((r) => r.state !== 'ended').length >= 30) { send(conn, { t: 'error', msg: 'Too many lobbies right now. Try joining one.' }); return; }
    const room = makeRoom(conn, msg);
    send(conn, { ...roomPayload(room), you: conn.id });
    broadcastLobbies();
    return;
  }

  if (msg.t === 'joinLobby') {
    if (conn.room) { send(conn, { t: 'error', msg: 'Leave your current lobby first.' }); return; }
    const room = rooms.get(String(msg.lobbyId || '').toUpperCase());
    if (!room) { send(conn, { t: 'error', msg: 'Lobby not found. It may have closed.' }); return; }
    if (room.state !== 'waiting') { send(conn, { t: 'error', msg: 'That lobby is already deployed.' }); return; }
    if (room.humans.size >= MAX_HUMANS) { send(conn, { t: 'error', msg: 'That lobby is full.' }); return; }
    room.humans.set(conn.id, conn);
    conn.room = room.id;
    send(conn, { ...roomPayload(room), you: conn.id });
    broadcastRoom(room);
    broadcastLobbies();
    return;
  }

  if (msg.t === 'leaveLobby') { handleLeave(conn); return; }

  const room = conn.room ? rooms.get(conn.room) : null;
  if (!room) { send(conn, { t: 'error', msg: 'You are not in a lobby.' }); return; }

  if (msg.t === 'updateLobby') {
    if (room.hostId !== conn.id) { send(conn, { t: 'error', msg: 'Only the host can change settings.' }); return; }
    if (room.state !== 'waiting') { send(conn, { t: 'error', msg: 'Settings are locked during deployment.' }); return; }
    if (msg.name !== undefined) room.name = cleanText(msg.name, 26, room.name);
    if (msg.mapId !== undefined) room.mapId = Math.min(MAP_COUNT - 1, Math.max(0, Math.round(Number(msg.mapId) || 0)));
    if (msg.bots !== undefined) room.botCount = Math.min(8, Math.max(0, Math.round(Number(msg.bots) || 0)));
    if (msg.targetKills !== undefined) room.targetKills = TARGET_OPTIONS.includes(Number(msg.targetKills)) ? Number(msg.targetKills) : room.targetKills;
    broadcastRoom(room);
    broadcastLobbies();
    return;
  }

  if (msg.t === 'start') {
    if (room.hostId !== conn.id) { send(conn, { t: 'error', msg: 'Only the host can start the match.' }); return; }
    if (room.state !== 'waiting') return;
    startMatch(room);
    return;
  }

  if (msg.t === 'rematch') {
    if (room.hostId !== conn.id) { send(conn, { t: 'error', msg: 'Only the host can call a rematch.' }); return; }
    if (room.state !== 'ended') return;
    room.state = 'waiting'; room.sim = null; room.results = null; room.endedAt = null;
    broadcastRoom(room);
    broadcastLobbies();
    return;
  }
}

wss.on('connection', (ws, req) => {
  const conn = {
    id: 'p' + crypto.randomBytes(4).toString('hex'),
    num: nextConnNum++, ws, pid: null, name: 'Recruit', room: null, alive: true,
  };
  conns.set(ws, conn);
  ws.on('pong', () => { conn.alive = true; });
  ws.on('message', (raw) => {
    try { onMessage(conn, raw); }
    catch (err) { console.error('Message error:', err); send(conn, { t: 'error', msg: 'Server hiccup. Try that again.' }); }
  });
  ws.on('close', () => {
    conns.delete(ws);
    try { handleLeave(conn); } catch (err) { console.error('Leave error:', err.message); }
    broadcastLobbies();
  });
  ws.on('error', () => { try { ws.terminate(); } catch { /* ignore */ } });
});

// Heartbeat to clean up dead connections
const heartbeat = setInterval(() => {
  for (const [ws, conn] of conns.entries()) {
    if (!conn.alive) { try { ws.terminate(); } catch { /* ignore */ } continue; }
    conn.alive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30000);

// ----------------------------------------------------------------------------- game loop (30 Hz)
const TICK_MS = 1000 / 30;
let lastLoop = performance.now();
const gameLoop = setInterval(() => {
  const loopNow = performance.now();
  for (const room of [...rooms.values()]) {
    if (room.state !== 'playing' || !room.sim) continue;
    let dt = (loopNow - room.lastTick) / 1000;
    room.lastTick = loopNow;
    if (dt <= 0) continue;
    if (dt > 0.1) dt = 0.1;
    try {
      room.sim.step(dt);
      const snap = room.sim.snapshot();
      snap.t = 'snap';
      const snapStr = JSON.stringify(snap);
      for (const c of room.humans.values()) {
        if (c.ws.readyState === 1) { try { c.ws.send(snapStr); } catch { /* ignore */ } }
      }
      const evs = room.sim.drainEvents();
      const endEv = evs.find((e) => e.type === 'end');
      const normal = evs.filter((e) => e.type !== 'end');
      if (normal.length) {
        const evStr = JSON.stringify({ t: 'ev', ev: normal });
        for (const c of room.humans.values()) {
          if (c.ws.readyState === 1) { try { c.ws.send(evStr); } catch { /* ignore */ } }
        }
      }
      if (endEv) finishMatch(room, endEv);
    } catch (err) {
      console.error('Room tick error:', err);
    }
  }
}, TICK_MS);

// Clean up stale empty rooms
const roomSweep = setInterval(() => {
  const now = Date.now();
  for (const room of [...rooms.values()]) {
    if (room.humans.size === 0 && now - room.createdAt > 15000) destroyRoom(room);
    else if (room.state === 'ended' && room.humans.size > 0) {
      // Keep results screens around for a while, but never forever.
      if (!room.endedAt) room.endedAt = now;
      if (now - room.endedAt > 20 * 60 * 1000) {
        for (const c of room.humans.values()) { c.room = null; send(c, { t: 'room', room: null }); }
        destroyRoom(room);
      }
    }
  }
}, 30000);

server.listen(PORT, HOST, () => {
  console.log(`CAMP CHAOS server listening on http://${HOST}:${PORT}`);
  console.log(`Health: /health   WebSocket: /ws   Profiles: ${PROFILE_FILE}`);
});

function shutdown() {
  clearInterval(heartbeat); clearInterval(gameLoop); clearInterval(roomSweep);
  try {
    if (saveTimer) clearTimeout(saveTimer);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PROFILE_FILE, JSON.stringify(profiles));
  } catch { /* ignore */ }
  wss.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
process.on('uncaughtException', (err) => console.error('Uncaught exception:', err));
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
