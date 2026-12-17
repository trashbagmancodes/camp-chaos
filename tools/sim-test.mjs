// Simulation tests: full bot match, rocket jump + jump pad, every gun fires,
// and one focused check for each special weapon mechanic in the armory.
import { GameSim, PLAYER, aimOffsets, aimOriginAt } from '../shared/sim.js';
import { getMap } from '../shared/maps.js';
import { getWeapon, WEAPONS, DEFAULT_WEAPON } from '../shared/weapons.js';

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('PASS', msg);
  else { console.log('FAIL', msg); failures++; }
}
function near(a, b, eps = 0.05) { return Math.abs(a - b) <= eps; }

// ------------------------------------------------------------------ helpers
function newSim(extra = {}) {
  const sim = new GameSim({
    mapId: 0, players: [{ id: 'a', name: 'A', cos: {} }, { id: 'b', name: 'B', cos: {} }],
    botCount: 0, duration: 120, startsIn: 0.01, ...extra,
  });
  sim.step(0.02); sim.step(0.02);
  sim.events.length = 0;
  for (const e of sim.players.values()) e.protectedUntil = 0;
  return sim;
}

// Find a clear north-south lane (free of map boxes) for shooting tests.
function clearLane(sim, z0 = 8, z1 = 26, halfW = 2.2) {
  const boxes = sim.map.boxes;
  for (let x = -44; x <= 44; x += 0.5) {
    let free = true;
    for (let z = z0; z <= z1 && free; z += 0.5) {
      for (const b of boxes) {
        if (b.maxY > 0.2 && x + halfW > b.minX && x - halfW < b.maxX && z + 0.6 > b.minZ && z - 0.6 < b.maxZ) { free = false; break; }
      }
    }
    if (free) return x;
  }
  throw new Error('No clear lane found on map 0');
}

function addWall(sim, x, z, thickZ, width = 7, height = 3) {
  const wall = { minX: x - width / 2, maxX: x + width / 2, minY: 0, maxY: height, minZ: z - thickZ / 2, maxZ: z + thickZ / 2, mat: 'concrete', kind: 'wall', x, y: 0, z, w: width, h: height, d: thickZ };
  sim.map = { ...sim.map, boxes: [...sim.map.boxes, wall], blocks: [...sim.map.blocks, wall] };
}

function give(e, id) {
  const w = getWeapon(id);
  e.weapon = id; e.ammo = w.mag; e.reserve = w.reserve === -1 ? Infinity : w.reserve;
  e.reloadUntil = 0; e.nextFireAt = 0; e.burstLeft = 0; e.burstTight = false; e.chamberUntil = 0; e.pendingReloadAt = 0;
  e.altReadyAt = 0; e.revertAt = 0; e.magShots = 0; e.triggerHold = 0; e.wobble = 0; e.stillTime = 0;
  e.falconTarget = null; e.lastShotAt = -99; e.dashUntil = 0; e.input.ads = false; e.input.sprint = false; e.input.alt = false;
  e.protectedUntil = 0;
  return w;
}

function disable(sim, id) {
  const e = sim.players.get(id);
  e.alive = false; e.respawnAt = sim.now + 1e9; e.hp = 0;
  return e;
}

// Put shooter `a` and dummy target `b` on a clear lane, with the aim ray passing through
// the target's chest (or aimY) when yaw = yawOff.
function stageDuel(sim, X, opts = {}) {
  const { dist = 6, aimY = 1.1, yawOff = 0, bHp = 1e6, shooterZ = 20, targetZ = 14 } = opts;
  const a = sim.players.get('a'), b = sim.players.get('b');
  b.alive = true; b.hp = bHp; b.x = X; b.z = targetZ; b.y = 0; b.vx = b.vy = b.vz = 0; b.onGround = true; b.protectedUntil = 0;
  b.markedUntil = 0; b.slowUntil = 0;
  a.x = X - 0.72 * Math.cos(yawOff); a.z = shooterZ; a.y = 0; a.vx = a.vy = a.vz = 0; a.onGround = true; a.protectedUntil = 0;
  a.yaw = yawOff;
  const ox = a.x + 0.72 * Math.cos(yawOff), oz = a.z - 0.72 * Math.sin(yawOff);
  const hd = Math.hypot(X - ox, targetZ - oz);
  a.pitch = Math.atan2(aimY - (a.y + PLAYER.eye + 0.32), hd);
  a.input.yaw = a.yaw; a.input.pitch = a.pitch; a.input.fwd = 0; a.input.side = 0; a.input.sprint = false; a.input.ads = false; a.input.fire = false; a.input.alt = false;
  b.yaw = Math.PI; b.input.yaw = Math.PI; b.input.pitch = 0;
  return { a, b, dist: hd };
}

function fireDirect(sim, a, w, opts = {}) {
  sim.events.length = 0;
  sim.fireOne(a, w, opts);
  const evs = sim.drainEvents();
  return { evs, shot: evs.find((e) => e.type === 'shot') };
}

function stepFor(sim, ticks, input = null) {
  const evs = [];
  for (let i = 0; i < ticks; i++) {
    if (input) sim.setInput('a', input);
    sim.step(1 / 30);
    evs.push(...sim.drainEvents());
  }
  return evs;
}

// ------------------------------------------------------------------ 1. bot match end-to-end
function runMatch() {
  const sim = new GameSim({
    mapId: 0, players: [{ id: 'tester', name: 'Tester', cos: {} }], botCount: 5,
    targetKills: 12, duration: 80, startsIn: 0.1,
  });
  const counts = {}; let pickups = 0; let shots = 0;
  let steps = 0;
  sim.events.length = 0;
  while (!sim.ended && steps < 30 * 90) {
    sim.step(1 / 30);
    steps++;
    for (const ev of sim.drainEvents()) {
      counts[ev.type] = (counts[ev.type] || 0) + 1;
      if (ev.type === 'pickup') pickups++;
      if (ev.type === 'shot') shots++;
    }
    if (steps % 7 === 0) {
      const e = sim.players.get('tester');
      if (e && e.alive) {
        sim.setInput('tester', { fwd: 1, side: Math.sin(steps / 30), yaw: steps / 90, pitch: 0, fire: Math.random() < 0.5, jump: Math.random() < 0.05 });
      }
    }
  }
  console.log('Match ended?', sim.ended, 'at', sim.now.toFixed(1), 's steps', steps, 'counts', JSON.stringify(counts));
  ok(sim.ended, 'bot match reaches an ending');
  ok(pickups > 0, 'bots pick up map weapons');
  ok(shots > 0, 'bots fire their weapons');
  const gunsHeld = [...sim.players.values()].map((p) => p.weapon);
  ok(true, 'weapons seen at match end: ' + [...new Set(gunsHeld)].join(', '));
}

// ------------------------------------------------------------------ 2. rocket jump + jump pad (RPG-9)
function testRocketJump() {
  const sim = new GameSim({ mapId: 0, players: [{ id: 'rj', name: 'RJ', cos: {} }], botCount: 0, duration: 30, startsIn: 0.01 });
  sim.events.length = 0;
  sim.step(0.02); sim.step(0.02);
  const e = sim.players.get('rj');
  const X = clearLane(sim);
  e.x = X; e.z = 20; e.y = 0; e.vx = 0; e.vz = 0; e.vy = 0; e.onGround = true;
  const w = give(e, 'rpg9'); e.ammo = 1; e.reserve = 0;
  const startHp = e.hp;
  sim.setInput('rj', { yaw: 0, pitch: -1.42, fire: true });
  let maxY = 0;
  for (let i = 0; i < 90; i++) {
    sim.step(1 / 30);
    maxY = Math.max(maxY, e.y);
    if (i === 3) e.input.fire = false;
  }
  const evs = sim.drainEvents();
  console.log('RPG-9 rocket jump: maxY', maxY.toFixed(2), 'hp', startHp, '->', e.hp.toFixed(1), 'weaponNow', e.weapon);
  ok(maxY >= 3.5, `rpg9 rocket jump lifts the player (maxY ${maxY.toFixed(2)})`);
  ok(e.hp < startHp - 20, `rpg9 close blast hurts the owner (hp ${e.hp.toFixed(1)})`);
  ok(e.weapon === DEFAULT_WEAPON, 'empty rpg9 reverts to the Junkr-40');
  ok(w.reload <= 1.3, `rpg9 reloads fast (${w.reload}s)`);

  // Fast reload timing
  e.alive = true; e.hp = 100; e.weapon = 'rpg9'; e.ammo = 0; e.reserve = 3; e.reloadUntil = 0; e.revertAt = 0; e.nextFireAt = 0; e.pendingReloadAt = 0; e.protectedUntil = 0;
  sim.startReload(e);
  let ticks = 0;
  while (e.ammo < 1 && ticks < 120) { sim.step(1 / 30); ticks++; }
  ok(e.ammo === 1 && ticks >= 30 && ticks <= 42, `rpg9 reload finishes in ${(ticks / 30).toFixed(2)}s`);

  // Jump pad + lock test on the vertical boost pad
  e.x = 12; e.z = 10; e.y = 0; e.vx = 0; e.vy = 0; e.vz = 0; e.onGround = true; e.padLock = null; e.padCooldown = 0; e.weapon = DEFAULT_WEAPON; e.ammo = 24; e.reserve = Infinity; e.reloadUntil = 0;
  sim.setInput('rj', { yaw: 0, pitch: 0, fire: false });
  let launches = 0; let apex = 0;
  for (let i = 0; i < 150; i++) {
    sim.step(1 / 30);
    apex = Math.max(apex, e.y);
    for (const ev of sim.drainEvents()) if (ev.type === 'pad') launches++;
  }
  ok(launches === 1, `vertical jump pad launches once (launches ${launches}, apex ${apex.toFixed(2)})`);
}

// ------------------------------------------------------------------ 3. catalogue matches the requested roster
function testCatalogue() {
  const expected = [
    'Junkr-40', 'M716', 'AK-9 Sabre', 'M4A6', 'MGL-6', 'M79B', 'RPG-9 Ironclad', 'AT-7', 'G36K Stinger', 'AK-9U',
    'M82A2 Longfire', 'AM-9', 'M14E7 Falcon', 'SVD-2', 'UZ-9 Wasp', 'KR-11', 'M1A3 Trapper', 'M60E6', 'MG-39 Bulwark', 'DB-30k', 'AA-14 Sledge',
  ];
  const got = WEAPONS.map((w) => w.name);
  ok(WEAPONS.length === 21 && JSON.stringify(got) === JSON.stringify(expected), 'catalogue has the 21 requested guns in order');
  ok(DEFAULT_WEAPON === 'junkr40' && getWeapon('junkr40').rarity === 'starter', 'Junkr-40 is the default starter AR');
  ok(getWeapon('junkr40').dmg < getWeapon('m716').dmg * 0.6, 'Junkr-40 is weak compared with real ARs');
}

// ------------------------------------------------------------------ 4. every gun fires and reloads
async function testWeapons() {
  for (const def of WEAPONS.filter((w) => w.id !== DEFAULT_WEAPON)) {
    const id = def.id;
    const sim = newSim();
    const a = sim.players.get('a'); const b = sim.players.get('b');
    disable(sim, b.id);
    addWall(sim, 0, 6, 0.4);
    a.x = 0; a.z = 14; a.y = 0; a.protectedUntil = 0;
    const w = give(a, id);
    a.x = -0.72; // ray goes straight up the lane
    sim.setInput('a', { yaw: 0, pitch: 0, fire: true });
    let shots = 0, events = 0;
    for (let i = 0; i < 300; i++) {
      sim.step(1 / 30);
      for (const ev of sim.drainEvents()) { events++; if (ev.type === 'shot') shots++; }
    }
    console.log(id.padEnd(10), 'shots', String(shots).padStart(3), 'events', String(events).padStart(3), 'ammo', a.ammo, 'reserve', a.reserve === Infinity ? 'inf' : a.reserve);
    ok(shots > 0, `${id} fires and runs its action loop`);
  }
}

// ------------------------------------------------------------------ 5. spread rules (M716, Junkr wobble, AK-9U, UZ-9, MG-39)
function testSpreadRules() {
  // M716: first 3 shots of a mag are dead straight, the 4th is not.
  {
    const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
    const { a } = stageDuel(sim, X); const w = give(a, 'm716');
    ok(sim.spreadDegrees(a, w, {}) === 0, 'm716 spread is zero before the first shot');
    const devs = [];
    for (let i = 0; i < 8; i++) {
      const { shot } = fireDirect(sim, a, w);
      devs.push(Math.abs(shot.to[0][0] - shot.from[0]));
    }
    ok(devs[0] < 1e-6 && devs[1] < 1e-6 && devs[2] < 1e-6, `m716 first 3 shots have zero deviation (${devs.slice(0, 3).map((d) => d.toFixed(4)).join(', ')})`);
    ok(Math.max(...devs.slice(3)) > 0.01, `m716 4th shot has normal spread (max dev ${Math.max(...devs.slice(3)).toFixed(3)}m)`);
    a.magShots = 30;
    ok(sim.spreadDegrees(a, w, {}) > 1, 'm716 spread returns after the 3 precision shots');
  }

  // Junkr-40: wobble grows while firing.
  {
    const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
    const { a } = stageDuel(sim, X); const w = give(a, 'junkr40');
    const s0 = sim.spreadDegrees(a, w, {});
    for (let i = 0; i < 4; i++) fireDirect(sim, a, w);
    const s1 = sim.spreadDegrees(a, w, {});
    ok(s1 > s0 * 1.7, `junkr40 wobble grows with sustained fire (${s0.toFixed(1)}° -> ${s1.toFixed(1)}°)`);
  }

  // AK-9U: sprinting does not widen spread; other guns do.
  {
    const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
    const { a } = stageDuel(sim, X);
    const wu = give(a, 'ak9u');
    a.input.sprint = true; a.input.fwd = 1;
    const su = sim.spreadDegrees(a, wu, {});
    const wm = give(a, 'm4a6'); a.input.sprint = true; a.input.fwd = 1;
    const sm = sim.spreadDegrees(a, wm, {});
    a.input.sprint = false; a.input.fwd = 0;
    ok(su === wu.spread, `ak9u keeps hip spread while sprinting (${su}°)`);
    ok(sm > wm.spread * 1.5, `other rifles lose accuracy while sprinting (${wm.spread}° -> ${sm.toFixed(2)}°)`);
  }

  // UZ-9: rate of fire doubles after holding the trigger for 1s, accuracy gets worse.
  {
    const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
    const { a } = stageDuel(sim, X); const w = give(a, 'uz9');
    a.x = X - 0.72; a.z = 20; a.yaw = 0; a.pitch = 0; a.ammo = 200; a.reserve = 200;
    ok(sim.spreadDegrees(a, w, {}) === w.spread, 'uz9 base spread before ramp');
    a.triggerHold = 1.0;
    ok(near(sim.spreadDegrees(a, w, {}), w.spread * w.ramp.spreadMul, 0.01), 'uz9 spread widens once ramped');
    a.triggerHold = 0;
    const input = { yaw: 0, pitch: 0, fire: true };
    const shots = [];
    let t = 0;
    for (let i = 0; i < 75; i++) {
      sim.setInput('a', input);
      sim.step(1 / 30); t += 1 / 30;
      for (const ev of sim.drainEvents()) if (ev.type === 'shot') shots.push(t);
    }
    const w1 = shots.filter((s) => s <= 1.0).length;
    const w2 = shots.filter((s) => s >= 1.15 && s <= 2.15).length;
    ok(w2 >= w1 * 1.6, `uz9 fire rate roughly doubles after 1s hold (${w1} shots in 1st second, ${w2} in the next)`);
    const snapA = sim.snapshot().p.find((p) => p.i === 'a');
    ok(snapA.rp === 1, 'uz9 snapshot reports ramp state');
  }

  // MG-39: standing still for 1 second zeroes spread.
  {
    const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
    const { a } = stageDuel(sim, X); const w = give(a, 'mg39');
    ok(sim.spreadDegrees(a, w, {}) > 3, 'mg39 has spread at rest before bracing');
    sim.setInput('a', { yaw: 0, pitch: 0 });
    for (let i = 0; i < 34; i++) sim.step(1 / 30);
    ok(a.stillTime >= 1.0 && sim.spreadDegrees(a, w, {}) === 0, `mg39 braces after 1s still (stillTime ${a.stillTime.toFixed(2)})`);
    ok(sim.snapshot().p.find((p) => p.i === 'a').sb === 1, 'mg39 snapshot reports braced state');
    sim.setInput('a', { yaw: 0, pitch: 0, fwd: 1 });
    for (let i = 0; i < 4; i++) sim.step(1 / 30);
    ok(sim.spreadDegrees(a, w, {}) > 3, 'mg39 loses the brace when moving');
  }
}

// ------------------------------------------------------------------ 6. thin-wall penetration (AK-9 Sabre, M82A2)
function testThinPierce() {
  const cases = [
    ['m716', 0.4, false, 'm716 does not pierce a thin wall'],
    ['ak9sabre', 0.4, true, 'ak9sabre pierces a thin wall'],
    ['m82a2', 0.4, true, 'm82a2 punches through thin cover'],
    ['m82a2', 2.4, false, 'm82a2 does not pierce thick cover'],
  ];
  for (const [id, thick, shouldHit, msg] of cases) {
    const sim = newSim(); const X = clearLane(sim);
    addWall(sim, X, 17, thick);
    const { a, b } = stageDuel(sim, X);
    const w = give(a, id);
    const { shot } = fireDirect(sim, a, w);
    const hit = shot.hits.find((h) => h.id === 'b');
    ok(!!hit === shouldHit, msg + (shouldHit && hit ? ` (dmg ${hit.dmg})` : ''));
  }
}

// ------------------------------------------------------------------ 7. M4A6 alt-fire: tight 3-round burst
function testM4A6Burst() {
  const sim = newSim(); const X = clearLane(sim);
  const { a, b } = stageDuel(sim, X);
  const w = give(a, 'm4a6');
  sim.events.length = 0;
  sim.tryAltFire(a, w);
  let evs = sim.drainEvents();
  ok(a.ammo === 29 && a.burstLeft === 2, 'm4a6 alt-fire starts a 3-round burst');
  const shots = evs.filter((e) => e.type === 'shot');
  evs = stepFor(sim, 10, { yaw: 0, pitch: a.pitch, fire: false });
  shots.push(...evs.filter((e) => e.type === 'shot'));
  ok(shots.length === 3, `m4a6 burst fires 3 shots (got ${shots.length})`);
  ok(a.ammo === 27, `m4a6 burst costs 3 rounds (ammo ${a.ammo})`);
  const devs = shots.map((s) => Math.abs(s.to[0][0] - s.from[0]));
  ok(devs.every((d) => d < 0.25), `m4a6 burst is tight (deviations ${devs.map((d) => d.toFixed(3)).join(', ')}m at 80m)`);
  ok(b.hp < 1e6, `m4a6 burst lands on the target (hp loss ${(1e6 - b.hp).toFixed(1)})`);
}

// ------------------------------------------------------------------ 8. MGL-6 alt-fire: split shell
function testMGL6Split() {
  const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
  const { a } = stageDuel(sim, X);
  const w = give(a, 'mgl6');
  a.yaw = 0; a.pitch = 0.15; a.input.yaw = 0; a.input.pitch = 0.15;
  sim.events.length = 0;
  sim.tryAltFire(a, w);
  let evs = sim.drainEvents();
  const shot = evs.find((e) => e.type === 'shot');
  ok(a.ammo === w.mag - 1 && shot && shot.pj && shot.pj[0].kind === 'splitter', 'mgl6 alt-fire launches a splitter shell');
  evs = stepFor(sim, 180, { yaw: 0, pitch: 0.15, fire: false });
  const split = evs.find((e) => e.type === 'split');
  ok(!!split && split.pj.length === 3, `mgl6 shell splits into 3 mini grenades (${split ? split.pj.length : 0})`);
  const childBooms = evs.filter((e) => e.type === 'explode' && near(e.r, w.splitRadius, 0.01));
  ok(childBooms.length === 3, `mgl6 mini grenades each explode with radius ${w.splitRadius} (${childBooms.length})`);
}

// ------------------------------------------------------------------ 9. M79B: grenades bounce 3 times
function testM79Bounces() {
  const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
  addWall(sim, X, 17, 0.4);
  const { a } = stageDuel(sim, X);
  const w = give(a, 'm79b');
  a.yaw = 0; a.pitch = 0.03; a.input.yaw = 0; a.input.pitch = 0.03;
  sim.events.length = 0;
  sim.fireOne(a, w);
  sim.drainEvents();
  const evs = stepFor(sim, 220, { yaw: 0, pitch: 0.03, fire: false });
  const bounces = evs.filter((e) => e.type === 'bounce');
  const boomIdx = evs.findIndex((e) => e.type === 'explode' && near(e.r, w.splashRadius, 0.01));
  const lastBounceIdx = evs.map((e) => e.type).lastIndexOf('bounce');
  ok(bounces.length === 3, `m79b grenade bounces exactly 3 times (${bounces.length})`);
  ok(boomIdx > lastBounceIdx && boomIdx >= 0, 'm79b grenade explodes after the third bounce');
}

// ------------------------------------------------------------------ 10. AT-7 alt-fire: lock + seekers
function testAT7Seekers() {
  const sim = newSim(); const X = clearLane(sim);
  const { a, b } = stageDuel(sim, X);
  const w = give(a, 'at7');
  // No target -> no lock, no ammo spent.
  a.yaw = Math.PI; a.input.yaw = Math.PI; a.pitch = 0; a.input.pitch = 0;
  sim.events.length = 0;
  sim.tryAltFire(a, w);
  let evs = sim.drainEvents();
  ok(a.ammo === w.mag && evs.some((e) => e.type === 'altFail' && e.reason === 'no-lock'), 'at7 alt-fire needs a lock and spends no ammo without one');
  // Re-aim and fire.
  const st = stageDuel(sim, X);
  a.altReadyAt = 0;
  sim.events.length = 0;
  sim.tryAltFire(a, w);
  evs = sim.drainEvents();
  const shot = evs.find((e) => e.type === 'shot');
  ok(a.ammo === w.mag - 1 && shot && shot.pj.length === 2 && shot.pj.every((p) => p.kind === 'homing') && shot.lock === 'b', 'at7 alt-fire locks the target and launches 2 homing seekers');
  evs = stepFor(sim, 200, { yaw: 0, pitch: st.a.pitch, fire: false });
  const booms = evs.filter((e) => e.type === 'explode' && e.o === 'a');
  const hitB = booms.some((e) => e.hits.some((h) => h.id === 'b'));
  ok(booms.length >= 1 && hitB && b.hp < 1e6, `at7 seekers home in and hit the locked target (${booms.length} blasts, hp loss ${(1e6 - b.hp).toFixed(0)})`);
}

// ------------------------------------------------------------------ 11. AM-9 alt-fire: curving headshot + slow rechamber
function testAm9Curve() {
  const sim = newSim(); const X = clearLane(sim);
  const yawOff = 0.11; // close enough for the alt-fire lock cone
  // First prove a straight shot misses when aimed clearly off target (0.24 rad is well outside spread).
  {
    const s2 = newSim();
    const st = stageDuel(s2, X, { yawOff: 0.24 });
    const w = give(st.a, 'am9');
    const { shot } = fireDirect(s2, st.a, w);
    ok(shot.hits.length === 0, 'am9 normal shot misses when aimed off-target');
  }
  const { a, b } = stageDuel(sim, X, { yawOff });
  const w = give(a, 'am9');
  sim.events.length = 0;
  sim.tryAltFire(a, w);
  let evs = sim.drainEvents();
  const shot = evs.find((e) => e.type === 'shot');
  ok(a.ammo === w.mag - 1 && shot && shot.pj.length === 1 && shot.pj[0].kind === 'curve' && shot.lock === 'b', 'am9 alt-fire launches a curving bullet at the target near the crosshair');
  ok(near(a.chamberUntil - sim.now, w.altChamber, 0.02) && near(a.nextFireAt - sim.now, w.altChamber, 0.02), `am9 alt-fire sets a longer ${w.altChamber}s rechamber`);
  // Primary fire must stay locked while chambering.
  evs = stepFor(sim, 12, { yaw: yawOff, pitch: a.pitch, fire: true });
  const earlyShots = evs.filter((e) => e.type === 'shot' && e.pj === undefined && e.k === 'hitscan');
  ok(earlyShots.length === 0, 'am9 cannot fire again while chambering');
  // Keep stepping until the curve bullet lands.
  let hitEv = evs.find((e) => e.type === 'projHit');
  let guard = 0;
  while (!hitEv && guard < 12) {
    evs = stepFor(sim, 6, { yaw: yawOff, pitch: a.pitch, fire: false });
    hitEv = evs.find((e) => e.type === 'projHit');
    guard++;
  }
  ok(!!hitEv && hitEv.hits[0] && hitEv.hits[0].head === true && hitEv.hits[0].dmg >= 140, `am9 curve bullet bends into the headshot (dmg ${hitEv && hitEv.hits[0] ? hitEv.hits[0].dmg : 'none'}, head ${hitEv && hitEv.hits[0] ? hitEv.hits[0].head : '-'})`);
  ok(b.hp === 1e6 - 150 || (hitEv && hitEv.hits[0] && hitEv.hits[0].dmg >= 140), 'am9 alt-fire deals its heavy headshot damage');
}

// ------------------------------------------------------------------ 12. M14E7 Falcon: every second hit on the same target is stronger
function testFalcon() {
  const sim = newSim(); const X = clearLane(sim);
  const { a } = stageDuel(sim, X);
  const w = give(a, 'm14e7');
  const d = [];
  for (let i = 0; i < 3; i++) {
    const { shot } = fireDirect(sim, a, w);
    d.push(shot.hits[0]);
  }
  ok(near(d[0].dmg, 42, 0.7) && !d[0].bonus, `m14e7 first hit is normal (${d[0].dmg})`);
  ok(near(d[1].dmg, 63, 1.0) && d[1].bonus === true, `m14e7 second hit on same target is +50% (${d[1].dmg})`);
  ok(near(d[2].dmg, 42, 0.7) && !d[2].bonus, `m14e7 third hit resets the chain (${d[2].dmg})`);
  sim.now += 5; // let the combo window expire
  const { shot } = fireDirect(sim, a, w);
  ok(near(shot.hits[0].dmg, 42, 0.7) && !shot.hits[0].bonus, 'm14e7 bonus expires after the combo window');
}

// ------------------------------------------------------------------ 13. SVD-2: mark for 3 seconds
function testSvdMark() {
  const sim = newSim(); const X = clearLane(sim);
  const { a, b } = stageDuel(sim, X);
  const w = give(a, 'svd2');
  const { shot } = fireDirect(sim, a, w);
  ok(shot.hits[0] && shot.hits[0].mark === true, 'svd2 hit applies a mark');
  ok(near(b.markedUntil - sim.now, 3.0, 0.05), `svd2 mark lasts 3 seconds (${(b.markedUntil - sim.now).toFixed(2)}s)`);
  ok(sim.snapshot().p.find((p) => p.i === 'b').mk > 2.8, 'svd2 mark is visible in snapshots');
  sim.now += 3.05;
  ok(sim.snapshot().p.find((p) => p.i === 'b').mk === 0, 'svd2 mark expires after 3 seconds');
}

// ------------------------------------------------------------------ 14. M1A3 Trapper: kill refills 25% of the magazine
function testTrapperRefill() {
  const sim = newSim(); const X = clearLane(sim);
  const { a, b } = stageDuel(sim, X, { bHp: 10 });
  const w = give(a, 'm1a3');
  a.ammo = 10;
  sim.events.length = 0;
  sim.fireOne(a, w);
  const evs = sim.drainEvents();
  const kill = evs.find((e) => e.type === 'kill');
  const refill = evs.find((e) => e.type === 'refill');
  ok(!!kill && kill.killer === 'a' && !b.alive, 'm1a3 kills the low-health target');
  ok(!!refill && refill.add === Math.ceil(w.mag * 0.25), `m1a3 refills 25% of the mag on kill (+${refill ? refill.add : 0})`);
  ok(a.ammo === 10 - 1 + Math.ceil(w.mag * 0.25), `m1a3 ammo after kill is ${a.ammo}`);
  // No refill on non-lethal hits.
  const sim2 = newSim(); const X2 = clearLane(sim2);
  const st2 = stageDuel(sim2, X2, { shooterZ: 20, targetZ: 14 });
  const w2 = give(st2.a, 'm1a3'); st2.a.ammo = 10;
  sim2.events.length = 0; sim2.fireOne(st2.a, w2);
  ok(st2.a.ammo === 9 && !sim2.drainEvents().some((e) => e.type === 'refill'), 'm1a3 does not refill on a non-lethal hit');
}

// ------------------------------------------------------------------ 15. M60E6: near misses slow the enemy
function testM60NearMiss() {
  const sim = newSim(); const X = clearLane(sim);
  const { a, b } = stageDuel(sim, X);
  const w = give(a, 'm60e6');
  // Move the target 0.5 m to the side of the bullet path: a near miss.
  a.x = X; a.yaw = 0; a.input.yaw = 0;
  a.pitch = Math.atan2(1.1 - 1.9, 6); a.input.pitch = a.pitch;
  b.x = (X + 0.72) + 0.45 + 0.5;
  sim.events.length = 0;
  sim.fireOne(a, w);
  let evs = sim.drainEvents();
  const shot = evs.find((e) => e.type === 'shot');
  ok(shot.hits.length === 0 && shot.nearMiss && shot.nearMiss.some((n) => n.id === 'b'), 'm60e6 near miss is detected and reported');
  ok(b.hp === 1e6 && near(b.slowUntil - sim.now, w.nearMissSlow.dur, 0.05), `m60e6 near miss slows the enemy for ${w.nearMissSlow.dur}s`);
  ok(sim.snapshot().p.find((p) => p.i === 'b').sl === 1, 'm60e6 slow is visible in snapshots');
  // A direct hit is not a near miss.
  b.slowUntil = 0;
  stageDuel(sim, X);
  sim.now += 0.1;
  sim.events.length = 0;
  sim.fireOne(a, w);
  evs = sim.drainEvents();
  ok(b.hp < 1e6 && b.slowUntil === 0, 'm60e6 direct hit does not apply the near-miss slow');
}

// ------------------------------------------------------------------ 16. KR-11: dodge dash costs ammo
function testKr11Dash() {
  const sim = newSim(); const X = clearLane(sim); disable(sim, 'b');
  const { a } = stageDuel(sim, X);
  const w = give(a, 'kr11');
  a.ammo = 28;
  sim.events.length = 0;
  sim.setInput('a', { yaw: 0, pitch: 0, fwd: 1, alt: true });
  sim.step(1 / 30);
  let evs = sim.drainEvents();
  const dash = evs.find((e) => e.type === 'dash');
  ok(!!dash && a.ammo === 26, `kr11 alt-fire dashes and costs 2 rounds (ammo ${a.ammo})`);
  ok(a.vz < -10, `kr11 dash gives a strong forward burst of speed (vz ${a.vz.toFixed(1)})`);
  // Holding alt must not chain dashes, and the cooldown blocks an immediate re-press.
  let evs2 = stepFor(sim, 3, { yaw: 0, pitch: 0, fwd: 0, alt: true });
  ok(!evs2.some((e) => e.type === 'dash') && a.ammo === 26, 'kr11 holding alt does not repeat the dash');
  evs2 = stepFor(sim, 10, { yaw: 0, pitch: 0, fwd: 0, alt: false });
  evs2 = stepFor(sim, 2, { yaw: 0, pitch: 0, fwd: 0, alt: true });
  ok(!evs2.some((e) => e.type === 'dash'), 'kr11 dash respects its cooldown');
  // After the cooldown, a fresh press dashes again.
  stepFor(sim, 32, { yaw: 0, pitch: 0, fwd: 0, alt: false });
  evs2 = stepFor(sim, 2, { yaw: 0, pitch: 0, fwd: 0, alt: true });
  ok(evs2.some((e) => e.type === 'dash') && a.ammo === 24, `kr11 can dash again after cooldown (ammo ${a.ammo})`);
}

// ------------------------------------------------------------------ 17. DB-30k: both barrels + huge knockback if the target survives
function testDB30k() {
  const sim = newSim(); const X = clearLane(sim, 8, 26, 2.2);
  let st = stageDuel(sim, X, { shooterZ: 17.5, targetZ: 14, aimY: 1.2 });
  const w = give(st.a, 'db30k');
  const { shot: single } = fireDirect(sim, st.a, w);
  const singleHits = single.hits.length, singleDmg = 1e6 - st.b.hp;
  ok(singleHits > 0 && singleHits <= 10, `db30k primary fires one barrel (${singleHits} pellets hit)`);
  // Reset target and fire alt.
  st.b.hp = 1e6; st.b.vx = st.b.vy = st.b.vz = 0; st.b.onGround = true;
  stageDuel(sim, X, { shooterZ: 17.5, targetZ: 14, aimY: 1.2 });
  st.a.weapon = 'db30k'; st.a.ammo = 2; st.a.nextFireAt = 0; st.a.lastShotAt = -99; st.a.altReadyAt = 0;
  sim.events.length = 0;
  sim.tryAltFire(st.a, w);
  const evs = sim.drainEvents();
  const shot = evs.find((e) => e.type === 'shot');
  ok(st.a.ammo === 0 && shot.alt === true, 'db30k alt-fire spends both rounds');
  ok(shot.hits.length > singleHits, `db30k alt-fire fires both barrels (${shot.hits.length} pellets vs ${singleHits})`);
  ok(1e6 - st.b.hp > singleDmg, 'db30k both barrels deal more damage');
  ok(shot.hits.some((h) => h.knock) && st.b.alive && Math.hypot(st.b.vx, st.b.vz) > 8, `db30k surviving target gets huge knockback (${Math.hypot(st.b.vx, st.b.vz).toFixed(1)} m/s)`);
  // An instakill target dies and needs no knockback.
  const sim2 = newSim(); const X2 = clearLane(sim2);
  const s2 = stageDuel(sim2, X2, { shooterZ: 17.5, targetZ: 14, aimY: 1.2, bHp: 5 });
  const w2 = give(s2.a, 'db30k');
  sim2.events.length = 0;
  sim2.tryAltFire(s2.a, w2);
  const evs2 = sim2.drainEvents();
  ok(!s2.b.alive && evs2.some((e) => e.type === 'kill'), 'db30k alt-fire can instantly kill');
}

// ------------------------------------------------------------------ 18. AA-14 Sledge: point-blank knockback slam
function testAA14Slam() {
  const sim = newSim(); const X = clearLane(sim);
  let st = stageDuel(sim, X, { shooterZ: 20, targetZ: 22.2 });
  const w = give(st.a, 'aa14');
  sim.events.length = 0;
  sim.tryAltFire(st.a, w);
  let evs = sim.drainEvents();
  ok(evs.some((e) => e.type === 'slam' && e.hits.length === 0) && st.b.hp === 1e6, 'aa14 slam does not hit enemies behind the muzzle');
  // Now put the target in front, close.
  st = stageDuel(sim, X, { shooterZ: 20, targetZ: 18.2 });
  st.a.weapon = 'aa14'; st.a.ammo = 8; st.a.altReadyAt = 0;
  sim.events.length = 0;
  sim.tryAltFire(st.a, w);
  evs = sim.drainEvents();
  const slam = evs.find((e) => e.type === 'slam');
  ok(!!slam && slam.hits.length === 1 && slam.hits[0].id === 'b', 'aa14 slam hits a target at point-blank range');
  ok(st.a.ammo === 6, `aa14 slam costs 2 shells (ammo ${st.a.ammo})`);
  ok(1e6 - st.b.hp > 20 && 1e6 - st.b.hp < 70, `aa14 slam deals solid close-range damage (${(1e6 - st.b.hp).toFixed(1)})`);
  ok(st.b.vz < -8 && st.b.vy > 3 && st.b.onGround === false, `aa14 slam knocks the target back hard (vz ${st.b.vz.toFixed(1)}, vy ${st.b.vy.toFixed(1)})`);
  // Cooldown blocks a second immediate slam.
  sim.events.length = 0;
  sim.tryAltFire(st.a, w);
  ok(!sim.drainEvents().some((e) => e.type === 'slam') && st.a.ammo === 6, 'aa14 slam respects its cooldown');
  // Out of range target is not hit.
  const sim2 = newSim(); const X2 = clearLane(sim2);
  const s2 = stageDuel(sim2, X2, { shooterZ: 20, targetZ: 14 });
  const w2 = give(s2.a, 'aa14');
  sim2.events.length = 0;
  sim2.tryAltFire(s2.a, w2);
  ok(s2.b.hp === 1e6, 'aa14 slam has short range');
}

// ------------------------------------------------------------------ 19. G36K Stinger: fastest reload and swap
function testG36K() {
  const g = getWeapon('g36k');
  const minReload = Math.min(...WEAPONS.map((w) => w.reload));
  const swappers = WEAPONS.filter((w) => w.swap !== undefined);
  ok(g.reload === minReload, `g36k has the fastest reload (${g.reload}s)`);
  ok(g.swap !== undefined && g.swap === Math.min(...swappers.map((w) => w.swap)) && g.swap < 0.3, `g36k has the quickest swap (${g.swap}s vs default 0.3s)`);
  ok(g.swapOut !== undefined && g.swapOut === Math.min(...WEAPONS.map((w) => w.swapOut ?? 0.45)), `g36k swaps away fastest too (${g.swapOut}s vs default 0.45s)`);
  // Pick up the real g36k pedestal on Dustbowl and check the swap delay.
  const sim = newSim(); disable(sim, 'b');
  const a = sim.players.get('a');
  const pk = sim.pickups.find((p) => p.gun === 'g36k');
  a.x = pk.x; a.z = pk.z + 0.5; a.y = pk.y; a.weapon = DEFAULT_WEAPON; a.useCooldown = 0; a._prevUse = false;
  sim.setInput('a', { yaw: 0, pitch: 0 });
  sim.events.length = 0;
  sim.step(1 / 30);
  const evs = sim.drainEvents();
  ok(a.weapon === 'g36k' && evs.some((e) => e.type === 'pickup' && e.w === 'g36k'), 'g36k pedestal pickup works');
  ok(a.nextFireAt - sim.now <= 0.11, `g36k is ready to fire almost instantly after pickup (${(a.nextFireAt - sim.now).toFixed(2)}s)`);
  // Swapping off the g36k clears the swap cooldown quickly: useCooldown should be 0.16 (not 0.45).
  const pk2 = sim.pickups.find((p) => p.gun === 'm716' && p.active);
  a.x = pk2.x; a.z = pk2.z + 0.5; a.y = pk2.y; a.useCooldown = 0; a._prevUse = false; a.nextFireAt = 0;
  sim.setInput('a', { yaw: 0, pitch: 0, use: true });
  sim.step(1 / 30);
  const evs2 = sim.drainEvents();
  ok(a.weapon === 'm716' && evs2.some((e) => e.type === 'pickup' && e.w === 'm716'), 'swapping from g36k to another pickup works');
  ok(near(a.useCooldown, g.swapOut, 0.07), `g36k holder swaps away in ${g.swapOut}s (useCooldown ${a.useCooldown.toFixed(2)})`);
}

// ------------------------------------------------------------------ 20. aim origin: shared by server shots and both cameras
function testAimOrigin() {
  const hip = aimOffsets(0), ads = aimOffsets(1);
  ok(near(hip.sh, 0.72, 1e-6) && near(hip.up, 0.32, 1e-6), 'aim offset starts at the hip shoulder values');
  ok(near(ads.sh, 0.55, 1e-6) && near(ads.up, 0.24, 1e-6), 'aim offset reaches the ADS values');
  const map = getMap(0);
  const o = aimOriginAt(map, 0, 0, 0, 0, 0, 0);
  ok(near(o[0], 0.72, 1e-6) && near(o[1], PLAYER.eye + 0.32, 1e-6) && near(o[2], 0, 1e-6), 'aim origin at rest sits over the right shoulder');
  // Dustbowl: a player at (6.85,-1.1) beside the HQ east wall has the shoulder point (x 7.57) inside the wall.
  const inside = map.boxes.some((b) => 7.57 > b.minX && 7.57 < b.maxX && PLAYER.eye + 0.32 > b.minY && PLAYER.eye + 0.32 < b.maxY && -1.1 > b.minZ && -1.1 < b.maxZ);
  const w = aimOriginAt(map, 6.85, 0, -1.1, 0, 0, 0);
  ok(inside && near(w[0], 6.85 + 0.26, 1e-6), `aim origin pulls in to the body when the shoulder is inside cover (x ${w[0].toFixed(2)})`);
  // ADS shoulder offset eases on the server instead of snapping.
  const sim = newSim({ players: [{ id: 'a', name: 'A', cos: {} }], botCount: 0 });
  const a = sim.players.get('a');
  a.x = -30; a.z = 14; a.y = 0; a.vx = a.vz = 0; a.yaw = 0; a.pitch = 0;
  sim.setInput('a', { yaw: 0, pitch: 0, ads: false }); sim.step(1 / 30);
  const x0 = sim.aimOrigin(a)[0] - a.x;
  sim.setInput('a', { yaw: 0, pitch: 0, ads: true }); sim.step(1 / 30);
  const x1 = sim.aimOrigin(a)[0] - a.x;
  for (let i = 0; i < 60; i++) sim.step(1 / 30);
  const x2 = sim.aimOrigin(a)[0] - a.x;
  ok(near(x0, 0.72, 1e-6), `hip aim origin offset is 0.72 (${x0.toFixed(3)})`);
  ok(x1 < x0 - 0.02 && x1 > 0.56, `ADS shoulder offset eases instead of snapping (${x0.toFixed(3)} -> ${x1.toFixed(3)})`);
  ok(near(x2, 0.55, 0.01), `ADS shoulder offset settles at 0.55 (${x2.toFixed(3)})`);
}

// ------------------------------------------------------------------ run all
runMatch();
testRocketJump();
testCatalogue();
await testWeapons();
testSpreadRules();
testThinPierce();
testM4A6Burst();
testMGL6Split();
testM79Bounces();
testAT7Seekers();
testAm9Curve();
testFalcon();
testSvdMark();
testTrapperRefill();
testM60NearMiss();
testKr11Dash();
testDB30k();
testAA14Slam();
testG36K();
testAimOrigin();
if (failures) { console.log(`\nSIM TESTS FAILED: ${failures} failure(s)`); process.exit(1); }
console.log('\nSIM TESTS PASSED');
