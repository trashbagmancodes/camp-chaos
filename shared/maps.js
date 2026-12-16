// CAMP CHAOS — map layouts. Pure data, shared by server physics and client renderer.
import { MAP_WEAPONS } from './weapons.js';

export const BOUNDS = 49;

const SIDE_VEC = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };

function makeDef(meta) {
  const blocks = [];
  const jumpPads = [];
  const spawnPoints = [];
  const pickups = [];
  const signs = [];
  const props = [];
  const navPoints = [];

  const add = (x, z, w, d, y, h, mat = 'concrete', kind = 'crate', extra = {}) => {
    blocks.push({ x, z, w, d, y, h, mat, kind, ...extra });
  };

  // Wall running along X or Z, with door / window openings.
  const wall = (axis, fixed, from, to, t, y, h, mat, features = [], kind = 'wall') => {
    const sorted = [...features].sort((a, b) => a.at - b.at);
    let cursor = from;
    const seg = (a, b2, ya, yb) => {
      if (b2 - a < 0.02 || yb - ya < 0.02) return;
      if (axis === 'x') add((a + b2) / 2, fixed, b2 - a, t, ya, yb - ya, mat, kind);
      else add(fixed, (a + b2) / 2, t, b2 - a, ya, yb - ya, mat, kind);
    };
    for (const f of sorted) {
      const a = f.at - f.width / 2;
      const b2 = f.at + f.width / 2;
      if (a > cursor + 0.01) seg(cursor, a, y, y + h);
      if (f.type === 'window') {
        const wb = f.from ?? 1.15;
        const wt = f.to ?? Math.min(2.35, h - 0.55);
        seg(a, b2, y, wb);
        seg(a, b2, wt, y + h);
      }
      cursor = b2;
    }
    if (cursor < to - 0.01) seg(cursor, to, y, y + h);
  };

  const building = (opt) => {
    const { x, z, w, d, h, mat = 'concrete', roof = 'roof', doors = {}, windows = true, t = 0.45, kind = 'wall' } = opt;
    const doorW = opt.doorW ?? 2.7;
    const sides = [
      ['s', 'x', z + d / 2, x - w / 2, x + w / 2, w, 0],
      ['n', 'x', z - d / 2, x - w / 2, x + w / 2, w, Math.PI],
      ['e', 'z', x + w / 2, z - d / 2, z + d / 2, d, Math.PI / 2],
      ['w', 'z', x - w / 2, z - d / 2, z + d / 2, d, -Math.PI / 2],
    ];
    for (const [name, axis, fixed, from, to, len, ry] of sides) {
      const feats = [];
      const hasDoor = Object.prototype.hasOwnProperty.call(doors, name);
      const doorAt = hasDoor ? (doors[name] || 0) : null;
      if (hasDoor) feats.push({ at: (name === 's' || name === 'n' ? x : z) + doorAt, width: doorW, type: 'door' });
      if (windows) {
        const offsets = hasDoor ? [-len * 0.3, len * 0.3] : [-len * 0.27, len * 0.27];
        for (const o of offsets) {
          if (hasDoor && Math.abs(o - doorAt) < doorW / 2 + 1.3) continue;
          feats.push({ at: (name === 's' || name === 'n' ? x : z) + o, width: Math.min(2.0, len * 0.2), type: 'window' });
        }
      }
      wall(axis, fixed, from, to, t, 0, h, mat, feats, kind);
    }
    add(x, z, w + 0.6, d + 0.6, h, 0.32, roof, 'roof');
    return { roofTop: h + 0.32, roofMinX: x - w / 2 - 0.3, roofMaxX: x + w / 2 + 0.3, roofMinZ: z - d / 2 - 0.3, roofMaxZ: z + d / 2 + 0.3 };
  };

  const container = (x, z, mat = 'container_red', rot = 'h', y = 0) => {
    const w = rot === 'h' ? 6.2 : 2.6;
    const d = rot === 'h' ? 2.6 : 6.2;
    add(x, z, w, d, y, 2.6, mat, 'container');
  };

  // Stairs that reach a roof at (meetX, meetZ), heading in direction `dir`.
  const stairsMeet = (meetX, meetZ, dir, width, top, mat = 'wood', tread = 0.46) => {
    const steps = Math.max(2, Math.ceil(top / 0.37));
    const rise = top / steps;
    const length = steps * tread;
    const [vx, vz] = SIDE_VEC[dir];
    const startX = meetX - vx * length;
    const startZ = meetZ - vz * length;
    for (let i = 0; i < steps; i++) {
      const cx = startX + vx * (i + 0.5) * tread;
      const cz = startZ + vz * (i + 0.5) * tread;
      const th = (i + 1) * rise;
      const horizontal = dir === 'e' || dir === 'w';
      add(cx, cz, horizontal ? tread : width, horizontal ? width : tread, 0, th, mat, 'stairs');
    }
  };

  const stairs = (startX, startZ, dir, width, top, mat = 'wood', tread = 0.46) => {
    const [vx, vz] = SIDE_VEC[dir];
    const steps = Math.max(2, Math.ceil(top / 0.37));
    const rise = top / steps;
    for (let i = 0; i < steps; i++) {
      const cx = startX + vx * (i + 0.5) * tread;
      const cz = startZ + vz * (i + 0.5) * tread;
      const th = (i + 1) * rise;
      const horizontal = dir === 'e' || dir === 'w';
      add(cx, cz, horizontal ? tread : width, horizontal ? width : tread, 0, th, mat, 'stairs');
    }
    return { endX: startX + vx * steps * tread, endZ: startZ + vz * steps * tread, height: top };
  };

  const platform = (x, z, w, d, top, mat = 'wood', legMat = 'metal', leg = 0.38) => {
    add(x, z, w, d, top - 0.32, 0.32, mat, 'deck');
    if (leg !== false) {
      const px = w / 2 - 0.35, pz = d / 2 - 0.35;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) add(x + sx * px, z + sz * pz, leg, leg, 0, top - 0.32, legMat, 'post');
    }
  };

  const crateStack = (x, z, levels = 1, size = 1.6, mat = 'wood') => {
    for (let i = 0; i < levels; i++) add(x + (i % 2 ? 0.12 : 0), z, size, size, i * size, size, mat, 'crate');
  };

  const barrier = (x, z, rot = 'h', mat = 'concrete', len = 3.2) => {
    add(x, z, rot === 'h' ? len : 0.75, rot === 'h' ? 0.75 : len, 0, 1.2, mat, 'barrier');
  };

  const sandbags = (x, z, rot = 'h', len = 4, mat = 'sandbag') => {
    add(x, z, rot === 'h' ? len : 0.9, rot === 'h' ? 0.9 : len, 0, 1.15, mat, 'sandbag');
  };

  const perimeter = (mat = 'concrete', h = 3.5, kind = 'perimeter') => {
    const o = BOUNDS + 1;
    add(0, -o, 104, 2, 0, h, mat, kind);
    add(0, o, 104, 2, 0, h, mat, kind);
    add(-o, 0, 2, 100, 0, h, mat, kind);
    add(o, 0, 2, 100, 0, h, mat, kind);
  };

  const pad = (x, z, y, vx, vz, vy) => { jumpPads.push({ x, z, y, vx, vz, vy }); };
  const arena = (...pts) => { for (const p of pts) navPoints.push({ x: p[0], z: p[1] }); };
  const sign = (s) => signs.push(s);

  return { blocks, jumpPads, spawnPoints, pickups, signs, props, navPoints, add, wall, building, container, stairs, stairsMeet, platform, crateStack, barrier, sandbags, perimeter, pad, arena, sign, meta };
}

// ============================================================================
// MAP 1 — FOB DUSTBOWL (desert outpost, golden hour)
// ============================================================================
function buildDustbowl() {
  const m = makeDef({
    id: 0, name: 'FOB Dustbowl', short: 'DUSTBOWL', theme: 'desert', bounds: BOUNDS,
    subtitle: 'Forward Operating Base · Grid 7G · 41°C, feels like "why"',
    blurb: 'Container yard, a command post and a watchtower. The long lanes belong to snipers and rocket jumpers. Good luck.',
    sky: { top: '#2a5b8f', mid: '#f0a25e', bottom: '#ffd79a', fog: '#e9ae78', fogNear: 55, fogFar: 190, sun: '#fff0c2' },
  });
  m.perimeter('sandwall', 3.6);

  // HQ
  m.building({ x: 0, z: -6, w: 15, d: 11, h: 4.0, mat: 'concrete', roof: 'roof' + '', doors: { s: 0, e: 0 }, windows: true });
  m.stairsMeet(-7.35, -6, 'e', 2.5, 4.32, 'wood');
  // Motor pool garage
  m.building({ x: 29, z: -12, w: 13, d: 9, h: 3.7, mat: 'metal', roof: 'roof', doors: { s: 0, n: 0 }, windows: true });
  // Chow hall
  m.building({ x: -27, z: 24, w: 13, d: 9, h: 3.5, mat: 'wood', roof: 'roof', doors: { n: 0, e: 0 }, windows: true });

  // Container yard (NW)
  m.container(-29, -28, 'container_red', 'h', 0);
  m.container(-29, -28, 'container_yellow', 'h', 2.6);
  m.container(-37.5, -37, 'container_rust', 'h', 0);
  m.container(-36, -15, 'container_blue', 'v', 0);
  m.container(-18, -22, 'container_green', 'v', 0);

  // Watchtower (NE)
  m.platform(30, -32, 5.2, 5.2, 5.2, 'wood', 'metal');

  // Cover in the south-east training yard
  m.sandbags(34, 24, 'h', 5.2);
  m.barrier(23, 36, 'h');
  m.sandbags(41, 14, 'v', 4.0);
  m.crateStack(18, 28, 2);
  m.crateStack(14, 38, 1);
  m.crateStack(44, -17, 1);
  m.barrier(-42, 26, 'v');
  m.sandbags(-8, 29, 'h', 4.0);
  m.crateStack(6, 33, 1);
  m.barrier(26, 15, 'v');
  m.crateStack(42, -4, 1);
  m.crateStack(-42, -30, 2);
  m.sandbags(10, 20, 'v', 3.2);

  // Jump pads
  m.pad(-16, -37, 0, -13.04, 9.75, 18.0);    // onto the stacked container roof
  m.pad(36.7, -24, 0, -6.15, -7.34, 19.5);   // onto the watchtower
  m.pad(-16, 15, 0, -9.32, 8.83, 17.0);      // onto the chow hall roof
  m.pad(12, 10, 0, 0, 0, 20.0);              // vertical boost, centre

  // Spawns
  m.spawnPoints.push(
    { x: 0, z: 43, y: 0, yaw: 0 }, { x: -41, z: 43, y: 0, yaw: 0.6 }, { x: 43, z: 43, y: 0, yaw: -0.6 },
    { x: -44, z: 8, y: 0, yaw: -1.6 }, { x: 45, z: 6, y: 0, yaw: 1.6 }, { x: -43, z: -42, y: 0, yaw: 0.7 },
    { x: 43, z: -43, y: 0, yaw: -0.7 }, { x: 13, z: -44, y: 0, yaw: 0 }, { x: -12, z: -44, y: 0, yaw: 0 },
    { x: -10, z: 37, y: 0, yaw: 0.1 }, { x: 30, z: 42, y: 0, yaw: -0.1 }, { x: -46, z: -14, y: 0, yaw: -1.6 },
  );

  // 20 weapon pickups (one of every map gun)
  const spots = [
    ['m716', 8, 41, 0], ['g36k', 20, 38, 0], ['m4a6', 34, 20, 0], ['aa14', 40, 34, 0],
    ['db30k', -9, 41, 0], ['m82a2', 4.5, -6, 4.32], ['m14e7', 43, -9, 0], ['m60e6', -29, -28, 5.2],
    ['rpg9', 15, 7, 0], ['mgl6', 30, 39, 0], ['kr11', -25.5, 24, 3.82], ['mg39', 29, -12, 0],
    ['m79b', 30, -32, 5.2], ['uz9', -24, -17, 0], ['svd2', -4, 16, 0], ['m1a3', -42, 4, 0],
    ['ak9u', -38, 37, 0], ['ak9sabre', -29.5, 25, 0], ['at7', 10, -29, 0], ['am9', 0, -25, 0],
  ];
  m.pickups.push(...spots.map(([gun, x, z, y]) => ({ gun, x, z, y })));

  // Navigation points for bots
  m.arena([-40, 12], [-22, 8], [-10, 22], [8, 22], [24, 20], [40, 0], [40, 28], [24, -24],
    [10, -20], [6, -36], [-8, -32], [-12, -15], [-38, 15], [-10, 34], [26, 30], [-34, 48 - 4]);

  // Signs
  m.sign({ x: 0, y: 4.62, z: -0.38, ry: 0, w: 5.8, h: 0.95, text: 'FOB DUSTBOWL', sub: 'HQ · 3RD CHAIR BATTALION', fg: '#1d1a12', bg: '#d9c08a', accent: '#a33b26', style: 'stencil' });
  m.sign({ x: 29, y: 4.36, z: -7.38, ry: 0, w: 5.2, h: 0.85, text: 'MOTOR POOL', sub: 'OIL · ZIP TIES · NAP PODS', fg: '#f2e7c8', bg: '#3f4a37', accent: '#e0a23a', style: 'stencil' });
  m.sign({ x: -20.12, y: 4.28, z: 24, ry: Math.PI / 2, w: 5.0, h: 0.85, text: 'CHOW HALL', sub: 'HOT · MYSTERY · EDIBLE-ISH', fg: '#f4ead7', bg: '#6e2f23', accent: '#e7b563', style: 'stencil' });
  m.sign({ x: -18, y: 6.6, z: -48.94, ry: 0, w: 11, h: 2.8, text: 'DUSTBOWL', sub: 'POP. 412 · MORALE 3 · WATER 1', fg: '#2a1b12', bg: '#e8c98b', accent: '#b5402b', style: 'billboard' });

  // Scenery props
  m.props.push(
    { type: 'tent', x: -57, z: 34, rot: 0.2, color: '#9c8a62' }, { type: 'tent', x: -59, z: 24, rot: -0.3, color: '#7c8a5e' },
    { type: 'tent', x: 58, z: 36, rot: 0.5, color: '#9c8a62' }, { type: 'truck', x: 58, z: 8, rot: 1.4, color: '#8b7b52' },
    { type: 'heli', x: 63, z: -32, rot: 0.5, color: '#6f7457' }, { type: 'watertower', x: -62, z: -24 },
    { type: 'guardtower', x: 59, z: 43 }, { type: 'guardtower', x: -60, z: -42 }, { type: 'fuel', x: 58, z: -12 },
    { type: 'light', x: 0, y: 3.4, z: 1.2, color: 0xffb060, intensity: 22, distance: 18 },
    { type: 'light', x: 29, y: 3.3, z: -6.6, color: 0xffc070, intensity: 18, distance: 16 },
    { type: 'light', x: -21.2, y: 3.2, z: 27.4, color: 0xffb060, intensity: 18, distance: 16 },
  );
  return m;
}

// ============================================================================
// MAP 2 — FROSTBITE RIDGE (alpine supply depot, crisp daylight)
// ============================================================================
function buildFrostbite() {
  const m = makeDef({
    id: 1, name: 'Frostbite Ridge', short: 'FROSTBITE', theme: 'snow', bounds: BOUNDS,
    subtitle: 'Alpine Supply Depot · Elevation 2,140 m · Bring a coat',
    blurb: 'A central depot, a radar platform and wind-scoured lanes. Snow crunches. Ranking officers still shout.',
    sky: { top: '#2f6fb5', mid: '#9fc9e8', bottom: '#e8f4fb', fog: '#d6e8f4', fogNear: 60, fogFar: 210, sun: '#fff8e8' },
  });
  m.perimeter('snowwall', 3.5);

  // Central depot
  m.building({ x: 0, z: 0, w: 16, d: 12, h: 4.2, mat: 'metal', roof: 'snowroof', doors: { s: 0, n: 0 }, windows: true });
  m.stairsMeet(7.95, 0, 'w', 2.5, 4.52, 'wood');

  // Mountain cabin
  m.building({ x: -27, z: 25, w: 11, d: 8, h: 3.4, mat: 'wood', roof: 'snowroof', doors: { n: 0, e: 0 }, windows: true });
  // Bait kiosk
  m.building({ x: 29, z: 27, w: 9, d: 7, h: 3.3, mat: 'brick', roof: 'snowroof', doors: { w: 0, n: 0 }, windows: true });

  // Containers NW
  m.container(-29, -29, 'container_blue', 'h', 0);
  m.container(-29, -29, 'container_teal', 'h', 2.6);
  m.container(-38, -16, 'container_green', 'v', 0);
  m.container(-17, -37, 'container_red', 'h', 0);
  m.container(-40, -33, 'container_rust', 'h', 0);

  // Radar platform NE
  m.platform(29, -29, 6.0, 6.0, 5.2, 'metal', 'concrete', 0.45);

  // Cover
  m.add(7, 32, 2.2, 2.2, 0, 2.2, 'ice', 'iceblock');
  m.add(-8, 32, 2.2, 2.2, 0, 2.2, 'ice', 'iceblock');
  m.add(16, -14, 2.2, 2.2, 0, 2.2, 'ice', 'iceblock');
  m.add(-14, 12, 2.2, 2.2, 0, 2.2, 'ice', 'iceblock');
  m.crateStack(20, 35, 2);
  m.crateStack(42, 8, 1);
  m.barrier(-24, 11, 'h');
  m.barrier(24, 12, 'h');
  m.sandbags(-21, 37, 'h', 4.6, 'snowwall');
  m.sandbags(40, -8, 'v', 4.0, 'snowwall');
  m.crateStack(-39, -8, 2);
  m.barrier(40, 22, 'v');
  m.sandbags(12, -34, 'h', 4.0, 'snowwall');
  m.crateStack(-6, -40, 1);
  m.barrier(-13, -26, 'v');

  // Jump pads
  m.pad(19, -22, 0, 9.63, -6.74, 18.5);     // radar platform
  m.pad(20, 18, 0, 7.55, 8.49, 17.2);       // kiosk roof
  m.pad(-18, -18, 0, -10.6, -10.6, 18.5);   // container stack
  m.pad(-17, 19, 0, -9.52, 5.71, 17.2);     // cabin roof
  m.pad(0, -22, 0, 0, 0, 20.0);             // vertical boost

  m.spawnPoints.push(
    { x: 0, z: 43, y: 0, yaw: 0 }, { x: -42, z: 43, y: 0, yaw: 0.6 }, { x: 43, z: 43, y: 0, yaw: -0.6 },
    { x: -45, z: 4, y: 0, yaw: -1.6 }, { x: 45, z: 12, y: 0, yaw: 1.6 }, { x: -44, z: -43, y: 0, yaw: 0.7 },
    { x: 43, z: -43, y: 0, yaw: -0.7 }, { x: 16, z: -45, y: 0, yaw: 0 }, { x: -8, z: -45, y: 0, yaw: 0 },
    { x: -12, z: 40, y: 0, yaw: 0.1 }, { x: 32, z: 43, y: 0, yaw: -0.1 }, { x: -34, z: -22, y: 0, yaw: -1.2 },
  );

  const spots = [
    ['m716', 4, 41, 0], ['g36k', 18, 37, 0], ['m4a6', -10, 41, 0], ['aa14', 40, 38, 0],
    ['db30k', -8, 21, 0], ['m82a2', -29, -29, 5.2], ['m14e7', 4.5, 1.5, 0], ['m60e6', 37, -37, 0],
    ['rpg9', -39, 37, 0], ['mgl6', 22, -4, 0], ['kr11', -25.5, 25, 3.72], ['mg39', 29, -29, 5.2],
    ['m79b', -4, 0, 4.52], ['uz9', -38, 6, 0], ['svd2', -4, 0, 0], ['m1a3', 34, 4, 0],
    ['ak9u', 29, 27, 0], ['ak9sabre', -28.5, 24, 0], ['at7', -18, -6, 0], ['am9', 0, 27, 0],
  ];
  m.pickups.push(...spots.map(([gun, x, z, y]) => ({ gun, x, z, y })));

  m.arena([-40, 18], [-20, 8], [-14, 32], [-2, 12], [12, 12], [20, 8], [40, 16], [42, 32],
    [20, -10], [6, -34], [-8, -28], [-22, -24], [-36, -6], [26, 14]);

  m.sign({ x: 0, y: 4.8, z: 6.24, ry: 0, w: 5.8, h: 0.95, text: 'FROSTBITE DEPOT', sub: 'SUPPLY CO. 7 · NO REFUNDS ON ICE', fg: '#16324a', bg: '#e6f1f8', accent: '#2e77b8', style: 'stencil' });
  m.sign({ x: 29, y: 3.88, z: 30.76, ry: 0, w: 4.8, h: 0.85, text: 'ICE FISHING & BAIT', sub: 'HOT COCOA · MOSTLY', fg: '#f7eedb', bg: '#5c3a25', accent: '#e2b25a', style: 'stencil' });
  m.sign({ x: 16, y: 6.5, z: -48.94, ry: 0, w: 11, h: 2.8, text: 'FROSTBITE RIDGE', sub: 'ELEV. 2,140 M · FEELS HIGHER', fg: '#12314d', bg: '#d9ebf7', accent: '#2f7ec4', style: 'billboard' });

  m.props.push(
    { type: 'radar', x: 29.6, z: -30.1, y: 5.2, scale: 1.0 },
    { type: 'cabin', x: 58, z: 30, rot: -0.4 }, { type: 'cabin', x: -58, z: -8, rot: 0.8 },
    { type: 'cabin', x: 58, z: -36, rot: 0.2, color: '#6d4a35' },
    { type: 'light', x: 29, y: 7.4, z: -29, color: 0xff5544, intensity: 30, distance: 22 },
    { type: 'light', x: 25.2, y: 2.8, z: 29.2, color: 0xffc070, intensity: 16, distance: 14 },
    { type: 'light', x: 0, y: 3.2, z: 7.4, color: 0xffd9a0, intensity: 14, distance: 14 },
  );
  return m;
}

// ============================================================================
// MAP 3 — NEON DOCKS (night harbour, rain, neon)
// ============================================================================
function buildNeonDocks() {
  const m = makeDef({
    id: 2, name: 'Neon Docks', short: 'NEON DOCKS', theme: 'neon', bounds: BOUNDS,
    subtitle: 'Cargo Terminal 9 · 02:40 · Light rain, heavy paperwork',
    blurb: 'A brick warehouse, shipping containers and a noodle kiosk that never closes. Neon makes every tracer look cooler.',
    sky: { top: '#070a1c', mid: '#1a1a44', bottom: '#4a2a5a', fog: '#111634', fogNear: 42, fogFar: 165, sun: '#9fb8ff' },
  });
  m.perimeter('darkwall', 3.3);

  // Central brick warehouse
  m.building({ x: 0, z: -5, w: 18, d: 12, h: 4.4, mat: 'brick', roof: 'roofdark', doors: { s: 0, n: 0, e: 0 }, windows: true });
  m.stairsMeet(-8.95, -5, 'e', 2.5, 4.72, 'metal');
  // Noodle kiosk
  m.building({ x: 29, z: 27, w: 9, d: 7, h: 3.2, mat: 'brick', roof: 'roofdark', doors: { w: 0, n: 0 }, windows: true });

  // Container stacks
  m.container(27, -29, 'container_teal', 'h', 0);
  m.container(27, -29, 'container_red', 'h', 2.6);
  m.container(-28, 28, 'container_blue', 'h', 0);
  m.container(-28, 28, 'container_yellow', 'h', 2.6);
  m.container(-37, -24, 'container_rust', 'v', 0);
  m.container(-33, -38, 'container_green', 'h', 0);
  m.container(-40, 4, 'container_orange', 'h', 0);
  m.container(40, -10, 'container_red', 'v', 0);
  m.container(40, 38, 'container_teal', 'h', 0);

  // Cover
  m.barrier(32, -12, 'v');
  m.crateStack(-22, 5, 2);
  m.crateStack(13, 14, 1);
  m.crateStack(12, -23, 2);
  m.barrier(10, -32, 'h');
  m.barrier(-10, 36, 'h');
  m.crateStack(-41, -8, 1);
  m.sandbags(22, 2, 'v', 3.6, 'darkwall');
  m.crateStack(21, 36, 1);
  m.barrier(-22, -6, 'v');
  m.sandbags(-6, 18, 'h', 3.4, 'darkwall');

  // Jump pads
  m.pad(17, -19, 0, 9.63, -9.63, 18.5);     // NE container stack
  m.pad(20, 18, 0, 7.62, 8.573, 17.0);      // kiosk roof
  m.pad(0, 22, 0, 0, 0, 20.0);              // vertical boost, south centre
  m.pad(-18, 19, 0, -9.63, 8.67, 18.5);     // SW container stack

  m.spawnPoints.push(
    { x: 0, z: 43, y: 0, yaw: 0 }, { x: -42, z: 43, y: 0, yaw: 0.6 }, { x: 43, z: 43, y: 0, yaw: -0.6 },
    { x: -45, z: 12, y: 0, yaw: -1.6 }, { x: 45, z: 16, y: 0, yaw: 1.6 }, { x: -44, z: -43, y: 0, yaw: 0.7 },
    { x: 43, z: -43, y: 0, yaw: -0.7 }, { x: 15, z: -45, y: 0, yaw: 0 }, { x: -6, z: -45, y: 0, yaw: 0 },
    { x: -13, z: 42, y: 0, yaw: 0.1 }, { x: 32, z: 42, y: 0, yaw: -0.1 }, { x: -34, z: -22, y: 0, yaw: -1.2 },
  );

  const spots = [
    ['m716', 6, 42, 0], ['g36k', -10, 42, 0], ['m4a6', 43, 8, 0], ['aa14', -42, 20, 0],
    ['db30k', 20, 8, 0], ['m82a2', -28, 28, 5.2], ['m14e7', 4.5, -5, 0], ['m60e6', 36, -39, 0],
    ['rpg9', -42, -14, 0], ['mgl6', 24, -9, 0], ['kr11', 28, 27, 3.52], ['mg39', 27, -29, 5.2],
    ['m79b', -4, -5, 4.72], ['uz9', -4, -5, 0], ['svd2', 20, -36, 0], ['m1a3', -38, -32, 0],
    ['ak9u', 33, 42, 0], ['ak9sabre', 14, 32, 0], ['at7', -20, 11, 0], ['am9', 0, 31, 0],
  ];
  m.pickups.push(...spots.map(([gun, x, z, y]) => ({ gun, x, z, y })));

  m.arena([-42, -6], [-26, -12], [-18, 5], [-18, 35], [-3, 12], [10, 28], [24, 10], [40, 0],
    [40, 22], [32, -20], [12, -34], [-6, -30], [-22, -12 - 6], [-34, 30], [36, 38]);

  m.sign({ x: 0, y: 5.02, z: 1.26, ry: 0, w: 6.2, h: 1.0, text: 'PIER 13', sub: 'PORT AUTHORITY · NIGHT SHIFT', fg: '#ffd166', bg: '#120e22', accent: '#ff4d6d', style: 'neon' });
  m.sign({ x: 24.14, y: 3.66, z: 27, ry: -Math.PI / 2, w: 4.4, h: 0.86, text: 'NOODLES 24H', sub: '40% FEWER QUESTIONS', fg: '#ff6bd6', bg: '#160c22', accent: '#4de8ff', style: 'neon' });
  m.sign({ x: -20, y: 6.7, z: -48.94, ry: 0, w: 11, h: 2.9, text: 'DOCKYARD 9', sub: 'NO SLEEP · NO SAFETY · NO PROBLEM', fg: '#4de8ff', bg: '#0c1024', accent: '#ff4d9d', style: 'neon' });
  // Side signs on the warehouse (east and west walls, near the top)
  m.sign({ x: 9.26, y: 3.7, z: -8.2, ry: Math.PI / 2, w: 3.6, h: 0.72, text: 'CARGO · 13', sub: '', fg: '#ffe066', bg: '#1a1f2e', accent: '#4de8ff', style: 'neon' });

  m.props.push(
    { type: 'crane', x: 66, z: -26, h: 26, color: '#ffb347', rot: 0 }, { type: 'crane', x: -66, z: 30, h: 24, color: '#4de8ff', rot: Math.PI },
    { type: 'ship', x: 72, z: 18, rot: 0.1 },
    { type: 'containerstack', x: 60, z: 6, count: 3 }, { type: 'containerstack', x: -60, z: -30, count: 2 },
    { type: 'light', x: 0, y: 6.4, z: 6.2, color: 0xffa64d, intensity: 70, distance: 34 },
    { type: 'light', x: -15, y: 6.0, z: -16, color: 0x4de8ff, intensity: 55, distance: 28 },
    { type: 'light', x: 21, y: 5.6, z: 18, color: 0xff4fd8, intensity: 55, distance: 28 },
    { type: 'light', x: 26.2, y: 3.6, z: 27, color: 0xffb347, intensity: 40, distance: 22 },
    { type: 'light', x: -27, y: 6.0, z: 24, color: 0x4de8ff, intensity: 45, distance: 26 },
    { type: 'light', x: 28, y: 6.0, z: -25, color: 0xff4d6d, intensity: 45, distance: 26 },
  );
  return m;
}

const RAW_BUILDERS = [buildDustbowl, buildFrostbite, buildNeonDocks];
const CACHE = [];

function normalize(raw) {
  const m = raw.meta;
  const def = {
    ...m,
    blocks: raw.blocks,
    boxes: raw.blocks.map((b) => ({
      minX: b.x - b.w / 2, maxX: b.x + b.w / 2,
      minY: b.y, maxY: b.y + b.h,
      minZ: b.z - b.d / 2, maxZ: b.z + b.d / 2,
      mat: b.mat, kind: b.kind,
      x: b.x, y: b.y, z: b.z, w: b.w, h: b.h, d: b.d,
    })),
    jumpPads: raw.jumpPads.map((p, i) => ({ id: i, ...p })),
    spawnPoints: raw.spawnPoints,
    pickups: raw.pickups.map((p, i) => {
      const gun = MAP_WEAPONS.find((w) => w.id === p.gun);
      return { index: i, gun: p.gun, x: p.x, y: p.y, z: p.z, respawn: gun ? gun.respawn : 20 };
    }),
    signs: raw.signs,
    props: raw.props,
    navPoints: raw.navPoints,
  };
  return def;
}

export function getMap(id) {
  if (!CACHE[id]) CACHE[id] = normalize(RAW_BUILDERS[id]());
  return CACHE[id];
}

export const MAP_INFO = [
  { id: 0, name: 'FOB Dustbowl', short: 'DUSTBOWL', theme: 'desert', subtitle: 'Desert outpost at golden hour', blurb: 'Container yard, command post and a watchtower. High ground is king.' },
  { id: 1, name: 'Frostbite Ridge', short: 'FROSTBITE', theme: 'snow', subtitle: 'Alpine supply depot in crisp daylight', blurb: 'A central depot, radar platform and wind-scoured lanes.' },
  { id: 2, name: 'Neon Docks', short: 'NEON DOCKS', theme: 'neon', subtitle: 'Rain-soaked harbour at 02:40', blurb: 'Brick warehouse, neon signs and a noodle kiosk that never closes.' },
];

export function mapSummary(id) {
  const m = getMap(id);
  return { id: m.id, name: m.name, short: m.short, theme: m.theme, subtitle: m.subtitle, blurb: m.blurb };
}
