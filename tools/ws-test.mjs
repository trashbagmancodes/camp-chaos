// End-to-end WebSocket smoke test for CAMP CHAOS (two clients: lobby, shop, match, rematch).
import WebSocket from 'ws';

const URL = process.env.WS_URL || 'ws://127.0.0.1:3000/ws';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
function ok(cond, msg) { if (cond) console.log('PASS', msg); else { failures++; console.log('FAIL', msg); } }

function client(name) {
  const ws = new WebSocket(URL);
  const c = { name, ws, msgs: [], last: {} };
  ws.on('message', (raw) => {
    const m = JSON.parse(raw.toString());
    c.msgs.push(m);
    if (m.t === 'snap') c.snapCount = (c.snapCount || 0) + 1;
    else if (m.t === 'ev') c.evCount = (c.evCount || 0) + (m.ev ? m.ev.length : 0);
    else c.last[m.t] = m;
  });
  c.send = (o) => ws.send(JSON.stringify(o));
  c.waitFor = async (type, pred = () => true, timeout = 8000) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      for (let i = 0; i < c.msgs.length; i++) { const m = c.msgs[i]; if (m.t === type && pred(m)) return m; }
      await sleep(30);
    }
    return null;
  };
  c.opened = new Promise((res, rej) => { ws.on('open', res); ws.on('error', rej); });
  return c;
}

const A = client('A'), B = client('B');
await Promise.all([A.opened, B.opened]);
const RUN = Date.now().toString(36);
A.send({ t: 'hello', pid: 'p_wsTestA' + RUN, name: 'Tester Alpha' });
B.send({ t: 'hello', pid: 'p_wsTestB' + RUN, name: 'Tester Bravo' });
const wA = await A.waitFor('welcome'), wB = await B.waitFor('welcome');
ok(!!wA && !!wB, 'both clients get welcome');
ok(wA && wA.name === 'Tester Alpha', 'welcome name echoes callsign');
ok(wA && wA.profile && Array.isArray(wA.profile.owned) && typeof wA.profile.coins === 'number', 'welcome carries profile');
const startCoins = wA.profile.coins;

// ---- shop
A.send({ t: 'buy', id: 'charm_duck' });
const prof = await A.waitFor('profile', (m) => m.note);
ok(prof && prof.profile.owned.includes('charm_duck'), 'buy charm_duck unlocks item');
ok(prof && prof.profile.coins === startCoins - 280, 'buy deducts 280 credits');
ok(prof && prof.profile.equipped.charm === 'charm_duck', 'bought item is auto-equipped');
A.send({ t: 'equip', id: 'helmet_boonie' });
await sleep(150);
ok(A.msgs.some((m) => m.t === 'error' && /Buy it first/.test(m.msg)), 'equipping unowned item is rejected');
A.send({ t: 'buy', id: 'skin_gold' });
A.msgs.length = 0;
A.send({ t: 'buy', id: 'skin_gold' });
const errGold = await A.waitFor('error', (m) => /Not enough credits/.test(m.msg));
ok(!!errGold, 'insufficient credits rejected');

// ---- lobbies
A.send({ t: 'createLobby', name: 'Test Squad', mapId: 1, bots: 8, targetKills: 15 });
const r1 = await A.waitFor('room');
ok(r1 && r1.room && r1.room.state === 'waiting' && r1.room.id.length === 4, 'lobby created with 4-letter code');
ok(r1 && r1.you === r1.room.hostId, 'creator is host and receives own id');
ok(r1 && r1.room.mapName === 'Frostbite Ridge' && r1.room.botCount === 8 && r1.room.targetKills === 15, 'lobby settings stored');
const r1b = await B.waitFor('lobbies', (m) => (m.lobbies || []).some((l) => l.id === r1.room.id));
ok(!!r1b, 'other client sees the lobby in lobby list');
const lobby = r1b.lobbies.find((l) => l.id === r1.room.id);
ok(lobby && lobby.hostName === 'Tester Alpha' && lobby.state === 'waiting', 'lobby row shows host and state');
B.send({ t: 'joinLobby', lobbyId: r1.room.id });
const r2 = await B.waitFor('room', (m) => m.room && m.room.players.length === 2);
ok(!!r2 && r2.room.players.length === 2 && r2.you !== r2.room.hostId, 'second client joins; not host');
const rA2 = await A.waitFor('room', (m) => m.room && m.room.players.length === 2);
ok(!!rA2, 'host gets room update when player joins');
B.send({ t: 'updateLobby', mapId: 0 });
ok(!!(await B.waitFor('error', (m) => /Only the host/.test(m.msg))), 'non-host cannot change settings');
A.send({ t: 'updateLobby', mapId: 2, targetKills: 15 });
const rA3 = await A.waitFor('room', (m) => m.room && m.room.mapId === 2);
ok(!!rA3 && rA3.room.mapName === 'Neon Docks', 'host changes map; room updates');
const rB3 = await B.waitFor('room', (m) => m.room && m.room.mapId === 2);
ok(!!rB3, 'joiner receives settings update');
B.send({ t: 'start' });
ok(!!(await B.waitFor('error', (m) => /Only the host/.test(m.msg))), 'non-host cannot start match');

// ---- match
A.msgs.length = 0; B.msgs.length = 0;
A.send({ t: 'start' });
const gA = await A.waitFor('gameStart'), gB = await B.waitFor('gameStart');
ok(gA && gB, 'both clients receive gameStart');
ok(gA && gA.players.length === 10 && gA.players.filter((p) => p.isBot).length === 8, 'match has 2 humans + 8 bots');
ok(gA && gA.you === r1.room.hostId && gB.you !== gA.you, 'gameStart carries own player id');
ok(gA && gA.mapId === 2 && gA.targetKills === 15 && gA.startsIn > 0, 'gameStart carries match config');

const inputTimer = setInterval(() => {
  A.send({ t: 'input', fwd: 0, side: 0, jump: false, fire: false, ads: false, reload: false, use: false, sprint: false, yaw: 0.4, pitch: 0 });
  B.send({ t: 'input', fwd: 1, side: 0.2, jump: true, fire: true, ads: false, reload: false, use: false, sprint: false, yaw: 2.1, pitch: -0.1 });
}, 33);

// The match lasts up to 5:00, so wait a little longer than the full room duration.
const endA = await A.waitFor('end', () => true, 320000);
clearInterval(inputTimer);
ok(!!endA, 'match reaches end and sends end message');
ok((A.snapCount || 0) > 30, `snapshots streamed (A saw ${A.snapCount || 0})`);
ok((A.evCount || 0) > 3, `events streamed (A saw ${A.evCount || 0})`);
if (endA) {
  ok(Array.isArray(endA.results) && endA.results.length === 10, 'results include all 10 players');
  ok(endA.results.some((r) => r.isBot), 'results include bots');
  const me = endA.results.find((r) => r.id === gA.you);
  ok(!!me && typeof endA.reward === 'number' && endA.reward >= 25, `host receives reward (${endA.reward})`);
  ok(endA.coins === A.last.welcome.profile.coins - 280 + endA.reward, 'coins = starting - purchase + reward');
  ok(endA.reason === 'kills' || endA.reason === 'time', 'end carries reason');
  const endB = await B.waitFor('end', () => true, 2000);
  ok(!!endB && endB.you === gB.you, 'second client gets own end message');
}

// ---- rematch + leave
A.msgs.length = 0; B.msgs.length = 0;
A.send({ t: 'rematch' });
const rmA = await A.waitFor('room', (m) => m.room && m.room.state === 'waiting');
const rmB = await B.waitFor('room', (m) => m.room && m.room.state === 'waiting');
ok(!!rmA && !!rmB, 'host rematch returns everyone to waiting lobby');
A.send({ t: 'leaveLobby' });
const leftA = await A.waitFor('room', (m) => m.room === null);
ok(!!leftA, 'leaving lobby returns room:null');
const hostMoved = await B.waitFor('room', (m) => m.room && m.room.hostId !== r1.room.hostId);
ok(!!hostMoved, 'host role transfers to remaining player');
B.send({ t: 'leaveLobby' });
await sleep(200);

A.ws.close(); B.ws.close();
console.log(failures === 0 ? 'WS TESTS PASSED' : `WS TESTS FAILED (${failures})`);
process.exit(failures === 0 ? 0 : 1);
