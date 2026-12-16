// Visual effects: tracers, muzzle flashes, impacts, explosions, shockwaves, projectiles and bursts.
import * as THREE from 'three';
import { mk, GEO } from './model_utils.js';
import { radialTexture } from './textures.js';

const V = (a) => (a.isVector3 ? a : Array.isArray(a) ? new THREE.Vector3(a[0], a[1], a[2]) : new THREE.Vector3(a.x || 0, a.y || 0, a.z || 0));

export class FxManager {
  constructor(scene, camera) {
    this.scene = scene; this.camera = camera;
    this.items = []; this.projectiles = new Map();
    this.flashTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)');
    this.smokeTex = radialTexture('rgba(225,225,225,0.85)', 'rgba(190,190,190,0)');
    this.unitCyl = new THREE.CylinderGeometry(0.5, 0.5, 1, 6, 1, true);
    this.sphereGeo = new THREE.SphereGeometry(1, 16, 10);
    this.ringGeo = new THREE.RingGeometry(0.72, 1, 40);
  }

  _sprite(pos, color, scale, opacity, life, additive = true, tex = this.flashTex, vel = null, grow = 0) {
    const mat = new THREE.SpriteMaterial({ map: tex, color, transparent: true, opacity, depthWrite: false, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
    const sp = new THREE.Sprite(mat); sp.position.copy(pos); sp.scale.setScalar(scale);
    this.scene.add(sp);
    this.items.push({ type: 'sprite', obj: sp, life, maxLife: life, opacity, scale, grow, vel: vel ? vel.clone() : null });
    return sp;
  }

  muzzle(pos, color = 0xffd27a, scale = 0.7) {
    const p = V(pos).clone();
    const sp = this._sprite(p, color, scale, 0.95, 0.055, true);
    sp.scale.set(scale * 1.3, scale * 1.3, 1);
    sp.material.rotation = Math.random() * 6.28;
  }

  tracer(from, to, color = 0xffe2a0, kind = 'hitscan') {
    const a = V(from), b = V(to);
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.05) return;
    const col = new THREE.Color(color);
    const thick = kind === 'rail' ? 0.19 : kind === 'chain' ? 0.07 : kind === 'flame' ? 0.16 : 0.045;
    const life = kind === 'rail' ? 0.3 : kind === 'flame' ? 0.16 : 0.1;
    const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: kind === 'flame' ? 0.5 : 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    const m = new THREE.Mesh(this.unitCyl, mat);
    m.position.copy(a).addScaledVector(dir, 0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
    if (kind === 'flame') {
      // short ragged tongue rather than a full beam
      m.scale.set(0.2 + Math.random() * 0.2, len * (0.35 + Math.random() * 0.45), 0.2 + Math.random() * 0.2);
      m.position.copy(a).addScaledVector(dir, 0.5 * m.scale.y / len);
    } else {
      m.scale.set(thick, len, thick);
    }
    this.scene.add(m);
    this.items.push({ type: 'tracer', obj: m, life, maxLife: life, opacity: mat.opacity });
    if (kind === 'rail') {
      const core = new THREE.Mesh(this.unitCyl, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
      core.position.copy(m.position); core.quaternion.copy(m.quaternion); core.scale.set(thick * 0.35, len, thick * 0.35);
      this.scene.add(core); this.items.push({ type: 'tracer', obj: core, life: life * 0.7, maxLife: life, opacity: 0.95 });
    }
  }

  impact(pos, color = 0xffd27a, dustColor = 0xd9c7a8) {
    const p = V(pos).clone();
    this._sprite(p, dustColor, 0.55, 0.55, 0.28, false, this.smokeTex, new THREE.Vector3((Math.random() - 0.5), 0.6, (Math.random() - 0.5)), 1.4);
    if (Math.random() < 0.7) this._sprite(p, color, 0.36 + Math.random() * 0.22, 0.8, 0.09, true);
    // small sparks
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(GEO.box(), mat);
      m.scale.set(0.035, 0.035, 0.24 + Math.random() * 0.2);
      m.position.copy(p);
      m.lookAt(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, Math.random() * 1.2, (Math.random() - 0.5) * 2)));
      this.scene.add(m);
      this.items.push({ type: 'debris', obj: m, life: 0.18, maxLife: 0.18, opacity: 0.85, vel: new THREE.Vector3((Math.random() - 0.5) * 4, 1 + Math.random() * 3, (Math.random() - 0.5) * 4), grav: 8, spin: new THREE.Vector3(4, 3, 2) });
    }
  }

  explosion(pos, radius = 5, color = 0xffa63a, big = false) {
    const p = V(pos).clone();
    // flash core
    const coreMat = new THREE.MeshBasicMaterial({ color: 0xfff1c4, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    const core = new THREE.Mesh(this.sphereGeo, coreMat); core.position.copy(p); core.scale.setScalar(0.4); this.scene.add(core);
    this.items.push({ type: 'boom', obj: core, life: big ? 0.5 : 0.34, maxLife: big ? 0.5 : 0.34, opacity: 0.95, from: 0.4, to: radius * (big ? 0.72 : 0.55), grow: 0 });
    // fire tint
    const fireMat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false });
    const fire = new THREE.Mesh(this.sphereGeo, fireMat); fire.position.copy(p); fire.scale.setScalar(0.3); this.scene.add(fire);
    this.items.push({ type: 'boom', obj: fire, life: big ? 0.62 : 0.42, maxLife: big ? 0.62 : 0.42, opacity: 0.7, from: 0.3, to: radius * 1.0, grow: 0 });
    // ground shock ring
    const ringMat = new THREE.MeshBasicMaterial({ color: 0xffd6a0, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(this.ringGeo, ringMat); ring.rotation.x = -Math.PI / 2; ring.position.copy(p); ring.position.y = Math.max(0.08, p.y - 0.2); ring.scale.setScalar(0.5); this.scene.add(ring);
    this.items.push({ type: 'boom', obj: ring, life: big ? 0.75 : 0.5, maxLife: big ? 0.75 : 0.5, opacity: 0.85, from: 0.5, to: radius * 1.25, grow: 0, flat: true });
    // flash sprite
    this._sprite(p, 0xffd08a, radius * 1.3, 1, 0.16, true);
    // smoke puffs
    const puffs = big ? 12 : 7;
    for (let i = 0; i < puffs; i++) {
      const off = new THREE.Vector3((Math.random() - 0.5) * radius * 0.8, Math.random() * radius * 0.35, (Math.random() - 0.5) * radius * 0.8);
      const dark = big ? 0x4e4a48 : 0x8b837b;
      this._sprite(p.clone().add(off), dark, radius * (0.45 + Math.random() * 0.4), big ? 0.62 : 0.46, 1.0 + Math.random() * 0.9, false, this.smokeTex, new THREE.Vector3(off.x * 0.35, 1.0 + Math.random() * 1.6, off.z * 0.35), big ? 1.3 : 0.9);
    }
    // sparks / debris
    const debrisN = big ? 22 : 12;
    for (let i = 0; i < debrisN; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: i % 3 === 0 ? 0x3a3632 : 0xffb347, transparent: true, opacity: 0.95, blending: i % 3 === 0 ? THREE.NormalBlending : THREE.AdditiveBlending, depthWrite: false });
      const m = new THREE.Mesh(GEO.box(), mat);
      const s = 0.07 + Math.random() * 0.12; m.scale.set(s, s, s * (1 + Math.random() * 2));
      m.position.copy(p);
      const ang = Math.random() * 6.28, sp = (2 + Math.random() * 7) * (big ? 1.4 : 1);
      this.scene.add(m);
      this.items.push({ type: 'debris', obj: m, life: 0.5 + Math.random() * 0.7, maxLife: 1.2, opacity: 0.95, vel: new THREE.Vector3(Math.cos(ang) * sp, 2 + Math.random() * 7, Math.sin(ang) * sp), grav: 16, spin: new THREE.Vector3(Math.random() * 9, Math.random() * 9, Math.random() * 9) });
    }
    // light pop
    const light = new THREE.PointLight(big ? 0xffdf9a : 0xffb055, big ? 220 : 100, radius * (big ? 9 : 6), 2);
    light.position.copy(p); this.scene.add(light);
    this.items.push({ type: 'light', obj: light, life: 0.26, maxLife: 0.26, baseI: light.intensity });
    if (big) {
      // mushroom stem = stacked slow smoke sprites
      for (let i = 0; i < 5; i++) {
        this._sprite(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.5, 1.2 + i * 1.1, (Math.random() - 0.5) * 1.5)), i === 4 ? 0xffe0b0 : 0x6f6660, radius * (0.5 + i * 0.16), 0.6, 1.6 + i * 0.25, i === 4, i === 4 ? this.flashTex : this.smokeTex, new THREE.Vector3(0, 2.2 + i * 0.4, 0), 1.2);
      }
    }
  }

  ringBurst(pos, color = 0xffb347, radius = 2.5) {
    const p = V(pos).clone();
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    const ring = new THREE.Mesh(this.ringGeo, mat); ring.rotation.x = -Math.PI / 2; ring.position.copy(p); ring.position.y += 0.08; ring.scale.setScalar(0.3); this.scene.add(ring);
    this.items.push({ type: 'boom', obj: ring, life: 0.4, maxLife: 0.4, opacity: 0.8, from: 0.3, to: radius, grow: 0 });
    for (let i = 0; i < 5; i++) this._sprite(p.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.3 + Math.random() * 1.2, (Math.random() - 0.5) * 1.2)), color, 0.6, 0.7, 0.35, true, this.flashTex, new THREE.Vector3(0, 1.4 + Math.random(), 0), 0.6);
  }

  // Forward blast cone for knockback slam / double barrel shove
  shockwave(pos, color = 0xffd166, radius = 3.6, dx = 0, dz = -1) {
    const p = V(pos).clone();
    const len = Math.hypot(dx, dz) || 1;
    const fx = dx / len, fz = dz / len;
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8 - i * 0.25, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
      const rm = new THREE.Mesh(this.ringGeo, mat);
      rm.rotation.x = -Math.PI / 2; rm.position.copy(p); rm.position.x += fx * (0.9 + i * 0.5); rm.position.z += fz * (0.9 + i * 0.5); rm.position.y = p.y + 0.12 + i * 0.06;
      rm.scale.setScalar(0.3); this.scene.add(rm);
      this.items.push({ type: 'boom', obj: rm, life: 0.42 - i * 0.08, maxLife: 0.42 - i * 0.08, opacity: 0.8 - i * 0.25, from: 0.3, to: radius * (0.75 + i * 0.25), flat: true });
    }
    for (let i = 0; i < 10; i++) {
      const spread = (Math.random() - 0.5) * 2.2;
      const ox = fx * (0.8 + Math.random() * 1.6) - fz * spread, oz = fz * (0.8 + Math.random() * 1.6) + fx * spread;
      const hot = i < 4;
      this._sprite(p.clone().add(new THREE.Vector3(ox, 0.45 + Math.random() * 1.1, oz)), hot ? color : 0xe4d9c2, 0.55 + Math.random() * 0.45, 0.6, 0.32 + Math.random() * 0.2, hot, hot ? this.flashTex : this.smokeTex, new THREE.Vector3(ox * 1.6, 0.8 + Math.random(), oz * 1.6), 1.2);
    }
    this._sprite(p.clone().add(new THREE.Vector3(fx, 1.0, fz)), color, 1.9, 0.9, 0.12, true);
  }

  // Smoke puff / streak for the KR-11 dodge dash
  dashPuff(pos, dir) {
    const p = V(pos).clone();
    this.ringBurst(p, 0x9fe3ff, 1.5);
    const dx = dir ? dir.x : 0, dz = dir ? dir.z : 0;
    for (let i = 0; i < 6; i++) this._sprite(p.clone().add(new THREE.Vector3(dx * 0.5 + (Math.random() - 0.5) * 0.9, 0.25 + Math.random() * 0.9, dz * 0.5 + (Math.random() - 0.5) * 0.9)), i < 2 ? 0x9fe3ff : 0xd8d2c4, 0.5, 0.55, 0.3, i < 2, i < 2 ? this.flashTex : this.smokeTex, new THREE.Vector3(-dx * 2.2, 0.7 + Math.random() * 0.5, -dz * 2.2), 1.1);
  }

  _projMesh(kind, w) {
    const g = new THREE.Group();
    if (kind === 'rocket') {
      const body = new THREE.Mesh(GEO.cyl(0.1, 0.1, 0.5, 10), mk(0x4c523e, { rough: 0.5, metal: 0.45 }));
      body.rotation.x = Math.PI / 2; g.add(body);
      const nose = new THREE.Mesh(GEO.cyl(0.1, 0.002, 0.24, 10), mk(0xd04a2f, { rough: 0.4, metal: 0.3, emissive: 0x4a1408, ei: 0.5 }));
      nose.rotation.x = -Math.PI / 2; nose.position.z = -0.36; g.add(nose);
      for (const [rx, ry] of [[0, 0], [0, Math.PI / 2]]) { const fin = new THREE.Mesh(GEO.box(), mk(0x23261f, { rough: 0.5, metal: 0.4 })); fin.scale.set(0.035, 0.3, 0.2); fin.rotation.z = rx; fin.rotation.y = ry; fin.position.z = 0.2; g.add(fin); }
    } else if (kind === 'grenade') {
      const isMgl = w === 'mgl6';
      const ballM = new THREE.Mesh(GEO.sphere(10), mk(isMgl ? 0xb3892c : 0x3b4530, { rough: 0.45, metal: 0.45, emissive: isMgl ? 0x5a3608 : 0x223018, ei: 0.6 }));
      g.add(ballM);
      const band = new THREE.Mesh(GEO.torus(0.62, 0.12, 6, 14), mk(0xffd166, { rough: 0.4, metal: 0.4, emissive: 0xffa514, ei: 0.8 }));
      band.rotation.x = Math.PI / 2; g.add(band);
      const cap = new THREE.Mesh(GEO.cyl(0.3, 0.3, 0.35, 8), mk(0x222222, { metal: 0.6, rough: 0.4 })); cap.position.y = 0.62; g.add(cap);
      g.scale.setScalar(isMgl ? 0.19 : 0.22);
      g.userData.spin = true;
    } else if (kind === 'homing') {
      const body = new THREE.Mesh(GEO.cyl(0.09, 0.09, 0.4, 8), mk(0x4a4f57, { rough: 0.45, metal: 0.55 })); body.rotation.x = Math.PI / 2; g.add(body);
      const nose = new THREE.Mesh(GEO.cyl(0.09, 0.002, 0.18, 8), mk(0xff4040, { rough: 0.3, metal: 0.3, emissive: 0xff2a1a, ei: 1.4 })); nose.rotation.x = -Math.PI / 2; nose.position.z = -0.29; g.add(nose);
      g.scale.setScalar(0.9);
    } else if (kind === 'curve') {
      // AM-9 alt: hot curving seeker round with a bright halo so players can track it.
      const core = new THREE.Mesh(GEO.cyl(0.075, 0.012, 0.62, 8), mk(0xdff8ff, { emissive: 0x6fe8ff, ei: 2.4, rough: 0.2, metal: 0.1 })); core.rotation.x = Math.PI / 2; g.add(core);
      const halo = new THREE.Mesh(GEO.cyl(0.14, 0.02, 0.5, 8), new THREE.MeshBasicMaterial({ color: 0x6fe8ff, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false })); halo.rotation.x = Math.PI / 2; g.add(halo);
    } else {
      // splitter: glowing golden cluster of MGL-6 mini grenades
      const ballM = new THREE.Mesh(GEO.sphere(10), mk(0xc7952c, { rough: 0.4, metal: 0.5, emissive: 0x8a5a10, ei: 0.9 }));
      g.add(ballM);
      const band = new THREE.Mesh(GEO.torus(0.62, 0.14, 6, 14), mk(0xffe08a, { rough: 0.35, metal: 0.4, emissive: 0xffb43a, ei: 1.2 }));
      band.rotation.x = Math.PI / 2; g.add(band);
      const cap = new THREE.Mesh(GEO.cyl(0.3, 0.3, 0.35, 8), mk(0x222222, { metal: 0.6, rough: 0.4 })); cap.position.y = 0.62; g.add(cap);
      g.scale.setScalar(0.28);
      g.userData.spin = true;
    }
    const flameColor = kind === 'homing' ? 0xff5a3a : kind === 'curve' ? 0x9ff2ff : 0xffb055;
    const flame = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: flameColor, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    flame.scale.setScalar(kind === 'rocket' ? 0.85 : kind === 'curve' ? 0.85 : 0.45);
    flame.position.z = 0.45;
    g.add(flame);
    return g;
  }

  spawnProjectile(pj) {
    const mesh = this._projMesh(pj.kind, pj.w);
    mesh.position.set(pj.x, pj.y, pj.z);
    const vel = new THREE.Vector3(pj.vx, pj.vy, pj.vz);
    const spinK = pj.kind === 'grenade' || pj.kind === 'splitter';
    if (vel.lengthSq() > 0.01 && !spinK) mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), vel.clone().normalize());
    this.scene.add(mesh);
    this.projectiles.set(pj.id, { mesh, vel, kind: pj.kind, born: performance.now() / 1000, spin: spinK });
  }

  endProjectile(id) {
    const p = this.projectiles.get(id);
    if (!p) return;
    this.scene.remove(p.mesh);
    this.projectiles.delete(id);
  }

  update(dt, time) {
    // transient items
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.life -= dt;
      if (it.life <= 0) {
        if (it.type === 'light') { this.scene.remove(it.obj); it.obj.dispose?.(); }
        else { this.scene.remove(it.obj); if (it.obj.material && it.obj.material.dispose) it.obj.material.dispose(); }
        this.items.splice(i, 1); continue;
      }
      const k = it.life / it.maxLife;
      if (it.type === 'sprite') {
        if (it.vel) it.obj.position.addScaledVector(it.vel, dt);
        if (it.grow) { const s = it.scale * (1 + (1 - k) * it.grow); it.obj.scale.set(s, s, 1); }
        it.obj.material.opacity = it.opacity * Math.min(1, k * 1.6);
      } else if (it.type === 'tracer') {
        it.obj.material.opacity = it.opacity * k * k;
      } else if (it.type === 'boom') {
        const e = 1 - k;
        const s = it.from + (it.to - it.from) * (1 - Math.pow(1 - Math.min(1, e * 1.6), 2));
        if (it.flat) it.obj.scale.set(s, s, s); else it.obj.scale.setScalar(s);
        it.obj.material.opacity = it.opacity * Math.pow(k, 0.7);
      } else if (it.type === 'debris') {
        it.vel.y -= (it.grav || 14) * dt;
        it.obj.position.addScaledVector(it.vel, dt);
        if (it.spin) { it.obj.rotation.x += it.spin.x * dt; it.obj.rotation.y += it.spin.y * dt; it.obj.rotation.z += it.spin.z * dt; }
        if (it.obj.position.y < 0.05) { it.obj.position.y = 0.05; it.vel.y *= -0.35; it.vel.x *= 0.6; it.vel.z *= 0.6; }
        it.obj.material.opacity = it.opacity * Math.min(1, k * 2);
      } else if (it.type === 'light') {
        it.obj.intensity = it.baseI * k * k;
      }
    }
    // projectiles
    const now = performance.now() / 1000;
    for (const [id, p] of [...this.projectiles.entries()]) {
      if (now - p.born > 8) { this.endProjectile(id); continue; }
      if (p.kind === 'homing' || p.kind === 'curve') {
        // Keep the visual flying straight after launch. The server's explosion / projHit event removes it.
        p.mesh.position.addScaledVector(p.vel, dt);
      } else if (p.kind === 'grenade' || p.kind === 'splitter' || p.kind === 'nuke') {
        p.vel.y -= (p.kind === 'nuke' ? 16 : 18) * dt;
        p.mesh.position.addScaledVector(p.vel, dt);
        if (p.mesh.position.y < 0.12) { p.mesh.position.y = 0.12; p.vel.y = Math.abs(p.vel.y) * 0.35; p.vel.x *= 0.72; p.vel.z *= 0.72; }
        p.mesh.rotation.x += dt * 6; p.mesh.rotation.z += dt * 4;
      } else {
        p.mesh.position.addScaledVector(p.vel, dt);
      }
    }
  }

  dispose() {
    for (const it of this.items) this.scene.remove(it.obj);
    this.items = [];
    for (const [, p] of this.projectiles) this.scene.remove(p.mesh);
    this.projectiles.clear();
  }
}
