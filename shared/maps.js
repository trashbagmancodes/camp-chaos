// CAMP CHAOS — map layouts. Pure data, shared by server physics and client renderer.
import { MAP_WEAPONS } from './weapons.js';

export const BOUNDS = 49;
export const MAP_COUNT = 5;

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
    blurb: 'A packed outpost of sheds, containers and alleys. Tight sightlines, heavy cover, and a watchtower over it all.',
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

  // Extra cover and buildings: break the long lanes into tight alleys and courtyards.
  m.building({ x: -22, z: 36, w: 10, d: 7, h: 3.4, mat: 'wood', roof: 'roof', doors: { s: 0, e: 0 }, windows: true });
  m.building({ x: 17, z: 17, w: 8, d: 6, h: 3.4, mat: 'concrete', roof: 'roof', doors: { e: 0, w: 0 }, windows: true });
  m.building({ x: 23, z: -40, w: 11, d: 7, h: 3.5, mat: 'brick', roof: 'roof', doors: { s: 0, e: 0 }, windows: true });
  m.building({ x: -4, z: -39, w: 8, d: 6.5, h: 3.3, mat: 'concrete', roof: 'roof', doors: { e: 0, s: 0 }, windows: true });
  m.building({ x: 42, z: 25, w: 8, d: 7, h: 3.4, mat: 'metal', roof: 'roof', doors: { w: 0, n: 0 }, windows: true });
  m.building({ x: -42, z: -6, w: 8, d: 8, h: 3.4, mat: 'concrete', roof: 'roof', doors: { e: 0, s: 0 }, windows: true });
  m.container(20, -24, 'container_blue', 'h', 0);
  m.container(44, -26, 'container_green', 'h', 0);
  m.container(42, -34, 'container_red', 'v', 0);
  m.container(-16, -8, 'container_rust', 'v', 0);
  m.container(-43, 14, 'container_teal', 'v', 0);
  m.container(4, 28, 'container_yellow', 'h', 0);
  m.container(38, -2, 'container_red', 'v', 0);
  m.container(36, 8, 'container_orange', 'h', 0);
  m.sandbags(28, 3, 'h', 4.0);
  m.sandbags(20, 33, 'v', 4.0);
  m.barrier(21, -32, 'v');   // clear of the barracks door
  m.barrier(-14, 30, 'h');
  m.barrier(8, -22, 'h');
  m.barrier(44, 17, 'v');
  m.crateStack(-11, -31, 2); // clear of the checkpoint door
  m.crateStack(24, -20, 1);
  m.crateStack(36, 31, 1);
  m.crateStack(-36, 18, 2);
  m.crateStack(-20, -32, 1);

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
  m.arena([-40, 12], [-22, 8], [-10, 22], [8, 22], [24, 20], [42, 2], [35, 36], [25, -24],
    [10, -20], [6, -36], [-8, -32], [-12, -15], [-38, 15], [-10, 34], [26, 30], [-34, 44],
    [-46, 32], [44, 10], [30, 12], [-30, -6], [-28, -36], [0, 14], [12, 4], [-4, 44], [37, -13]);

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
    blurb: 'A central depot, a radar platform and a maze of snow huts, containers and walls. Snow crunches. Ranking officers still shout.',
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
  m.crateStack(39, 11, 1);  // beside the fuel office, not in front of its door
  m.barrier(-24, 11, 'h');
  m.barrier(24, 12, 'h');
  m.sandbags(-21, 37, 'h', 4.6, 'snowwall');
  m.sandbags(40, -8, 'v', 4.0, 'snowwall');
  m.crateStack(-39, -8, 2);
  m.barrier(40, 22, 'v');
  m.sandbags(12, -34, 'h', 4.0, 'snowwall');
  m.crateStack(-6, -40, 1);
  m.barrier(-13, -26, 'v');

  // Extra cover and buildings: turn the open snowfields into tight lanes.
  m.building({ x: -7, z: -33.5, w: 8.5, d: 6.5, h: 3.4, mat: 'wood', roof: 'snowroof', doors: { s: 0, e: 0 }, windows: true });
  m.building({ x: 43, z: 1, w: 7, d: 8, h: 3.4, mat: 'metal', roof: 'snowroof', doors: { w: 0, s: 0 }, windows: true });
  m.building({ x: -24, z: 42, w: 9, d: 5, h: 3.3, mat: 'wood', roof: 'snowroof', doors: { s: 0, e: 0 }, windows: true });
  m.building({ x: 10, z: 15, w: 8, d: 6.5, h: 3.4, mat: 'wood', roof: 'snowroof', doors: { n: 0, w: 0 }, windows: true });
  m.building({ x: -41, z: 22, w: 8, d: 8, h: 3.3, mat: 'wood', roof: 'snowroof', doors: { e: 0, n: 0 }, windows: true });
  m.container(36, -20, 'container_blue', 'v', 0);
  m.container(-2, 16, 'container_red', 'h', 0);
  m.container(38, 31.5, 'container_teal', 'v', 0);
  m.container(-44, 31, 'container_yellow', 'h', 0);
  m.container(0, -41, 'container_green', 'h', 0);
  m.container(-31, -37, 'container_rust', 'h', 0);
  m.crateStack(28, -6, 2);
  m.crateStack(-30, -4, 2);
  m.crateStack(13, -30, 1);
  m.sandbags(30, 4, 'v', 4.0, 'snowwall');
  m.sandbags(-18, 31, 'v', 4.0, 'snowwall');
  m.sandbags(20, 24, 'h', 4.0, 'snowwall');
  m.barrier(-30, -10, 'h');
  m.barrier(10, -26, 'v');
  m.barrier(44, -22, 'h');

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

  m.arena([-35, 14], [-20, 8], [-14, 32], [-2, 12], [18, 11], [20, 8], [40, 16], [42, 32],
    [20, -10], [6, -34], [-8, -28], [-22, -24], [-36, -6], [26, 14],
    [-26, -10], [4, -28], [44, -10], [-12, -14], [28, 38], [-2, 36], [-28, 15]);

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
    blurb: 'A brick warehouse, stacked containers, a maze of sheds and a noodle kiosk that never closes. Neon makes every tracer look cooler.',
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

  // Extra cover and buildings: cram the docks with sheds, stacks and walls.
  m.building({ x: 1, z: -37, w: 10, d: 8, h: 3.6, mat: 'brick', roof: 'roofdark', doors: { s: 0, e: 0, w: 0 }, windows: true });
  m.building({ x: 38, z: -26, w: 9, d: 10, h: 3.6, mat: 'metal', roof: 'roofdark', doors: { w: 0, n: 0 }, windows: true });
  m.building({ x: 42, z: 23, w: 8, d: 9, h: 3.6, mat: 'brick', roof: 'roofdark', doors: { w: 0, n: 0 }, windows: true });
  m.building({ x: -14, z: 30, w: 10, d: 5, h: 3.3, mat: 'metal', roof: 'roofdark', doors: { n: 0, e: 0 }, windows: true });
  m.building({ x: -33, z: 12, w: 10, d: 8, h: 3.5, mat: 'brick', roof: 'roofdark', doors: { n: 0, s: 0 }, windows: true });
  m.container(18, 24, 'container_teal', 'h', 0);
  m.container(6, 10, 'container_yellow', 'h', 0);
  m.container(-16, -22, 'container_blue', 'v', 0);
  m.container(-22, -32, 'container_rust', 'h', 0);
  m.container(6, -28, 'container_green', 'h', 0);
  m.container(34, 14, 'container_orange', 'v', 0);
  m.container(-39, 34, 'container_red', 'h', 0);
  m.container(-24, 40, 'container_teal', 'v', 0);
  m.container(-14, -14, 'container_blue', 'v', 0);
  m.crateStack(-10, -24, 2);
  m.crateStack(30, -4, 2);
  m.crateStack(-45, 16, 1);
  m.crateStack(36, 31, 1);
  m.sandbags(26, 15, 'h', 4.0, 'darkwall');
  m.sandbags(-14, 12, 'v', 3.6, 'darkwall');
  m.sandbags(-30, -10, 'h', 4.0, 'darkwall');
  m.barrier(-2, -16, 'v');
  m.barrier(20, -30, 'h');

  // Jump pads
  m.pad(17, -19, 0, 9.63, -9.63, 18.5);     // NE container stack
  m.pad(20, 18, 0, 7.62, 8.573, 17.0);      // kiosk roof
  m.pad(0, 22, 0, 0, 0, 20.0);              // vertical boost, south centre
  m.pad(-18, 19, 0, -9.63, 8.67, 18.5);     // SW container stack

  // The north-west spawn moved from (-6,-45) to (-10,-45) to stay clear of the customs house.
  m.spawnPoints.push(
    { x: 0, z: 43, y: 0, yaw: 0 }, { x: -42, z: 43, y: 0, yaw: 0.6 }, { x: 43, z: 43, y: 0, yaw: -0.6 },
    { x: -45, z: 12, y: 0, yaw: -1.6 }, { x: 45, z: 16, y: 0, yaw: 1.6 }, { x: -44, z: -43, y: 0, yaw: 0.7 },
    { x: 43, z: -43, y: 0, yaw: -0.7 }, { x: 15, z: -45, y: 0, yaw: 0 }, { x: -10, z: -45, y: 0, yaw: 0 },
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
    [43, 32], [32, -20], [12, -34], [-6, -30], [-22, -18], [-34, 30], [36, 38],
    [10, 18], [-10, 4], [14, -6], [28, -10], [30, 36], [-28, 36], [-30, -2], [14, 36], [28, -36]);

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

// ============================================================================
// MAP 4 — WAREHOUSE 13 (industrial storage hall, overcast afternoon)
// ============================================================================
function buildWarehouse() {
  const m = makeDef({
    id: 3, name: 'Warehouse 13', short: 'WAREHOUSE', theme: 'warehouse', bounds: BOUNDS,
    subtitle: 'Ironline Storage · Bay 13 · Night shift, no supervisor',
    blurb: 'A huge warehouse of partition walls, shelf aisles and narrow loading doors. Every room has a chokepoint; the roof bays are the high ground.',
    sky: { top: '#3a4a5e', mid: '#8294a6', bottom: '#d8c6a8', fog: '#9aa4ac', fogNear: 50, fogFar: 185, sun: '#ffe2bb' },
  });
  m.perimeter('darkwall', 3.8);

  // Outer shell: tall steel walls with loading-bay gaps on all four sides.
  const SH = 7.2;
  m.wall('x', -38, -40, 40, 0.7, 0, SH, 'metal', [
    { at: -26, width: 3.6, type: 'door' }, { at: -8, width: 3.2, type: 'door' },
    { at: 8, width: 3.2, type: 'door' }, { at: 26, width: 3.6, type: 'door' },
  ]);
  m.wall('x', 38, -40, 40, 0.7, 0, SH, 'metal', [
    { at: -26, width: 3.6, type: 'door' }, { at: 0, width: 3.8, type: 'door' },
    { at: 14, width: 3.4, type: 'door' }, { at: 27, width: 3.6, type: 'door' },
  ]);
  m.wall('z', -40, -38, 38, 0.7, 0, SH, 'metal', [
    { at: -12, width: 4.2, type: 'door' }, { at: 8, width: 3.4, type: 'door' }, { at: 27, width: 3.4, type: 'door' },
  ]);
  m.wall('z', 40, -38, 38, 0.7, 0, SH, 'metal', [
    { at: -20, width: 3.4, type: 'door' }, { at: -2, width: 3.4, type: 'door' },
    { at: 17, width: 3.6, type: 'door' }, { at: 30, width: 3.4, type: 'door' },
  ]);
  // Two roof bays over the side aisles; the centre spine is an open skylight.
  m.add(-27, 0, 26, 76, SH, 0.4, 'roof', 'roof');
  m.add(27, 0, 26, 76, SH, 0.4, 'roof', 'roof');

  // West and east bay partition grid: every room opens through narrow doors.
  const IH = 4.2, IT = 0.5;
  m.wall('z', -27, -37.6, -24, IT, 0, IH, 'concrete', [{ at: -30, width: 3.0, type: 'door' }]);
  m.wall('z', -27, -24, -8, IT, 0, IH, 'brick', [{ at: -16, width: 3.0, type: 'door' }]);
  m.wall('z', -27, -8, 8, IT, 0, IH, 'brick', [{ at: 0, width: 3.0, type: 'door' }]);
  m.wall('z', -27, 8, 24, IT, 0, IH, 'concrete', [{ at: 16, width: 3.0, type: 'door' }]);
  m.wall('z', 27, -37.6, -24, IT, 0, IH, 'concrete', [{ at: -31, width: 3.0, type: 'door' }]);
  m.wall('z', 27, -24, -8, IT, 0, IH, 'brick', [{ at: -16, width: 3.0, type: 'door' }]);
  m.wall('z', 27, -8, 8, IT, 0, IH, 'brick', [{ at: 0, width: 3.0, type: 'door' }]);
  m.wall('z', 27, 8, 24, IT, 0, IH, 'concrete', [{ at: 16, width: 3.0, type: 'door' }]);
  m.wall('z', 27, 24, 37.6, IT, 0, IH, 'brick', [{ at: 31, width: 3.0, type: 'door' }]);

  m.wall('x', -24, -37.6, -14.2, IT, 0, IH, 'brick', [{ at: -34, width: 2.8, type: 'door' }, { at: -20.5, width: 2.8, type: 'door' }]);
  m.wall('x', -24, 14.2, 37.6, IT, 0, IH, 'brick', [{ at: 20.5, width: 2.8, type: 'door' }, { at: 34, width: 2.8, type: 'door' }]);
  m.wall('x', -8, -37.6, -14.2, IT, 0, IH, 'concrete', [{ at: -34, width: 2.8, type: 'door' }, { at: -20.5, width: 2.8, type: 'door' }]);
  m.wall('x', -8, 14.2, 37.6, IT, 0, IH, 'concrete', [{ at: 20.5, width: 2.8, type: 'door' }, { at: 33.5, width: 2.8, type: 'door' }]);
  m.wall('x', 8, -37.6, -14.2, IT, 0, IH, 'brick', [{ at: -34, width: 2.8, type: 'door' }, { at: -20.5, width: 2.8, type: 'door' }]);
  m.wall('x', 8, 14.2, 37.6, IT, 0, IH, 'brick', [{ at: 20.5, width: 2.8, type: 'door' }, { at: 34, width: 2.8, type: 'door' }]);
  // The south-west cross wall stops short, leaving a 6 m side opening beside the spine.
  m.wall('x', 24, -37.6, -21, IT, 0, IH, 'concrete', [{ at: -34, width: 2.8, type: 'door' }]);
  m.wall('x', 24, 14.2, 37.6, IT, 0, IH, 'brick', [{ at: 20.5, width: 2.8, type: 'door' }, { at: 33.5, width: 2.8, type: 'door' }]);

  // Centre spine: staggered walls with tight doors and an office cage.
  m.wall('x', -31, -13.8, 0, IT, 0, IH, 'concrete');
  m.wall('x', -31, 5, 13.8, IT, 0, IH, 'concrete');
  m.wall('x', -20, -13.8, 13.8, IT, 0, IH, 'brick', [{ at: -7, width: 2.8, type: 'door' }, { at: 6.5, width: 2.8, type: 'door' }]);
  m.wall('x', -6, -13.8, 13.8, IT, 0, IH, 'concrete', [{ at: -2.5, width: 2.8, type: 'door' }, { at: 8.5, width: 2.6, type: 'door' }]);
  m.wall('x', 8, -13.8, 13.8, IT, 0, IH, 'brick', [{ at: 1.5, width: 3.0, type: 'door' }]);
  m.wall('x', 22, -13.8, 13.8, IT, 0, IH, 'concrete', [{ at: -5, width: 2.8, type: 'door' }, { at: 7, width: 2.8, type: 'door' }]);
  m.building({ x: 0, z: 15, w: 9, d: 6, h: 3.6, mat: 'brick', roof: 'roof', doors: { n: 0, s: 0 }, windows: false });
  m.stairsMeet(4.35, 15, 'w', 2.0, 3.92, 'metal');

  // Shelf racks double as extra walls and make narrow stock aisles.
  m.add(-36, -31, 0.9, 7.2, 0, 3.0, 'metal', 'wall');
  m.add(-31.5, -31, 0.9, 7.2, 0, 3.0, 'metal', 'wall');
  m.add(31.5, -31, 0.9, 7.2, 0, 3.0, 'metal', 'wall');
  m.add(36, -31, 0.9, 7.2, 0, 3.0, 'metal', 'wall');
  m.add(-33.5, -19.5, 8.6, 0.9, 0, 3.0, 'metal', 'wall');
  m.add(33.5, -13, 0.9, 6.0, 0, 3.0, 'metal', 'wall');
  m.add(-35, 20, 7.0, 0.9, 0, 3.0, 'metal', 'wall');
  m.add(31.5, 19.5, 0.9, 5.0, 0, 3.0, 'metal', 'wall');
  m.add(36.5, 0, 0.9, 6.0, 0, 3.0, 'metal', 'wall');
  m.add(-34, 31, 0.9, 6.5, 0, 3.0, 'metal', 'wall');
  m.add(-23, 31, 0.9, 6.5, 0, 3.0, 'metal', 'wall');

  // Crates, containers and barriers cut the remaining rooms into pieces.
  m.crateStack(2.5, -31, 2);
  m.container(-8.5, -26, 'container_red', 'h', 0);
  m.crateStack(9, -27, 2);
  m.crateStack(-10, 3, 1);
  m.barrier(10, 3, 'v');
  m.container(-8, 33, 'container_orange', 'h', 0);
  m.crateStack(8, 33, 2);
  m.crateStack(20.5, 34, 2);
  m.barrier(35, 28, 'h');
  m.crateStack(-28.5, 31, 2);
  m.crateStack(36, 33, 1);
  // Outside ring cover and loading-dock clutter
  m.container(-44.3, 10, 'container_teal', 'v', 0);
  m.container(44.3, -10, 'container_yellow', 'v', 0);
  m.crateStack(-44.5, 36, 2);
  m.crateStack(44.5, 38, 1);
  m.barrier(-14, 44.6, 'h');
  m.barrier(14, -44.6, 'h');
  m.crateStack(-28, -44.5, 1);
  m.sandbags(28, 44.6, 'h', 4.0);

  // Jump pads
  m.pad(-45, -12, 0, 9.71, 0, 25.0);           // high arc over the west roof edge
  m.pad(0, 28, 0, 0, -12.89, 17.0);            // south hall onto the office roof
  m.pad(0, -13, 0, 0, 0, 20.0);                // vertical boost in the centre spine

  // Spawns
  m.spawnPoints.push(
    { x: 0, z: 45, y: 0, yaw: 0 }, { x: -36, z: 45, y: 0, yaw: 0.4 }, { x: 36, z: 45, y: 0, yaw: -0.4 },
    { x: 0, z: -45, y: 0, yaw: 0 }, { x: -36, z: -45, y: 0, yaw: 0.4 }, { x: 36, z: -45, y: 0, yaw: -0.4 },
    { x: -45, z: 22, y: 0, yaw: -1.4 }, { x: -45, z: -2, y: 0, yaw: -1.5 }, { x: -45, z: -28, y: 0, yaw: -1.6 },
    { x: 45, z: 22, y: 0, yaw: 1.4 }, { x: 45, z: -2, y: 0, yaw: 1.5 }, { x: 45, z: -28, y: 0, yaw: 1.6 },
  );

  const spots = [
    ['m716', 4, 35, 0], ['g36k', -6, -34, 0], ['m4a6', 6, -35, 0], ['aa14', -31, 35, 0],
    ['db30k', 33, -19, 0], ['m82a2', 0, 15, 3.92], ['m14e7', -31, -14.5, 0], ['m60e6', 24, 4, 0],
    ['rpg9', -34, 4, 0], ['mgl6', 17.5, -15, 0], ['kr11', -21, 12.5, 0], ['mg39', -23, 4.5, 0],
    ['m79b', 24, 12, 0], ['uz9', 33.8, -30, 0], ['svd2', -20.5, -12, 0], ['m1a3', 32, 4.5, 0],
    ['ak9u', -34, 17, 0], ['ak9sabre', 35.5, 13, 0], ['at7', -33.8, -30, 0], ['am9', -29.5, -12, 7.6],
  ];
  m.pickups.push(...spots.map(([gun, x, z, y]) => ({ gun, x, z, y })));

  // Navigation points for bots (outside ring + every room and main chokepoint)
  m.arena(
    [0, 44], [-36, 44], [36, 44], [0, -44], [-36, -44], [36, -44],
    [-44, 14], [-44, -6], [-44, -32], [44, 14], [44, 0], [44, -32],
    [2.5, -34], [2.5, -28], [-33.8, -26], [-35, -15.5], [-22, -18], [-21, 0], [-21, 17], [-32, 12],
    [-38, 30], [-25.5, 36], [-17, 32], [0, -23], [-4, -13], [4, -13], [0, 1], [-4, 25], [-2, 36.5], [12, 30],
    [-9, 15], [11, 17], [21, 0], [31, 1], [22, 19], [36, 20], [21, -20], [34, -21], [16, 28], [24.5, 35], [33, 34],
  );

  m.sign({ x: 20.5, y: 3.5, z: 38.37, ry: 0, w: 7.2, h: 1.25, text: 'WAREHOUSE 13', sub: 'STAFF ONLY · FORKLIFT BAY 2', fg: '#f2e7c8', bg: '#2f3a33', accent: '#e0a23a', style: 'stencil' });
  m.sign({ x: -8.5, y: 3.2, z: -5.73, ry: 0, w: 4.6, h: 0.72, text: 'LOADING BAY', sub: 'MIND THE FORKLIFTS', fg: '#1d1a12', bg: '#e7b21c', accent: '#1c1c1c', style: 'stencil' });
  m.sign({ x: -5.5, y: 3.25, z: 7.72, ry: Math.PI, w: 4.4, h: 0.72, text: 'AISLE 7 · EXIT', sub: 'NO RUNNING · NO PARKING', fg: '#f2e7c8', bg: '#3f4a37', accent: '#e0a23a', style: 'stencil' });
  m.sign({ x: 20, y: 6.6, z: -48.94, ry: 0, w: 11, h: 2.8, text: 'IRONLINE STORAGE', sub: 'IF YOU CAN READ THIS · TAKE COVER', fg: '#f0e4c2', bg: '#27313b', accent: '#e0a23a', style: 'billboard' });

  m.props.push(
    { type: 'watertower', x: -62, z: 30 }, { type: 'truck', x: 60, z: 30, rot: 1.2, color: '#7a6a4e' },
    { type: 'fuel', x: 62, z: -24 }, { type: 'guardtower', x: -60, z: -38 },
    { type: 'light', x: -37.5, y: 5.8, z: -15.5, color: 0xffc47a, intensity: 32, distance: 19 },
    { type: 'light', x: -37.5, y: 5.8, z: 15, color: 0xffc47a, intensity: 32, distance: 19 },
    { type: 'light', x: 37.5, y: 5.8, z: -15.5, color: 0xd8e6ff, intensity: 32, distance: 19 },
    { type: 'light', x: 37.5, y: 5.8, z: 15.5, color: 0xffd08a, intensity: 32, distance: 19 },
    { type: 'light', x: 0, y: 5.2, z: 34.5, color: 0xffb668, intensity: 22, distance: 16 },
    { type: 'light', x: 0, y: 5.2, z: -34.5, color: 0xffb668, intensity: 22, distance: 16 },
  );
  return m;
}

// ============================================================================
// MAP 5 — PEBBLE RIDGE COUNTRY CLUB (lush grounds, bright morning)
// ============================================================================
function buildCountryClub() {
  const m = makeDef({
    id: 4, name: 'Pebble Ridge Club', short: 'COUNTRY CLUB', theme: 'club', bounds: BOUNDS,
    subtitle: 'Pebble Ridge Country Club · Est. 1924 · Members only',
    blurb: 'A sunny clubhouse full of rooms and hallways, ringed by a walled garden, a patio and a hedge maze. Fight from the bar to the ballroom, then out to the grounds.',
    sky: { top: '#2b74bd', mid: '#8ec5e8', bottom: '#e6f3f2', fog: '#d4e6e0', fogNear: 65, fogFar: 230, sun: '#fff6dd' },
  });
  m.perimeter('clubwall', 3.0);

  // Clubhouse shell: 42 x 24 m with a door on every side.
  const BH = 4.4;
  m.building({ x: -2, z: -10, w: 42, d: 24, h: BH, mat: 'clubwall', roof: 'roofclub', doors: { s: 2, n: 3, w: 4, e: -5 }, windows: true, doorW: 2.8 });
  // Outside stone stairs up the east wall to the rooftop.
  m.stairsMeet(18.85, -8.5, 'w', 2.4, 4.72, 'clubwall');

  // Interior partitions: lobby, two corridors, bar, dining rooms, kitchen, pantry and ballroom.
  const IH = BH, IT = 0.4, T0 = 0.4, T1 = 21.8;
  m.wall('z', -9, -T1, T1, IT, 0, IH, 'clubwall', [{ at: -16, width: 2.6, type: 'door' }, { at: -3.5, width: 2.6, type: 'door' }]);
  m.wall('z', 7, -T1, T1, IT, 0, IH, 'clubwall', [{ at: -16, width: 2.6, type: 'door' }, { at: -3.5, width: 2.6, type: 'door' }]);
  m.wall('x', -12, -8.8, 6.8, IT, 0, IH, 'clubwall', [{ at: -1, width: 2.6, type: 'door' }, { at: 4, width: 2.4, type: 'door' }]);
  m.wall('x', -17.5, -8.8, 6.8, IT, 0, IH, 'clubwall', [{ at: 1, width: 2.6, type: 'door' }]);
  // West wing
  m.wall('x', -10, -22.8, -9.2, IT, 0, IH, 'clubwall', [{ at: -19, width: 2.8, type: 'door' }, { at: -13, width: 2.6, type: 'door' }]);
  m.wall('z', -16, -T1, -10.2, IT, 0, IH, 'clubwall', [{ at: -16, width: 2.6, type: 'door' }]);
  // East wing
  m.wall('x', -11, 7.2, 18.8, IT, 0, IH, 'clubwall', [{ at: 10.5, width: 2.6, type: 'door' }, { at: 16, width: 2.6, type: 'door' }]);
  m.wall('z', 13, -T1, -11.2, IT, 0, IH, 'clubwall', [{ at: -16.5, width: 2.6, type: 'door' }]);
  // Furniture and counters as interior cover
  m.add(-14, -2.5, 5.0, 1.0, 0, 1.15, 'wood', 'crate');
  m.add(2, -6, 2.2, 1.0, 0, 1.0, 'wood', 'crate');
  m.add(10, -20.5, 4.0, 1.0, 0, 1.0, 'metal', 'crate');
  m.add(15, -2.5, 3.6, 1.0, 0, 1.05, 'wood', 'crate');

  // Patio south-east of the clubhouse: low stone walls with four gates.
  m.wall('x', 4, 21, 42, 0.55, 0, 1.25, 'clubwall', [{ at: 25, width: 2.6, type: 'door' }, { at: 34, width: 2.6, type: 'door' }]);
  m.wall('x', 14, 21, 42, 0.55, 0, 1.25, 'clubwall', [{ at: 27, width: 2.6, type: 'door' }, { at: 36, width: 2.6, type: 'door' }]);
  m.wall('z', 21, 4.3, 13.7, 0.55, 0, 1.25, 'clubwall', [{ at: 9, width: 2.6, type: 'door' }]);
  m.wall('z', 42, 4.3, 13.7, 0.55, 0, 1.25, 'clubwall', [{ at: 9, width: 2.6, type: 'door' }]);
  // Patio tables (solid blocks + props added below)
  m.add(26, 8, 1.6, 1.6, 0, 0.85, 'wood', 'crate');
  m.add(37, 8, 1.6, 1.6, 0, 0.85, 'wood', 'crate');

  // Hedge garden: tall clipped hedges split the grounds into rooms with doors.
  const HH = 2.5, HT = 1.0;
  m.wall('z', -6, 3.0, 20, HT, 0, HH, 'hedge', [{ at: 7, width: 2.8, type: 'door' }, { at: 16.5, width: 2.8, type: 'door' }]);
  m.wall('z', 6, 3.0, 20, HT, 0, HH, 'hedge', [{ at: 8.5, width: 2.8, type: 'door' }, { at: 16, width: 3.0, type: 'door' }]);
  // West garden
  m.wall('x', 12, -44, -6.5, HT, 0, HH, 'hedge', [{ at: -37, width: 2.8, type: 'door' }, { at: -21, width: 2.8, type: 'door' }]);
  m.wall('x', 24, -44, -6.5, HT, 0, HH, 'hedge', [{ at: -35, width: 2.8, type: 'door' }, { at: -20, width: 2.8, type: 'door' }]);
  m.wall('z', -27, 12, 24, HT, 0, HH, 'hedge', [{ at: 18, width: 2.8, type: 'door' }]);
  m.wall('z', -16, 24, 38, HT, 0, HH, 'hedge', [{ at: 28, width: 2.8, type: 'door' }]);
  m.wall('x', 33, -44, -16, HT, 0, HH, 'hedge', [{ at: -25, width: 2.8, type: 'door' }]);
  // East garden
  m.wall('x', 24, 6.5, 44, HT, 0, HH, 'hedge', [{ at: 10, width: 2.8, type: 'door' }, { at: 21, width: 2.8, type: 'door' }, { at: 39, width: 2.8, type: 'door' }]);
  m.wall('z', 30, 14.5, 24, HT, 0, HH, 'hedge', [{ at: 19, width: 2.8, type: 'door' }]);
  m.wall('z', 14, 24, 38, HT, 0, HH, 'hedge', [{ at: 30, width: 2.8, type: 'door' }]);
  m.wall('z', 28, 24, 38, HT, 0, HH, 'hedge', [{ at: 31, width: 2.8, type: 'door' }]);
  // Back garden behind the clubhouse
  m.wall('x', -30, -44, 44, HT, 0, HH, 'hedge', [{ at: -37, width: 2.8, type: 'door' }, { at: -15, width: 2.8, type: 'door' }, { at: -1, width: 2.8, type: 'door' }, { at: 10, width: 2.8, type: 'door' }, { at: 20, width: 2.8, type: 'door' }, { at: 39, width: 2.8, type: 'door' }]);
  m.wall('z', -22, -30, -22, HT, 0, HH, 'hedge', [{ at: -26, width: 2.8, type: 'door' }]);
  m.wall('z', 24, -30, -22, HT, 0, HH, 'hedge', [{ at: -26, width: 2.8, type: 'door' }]);

  // Low planters flank the central lawn path; a raised fountain anchors the south lawn.
  m.add(-4, 16.5, 2.4, 1.2, 0, 1.1, 'clubwall', 'barrier');
  m.add(4, 18.5, 2.4, 1.2, 0, 1.1, 'clubwall', 'barrier');
  m.add(0, 22, 3.6, 3.6, 0, 1.0, 'clubwall', 'barrier');
  // Pool house / cart barn in the south-east garden
  m.building({ x: 35, z: 32, w: 9, d: 7, h: 3.2, mat: 'wood', roof: 'roofclub', doors: { w: 0, n: 0 }, windows: true });

  // Jump pads
  m.pad(0, 12, 0, 0, -18.19, 17.2);          // central lawn onto the clubhouse roof
  m.pad(22, 32, 0, 15.74, 0, 15.0);          // east garden onto the cart barn roof
  m.pad(-34, 30, 0, 0, 0, 20.0);             // vertical boost in the south-west garden

  // Spawns
  m.spawnPoints.push(
    { x: 0, z: 45, y: 0, yaw: 0 }, { x: -34, z: 45, y: 0, yaw: 0.4 }, { x: 34, z: 45, y: 0, yaw: -0.4 },
    { x: 0, z: -45, y: 0, yaw: 0 }, { x: -34, z: -45, y: 0, yaw: 0.4 }, { x: 34, z: -45, y: 0, yaw: -0.4 },
    { x: -45, z: 24, y: 0, yaw: -1.2 }, { x: -45, z: 4, y: 0, yaw: -1.4 }, { x: -45, z: -26, y: 0, yaw: -1.5 },
    { x: 45, z: 24, y: 0, yaw: 1.2 }, { x: 45, z: 4, y: 0, yaw: 1.4 }, { x: 45, z: -26, y: 0, yaw: 1.5 },
  );

  const spots = [
    ['m716', -5, -8, 0], ['g36k', -11.5, 0.5, 0], ['m4a6', 15, -7, 0], ['aa14', -20, -12.5, 0],
    ['db30k', -12, -18.5, 0], ['m82a2', -10, -10, 4.72], ['m14e7', 10, -14, 0], ['m60e6', 16.5, -19, 0],
    ['rpg9', 5.5, -15, 0], ['mgl6', -6, -20, 0], ['kr11', -36, 16, 0], ['mg39', -22, 18, 0],
    ['m79b', -22, 26.5, 0], ['uz9', -24, 41, 0], ['svd2', 4, 6.5, 0], ['m1a3', 10, 19.5, 0],
    ['ak9u', 31.5, 11, 0], ['ak9sabre', 36, 19, 0], ['at7', 17, 28.5, 0], ['am9', 36.5, 33.5, 3.52],
  ];
  m.pickups.push(...spots.map(([gun, x, z, y]) => ({ gun, x, z, y })));

  // Navigation points for bots (all rooms, garden cells, gates and lawns)
  m.arena(
    [-4, -7], [4, -2], [-5, -9], [2, -15], [3.5, -20.5], [-6, -20], [4.5, -20], [-19, -8], [-20, -18], [-12, -13],
    [9, -18], [16, -13.5], [10.5, -6.5], [17.5, -5],
    [3, 5], [-3, 9], [3, 15], [-12, 8], [-38, 8], [-34, 20], [-22, 21.5], [-32, 13.5], [-20, 36], [-24, 35.5],
    [31.5, 6.5], [12, 10], [13, 20], [38, 16], [10, 28], [25, 28], [41, 27], [43, 38], [0, 42], [-10, 42], [18, 42], [34, 42],
    [0, -26], [-34, -26], [34, -26], [-20, -35], [5, -35], [30, -35],
  );

  m.sign({ x: 5.5, y: 3.05, z: 2.27, ry: 0, w: 5.6, h: 0.86, text: 'PEBBLE RIDGE', sub: 'COUNTRY CLUB · EST. 1924', fg: '#f7f0dc', bg: '#1f3d2b', accent: '#c9a24a', style: 'classic' });
  m.sign({ x: -23.26, y: 3.0, z: -9.6, ry: -Math.PI / 2, w: 3.6, h: 0.72, text: 'THE 19TH HOLE', sub: 'BAR · OPEN LATE', fg: '#f7f0dc', bg: '#3a2418', accent: '#c9a24a', style: 'classic' });
  m.sign({ x: 20, y: 6.6, z: -48.94, ry: 0, w: 11, h: 2.8, text: 'PEBBLE RIDGE', sub: 'FORE! · NO DENIM · NO MERCY', fg: '#f7f0dc', bg: '#1f3d2b', accent: '#c9a24a', style: 'billboard' });

  m.props.push(
    { type: 'fountain', x: 0, z: 22, y: 1.0, scale: 1.0 },
    { type: 'patio', x: 26, z: 8, rot: 0.2 }, { type: 'patio', x: 37, z: 8, rot: -0.4 },
    { type: 'pool', x: 63, z: 8, rot: 0 }, { type: 'golfcart', x: 58, z: 40, rot: 0.4 }, { type: 'golfcart', x: -58, z: 34, rot: 2.4 },
    { type: 'flag', x: 64, z: -24 }, { type: 'flag', x: -62, z: -34 }, { type: 'flag', x: 58, z: -48 },
  );
  return m;
}

const RAW_BUILDERS = [buildDustbowl, buildFrostbite, buildNeonDocks, buildWarehouse, buildCountryClub];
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
  { id: 0, name: 'FOB Dustbowl', short: 'DUSTBOWL', theme: 'desert', subtitle: 'Desert outpost at golden hour', blurb: 'Tight alleys, packed sheds and a watchtower. High ground is king.' },
  { id: 1, name: 'Frostbite Ridge', short: 'FROSTBITE', theme: 'snow', subtitle: 'Alpine supply depot in crisp daylight', blurb: 'A central depot, radar platform and close-quarters snow lanes.' },
  { id: 2, name: 'Neon Docks', short: 'NEON DOCKS', theme: 'neon', subtitle: 'Rain-soaked harbour at 02:40', blurb: 'Brick warehouse, stacked containers and tight neon alleys.' },
  { id: 3, name: 'Warehouse 13', short: 'WAREHOUSE', theme: 'warehouse', subtitle: 'Industrial storage hall in overcast daylight', blurb: 'A maze of partition walls, shelf aisles and narrow loading doors. Roof bays give a view over the chokepoints.' },
  { id: 4, name: 'Pebble Ridge Club', short: 'COUNTRY CLUB', theme: 'club', subtitle: 'Country club and walled garden on a bright morning', blurb: 'Clubhouse rooms, a bar, a ballroom, a patio and a hedge maze outside. Long stone walls and gates make every turn a fight.' },
];

export function mapSummary(id) {
  const m = getMap(id);
  return { id: m.id, name: m.name, short: m.short, theme: m.theme, subtitle: m.subtitle, blurb: m.blurb };
}
