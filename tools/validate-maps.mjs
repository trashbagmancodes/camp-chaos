import { getMap, MAP_INFO } from '../shared/maps.js';
import { rayBox } from '../shared/sim.js';
import { MAP_WEAPONS } from '../shared/weapons.js';

let failures = 0;
for (let i = 0; i < MAP_INFO.length; i++) {
  const m = getMap(i);
  console.log(`\nMAP ${i}: ${m.name} — blocks ${m.blocks.length}, pickups ${m.pickups.length}, pads ${m.jumpPads.length}, spawns ${m.spawnPoints.length}, nav ${m.navPoints.length}`);
  const guns = m.pickups.map((p) => p.gun);
  const missing = MAP_WEAPONS.filter((w) => !guns.includes(w.id)).map((w) => w.id);
  const dup = guns.filter((g, j) => guns.indexOf(g) !== j);
  if (missing.length || dup.length || guns.length !== 20) { console.log('  GUN LIST PROBLEM', { missing, dup, count: guns.length }); failures++; }

  const solidAt = (x, z, y, height = 1.8, r = 0.42) => {
    if (Math.abs(x) > 49 || Math.abs(z) > 49) return 'out-of-bounds';
    for (const b of m.boxes) {
      if (x + r > b.minX && x - r < b.maxX && z + r > b.minZ && z - r < b.maxZ && b.maxY > y + 0.3 && b.minY < y + height) {
        return `${b.kind}@(${b.x.toFixed(1)},${b.z.toFixed(1)}) y${b.minY.toFixed(1)}-${b.maxY.toFixed(1)}`;
      }
    }
    return null;
  };

  for (const p of m.pickups) {
    const issue = solidAt(p.x, p.z, p.y);
    let support = 0;
    for (const b of m.boxes) if (p.x > b.minX && p.x < b.maxX && p.z > b.minZ && p.z < b.maxZ && b.maxY <= p.y + 0.05) support = Math.max(support, b.maxY);
    if (issue) { console.log(`  PICKUP INSIDE SOLID: ${p.gun} (${p.x}, ${p.z}, y=${p.y}) -> ${issue}`); failures++; }
    if (Math.abs(support - p.y) > 0.08) { console.log(`  PICKUP FLOAT: ${p.gun} (${p.x}, ${p.z}, y=${p.y}) support=${support}`); failures++; }
  }
  for (const [j, s] of m.spawnPoints.entries()) {
    const issue = solidAt(s.x, s.z, s.y, 1.8, 0.5);
    if (issue) { console.log(`  SPAWN ISSUE #${j} (${s.x}, ${s.z}) -> ${issue}`); failures++; }
    // Spawns face the map centre (see sim.spawnEntity); no wall should sit right in the player's face.
    const yaw = (Math.abs(s.x) + Math.abs(s.z) > 1) ? Math.atan2(s.x, s.z) : (s.yaw || 0);
    const dx = -Math.sin(yaw), dz = -Math.cos(yaw), oy = s.y + 1.58;
    let front = 6;
    for (const b of m.boxes) {
      if (b.maxY <= s.y + 0.3 || b.minY >= s.y + 1.8) continue;
      const t = rayBox(s.x, oy, s.z, dx, 0, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, front);
      if (t !== null && t < front) front = t;
    }
    if (front < 2.0) { console.log(`  SPAWN VIEW BLOCKED #${j} (${s.x}, ${s.z}) wall ${front.toFixed(2)}m ahead`); failures++; }
  }
  for (const [j, n] of m.navPoints.entries()) {
    const issue = solidAt(n.x, n.z, 0, 1.8, 0.65);
    if (issue) { console.log(`  NAV ISSUE #${j} (${n.x}, ${n.z}) -> ${issue}`); failures++; }
  }
  for (const [j, p] of m.jumpPads.entries()) {
    const issue = solidAt(p.x, p.z, p.y, 1.7, 0.6);
    if (issue) { console.log(`  PAD ISSUE #${j} (${p.x}, ${p.z}) -> ${issue}`); failures++; }
    let x = p.x, y = p.y + 0.05, z = p.z, vx = p.vx, vy = p.vy, vz = p.vz, t = 0;
    let landed = null, insideSolid = null, minClear = 99;
    for (let k = 0; k < 600 && !landed; k++) {
      const dt = 0.01;
      const px = x, py = y, pz = z;
      t += dt; vy -= 26 * dt; x += vx * dt; z += vz * dt; y += vy * dt;
      // landing on box tops / ground
      if (vy <= 0) {
        let top = 0;
        for (const b of m.boxes) {
          if (x > b.minX - 0.3 && x < b.maxX + 0.3 && z > b.minZ - 0.3 && z < b.maxZ + 0.3 && py >= b.maxY - 0.05 && y <= b.maxY && b.maxY >= top) top = b.maxY;
        }
        if (y <= top) { landed = { x, z, y: top, t }; break; }
      }
      // crashing into a solid side while airborne
      for (const b of m.boxes) {
        if (x + 0.35 > b.minX && x - 0.35 < b.maxX && z + 0.35 > b.minZ && z - 0.35 < b.maxZ && y + 0.2 < b.maxY && y + 1.7 > b.minY) {
          if (!insideSolid) insideSolid = { x: +x.toFixed(1), y: +y.toFixed(2), z: +z.toFixed(1), box: `${b.kind}@${b.x.toFixed(1)},${b.z.toFixed(1)} top${b.maxY.toFixed(1)}` };
        }
      }
    }
    const near = m.pickups.map((q) => ({ gun: q.gun, d: Math.hypot(q.x - (landed ? landed.x : x), q.z - (landed ? landed.z : z)) })).sort((a, b) => a.d - b.d)[0];
    console.log(`  PAD #${j} (${p.x}, ${p.z}) -> land ${landed ? `(${landed.x.toFixed(1)}, ${landed.z.toFixed(1)}) y=${landed.y.toFixed(2)} t=${landed.t.toFixed(2)}` : 'NONE'} nearest pickup ${near.gun} d=${near.d.toFixed(1)}${insideSolid ? `  COLLIDE: ${JSON.stringify(insideSolid)}` : ''}`);
    if (insideSolid) failures++;
  }
}
console.log(`\nValidation finished. Failures: ${failures}`);
process.exit(failures ? 1 : 0);
