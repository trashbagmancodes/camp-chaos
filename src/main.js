// CAMP CHAOS — menu shell, online networking, armory, field manual and boot.
import * as THREE from 'three';
import { GameView } from './game.js';
import { GameSim } from '../shared/sim.js';
import { buildArena } from './world.js';
import { buildSoldier } from './soldier.js';
import { SoundFX } from './audio.js';
import { esc, fmtTime, swatch } from './hud.js';
import { COSMETIC_GROUPS, SLOTS, getCosmetic, normalizeEquipped, FREE_ITEMS, STARTING_COINS, COSMETIC_RARITY } from '../shared/cosmetics.js';
import { MAP_INFO, MAP_COUNT, getMap } from '../shared/maps.js';
import { WEAPONS, RARITY } from '../shared/weapons.js';
import { connectRealtime } from '../freebuff-realtime/browser.js';

const $ = (id) => document.getElementById(id);
const LS_ID = 'campchaos_identity', LS_PROF = 'campchaos_profile_v1', LS_SET = 'campchaos_settings';

function loadJSON(key, fallback) { try { const raw = localStorage.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch { return fallback; } }
function saveJSON(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* storage blocked */ } }
function randId(len = 16) {
  const chars = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
  let out = '';
  try { const buf = new Uint8Array(len); crypto.getRandomValues(buf); for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length]; }
  catch { for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)]; }
  return out;
}

// ------------------------------------------------------------------ local state
const identity = (() => {
  const raw = loadJSON(LS_ID, null) || {};
  const pid = typeof raw.pid === 'string' && /^[A-Za-z0-9_-]{6,64}$/.test(raw.pid) ? raw.pid : 'p_' + randId(18);
  const name = typeof raw.name === 'string' ? raw.name.slice(0, 18) : '';
  return { pid, name };
})();
function saveIdentity() { saveJSON(LS_ID, { pid: identity.pid, name: identity.name }); }

function freshProfile() { return { coins: STARTING_COINS, owned: [...FREE_ITEMS], equipped: normalizeEquipped({}) }; }
function cleanProfile(p) {
  const def = normalizeEquipped({});
  const owned = new Set(FREE_ITEMS);
  if (p && Array.isArray(p.owned)) for (const id of p.owned) if (getCosmetic(id)) owned.add(id);
  const coins = p && Number.isFinite(p.coins) ? Math.max(0, Math.min(9999999, Math.floor(p.coins))) : STARTING_COINS;
  const equipped = normalizeEquipped(p && p.equipped);
  for (const slot of Object.keys(equipped)) if (!owned.has(equipped[slot])) equipped[slot] = def[slot];
  return { coins, owned: [...owned], equipped };
}
let localProfile = cleanProfile(loadJSON(LS_PROF, null) || freshProfile());
function saveLocalProfile() { saveJSON(LS_PROF, localProfile); }
const settings = (() => {
  const raw = loadJSON(LS_SET, null) || {};
  const s = Number(raw.sensitivity);
  return { sensitivity: Number.isFinite(s) ? Math.max(0.4, Math.min(2.2, s)) : 1, muted: !!raw.muted, firstPerson: !!raw.firstPerson };
})();
function saveSettings() { saveJSON(LS_SET, settings); }

const THEME_META = {
  desert: { grad: 'linear-gradient(135deg,#f0b26d,#c4763a 55%,#6a4e34)', color: '#ffb86b', tag: 'GOLDEN HOUR' },
  snow: { grad: 'linear-gradient(135deg,#eef8ff,#9cc2de 55%,#3f6484)', color: '#a9d8ff', tag: 'CRISP DAYLIGHT' },
  neon: { grad: 'linear-gradient(135deg,#5b2a9e,#24318c 50%,#e0397a)', color: '#ff62b4', tag: '02:40 · RAIN' },
  warehouse: { grad: 'linear-gradient(135deg,#8b95a0,#4b5663 55%,#c48a3a)', color: '#ffc76b', tag: 'OVERCAST · STEEL' },
  club: { grad: 'linear-gradient(135deg,#8fd0f2,#6aa35a 55%,#e7d6ad)', color: '#f2d78a', tag: 'BRIGHT MORNING' },
};

const app = {
  canvas: $('gl'), renderer: null, audio: null,
  identity, settings, profile: localProfile,
  user: null, authChecked: false,
  online: false, lobbies: [], room: null, onlineCount: 0,
  rt: null, rtStatus: 'closed', rtReady: false, presence: [], rtRoom: '',
  host: null, matchId: null, matchWatch: null, lobbyTimer: null,
  view: 'play', game: null,
  offlineCfg: { mapId: 0, bots: 5, kills: 25 },
  previewMap: 0, manualBuilt: false,
  addOfflineCoins(amount) {
    const amt = Math.max(0, Math.floor(amount || 0));
    localProfile.coins = Math.max(0, localProfile.coins + amt);
    saveLocalProfile();
    app.profile = localProfile;
    updateCoinsUI();
    return localProfile.coins;
  },
};

// ------------------------------------------------------------------ renderer + backdrop
const renderer = new THREE.WebGLRenderer({ canvas: app.canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
app.renderer = renderer;
const audio = new SoundFX();
audio.setMuted(!!settings.muted);
app.audio = audio;

const bd = { camera: null, scenes: new Map(), mapId: -1, cur: null, t: 0 };

function buildSceneFor(mapId) {
  const map = getMap(mapId);
  const scene = new THREE.Scene();
  const arena = buildArena(mapId, renderer);
  scene.add(arena.root);
  scene.background = arena.env.fog.color.clone();
  scene.fog = new THREE.Fog(arena.env.fog.color.clone(), arena.env.fog.near, arena.env.fog.far);
  return { scene, arena, map };
}
function ensureBackdrop(mapId) {
  mapId = Math.max(0, Math.min(MAP_COUNT - 1, Math.round(Number(mapId) || 0)));
  if (!bd.camera) bd.camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 800);
  bd.camera.fov = 52; bd.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); bd.camera.updateProjectionMatrix();
  if (!bd.scenes.has(mapId)) bd.scenes.set(mapId, buildSceneFor(mapId));
  if (bd.mapId !== mapId) {
    bd.cur = bd.scenes.get(mapId); bd.mapId = mapId; bd.t = 0;
  }
  renderer.toneMappingExposure = bd.cur.map.theme === 'neon' ? 1.22 : bd.cur.map.theme === 'snow' ? 1.02 : bd.cur.map.theme === 'warehouse' ? 1.08 : 1.04;
  if (!app.game) renderer.setSize(window.innerWidth, window.innerHeight, false);
  $('menu').classList.remove('hidden');
  document.body.classList.remove('in-match');
  updateBackdropCamera();
}
function setPreviewMap(mapId) {
  mapId = Math.max(0, Math.min(MAP_COUNT - 1, Math.round(Number(mapId) || 0)));
  app.previewMap = mapId;
  if (!app.game) ensureBackdrop(mapId);
}
function updateBackdropCamera() {
  if (!bd.cur || !bd.camera) return;
  const a = bd.t * 0.05 + 0.7, r = 35 + Math.sin(bd.t * 0.07) * 3;
  bd.camera.position.set(Math.cos(a) * r, 12.5 + Math.sin(bd.t * 0.11) * 2.4, Math.sin(a) * r);
  bd.camera.lookAt(0, 3.4, 0);
}

let lastMain = 0;
function mainLoop(ts) {
  requestAnimationFrame(mainLoop);
  const now = ts / 1000;
  const dt = Math.min(0.05, Math.max(0.001, now - (lastMain || now)));
  lastMain = now;
  if (app.game || !bd.cur || !bd.camera) return;
  if ($('menu').classList.contains('hidden')) return;
  if (Math.abs(bd.camera.aspect - window.innerWidth / Math.max(1, window.innerHeight)) > 0.001) {
    bd.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); bd.camera.updateProjectionMatrix();
  }
  bd.t += dt;
  updateBackdropCamera();
  bd.cur.arena.update(dt, bd.t, bd.camera);
  renderer.render(bd.cur.scene, bd.camera);
}

// ------------------------------------------------------------------ tiny UI helpers
function toast(msg, type = '', ms = 3200) {
  const box = $('toasts');
  if (!box) return;
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 280); }, ms);
}
function updateCoinsUI() {
  const c = app.profile ? app.profile.coins : 0;
  const a = $('coin-count'), b = $('shop-coins');
  if (a) a.textContent = c;
  if (b) b.textContent = c;
}
// ------------------------------------------------------------------ networking (Sites API + realtime)
const net = { status: 'idle', error: '', timer: null };
const HOST_SNAP_INTERVAL = 1 / 18; // snapshots per second sent by the host browser
const CLIENT_INPUT_INTERVAL = 1 / 15; // inputs per second sent by each client browser
let lobbyPolling = false, loadoutTimer = 0;

function updateNetUI() {
  const el = $('foot-status');
  if (!el) return;
  if (net.status === 'file') el.innerHTML = '<b>STANDALONE FILE</b> · OFFLINE PRACTICE READY';
  else if (net.status === 'online') el.innerHTML = `<b>ONLINE</b> · ${app.onlineCount} TROOPER${app.onlineCount === 1 ? '' : 'S'} IN LOBBIES`;
  else if (net.status === 'connecting') el.innerHTML = 'STARTING SESSION…';
  else el.innerHTML = '<b>OFFLINE</b> · PRACTICE READY';
}

async function api(path, { method = 'GET', body, keepalive = false } = {}) {
  const controller = keepalive ? null : new AbortController();
  const timer = controller ? setTimeout(() => controller.abort(), 12000) : null;
  const init = { method, credentials: 'same-origin', cache: 'no-store', headers: {} };
  if (body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
  if (keepalive) init.keepalive = true; else init.signal = controller.signal;
  try {
    const res = await fetch(path, init);
    let data = null; try { data = await res.json(); } catch { /* not JSON */ }
    if (res.status === 401) handleSignedOut();
    return { ok: res.ok, status: res.status, data };
  } catch { return { ok: false, status: 0, data: null }; }
  finally { if (timer) clearTimeout(timer); }
}
const apiErr = (res, fallback) => (res && res.data && typeof res.data.error === 'string' ? res.data.error : fallback);

function applyUserToCallsign() {
  if (identity.name || !app.user) return;
  const suggested = String(app.user.name || '').toUpperCase().replace(/[^A-Z0-9 _\-.]/g, '').trim().slice(0, 18) || 'RECRUIT';
  identity.name = suggested; saveIdentity();
  const cs = $('callsign'); if (cs && document.activeElement !== cs) cs.value = suggested;
}

function handleSignedOut() {
  closeRealtime(); stopHost(); stopMatchWatch(); disposeOnlineGame();
  app.user = null; app.online = false; app.room = null; app.lobbies = []; app.presence = []; app.onlineCount = 0; app.matchId = null; app.profile = localProfile;
  net.status = 'offline'; net.error = 'Session ended. Retry to reconnect.';
  document.body.classList.remove('in-match');
  ensureBackdrop(app.previewMap);
  if (app.view !== 'play') setTab('play', true);
  updateCoinsUI(); updateNetUI(); renderOnlinePanel();
  if (app.view === 'armory') renderShop();
}

async function refreshSession() {
  net.status = 'connecting'; net.error = ''; renderOnlinePanel(); updateNetUI();
  const res = await api('/api/session');
  app.authChecked = true;
  if (!res.ok || !res.data || !res.data.user) {
    if (net.status === 'connecting') { net.status = 'offline'; net.error = 'Could not start an online session.'; renderOnlinePanel(); updateNetUI(); }
    return;
  }
  app.user = res.data.user; app.online = true; net.status = 'online';
  applyUserToCallsign();
  updateCoinsUI(); updateNetUI();
  await refreshLobbies();
  if (app.room) await refreshRoom(); else renderOnlinePanel();
  if (app.view === 'armory') renderShop();
}

function startLobbyTimer() {
  clearInterval(app.lobbyTimer);
  app.lobbyTimer = setInterval(async () => {
    if (lobbyPolling || !app.user || net.status !== 'online' || document.hidden) return;
    lobbyPolling = true;
    try {
      if (app.room) await refreshRoom(); else await refreshLobbies();
    } finally { lobbyPolling = false; }
  }, 4000);
}

async function refreshLobbies() {
  if (!app.user) return;
  const res = await api('/api/lobbies');
  if (!res.ok) return;
  app.lobbies = Array.isArray(res.data.lobbies) ? res.data.lobbies : [];
  app.onlineCount = Number(res.data.online) || 0;
  const sig = JSON.stringify([app.onlineCount, app.lobbies]);
  if (app.lobbySig === sig) return;
  app.lobbySig = sig;
  updateNetUI(); renderLobbyList();
}

async function refreshRoom() {
  if (!app.room || !app.user) return;
  const res = await api('/api/lobbies/' + app.room.id);
  if (!res.ok) {
    if (res.status === 404 || res.status === 403) handleLobbyClosed('That lobby closed.');
    return;
  }
  if (!app.room || !app.user) return;
  const room = res.data.room;
  room.you = app.user.sub;
  app.room = room;
  reconcileRoom();
}

function disposeOnlineGame() {
  if (app.game) { const g = app.game; app.game = null; try { g.dispose(); } catch { /* ignore */ } }
}

function roomRenderKey(r) {
  return JSON.stringify([r.id, r.name, r.hostId, r.state, r.mapId, r.botCount, r.targetKills, (r.players || []).map((p) => [p.id, p.name, p.isHost, p.cos])]);
}

function reconcileRoom() {
  const r = app.room; if (!r || !app.user) return;
  if (r.state === 'waiting') {
    if (app.game && app.game.mode === 'online') { disposeOnlineGame(); document.body.classList.remove('in-match'); }
    stopHost(); stopMatchWatch(); app.matchId = null;
    app.previewMap = r.mapId;
    if (app.view !== 'play') setTab('play', true);
    ensureBackdrop(r.mapId);
    const key = roomRenderKey(r);
    if (app.roomKey !== key) { app.roomKey = key; renderOnlinePanel(); }
  } else if (r.state === 'playing') {
    if (r.hostId === app.user.sub) {
      if (!app.host) startHostMatch();
      else if (!app.host.ended) {
        const inRoom = new Set((r.players || []).map((p) => p.id));
        for (const [pid, ent] of [...app.host.sim.players.entries()]) {
          if (!ent.isBot && !inRoom.has(pid)) app.host.sim.removePlayer(pid);
        }
      }
    } else if (!app.game) {
      broadcast('sync', {});
    }
  } else if (r.state === 'ended') {
    if (app.game && app.game.mode === 'online' && !app.game.resultsOpen && Array.isArray(r.results)) {
      app.game.onEnd({ results: r.results, winnerId: r.winnerId, reason: r.reason });
    }
  }
}

function handleLobbyClosed(msg) {
  closeRealtime(); stopHost(); stopMatchWatch(); disposeOnlineGame();
  const hadRoom = !!app.room;
  app.room = null; app.presence = []; app.matchId = null;
  document.body.classList.remove('in-match');
  ensureBackdrop(app.previewMap);
  if (app.view !== 'play') setTab('play', true);
  if (msg && (hadRoom || app.room)) toast(msg, 'error');
  renderOnlinePanel(); refreshLobbies();
}

// ------------------------------------------------------------------ realtime room
function closeRealtime() {
  if (app.rt) { const rt = app.rt; app.rt = null; try { rt.close(); } catch { /* ignore */ } }
  app.rtRoom = ''; app.rtReady = false; app.rtStatus = 'closed';
}
function broadcast(event, data) {
  if (!app.rt || !app.rtReady) return false;
  try { return !!app.rt.broadcast(event, data); } catch { return false; }
}
function sendPresence() {
  if (!app.rt || !app.rtReady) return;
  try { app.rt.presence({ name: identity.name || 'Recruit' }); } catch { /* ignore */ }
}
function connectRoomRealtime(roomId) {
  closeRealtime();
  app.rtRoom = roomId;
  app.rt = connectRealtime({
    room: 'lobby:' + roomId,
    onStatus: (status) => {
      app.rtStatus = status;
      if (status === 'connected') {
        const wasReady = app.rtReady;
        app.rtReady = true;
        if (!wasReady) onRealtimeReady();
      } else {
        app.rtReady = false;
        if (status === 'unauthorized') refreshRoom();
      }
    },
    onMessage: (msg) => onRealtimeMessage(msg),
  });
}

function onRealtimeReady() {
  if (!app.room || !app.user) return;
  sendPresence();
  const isHost = app.room.hostId === app.user.sub;
  if (app.room.state === 'playing') {
    if (isHost && app.host) broadcast('start', app.host.startPayload);
    else if (!isHost) broadcast('sync', {});
  } else if (app.room.state === 'waiting') {
    refreshRoom();
  }
}

function onRealtimeMessage(msg) {
  if (!msg || typeof msg !== 'object' || !app.room || !app.user) return;
  if (msg.type === 'ready') { sendPresence(); return; }
  if (msg.type === 'presence') { app.presence = Array.isArray(msg.members) ? msg.members : []; return; }
  if (msg.type !== 'broadcast') return;
  const event = msg.event;
  const data = msg.data && typeof msg.data === 'object' ? msg.data : {};
  const from = msg.userId;
  if (event === 'lobby') { onLobbyEvent(data); return; }
  if (event === 'snap') {
    const g = app.game;
    if (from !== app.room.hostId || !g || g.mode !== 'online' || g.resultsOpen) return;
    g.onSnapshot(data.snap);
    if (Array.isArray(data.ev) && data.ev.length) g.handleEvents(data.ev);
    return;
  }
  if (event === 'ev') {
    const g = app.game;
    if (from === app.room.hostId && g && g.mode === 'online' && Array.isArray(data.ev)) g.handleEvents(data.ev);
    return;
  }
  if (event === 'start') {
    if (from === app.user.sub || (data.hostId && data.hostId !== app.room.hostId)) return;
    if (app.game && app.matchId === data.matchId) return;
    beginClientMatch(data);
    return;
  }
  if (event === 'sync') {
    const h = app.host;
    if (app.room.hostId === app.user.sub && h && !h.ended) broadcast('start', h.startPayload);
    return;
  }
  if (event === 'input') {
    const h = app.host;
    if (h && !h.ended && from && from !== app.user.sub) h.onInput(from, data);
    return;
  }
  if (event === 'end') {
    const g = app.game;
    if (g && g.mode === 'online' && !g.resultsOpen) g.onEnd(data);
  }
}

function onLobbyEvent(data) {
  if (!app.room || typeof data.type !== 'string') return;
  if (data.type === 'closed') { handleLobbyClosed('The host closed the lobby.'); return; }
  if (data.type === 'started') {
    refreshRoom();
    if (app.user && app.room.hostId === app.user.sub) { if (!app.host) startHostMatch(); }
    else if (!app.game) broadcast('sync', {});
    return;
  }
  if (data.type === 'waiting') {
    disposeOnlineGame(); stopHost(); stopMatchWatch(); app.matchId = null;
    document.body.classList.remove('in-match');
    refreshRoom();
    return;
  }
  if (data.type === 'ended') {
    const payload = { results: data.results || [], winnerId: data.winnerId, reason: data.reason };
    app.room.state = 'ended'; app.room.results = payload.results; app.room.winnerId = payload.winnerId; app.room.reason = payload.reason;
    const g = app.game;
    if (g && g.mode === 'online' && !g.resultsOpen) g.onEnd(payload);
    return;
  }
  if (data.type === 'update') refreshRoom();
}

// ------------------------------------------------------------------ lobby API actions
function onJoinedRoom(room) {
  if (!app.user) return;
  app.room = { ...room, you: app.user.sub };
  app.roomKey = roomRenderKey(app.room);
  app.previewMap = app.room.mapId;
  if (app.view !== 'play') setTab('play', true);
  ensureBackdrop(app.room.mapId);
  connectRoomRealtime(app.room.id);
  renderOnlinePanel();
  refreshLobbies();
}

async function createLobby() {
  if (!app.user) return;
  const name = (onlineUi.createName || '').trim() || `${identity.name || 'Recruit'}'s Squad`;
  const res = await api('/api/lobbies', { method: 'POST', body: { name, callsign: identity.name || 'Recruit', mapId: onlineUi.createMap, bots: onlineUi.createBots, targetKills: onlineUi.createKills, cos: localProfile.equipped } });
  if (!res.ok) { toast(apiErr(res, 'Could not open the lobby.'), 'error'); audio.error(); return; }
  audio.ui(); onJoinedRoom(res.data.room);
}

async function joinLobby(id) {
  if (!app.user) return;
  const res = await api('/api/lobbies/' + encodeURIComponent(id) + '/join', { method: 'POST', body: { callsign: identity.name || 'Recruit', cos: localProfile.equipped } });
  if (!res.ok) { toast(apiErr(res, 'Could not join that lobby.'), 'error'); audio.error(); refreshLobbies(); return; }
  audio.ui(); onJoinedRoom(res.data.room);
}

async function updateLobby(patch) {
  if (!app.room || !app.user) return;
  const res = await api('/api/lobbies/' + app.room.id + '/update', { method: 'POST', body: patch });
  if (!res.ok) { toast(apiErr(res, 'Could not update the lobby.'), 'error'); return; }
  app.room = { ...res.data.room, you: app.user.sub };
  app.roomKey = roomRenderKey(app.room);
  app.previewMap = app.room.mapId;
  ensureBackdrop(app.room.mapId);
  renderOnlinePanel();
}

async function startLobby() {
  if (!app.room || !app.user) return;
  const res = await api('/api/lobbies/' + app.room.id + '/start', { method: 'POST', body: {} });
  if (!res.ok) { toast(apiErr(res, 'Could not start the match.'), 'error'); return; }
  app.room = { ...res.data.room, you: app.user.sub };
  startHostMatch();
}

async function rematchLobby() {
  if (!app.room || !app.user) return;
  const res = await api('/api/lobbies/' + app.room.id + '/rematch', { method: 'POST', body: {} });
  if (!res.ok) { toast(apiErr(res, 'Could not call a rematch.'), 'error'); return; }
  disposeOnlineGame(); stopHost(); stopMatchWatch(); app.matchId = null;
  document.body.classList.remove('in-match');
  app.room = { ...res.data.room, you: app.user.sub };
  app.roomKey = roomRenderKey(app.room);
  ensureBackdrop(app.room.mapId);
  if (app.view !== 'play') setTab('play', true);
  renderOnlinePanel();
}

function syncLoadoutSoon() {
  clearTimeout(loadoutTimer);
  loadoutTimer = setTimeout(() => {
    if (!app.room || !app.user) return;
    api('/api/lobbies/' + app.room.id + '/loadout', { method: 'POST', body: { callsign: identity.name || 'Recruit', cos: localProfile.equipped } }).then((res) => {
      if (res.ok && res.data && res.data.room && app.room) {
        app.room = { ...res.data.room, you: app.user.sub };
        app.roomKey = roomRenderKey(app.room);
        if (app.room.state === 'waiting') renderOnlinePanel();
      }
    });
  }, 450);
}

function leaveToMenu(msg) {
  closeRealtime(); stopHost(); stopMatchWatch(); disposeOnlineGame();
  const id = app.room && app.room.id;
  app.room = null; app.presence = []; app.matchId = null;
  if (id && app.user) api('/api/lobbies/' + id + '/leave', { method: 'POST', body: {}, keepalive: true });
  document.body.classList.remove('in-match');
  ensureBackdrop(app.previewMap);
  if (app.view !== 'play') setTab('play', true);
  if (msg) toast(msg, 'error');
  renderOnlinePanel(); refreshLobbies();
}

// ------------------------------------------------------------------ host-authoritative match
function stopHost() { if (app.host) app.host.ended = true; app.host = null; }
function stopMatchWatch() { clearInterval(app.matchWatch); app.matchWatch = null; }

function startMatchWatch() {
  stopMatchWatch();
  let hostMissingSince = 0;
  app.matchWatch = setInterval(() => {
    if (!app.room || !app.user || !app.game || app.game.mode !== 'online') { stopMatchWatch(); return; }
    if (app.room.hostId === app.user.sub) return;
    const now = Date.now();
    const hostPresent = (app.presence || []).some((m) => m && m.userId === app.room.hostId);
    if (hostPresent) hostMissingSince = 0; else if (!hostMissingSince) hostMissingSince = now;
    const silentMs = performance.now() - (app.game.lastSnapAt || 0);
    if ((hostMissingSince && now - hostMissingSince > 5000) || silentMs > 8000) leaveToMenu('The host left the match.');
  }, 1000);
}

function startHostMatch() {
  if (app.host || !app.room || !app.user || app.room.state !== 'playing') return;
  const players = (app.room.players || []).filter((p) => p && p.id && !p.isBot).map((p) => ({ id: p.id, name: p.name || 'Recruit', cos: p.cos }));
  if (!players.some((p) => p.id === app.user.sub)) return;
  const startsIn = 8;
  const sim = new GameSim({
    mapId: app.room.mapId, players, botCount: Math.min(8, Number(app.room.botCount) || 0),
    targetKills: Number(app.room.targetKills) || 25, duration: Number(app.room.duration) || 300, startsIn,
  });
  const roster = [...sim.players.values()].map((e) => ({ id: e.id, name: e.name, isBot: e.isBot, cos: e.cos }));
  const matchId = randId(10);
  const payload = {
    matchId, mapId: app.room.mapId, targetKills: app.room.targetKills, duration: app.room.duration || 300,
    startsIn, players: roster, roomName: app.room.name, hostId: app.user.sub, botCount: app.room.botCount,
  };
  app.host = {
    sim, matchId, startPayload: payload, ended: false, last: performance.now(), acc: 0, sendAcc: 0, raf: 0,
    onInput(id, data) { if (!this.ended) this.sim.setInput(id, data); },
  };
  app.matchId = matchId;
  broadcast('start', payload);
  startOnlineGame({ ...payload, you: app.user.sub, isHost: true });
  app.host.raf = requestAnimationFrame(hostLoop);
}

function hostLoop() {
  const h = app.host;
  if (!h || h.ended) return;
  const now = performance.now();
  let dt = (now - h.last) / 1000; h.last = now;
  if (!(dt > 0)) dt = 0;
  if (dt > 0.1) dt = 0.1;
  h.acc += dt;
  const STEP = 1 / 30;
  let steps = 0;
  while (h.acc >= STEP && steps < 4) {
    h.sim.step(STEP); h.acc -= STEP; steps++;
    if (h.sim.ended) break;
  }
  if (steps === 4) h.acc = 0;
  const evs = h.sim.drainEvents();
  const endEv = evs.find((e) => e.type === 'end');
  const normal = evs.filter((e) => e.type !== 'end');
  const snap = h.sim.snapshot();
  const g = app.game;
  if (g && g.mode === 'online' && g.active) {
    if (normal.length) g.handleEvents(normal);
    g.onSnapshot(snap);
  }
  h.sendAcc += dt;
  if (h.sendAcc >= HOST_SNAP_INTERVAL) {
    h.sendAcc = 0;
    if (!broadcast('snap', { snap, ev: normal })) broadcast('snap', { snap, ev: [] });
  }
  if (endEv) { finishHostMatch(endEv); return; }
  if (!h.ended) h.raf = requestAnimationFrame(hostLoop);
}

function finishHostMatch(endEv) {
  const h = app.host;
  if (h) { h.ended = true; if (h.raf) cancelAnimationFrame(h.raf); }
  const results = (endEv.results || []).map((r) => ({ id: r.id, name: r.name, isBot: r.isBot, kills: r.kills, deaths: r.deaths, hsKills: r.hsKills, bestStreak: r.bestStreak, winner: !!r.winner }));
  const payload = { results, winnerId: endEv.winnerId, reason: endEv.reason };
  broadcast('end', payload);
  if (app.room) { app.room.state = 'ended'; app.room.results = results; app.room.winnerId = payload.winnerId; app.room.reason = payload.reason; }
  if (app.room) {
    const id = app.room.id;
    api('/api/lobbies/' + id + '/end', { method: 'POST', body: payload }).then((res) => { if (!res.ok) console.warn('Could not save match results', res.status); });
  }
  const g = app.game;
  if (g && g.mode === 'online' && !g.resultsOpen) g.onEnd(payload);
}

function beginClientMatch(data) {
  if (!app.user || !app.room) return;
  if (data.hostId !== app.room.hostId) return;
  if (app.game && app.matchId === data.matchId) return;
  app.matchId = data.matchId || randId(10);
  startOnlineGame({ ...data, you: app.user.sub, isHost: false });
}

function startOfflineGame(cfg) {
  if (app.game) return;
  cfg = { mapId: Math.max(0, Math.min(MAP_COUNT - 1, Number(cfg.mapId) || 0)), bots: Math.max(0, Math.min(8, Number(cfg.bots) || 0)), kills: [15, 25, 40].includes(Number(cfg.kills)) ? Number(cfg.kills) : 25 };
  app.offlineCfg = cfg;
  app.previewMap = cfg.mapId;
  if (!app.online) app.profile = localProfile;
  audio.init();
  $('menu').classList.add('hidden');
  document.body.classList.add('in-match');
  const g = new GameView({
    app, mode: 'offline', mapId: cfg.mapId, botCount: cfg.bots, targetKills: cfg.kills, duration: 300,
    you: 'local', roomName: 'Field Exercise', isHost: false, startsIn: 2.8,
    onLeave: () => leaveGame(),
    onPlayAgain: () => {
      const next = { ...app.offlineCfg };
      if (app.game) { const old = app.game; app.game = null; try { old.dispose(); } catch { /* ignore */ } }
      audio.init();
      startOfflineGame(next);
    },
  });
  app.game = g;
}

function startOnlineGame(m) {
  if (app.game) { const old = app.game; app.game = null; try { old.dispose(); } catch { /* ignore */ } }
  $('menu').classList.add('hidden');
  document.body.classList.add('in-match');
  audio.init();
  const isHost = !!(m.isHost || (app.user && m.hostId === app.user.sub));
  app.matchId = m.matchId || app.matchId;
  const g = new GameView({
    app, mode: 'online', mapId: m.mapId, you: m.you, roster: m.players || [], targetKills: m.targetKills, duration: m.duration || 300,
    startsIn: m.startsIn, roomName: m.roomName || (app.room ? app.room.name : 'CAMP CHAOS'), isHost,
    inputInterval: isHost ? 0.033 : CLIENT_INPUT_INTERVAL,
    interpDelay: isHost ? 0.055 : 0.085,
    extrapMax: isHost ? 0.05 : 0.12,
    sendInput: (input) => {
      if (app.host && app.host.matchId === app.matchId) app.host.onInput(m.you, input);
      else broadcast('input', input);
    },
    onRematch: () => { if (isHost) rematchLobby(); },
    onLeave: () => leaveGame(),
  });
  app.game = g;
  if (!isHost) startMatchWatch();
}

function leaveGame() {
  const g = app.game;
  if (g) { app.game = null; try { g.dispose(); } catch (err) { console.warn(err); } }
  audio.uiBack();
  if (app.room && app.user) {
    const id = app.room.id;
    closeRealtime(); stopHost(); stopMatchWatch(); app.matchId = null;
    app.room = null; app.presence = [];
    api('/api/lobbies/' + id + '/leave', { method: 'POST', body: {}, keepalive: true });
    refreshLobbies();
  }
  document.body.classList.remove('in-match');
  app.previewMap = app.offlineCfg.mapId;
  ensureBackdrop(app.previewMap);
  if (app.view !== 'play') setTab('play', true);
  renderOnlinePanel();
  updateCoinsUI();
}

// ------------------------------------------------------------------ online panel
const onlineUi = { createName: '', createMap: 0, createBots: 3, createKills: 25, lastLobbyKey: '' };
const mapOptions = (sel) => MAP_INFO.map((m) => `<option value="${m.id}" ${Number(sel) === m.id ? 'selected' : ''}>${esc(m.name)}</option>`).join('');
const botsOptions = (sel) => Array.from({ length: 9 }, (_, i) => `<option value="${i}" ${Number(sel) === i ? 'selected' : ''}>${i} bot${i === 1 ? '' : 's'}</option>`).join('');
const killsOptions = (sel) => [15, 25, 40].map((k) => `<option value="${k}" ${Number(sel) === k ? 'selected' : ''}>First to ${k}</option>`).join('');

function renderLobbyList() {
  const el = $('lobby-list');
  if (!el) return;
  const list = app.lobbies || [];
  if (!list.length) {
    el.innerHTML = '<div class="empty-note">NO OPEN LOBBIES YET.<br>Be the first hero to open one below.</div>';
    return;
  }
  el.innerHTML = list.map((l) => {
    const map = getMap(l.mapId);
    const tm = THEME_META[map.theme] || { color: '#ffb43a' };
    const open = l.state === 'waiting';
    return `<div class="lobby-row" style="--mc:${tm.color}">
      <div class="lr-map"><b>${esc(l.mapShort || map.short)}</b><em class="${open ? '' : 'live'}">${open ? 'OPEN' : 'IN MATCH'}</em></div>
      <div class="lr-info"><b>${esc(l.name)}</b><span>Host ${esc(l.hostName || 'Host')} · ${l.humans}/${l.max} humans · ${l.bots} bots · first to ${l.targetKills}</span></div>
      <button class="btn btn-sm ${open ? 'btn-primary' : ''}" data-join="${esc(l.id)}" ${open ? '' : 'disabled'}>JOIN</button>
    </div>`;
  }).join('');
}

function roomHtml(r) {
  const isHost = r.hostId === r.you;
  const map = getMap(r.mapId);
  const tm = THEME_META[map.theme] || { color: '#ffb43a', tag: '' };
  const pills = (r.players || []).map((p) => `<span class="roster-pill ${p.isHost ? 'host' : ''}">${swatch(p.cos)}${esc(p.name)}${p.isHost ? '<em>HOST</em>' : ''}${p.id === r.you ? '<em>YOU</em>' : ''}</span>`).join('');
  const dis = isHost ? '' : 'disabled';
  return `<div class="eyebrow">LOBBY · WAITING ROOM</div>
    <div class="room-head">
      <div class="room-code-box"><div class="room-code">${esc(r.id)}</div></div>
      <button class="btn btn-sm btn-ghost" id="btn-copy">COPY CODE</button>
      <div class="room-map-tag">BATTLEFIELD<b style="color:${tm.color}">${esc(map.name)}</b>${esc(tm.tag || '')}</div>
    </div>
    <div class="room-name">${esc(r.name)}</div>
    <div class="sec-title">SQUAD <small>${(r.players || []).length} human${(r.players || []).length === 1 ? '' : 's'} · ${r.botCount} bots</small></div>
    <div class="roster-list">${pills || '<span class="wait-note">Only you so far.</span>'}</div>
    <div class="sec-title">MATCH SETTINGS ${isHost ? '' : '<small>host only</small>'}</div>
    <div class="room-settings">
      <div><span class="lbl">Room name</span><input class="inp" id="rm-name" maxlength="26" value="${esc(r.name)}" ${dis}></div>
      <div><span class="lbl">Map</span><select class="inp" id="rm-map" ${dis}>${mapOptions(r.mapId)}</select></div>
      <div><span class="lbl">Bots</span><select class="inp" id="rm-bots" ${dis}>${botsOptions(r.botCount)}</select></div>
      <div><span class="lbl">Kill target</span><select class="inp" id="rm-kills" ${dis}>${killsOptions(r.targetKills)}</select></div>
    </div>
    <div class="room-actions">
      ${isHost ? '<button class="btn btn-primary" id="btn-room-start">START MATCH</button>' : '<span class="wait-note">Waiting for the host to start the match…</span>'}
      <button class="btn btn-ghost" id="btn-room-leave">LEAVE LOBBY</button>
    </div>
    <div class="field-note">Share code <b>${esc(r.id)}</b>, or just send friends this page's link — your lobby shows up in their list. Matches last 5 minutes or until the kill target is reached. Empty seats are filled with bots.</div>`;
}

function renderOnlinePanel() {
  const el = $('online-panel');
  if (!el) return;
  if (app.room) {
    const r = app.room;
    el.innerHTML = roomHtml(r);
    const copy = $('btn-copy'); if (copy) copy.addEventListener('click', () => {
      audio.ui();
      try { navigator.clipboard.writeText(r.id).then(() => toast('Lobby code copied: ' + r.id, 'ok')).catch(() => toast('Lobby code: ' + r.id)); }
      catch { toast('Lobby code: ' + r.id); }
    });
    const nameI = $('rm-name'); if (nameI) nameI.addEventListener('change', () => { const v = nameI.value.trim(); if (v) updateLobby({ name: v }); });
    const mapS = $('rm-map'); if (mapS) mapS.addEventListener('change', () => { audio.ui(); updateLobby({ mapId: Number(mapS.value) }); });
    const botsS = $('rm-bots'); if (botsS) botsS.addEventListener('change', () => { audio.ui(); updateLobby({ bots: Number(botsS.value) }); });
    const killsS = $('rm-kills'); if (killsS) killsS.addEventListener('change', () => { audio.ui(); updateLobby({ targetKills: Number(killsS.value) }); });
    const start = $('btn-room-start'); if (start) start.addEventListener('click', () => { audio.ui(); startLobby(); });
    const leave = $('btn-room-leave'); if (leave) leave.addEventListener('click', () => { leaveGame(); });
    return;
  }
  const head = (eyebrow, title, lede) => `<div class="eyebrow">${eyebrow}</div><h2>${title}</h2><p class="lede">${lede}</p>`;
  if (net.status === 'file') {
    el.innerHTML = head('STANDALONE FILE MODE', 'ONLINE LOBBIES NEED <em>THE SITE</em>', 'You opened the single-file version straight from your computer, so there is no server for online rooms. The Field Exercise on the right is fully playable with bots, unlocks and the Armory.') + `
      <div class="net-line"><span class="dot bad"></span>NO SERVER CONNECTION</div>
      <div class="empty-note">TO PLAY ONLINE:<br>1. Open the hosted CAMP CHAOS site in your browser.<br>2. Open a lobby or join one.<br>3. Send friends the link — no sign-in needed.</div>`;
    return;
  }
  if (net.status === 'online' && app.user) {
    const openCount = app.lobbies.filter((l) => l.state === 'waiting').length;
    const who = esc(identity.name || app.user.name || 'TROOPER');
    el.innerHTML = head('MULTIPLAYER · FAST 18 HZ HOST', 'LIVE <em>LOBBIES</em>', 'Jump into a room, or open your own and invite the squad. No sign-in needed — just pick a callsign and play.') + `
      <div class="net-line"><span class="dot ok"></span>CONNECTED AS <b>${who}</b> · ${app.onlineCount} ONLINE · ${openCount} RECRUITING</div>
      <div class="sec-title">OPEN LOBBIES <small>${openCount} recruiting · up to 5 humans</small></div>
      <div class="lobby-list" id="lobby-list"></div>
      <div class="sec-title">OR OPEN YOUR OWN</div>
      <form class="create-form" id="create-form" autocomplete="off">
        <div class="span3"><label class="lbl" for="cr-name">Lobby name</label><input class="inp" id="cr-name" maxlength="26" placeholder="Operation Lunch Break" value="${esc(onlineUi.createName)}"></div>
        <div><label class="lbl" for="cr-map">Map</label><select class="inp" id="cr-map">${mapOptions(onlineUi.createMap)}</select></div>
        <div><label class="lbl" for="cr-bots">Bots</label><select class="inp" id="cr-bots">${botsOptions(onlineUi.createBots)}</select></div>
        <div><label class="lbl" for="cr-kills">Kill target</label><select class="inp" id="cr-kills">${killsOptions(onlineUi.createKills)}</select></div>
        <button class="btn btn-primary span3" type="submit">CREATE LOBBY</button>
      </form>`;
    renderLobbyList();
    const crName = $('cr-name');
    if (crName) crName.addEventListener('input', () => { onlineUi.createName = crName.value.slice(0, 26); });
    ['cr-map', 'cr-bots', 'cr-kills'].forEach((id) => {
      const node = $(id);
      if (node) node.addEventListener('change', () => {
        onlineUi.createMap = Number($('cr-map').value); onlineUi.createBots = Number($('cr-bots').value); onlineUi.createKills = Number($('cr-kills').value);
      });
    });
    const list = $('lobby-list');
    if (list) list.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-join]');
      if (!btn || btn.disabled) return;
      audio.ui(); joinLobby(btn.dataset.join);
    });
    const form = $('create-form');
    if (form) form.addEventListener('submit', (e) => {
      e.preventDefault();
      onlineUi.createName = ($('cr-name').value || '').slice(0, 26);
      onlineUi.createMap = Number($('cr-map').value); onlineUi.createBots = Number($('cr-bots').value); onlineUi.createKills = Number($('cr-kills').value);
      audio.ui(); createLobby();
    });
    return;
  }
  if (net.status === 'connecting') {
    el.innerHTML = head('MULTIPLAYER', 'LIVE <em>LOBBIES</em>', 'Starting your online session…') + `
      <div class="net-line"><span class="dot wait"></span>STARTING SESSION…</div>
      <div class="empty-note">Hold tight. The Field Exercise on the right works any time.</div>`;
    return;
  }
  el.innerHTML = head('MULTIPLAYER', 'LIVE <em>LOBBIES</em>', 'Jump into a room, or open your own and invite the squad.') + `
    <div class="net-line"><span class="dot bad"></span>${esc(net.error || 'Could not reach the server.')}</div>
    <div class="empty-note">No connection? No problem — the Field Exercise on the right runs entirely on this machine with bots and full progression.</div>
    <div class="room-actions"><button class="btn btn-primary" id="btn-retry">RETRY</button></div>`;
  const retry = $('btn-retry');
  if (retry) retry.addEventListener('click', () => { audio.ui(); refreshSession(); });
}

// ------------------------------------------------------------------ offline form
function renderOffMaps() {
  const el = $('off-maps');
  if (!el) return;
  el.innerHTML = MAP_INFO.map((m) => {
    const tm = THEME_META[m.theme] || { grad: '#333', tag: '' };
    return `<button type="button" class="map-choice ${app.offlineCfg.mapId === m.id ? 'active' : ''}" data-map="${m.id}">
      <span class="mc-strip" style="background:${tm.grad}"></span><b>${esc(m.short)}</b><small>${esc(tm.tag)}</small></button>`;
  }).join('');
}
function renderOfflineValues() {
  const r = $('off-bots'), v = $('off-bots-val');
  if (r) r.value = app.offlineCfg.bots;
  if (v) v.textContent = app.offlineCfg.bots;
  document.querySelectorAll('#off-kills .seg-btn').forEach((b) => b.classList.toggle('active', Number(b.dataset.kills) === app.offlineCfg.kills));
}

// ------------------------------------------------------------------ armory
let shopSlot = 'skin';
const SHOP_ICON = { charm_duck: '🦆', charm_pizza: '🍕', charm_grenade: '💣', charm_tp: '🧻', charm_medal: '🏅', charm_none: '∅' };
const isOwned = (item) => FREE_ITEMS.includes(item.id) || (app.profile && app.profile.owned.includes(item.id));

function itemIcon(item) {
  if (item.slot === 'skin') return `<i style="background:linear-gradient(135deg, ${item.colors.a} 0 52%, ${item.colors.b} 52% 100%)"></i><em style="font-size:10px;letter-spacing:1px;color:${item.colors.c};font-family:var(--f-mono)">CAMO</em>`;
  if (item.slot === 'helmet') {
    const glyph = item.type === 'bucket' ? '🪣' : item.type === 'cowboy' ? '🤠' : item.type === 'propeller' ? '🧢' : item.type === 'beret' ? '🎩' : item.type === 'tactical' ? '🥽' : item.type === 'boonie' ? '🪖' : '⛑';
    return `<i style="background:radial-gradient(circle at 50% 66%, ${item.color || '#7c855c'} 0 40%, #171a13 100%)"></i><em>${glyph}</em>`;
  }
  if (item.slot === 'charm') return `<i style="background:radial-gradient(circle at 50% 38%, rgba(255,255,255,.14), transparent 70%)"></i><em>${SHOP_ICON[item.id] || '🔗'}</em>`;
  const bg = item.color === 'rainbow' ? 'linear-gradient(90deg,#ff4d5a,#ffd23e,#8dff4a,#58e6ff,#c06bff)' : item.color;
  return `<i style="background:rgba(0,0,0,.55)"></i><em style="width:68%;height:5px;border-radius:3px;background:${bg};box-shadow:0 0 9px ${item.color === 'rainbow' ? '#c06bff' : item.color}"></em>`;
}

const pv = { renderer: null, scene: null, camera: null, root: null, key: '', last: 0 };
function ensurePreview() {
  if (pv.renderer) return;
  const cvs = $('armory-preview');
  if (!cvs) return;
  try { pv.renderer = new THREE.WebGLRenderer({ canvas: cvs, alpha: true, antialias: true }); }
  catch (err) { console.warn('Preview unavailable', err); pv.renderer = null; return; }
  pv.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  pv.renderer.setSize(360, 440, false);
  pv.renderer.outputColorSpace = THREE.SRGBColorSpace;
  pv.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  pv.renderer.toneMappingExposure = 1.08;
  pv.scene = new THREE.Scene();
  pv.camera = new THREE.PerspectiveCamera(30, 360 / 440, 0.1, 40);
  pv.camera.position.set(0, 1.42, -4.7);
  pv.camera.lookAt(0, 1.02, 0);
  pv.scene.add(new THREE.HemisphereLight(0xfff1d8, 0x333a2b, 1.5));
  const keyL = new THREE.DirectionalLight(0xfff4e0, 2.6); keyL.position.set(2.4, 4.2, -3.6); pv.scene.add(keyL);
  const rim = new THREE.DirectionalLight(0x9fd0ff, 1.4); rim.position.set(-3.2, 2.4, 3.4); pv.scene.add(rim);
}
function setPreviewCos(cos) {
  ensurePreview();
  if (!pv.renderer) return;
  const norm = normalizeEquipped(cos);
  const key = JSON.stringify(norm);
  if (key === pv.key) return;
  pv.key = key;
  if (pv.root) { pv.scene.remove(pv.root); pv.root = null; }
  const s = buildSoldier(norm, { enemy: false });
  pv.root = s.root;
  pv.root.rotation.y = 0.25;
  pv.scene.add(pv.root);
}
function previewLoop(ts) {
  requestAnimationFrame(previewLoop);
  const now = ts / 1000;
  const dt = Math.min(0.05, Math.max(0.001, now - (pv.last || now)));
  pv.last = now;
  if (app.game || app.view !== 'armory' || !pv.renderer || !pv.root) return;
  if ($('menu').classList.contains('hidden')) return;
  pv.root.rotation.y += dt * 0.55;
  pv.root.position.y = Math.sin(now * 1.8) * 0.012;
  pv.renderer.render(pv.scene, pv.camera);
}
function updateLoadout() {
  const el = $('loadout-list');
  if (!el) return;
  el.innerHTML = SLOTS.map((slot) => {
    const item = getCosmetic(app.profile.equipped[slot.id]);
    return `<div class="loadout-row"><span class="k">${esc(slot.label.toUpperCase())}</span><span class="v">${esc(item ? item.name : '—')}</span></div>`;
  }).join('');
}
function renderShop() {
  const slot = SLOTS.find((s) => s.id === shopSlot) || SLOTS[0];
  const items = COSMETIC_GROUPS[shopSlot] || [];
  const tabs = $('shop-tabs');
  if (tabs) tabs.innerHTML = SLOTS.map((s) => `<button class="shop-tab ${s.id === shopSlot ? 'active' : ''}" data-slot="${s.id}">${esc(s.label.toUpperCase())}</button>`).join('');
  const desc = $('shop-group-desc');
  if (desc) desc.textContent = `${slot.label.toUpperCase()} — ${slot.desc}`;
  const grid = $('shop-grid');
  if (grid) {
    grid.innerHTML = items.map((item) => {
      const owned = isOwned(item), equipped = app.profile.equipped[item.slot] === item.id;
      const rar = COSMETIC_RARITY[item.rarity] || { label: item.rarity, color: '#9aa18c' };
      const btn = equipped
        ? '<button class="btn btn-sm" disabled>EQUIPPED</button>'
        : owned ? `<button class="btn btn-sm btn-primary" data-shop="${item.id}">EQUIP</button>`
          : `<button class="btn btn-sm btn-primary" data-shop="${item.id}">BUY</button>`;
      return `<div class="shop-card ${equipped ? 'equipped' : ''}" style="--rc:${rar.color}">
        <div class="sc-top"><div class="sc-icon">${itemIcon(item)}</div><div class="sc-title"><b>${esc(item.name)}</b><span class="sc-rarity" style="color:${rar.color}">${esc(rar.label)}</span></div></div>
        <div class="sc-desc">${esc(item.desc)}</div>
        <div class="sc-foot"><span class="sc-price ${owned ? 'owned' : ''}">${owned ? (equipped ? 'IN USE' : 'OWNED') : item.price + ' CR'}</span>${btn}</div>
      </div>`;
    }).join('');
  }
  const note = $('shop-note');
  if (note) note.textContent = 'LOCAL PROFILE — purchases save in this browser. Earning credits: 25 for showing up, 8 per kill, 160 for winning, 40 more for hitting the kill target.';
  updateCoinsUI();
  updateLoadout();
  setPreviewCos(app.profile.equipped);
}
function shopAction(item) {
  if (!item) return;
  const owned = isOwned(item);
  if (owned) {
    localProfile.equipped[item.slot] = item.id;
    saveLocalProfile(); app.profile = localProfile;
    audio.ui(); renderShop();
    if (app.room) syncLoadoutSoon();
  } else if (localProfile.coins >= item.price) {
    localProfile.coins -= item.price;
    if (!localProfile.owned.includes(item.id)) localProfile.owned.push(item.id);
    localProfile.equipped[item.slot] = item.id;
    saveLocalProfile(); app.profile = localProfile;
    audio.ui();
    toast(`Unlocked ${item.name}`, 'ok');
    renderShop();
    if (app.room) syncLoadoutSoon();
  } else {
    toast('Not enough credits. Go bonk some heads.', 'error');
    audio.error();
  }
}

// ------------------------------------------------------------------ field manual
function buildManual() {
  app.manualBuilt = true;
  const maps = MAP_INFO.map((m) => {
    const tm = THEME_META[m.theme] || { color: '#ffb43a', tag: '' };
    return `<div class="map-card" style="--mc:${tm.color}"><b>${esc(m.name)}</b><em>${esc(tm.tag)}</em><p>${esc(m.blurb)}</p></div>`;
  }).join('');
  const guns = WEAPONS.map((w) => {
    const rar = RARITY[w.rarity] || { label: w.rarity, color: '#9aa18c' };
    const alt = w.alt ? `<i class="g-alt"><kbd>Q</kbd> ${esc(w.altName || 'Alt-Fire')}</i>` : '';
    return `<div class="gun-card" style="--rc:${rar.color}"><b>${esc(w.name)}</b><em style="color:${rar.color}">${esc(w.cls.toUpperCase())} · ${esc(rar.label.toUpperCase())}</em><span>${esc(w.tagline)}</span>${alt}</div>`;
  }).join('');
  const el = $('manual-body');
  if (!el) return;
  el.innerHTML = `
    <div class="manual-col">
      <div class="manual-card">
        <h3>HOW TO WIN</h3>
        <p>Every match is a free-for-all. Be the first to reach the kill target, or have the most kills when the 5:00 clock runs out.</p>
        <p>You start with the <b>Junkr-40</b> — a worn-out M4 with unlimited reserve ammo. It is weak, it wobbles, and it is always there. Every other gun does a job better.</p>
        <p>Twenty better guns sit on glowing pedestals around each map. Walk over one to grab it (if you already hold a pickup, press <b>E</b> to swap). Pickups return after a short cooldown.</p>
        <p><b>Alt-fire:</b> press <b>Q</b> (or the middle mouse button) to use each gun's special trick. Seven guns have one: tight bursts, splitting shells, target-locking seekers, curving headshots, dodge dashes, double barrels and knockback slams. The badge above your ammo counter shows what your current gun can do.</p>
      </div>
      <div class="manual-card">
        <h3>TRICKS OF THE TRADE</h3>
        <p><b>Rocket jumps:</b> fire an RPG-9 Ironclad, AT-7, MGL-6 or M79B at the floor near your feet and the blast launches you sky-high. It costs health, so pack a snack.</p>
        <p><b>Jump pads:</b> glowing orange pads fling you onto container roofs, towers and kiosks. Great for grabbing the best pedestals.</p>
        <p><b>View:</b> press <b>V</b> (or the <b>VIEW</b> button in the footer) to switch between third-person and first-person. In first-person your eye sits on the crosshair. The game remembers your choice.</p>
        <p><b>Pickups:</b> running dry on a map gun sends you back to the Junkr-40 automatically. Reload behind cover, not in the open lane.</p>
      </div>
    </div>
    <div class="manual-col">
      <div class="manual-card">
        <h3>CONTROLS</h3>
        <div class="controls-grid">
          <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span>
          <span><kbd>Mouse</kbd> aim · <kbd>LMB</kbd> fire · <kbd>RMB</kbd> aim down sights</span>
          <span><kbd>Q</kbd> or <kbd>MMB</kbd> alt-fire · each gun has its own trick</span>
          <span><kbd>Space</kbd> jump · <kbd>Shift</kbd> sprint</span>
          <span><kbd>R</kbd> reload · <kbd>E</kbd> swap weapon</span>
          <span><kbd>V</kbd> switch 1st / 3rd person view</span>
          <span><kbd>Tab</kbd> hold for scoreboard</span>
          <span><kbd>Esc</kbd> pause / release mouse</span>
        </div>
      </div>
      <div class="manual-card">
        <h3>ONLINE & CREDITS</h3>
        <p>Open the host link, type a callsign, and either join an open lobby or create your own. The host picks map, bots and kill target, then hits START.</p>
        <p>Credits are paid after every match: <b>25</b> for participating, <b>8</b> per kill, <b>160</b> for winning, and <b>40</b> extra for reaching the kill target. Spend them in the Armory on uniforms, headgear, gun charms and tracer colours.</p>
        <p>Everything is cosmetic. No stat boosts, no funny business — except the propeller cap, which is very serious.</p>
      </div>
    </div>
    <div class="manual-col">
      <div class="manual-card">
        <h3>THE BATTLEGROUNDS</h3>
        <div class="map-cards">${maps}</div>
      </div>
      <div class="manual-card">
        <h3>THE ARMORY · 21 GUNS</h3>
        <p>One starter rifle and twenty map pickups, each with its own special mechanic. Rarer usually means louder.</p>
        <div class="gun-cards">${guns}</div>
      </div>
    </div>`;
}

// ------------------------------------------------------------------ tabs, footer, wiring
function setTab(tab, silent = false) {
  if (!['play', 'armory', 'briefing'].includes(tab)) tab = 'play';
  app.view = tab;
  document.querySelectorAll('#tabs .tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
  ['play', 'armory', 'briefing'].forEach((t) => { const p = $('pane-' + t); if (p) p.classList.toggle('hidden', t !== tab); });
  if (!silent) audio.ui();
  if (tab === 'armory') { ensurePreview(); setPreviewCos(app.profile.equipped); renderShop(); }
  if (tab === 'briefing' && !app.manualBuilt) buildManual();
}
function updateMuteUI() {
  const b = $('btn-mute');
  if (b) b.textContent = 'SOUND: ' + (settings.muted ? 'OFF' : 'ON');
}
function updateViewUI() {
  const b = $('btn-view');
  if (b) b.textContent = 'VIEW: ' + (settings.firstPerson ? '1ST' : '3RD');
  document.querySelectorAll('#off-view .seg-btn').forEach((x) => x.classList.toggle('active', (x.dataset.view === 'first') === !!settings.firstPerson));
}
function setFirstPerson(v) {
  settings.firstPerson = !!v;
  saveSettings();
  updateViewUI();
  if (app.game && app.game.onViewSettingChanged) app.game.onViewSettingChanged();
}
app.setFirstPerson = setFirstPerson;
function onResize() {
  if (app.game) return;
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  if (bd.camera) { bd.camera.aspect = window.innerWidth / Math.max(1, window.innerHeight); bd.camera.updateProjectionMatrix(); }
}

function wireEvents() {
  document.querySelectorAll('#tabs .tab').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
  const offMaps = $('off-maps');
  if (offMaps) offMaps.addEventListener('click', (e) => {
    const b = e.target.closest('[data-map]');
    if (!b) return;
    app.offlineCfg.mapId = Number(b.dataset.map) || 0;
    audio.ui(); renderOffMaps();
    if (!app.room) setPreviewMap(app.offlineCfg.mapId);
  });
  const bots = $('off-bots');
  if (bots) bots.addEventListener('input', () => { app.offlineCfg.bots = Number(bots.value) || 0; const v = $('off-bots-val'); if (v) v.textContent = app.offlineCfg.bots; });
  const kills = $('off-kills');
  if (kills) kills.addEventListener('click', (e) => {
    const b = e.target.closest('[data-kills]');
    if (!b) return;
    app.offlineCfg.kills = Number(b.dataset.kills) || 25;
    audio.ui(); renderOfflineValues();
  });
  const deploy = $('btn-offline');
  if (deploy) deploy.addEventListener('click', () => { audio.init(); audio.ui(); startOfflineGame({ ...app.offlineCfg }); });
  const shopTabs = $('shop-tabs');
  if (shopTabs) shopTabs.addEventListener('click', (e) => {
    const b = e.target.closest('[data-slot]');
    if (!b) return;
    shopSlot = b.dataset.slot; audio.ui(); renderShop();
  });
  const shopGrid = $('shop-grid');
  if (shopGrid) shopGrid.addEventListener('click', (e) => {
    const b = e.target.closest('[data-shop]');
    if (!b) return;
    shopAction(getCosmetic(b.dataset.shop));
  });
  const cs = $('callsign');
  if (cs) {
    cs.addEventListener('input', () => {
      let v = cs.value.toUpperCase().replace(/[^A-Z0-9 _\-.]/g, '').slice(0, 18);
      if (v !== cs.value) { const pos = cs.selectionStart; cs.value = v; try { cs.setSelectionRange(pos, pos); } catch { /* ignore */ } }
      identity.name = v.trim();
      saveIdentity();
      if (app.room) syncLoadoutSoon();
    });
    cs.addEventListener('blur', () => {
      if (!identity.name) { identity.name = 'Recruit'; cs.value = 'Recruit'; saveIdentity(); if (app.room) syncLoadoutSoon(); }
    });
  }
  const sens = $('sens');
  if (sens) sens.addEventListener('input', () => {
    settings.sensitivity = Math.max(0.4, Math.min(2.2, Number(sens.value) || 1));
    saveSettings();
    const v = $('sens-val'); if (v) v.textContent = settings.sensitivity.toFixed(2);
    if (app.game) app.game.sensitivity = 0.0022 * settings.sensitivity;
  });
  const mute = $('btn-mute');
  if (mute) mute.addEventListener('click', () => {
    settings.muted = !settings.muted; saveSettings(); audio.setMuted(settings.muted); updateMuteUI();
    if (!settings.muted) { audio.init(); audio.ui(); }
  });
  const viewBtn = $('btn-view');
  if (viewBtn) viewBtn.addEventListener('click', () => {
    setFirstPerson(!settings.firstPerson); audio.ui();
  });
  const offView = $('off-view');
  if (offView) offView.addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    setFirstPerson(b.dataset.view === 'first'); audio.ui();
  });
  window.addEventListener('resize', onResize);
  window.addEventListener('pointerdown', () => audio.init(), { once: true });
  window.addEventListener('keydown', () => audio.init(), { once: true });
}

function init() {
  const cs = $('callsign'); if (cs) cs.value = identity.name || '';
  const sens = $('sens'); if (sens) sens.value = settings.sensitivity;
  const sv = $('sens-val'); if (sv) sv.textContent = settings.sensitivity.toFixed(2);
  updateMuteUI(); updateViewUI();
  renderOffMaps(); renderOfflineValues(); renderOnlinePanel(); updateNetUI();
  wireEvents();
  ensureBackdrop(app.previewMap);
  setTab('play', true);
  requestAnimationFrame(mainLoop);
  requestAnimationFrame(previewLoop);
  if (location.protocol === 'file:') {
    net.status = 'file';
    renderOnlinePanel(); updateNetUI();
  } else {
    refreshSession().then(() => startLobbyTimer());
  }
  window.addEventListener('pagehide', () => {
    if (!app.room || !app.user) return;
    try {
      fetch('/api/lobbies/' + app.room.id + '/leave', {
        method: 'POST', credentials: 'same-origin', keepalive: true,
        headers: { 'Content-Type': 'application/json' }, body: '{}',
      });
    } catch { /* ignore */ }
  });
}

init();
// Debug handle (console inspection only; carries no privileges).
window.__campChaos = app;

