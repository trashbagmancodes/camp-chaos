// Map construction: textured blocks, buildings, trims, signs, jump pads and weapon pedestals.
import * as THREE from 'three';
import { getMap } from '../shared/maps.js';
import { getWeapon, RARITY } from '../shared/weapons.js';
import { mk, box, cylY, GEO, shadowAll } from './model_utils.js';
import { setTextureAnisotropy, materialTexture, groundTexture, signTexture, radialTexture } from './textures.js';
import { buildEnvironment } from './env.js';

const CONTAINER_COLORS = {
  container_red: 0xa6322b, container_blue: 0x2f5f96, container_green: 0x3f7050, container_yellow: 0xd3a12a,
  container_rust: 0x8a4a2e, container_teal: 0x268787, container_orange: 0xcf6a2a,
};
const MAT_DENSITY = {
  concrete: 0.26, sandwall: 0.3, snowwall: 0.3, darkwall: 0.3, metal: 0.32, wood: 0.55, brick: 0.5,
  ice: 0.55, roof: 0.28, snowroof: 0.28, roofdark: 0.28, sandbag: 0.48, hazard: 0.9, plaster: 0.3,
  hedge: 0.42, clubwall: 0.3, roofclub: 0.34, pool: 0.3, container: 0.52,
};

function scaleUV(geo, w, h, d, density) {
  const uv = geo.attributes.uv, n = geo.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i)), nz = Math.abs(n.getZ(i));
    let su, sv;
    if (ny > 0.5) { su = w; sv = d; } else if (nx > 0.5) { su = d; sv = h; } else { su = w; sv = h; }
    uv.setXY(i, uv.getX(i) * su * density, uv.getY(i) * sv * density);
  }
  uv.needsUpdate = true;
}

function makeBlockMaterial(mat) {
  if (CONTAINER_COLORS[mat]) {
    const tex = materialTexture('container');
    return { material: new THREE.MeshStandardMaterial({ map: tex, color: CONTAINER_COLORS[mat], roughness: 0.5, metalness: 0.42 }), density: MAT_DENSITY.container, mat };
  }
  if (mat === 'ice') {
    return {
      material: new THREE.MeshStandardMaterial({
        map: materialTexture('ice'), color: 0xc4eeff, roughness: 0.16, metalness: 0.08,
        transparent: true, opacity: 0.9, emissive: 0x1c4f6b, emissiveIntensity: 0.35,
      }), density: MAT_DENSITY.ice, mat,
    };
  }
  if (mat === 'metal') {
    return { material: new THREE.MeshStandardMaterial({ map: materialTexture('metal'), color: 0xcdd3d6, roughness: 0.48, metalness: 0.58 }), density: MAT_DENSITY.metal, mat };
  }
  return { material: new THREE.MeshStandardMaterial({ map: materialTexture(mat), roughness: mat === 'container' ? 0.5 : 0.88, metalness: mat === 'container' ? 0.4 : 0.03 }), density: MAT_DENSITY[mat] ?? 0.3, mat };
}

function buildPadVisual(pad) {
  const g = new THREE.Group();
  g.position.set(pad.x, pad.y + 0.035, pad.z);
  const themeColor = 0xffb347;
  const glowMat = new THREE.MeshBasicMaterial({ color: themeColor, transparent: true, opacity: 0.95 });
  const dimGlow = new THREE.MeshBasicMaterial({ color: themeColor, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  const base = new THREE.Mesh(GEO.cyl(1.25, 1.3, 0.12, 20), mk(0x1d2228, { rough: 0.45, metal: 0.65 }));
  base.position.y = 0.02; g.add(base);
  const padMesh = new THREE.Mesh(GEO.cyl(1.05, 1.05, 0.05, 20), mk(0x3a2412, { rough: 0.5, metal: 0.4, emissive: 0xff8a1f, ei: 0.7 }));
  padMesh.position.y = 0.095; g.add(padMesh);
  const torus = new THREE.Mesh(GEO.torus(1.1, 0.065, 8, 28), mk(0xffb347, { emissive: 0xff8a1f, ei: 1.8, rough: 0.3, metal: 0.3 }));
  torus.rotation.x = Math.PI / 2; torus.position.y = 0.105; g.add(torus);
  const ringGroup = new THREE.Group(); ringGroup.position.y = 0.14; g.add(ringGroup);
  for (const [r, op] of [[0.86, 0.8], [0.58, 0.55], [0.3, 0.45]]) {
    const m = new THREE.Mesh(GEO.torus(r, 0.035, 6, 28), dimGlow.clone()); m.material.opacity = op;
    m.rotation.x = Math.PI / 2; ringGroup.add(m);
  }
  // glowing arrow chevrons along the launch direction
  const dir = new THREE.Vector3(pad.vx, pad.vy, pad.vz);
  if (dir.lengthSq() < 0.01) dir.set(0, 1, 0);
  dir.normalize();
  const arrows = new THREE.Group();
  arrows.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
  for (let i = 0; i < 3; i++) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.36, 4), new THREE.MeshBasicMaterial({ color: themeColor, transparent: true, opacity: 0.86 - i * 0.2, blending: THREE.AdditiveBlending, depthWrite: false }));
    cone.position.y = 0.55 + i * 0.44; cone.rotation.y = Math.PI / 4;
    arrows.add(cone);
  }
  g.add(arrows);
  // glow decal on the floor
  const glowPlane = new THREE.Mesh(GEO.plane(4.2, 4.2), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,170,70,1)', 'rgba(255,120,30,0)'), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }));
  glowPlane.rotation.x = -Math.PI / 2; glowPlane.position.y = 0.12; g.add(glowPlane);
  return { group: g, rings: ringGroup, arrows, torus, baseY: g.position.y };
}

function makeSignVisual(sign) {
  const g = new THREE.Group();
  g.position.set(sign.x, sign.y, sign.z);
  g.rotation.y = sign.ry || 0;
  const frame = new THREE.Mesh(new THREE.BoxGeometry(sign.w + 0.16, sign.h + 0.16, 0.1), mk(0x16191e, { rough: 0.55, metal: 0.55 }));
  frame.position.z = -0.055; frame.castShadow = true; g.add(frame);
  const tex = signTexture(sign);
  const mat = new THREE.MeshStandardMaterial({
    map: tex, roughness: sign.style === 'neon' ? 0.35 : 0.6, metalness: 0.1,
    emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: sign.style === 'neon' ? 0.95 : 0.16,
  });
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(sign.w, sign.h), mat);
  g.add(plane);
  if (sign.style === 'neon') {
    const halo = new THREE.Mesh(GEO.plane(sign.w * 1.35, sign.h * 1.9), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(120,200,255,1)', 'rgba(80,140,255,0)'), color: new THREE.Color(sign.accent), transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }));
    halo.position.z = -0.12; g.add(halo);
  }
  return g;
}

export function buildArena(mapId, renderer) {
  const map = getMap(mapId);
  setTextureAnisotropy(renderer.capabilities.getMaxAnisotropy());
  const root = new THREE.Group();
  const dyn = [];
  const matCache = new Map();
  const getBM = (name) => {
    if (!matCache.has(name)) matCache.set(name, makeBlockMaterial(name));
    return matCache.get(name);
  };
  const trimMats = {
    dark: mk(0x1a1d21, { rough: 0.55, metal: 0.55 }),
    steel: mk(0x4c5359, { rough: 0.38, metal: 0.78 }),
    light: mk(0xb9c2c7, { rough: 0.5, metal: 0.45 }),
    vent: mk(0x667079, { rough: 0.5, metal: 0.55 }),
  };

  // ---------------- solid blocks
  for (const b of map.blocks) {
    const info = getBM(b.mat);
    const geo = new THREE.BoxGeometry(b.w, b.h, b.d);
    scaleUV(geo, b.w, b.h, b.d, info.density);
    const mesh = new THREE.Mesh(geo, info.material);
    mesh.position.set(b.x, b.y + b.h / 2, b.z);
    mesh.castShadow = !(b.mat === 'ice');
    mesh.receiveShadow = true;
    root.add(mesh);

    if (b.kind === 'container') {
      const h = b.h, w = b.w, d = b.d, y = b.y + h / 2;
      const long = Math.max(w, d), short = Math.min(w, d), alongX = w >= d;
      const px = w / 2 - 0.06, pz = d / 2 - 0.06;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const post = new THREE.Mesh(GEO.box(), trimMats.dark);
        post.scale.set(0.13, h + 0.02, 0.13); post.position.set(b.x + sx * px, y, b.z + sz * pz);
        post.castShadow = true; root.add(post);
      }
      for (const sy of [-1, 1]) {
        const railA = new THREE.Mesh(GEO.box(), trimMats.dark);
        if (alongX) railA.scale.set(long + 0.03, 0.12, 0.1); else railA.scale.set(0.1, 0.12, long + 0.03);
        railA.position.set(b.x, y + sy * (h / 2 - 0.05), b.z + (alongX ? 0 : (sy * 0)) + (alongX ? 0 : 0));
        if (alongX) { railA.position.z = b.z; } else { railA.position.x = b.x; }
        root.add(railA);
      }
      // door lock rods on one end
      for (let i = 0; i < 4; i++) {
        const rod = new THREE.Mesh(GEO.box(), trimMats.steel);
        const off = (i - 1.5) * (short * 0.22);
        if (alongX) { rod.scale.set(0.045, h * 0.82, 0.045); rod.position.set(b.x + w / 2 + 0.045, y, b.z + off); }
        else { rod.scale.set(0.045, h * 0.82, 0.045); rod.position.set(b.x + off, y, b.z + d / 2 + 0.045); }
        root.add(rod);
      }
    } else if (b.kind === 'roof' && b.w > 5 && b.d > 5) {
      // lip around roof
      const lipH = 0.09, lipT = 0.14, top = b.y + b.h + lipH / 2;
      const edges = [
        [b.x, b.z - b.d / 2 + lipT / 2, b.w, lipT], [b.x, b.z + b.d / 2 - lipT / 2, b.w, lipT],
        [b.x - b.w / 2 + lipT / 2, b.z, lipT, b.d], [b.x + b.w / 2 - lipT / 2, b.z, lipT, b.d],
      ];
      for (const [ex, ez, ew, ed] of edges) {
        const lip = new THREE.Mesh(GEO.box(), trimMats.dark);
        lip.scale.set(ew, lipH, ed); lip.position.set(ex, top, ez); root.add(lip);
      }
      // rooftop air handler at a back corner (purely decorative)
      const acx = b.x + b.w * 0.3, acz = b.z + b.d * 0.28, topY = b.y + b.h + 0.32;
      const ac = new THREE.Mesh(GEO.box(), trimMats.vent);
      ac.scale.set(1.0, 0.52, 0.72); ac.position.set(acx, topY + 0.26, acz); ac.castShadow = true; root.add(ac);
      const fan = new THREE.Mesh(GEO.cyl(0.25, 0.25, 0.06, 12), trimMats.dark);
      fan.position.set(acx, topY + 0.55, acz); root.add(fan);
      const vent = new THREE.Mesh(GEO.cyl(0.09, 0.09, 0.8, 8), trimMats.steel);
      vent.position.set(acx - 0.75, topY + 0.4, acz + 0.16); vent.castShadow = true; root.add(vent);
    } else if (b.kind === 'crate') {
      // metal strap around the wooden crate
      if (b.w < 2.2) {
        const s1 = new THREE.Mesh(GEO.box(), trimMats.dark);
        s1.scale.set(b.w + 0.03, 0.07, b.d + 0.03); s1.position.set(b.x, b.y + b.h * 0.25, b.z); root.add(s1);
        const s2 = s1.clone(); s2.position.y = b.y + b.h * 0.75; root.add(s2);
      }
    }
  }

  // ---------------- signs
  for (const s of map.signs) {
    const sg = makeSignVisual(s);
    root.add(sg);
    if (s.style === 'neon') dyn.push({ type: 'flicker', mesh: sg.children[1], base: 0.95, seed: Math.random() * 10 });
  }

  // ---------------- jump pads
  const padVisuals = [];
  for (const pad of map.jumpPads) {
    const pv = buildPadVisual(pad);
    root.add(pv.group);
    padVisuals.push(pv);
  }

  // ---------------- weapon pedestals
  const pickupVisuals = [];
  for (const p of map.pickups) {
    const w = getWeapon(p.gun);
    const colorHex = RARITY[w.rarity].glow;
    const color = new THREE.Color(colorHex);
    const g = new THREE.Group();
    g.position.set(p.x, p.y + 0.025, p.z);
    const base = new THREE.Mesh(GEO.cyl(0.72, 0.78, 0.09, 20), mk(0x1a1e24, { rough: 0.4, metal: 0.7 }));
    base.position.y = 0.04; base.receiveShadow = true; g.add(base);
    const inner = new THREE.Mesh(GEO.cyl(0.58, 0.58, 0.035, 20), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.42 }));
    inner.position.y = 0.095; g.add(inner);
    const rim = new THREE.Mesh(GEO.torus(0.67, 0.045, 8, 28), new THREE.MeshBasicMaterial({ color }));
    rim.rotation.x = Math.PI / 2; rim.position.y = 0.1; g.add(rim);
    const beamMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.13, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.62, 5.2, 16, 1, true), beamMat);
    beam.position.y = 2.7; g.add(beam);
    const glow = new THREE.Mesh(GEO.plane(3.4, 3.4), new THREE.MeshBasicMaterial({ map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color, transparent: true, opacity: 0.34, blending: THREE.AdditiveBlending, depthWrite: false }));
    glow.rotation.x = -Math.PI / 2; glow.position.y = 0.115; g.add(glow);
    const mount = new THREE.Group();
    mount.position.y = 1.32; g.add(mount);
    root.add(g);
    pickupVisuals.push({ index: p.index, group: g, mount, beam, inner, rim, glow, colorHex, active: true, x: p.x, y: p.y, z: p.z, gun: p.gun, rarity: w.rarity });
  }

  const arena = {
    map, root, dyn, pickupVisuals, padVisuals,
    setPickupActive(idx, active) {
      const pv = pickupVisuals[idx];
      if (!pv) return;
      pv.active = active;
      // Keep the pedestal, hide the gun mount and beam while the pickup is gone.
      pv.mount.visible = active;
      pv.beam.visible = active;
      pv.inner.material.opacity = active ? 0.42 : 0.12;
      pv.rim.material.opacity = active ? 1 : 0.35;
      pv.rim.material.transparent = !active;
      pv.glow.material.opacity = active ? 0.34 : 0.08;
    },
  };

  const env = buildEnvironment({ root, arena, map, dyn, renderer });
  arena.env = env;

  arena.update = (dt, time, camera) => {
    // jump pads
    for (const pv of padVisuals) {
      pv.rings.rotation.y += dt * 0.8;
      pv.torus.rotation.z += dt * 0.5;
      const s = 1 + Math.sin(time * 3.2 + pv.group.position.x) * 0.04;
      pv.rings.scale.setScalar(s);
      pv.arrows.position.y = Math.sin(time * 4 + pv.group.position.z) * 0.05;
    }
    // pickups: spin beams and glow softly
    for (const pv of pickupVisuals) {
      if (!pv.active) continue;
      pv.beam.rotation.y += dt * 0.55;
      pv.beam.material.opacity = 0.11 + Math.sin(time * 2.5 + pv.index) * 0.035;
      pv.mount.rotation.y += dt * 1.1;
      pv.mount.position.y = 1.32 + Math.sin(time * 2.2 + pv.index * 1.7) * 0.08;
      pv.rim.rotation.z += dt * 0.4;
    }
    for (const d of dyn) {
      if (d.type === 'flicker') d.mesh.material.emissiveIntensity = d.base * (0.86 + 0.14 * Math.sin(time * 11 + d.seed) * Math.sin(time * 3.7 + d.seed * 2));
    }
    if (env && env.update) env.update(dt, time, camera);
  };

  return arena;
}
