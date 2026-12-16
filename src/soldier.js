// Procedural soldier model with layered uniforms, headgear, gun mounts, charms and simple animation rigs.
import * as THREE from 'three';
import { getCosmetic } from '../shared/cosmetics.js';
import { mk, box, cylY, ball, ring, shadowAll } from './model_utils.js';
import { buildGunModel } from './guns.js';
import { soldierTexture } from './textures.js';

const clothMats = new Map();
function clothMat(skin, tint) {
  const key = skin.id + '|' + (tint || 'base');
  if (!clothMats.has(key)) {
    clothMats.set(key, new THREE.MeshStandardMaterial({
      map: soldierTexture(skin), color: tint || 0xffffff, roughness: 0.9, metalness: 0.02,
    }));
  }
  return clothMats.get(key);
}

function buildHelmet(helmet, skin, enemy, propellers) {
  const g = new THREE.Group();
  const type = helmet?.type || 'standard';
  const color = helmet?.color || skin.colors.b || '#4c563c';
  const baseDark = mk(hex(color), { rough: 0.55, metal: 0.2 });
  const baseLight = mk(lighten(hex(color), 0.18), { rough: 0.58, metal: 0.15 });
  const dark = mk(0x1b1d1c, { rough: 0.7, metal: 0.2 });
  const band = mk(skin.colors.c || '#7c855c', { rough: 0.8, metal: 0.05 });
  const enemyGlow = mk(0xff3b30, { emissive: 0xff2a1a, ei: 2.0, rough: 0.3, metal: 0.1 });
  const gold = mk(0xe0b23c, { rough: 0.3, metal: 0.85 });

  if (type === 'standard') {
    ball(g, 0.225, baseDark, 0, 0.085, 0, 1.0, 0.72, 1.06, 16);
    ball(g, 0.205, baseLight, 0, 0.125, 0.0, 0.88, 0.55, 0.95, 14);
    box(g, 0.34, 0.035, 0.08, baseDark, 0, 0.04, -0.185);
    box(g, 0.4, 0.04, 0.24, band, 0, 0.105, 0.06);
    box(g, 0.07, 0.13, 0.14, dark, -0.21, 0.01, 0.03);
    box(g, 0.07, 0.13, 0.14, dark, 0.21, 0.01, 0.03);
    box(g, 0.05, 0.03, 0.07, dark, 0, 0.17, -0.16);
  } else if (type === 'boonie') {
    ball(g, 0.2, baseDark, 0, 0.12, 0.0, 1.0, 0.7, 1.0, 14);
    cylY(g, 0.34, 0.35, 0.03, baseDark, 0, 0.055, 0, { seg: 18 });
    box(g, 0.4, 0.035, 0.25, band, 0, 0.115, 0.06);
    box(g, 0.06, 0.05, 0.05, mk(0x444a33), 0.21, 0.1, 0.02);
  } else if (type === 'beret') {
    const m = mk(hex(color), { rough: 0.8, metal: 0.03 });
    const b = ball(g, 0.225, m, 0.03, 0.16, 0.0, 1.12, 0.42, 1.05, 16);
    b.rotation.z = 0.22; b.rotation.x = -0.06;
    ball(g, 0.03, gold, -0.1, 0.16, -0.185, 1, 1.25, 0.5, 8);
    box(g, 0.2, 0.03, 0.05, dark, 0.04, 0.085, 0.2, { rz: 0.2 });
  } else if (type === 'bucket') {
    const m = mk(hex(color), { rough: 0.45, metal: 0.45 });
    cylY(g, 0.2, 0.185, 0.3, m, 0, 0.12, 0, { seg: 16 });
    cylY(g, 0.21, 0.21, 0.03, lightenMat(m), 0, 0.28, 0, { seg: 16 });
    cylY(g, 0.19, 0.19, 0.02, dark, 0, 0.272, 0, { seg: 16 });
    ring(g, 0.205, 0.016, dark, 0, 0.11, 0, { rx: Math.PI / 2 });
    ring(g, 0.17, 0.014, dark, 0, 0.2, 0, { rx: 0, arc: Math.PI, rz: 0.0 }).rotation.y = 0.3;
    box(g, 0.05, 0.19, 0.03, dark, 0.225, 0.12, 0.02, { rz: -0.2 });
  } else if (type === 'tactical') {
    ball(g, 0.235, baseDark, 0, 0.075, 0, 1.02, 0.86, 1.08, 16);
    box(g, 0.4, 0.06, 0.16, baseLight, 0, 0.19, -0.05);
    box(g, 0.36, 0.09, 0.09, dark, 0, 0.0, -0.17);
    const gcol = enemy ? 0xff3b30 : hex(helmet?.glow || '#ff8a2b');
    const visor = mk(gcol, { emissive: gcol, ei: enemy ? 2.0 : 1.4, rough: 0.15, metal: 0.5 });
    box(g, 0.31, 0.075, 0.035, visor, 0, 0.02, -0.215);
    box(g, 0.08, 0.12, 0.14, dark, -0.22, -0.01, 0.0);
    box(g, 0.08, 0.12, 0.14, dark, 0.22, -0.01, 0.0);
    box(g, 0.28, 0.13, 0.1, dark, 0, -0.09, -0.12);
  } else if (type === 'cowboy') {
    const m = mk(hex(color), { rough: 0.78, metal: 0.03 });
    cylY(g, 0.38, 0.41, 0.03, m, 0, 0.075, 0, { seg: 20 });
    ball(g, 0.2, m, 0, 0.15, 0.0, 1.0, 0.86, 1.02, 16);
    box(g, 0.06, 0.03, 0.14, m, 0, 0.235, 0.02);
    const b = ring(g, 0.365, 0.022, lightenMat(m), 0, 0.06, 0, { rx: Math.PI / 2 });
    b.scale.set(1, 1, 0.7);
    box(g, 0.41, 0.045, 0.24, dark, 0, 0.105, 0.05);
  } else if (type === 'propeller') {
    const m = mk(hex(color), { rough: 0.55, metal: 0.15 });
    const acc = mk(hex(helmet?.accent || '#ffd23e'), { rough: 0.45, metal: 0.25 });
    ball(g, 0.215, m, 0, 0.1, 0, 1.0, 0.72, 1.04, 16);
    box(g, 0.32, 0.03, 0.28, m, 0, 0.045, -0.04);
    box(g, 0.08, 0.03, 0.06, acc, 0, 0.11, -0.2);
    cylY(g, 0.014, 0.014, 0.1, mk(0x8a8f96, { metal: 0.7, rough: 0.3 }), 0, 0.27, 0, { seg: 6 });
    const prop = new THREE.Group(); prop.position.set(0, 0.32, 0);
    box(prop, 0.46, 0.018, 0.075, acc, 0, 0, 0);
    box(prop, 0.075, 0.018, 0.46, acc, 0, 0, 0);
    ball(prop, 0.035, mk(0x2a2d30), 0, 0, 0, 1, 0.8, 1, 8);
    g.add(prop); propellers.push({ mesh: prop, speed: 9 });
  }

  // Enemy issue red goggles and glow, so enemies read instantly at range.
  if (enemy && type !== 'tactical') {
    box(g, 0.3, 0.075, 0.06, dark, 0, 0.015, -0.16);
    box(g, 0.11, 0.045, 0.02, enemyGlow, -0.07, 0.02, -0.198);
    box(g, 0.11, 0.045, 0.02, enemyGlow, 0.07, 0.02, -0.198);
    box(g, 0.03, 0.04, 0.02, dark, 0, 0.015, -0.2);
  }
  return g;
}

function hex(c) {
  if (typeof c === 'number') return c;
  return parseInt(String(c).replace('#', ''), 16) || 0x555555;
}
function lighten(hexNum, amt) {
  const c = new THREE.Color(hexNum);
  c.lerp(new THREE.Color(0xffffff), amt);
  return c.getHex();
}
function lightenMat(m) {
  return mk(lighten(m.color.getHex(), 0.3), { rough: m.roughness, metal: m.metalness });
}

export function buildSoldier(cos = {}, { enemy = false } = {}) {
  const root = new THREE.Group();
  const skinItem = getCosmetic(cos.skin) || { id: 'skin_olive', colors: { a: '#5f6d44', b: '#3f4b2e', c: '#7f8a5c', pants: '#4a5237', boots: '#2e261d', glove: '#2b2b25', pattern: 'camo' } };
  const skin = { id: skinItem.id, colors: { skin: '#c7906a', ...skinItem.colors } };
  const helmetItem = getCosmetic(cos.helmet) || { id: 'helmet_standard', type: 'standard' };
  const camo = clothMat(skin, null);
  const pants = clothMat(skin, hex(skin.colors.pants));
  const sleeve = clothMat(skin, lighten(hex(skin.colors.pants || skin.colors.b), 0.08));
  const glove = mk(hex(skin.colors.glove || '#2b2b25'), { rough: 0.82, metal: 0.03 });
  const bootM = mk(hex(skin.colors.boots || '#2e261d'), { rough: 0.7, metal: 0.1 });
  const soleM = mk(0x161513, { rough: 0.9, metal: 0.05 });
  const skinM = mk(hex(skin.colors.skin), { rough: 0.78, metal: 0.02 });
  const vestM = mk(0x303427, { rough: 0.85, metal: 0.04 });
  const vestDark = mk(0x1e2119, { rough: 0.85, metal: 0.05 });
  const pouchM = mk(0x454a36, { rough: 0.88, metal: 0.03 });
  const packM = mk(0x3a4030, { rough: 0.88, metal: 0.03 });
  const dark = mk(0x17191a, { rough: 0.75, metal: 0.25 });
  const steel = mk(0x4c5359, { rough: 0.35, metal: 0.8 });
  const enemyRed = mk(0xb3262e, { rough: 0.55, metal: 0.25, emissive: 0x450a0d, ei: 0.55 });
  const enemyGlow = mk(0xff3b30, { emissive: 0xff2a1a, ei: 1.9, rough: 0.3, metal: 0.1 });
  const friendlyBlue = mk(0x39b8e6, { rough: 0.6, metal: 0.2, emissive: 0x0e4256, ei: 0.35 });
  const propellers = [];

  // ---------------- legs
  function makeLeg(sx) {
    const hip = new THREE.Group(); hip.position.set(sx * 0.135, 0.9, 0); root.add(hip);
    box(hip, 0.195, 0.42, 0.215, pants, 0, -0.21, 0);
    box(hip, 0.205, 0.085, 0.225, dark, 0, -0.17, 0);
    box(hip, 0.07, 0.13, 0.07, pouchM, sx * 0.12, -0.2, 0.01);
    const knee = new THREE.Group(); knee.position.y = -0.42; hip.add(knee);
    box(knee, 0.17, 0.39, 0.185, pants, 0, -0.19, 0);
    box(knee, 0.195, 0.1, 0.075, dark, 0, -0.02, -0.09);
    box(knee, 0.185, 0.15, 0.3, bootM, 0, -0.405, -0.045);
    box(knee, 0.195, 0.05, 0.31, soleM, 0, -0.49, -0.045);
    box(knee, 0.16, 0.07, 0.08, bootM, 0, -0.34, -0.12);
    return { hip, knee };
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  // ---------------- torso
  const torso = new THREE.Group(); torso.position.y = 0.96; root.add(torso);
  box(torso, 0.42, 0.24, 0.27, pants, 0, 0, 0);
  box(torso, 0.5, 0.57, 0.29, camo, 0, 0.32, 0);
  // plate carrier vest, layered chest rig
  box(torso, 0.55, 0.39, 0.355, vestM, 0, 0.31, 0);
  box(torso, 0.33, 0.22, 0.04, vestDark, 0, 0.36, -0.19);
  box(torso, 0.44, 0.075, 0.34, dark, 0, 0.05, 0);
  box(torso, 0.1, 0.085, 0.045, mk(0xb9a25f, { rough: 0.4, metal: 0.6 }), 0, 0.05, -0.185);
  for (const x of [-0.175, 0, 0.175]) {
    box(torso, 0.135, 0.17, 0.095, pouchM, x, 0.215, -0.225);
    box(torso, 0.14, 0.05, 0.105, vestDark, x, 0.295, -0.228);
    box(torso, 0.03, 0.03, 0.02, steel, x, 0.24, -0.278);
  }
  // shoulder straps on vest
  box(torso, 0.075, 0.2, 0.3, vestDark, -0.19, 0.5, 0.0);
  box(torso, 0.075, 0.2, 0.3, vestDark, 0.19, 0.5, 0.0);
  // radio on left chest
  box(torso, 0.085, 0.14, 0.06, dark, -0.17, 0.41, -0.225);
  cylY(torso, 0.008, 0.008, 0.22, dark, -0.19, 0.58, -0.225, { seg: 5 });
  box(torso, 0.04, 0.025, 0.01, mk(0x58e08a, { emissive: 0x2ad26a, ei: 1.2 }), -0.17, 0.43, -0.258);
  // backpack + bedroll
  box(torso, 0.36, 0.4, 0.17, packM, 0, 0.33, 0.235);
  box(torso, 0.37, 0.08, 0.185, dark, 0, 0.43, 0.235);
  box(torso, 0.22, 0.12, 0.04, pouchM, 0, 0.22, 0.33);
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.4, 10), mk(0x6d644b, { rough: 0.95, metal: 0 }));
  roll.rotation.z = Math.PI / 2; roll.position.set(0, 0.57, 0.24); torso.add(roll);
  box(torso, 0.41, 0.035, 0.19, dark, 0, 0.57, 0.24);
  // collar
  box(torso, 0.3, 0.08, 0.25, camo, 0, 0.62, 0.01);
  // enemy/friendly visual distinctions
  if (enemy) {
    box(torso, 0.2, 0.1, 0.27, enemyRed, -0.33, 0.5, 0);
    box(torso, 0.2, 0.1, 0.27, enemyRed, 0.33, 0.5, 0);
    box(torso, 0.06, 0.06, 0.035, enemyGlow, 0.19, 0.46, 0.205);
    box(torso, 0.16, 0.055, 0.03, enemyRed, 0, 0.51, -0.195);
  } else {
    box(torso, 0.16, 0.06, 0.03, friendlyBlue, 0, 0.515, -0.195);
    box(torso, 0.08, 0.07, 0.03, friendlyBlue, -0.14, 0.43, -0.228);
  }

  // ---------------- head
  const head = new THREE.Group(); head.position.set(0, 0.66, 0); torso.add(head);
  cylY(torso, 0.075, 0.085, 0.11, skinM, 0, 0.66, 0.01, { seg: 10 });
  ball(head, 0.165, skinM, 0, 0.04, 0, 1.0, 1.08, 0.98, 18);
  // jaw / chin, nose, ears
  box(head, 0.19, 0.1, 0.16, skinM, 0, -0.055, -0.055);
  box(head, 0.048, 0.07, 0.07, skinM, 0, 0.02, -0.165, { rx: 0.22 });
  ball(head, 0.04, skinM, -0.162, 0.03, 0.0, 0.55, 1.0, 0.8, 8);
  ball(head, 0.04, skinM, 0.162, 0.03, 0.0, 0.55, 1.0, 0.8, 8);
  // face: eyes, brows, mouth (hidden under enemy goggles when applicable)
  const eyeM = mk(0x1a1612, { rough: 0.5, metal: 0.05 });
  const browM = mk(0x3a2a1c, { rough: 0.9, metal: 0 });
  ball(head, 0.022, mk(0xf2f0e8, { rough: 0.35, metal: 0.0 }), -0.062, 0.062, -0.146, 1, 0.8, 0.45, 8);
  ball(head, 0.022, mk(0xf2f0e8, { rough: 0.35, metal: 0.0 }), 0.062, 0.062, -0.146, 1, 0.8, 0.45, 8);
  ball(head, 0.011, eyeM, -0.06, 0.062, -0.158, 1, 1, 0.5, 6);
  ball(head, 0.011, eyeM, 0.06, 0.062, -0.158, 1, 1, 0.5, 8 - 2);
  box(head, 0.075, 0.016, 0.025, browM, -0.062, 0.092, -0.153, { rz: -0.12 });
  box(head, 0.075, 0.016, 0.025, browM, 0.062, 0.092, -0.153, { rz: 0.12 });
  box(head, 0.075, 0.014, 0.02, mk(0x6e3b32, { rough: 0.8 }), 0, -0.065, -0.15);
  // moustache for a bit of character
  box(head, 0.105, 0.022, 0.03, browM, 0, -0.025, -0.165, { rz: 0.02 });

  const helmet = buildHelmet(helmetItem, skin, enemy, propellers);
  helmet.position.y = 0.04;
  head.add(helmet);

  // ---------------- arms + weapon mount
  function makeArm(sx, upX, upZ, loX, loZ) {
    const pivot = new THREE.Group();
    pivot.position.set(sx * 0.33, 0.49, 0.0);
    pivot.rotation.x = upX; pivot.rotation.z = upZ;
    torso.add(pivot);
    ball(pivot, 0.135, camo, 0, 0.0, 0, 1.05, 0.95, 1.05, 10);
    box(pivot, 0.155, 0.33, 0.165, sleeve, 0, -0.165, 0);
    if (sx < 0) box(pivot, 0.172, 0.07, 0.182, enemy ? enemyRed : friendlyBlue, 0, -0.13, 0);
    box(pivot, 0.06, 0.1, 0.04, pouchM, sx * 0.08, -0.17, -0.02);
    const elbow = new THREE.Group(); elbow.position.y = -0.33; elbow.rotation.x = loX; elbow.rotation.z = loZ; pivot.add(elbow);
    box(elbow, 0.135, 0.29, 0.145, sleeve, 0, -0.145, 0);
    box(elbow, 0.145, 0.09, 0.155, dark, 0, -0.275, 0);
    ball(elbow, 0.078, glove, 0, -0.34, 0.0, 1.0, 1.05, 1.12, 10);
    return { pivot, elbow };
  }
  // Posed around the gun: right hand on grip, left hand supporting the fore-end.
  const armR = makeArm(1, 1.22, -0.46, -0.12, -0.3);
  const armL = makeArm(-1, 1.4, 0.58, 0.16, 0.28);

  const gunPivot = new THREE.Group();
  gunPivot.position.set(0.2, 0.36, -0.27);
  torso.add(gunPivot);

  const api = {
    root, torso, head, legL, legR, armL, armR, gunPivot, propellers,
    gun: null, gunId: null, enemy, cos,
    _muzzle: new THREE.Vector3(),
    setWeapon(id) {
      if (api.gun) gunPivot.remove(api.gun);
      const gun = buildGunModel(id, { scale: 0.82, charm: cos.charm });
      gunPivot.add(gun);
      api.gun = gun; api.gunId = id;
    },
    getMuzzleWorld(out) {
      if (!api.gun) return out.set(0, 1.3, 0).applyMatrix4(root.matrixWorld);
      root.updateMatrixWorld(true);
      return out.set(0, 0.065, -api.gun.userData.muzzleZ * 0.82).applyMatrix4(gunPivot.matrixWorld);
    },
    getFlash() { return api.gun ? api.gun.userData.flash : null; },
    dispose() { /* shared geometries are cached; nothing to release here */ },
  };
  api.setWeapon('junkr40');
  shadowAll(root, true, false);
  return api;
}
