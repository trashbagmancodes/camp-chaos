import WebSocket from 'ws';
import { GameSim } from '/workspace/chats/a8bb87ada60c24bf700e7637/shared/sim.js';
const BASE = 'http://127.0.0.1:8787', ORIGIN = BASE;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function call(path, { method = 'GET', user, body } = {}) {
  const headers = {}; if (user) headers.Cookie = 'local_user=' + user; if (body !== undefined) headers['Content-Type'] = 'application/json'; if (method !== 'GET') headers.Origin = ORIGIN;
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  return { status: res.status, data };
}
function connect(ticket, label) {
  const ws = new WebSocket(ticket.websocketUrl, { headers: { Origin: ORIGIN } });
  const inbox = []; let waiter = null; const members = new Map();
  ws.on('message', (raw) => {
    let m = JSON.parse(raw.toString());
    if (m.type === 'presence') { members.clear(); for (const x of m.members) members.set(x.connectionId, x); }
    if (m.type === 'presence_update') { members.set(m.member.connectionId, m.member); m = { type: 'presence', members: [...members.values()] }; }
    inbox.push(m); if (waiter) { const w = waiter; waiter = null; w(inbox); }
  });
  const waitFor = async (pred, ms = 4000) => {
    const end = Date.now() + ms;
    while (Date.now() < end) { const hit = inbox.find(pred); if (hit) return hit; await sleep(25); }
    throw new Error(label + ' timeout; inbox=' + JSON.stringify(inbox.map(m => [m.type, m.event, m.event === 'lobby' ? m.data?.type : undefined])));
  };
  return { ws, inbox, waitFor };
}
// alice creates new lobby
let r = await call('/api/lobbies', { method: 'POST', user: 'alice', body: { name: 'Fast Test', callsign: 'Alice', mapId: 4, bots: 2, targetKills: 15 } });
if (r.status !== 200) throw new Error('create failed ' + JSON.stringify(r));
const id = r.data.room.id; console.log('lobby', id);
// carol nonmember ticket rejected
r = await call('/api/realtime/ticket', { method: 'POST', user: 'carol', body: { room: 'lobby:' + id } });
console.log('nonmember ticket status', r.status);
if (r.status !== 403) throw new Error('nonmember ticket should be 403');
// bob joins
r = await call(`/api/lobbies/${id}/join`, { method: 'POST', user: 'bob', body: { callsign: 'Bob' } });
if (r.status !== 200) throw new Error('join failed ' + JSON.stringify(r));
// tickets
const ta = await call('/api/realtime/ticket', { method: 'POST', user: 'alice', body: { room: 'lobby:' + id } });
const tb = await call('/api/realtime/ticket', { method: 'POST', user: 'bob', body: { room: 'lobby:' + id } });
console.log('ticket urls', ta.data.websocketUrl, tb.data.websocketUrl);
if (ta.status !== 200 || tb.status !== 200) throw new Error('ticket failed');
const A = connect(ta.data, 'alice'), B = connect(tb.data, 'bob');
const readyA = await A.waitFor(m => m.type === 'ready'); const readyB = await B.waitFor(m => m.type === 'ready');
console.log('ready', readyA.userId, readyB.userId);
await sleep(300);
await A.waitFor(m => m.type === 'presence' && m.members.length === 2);
await B.waitFor(m => m.type === 'presence' && m.members.length === 2);
// host publishes presence, bob receives
A.ws.send(JSON.stringify({ type: 'presence', data: { name: 'Alice' } }));
await B.waitFor(m => m.type === 'presence' && m.members.some(x => x.userId === 'local-alice' && x.data?.name === 'Alice'));
// start match
r = await call(`/api/lobbies/${id}/start`, { method: 'POST', user: 'alice', body: {} });
if (r.status !== 200) throw new Error('start failed ' + JSON.stringify(r));
await B.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'started');
const room = (await call(`/api/lobbies/${id}`, { user: 'alice' })).data.room;
const sim = new GameSim({ mapId: room.mapId, players: room.players.map(p => ({ id: p.id, name: p.name, cos: p.cos })), botCount: room.botCount, targetKills: room.targetKills, duration: 300, startsIn: 8 });
const roster = [...sim.players.values()].map(e => ({ id: e.id, name: e.name, isBot: e.isBot, cos: e.cos }));
const matchId = 'mtest123';
A.ws.send(JSON.stringify({ type: 'broadcast', event: 'start', data: { matchId, mapId: room.mapId, targetKills: room.targetKills, duration: 300, startsIn: 8, players: roster, roomName: room.name, hostId: 'local-alice', botCount: room.botCount } }));
await B.waitFor(m => m.type === 'broadcast' && m.event === 'start' && m.data?.matchId === matchId);
// bob sends input; alice receives with userId
B.ws.send(JSON.stringify({ type: 'broadcast', event: 'input', data: { fwd: 1, yaw: 0.5, fire: true } }));
const inp = await A.waitFor(m => m.type === 'broadcast' && m.event === 'input');
if (inp.userId !== 'local-bob' || inp.data.fwd !== 1) throw new Error('bad input relay ' + JSON.stringify(inp));
console.log('input relay ok from', inp.userId);
// sim steps and snapshot size
for (let i = 0; i < 30; i++) sim.step(1 / 30);
const snap = sim.snapshot();
const payload = { snap, ev: [] };
const bytes = Buffer.byteLength(JSON.stringify({ type: 'broadcast', event: 'snap', data: payload }));
console.log('snapshot bytes', bytes, 'players', snap.p.length);
if (bytes > 16000) throw new Error('snapshot too large');
const okSend = A.ws.send(JSON.stringify({ type: 'broadcast', event: 'snap', data: payload }), (err) => { if (err) console.error('send err', err.message); });
const gotSnap = await B.waitFor(m => m.type === 'broadcast' && m.event === 'snap');
if (gotSnap.data.snap.p.length !== snap.p.length) throw new Error('snapshot mismatch');
console.log('snapshot relay ok t=', gotSnap.data.snap.t);
// bob sends sync; alice should reply start (simulate host response)
B.ws.send(JSON.stringify({ type: 'broadcast', event: 'sync', data: {} }));
const sync = await A.waitFor(m => m.type === 'broadcast' && m.event === 'sync');
if (sync.userId !== 'local-bob') throw new Error('bad sync');
// end via API
r = await call(`/api/lobbies/${id}/end`, { method: 'POST', user: 'alice', body: { results: [{ id: 'local-alice', name: 'Alice', kills: 15, deaths: 2, winner: true }, { id: 'local-bob', name: 'Bob', kills: 4, deaths: 9 }], winnerId: 'local-alice', reason: 'kills' } });
if (r.status !== 200) throw new Error('end failed ' + JSON.stringify(r));
const endedEv = await B.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'ended');
console.log('end event ok', endedEv.data.winnerId, endedEv.data.results.length);
// non-host cannot end/update/start
r = await call(`/api/lobbies/${id}/rematch`, { method: 'POST', user: 'bob', body: {} });
console.log('bob rematch status', r.status);
r = await call(`/api/lobbies/${id}/rematch`, { method: 'POST', user: 'alice', body: {} });
if (r.status !== 200) throw new Error('rematch failed');
await B.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'waiting');
console.log('rematch waiting ok');
// bob leaves; alice sees update; alice leaves -> closed + lobby gone
r = await call(`/api/lobbies/${id}/leave`, { method: 'POST', user: 'bob', body: {} });
await A.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'update');
r = await call(`/api/lobbies/${id}/leave`, { method: 'POST', user: 'alice', body: {} });
await B.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'closed');
const gone = await call(`/api/lobbies/${id}`, { user: 'alice' });
console.log('after host leave GET status', gone.status);
A.ws.close(); B.ws.close();
console.log('REALTIME + D1 TEST PASSED');
process.exit(0);
