// First-person view model: a gun rig parented to the camera, hidden while the player uses third-person.
import * as THREE from 'three';
import { rayBox } from '../shared/sim.js';
import { buildGunModel } from './guns.js';

const POSE = {
  hip: [0.2, -0.185, -0.52], ads: [0.0, -0.15, -0.5],
  rotHip: [0.015, 0.11, -0.02], rotAds: [0.015, 0.011, -0.02],
  flashBase: 0.055, flashRand: 0.065, pullIn: 1.1, pullMax: 0.4,
};

export class FirstPersonView {
  constructor(camera, scene, charm = 'none') {
    this.camera = camera;
    this.charm = charm;
    scene.add(camera);
    this.rig = new THREE.Group();
    this.rig.visible = false;
    this.light = new THREE.PointLight(0xfff1d8, 4.5, 5.5, 1.6);
    this.light.position.set(0.1, 0.15, 0.1);
    this.light.visible = false;
    camera.add(this.rig);
    camera.add(this.light);
    this.gun = null; this.gunId = null;
    this.active = false;
    this.recoil = 0; this.phase = 0; this.spin = 0; this.raise = 0;
    this.flashUntil = -1; this.lastShot = -99;
  }

  setWeapon(id) {
    if (this.gunId === id) return;
    this.gunId = id;
    if (this.gun) this.rig.remove(this.gun);
    const gun = buildGunModel(id, { scale: 0.95, charm: this.charm });
    gun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; } });
    this.rig.add(gun);
    this.gun = gun;
    this.raise = 1;
  }

  onShot(weapon, time) {
    this.flashUntil = time + 0.06;
    this.lastShot = time;
    this.recoil = Math.min(1.4, this.recoil + (weapon.pellets > 1 ? 0.9 : 0.36));
  }

  muzzleWorld(out) {
    this.camera.updateMatrixWorld(true);
    if (this.gun && this.rig.visible) {
      const mz = this.gun.userData.muzzleZ || 0.8;
      return out.set(0, 0.06, -(mz + 0.03)).applyMatrix4(this.gun.matrixWorld);
    }
    // Scoped: the view model is hidden, so start the tracer just ahead of the camera.
    return out.set(0, -0.08, -1.1).applyMatrix4(this.camera.matrixWorld);
  }

  hide() {
    this.rig.visible = false;
    this.light.visible = false;
    this.active = false;
  }

  // o: { time, local, weapon, scoped, adsT, yaw, pitch, map, sprint, triggerHeld }
  update(dt, o) {
    this.active = !!(o.local && o.local.alive);
    if (!this.active) { this.hide(); return; }
    this.setWeapon(o.weapon.id);
    this.rig.visible = !o.scoped;
    this.light.visible = true;
    if (o.scoped) return;

    const ads = o.adsT;
    const speed = Math.hypot(o.local.vx, o.local.vz);
    const moving = o.local.gr && speed > 0.6;
    const amp = moving ? Math.min(1, speed / 7.2) : 0;
    const settle = 1 - ads * 0.75;
    this.phase += dt * (5.5 + speed * 1.15) * (moving ? 1 : 0.25);
    const bobX = Math.sin(this.phase * 0.5) * 0.011 * amp * settle;
    const bobY = -Math.abs(Math.sin(this.phase)) * 0.013 * amp * settle;

    const p = POSE;
    let px = p.hip[0] + (p.ads[0] - p.hip[0]) * ads;
    let py = p.hip[1] + (p.ads[1] - p.hip[1]) * ads;
    let pz = p.hip[2] + (p.ads[2] - p.hip[2]) * ads;
    let rx = p.rotHip[0] + (p.rotAds[0] - p.rotHip[0]) * ads;
    let ry = p.rotHip[1] + (p.rotAds[1] - p.rotHip[1]) * ads;
    let rz = p.rotHip[2] + (p.rotAds[2] - p.rotHip[2]) * ads;
    if (moving && o.sprint) { py -= 0.045 * (1 - ads); rz -= 0.2; rx += 0.08; ry += 0.12; }

    this.recoil *= Math.exp(-13 * dt);
    this.raise *= Math.exp(-10 * dt);
    pz += this.recoil * 0.045 + this.raise * 0.05;
    py -= this.raise * 0.16;
    rx += this.recoil * 0.028 - this.raise * 0.35;

    // Pull the gun in when a wall is right in front of the camera.
    const sy = Math.sin(o.yaw), cy = Math.cos(o.yaw), cp = Math.cos(o.pitch), sp = Math.sin(o.pitch);
    const c = this.camera.position;
    let wallD = 1.4;
    for (const b of o.map.boxes) {
      const t = rayBox(c.x, c.y, c.z, -sy * cp, sp, -cy * cp, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, wallD);
      if (t !== null && t < wallD) wallD = t;
    }
    if (wallD < p.pullIn) pz += Math.min(p.pullMax, (p.pullIn - wallD) * 0.85);

    this.rig.position.set(px + bobX, py + bobY, pz);
    this.rig.rotation.set(rx, ry + bobX * 0.8, rz + bobX * 1.4);

    if (!this.gun) return;
    const fl = this.gun.userData.flash;
    if (fl) {
      const ft = this.flashUntil - o.time;
      // The view model sits close to the eye, so its flash is much smaller than the world one.
      if (ft > 0) { fl.material.opacity = Math.min(1, ft / 0.045); fl.scale.setScalar(p.flashBase + Math.random() * p.flashRand); }
      else { fl.material.opacity = 0; fl.scale.setScalar(0.001); }
    }
    const spin = this.gun.userData.spinners || [];
    if (spin.length) {
      const firing = o.time - this.lastShot < 0.32 || o.triggerHeld;
      this.spin += dt * (firing ? 30 : 2.5);
      for (const s of spin) s.rotation.z = this.spin;
    }
  }
}
