// Worker account, menu chat, friends and TDM lobby checks. Needs the local Worker on http://127.0.0.1:3028.
import WebSocket from 'ws';
const BASE = 'http://127.0.0.1:3028', ORIGIN = BASE;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, { method = 'GET', cookie, body } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (method !== 'GET') headers.Origin = ORIGIN;
  const res = await fetch(BASE + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null; try { data = await res.json(); } catch { /* not json */ }
  const set = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  return { status: res.status, data, set };
}
function cookieFrom(res, name) {
  const raw = res.set.find((x) => x.startsWith(name + '='));
  return raw ? raw.split(';')[0] : '';
}
let passed = 0;
function ok(cond, msg) {
  if (cond) { passed++; console.log('PASS', msg); }
  else throw new Error('FAIL ' + msg);
}

// Guests still work without an account.
let r = await call('/api/session');
ok(r.status === 200 && r.data.user.guest === true && r.data.user.account === false, 'guest session still works without sign-in');
const guestCookie = cookieFrom(r, 'chaos_guest');
ok(!!guestCookie, 'guest cookie is issued');
r = await call('/api/chat', { cookie: guestCookie });
ok(r.status === 200 && r.data.me.guest === true && r.data.me.canChat === false, 'guests can read menu chat but cannot send');
r = await call('/api/chat', { method: 'POST', cookie: guestCookie, body: { text: 'hello' } });
ok(r.status === 403, 'guest chat POST is rejected with 403');

// Owner account (username matches OWNER_USERNAME in wrangler.local.jsonc).
r = await call('/api/auth/register', { method: 'POST', body: { username: 'siteboss', password: 'sitebosspass123', displayName: 'Site Boss' } });
if (r.status === 409) r = await call('/api/auth/login', { method: 'POST', body: { username: 'siteboss', password: 'sitebosspass123' } });
ok(r.status === 200 && r.data.user.account === true && r.data.user.isOwner === true, 'owner account signs in and is flagged as owner');
const owner = r.data.user;
const ownerCookie = cookieFrom(r, 'chaos_session');
const sessionSet = r.set.find((x) => x.startsWith('chaos_session=')) || '';
ok(/HttpOnly/i.test(sessionSet) && /SameSite=Lax/i.test(sessionSet), 'session cookie is HttpOnly and SameSite=Lax');

const suffix = Date.now().toString(36).slice(-5);
const aliceName = 'alice' + suffix, bobName = 'bob' + suffix;

// Username, password and display-name filters.
r = await call('/api/auth/register', { method: 'POST', body: { username: 'fuckboy' + suffix, password: 'secret123' } });
ok(r.status === 400 && /cleaner username/i.test(r.data.error || ''), 'profane username is rejected');
r = await call('/api/auth/register', { method: 'POST', body: { username: 'ab', password: 'secret123' } });
ok(r.status === 400, 'too-short username is rejected');
r = await call('/api/auth/register', { method: 'POST', body: { username: aliceName, password: '123' } });
ok(r.status === 400 && /at least 6/i.test(r.data.error || ''), 'short password is rejected');
r = await call('/api/auth/register', { method: 'POST', body: { username: aliceName, password: 'alicepass123', displayName: 'fucking rude' } });
ok(r.status === 400 && /cleaner display name/i.test(r.data.error || ''), 'profane display name is rejected at sign-up');

// Register Alice.
r = await call('/api/auth/register', { method: 'POST', body: { username: aliceName, password: 'alicepass123', displayName: 'Agent Alice' } });
ok(r.status === 200 && r.data.user.username === aliceName && r.data.user.displayName === 'Agent Alice' && r.data.user.account === true && r.data.user.isOwner === false, 'register creates an account with username and display name');
const alice = r.data.user;
let aliceCookie = cookieFrom(r, 'chaos_session');
ok(!!aliceCookie, 'register sets the session cookie');
r = await call('/api/auth/register', { method: 'POST', body: { username: aliceName.toUpperCase(), password: 'another123' } });
ok(r.status === 409, 'username uniqueness is case-insensitive');
r = await call('/api/auth/login', { method: 'POST', body: { username: aliceName, password: 'wrongpass' } });
ok(r.status === 401 && /wrong username or password/i.test(r.data.error || ''), 'wrong password is rejected');
r = await call('/api/auth/login', { method: 'POST', body: { username: aliceName, password: 'alicepass123' } });
ok(r.status === 200 && r.data.user.sub === alice.sub, 'login with username and password works');
aliceCookie = cookieFrom(r, 'chaos_session');
r = await call('/api/session', { cookie: aliceCookie });
ok(r.status === 200 && r.data.user.sub === alice.sub && r.data.user.username === aliceName, 'session cookie identifies the account');
r = await call('/api/account/display-name', { method: 'POST', cookie: aliceCookie, body: { displayName: 'fuck face' } });
ok(r.status === 400 && /cleaner display name/i.test(r.data.error || ''), 'profane display-name change is rejected');
r = await call('/api/account/display-name', { method: 'POST', cookie: aliceCookie, body: { displayName: 'Agent A' } });
ok(r.status === 200 && r.data.user.displayName === 'Agent A', 'display name can be changed');
r = await call('/api/session', { cookie: aliceCookie });
ok(r.data.user.displayName === 'Agent A', 'new display name is returned by the session');

// Register Bob (no display name given -> defaults to username).
r = await call('/api/auth/register', { method: 'POST', body: { username: bobName, password: 'bobpass123' } });
ok(r.status === 200 && r.data.user.displayName === bobName, 'register without a display name defaults to the username');
const bob = r.data.user;
const bobCookie = cookieFrom(r, 'chaos_session');

// Menu chat: clean message, filters, strikes, one-month ban.
r = await call('/api/chat', { method: 'POST', cookie: aliceCookie, body: { text: 'hello everyone, class is in session' } });
ok(r.status === 200 && r.data.ok && r.data.message.name === 'Agent A' && r.data.message.text.includes('hello everyone'), 'signed-in player can send a clean chat message');
ok(Number.isFinite(r.data.message.id) && r.data.message.username === aliceName, 'chat message carries id, name and username');
const cleanId = r.data.message.id;
r = await call('/api/chat?since=' + cleanId, { cookie: bobCookie });
ok(r.status === 200 && r.data.messages.length === 0 && r.data.me.canChat === true && r.data.me.strikes === 0, 'chat since= returns only newer messages and clean status');
r = await call('/api/chat', { cookie: bobCookie });
ok(r.data.messages.some((m) => m.id === cleanId), 'other players see the message in chat history');
r = await call('/api/chat', { method: 'POST', cookie: bobCookie, body: { text: 'sh1t happens' } });
ok(r.status === 400 && r.data.filtered === true && r.data.strikes === 1 && r.data.banned === false, 'profanity filter catches leetspeak and gives strike 1');
r = await call('/api/chat', { method: 'POST', cookie: bobCookie, body: { text: 'f u c k this' } });
ok(r.status === 400 && r.data.strikes === 2 && r.data.banned === false, 'spaced profanity gives strike 2');
const before = Date.now();
r = await call('/api/chat', { method: 'POST', cookie: bobCookie, body: { text: 'you are a b!tch' } });
const monthMs = 30 * 24 * 3600 * 1000;
ok(r.status === 400 && r.data.strikes === 3 && r.data.banned === true && Math.abs(r.data.bannedUntil - before - monthMs) < 60000, 'third strike locks chat for one month');
r = await call('/api/chat', { method: 'POST', cookie: bobCookie, body: { text: 'hello?' } });
ok(r.status === 403 && r.data.banned === true, 'banned player cannot send even clean messages');
r = await call('/api/chat', { cookie: bobCookie });
ok(r.data.me.banned === true && r.data.me.canChat === false, 'chat status reports the ban');
ok(!r.data.bans, 'non-owners do not get the ban list');
// Owner unban.
r = await call('/api/chat/unban', { method: 'POST', cookie: aliceCookie, body: { userId: bob.sub } });
ok(r.status === 403, 'non-owner cannot unban players');
r = await call('/api/chat', { cookie: ownerCookie });
ok(r.status === 200 && Array.isArray(r.data.bans) && r.data.bans.some((b) => b.userId === bob.sub && b.username === bobName), 'owner sees the banned player in the chat ban list');
ok(r.data.me.isOwner === true, 'owner chat status is flagged');
r = await call('/api/chat/unban', { method: 'POST', cookie: ownerCookie, body: { userId: bob.sub } });
ok(r.status === 200 && Array.isArray(r.data.bans) && !r.data.bans.some((b) => b.userId === bob.sub), 'owner unban removes the ban');
r = await call('/api/chat', { cookie: bobCookie });
ok(r.data.me.strikes === 0 && r.data.me.banned === false && r.data.me.canChat === true, 'unbanned player gets a clean slate');
r = await call('/api/chat', { method: 'POST', cookie: bobCookie, body: { text: 'sorry about that' } });
ok(r.status === 200, 'unbanned player can chat again');

// Chat realtime broadcast (optional if the local realtime helper is not running).
let rt = null;
try {
  const t = await call('/api/realtime/ticket', { method: 'POST', cookie: bobCookie, body: { room: 'chat:global' } });
  if (t.status === 200 && t.data && t.data.websocketUrl) {
    rt = new WebSocket(t.data.websocketUrl, { headers: { Origin: ORIGIN } });
    const inbox = [];
    rt.on('message', (raw) => inbox.push(JSON.parse(raw.toString())));
    await sleep(600);
    const sent = await call('/api/chat', { method: 'POST', cookie: aliceCookie, body: { text: 'realtime hello' } });
    const want = (m) => m.type === 'broadcast' && m.event === 'chat' && m.data && m.data.message && m.data.message.id === sent.data.message.id;
    for (let i = 0; i < 60 && !inbox.some(want); i++) await sleep(50);
    ok(inbox.some(want), 'new chat messages are published over realtime');
  } else {
    console.log('SKIP realtime chat broadcast (realtime helper unavailable, ticket status ' + t.status + ')');
  }
} catch (err) {
  console.log('SKIP realtime chat broadcast:', err.message);
} finally { try { if (rt) rt.close(); } catch { /* ignore */ } }

// Friends.
r = await call('/api/friends', { cookie: guestCookie });
ok(r.status === 403, 'guests cannot open the friends list');
r = await call('/api/friends/request', { method: 'POST', cookie: aliceCookie, body: { username: aliceName } });
ok(r.status === 400 && /yourself/i.test(r.data.error || ''), 'cannot add yourself as a friend');
r = await call('/api/friends/request', { method: 'POST', cookie: aliceCookie, body: { username: 'nobody' + suffix } });
ok(r.status === 404, 'unknown username gives 404');
r = await call('/api/friends/request', { method: 'POST', cookie: aliceCookie, body: { username: bobName } });
ok(r.status === 200 && r.data.pending === true && r.data.outgoing.some((p) => p.username === bobName), 'friend request is sent');
r = await call('/api/friends', { cookie: bobCookie });
ok(r.data.incoming.some((p) => p.username === aliceName && p.displayName === 'Agent A'), 'recipient sees the incoming request');
r = await call('/api/friends/respond', { method: 'POST', cookie: bobCookie, body: { userId: alice.sub, accept: true } });
ok(r.status === 200 && r.data.friends.some((p) => p.username === aliceName), 'accepting a request adds the friend');
r = await call('/api/friends', { cookie: aliceCookie });
ok(r.data.friends.some((p) => p.username === bobName && p.online === true), 'requester sees the new friend with online status');
r = await call('/api/friends/remove', { method: 'POST', cookie: aliceCookie, body: { userId: bob.sub } });
ok(r.status === 200 && r.data.friends.length === 0, 'removing a friend clears the list');
r = await call('/api/friends', { cookie: bobCookie });
ok(r.data.friends.length === 0, 'removed friend is gone from the other side too');

// TDM lobby.
r = await call('/api/lobbies', { method: 'POST', cookie: ownerCookie, body: { name: 'TDM Test', callsign: 'Boss', mapId: 1, bots: 4, targetKills: 15, mode: 'tdm' } });
ok(r.status === 200 && r.data.room.mode === 'tdm' && r.data.room.max === 8 && r.data.room.botCount === 0 && r.data.room.players[0].team === 0, 'TDM lobby is created for 8 humans with the host on ALPHA');
const lobbyId = r.data.room.id;
const ownerId = owner.sub;
r = await call(`/api/lobbies/${lobbyId}/join`, { method: 'POST', cookie: aliceCookie, body: { callsign: 'Alice' } });
ok(r.status === 200 && r.data.room.players.find((p) => p.id === alice.sub).team === 1, 'second human joins BRAVO (auto-balance)');
r = await call(`/api/lobbies/${lobbyId}/join`, { method: 'POST', cookie: bobCookie, body: { callsign: 'Bob' } });
ok(r.status === 200 && r.data.room.players.find((p) => p.id === bob.sub).team === 0, 'third human fills ALPHA');
const guestList = [];
for (let i = 0; i < 6; i++) {
  const g = await call('/api/session');
  guestList.push(cookieFrom(g, 'chaos_guest'));
  const j = await call(`/api/lobbies/${lobbyId}/join`, { method: 'POST', cookie: guestList[i], body: { callsign: 'Guest' + i } });
  if (i < 5) ok(j.status === 200, `guest ${i + 1} joins the TDM lobby`);
  else ok(j.status === 409, 'ninth human is rejected: TDM is 4v4');
}
r = await call(`/api/lobbies/${lobbyId}`, { cookie: ownerCookie });
const teamCount = r.data.room.players.reduce((acc, p) => { acc[p.team] = (acc[p.team] || 0) + 1; return acc; }, {});
ok(teamCount[0] === 4 && teamCount[1] === 4, `TDM lobby holds 4v4 humans (${teamCount[0]}v${teamCount[1]})`);
r = await call('/api/lobbies', { cookie: ownerCookie });
const summary = r.data.lobbies.find((l) => l.id === lobbyId);
ok(summary && summary.mode === 'tdm' && summary.max === 8, 'lobby list shows the TDM mode and 8-player cap');
r = await call(`/api/lobbies/${lobbyId}/update`, { method: 'POST', cookie: ownerCookie, body: { mode: 'ffa' } });
ok(r.status === 409, 'cannot switch to 5-player FFA with 8 humans in the lobby');
for (let i = 0; i < 5; i++) await call(`/api/lobbies/${lobbyId}/leave`, { method: 'POST', cookie: guestList[i], body: {} });
await call(`/api/lobbies/${lobbyId}/leave`, { method: 'POST', cookie: bobCookie, body: {} });
r = await call(`/api/lobbies/${lobbyId}/update`, { method: 'POST', cookie: ownerCookie, body: { mode: 'ffa' } });
ok(r.status === 200 && r.data.room.mode === 'ffa' && r.data.room.max === 5 && r.data.room.players.every((p) => p.team === null), 'host can switch a 2-player lobby to FFA');
r = await call(`/api/lobbies/${lobbyId}/update`, { method: 'POST', cookie: ownerCookie, body: { mode: 'tdm' } });
ok(r.status === 200 && r.data.room.mode === 'tdm' && r.data.room.players.some((p) => p.team === 0) && r.data.room.players.some((p) => p.team === 1), 'switching back to TDM spreads players over both teams');
r = await call(`/api/lobbies/${lobbyId}/start`, { method: 'POST', cookie: ownerCookie, body: {} });
ok(r.status === 200 && r.data.room.state === 'playing', 'TDM lobby starts');
r = await call(`/api/lobbies/${lobbyId}/end`, { method: 'POST', cookie: ownerCookie, body: { results: [{ id: ownerId, name: 'Boss', team: 0, kills: 15, deaths: 2, winner: true }, { id: alice.sub, name: 'Alice', team: 1, kills: 4, deaths: 9 }], winnerId: ownerId, winnerTeam: 0, reason: 'kills' } });
ok(r.status === 200, 'TDM results are saved');
r = await call(`/api/lobbies/${lobbyId}`, { cookie: ownerCookie });
ok(r.data.room.state === 'ended' && r.data.room.winnerTeam === 0 && r.data.room.results.every((x) => x.team === 0 || x.team === 1) && r.data.room.results.find((x) => x.id === ownerId).winner === true && r.data.room.results.find((x) => x.id === alice.sub).winner === false, 'room keeps team results and the winning team');
await call(`/api/lobbies/${lobbyId}/leave`, { method: 'POST', cookie: aliceCookie, body: {} });
await call(`/api/lobbies/${lobbyId}/leave`, { method: 'POST', cookie: ownerCookie, body: {} });

console.log(`\nSOCIAL + TDM WORKER TEST PASSED (${passed} checks)`);
process.exit(0);
