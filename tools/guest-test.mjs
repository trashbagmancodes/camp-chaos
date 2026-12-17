import WebSocket from 'ws';
const BASE = 'http://127.0.0.1:3028', ORIGIN = BASE;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function call(path, { method = 'GET', cookie, body } = {}) {
  const headers = {}; if (cookie) headers.Cookie = cookie; if (body !== undefined) headers['Content-Type'] = 'application/json'; if (method !== 'GET') headers.Origin = ORIGIN;
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch {}
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return { status: res.status, data, set };
}
async function newGuest() {
  const r = await call('/api/session');
  if (r.status !== 200 || !r.data?.user?.guest) throw new Error('guest session failed ' + JSON.stringify(r));
  const sc = r.set.find(x => x.startsWith('chaos_guest='));
  if (!sc || !/HttpOnly/i.test(sc) || !/SameSite=Lax/i.test(sc)) throw new Error('bad guest cookie: ' + JSON.stringify(r.set));
  return { user: r.data.user, cookie: sc.split(';')[0] };
}
const A = await newGuest(), B = await newGuest(), C = await newGuest();
console.log('guests', A.user.sub, B.user.sub, C.user.sub);
if (A.user.sub === B.user.sub) throw new Error('guests share identity');
const again = await call('/api/session', { cookie: A.cookie });
if (again.data.user.sub !== A.user.sub) throw new Error('guest identity not stable');
if (again.set.some(x => x.startsWith('chaos_guest='))) throw new Error('cookie reissued for existing guest');
let r = await call('/api/lobbies', { method: 'POST', cookie: A.cookie, body: { name: 'No Signin Room', callsign: 'Alice', mapId: 3, bots: 2, targetKills: 15 } });
if (r.status !== 200) throw new Error('create failed ' + JSON.stringify(r));
const id = r.data.room.id;
r = await call('/api/realtime/ticket', { method: 'POST', cookie: C.cookie, body: { room: 'lobby:' + id } });
console.log('nonmember ticket', r.status); if (r.status !== 403) throw new Error('nonmember ticket should be 403');
r = await call(`/api/lobbies/${id}/join`, { method: 'POST', cookie: B.cookie, body: { callsign: 'Bob' } });
if (r.status !== 200) throw new Error('join failed ' + JSON.stringify(r));
const ta = await call('/api/realtime/ticket', { method: 'POST', cookie: A.cookie, body: { room: 'lobby:' + id } });
const tb = await call('/api/realtime/ticket', { method: 'POST', cookie: B.cookie, body: { room: 'lobby:' + id } });
if (ta.status !== 200 || tb.status !== 200) throw new Error('ticket failed ' + JSON.stringify([ta, tb]));
function connect(ticket) {
  const ws = new WebSocket(ticket.websocketUrl, { headers: { Origin: ORIGIN } });
  const inbox = []; let waiter = null;
  ws.on('message', raw => { const m = JSON.parse(raw.toString()); inbox.push(m); if (waiter) { const w = waiter; waiter = null; w(inbox); } });
  const waitFor = async (pred, ms = 4000) => { const end = Date.now() + ms; while (Date.now() < end) { const hit = inbox.find(pred); if (hit) return hit; await sleep(25); } throw new Error('timeout inbox=' + JSON.stringify(inbox.map(m => [m.type, m.event, m.data?.type]))); };
  return { ws, inbox, waitFor };
}
const wa = connect(ta.data), wb = connect(tb.data);
const ra = await wa.waitFor(m => m.type === 'ready'), rb = await wb.waitFor(m => m.type === 'ready');
console.log('ready userIds', ra.userId, rb.userId);
if (ra.userId !== A.user.sub || rb.userId !== B.user.sub) throw new Error('ticket userId mismatch');
r = await call(`/api/lobbies/${id}/start`, { method: 'POST', cookie: A.cookie, body: {} });
await wb.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'started');
wb.ws.send(JSON.stringify({ type: 'broadcast', event: 'input', data: { fwd: 1, yaw: 0.4 } }));
const inp = await wa.waitFor(m => m.type === 'broadcast' && m.event === 'input');
if (inp.userId !== B.user.sub) throw new Error('input from wrong user');
console.log('input relay ok');
r = await call(`/api/lobbies/${id}/end`, { method: 'POST', cookie: A.cookie, body: { results: [{ id: A.user.sub, name: 'Alice', kills: 15, deaths: 1, winner: true }, { id: B.user.sub, name: 'Bob', kills: 2, deaths: 5 }], winnerId: A.user.sub, reason: 'kills' } });
if (r.status !== 200) throw new Error('end failed');
await wb.waitFor(m => m.type === 'broadcast' && m.event === 'lobby' && m.data?.type === 'ended');
console.log('end ok');
await call(`/api/lobbies/${id}/leave`, { method: 'POST', cookie: B.cookie, body: {} });
await call(`/api/lobbies/${id}/leave`, { method: 'POST', cookie: A.cookie, body: {} });
wa.ws.close(); wb.ws.close();
console.log('GUEST NO-SIGNIN TEST PASSED');
process.exit(0);
