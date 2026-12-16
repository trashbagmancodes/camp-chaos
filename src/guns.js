// Procedural weapon models. One distinct silhouette for each of the 21 guns.
import * as THREE from 'three';
import { getWeapon } from '../shared/weapons.js';
import { mk, box, cylY, cylZ, ball, ring, GEO, buildCharm } from './model_utils.js';

export function buildGunModel(id, { scale = 0.84, charm = 'none' } = {}) {
  const w = getWeapon(id);
  const g = new THREE.Group();
  const md = w.model || {};
  const body = mk(md.body ?? 0x555a55, { rough: 0.56, metal: 0.35 });
  const accent = mk(md.accent ?? 0xb08a3a, { rough: 0.46, metal: 0.4 });
  const steel = mk(md.metal ?? 0x2b2e31, { rough: 0.34, metal: 0.82 });
  const dark = mk(0x15171a, { rough: 0.62, metal: 0.3 });
  const black = mk(0x0c0d0f, { rough: 0.8, metal: 0.1 });
  const wood = mk(0x7a4e2b, { rough: 0.8, metal: 0.05 });
  const woodDark = mk(0x56361f, { rough: 0.82, metal: 0.05 });
  const glow = mk(md.accent ?? 0x54e8ff, { emissive: md.accent ?? 0x54e8ff, ei: 1.8, rough: 0.3, metal: 0.1 });
  const glowRed = mk(0xff3b30, { emissive: 0xff2a1a, ei: 2.0, rough: 0.3, metal: 0.1 });
  const glowGold = mk(0xffc23a, { emissive: 0xffa514, ei: 1.5, rough: 0.3, metal: 0.1 });
  const copper = mk(0xb86b3a, { rough: 0.32, metal: 0.85, emissive: 0x3a1808, ei: 0.4 });
  const lensBlue = mk(0x8fe6ff, { emissive: 0x2a9fd6, ei: 1.2, rough: 0.12, metal: 0.4 });
  const spinners = [];
  let muzzleZ = 0.8;
  const shape = md.shape;

  switch (shape) {
    // ---- Mudskipper AR-7: lopsided, taped together, beloved
    case 'ar': {
      box(g, 0.082, 0.13, 0.5, body, 0, 0.02, -0.1);
      box(g, 0.058, 0.034, 0.34, steel, 0, 0.1, -0.18);
      cylZ(g, 0.023, 0.021, 0.44, steel, 0, 0.045, -0.58);
      box(g, 0.02, 0.065, 0.03, steel, 0, 0.115, -0.72);
      box(g, 0.07, 0.12, 0.3, body, 0.005, -0.015, 0.28);
      box(g, 0.09, 0.14, 0.035, black, 0.005, -0.02, 0.44);
      box(g, 0.062, 0.17, 0.085, body, 0, -0.115, 0.085, { rx: -0.28 });
      box(g, 0.03, 0.03, 0.03, dark, 0, 0.155, -0.08, { rx: 0 });
      box(g, 0.045, 0.04, 0.26, dark, 0, 0.135, -0.08);
      box(g, 0.03, 0.05, 0.03, dark, 0, 0.105, -0.2);
      // crooked magazine
      box(g, 0.062, 0.25, 0.11, steel, 0.02, -0.155, -0.045, { rz: 0.2, rx: 0.12 });
      box(g, 0.066, 0.035, 0.115, dark, 0.055, -0.29, -0.03, { rz: 0.2, rx: 0.12 });
      // duct tape repairs
      box(g, 0.09, 0.028, 0.06, mk(0x30343a, { rough: 0.9, metal: 0.05 }), 0, 0.02, 0.14);
      box(g, 0.095, 0.03, 0.05, mk(0x3a3f45, { rough: 0.9, metal: 0.05 }), 0, -0.02, -0.3, { rz: 0.12 });
      box(g, 0.02, 0.025, 0.05, mk(0x9c9890, { rough: 0.95, metal: 0 }), 0.044, 0.05, -0.14, { rx: 0.3 });
      cylY(g, 0.008, 0.008, 0.14, mk(0x8c867a, { rough: 0.9, metal: 0 }), -0.025, -0.07, 0.0, { rz: 0.25 });
      muzzleZ = 0.82;
      break;
    }

    // ---- Whisper 9: suppressed pistol
    case 'pistol': {
      box(g, 0.06, 0.078, 0.3, body, 0, 0.085, -0.12);
      box(g, 0.056, 0.05, 0.22, dark, 0, 0.03, -0.1);
      box(g, 0.062, 0.02, 0.23, accent, 0, 0.108, -0.19);
      cylZ(g, 0.036, 0.036, 0.36, steel, 0, 0.085, -0.45);
      cylZ(g, 0.04, 0.04, 0.015, dark, 0, 0.085, -0.635);
      box(g, 0.066, 0.2, 0.1, accent, 0, -0.075, 0.01, { rx: -0.2 });
      box(g, 0.068, 0.025, 0.104, dark, 0, -0.17, 0.03, { rx: -0.2 });
      box(g, 0.018, 0.022, 0.02, dark, 0, 0.135, -0.25);
      box(g, 0.022, 0.022, 0.02, dark, 0, 0.135, -0.015);
      ring(g, 0.036, 0.008, dark, 0, -0.005, -0.035, { rx: Math.PI / 2, arc: Math.PI * 1.2, rz: 0.3 });
      box(g, 0.018, 0.04, 0.02, dark, 0, 0.025, -0.02, { rx: -0.35 });
      muzzleZ = 0.66;
      break;
    }

    // ---- Ripcord SMG: stubby hose of 9mm
    case 'smg': {
      box(g, 0.09, 0.145, 0.36, body, 0, 0.035, -0.07);
      box(g, 0.094, 0.048, 0.22, accent, 0, 0.052, -0.1);
      box(g, 0.066, 0.035, 0.34, dark, 0, 0.122, -0.1);
      cylZ(g, 0.028, 0.028, 0.24, steel, 0, 0.055, -0.36);
      cylZ(g, 0.034, 0.034, 0.06, dark, 0, 0.055, -0.47);
      box(g, 0.05, 0.1, 0.22, dark, 0, 0.0, 0.3);
      box(g, 0.07, 0.16, 0.035, black, 0, -0.01, 0.41);
      box(g, 0.03, 0.035, 0.2, steel, 0, 0.08, 0.25);
      box(g, 0.058, 0.32, 0.1, steel, 0.005, -0.19, -0.05, { rx: 0.12, rz: -0.08 });
      box(g, 0.064, 0.03, 0.105, accent, 0.018, -0.35, -0.012, { rx: 0.12, rz: -0.08 });
      box(g, 0.058, 0.16, 0.08, jetOr(accent, dark), 0, -0.11, 0.11, { rx: -0.16 });
      box(g, 0.052, 0.15, 0.06, dark, 0, -0.1, -0.3, { rx: 0.2 });
      box(g, 0.02, 0.04, 0.02, accent, 0, 0.155, -0.22);
      muzzleZ = 0.52;
      break;
    }

    // ---- Bone Saw: bullpup rifle
    case 'bullpup': {
      box(g, 0.096, 0.16, 0.5, body, 0, 0.02, 0.0);
      box(g, 0.102, 0.045, 0.22, accent, 0, 0.112, 0.05);
      box(g, 0.07, 0.035, 0.36, dark, 0, 0.135, -0.12);
      cylZ(g, 0.024, 0.022, 0.48, steel, 0, 0.04, -0.46);
      box(g, 0.055, 0.064, 0.11, dark, 0, 0.04, -0.72);
      box(g, 0.064, 0.26, 0.11, steel, 0, -0.16, 0.21, { rx: 0.15 });
      box(g, 0.068, 0.03, 0.115, accent, 0, -0.3, 0.195, { rx: 0.15 });
      box(g, 0.062, 0.17, 0.085, dark, 0, -0.12, -0.02, { rx: -0.25 });
      box(g, 0.055, 0.14, 0.07, dark, 0, -0.055, -0.26, { rx: 0.25 });
      box(g, 0.1, 0.18, 0.05, accent, 0, 0.01, 0.29);
      box(g, 0.05, 0.06, 0.13, dark, 0, 0.175, -0.08);
      box(g, 0.036, 0.036, 0.012, lensBlue, 0, 0.178, -0.022);
      box(g, 0.03, 0.05, 0.04, dark, 0, 0.04, -0.3);
      muzzleZ = 0.79;
      break;
    }

    // ---- Thumper-12: automatic shotgun with a drum
    case 'autoShotgun': {
      box(g, 0.105, 0.15, 0.4, body, 0, 0.03, -0.05);
      cylZ(g, 0.042, 0.042, 0.5, steel, 0, 0.07, -0.46);
      cylZ(g, 0.052, 0.052, 0.06, dark, 0, 0.07, -0.7);
      cylZ(g, 0.03, 0.03, 0.36, steel, 0, -0.015, -0.4);
      box(g, 0.1, 0.09, 0.2, accent, 0, -0.04, -0.3);
      // drum magazine (axis sideways)
      const drum = new THREE.Mesh(GEO.cyl(0.115, 0.115, 0.1, 14), body);
      drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.13, -0.02); g.add(drum);
      const drumCap = new THREE.Mesh(GEO.cyl(0.07, 0.07, 0.108, 12), accent);
      drumCap.rotation.z = Math.PI / 2; drumCap.position.set(0, -0.13, -0.02); g.add(drumCap);
      box(g, 0.088, 0.145, 0.3, body, 0, 0.0, 0.28);
      box(g, 0.1, 0.165, 0.04, black, 0, -0.01, 0.44);
      box(g, 0.064, 0.16, 0.085, dark, 0, -0.11, 0.1, { rx: -0.25 });
      box(g, 0.05, 0.036, 0.32, dark, 0, 0.135, -0.16);
      box(g, 0.02, 0.06, 0.03, accent, 0, 0.19, -0.65);
      box(g, 0.03, 0.04, 0.03, dark, 0, 0.15, -0.65);
      muzzleZ = 0.74;
      break;
    }

    // ---- Double Trouble: two huge barrels and a lot of wood
    case 'double': {
      cylZ(g, 0.039, 0.039, 0.74, steel, -0.046, 0.07, -0.5);
      cylZ(g, 0.039, 0.039, 0.74, steel, 0.046, 0.07, -0.5);
      cylZ(g, 0.047, 0.047, 0.05, accent, -0.046, 0.07, -0.86);
      cylZ(g, 0.047, 0.047, 0.05, accent, 0.046, 0.07, -0.86);
      box(g, 0.16, 0.075, 0.3, wood, 0, -0.005, -0.22);
      box(g, 0.16, 0.135, 0.3, steel, 0, 0.045, 0.09);
      box(g, 0.17, 0.03, 0.06, accent, 0, 0.045, 0.09);
      box(g, 0.115, 0.15, 0.4, wood, 0, -0.035, 0.38, { rx: 0.12 });
      box(g, 0.125, 0.19, 0.04, black, 0, -0.058, 0.58, { rx: 0.12 });
      box(g, 1.3 * 0.05, 0.05, 0.025, accent, -0.04, 0.06, 0.12, { rx: 0.25 });
      box(g, 0.03, 0.045, 0.03, dark, -0.046, 0.135, 0.15, { rx: -0.4 });
      box(g, 0.03, 0.045, 0.03, dark, 0.046, 0.135, 0.15, { rx: -0.4 });
      box(g, 0.035, 0.015, 0.07, accent, 0, 0.12, -0.12);
      box(g, 0.06, 0.16, 0.085, woodDark, 0, -0.1, 0.09, { rx: -0.3 });
      ring(g, 0.05, 0.01, dark, 0, -0.03, 0.02, { rx: Math.PI / 2, arc: Math.PI });
      muzzleZ = 0.9;
      break;
    }

    // ---- Long Pig: bolt-action sniper with big glass
    case 'sniper': {
      box(g, 0.082, 0.115, 0.42, body, 0, 0.02, -0.05);
      cylZ(g, 0.021, 0.019, 0.88, steel, 0, 0.048, -0.64);
      box(g, 0.07, 0.075, 0.17, dark, 0, 0.048, -1.06);
      box(g, 0.075, 0.02, 0.09, accent, 0, 0.09, -1.06);
      // scope
      cylZ(g, 0.044, 0.044, 0.46, steel, 0, 0.2, -0.08);
      cylZ(g, 0.072, 0.05, 0.13, dark, 0, 0.2, -0.34);
      cylZ(g, 0.052, 0.06, 0.09, dark, 0, 0.2, 0.19);
      cylZ(g, 0.06, 0.06, 0.012, lensBlue, 0, 0.2, -0.408);
      cylZ(g, 0.052, 0.052, 0.014, glowGold, 0, 0.2, 0.236);
      box(g, 0.05, 0.07, 0.04, dark, 0, 0.135, -0.2);
      box(g, 0.05, 0.07, 0.04, dark, 0, 0.135, 0.06);
      cylY(g, 0.025, 0.025, 0.05, dark, 0, 0.255, -0.06, { seg: 8 });
      // stock + cheek rest
      box(g, 0.078, 0.175, 0.38, body, 0, -0.045, 0.3, { rx: 0.06 });
      box(g, 0.09, 0.055, 0.24, accent, 0, 0.068, 0.26, { rx: 0.06 });
      box(g, 0.095, 0.2, 0.045, black, 0, -0.06, 0.5, { rx: 0.06 });
      box(g, 0.064, 0.17, 0.085, body, 0, -0.11, 0.08, { rx: -0.25 });
      box(g, 0.062, 0.11, 0.14, dark, 0, -0.085, -0.02);
      // bipod (folded under barrel)
      cylZ(g, 0.011, 0.011, 0.3, steel, -0.06, -0.005, -0.55, { rx: 0.5, rz: -0.3 });
      cylZ(g, 0.011, 0.011, 0.3, steel, 0.06, -0.005, -0.55, { rx: 0.5, rz: 0.3 });
      // bolt handle
      cylZ(g, 0.015, 0.015, 0.14, steel, 0.07, 0.065, 0.09, { rz: 0.8 });
      ball(g, 0.028, steel, 0.135, 0.045, 0.07, 1, 1, 1, 8);
      muzzleZ = 1.16;
      break;
    }

    // ---- Steady Eddie: wood-furnished marksman rifle
    case 'dmr': {
      box(g, 0.08, 0.115, 0.46, body, 0, 0.02, -0.06);
      cylZ(g, 0.022, 0.02, 0.66, steel, 0, 0.047, -0.6);
      cylZ(g, 0.031, 0.031, 0.09, dark, 0, 0.047, -0.955);
      box(g, 0.088, 0.09, 0.32, wood, 0, 0.012, -0.38);
      box(g, 0.088, 0.16, 0.36, wood, 0, -0.02, 0.3, { rx: 0.08 });
      box(g, 0.094, 0.05, 0.22, accent, 0, 0.08, 0.24, { rx: 0.08 });
      box(g, 0.095, 0.18, 0.04, black, 0, -0.035, 0.49, { rx: 0.08 });
      box(g, 0.066, 0.2, 0.1, steel, 0, -0.125, -0.07, { rx: 0.15 });
      box(g, 0.064, 0.168, 0.086, woodDark, 0, -0.108, 0.1, { rx: -0.24 });
      // scope
      cylZ(g, 0.036, 0.036, 0.34, steel, 0, 0.175, -0.1);
      cylZ(g, 0.056, 0.042, 0.11, dark, 0, 0.175, -0.31);
      cylZ(g, 0.042, 0.048, 0.07, dark, 0, 0.175, 0.1);
      cylZ(g, 0.05, 0.05, 0.012, lensBlue, 0, 0.175, -0.37);
      box(g, 0.045, 0.06, 0.035, dark, 0, 0.12, -0.2);
      box(g, 0.045, 0.06, 0.035, dark, 0, 0.12, 0.02);
      cylY(g, 0.02, 0.02, 0.04, dark, 0, 0.222, -0.1, { seg: 8 });
      muzzleZ = 1.04;
      break;
    }

    // ---- Buzzsaw: light machine gun with a big drum
    case 'lmg': {
      box(g, 0.12, 0.18, 0.52, body, 0, 0.02, -0.05);
      cylZ(g, 0.035, 0.035, 0.62, steel, 0, 0.065, -0.58);
      for (const z of [-0.34, -0.5, -0.66]) cylZ(g, 0.047, 0.047, 0.045, dark, 0, 0.065, z);
      box(g, 0.09, 0.09, 0.13, dark, 0, 0.065, -0.9);
      const drum = new THREE.Mesh(GEO.cyl(0.17, 0.17, 0.17, 16), body);
      drum.rotation.z = Math.PI / 2; drum.position.set(0, -0.13, -0.07); g.add(drum);
      const drumCap = new THREE.Mesh(GEO.cyl(0.1, 0.1, 0.182, 14), accent);
      drumCap.rotation.z = Math.PI / 2; drumCap.position.set(0, -0.13, -0.07); g.add(drumCap);
      // ammo belt
      for (let i = 0; i < 5; i++) box(g, 0.032, 0.034, 0.045, accent, 0.085, 0.055 + i * 0.022, -0.08 - i * 0.035);
      box(g, 0.045, 0.035, 0.28, dark, 0, 0.21, -0.25);
      box(g, 0.04, 0.08, 0.04, dark, 0, 0.16, -0.36);
      box(g, 0.04, 0.08, 0.04, dark, 0, 0.16, -0.13);
      box(g, 0.1, 0.17, 0.34, body, 0, 0.015, 0.31);
      box(g, 0.11, 0.19, 0.045, black, 0, 0.005, 0.49);
      box(g, 0.064, 0.17, 0.086, dark, 0, -0.12, 0.13, { rx: -0.2 });
      box(g, 0.055, 0.14, 0.07, dark, 0, -0.075, -0.1, { rx: 0.15 });
      // folded bipod
      box(g, 0.03, 0.03, 0.35, steel, -0.06, -0.04, -0.62, { rx: 0.2, rz: 0.15 });
      box(g, 0.03, 0.03, 0.35, steel, 0.06, -0.04, -0.62, { rx: 0.2, rz: -0.15 });
      box(g, 0.03, 0.07, 0.035, accent, 0, 0.14, -0.76);
      muzzleZ = 0.96;
      break;
    }

    // ---- RPG-Yes: rocket propelled grin
    case 'rocket': {
      cylZ(g, 0.062, 0.07, 0.95, body, 0, 0.1, -0.08, { seg: 14 });
      cylZ(g, 0.072, 0.094, 0.17, body, 0, 0.1, -0.62, { seg: 14 });
      cylZ(g, 0.094, 0.094, 0.02, black, 0, 0.1, -0.71, { seg: 14 });
      cylZ(g, 0.074, 0.056, 0.16, steel, 0, 0.1, 0.46, { seg: 14 });
      cylZ(g, 0.05, 0.05, 0.03, black, 0, 0.1, 0.55, { seg: 12 });
      // wooden heat shield and grip
      box(g, 0.14, 0.13, 0.25, wood, 0, 0.055, -0.04);
      box(g, 0.068, 0.17, 0.085, woodDark, 0, -0.1, -0.02, { rx: -0.15 });
      box(g, 0.066, 0.1, 0.08, dark, 0, -0.08, 0.12, { rx: -0.15 });
      ring(g, 0.055, 0.01, dark, 0, -0.065, 0.07, { rx: Math.PI / 2, arc: Math.PI });
      // optic
      box(g, 0.04, 0.13, 0.05, dark, 0.085, 0.23, -0.08);
      box(g, 0.03, 0.1, 0.13, dark, 0.085, 0.3, -0.1);
      box(g, 0.012, 0.06, 0.08, lensBlue, 0.102, 0.3, -0.14);
      // rocket sticking out front
      cylZ(g, 0.042, 0.042, 0.22, steel, 0, 0.1, -0.8, { seg: 12 });
      cylZ(g, 0.083, 0.002, 0.28, accent, 0, 0.1, -1.02, { seg: 14 });
      box(g, 0.02, 0.15, 0.16, dark, 0.07, 0.1, -0.7);
      box(g, 0.02, 0.15, 0.16, dark, -0.07, 0.1, -0.7);
      muzzleZ = 1.18;
      break;
    }

    // ---- MGL-6: revolving six-shot grenade launcher
    case 'mgl': {
      box(g, 0.13, 0.17, 0.38, body, 0, 0.03, -0.01);
      const drum = new THREE.Mesh(GEO.cyl(0.115, 0.115, 0.25, 14), steel);
      drum.rotation.x = Math.PI / 2; drum.position.set(0, 0.04, -0.2); g.add(drum);
      const band = new THREE.Mesh(GEO.cyl(0.12, 0.12, 0.04, 14), accent);
      band.rotation.x = Math.PI / 2; band.position.set(0, 0.04, -0.09); g.add(band);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const ch = new THREE.Mesh(GEO.cyl(0.03, 0.03, 0.26, 8), dark);
        ch.rotation.x = Math.PI / 2; ch.position.set(Math.cos(a) * 0.066, 0.04 + Math.sin(a) * 0.066, -0.2); g.add(ch);
      }
      cylZ(g, 0.068, 0.075, 0.34, steel, 0, 0.04, -0.48, { seg: 14 });
      cylZ(g, 0.086, 0.086, 0.055, accent, 0, 0.04, -0.66, { seg: 14 });
      box(g, 0.1, 0.14, 0.34, body, 0, 0.0, 0.33);
      box(g, 0.11, 0.17, 0.045, black, 0, -0.01, 0.51);
      box(g, 0.064, 0.17, 0.09, dark, 0, -0.12, 0.08, { rx: -0.24 });
      box(g, 0.06, 0.14, 0.075, dark, 0, -0.075, -0.37, { rx: 0.18 });
      box(g, 0.04, 0.045, 0.34, dark, 0, 0.15, -0.22);
      box(g, 0.028, 0.1, 0.03, accent, 0, 0.2, 0.1);
      box(g, 0.036, 0.045, 0.02, dark, 0, 0.2, -0.02);
      ball(g, 0.028, glowGold, 0, 0.205, -0.02, 1, 1, 1, 8);
      muzzleZ = 0.72;
      break;
    }

    // ---- Big Iron: heavy six-shooter
    case 'revolver': {
      cylZ(g, 0.034, 0.034, 0.47, steel, 0, 0.09, -0.39, { seg: 12 });
      box(g, 0.042, 0.026, 0.47, body, 0, 0.126, -0.39);
      cylZ(g, 0.041, 0.041, 0.035, accent, 0, 0.09, -0.61, { seg: 12 });
      box(g, 0.02, 0.04, 0.025, accent, 0, 0.155, -0.59);
      const cyl = new THREE.Mesh(GEO.cyl(0.08, 0.08, 0.18, 12), steel);
      cyl.rotation.x = Math.PI / 2; cyl.position.set(0, 0.065, -0.05); g.add(cyl);
      for (let i = 0; i < 3; i++) {
        const fl = new THREE.Mesh(GEO.box(), dark);
        fl.scale.set(0.02, 0.02, 0.185); fl.position.set(Math.cos(i * 1.05 + 0.5) * 0.07, 0.065 + Math.sin(i * 1.05 + 0.5) * 0.07, -0.05); g.add(fl);
      }
      box(g, 0.078, 0.135, 0.2, body, 0, 0.03, 0.025);
      box(g, 0.03, 0.06, 0.035, dark, 0, 0.13, 0.11, { rx: -0.4 });
      ball(g, 0.022, steel, 0, 0.155, 0.125, 1, 1, 1, 8);
      box(g, 0.078, 0.23, 0.13, wood, 0, -0.115, 0.145, { rx: 0.28 });
      cylZ(g, 0.022, 0.022, 0.02, accent, 0, -0.225, 0.19, { rx: 0.28, seg: 8 });
      ring(g, 0.042, 0.009, dark, 0, -0.035, 0.04, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      box(g, 0.016, 0.04, 0.02, dark, 0, 0.0, 0.03, { rx: -0.3 });
      muzzleZ = 0.64;
      break;
    }

    // ---- The Bureaucrat: six spinning barrels of paperwork
    case 'minigun': {
      box(g, 0.18, 0.21, 0.44, body, 0, 0.035, 0.05);
      box(g, 0.19, 0.055, 0.11, accent, 0, 0.035, 0.08);
      box(g, 0.12, 0.17, 0.06, dark, 0, 0.035, -0.2);
      const cluster = new THREE.Group();
      cluster.position.set(0, 0.04, -0.23); g.add(cluster);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const bx = Math.cos(a) * 0.074, by = Math.sin(a) * 0.074;
        const barrel = new THREE.Mesh(GEO.cyl(0.023, 0.023, 0.66, 8), steel);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(bx, by, -0.33); cluster.add(barrel);
        const tip = new THREE.Mesh(GEO.cyl(0.03, 0.03, 0.05, 8), dark);
        tip.rotation.x = Math.PI / 2; tip.position.set(bx, by, -0.65); cluster.add(tip);
      }
      const hub = new THREE.Mesh(GEO.cyl(0.036, 0.036, 0.62, 8), dark);
      hub.rotation.x = Math.PI / 2; hub.position.set(0, 0, -0.31); cluster.add(hub);
      for (const z of [-0.1, -0.38, -0.6]) {
        const r = new THREE.Mesh(GEO.cyl(0.115, 0.115, 0.035, 12), accent);
        r.rotation.x = Math.PI / 2; r.position.set(0, 0, z); cluster.add(r);
      }
      spinners.push(cluster);
      // ammo box + belt
      box(g, 0.15, 0.21, 0.25, mk(0x333a2e, { rough: 0.7, metal: 0.3 }), -0.11, -0.16, 0.05);
      box(g, 0.16, 0.04, 0.26, accent, -0.11, -0.06, 0.05);
      for (let i = 0; i < 5; i++) box(g, 0.035, 0.03, 0.05, glowGold, -0.1, -0.04 + i * 0.022, -0.12 - i * 0.02);
      box(g, 0.04, 0.04, 0.3, dark, 0, 0.25, 0.02);
      box(g, 0.04, 0.09, 0.04, dark, 0, 0.2, -0.12);
      box(g, 0.04, 0.09, 0.04, dark, 0, 0.2, 0.16);
      box(g, 0.065, 0.17, 0.085, dark, 0, -0.1, 0.24, { rx: -0.18 });
      box(g, 0.06, 0.15, 0.08, dark, 0, -0.1, -0.08, { rx: 0.1 });
      box(g, 0.2, 0.2, 0.045, dark, 0, 0.035, 0.29);
      muzzleZ = 1.0;
      break;
    }

    // ---- HR Violation: railgun with a cyan spine
    case 'rail': {
      box(g, 0.092, 0.14, 0.5, body, 0, 0.03, 0.0);
      box(g, 0.08, 0.09, 0.24, body, 0, 0.03, -0.36);
      // twin rails and steel guides
      box(g, 0.024, 0.034, 0.64, glow, 0, 0.058, -0.57);
      box(g, 0.014, 0.062, 0.68, steel, -0.052, 0.058, -0.56);
      box(g, 0.014, 0.062, 0.68, steel, 0.052, 0.058, -0.56);
      for (const z of [-0.32, -0.44, -0.56, -0.68]) ring(g, 0.066, 0.016, glow, 0, 0.058, z);
      ring(g, 0.078, 0.014, steel, 0, 0.058, -0.85);
      // glowing core
      box(g, 0.098, 0.03, 0.26, glow, 0, 0.0, -0.06);
      for (let i = 0; i < 3; i++) box(g, 0.1, 0.06, 0.014, dark, 0, 0.02, 0.02 - i * 0.08);
      // scope block
      box(g, 0.075, 0.075, 0.3, dark, 0, 0.17, 0.0);
      box(g, 0.055, 0.055, 0.014, glow, 0, 0.17, -0.158);
      box(g, 0.04, 0.055, 0.05, dark, 0, 0.12, -0.1);
      // skeleton stock
      box(g, 0.06, 0.055, 0.32, body, 0, 0.075, 0.35);
      box(g, 0.06, 0.04, 0.3, accent, 0, -0.035, 0.35, { rx: -0.2 });
      box(g, 0.085, 0.24, 0.05, dark, 0, 0.01, 0.5);
      box(g, 0.054, 0.055, 0.25, glow, 0, 0.075, 0.33);
      box(g, 0.068, 0.18, 0.09, dark, 0, -0.11, 0.08, { rx: -0.22 });
      // battery magazine
      box(g, 0.075, 0.17, 0.15, dark, 0, -0.12, -0.06);
      box(g, 0.082, 0.035, 0.16, glow, 0, -0.07, -0.06);
      box(g, 0.082, 0.035, 0.16, glow, 0, -0.15, -0.06);
      muzzleZ = 0.93;
      break;
    }

    // ---- Compliance: tesla rifle with copper coils
    case 'tesla': {
      box(g, 0.1, 0.15, 0.42, body, 0, 0.03, -0.03);
      cylZ(g, 0.04, 0.04, 0.54, steel, 0, 0.055, -0.5);
      for (let i = 0; i < 4; i++) ring(g, 0.072, 0.022, copper, 0, 0.055, -0.3 - i * 0.12);
      for (let i = 0; i < 3; i++) ring(g, 0.088, 0.009, glow, 0, 0.055, -0.36 - i * 0.12);
      // prongs + orb
      box(g, 0.02, 0.02, 0.2, steel, -0.055, 0.055, -0.82);
      box(g, 0.02, 0.02, 0.2, steel, 0.055, 0.055, -0.82);
      box(g, 0.02, 0.02, 0.18, steel, 0, 0.115, -0.81);
      ball(g, 0.052, glow, 0, 0.055, -0.86, 1, 1, 1, 12);
      // orb capacitor
      ball(g, 0.08, glow, 0, 0.2, 0.04, 1, 1, 1, 14);
      ring(g, 0.096, 0.01, steel, 0, 0.2, 0.04, { rx: Math.PI / 2 });
      ring(g, 0.096, 0.01, steel, 0, 0.2, 0.04);
      box(g, 0.04, 0.06, 0.06, dark, 0, 0.13, 0.04);
      cylY(g, 0.008, 0.008, 0.14, steel, 0.06, 0.25, 0.1, { rz: -0.3 });
      // rear battery stock
      box(g, 0.085, 0.15, 0.3, body, 0, -0.005, 0.31);
      box(g, 0.09, 0.045, 0.2, glow, 0, 0.02, 0.31);
      box(g, 0.095, 0.18, 0.04, dark, 0, -0.005, 0.48);
      box(g, 0.062, 0.17, 0.086, dark, 0, -0.115, 0.1, { rx: -0.24 });
      box(g, 0.055, 0.13, 0.07, dark, 0, -0.07, -0.28, { rx: 0.2 });
      muzzleZ = 0.95;
      break;
    }

    // ---- HR Toaster: a flamethrower that is also, literally, a toaster
    case 'flame': {
      box(g, 0.14, 0.17, 0.42, body, 0, 0.03, 0.02);
      cylZ(g, 0.035, 0.052, 0.64, steel, 0, 0.055, -0.5, { seg: 12 });
      cylZ(g, 0.062, 0.062, 0.06, dark, 0, 0.055, -0.8, { seg: 12 });
      cylZ(g, 0.04, 0.04, 0.014, glowRed, 0, 0.055, -0.835, { seg: 12 });
      for (const z of [-0.34, -0.48, -0.62]) cylZ(g, 0.046, 0.046, 0.03, accent, 0, 0.055, z, { seg: 10 });
      // twin fuel tanks slung underneath
      cylZ(g, 0.062, 0.062, 0.36, steel, -0.066, -0.14, 0.04, { seg: 12 });
      cylZ(g, 0.062, 0.062, 0.36, steel, 0.066, -0.14, 0.04, { seg: 12 });
      cylZ(g, 0.066, 0.066, 0.04, accent, -0.066, -0.14, 0.04, { seg: 12 });
      cylZ(g, 0.066, 0.066, 0.04, accent, 0.066, -0.14, 0.04, { seg: 12 });
      // toaster slots + toast
      box(g, 0.14, 0.03, 0.3, steel, 0, 0.125, 0.04);
      box(g, 0.026, 0.014, 0.22, black, -0.036, 0.143, 0.04);
      box(g, 0.026, 0.014, 0.22, black, 0.036, 0.143, 0.04);
      box(g, 0.044, 0.085, 0.075, mk(0xd9a35a, { rough: 0.9, metal: 0 }), -0.036, 0.195, 0.07, { rx: -0.2 });
      box(g, 0.044, 0.07, 0.075, mk(0xc98f47, { rough: 0.9, metal: 0 }), 0.036, 0.18, 0.0, { rx: 0.15 });
      box(g, 0.02, 0.035, 0.05, accent, 0.075, 0.13, -0.02);
      // stock, grip, pressure gauge
      box(g, 0.09, 0.16, 0.32, body, 0, 0.005, 0.38);
      box(g, 0.1, 0.19, 0.04, black, 0, 0.0, 0.54);
      box(g, 0.064, 0.17, 0.09, dark, 0, -0.115, 0.18, { rx: -0.22 });
      box(g, 0.058, 0.15, 0.075, dark, 0, -0.06, -0.3, { rx: 0.18 });
      ball(g, 0.036, glowGold, 0.085, 0.04, -0.12, 0.5, 1, 1, 10);
      muzzleZ = 1.0;
      break;
    }

    // ---- Staple Gun: yellow power-tool of office warfare
    case 'nail': {
      box(g, 0.11, 0.15, 0.34, body, 0, 0.07, -0.05);
      box(g, 0.114, 0.03, 0.36, dark, 0, -0.012, -0.05);
      // staple magazine on top
      box(g, 0.056, 0.05, 0.32, steel, 0, 0.168, -0.14);
      box(g, 0.036, 0.022, 0.27, accent, 0, 0.198, -0.15);
      for (let i = 0; i < 5; i++) box(g, 0.07, 0.018, 0.016, steel, 0, 0.186, -0.02 - i * 0.05);
      // chunky nose
      box(g, 0.075, 0.085, 0.24, steel, 0, 0.065, -0.34);
      box(g, 0.095, 0.13, 0.045, dark, 0, 0.06, -0.455);
      box(g, 0.04, 0.04, 0.05, glowGold, 0, 0.06, -0.42);
      // grip + battery
      box(g, 0.082, 0.21, 0.105, dark, 0, -0.095, 0.085, { rx: -0.25 });
      box(g, 0.1, 0.14, 0.13, steel, 0, -0.06, 0.21);
      box(g, 0.104, 0.035, 0.134, accent, 0, -0.02, 0.21);
      box(g, 0.105, 0.15, 0.045, mk(0x1d1f22, { rough: 0.7 }), 0, 0.07, 0.135);
      box(g, 0.022, 0.055, 0.022, accent, 0, 0.02, 0.015, { rx: -0.3 });
      for (const sx of [-1, 1]) cylY(g, 0.018, 0.018, 0.122, accent, sx * 0.0 + sx * 0.048, 0.07, 0.0, { seg: 8 });
      muzzleZ = 0.5;
      break;
    }

    // ---- Pop Quiz: fat grenade pistol
    case 'grenadePistol': {
      cylZ(g, 0.078, 0.084, 0.32, body, 0, 0.085, -0.22, { seg: 14 });
      cylZ(g, 0.094, 0.094, 0.055, accent, 0, 0.085, -0.385, { seg: 14 });
      cylZ(g, 0.062, 0.062, 0.02, black, 0, 0.085, -0.418, { seg: 12 });
      const drum = new THREE.Mesh(GEO.cyl(0.1, 0.1, 0.17, 14), steel);
      drum.rotation.x = Math.PI / 2; drum.position.set(0, 0.075, 0.0); g.add(drum);
      for (let i = 0; i < 3; i++) {
        const a = i * 2.1 + 0.4;
        const hole = new THREE.Mesh(GEO.cyl(0.03, 0.03, 0.176, 8), accent);
        hole.rotation.x = Math.PI / 2; hole.position.set(Math.cos(a) * 0.055, 0.075 + Math.sin(a) * 0.055, 0.0); g.add(hole);
      }
      box(g, 0.09, 0.11, 0.22, body, 0, 0.025, 0.12);
      box(g, 0.09, 0.21, 0.11, accent, 0, -0.1, 0.17, { rx: 0.28 });
      box(g, 0.096, 0.03, 0.114, dark, 0, -0.195, 0.225, { rx: 0.28 });
      box(g, 0.03, 0.055, 0.04, dark, 0, 0.14, 0.19, { rx: -0.4 });
      box(g, 0.02, 0.04, 0.025, dark, 0, 0.175, -0.34);
      ring(g, 0.045, 0.01, dark, 0, -0.02, 0.125, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      box(g, 0.018, 0.045, 0.022, dark, 0, 0.02, 0.12, { rx: -0.3 });
      muzzleZ = 0.43;
      break;
    }

    // ---- Mosquito: twin pod homing launcher
    case 'mosquito': {
      box(g, 0.11, 0.14, 0.36, body, 0, 0.04, 0.06);
      box(g, 0.115, 0.035, 0.2, accent, 0, 0.115, 0.02);
      for (const sx of [-1, 1]) {
        cylZ(g, 0.062, 0.062, 0.44, body, sx * 0.066, 0.07, -0.2, { seg: 12 });
        cylZ(g, 0.068, 0.068, 0.055, glowRed, sx * 0.066, 0.07, -0.42, { seg: 12 });
        cylZ(g, 0.046, 0.046, 0.02, black, sx * 0.066, 0.07, -0.452, { seg: 10 });
        box(g, 0.02, 0.07, 0.16, steel, sx * 0.13, 0.07, -0.2);
      }
      // wings / fins and sensor eye
      box(g, 0.2, 0.022, 0.2, steel, -0.16, 0.1, 0.08, { rz: 0.22 });
      box(g, 0.2, 0.022, 0.2, steel, 0.16, 0.1, 0.08, { rz: -0.22 });
      box(g, 0.04, 0.09, 0.08, dark, 0, 0.14, 0.02);
      ball(g, 0.042, glowRed, 0, 0.195, 0.02, 1, 1, 1, 12);
      cylY(g, 0.007, 0.007, 0.16, steel, 0.04, 0.26, 0.07, { rz: -0.3 });
      cylY(g, 0.007, 0.007, 0.14, steel, -0.04, 0.25, 0.07, { rz: 0.3 });
      // grips + skeletal stock
      box(g, 0.06, 0.17, 0.085, dark, 0, -0.11, 0.14, { rx: -0.22 });
      box(g, 0.055, 0.14, 0.07, dark, 0, -0.075, -0.2, { rx: 0.15 });
      box(g, 0.06, 0.055, 0.3, body, 0, 0.03, 0.38);
      box(g, 0.08, 0.2, 0.045, dark, 0, 0.03, 0.53);
      box(g, 0.036, 0.03, 0.26, glowRed, 0, 0.07, 0.38);
      muzzleZ = 0.55;
      break;
    }

    // ---- Freedom Delivery System: a handheld mini-nuke. Subtle it is not.
    case 'nuke': {
      // launcher cradle
      box(g, 0.13, 0.14, 0.5, mk(0x3d4a36, { rough: 0.6, metal: 0.4 }), 0, -0.06, -0.02);
      cylZ(g, 0.066, 0.066, 0.66, steel, 0, -0.075, -0.1, { seg: 12 });
      box(g, 0.07, 0.17, 0.09, dark, 0, -0.19, 0.1, { rx: -0.2 });
      box(g, 0.06, 0.14, 0.075, dark, 0, -0.16, -0.3, { rx: 0.15 });
      // aim box with glowing lens
      box(g, 0.07, 0.11, 0.14, dark, 0.13, 0.12, -0.02);
      box(g, 0.014, 0.06, 0.08, glowGold, 0.168, 0.12, -0.035);
      box(g, 0.05, 0.1, 0.05, dark, 0.1, 0.04, -0.02);
      // the big yellow bomb
      cylZ(g, 0.112, 0.112, 0.62, accent, 0, 0.14, -0.2, { seg: 16 });
      cylZ(g, 0.118, 0.118, 0.075, black, 0, 0.14, -0.1, { seg: 16 });
      cylZ(g, 0.118, 0.118, 0.075, black, 0, 0.14, -0.38, { seg: 16 });
      cylZ(g, 0.07, 0.07, 0.07, mk(0xeeeae0, { rough: 0.5, metal: 0.2 }), 0, 0.14, -0.24, { seg: 14 });
      cylZ(g, 0.113, 0.002, 0.27, accent, 0, 0.14, -0.645, { seg: 16 });
      cylZ(g, 0.05, 0.05, 0.04, black, 0, 0.14, -0.78, { seg: 12 });
      // tail fins
      for (const sx of [-1, 1]) {
        box(g, 0.025, 0.27, 0.24, mk(0x30343a, { rough: 0.6, metal: 0.5 }), sx * 0.155, 0.14, 0.17);
        box(g, 0.025, 0.1, 0.26, accent, sx * 0.155, 0.255, 0.17);
      }
      box(g, 0.32, 0.025, 0.24, mk(0x30343a, { rough: 0.6, metal: 0.5 }), 0, 0.27, 0.17);
      box(g, 0.24, 0.022, 0.22, accent, 0, 0.286, 0.17);
      // warning plate and side pipes
      box(g, 0.086, 0.1, 0.3, mk(0x2e372a, { rough: 0.6, metal: 0.4 }), -0.13, 0.02, -0.1);
      box(g, 0.012, 0.075, 0.22, mk(0xe7b21c, { rough: 0.5, metal: 0.2 }), -0.18, 0.02, -0.1);
      // shoulder rest
      box(g, 0.12, 0.2, 0.09, mk(0x2c2f2a, { rough: 0.8 }), 0, 0.04, 0.38);
      box(g, 0.11, 0.13, 0.11, accent, 0, 0.04, 0.31);
      muzzleZ = 0.86;
      break;
    }

    // ---- M716: modular HK-style rifle with rail and holographic sight
    case 'hk416': {
      box(g, 0.088, 0.115, 0.46, body, 0, 0.03, -0.06);
      box(g, 0.078, 0.055, 0.44, accent, 0, 0.108, -0.05);
      for (let i = 0; i < 6; i++) box(g, 0.084, 0.016, 0.03, steel, 0, 0.142, -0.24 + i * 0.075);
      box(g, 0.082, 0.082, 0.3, body, 0, 0.035, -0.42);
      for (let i = 0; i < 3; i++) box(g, 0.09, 0.022, 0.04, dark, 0, 0.04, -0.32 - i * 0.1);
      cylZ(g, 0.02, 0.019, 0.34, steel, 0, 0.05, -0.72);
      box(g, 0.036, 0.09, 0.045, steel, 0, 0.085, -0.58);
      box(g, 0.05, 0.05, 0.12, dark, 0, 0.05, -0.92);
      // holographic sight
      box(g, 0.065, 0.035, 0.12, dark, 0, 0.16, -0.1);
      box(g, 0.072, 0.07, 0.03, dark, 0, 0.2, -0.165);
      box(g, 0.072, 0.07, 0.03, dark, 0, 0.2, -0.035);
      box(g, 0.078, 0.02, 0.13, dark, 0, 0.238, -0.1);
      box(g, 0.05, 0.05, 0.012, lensBlue, 0, 0.2, -0.17);
      // stock, grip, magazine
      cylZ(g, 0.035, 0.035, 0.22, steel, 0, 0.055, 0.26);
      box(g, 0.075, 0.14, 0.26, body, 0, 0.02, 0.35);
      box(g, 0.088, 0.17, 0.04, black, 0, 0.0, 0.49);
      box(g, 0.062, 0.17, 0.085, dark, 0, -0.1, 0.09, { rx: -0.3 });
      box(g, 0.06, 0.23, 0.1, steel, 0, -0.135, -0.08, { rx: 0.16 });
      box(g, 0.064, 0.03, 0.105, accent, 0, -0.255, -0.062, { rx: 0.16 });
      ring(g, 0.036, 0.008, dark, 0, -0.01, 0.015, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      ball(g, 0.018, steel, 0, 0.06, 0.36, 1, 1, 1, 8);
      muzzleZ = 1.0;
      break;
    }

    // ---- AK-9 Sabre: AK-74 with wood furniture and curved magazine
    case 'ak74': {
      box(g, 0.082, 0.115, 0.42, steel, 0, 0.03, -0.04);
      box(g, 0.086, 0.03, 0.44, steel, 0, 0.1, -0.04);
      box(g, 0.09, 0.085, 0.25, body, 0, 0.02, -0.36);
      box(g, 0.07, 0.05, 0.2, body, 0, 0.1, -0.36);
      cylZ(g, 0.022, 0.02, 0.58, steel, 0, 0.12, -0.5);
      cylZ(g, 0.018, 0.017, 0.54, steel, 0, 0.045, -0.52);
      box(g, 0.06, 0.05, 0.17, steel, 0, 0.065, -0.86);
      for (let i = 0; i < 2; i++) box(g, 0.064, 0.05, 0.028, black, 0, 0.065, -0.84 - i * 0.055);
      box(g, 0.02, 0.07, 0.03, steel, 0, 0.135, -0.68);
      box(g, 0.036, 0.045, 0.08, dark, 0, 0.125, -0.08);
      // curved magazine
      box(g, 0.062, 0.16, 0.105, accent, 0.012, -0.1, -0.12, { rx: 0.14, rz: 0.08 });
      box(g, 0.06, 0.16, 0.1, accent, 0.03, -0.24, -0.075, { rx: 0.42, rz: 0.16 });
      box(g, 0.064, 0.03, 0.105, dark, 0.045, -0.32, -0.04, { rx: 0.42, rz: 0.16 });
      // wood stock, grip, guard
      box(g, 0.075, 0.12, 0.4, body, 0, -0.02, 0.38, { rx: 0.09 });
      box(g, 0.088, 0.18, 0.04, black, 0, -0.055, 0.58, { rx: 0.09 });
      box(g, 0.058, 0.16, 0.08, body, 0, -0.1, 0.1, { rx: -0.3 });
      ring(g, 0.036, 0.008, dark, 0, -0.01, 0.02, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      box(g, 0.014, 0.05, 0.18, steel, 0.052, 0.04, -0.02);
      muzzleZ = 0.96;
      break;
    }

    // ---- M4A6: classic M4A1 with carry handle and burst selector
    case 'm4a1': {
      box(g, 0.082, 0.11, 0.34, body, 0, 0.035, -0.08);
      box(g, 0.045, 0.032, 0.3, body, 0, 0.19, -0.06);
      box(g, 0.05, 0.035, 0.06, body, 0, 0.11, -0.2);
      box(g, 0.05, 0.09, 0.04, body, 0, 0.145, 0.08);
      box(g, 0.03, 0.03, 0.04, dark, 0, 0.215, -0.02);
      cylZ(g, 0.048, 0.048, 0.3, accent, 0, 0.045, -0.4);
      for (let i = 0; i < 6; i++) ring(g, 0.05, 0.008, dark, 0, 0.045, -0.28 - i * 0.048);
      cylZ(g, 0.02, 0.019, 0.3, steel, 0, 0.045, -0.68);
      box(g, 0.024, 0.075, 0.035, steel, 0, 0.09, -0.66);
      box(g, 0.052, 0.055, 0.11, dark, 0, 0.045, -0.87);
      cylZ(g, 0.032, 0.032, 0.26, steel, 0, 0.055, 0.23);
      box(g, 0.072, 0.13, 0.2, body, 0, 0.025, 0.35);
      box(g, 0.085, 0.17, 0.035, black, 0, 0.02, 0.46);
      box(g, 0.08, 0.04, 0.12, accent, 0, -0.025, 0.32);
      box(g, 0.06, 0.16, 0.08, dark, 0, -0.09, 0.07, { rx: -0.3 });
      box(g, 0.058, 0.22, 0.095, steel, 0, -0.14, -0.1, { rx: 0.04 });
      box(g, 0.062, 0.03, 0.1, steel, 0, -0.255, -0.09, { rx: 0.04 });
      ring(g, 0.036, 0.008, dark, 0, 0, 0.0, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.94;
      break;
    }

    // ---- M79B: fat break-action blooper with wood stock
    case 'm79': {
      cylZ(g, 0.085, 0.085, 0.56, steel, 0, 0.09, -0.42, { seg: 14 });
      cylZ(g, 0.094, 0.094, 0.05, accent, 0, 0.09, -0.705, { seg: 14 });
      cylZ(g, 0.07, 0.07, 0.02, black, 0, 0.09, -0.735, { seg: 12 });
      cylZ(g, 0.09, 0.09, 0.05, accent, 0, 0.09, -0.16, { seg: 14 });
      box(g, 0.13, 0.18, 0.24, steel, 0, 0.035, -0.04);
      ball(g, 0.036, dark, 0.068, 0.05, -0.02, 1, 1, 1, 8);
      box(g, 0.04, 0.06, 0.05, dark, 0.075, 0.1, 0.03);
      box(g, 0.105, 0.17, 0.44, body, 0, -0.01, 0.3, { rx: 0.1 });
      box(g, 0.12, 0.2, 0.045, black, 0, -0.04, 0.53, { rx: 0.1 });
      box(g, 0.1, 0.12, 0.2, body, 0, 0.0, 0.2);
      box(g, 0.13, 0.07, 0.26, body, 0, -0.005, -0.32);
      box(g, 0.035, 0.05, 0.06, dark, 0, 0.185, -0.1);
      box(g, 0.04, 0.14, 0.016, accent, 0, 0.26, -0.13, { rx: -0.25 });
      box(g, 0.015, 0.05, 0.03, dark, 0, 0.185, -0.68);
      ring(g, 0.045, 0.009, dark, 0, -0.06, -0.02, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.78;
      break;
    }

    // ---- AT-7: disposable launcher tube with sights and shoulder rest
    case 'at4': {
      cylZ(g, 0.074, 0.082, 1.0, body, 0, 0.11, -0.12, { seg: 14 });
      cylZ(g, 0.088, 0.088, 0.07, accent, 0, 0.11, -0.6, { seg: 14 });
      cylZ(g, 0.094, 0.094, 0.05, dark, 0, 0.11, -0.645, { seg: 14 });
      cylZ(g, 0.078, 0.07, 0.1, steel, 0, 0.11, 0.42, { seg: 14 });
      cylZ(g, 0.082, 0.05, 0.07, black, 0, 0.11, 0.47, { seg: 14 });
      box(g, 0.036, 0.11, 0.05, dark, 0, 0.23, -0.5);
      box(g, 0.02, 0.05, 0.03, accent, 0, 0.285, -0.5);
      box(g, 0.05, 0.09, 0.06, dark, 0, 0.22, 0.12);
      box(g, 0.03, 0.035, 0.015, lensBlue, 0, 0.235, 0.085);
      box(g, 0.068, 0.17, 0.085, dark, 0, -0.05, -0.02, { rx: -0.15 });
      box(g, 0.066, 0.14, 0.08, dark, 0, -0.04, 0.16, { rx: -0.15 });
      ring(g, 0.04, 0.009, dark, 0, -0.02, 0.06, { rx: Math.PI / 2, arc: Math.PI });
      box(g, 0.11, 0.07, 0.26, body, 0, -0.055, 0.24);
      box(g, 0.12, 0.03, 0.06, accent, 0, -0.09, 0.34);
      box(g, 0.016, 0.03, 0.5, dark, 0.085, 0.07, -0.16);
      muzzleZ = 0.72;
      break;
    }

    // ---- G36K Stinger: polymer carbine with a raised carry-handle rail
    case 'g36': {
      box(g, 0.09, 0.14, 0.44, body, 0, 0.035, -0.04);
      box(g, 0.05, 0.045, 0.5, body, 0, 0.155, -0.05);
      for (let i = 0; i < 5; i++) box(g, 0.056, 0.04, 0.035, accent, 0, 0.205, -0.24 + i * 0.05);
      box(g, 0.03, 0.03, 0.07, dark, 0, 0.185, -0.24);
      box(g, 0.082, 0.09, 0.24, accent, 0, 0.035, -0.38);
      for (let i = 0; i < 3; i++) box(g, 0.09, 0.03, 0.03, dark, 0, 0.035, -0.31 - i * 0.065);
      cylZ(g, 0.02, 0.019, 0.32, steel, 0, 0.055, -0.64);
      box(g, 0.045, 0.05, 0.1, dark, 0, 0.055, -0.83);
      box(g, 0.03, 0.04, 0.02, accent, 0, 0.12, -0.82);
      box(g, 0.06, 0.16, 0.1, steel, -0.008, -0.1, -0.12, { rx: 0.12 });
      box(g, 0.058, 0.15, 0.095, steel, -0.02, -0.235, -0.095, { rx: 0.36 });
      box(g, 0.062, 0.03, 0.1, dark, -0.028, -0.31, -0.07, { rx: 0.36 });
      box(g, 0.05, 0.04, 0.34, body, 0, 0.09, 0.34);
      box(g, 0.05, 0.045, 0.32, body, 0, -0.03, 0.35, { rx: -0.2 });
      box(g, 0.07, 0.2, 0.045, dark, 0, 0.03, 0.52);
      box(g, 0.06, 0.16, 0.085, dark, 0, -0.1, 0.07, { rx: -0.28 });
      ring(g, 0.036, 0.008, dark, 0, -0.01, -0.0, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.9;
      break;
    }

    // ---- AK-9U: stubby AKS-74U with conical muzzle booster and triangle stock
    case 'aks74u': {
      box(g, 0.084, 0.12, 0.36, steel, 0, 0.03, -0.02);
      box(g, 0.09, 0.085, 0.18, body, 0, 0.02, -0.28);
      box(g, 0.072, 0.05, 0.16, body, 0, 0.105, -0.27);
      cylZ(g, 0.02, 0.019, 0.4, steel, 0, 0.12, -0.4);
      cylZ(g, 0.019, 0.018, 0.34, steel, 0, 0.045, -0.42);
      cylZ(g, 0.036, 0.026, 0.11, dark, 0, 0.05, -0.61, { seg: 12 });
      cylZ(g, 0.044, 0.04, 0.035, accent, 0, 0.05, -0.665, { seg: 12 });
      box(g, 0.02, 0.06, 0.03, steel, 0, 0.115, -0.5);
      box(g, 0.034, 0.04, 0.07, dark, 0, 0.12, -0.06);
      box(g, 0.062, 0.15, 0.1, accent, 0.012, -0.095, -0.1, { rx: 0.18, rz: 0.1 });
      box(g, 0.06, 0.13, 0.095, accent, 0.03, -0.225, -0.055, { rx: 0.48, rz: 0.18 });
      box(g, 0.064, 0.028, 0.1, dark, 0.045, -0.295, -0.02, { rx: 0.48, rz: 0.18 });
      box(g, 0.03, 0.03, 0.32, steel, 0, 0.1, 0.3);
      box(g, 0.03, 0.03, 0.34, steel, 0, -0.035, 0.28, { rx: -0.22 });
      box(g, 0.03, 0.15, 0.03, steel, 0, 0.02, 0.2);
      box(g, 0.07, 0.17, 0.035, black, 0, -0.015, 0.46);
      box(g, 0.058, 0.15, 0.08, dark, 0, -0.095, 0.1, { rx: -0.3 });
      ring(g, 0.036, 0.008, dark, 0, -0.01, 0.03, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.7;
      break;
    }

    // ---- M82A2 Longfire: huge anti-materiel rifle with arrow muzzle brake
    case 'barrett': {
      box(g, 0.085, 0.12, 0.5, body, 0, 0.02, 0.0);
      cylZ(g, 0.028, 0.026, 0.7, steel, 0, 0.055, -0.62);
      box(g, 0.04, 0.065, 0.2, dark, 0, 0.055, -0.46);
      box(g, 0.1, 0.085, 0.16, steel, 0, 0.055, -1.02);
      box(g, 0.13, 0.03, 0.05, dark, 0, 0.055, -1.0);
      box(g, 0.13, 0.03, 0.05, dark, 0, 0.055, -1.08);
      box(g, 0.07, 0.06, 0.05, black, 0, 0.055, -1.12);
      cylZ(g, 0.046, 0.046, 0.4, dark, 0, 0.19, -0.02);
      cylZ(g, 0.074, 0.052, 0.14, dark, 0, 0.19, -0.28);
      cylZ(g, 0.056, 0.062, 0.1, dark, 0, 0.19, 0.22);
      cylZ(g, 0.064, 0.064, 0.014, lensBlue, 0, 0.19, -0.352);
      cylY(g, 0.026, 0.026, 0.055, dark, 0, 0.25, -0.02, { seg: 8 });
      box(g, 0.05, 0.07, 0.04, dark, 0, 0.13, -0.14);
      box(g, 0.05, 0.07, 0.04, dark, 0, 0.13, 0.1);
      box(g, 0.07, 0.2, 0.17, steel, 0, -0.14, -0.03);
      box(g, 0.074, 0.03, 0.175, accent, 0, -0.22, -0.03);
      box(g, 0.08, 0.2, 0.36, body, 0, -0.02, 0.34);
      box(g, 0.1, 0.24, 0.05, black, 0, -0.03, 0.53);
      box(g, 0.07, 0.03, 0.16, dark, 0, -0.11, 0.33);
      box(g, 0.06, 0.16, 0.08, dark, 0, -0.1, 0.13, { rx: -0.26 });
      box(g, 0.03, 0.03, 0.4, steel, -0.07, -0.03, -0.7, { rz: 0.12 });
      box(g, 0.03, 0.03, 0.4, steel, 0.07, -0.03, -0.7, { rz: -0.12 });
      box(g, 0.03, 0.05, 0.04, accent, 0, 0.11, -0.34);
      muzzleZ = 1.16;
      break;
    }

    // ---- M14E7 Falcon: EBR chassis marksman rifle with scope
    case 'm14': {
      box(g, 0.09, 0.12, 0.46, body, 0, 0.03, -0.02);
      cylZ(g, 0.022, 0.02, 0.62, steel, 0, 0.05, -0.54);
      box(g, 0.045, 0.045, 0.12, dark, 0, 0.05, -0.88);
      box(g, 0.02, 0.07, 0.03, steel, 0, 0.1, -0.7);
      box(g, 0.1, 0.05, 0.52, accent, 0, 0.1, -0.04);
      for (let i = 0; i < 5; i++) box(g, 0.05, 0.03, 0.04, dark, 0, 0.145, -0.26 + i * 0.09);
      box(g, 0.094, 0.04, 0.4, accent, 0, -0.045, -0.12);
      cylZ(g, 0.04, 0.04, 0.34, dark, 0, 0.205, -0.04);
      cylZ(g, 0.06, 0.045, 0.11, dark, 0, 0.205, -0.255);
      cylZ(g, 0.046, 0.052, 0.08, dark, 0, 0.205, 0.16);
      cylZ(g, 0.052, 0.052, 0.012, lensBlue, 0, 0.205, -0.312);
      cylY(g, 0.02, 0.02, 0.045, dark, 0, 0.25, -0.04, { seg: 8 });
      box(g, 0.04, 0.06, 0.035, dark, 0, 0.15, -0.16);
      box(g, 0.04, 0.06, 0.035, dark, 0, 0.15, 0.08);
      box(g, 0.062, 0.21, 0.115, steel, 0, -0.145, -0.09, { rx: 0.05 });
      box(g, 0.066, 0.03, 0.12, dark, 0, -0.255, -0.08, { rx: 0.05 });
      box(g, 0.062, 0.17, 0.085, dark, 0, -0.1, 0.1, { rx: -0.28 });
      box(g, 0.07, 0.06, 0.32, accent, 0, 0.06, 0.34);
      box(g, 0.085, 0.15, 0.22, body, 0, -0.005, 0.36);
      box(g, 0.09, 0.05, 0.2, dark, 0, 0.075, 0.36);
      box(g, 0.1, 0.19, 0.04, black, 0, -0.01, 0.49);
      cylY(g, 0.024, 0.026, 0.12, dark, 0, -0.12, -0.34, { seg: 8 });
      ring(g, 0.036, 0.008, dark, 0, -0.005, 0.02, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.97;
      break;
    }

    // ---- SVD-2: long Dragunov with wood thumbhole stock and PSO scope
    case 'svd': {
      box(g, 0.082, 0.12, 0.44, steel, 0, 0.03, -0.04);
      box(g, 0.088, 0.08, 0.26, body, 0, 0.02, -0.36);
      box(g, 0.07, 0.05, 0.22, body, 0, 0.095, -0.36);
      cylZ(g, 0.02, 0.018, 0.72, steel, 0, 0.055, -0.56);
      box(g, 0.05, 0.055, 0.16, steel, 0, 0.055, -0.98);
      for (let i = 0; i < 2; i++) box(g, 0.056, 0.056, 0.026, black, 0, 0.055, -0.95 - i * 0.055);
      box(g, 0.016, 0.075, 0.025, steel, 0, 0.125, -0.78);
      cylZ(g, 0.04, 0.04, 0.32, dark, 0, 0.19, -0.04);
      cylZ(g, 0.062, 0.046, 0.13, dark, 0, 0.19, -0.27);
      cylZ(g, 0.044, 0.05, 0.08, dark, 0, 0.19, 0.15);
      cylZ(g, 0.054, 0.054, 0.014, lensBlue, 0, 0.19, -0.342);
      box(g, 0.064, 0.06, 0.11, body, 0, 0.19, 0.0);
      cylY(g, 0.02, 0.02, 0.04, dark, 0.05, 0.2, -0.02, { seg: 8, rz: 0.6 });
      box(g, 0.04, 0.06, 0.035, dark, 0, 0.14, -0.15);
      box(g, 0.04, 0.06, 0.035, dark, 0, 0.14, 0.07);
      box(g, 0.06, 0.17, 0.1, steel, 0.005, -0.11, -0.12, { rx: 0.16 });
      box(g, 0.058, 0.12, 0.095, steel, 0.015, -0.24, -0.075, { rx: 0.45 });
      box(g, 0.075, 0.12, 0.42, body, 0, -0.015, 0.37, { rx: 0.08 });
      box(g, 0.09, 0.055, 0.22, body, 0, 0.065, 0.32, { rx: 0.08 });
      box(g, 0.05, 0.07, 0.16, body, 0, -0.085, 0.32);
      box(g, 0.06, 0.03, 0.11, dark, 0, -0.055, 0.31);
      box(g, 0.09, 0.19, 0.04, black, 0, -0.04, 0.58, { rx: 0.08 });
      box(g, 0.058, 0.15, 0.08, dark, 0, -0.095, 0.09, { rx: -0.3 });
      ring(g, 0.036, 0.008, dark, 0, -0.01, 0.01, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 1.08;
      break;
    }

    // ---- UZ-9 Wasp: compact boxy SMG with magazine in the grip and wire stock
    case 'uzi': {
      box(g, 0.085, 0.14, 0.34, body, 0, 0.08, -0.06);
      box(g, 0.09, 0.03, 0.2, accent, 0, 0.155, -0.08);
      for (let i = 0; i < 3; i++) box(g, 0.03, 0.022, 0.03, black, 0.02, 0.175, 0.02 - i * 0.07);
      cylZ(g, 0.025, 0.025, 0.16, steel, 0, 0.09, -0.3);
      cylZ(g, 0.032, 0.032, 0.045, dark, 0, 0.09, -0.395);
      box(g, 0.02, 0.05, 0.03, steel, 0, 0.155, -0.29);
      box(g, 0.06, 0.24, 0.095, steel, 0, -0.1, 0.035, { rx: -0.06 });
      box(g, 0.075, 0.115, 0.115, dark, 0, -0.02, 0.04, { rx: -0.06 });
      box(g, 0.064, 0.028, 0.1, accent, 0, -0.222, 0.048, { rx: -0.06 });
      box(g, 0.022, 0.022, 0.32, steel, -0.04, 0.11, 0.3);
      box(g, 0.022, 0.022, 0.32, steel, 0.04, 0.11, 0.3);
      box(g, 0.1, 0.13, 0.028, dark, 0, 0.06, 0.46);
      box(g, 0.02, 0.11, 0.02, steel, -0.04, 0.04, 0.18);
      box(g, 0.02, 0.11, 0.02, steel, 0.04, 0.04, 0.18);
      ring(g, 0.045, 0.008, dark, 0, 0.0, -0.12, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      ring(g, 0.03, 0.007, steel, 0, 0.03, -0.225);
      muzzleZ = 0.46;
      break;
    }

    // ---- KR-11: blocky Vector silhouette with super-V lower and raked magazine
    case 'vector': {
      box(g, 0.09, 0.17, 0.42, body, 0, 0.07, -0.04);
      box(g, 0.094, 0.05, 0.34, accent, 0, 0.17, -0.06);
      for (let i = 0; i < 4; i++) box(g, 0.05, 0.022, 0.03, dark, 0, 0.2, 0.05 - i * 0.06);
      box(g, 0.084, 0.13, 0.26, accent, 0, -0.03, -0.16, { rx: -0.22 });
      box(g, 0.07, 0.07, 0.2, dark, 0, 0.0, -0.24, { rx: -0.22 });
      cylZ(g, 0.024, 0.024, 0.18, steel, 0, 0.11, -0.33);
      cylZ(g, 0.034, 0.034, 0.08, dark, 0, 0.11, -0.41, { seg: 8 });
      box(g, 0.05, 0.055, 0.02, accent, 0, 0.11, -0.455);
      box(g, 0.052, 0.03, 0.08, dark, 0, 0.215, -0.12);
      box(g, 0.044, 0.05, 0.012, glowRed, 0, 0.245, -0.155);
      box(g, 0.054, 0.05, 0.022, dark, 0, 0.245, -0.085);
      box(g, 0.058, 0.24, 0.1, steel, 0, -0.16, -0.2, { rx: -0.3 });
      box(g, 0.062, 0.03, 0.105, dark, 0, -0.275, -0.235, { rx: -0.3 });
      box(g, 0.06, 0.16, 0.08, dark, 0, -0.09, 0.09, { rx: -0.25 });
      ring(g, 0.042, 0.009, dark, 0, 0.0, 0.02, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      box(g, 0.045, 0.045, 0.36, body, 0, 0.12, 0.32);
      box(g, 0.045, 0.05, 0.32, body, 0, -0.01, 0.34, { rx: -0.18 });
      box(g, 0.045, 0.18, 0.03, body, 0, 0.06, 0.21);
      box(g, 0.075, 0.2, 0.04, dark, 0, 0.04, 0.51);
      muzzleZ = 0.5;
      break;
    }

    // ---- M1A3 Trapper: classic Thompson with finned barrel, wood stock and stick mag
    case 'thompson': {
      box(g, 0.082, 0.11, 0.42, body, 0, 0.035, 0.0);
      cylZ(g, 0.022, 0.02, 0.42, steel, 0, 0.055, -0.38);
      for (let i = 0; i < 7; i++) ring(g, 0.03, 0.009, steel, 0, 0.055, -0.22 - i * 0.05);
      box(g, 0.048, 0.05, 0.13, dark, 0, 0.055, -0.63);
      for (let i = 0; i < 3; i++) box(g, 0.052, 0.02, 0.02, accent, 0, 0.07, -0.6 - i * 0.035);
      box(g, 0.018, 0.05, 0.025, steel, 0, 0.105, -0.56);
      box(g, 0.04, 0.04, 0.05, dark, 0, 0.11, 0.12);
      ball(g, 0.024, steel, 0.05, 0.08, 0.05, 1, 1, 1, 8);
      box(g, 0.078, 0.125, 0.42, body, 0, -0.02, 0.4, { rx: 0.12 });
      box(g, 0.09, 0.185, 0.04, black, 0, -0.06, 0.6, { rx: 0.12 });
      box(g, 0.062, 0.15, 0.085, body, 0, -0.09, 0.13, { rx: -0.28 });
      box(g, 0.07, 0.075, 0.16, body, 0, 0.0, -0.28);
      box(g, 0.05, 0.3, 0.085, steel, 0, -0.17, -0.1, { rx: 0.08 });
      box(g, 0.054, 0.03, 0.09, accent, 0, -0.31, -0.08, { rx: 0.08 });
      ring(g, 0.045, 0.008, dark, 0, -0.06, -0.02, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      ring(g, 0.035, 0.008, dark, 0, -0.02, 0.03, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      box(g, 0.014, 0.04, 0.15, steel, 0.046, 0.05, -0.1);
      muzzleZ = 0.72;
      break;
    }

    // ---- M60E6: belt-fed hog with ammo box, carry handle and folded bipod
    case 'm60': {
      box(g, 0.12, 0.17, 0.5, body, 0, 0.03, -0.03);
      box(g, 0.07, 0.04, 0.34, accent, 0, 0.13, -0.08);
      cylZ(g, 0.03, 0.028, 0.66, steel, 0, 0.06, -0.6);
      for (const z of [-0.4, -0.52, -0.64, -0.76]) cylZ(g, 0.044, 0.044, 0.03, dark, 0, 0.06, z);
      box(g, 0.055, 0.055, 0.1, dark, 0, 0.06, -0.94);
      box(g, 0.022, 0.07, 0.03, accent, 0, 0.11, -0.9);
      box(g, 0.03, 0.03, 0.24, dark, 0, 0.24, -0.3);
      box(g, 0.03, 0.1, 0.035, dark, 0, 0.18, -0.2);
      box(g, 0.03, 0.1, 0.035, dark, 0, 0.18, -0.4);
      box(g, 0.16, 0.2, 0.22, mk(0x3a4230, { rough: 0.65, metal: 0.3 }), -0.11, -0.12, -0.04);
      box(g, 0.165, 0.035, 0.225, accent, -0.11, -0.01, -0.04);
      for (let i = 0; i < 5; i++) box(g, 0.035, 0.032, 0.06, glowGold, -0.05, -0.02 + i * 0.05, -0.15 + i * 0.03);
      box(g, 0.1, 0.17, 0.36, body, 0, 0.0, 0.38);
      box(g, 0.11, 0.19, 0.045, black, 0, -0.01, 0.58);
      box(g, 0.064, 0.17, 0.085, dark, 0, -0.11, 0.12, { rx: -0.2 });
      box(g, 0.03, 0.03, 0.36, steel, -0.06, -0.045, -0.64, { rx: 0.2, rz: 0.14 });
      box(g, 0.03, 0.03, 0.36, steel, 0.06, -0.045, -0.64, { rx: 0.2, rz: -0.14 });
      box(g, 0.06, 0.1, 0.06, dark, 0, 0.06, -0.88);
      ring(g, 0.04, 0.009, dark, 0, -0.03, 0.08, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 1.0;
      break;
    }

    // ---- MG-39 Bulwark: MG42 silhouette with perforated shroud, belt and wood stock
    case 'mg42': {
      box(g, 0.11, 0.16, 0.46, body, 0, 0.04, 0.02);
      cylZ(g, 0.06, 0.052, 0.56, body, 0, 0.075, -0.5, { seg: 14 });
      for (let i = 0; i < 7; i++) box(g, 0.132, 0.036, 0.028, black, 0, 0.075, -0.27 - i * 0.07);
      cylZ(g, 0.045, 0.03, 0.1, steel, 0, 0.075, -0.82, { seg: 12 });
      box(g, 0.02, 0.07, 0.03, steel, 0, 0.13, -0.78);
      box(g, 0.07, 0.045, 0.26, accent, 0, 0.14, 0.0);
      for (let i = 0; i < 5; i++) box(g, 0.034, 0.03, 0.05, glowGold, 0.03 + i * 0.018, 0.145, -0.16 - i * 0.04);
      box(g, 0.088, 0.135, 0.4, accent, 0, -0.005, 0.42, { rx: 0.06 });
      box(g, 0.1, 0.185, 0.04, black, 0, -0.02, 0.62, { rx: 0.06 });
      box(g, 0.064, 0.16, 0.085, dark, 0, -0.1, 0.14, { rx: -0.25 });
      box(g, 0.03, 0.03, 0.26, dark, 0.07, 0.2, -0.34);
      box(g, 0.03, 0.09, 0.03, dark, 0.07, 0.16, -0.24);
      box(g, 0.03, 0.09, 0.03, dark, 0.07, 0.16, -0.44);
      box(g, 0.035, 0.035, 0.42, steel, -0.075, -0.04, -0.42, { rz: 0.18 });
      box(g, 0.035, 0.035, 0.42, steel, 0.005, 0.2, -0.42, { rz: -0.1 });
      ring(g, 0.04, 0.009, dark, 0, -0.03, 0.08, { rx: Math.PI / 2, arc: Math.PI, rz: 0.2 });
      muzzleZ = 0.9;
      break;
    }

    default: {
      box(g, 0.09, 0.13, 0.45, body, 0, 0.03, -0.1);
      cylZ(g, 0.03, 0.03, 0.45, steel, 0, 0.05, -0.55);
      box(g, 0.08, 0.16, 0.3, body, 0, -0.02, 0.26);
      box(g, 0.06, 0.17, 0.08, dark, 0, -0.11, 0.08, { rx: -0.25 });
      muzzleZ = 0.82;
    }
  }

  // Charm on the side of the gun
  let charmPivot = null;
  if (charm && charm !== 'none' && charm !== 'charm_none') {
    charmPivot = buildCharm(charm);
    const anchorZ = -Math.max(0.25, Math.min(0.55, muzzleZ * 0.5));
    charmPivot.position.set(0.13, 0.0, anchorZ);
    g.add(charmPivot);
  }

  // Muzzle flash anchor
  const flash = new THREE.Mesh(GEO.sphere(8), new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
  flash.scale.setScalar(0.001);
  flash.position.set(0, 0.06, -muzzleZ - 0.02);
  flash.userData.isFlash = true;
  g.add(flash);

  g.scale.setScalar(scale);
  g.userData = { weaponId: id, muzzleZ, spinners, charmPivot, flash, shape };
  return g;
}

// Tiny helper so the SMG grip uses the accent colour without re-declaring a material.
function jetOr(a, b) { return a || b; }
