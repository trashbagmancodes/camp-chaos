// Theme-specific set dressing: dunes, mountains, pines, city skyline, neon trim, rain and snow.
import * as THREE from 'three';
import { mk, box, cylY, ball, GEO } from './model_utils.js';
import { radialTexture, helipadTexture, windowTexture } from './textures.js';

function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function flatMat(color, rough = 0.95, metal = 0.02) {
  return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, flatShading: true });
}
function decal(root, tex, w, d, x, z, y = 0.008, color = 0xffffff, opacity = 1) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; root.add(m);
  return m;
}
function flatPatch(root, w, d, x, z, color, opacity = 0.35, y = 0.004, rot = 0) {
  const m = new THREE.Mesh(GEO.plane(1, 1), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.scale.set(w, d, 1); m.position.set(x, y, z); root.add(m);
  return m;
}
function outsidePoint(rand, minOff, maxHalf) {
  for (let i = 0; i < 200; i++) {
    const x = (rand() * 2 - 1) * maxHalf, z = (rand() * 2 - 1) * maxHalf;
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (edge > 49 + minOff && edge < maxHalf - 4) return { x, z, edge };
  }
  return { x: 64, z: 64, edge: 64 };
}

// ----------------------------------------------------------------------------- particles
function snowParticles(root, env) {
  const COUNT = 1100;
  const rand = rng(4242);
  const pos = new Float32Array(COUNT * 3);
  const meta = [];
  for (let i = 0; i < COUNT; i++) {
    const x = (rand() - 0.5) * 44, y = 2 + rand() * 24, z = (rand() - 0.5) * 44;
    pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    meta.push({ speed: 1.2 + rand() * 1.8, sway: 0.4 + rand() * 0.9, phase: rand() * 6.28 });
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.PointsMaterial({ size: 0.17, map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), transparent: true, opacity: 0.85, depthWrite: false, color: 0xffffff, sizeAttenuation: true });
  const points = new THREE.Points(geo, mat); points.frustumCulled = false; root.add(points);
  env.updaters.push((dt, time, camera) => {
    const cx = camera ? camera.position.x : 0, cy = camera ? camera.position.y : 5, cz = camera ? camera.position.z : 0;
    for (let i = 0; i < COUNT; i++) {
      const m = meta[i];
      let x = pos[i * 3] + Math.sin(time * m.sway + m.phase) * dt * 0.8 - dt * 0.5;
      let y = pos[i * 3 + 1] - m.speed * dt;
      let z = pos[i * 3 + 2] + Math.cos(time * m.sway * 0.7 + m.phase) * dt * 0.4;
      if (y < cy - 8) { y += 26; x = cx + (Math.random() - 0.5) * 44; z = cz + (Math.random() - 0.5) * 44; }
      if (x < cx - 23) x += 46; else if (x > cx + 23) x -= 46;
      if (z < cz - 23) z += 46; else if (z > cz + 23) z -= 46;
      pos[i * 3] = x; pos[i * 3 + 1] = y; pos[i * 3 + 2] = z;
    }
    geo.attributes.position.needsUpdate = true;
  });
}

function rainParticles(root, env) {
  const COUNT = 700;
  const rand = rng(9191);
  const pos = new Float32Array(COUNT * 6);
  const drops = [];
  for (let i = 0; i < COUNT; i++) {
    const d = { x: (rand() - 0.5) * 40, y: rand() * 22, z: (rand() - 0.5) * 40, len: 0.45 + rand() * 0.45, speed: 24 + rand() * 10 };
    drops.push(d);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const mat = new THREE.LineBasicMaterial({ color: 0xa9c8ff, transparent: true, opacity: 0.34, depthWrite: false, blending: THREE.AdditiveBlending });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; root.add(lines);
  env.updaters.push((dt, time, camera) => {
    const cx = camera ? camera.position.x : 0, cy = camera ? camera.position.y : 4, cz = camera ? camera.position.z : 0;
    for (let i = 0; i < COUNT; i++) {
      const d = drops[i];
      d.x -= 2.8 * dt; d.y -= d.speed * dt; d.z += 1.2 * dt;
      if (d.y < cy - 7) { d.y += 24; d.x = cx + (Math.random() - 0.5) * 40; d.z = cz + (Math.random() - 0.5) * 40; }
      if (d.x < cx - 21) d.x += 42; else if (d.x > cx + 21) d.x -= 42;
      if (d.z < cz - 21) d.z += 42; else if (d.z > cz + 21) d.z -= 42;
      pos[i * 6] = d.x; pos[i * 6 + 1] = d.y; pos[i * 6 + 2] = d.z;
      pos[i * 6 + 3] = d.x - 0.05; pos[i * 6 + 4] = d.y + d.len; pos[i * 6 + 5] = d.z - 0.02;
    }
    geo.attributes.position.needsUpdate = true;
  });
}

function dustMotes(root, env) {
  const COUNT = 260;
  const rand = rng(1919);
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) { pos[i * 3] = (rand() - 0.5) * 110; pos[i * 3 + 1] = 0.4 + rand() * 9; pos[i * 3 + 2] = (rand() - 0.5) * 110; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.24, map: radialTexture('rgba(255,224,170,1)', 'rgba(255,200,130,0)'), transparent: true, opacity: 0.36, depthWrite: false, blending: THREE.AdditiveBlending }));
  root.add(points);
  env.updaters.push((dt, time) => { points.position.x = Math.sin(time * 0.12) * 2.2; points.position.z = Math.cos(time * 0.09) * 1.6; points.position.y = Math.sin(time * 0.3) * 0.25; });
}

// ----------------------------------------------------------------------------- DESERT
function decorateDesert(ctx) {
  const { root, env, map } = ctx;
  const rand = rng(1337);
  // sand patches and roads
  flatPatch(root, 7.5, 38, 0, 27, 0xa57c4e, 0.34, 0.005);
  flatPatch(root, 0.5, 36, -1.1, 28, 0x7f5d3c, 0.35, 0.006);
  flatPatch(root, 0.5, 36, 1.1, 28, 0x7f5d3c, 0.35, 0.006);
  flatPatch(root, 30, 6, 27, -23, 0xa57c4e, 0.28, 0.005, 0.1);
  flatPatch(root, 20, 4, -28, -6, 0x9c7548, 0.25, 0.005, 0.6);
  decal(root, helipadTexture('H'), 11, 11, 24, -24, 0.012, 0xfff0d0, 0.82);
  for (let i = 0; i < 14; i++) {
    const p = outsidePoint(rand, 1.5, 120);
    flatPatch(root, 8 + rand() * 16, 5 + rand() * 9, p.x, p.z, i % 2 ? 0xb88a55 : 0xd2a973, 0.3, 0.003, rand() * 3);
  }
  // dunes (flattened low-poly ellipsoids)
  const duneMats = [flatMat(0xc59a62), flatMat(0xd0a770), flatMat(0xb48753)];
  for (let i = 0; i < 20; i++) {
    const p = outsidePoint(rand, 12, 175);
    const dune = new THREE.Mesh(GEO.sphere(10), duneMats[i % 3]);
    dune.scale.set(14 + rand() * 18, 2.2 + rand() * 3.5, 9 + rand() * 14);
    dune.position.set(p.x, 0.3 + rand() * 1.2, p.z); dune.rotation.y = rand() * 3; root.add(dune);
  }
  // mesas and rocks
  const rockMats = [flatMat(0xa7754c), flatMat(0x8c5d3d), flatMat(0xb8875b)];
  for (let i = 0; i < 14; i++) {
    const p = outsidePoint(rand, 24, 185);
    const r = 7 + rand() * 12, h = 10 + rand() * 22;
    const mesa = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r, h, 6 + Math.floor(rand() * 3)), rockMats[i % 3]);
    mesa.position.set(p.x, h / 2 - 1, p.z); mesa.rotation.y = rand() * 3; root.add(mesa);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.56, 2.4, 6), rockMats[(i + 1) % 3]);
    cap.position.set(p.x, h + 0.2, p.z); cap.rotation.y = mesa.rotation.y; root.add(cap);
  }
  for (let i = 0; i < 34; i++) {
    const p = outsidePoint(rand, 2, 75);
    const s = 0.6 + rand() * 1.9;
    const rk = new THREE.Mesh(GEO.sphere(6), rockMats[i % 3]);
    rk.scale.set(s, s * (0.5 + rand() * 0.5), s * (0.8 + rand() * 0.4)); rk.position.set(p.x, s * 0.22, p.z); rk.rotation.set(rand(), rand() * 3, rand()); root.add(rk);
  }
  // cacti
  const cactusMat = flatMat(0x4c6b3a, 0.9, 0.0);
  const cactusDark = flatMat(0x3c5730, 0.9, 0.0);
  for (let i = 0; i < 26; i++) {
    const p = outsidePoint(rand, 3.5, 72);
    const g = new THREE.Group();
    const h = 2.2 + rand() * 2.4;
    cylY(g, 0.24, 0.3, h, cactusMat, 0, h / 2, 0, { seg: 8 });
    ball(g, 0.24, cactusMat, 0, h, 0, 1, 0.6, 1, 8);
    const arms = 1 + Math.floor(rand() * 2);
    for (let a = 0; a < arms; a++) {
      const side = a === 0 ? 1 : -1, ay = h * (0.42 + rand() * 0.2), al = 0.7 + rand() * 0.6;
      cylY(g, 0.15, 0.17, 0.65, cactusDark, side * 0.48, ay, 0, { rz: Math.PI / 2, seg: 7 });
      cylY(g, 0.15, 0.15, al, cactusMat, side * 0.78, ay + al / 2, 0, { seg: 7 });
    }
    g.position.set(p.x, 0, p.z); root.add(g);
  }
  // dry shrubs
  const shrubGeo = new THREE.IcosahedronGeometry(0.55, 0);
  const shrubMat = flatMat(0x8a7a4a, 1, 0.0);
  const shrubs = new THREE.InstancedMesh(shrubGeo, shrubMat, 70);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 70; i++) {
    const p = outsidePoint(rand, 1, 85);
    dummy.position.set(p.x, 0.3, p.z); dummy.scale.setScalar(0.5 + rand() * 0.9); dummy.rotation.set(0, rand() * 3, 0); dummy.updateMatrix(); shrubs.setMatrixAt(i, dummy.matrix);
  }
  root.add(shrubs);
  dustMotes(root, env);
}

// ----------------------------------------------------------------------------- SNOW
function decorateSnow(ctx) {
  const { root, env, map } = ctx;
  const rand = rng(2025);
  // frozen pond + snowy patches
  const pond = new THREE.Mesh(new THREE.CircleGeometry(4.4, 32), new THREE.MeshStandardMaterial({ color: 0x9fd8ef, roughness: 0.1, metalness: 0.35, transparent: true, opacity: 0.88, emissive: 0x16405c, emissiveIntensity: 0.35 }));
  pond.rotation.x = -Math.PI / 2; pond.position.set(6, 0.018, 20); root.add(pond);
  const rim = new THREE.Mesh(GEO.torus(4.45, 0.09, 6, 40), new THREE.MeshStandardMaterial({ color: 0xf2f9ff, roughness: 0.85, metalness: 0.0 }));
  rim.rotation.x = Math.PI / 2; rim.position.set(6, 0.04, 20); root.add(rim);
  // cracks on the ice
  const crackMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
  for (let i = 0; i < 5; i++) {
    const a = rand() * 6.28, r1 = 0.4 + rand() * 1.2, r2 = 2.2 + rand() * 1.8;
    const pts = [new THREE.Vector3(6 + Math.cos(a) * r1, 0.03, 20 + Math.sin(a) * r1), new THREE.Vector3(6 + Math.cos(a + 0.3) * (r1 + r2) / 2, 0.03, 20 + Math.sin(a + 0.3) * (r1 + r2) / 2), new THREE.Vector3(6 + Math.cos(a - 0.15) * r2, 0.03, 20 + Math.sin(a - 0.15) * r2)];
    root.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), crackMat));
  }
  flatPatch(root, 7, 40, 0, 28, 0xb9cfe0, 0.35, 0.005);
  flatPatch(root, 0.45, 36, -1.1, 28, 0x8fa9be, 0.4, 0.006);
  flatPatch(root, 0.45, 36, 1.1, 28, 0x8fa9be, 0.4, 0.006);
  for (let i = 0; i < 18; i++) {
    const p = outsidePoint(rand, 1.5, 130);
    flatPatch(root, 9 + rand() * 18, 5 + rand() * 10, p.x, p.z, i % 2 ? 0xffffff : 0xbfd6e6, 0.3, 0.003, rand() * 3);
  }
  // perimeter snow drift mounds just outside the walls
  const driftMat = flatMat(0xf0f7fc, 0.92, 0);
  for (let i = 0; i < 26; i++) {
    const p = outsidePoint(rand, 2, 62);
    const drift = new THREE.Mesh(GEO.sphere(8), driftMat);
    drift.scale.set(5 + rand() * 6, 0.9 + rand() * 1.4, 7 + rand() * 8); drift.position.set(p.x, 0.2, p.z); drift.rotation.y = rand() * 3; root.add(drift);
  }
  // distant mountains
  const rockM = flatMat(0x6d8094, 0.95, 0.02);
  const snowM = flatMat(0xf2f9ff, 0.85, 0.0);
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2 + rand() * 0.2;
    const rad = 155 + rand() * 95;
    const x = Math.cos(a) * rad, z = Math.sin(a) * rad;
    const height = 58 + rand() * 70, radius = 30 + rand() * 26;
    const mountain = new THREE.Mesh(new THREE.ConeGeometry(radius, height, 6 + Math.floor(rand() * 3)), rockM);
    mountain.position.set(x, height / 2 - 2, z); mountain.rotation.y = rand() * 3; root.add(mountain);
    const capH = height * 0.44, capR = radius * 0.5;
    const cap = new THREE.Mesh(new THREE.ConeGeometry(capR, capH, 6), snowM);
    cap.position.set(x, height - capH / 2 - 2, z); cap.rotation.y = mountain.rotation.y; root.add(cap);
  }
  // instanced pines
  const treeCount = 95;
  const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, 2.2, 6);
  const trunkMat = flatMat(0x4d3728, 0.95, 0);
  const layerGeos = [new THREE.ConeGeometry(2.2, 2.9, 7), new THREE.ConeGeometry(1.7, 2.5, 7), new THREE.ConeGeometry(1.15, 2.1, 7)];
  const layerMats = [flatMat(0x23483b, 0.95, 0), flatMat(0x2c5746, 0.95, 0), flatMat(0xe7f3f9, 0.9, 0)];
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const layers = layerGeos.map((g, i) => new THREE.InstancedMesh(g, layerMats[i], treeCount));
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < treeCount && guard++ < 3000) {
    const p = outsidePoint(rand, 6.5, 128);
    // keep clear of cabins
    if ([[58, 30], [-58, -8], [58, -36]].some(([cx, cz]) => Math.hypot(p.x - cx, p.z - cz) < 11)) continue;
    const s = 0.75 + rand() * 0.8;
    dummy.position.set(p.x, 1.1 * s, p.z); dummy.scale.setScalar(s); dummy.rotation.set(0, rand() * 3, 0); dummy.updateMatrix(); trunks.setMatrixAt(placed, dummy.matrix);
    layers.forEach((layer, i) => {
      const y = [2.9, 4.5, 5.9][i] * s;
      dummy.position.set(p.x, y, p.z); dummy.scale.setScalar(s * (0.9 + rand() * 0.2)); dummy.updateMatrix(); layer.setMatrixAt(placed, dummy.matrix);
    });
    placed++;
  }
  trunks.count = placed; layers.forEach((l) => { l.count = placed; l.castShadow = false; });
  root.add(trunks); layers.forEach((l) => root.add(l));
  // little snow rocks
  for (let i = 0; i < 20; i++) {
    const p = outsidePoint(rand, 2.5, 70);
    const rk = new THREE.Mesh(GEO.sphere(6), i % 2 ? flatMat(0x95a9ba) : flatMat(0xe9f3fa));
    rk.scale.set(1 + rand() * 1.4, 0.6 + rand() * 0.6, 1 + rand() * 1.2); rk.position.set(p.x, 0.3, p.z); rk.rotation.y = rand() * 3; root.add(rk);
  }
  snowParticles(root, env);
}

// ----------------------------------------------------------------------------- NEON
function decorateNeon(ctx) {
  const { root, env, map } = ctx;
  const rand = rng(8088);
  const B = map.bounds;

  // neon tubes on perimeter walls
  const tubeMats = [new THREE.MeshBasicMaterial({ color: 0x4de8ff }), new THREE.MeshBasicMaterial({ color: 0xff4fd8 }), new THREE.MeshBasicMaterial({ color: 0xffb347 })];
  for (const b of map.blocks) {
    if (b.kind !== 'perimeter' || b.mat !== 'darkwall') continue;
    const alongX = b.w > b.d;
    const inward = alongX ? (b.z < 0 ? 1 : -1) : (b.x < 0 ? 1 : -1);
    const face = alongX ? b.z + inward * (b.d / 2 + 0.05) : b.x + inward * (b.w / 2 + 0.05);
    // top tube
    const topTube = new THREE.Mesh(GEO.box(), tubeMats[alongX ? 0 : 1]);
    if (alongX) { topTube.scale.set(b.w - 6, 0.1, 0.1); topTube.position.set(b.x, b.h - 0.35, face); }
    else { topTube.scale.set(0.1, 0.1, b.d - 6); topTube.position.set(face, b.h - 0.35, b.z); }
    root.add(topTube);
    // vertical tubes
    const len = alongX ? b.w : b.d, center = alongX ? b.x : b.z;
    for (let off = -len / 2 + 5; off <= len / 2 - 5; off += 8.5) {
      const mat = tubeMats[(Math.round(off / 8.5) + (alongX ? 0 : 1) + 6) % 3];
      const tube = new THREE.Mesh(GEO.box(), mat);
      if (alongX) { tube.scale.set(0.1, 2.1, 0.1); tube.position.set(center + off, 1.35, face); }
      else { tube.scale.set(0.1, 2.1, 0.1); tube.position.set(face, 1.55, center + off); }
      root.add(tube);
    }
  }

  // coloured light pools on the wet ground + puddles
  for (const p of map.props) {
    if (p.type !== 'light') continue;
    const pool = new THREE.Mesh(GEO.plane(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: p.color, transparent: true, opacity: 0.26, blending: THREE.AdditiveBlending, depthWrite: false }));
    const s = Math.min(22, (p.distance || 24) * 0.8);
    pool.rotation.x = -Math.PI / 2; pool.scale.set(s, s, 1); pool.position.set(p.x, 0.02, p.z); pool.renderOrder = 2; root.add(pool);
  }
  const puddleMat = new THREE.MeshStandardMaterial({ color: 0x0d1730, roughness: 0.04, metalness: 0.9, transparent: true, opacity: 0.62 });
  for (const [x, z, w, d, rot] of [[0, 11, 3.8, 1.7, 0.1], [16, 4, 2.6, 1.2, -0.4], [-10, 24, 3.2, 1.4, 0.5], [22, -19, 2.8, 1.2, 0.2], [-22, -9, 3.4, 1.5, -0.3], [7, 39, 2.6, 1.1, 0.6], [-36, 12, 2.8, 1.3, 0.15], [40, 20, 2.4, 1.2, -0.5]]) {
    const pd = new THREE.Mesh(new THREE.CircleGeometry(1, 22), puddleMat);
    pd.rotation.x = -Math.PI / 2; pd.rotation.z = rot; pd.scale.set(w, d, 1); pd.position.set(x, 0.011, z); root.add(pd);
  }
  // road markings
  const yellow = new THREE.MeshBasicMaterial({ color: 0xe7b21c, transparent: true, opacity: 0.5, depthWrite: false });
  for (let z = 6; z < 47; z += 5) { const m = new THREE.Mesh(GEO.plane(1, 1), yellow); m.rotation.x = -Math.PI / 2; m.scale.set(0.22, 2.4, 1); m.position.set(0, 0.013, z); root.add(m); }
  for (const x of [-16, 16]) flatPatch(root, 0.2, 26, x, 31, 0xcfd8e6, 0.28, 0.012);
  flatPatch(root, 30, 0.35, 0, 7.4, 0x4de8ff, 0.28, 0.013);
  flatPatch(root, 0.35, 22, -24, -4, 0xff4fd8, 0.24, 0.013);
  flatPatch(root, 0.35, 20, 26, 8, 0xffb347, 0.22, 0.013);

  // city skyline
  const winTex = windowTexture(true);
  for (let i = 0; i < 28; i++) {
    const p = outsidePoint(rand, 22, 150);
    const w = 11 + rand() * 14, d = 11 + rand() * 14, h = 16 + rand() * 42;
    const tex = winTex.clone(); tex.needsUpdate = true;
    tex.repeat.set(Math.max(1, Math.round(w / 9)), Math.max(1, Math.round(h / 10)));
    const mat = new THREE.MeshStandardMaterial({ map: tex, color: 0x4a5677, roughness: 0.65, metalness: 0.25, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.85 });
    const bld = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    bld.position.set(p.x, h / 2, p.z); root.add(bld);
    // roof block + red aviation light
    const roofM = mk(0x1b2130, { rough: 0.7, metal: 0.3 });
    box(root, w * 0.4, 2.0, d * 0.4, roofM, p.x, h + 1.0, p.z);
    const bl = new THREE.Mesh(GEO.sphere(6), mk(0xff3b30, { emissive: 0xff2a1a, ei: 2.4 })); bl.scale.setScalar(0.28); bl.position.set(p.x, h + 2.3, p.z); root.add(bl);
    // coloured billboard strip on some buildings
    if (i % 3 === 0) {
      const col = [0xff4fd8, 0x4de8ff, 0xffb347][i % 3 === 0 ? (i / 3) % 3 : 0];
      const strip = new THREE.Mesh(GEO.box(), new THREE.MeshBasicMaterial({ color: col }));
      strip.scale.set(w * 0.72, 0.5, 0.16); strip.position.set(p.x, h * 0.72 + 3, p.z - d / 2 - 0.1); root.add(strip);
    }
  }
  // halo labels in the sky (big neon signs on distant roofs)
  // harbour glow planes on the horizon
  const hz = new THREE.Mesh(GEO.plane(1, 1), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(120,120,255,1)', 'rgba(120,80,220,0)'), transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  hz.position.set(-40, 18, 195); hz.scale.set(260, 55, 1); root.add(hz);
  const hz2 = hz.clone(); hz2.position.set(180, 16, -60); hz2.rotation.y = -Math.PI / 2; hz2.material = hz.material.clone(); hz2.material.color = new THREE.Color(0xff4fa0); hz2.material.opacity = 0.22; hz2.scale.set(240, 48, 1); root.add(hz2);
  rainParticles(root, env);
}

// ----------------------------------------------------------------------------- WAREHOUSE
function decorateWarehouse(ctx) {
  const { root, env } = ctx;
  const rand = rng(3031);
  // Painted safety lines at the shell base and loading bays in the outside ring.
  const yellow = 0xe7b21c;
  flatPatch(root, 95, 0.22, 0, 38.65, yellow, 0.55, 0.012);
  flatPatch(root, 95, 0.22, 0, -38.65, yellow, 0.55, 0.012);
  flatPatch(root, 0.22, 75, 40.65, 0, yellow, 0.5, 0.012);
  flatPatch(root, 0.22, 75, -40.65, 0, yellow, 0.5, 0.012);
  for (const [x, z] of [[-20, 44.5], [20, 44.5], [-20, -44.5], [20, -44.5]]) {
    for (const sx of [-1, 1]) flatPatch(root, 0.16, 5.0, x + sx * 1.7, z, 0xf2eee2, 0.42, 0.012);
  }
  for (let i = 0; i < 10; i++) {
    const p = outsidePoint(rand, 1.5, 118);
    flatPatch(root, 12 + rand() * 16, 8 + rand() * 10, p.x, p.z, i % 2 ? 0x8a8880 : 0x7b7972, 0.3, 0.004, rand() * 3);
  }
  // Neighbouring factory sheds with saw-tooth roofs.
  const wallMats = [flatMat(0x6f7880, 0.9, 0.08), flatMat(0x7d7468, 0.92, 0.05), flatMat(0x5d666e, 0.9, 0.1)];
  const roofMats = [flatMat(0x4c565f, 0.85, 0.15), flatMat(0x6b5041, 0.88, 0.08)];
  const litM = mk(0xffd58a, { emissive: 0xffb347, ei: 0.9, rough: 0.5 });
  for (let i = 0; i < 16; i++) {
    const p = outsidePoint(rand, 24, 172);
    const w = 16 + rand() * 22, d = 12 + rand() * 18, h = 7 + rand() * 11, ry = rand() * 0.6;
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wallMats[i % 3]);
    b.position.set(p.x, h / 2, p.z); b.rotation.y = ry; root.add(b);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w * 1.04, 0.6, d * 1.04), roofMats[i % 2]);
    roof.position.set(p.x, h + 0.3, p.z); roof.rotation.y = ry; root.add(roof);
    for (let k = -1; k <= 1; k++) {
      const tooth = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, w * 0.86, 3), roofMats[(i + 1) % 2]);
      tooth.rotation.z = Math.PI / 2; tooth.rotation.y = ry;
      tooth.position.set(p.x + Math.sin(ry) * k * d * 0.3, h + 1.3, p.z + Math.cos(ry) * k * d * 0.3); root.add(tooth);
    }
    box(root, w * 0.55, 1.2, 0.14, litM, p.x, h * 0.62, p.z + 0.02);
  }
  // Storage silos and brick chimneys.
  const siloM = flatMat(0xb9b5a8, 0.65, 0.25), capM = flatMat(0x8c949b, 0.6, 0.3), stackM = flatMat(0x7a5a4a, 0.9, 0.05);
  for (let i = 0; i < 7; i++) {
    const p = outsidePoint(rand, 18, 140);
    const r = 2.6 + rand() * 2.2, h = 16 + rand() * 12;
    const silo = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 12), siloM);
    silo.position.set(p.x, h / 2, p.z); root.add(silo);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), capM);
    cap.position.set(p.x, h, p.z); root.add(cap);
  }
  const bandM = flatMat(0xd9d4c8, 0.8, 0.05);
  for (let i = 0; i < 4; i++) {
    const p = outsidePoint(rand, 30, 165);
    const h = 30 + rand() * 18;
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.8, h, 10), stackM);
    stack.position.set(p.x, h / 2, p.z); root.add(stack);
    box(root, 2.2, 0.5, 2.2, bandM, p.x, h - 1, p.z);
  }
  dustMotes(root, env);
}

// ----------------------------------------------------------------------------- COUNTRY CLUB
function decorateClub(ctx) {
  const { root, env } = ctx;
  const rand = rng(4040);
  // Fairway stripes and lawns outside the boundary wall.
  for (let i = 0; i < 22; i++) {
    const p = outsidePoint(rand, 2, 135);
    flatPatch(root, 14 + rand() * 24, 8 + rand() * 14, p.x, p.z, i % 2 ? 0x6fa457 : 0x5e9149, 0.34, 0.004, rand() * 3);
  }
  // Sand bunkers.
  const bunkerM = new THREE.MeshBasicMaterial({ color: 0xe8d9b0, transparent: true, opacity: 0.85, depthWrite: false });
  for (let i = 0; i < 9; i++) {
    const p = outsidePoint(rand, 14, 120);
    const b = new THREE.Mesh(GEO.plane(1, 1), bunkerM);
    b.rotation.x = -Math.PI / 2; b.rotation.z = rand() * 3;
    b.scale.set(6 + rand() * 7, 3 + rand() * 4, 1); b.position.set(p.x, 0.012, p.z); root.add(b);
  }
  // A water hazard beside the west fairway.
  const pond = new THREE.Mesh(GEO.plane(1, 1), new THREE.MeshStandardMaterial({ color: 0x3f9ac2, roughness: 0.12, metalness: 0.35, transparent: true, opacity: 0.88 }));
  pond.rotation.x = -Math.PI / 2; pond.rotation.z = 0.35; pond.scale.set(26, 15, 1); pond.position.set(-68, 0.02, -8); root.add(pond);
  // Tree belts: round oaks in clusters.
  const treeCount = 110;
  const trunkGeo = new THREE.CylinderGeometry(0.28, 0.46, 3.0, 6);
  const trunkMat = flatMat(0x5a4230, 0.95, 0);
  const leafMats = [flatMat(0x2f6a3a, 0.92, 0.02), flatMat(0x3b7c45, 0.92, 0.02), flatMat(0x285c35, 0.92, 0.02)];
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeCount);
  const crowns = leafMats.map((m) => new THREE.InstancedMesh(new THREE.IcosahedronGeometry(2.2, 1), m, treeCount));
  const dummy = new THREE.Object3D();
  let placed = 0, guard = 0;
  while (placed < treeCount && guard++ < 4000) {
    const p = outsidePoint(rand, 4.5, 140);
    if (Math.hypot(p.x - 63, p.z - 8) < 17 || Math.hypot(p.x + 68, p.z + 8) < 20) continue;
    const s = 0.8 + rand() * 0.9;
    dummy.position.set(p.x, 1.5 * s, p.z); dummy.scale.setScalar(s); dummy.rotation.set(0, rand() * 3, 0); dummy.updateMatrix(); trunks.setMatrixAt(placed, dummy.matrix);
    crowns.forEach((crown, i) => {
      const a = i * 2.1 + rand() * 0.8, rr = i === 0 ? 0 : (1.4 + rand() * 0.9) * s;
      dummy.position.set(p.x + Math.cos(a) * rr, (4.4 + (i === 0 ? 1.3 : rand() * 0.7)) * s, p.z + Math.sin(a) * rr);
      dummy.scale.setScalar(s * (0.9 + rand() * 0.35)); dummy.updateMatrix(); crown.setMatrixAt(placed, dummy.matrix);
    });
    placed++;
  }
  trunks.count = placed; crowns.forEach((c) => { c.count = placed; c.castShadow = false; }); root.add(trunks); crowns.forEach((c) => root.add(c));
  // Slim cypress row just outside the boundary wall.
  const cyp = new THREE.InstancedMesh(new THREE.ConeGeometry(1.1, 7.5, 7), flatMat(0x244f33, 0.92, 0.02), 46);
  let cp = 0;
  for (let i = 0; i < 46; i++) {
    const side = i % 4, t = (Math.floor(i / 4) / 11.5) * 92 - 46;
    const off = 54.5 + (i % 2) * 2.4;
    let x, z;
    if (side === 0) { x = t; z = -off; } else if (side === 1) { x = off; z = t; } else if (side === 2) { x = -t; z = off; } else { x = -off; z = -t; }
    const s = 0.85 + rand() * 0.45;
    dummy.position.set(x, 3.75 * s, z); dummy.scale.setScalar(s); dummy.rotation.set(0, rand() * 3, 0); dummy.updateMatrix(); cyp.setMatrixAt(cp++, dummy.matrix);
  }
  cyp.count = cp; root.add(cyp);
  // Distant rolling hills.
  const hillMats = [flatMat(0x4f7f4a, 0.96, 0.0), flatMat(0x578a50, 0.96, 0.0), flatMat(0x466f43, 0.96, 0.0)];
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.25, rad = 165 + rand() * 70;
    const hill = new THREE.Mesh(GEO.sphere(12), hillMats[i % 3]);
    const w = 34 + rand() * 32, h = 9 + rand() * 13;
    hill.scale.set(w, h, w * 0.75); hill.position.set(Math.cos(a) * rad, -1.5, Math.sin(a) * rad); root.add(hill);
  }
  // Flower beds along the clubhouse facade and by the garden paths.
  const flowerCols = [0xf2d24b, 0xe8647a, 0xf4f0e0, 0xc76bd6, 0xff9b4a];
  const flowerMats = flowerCols.map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.9, depthWrite: false }));
  for (const [bx, bz, bw, bd] of [[-17.5, 2.7, 3.6, 0.9], [-8.5, 2.7, 3.0, 0.9], [8.5, 2.7, 3.4, 0.9], [15.5, 2.7, 3.0, 0.9], [23.5, 15.1, 3.2, 1.0], [-10.5, 5.2, 2.8, 1.0], [10.5, 5.2, 2.8, 1.0]]) {
    flatPatch(root, bw, bd, bx, bz, 0x4e3c2c, 0.75, 0.014);
    for (let k = 0; k < 12; k++) {
      const fx = bx + (rand() - 0.5) * bw * 0.9, fz = bz + (rand() - 0.5) * bd * 0.75;
      const fl = new THREE.Mesh(GEO.plane(1, 1), flowerMats[Math.floor(rand() * flowerMats.length)]);
      fl.rotation.x = -Math.PI / 2; fl.scale.set(0.34, 0.34, 1); fl.position.set(fx, 0.03, fz); root.add(fl);
    }
  }
  // Drifting pollen and petals.
  const COUNT = 90;
  const pos = new Float32Array(COUNT * 3);
  for (let i = 0; i < COUNT; i++) { pos[i * 3] = (rand() - 0.5) * 96; pos[i * 3 + 1] = 0.6 + rand() * 7; pos[i * 3 + 2] = (rand() - 0.5) * 96; }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const petals = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.22, map: radialTexture('rgba(255,246,220,1)', 'rgba(255,220,200,0)', 64), transparent: true, opacity: 0.55, depthWrite: false }));
  petals.frustumCulled = false; root.add(petals);
  env.updaters.push((dt, time) => { petals.position.x = Math.sin(time * 0.16) * 2.4; petals.position.z = Math.cos(time * 0.13) * 1.8; petals.position.y = Math.sin(time * 0.4) * 0.3; });
}

export function decorateTheme(ctx) {
  if (ctx.theme === 'desert') decorateDesert(ctx);
  else if (ctx.theme === 'snow') decorateSnow(ctx);
  else if (ctx.theme === 'warehouse') decorateWarehouse(ctx);
  else if (ctx.theme === 'club') decorateClub(ctx);
  else decorateNeon(ctx);
}
