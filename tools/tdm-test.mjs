// TDM 4v4 simulation checks: bot fill, friendly fire off, team scoring, team win, match completion.
import { GameSim, TDM_TEAM_SIZE, PLAYER } from '../shared/sim.js';
import { getWeapon } from '../shared/weapons.js';

let failures = 0;
function ok(cond, msg) {
  if (cond) console.log('PASS', msg);
  else { console.log('FAIL', msg); failures++; }
}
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

// 1. 4v4 fill
{
  const sim = new GameSim({ mapId: 0, mode: 'tdm', players: [{ id: 'a', name: 'A', cos: {}, team: 0 }], targetKills: 3, duration: 120, startsIn: 0.01 });
  const all = [...sim.players.values()];
  const t0 = all.filter((e) => e.team === 0), t1 = all.filter((e) => e.team === 1);
  ok(all.length === 8 && t0.length === 4 && t1.length === 4, `TDM fills both teams to 4v4 with bots (${t0.length}v${t1.length})`);
  ok(t0.filter((e) => e.isBot).length === 3 && t1.filter((e) => e.isBot).length === 4, 'bots fill open seats (3 on ALPHA, 4 on BRAVO)');
  ok(TDM_TEAM_SIZE === 4, 'team size constant is 4');
  const snap = sim.snapshot();
  ok(snap.md === 'tdm' && Array.isArray(snap.ts) && snap.ts.length === 2, 'snapshot carries the mode and team scores');
  ok(snap.p.length === 8 && snap.p.every((p) => p.tm === 0 || p.tm === 1), 'snapshot players carry their team');
  ok(sim.isEnemy(sim.players.get('a'), t0.find((e) => e.isBot)) === false && sim.isEnemy(sim.players.get('a'), t1[0]) === true, 'isEnemy separates teammates from enemies');
  ok(sim.results().every((r) => r.team === 0 || r.team === 1), 'results carry team numbers');
}

// 2. friendly fire off
{
  const sim = new GameSim({ mapId: 0, mode: 'tdm', players: [{ id: 'a', name: 'A', cos: {}, team: 0 }, { id: 'mate', name: 'Mate', cos: {}, team: 0 }, { id: 'foe', name: 'Foe', cos: {}, team: 1 }], targetKills: 5, duration: 120, startsIn: 0.01 });
  sim.step(0.02); sim.step(0.02);
  const a = sim.players.get('a'), mate = sim.players.get('mate'), foe = sim.players.get('foe');
  const X = clearLane(sim);
  const place = (e, z) => { e.alive = true; e.hp = 100; e.x = X; e.z = z; e.y = 0; e.vx = e.vy = e.vz = 0; e.onGround = true; e.protectedUntil = 0; e.markedUntil = 0; e.slowUntil = 0; };
  place(a, 20); a.x = X - 0.72; a.yaw = 0; a.pitch = Math.atan2(1.1 - (a.y + PLAYER.eye + 0.32), 6); a.input.yaw = 0; a.input.pitch = a.pitch;
  place(mate, 14); foe.alive = false; foe.respawnAt = sim.now + 1e9;
  const w = getWeapon('m716');
  a.weapon = 'm716'; a.ammo = 30; a.reserve = 90; a.reloadUntil = 0; a.nextFireAt = 0; a.lastShotAt = -99; a.magShots = 0;
  sim.events.length = 0; sim.fireOne(a, w);
  let shot = sim.drainEvents().find((e) => e.type === 'shot');
  ok(shot.hits.length === 0 && mate.hp === 100, 'hitscan shots pass through teammates without damage');
  // Enemy in the same spot takes the hit.
  mate.alive = false; mate.respawnAt = sim.now + 1e9;
  place(foe, 14);
  a.magShots = 0; sim.events.length = 0; sim.fireOne(a, w);
  shot = sim.drainEvents().find((e) => e.type === 'shot');
  ok(shot.hits.some((h) => h.id === 'foe') && foe.hp < 100, `the same shot hurts an enemy (foe hp ${foe.hp.toFixed(0)})`);
  // Direct damage, explosions and knockback all skip teammates.
  place(mate, 14); place(foe, 14.5);
  ok(sim.applyDamage(mate, 50, a, 'm716', false, 'bullet').dmg === 0 && mate.hp === 100, 'applyDamage blocks teammate damage');
  const mateHp = mate.hp, foeHp = foe.hp;
  sim.events.length = 0;
  sim.explode({ x: X, y: 0.4, z: 14.2, w: 'rpg9', owner: 'a', rad: 4, dmg: 80 }, getWeapon('rpg9'));
  ok(mate.hp === mateHp && foe.hp < foeHp, 'explosions hurt enemies but not teammates');
  ok(mate.vx === 0 && mate.vz === 0 && mate.vy === 0, 'teammates are not knocked around by friendly explosions');
  // Self damage still works (rocket jumps).
  const selfHp = a.hp;
  sim.explode({ x: X - 0.72, y: 0.4, z: 20, w: 'rpg9', owner: 'a', rad: 4, dmg: 80 }, getWeapon('rpg9'));
  ok(a.hp < selfHp, 'self blast damage still applies to the shooter');
}

// 3. team scoring and win condition
{
  const sim = new GameSim({ mapId: 0, mode: 'tdm', teamSize: 1, players: [{ id: 'a', name: 'A', cos: {}, team: 0 }, { id: 'foe', name: 'Foe', cos: {}, team: 1 }], targetKills: 2, duration: 120, startsIn: 0.01 });
  sim.step(0.02);
  const a = sim.players.get('a'), foe = sim.players.get('foe');
  a.protectedUntil = 0; foe.protectedUntil = 0;
  a.x = 0; a.z = 14; foe.x = 0; foe.z = 18;
  sim.applyDamage(foe, 999, a, 'm716', false, 'bullet');
  ok(!foe.alive && sim.teamKills[0] === 1 && sim.teamKills[1] === 0 && a.kills === 1, 'an enemy kill adds one team kill');
  foe.alive = true; foe.hp = 10; foe.protectedUntil = 0;
  sim.events.length = 0;
  sim.applyDamage(foe, 999, a, 'm716', false, 'bullet');
  ok(sim.endAt !== null && sim.endReason === 'kills' && sim.winnerTeam === 0, 'reaching the team kill target flags the winning team');
  for (let i = 0; i < 80 && !sim.ended; i++) sim.step(1 / 30);
  const end = sim.drainEvents().find((e) => e.type === 'end');
  ok(sim.ended && !!end && end.winnerTeam === 0 && end.winnerId === 'a', 'end event names the winning team and top player');
  ok(end && end.teamScores && end.teamScores[0] === 2 && end.teamScores[1] === 0, 'end event carries both team scores');
  ok(end && end.results.filter((r) => r.winner).length === 1 && end.results.find((r) => r.id === 'a').winner === true && end.results.find((r) => r.id === 'foe').winner === false, 'only winning-team players are marked as winners');
}

// 4. time expiry picks the team with more kills
{
  const sim = new GameSim({ mapId: 0, mode: 'tdm', teamSize: 1, players: [{ id: 'a', name: 'A', cos: {}, team: 0 }, { id: 'b', name: 'B', cos: {}, team: 1 }], targetKills: 30, duration: 0.5, startsIn: 0.01 });
  sim.step(0.02);
  sim.teamKills[1] = 3;
  for (let i = 0; i < 160 && !sim.ended; i++) sim.step(1 / 30);
  const end = sim.drainEvents().find((e) => e.type === 'end');
  ok(sim.ended && end && end.reason === 'time' && end.winnerTeam === 1, 'clock expiry gives the win to the team with more kills');
  ok(end && end.results.find((r) => r.id === 'b').winner === true && end.results.find((r) => r.id === 'a').winner === false, 'winning team players get the winner flag on time expiry');
}

// 5. full bot TDM match completes
{
  const sim = new GameSim({ mapId: 0, mode: 'tdm', players: [{ id: 'human', name: 'Human', cos: {}, team: 0 }], targetKills: 5, duration: 90, startsIn: 0.1 });
  let steps = 0;
  while (!sim.ended && steps < 30 * 95) { sim.step(1 / 30); steps++; }
  ok(sim.ended, `a 4v4 TDM bot match reaches an ending (${(steps / 30).toFixed(1)}s sim time)`);
  const endRes = sim.results();
  ok(endRes.length === 8 && endRes.some((r) => r.team === 0) && endRes.some((r) => r.team === 1), 'finished TDM match still has two teams of four');
  ok(sim.teamKills[0] + sim.teamKills[1] > 0, `bots fought each other for team kills (${sim.teamKills[0]}-${sim.teamKills[1]})`);
}

if (failures) { console.log(`\nTDM TESTS FAILED: ${failures} failure(s)`); process.exit(1); }
console.log('\nTDM TESTS PASSED');
