// In-match client: rendering, camera, input, snapshots, effects and HUD.
import * as THREE from 'three';
import { GameSim, PLAYER, rayBox, aimOriginAt, TEAM_NAMES } from '../shared/sim.js';
import { getMap, MAP_COUNT } from '../shared/maps.js';
import { getWeapon, RARITY, DEFAULT_WEAPON } from '../shared/weapons.js';
import { getCosmetic, normalizeEquipped } from '../shared/cosmetics.js';
import { buildArena } from './world.js';
import { buildGunModel } from './guns.js';
import { FirstPersonView } from './viewmodel.js';
import { buildSoldier } from './soldier.js';
import { FxManager } from './fx.js';
import { buildHudDom, buildMinimapBase, briefingHtml, resultsHtml, fmtTime, esc, streakTitle } from './hud.js';

const STEP = 1 / 30;
const BASE_FOV = 74;
function wrapAngle(a) { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; }
function lerpAngle(a, b, t) { return a + wrapAngle(b - a) * t; }
function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }

export class GameView {
  constructor(opts) {
    this.opts = opts;
    this.app = opts.app;
    this.mode = opts.mode || 'online';
    this.matchMode = opts.matchMode === 'tdm' ? 'tdm' : 'ffa';
    this.mapId = clamp(Number(opts.mapId) || 0, 0, MAP_COUNT - 1);
    this.map = getMap(this.mapId);
    this.duration = opts.duration ?? 300;
    this.targetKills = opts.targetKills ?? 25;
    this.roomName = opts.roomName || 'CAMP CHAOS';
    this.isHost = !!opts.isHost;
    this.canvas = this.app.canvas;
    this.renderer = this.app.renderer;
    this.sfx = this.app.audio;
    this.active = true;
    this.time = 0;
    this.lastFrame = performance.now() / 1000;
    this.acc = 0; this.sendAcc = 0; this.mmAcc = 0; this.sbAcc = 0;
    this.keys = new Set();
    this.fire = false; this.adsInput = false; this.altHeld = false; this.altTap = false;
    this.yaw = 0; this.pitch = 0; this.adsT = 0; this.fov = BASE_FOV;
    this.locked = false; this.modalOpen = false; this.resultsOpen = false; this.offlinePaused = false;
    this.yawInit = this.mode === 'offline';
    this.inputInterval = opts.inputInterval ?? 0.033;
    this.interpDelay = opts.interpDelay ?? 0.055;
    this.extrapMax = opts.extrapMax ?? 0.05;
    this.scoreboardOpen = false;
    this.sensitivity = 0.0022 * (this.app.settings?.sensitivity || 1);
    this.snaps = []; this.latestSnap = null; this.lastSnapAt = performance.now();
    this.entities = new Map(); this.tags = [];
    this.killfeed = []; this.killfeedDirty = false;
    this.deathInfo = null; this.localWasAlive = true; this.lastHp = PLAYER.maxHp;
    this.hitTimer = 0; this.hitKill = false; this.hitHead = false;
    this.damageFlash = 0; this.shake = 0; this.streakTimer = 0;
    this.promptText = ''; this.promptKey = '';
    this.banner = null;
    this.tmpV = new THREE.Vector3(); this.tmpV2 = new THREE.Vector3(); this.tmpV3 = new THREE.Vector3();

    this.you = opts.you || 'local';
    const tdm = this.matchMode === 'tdm';
    if (this.mode === 'offline') {
      this.sim = new GameSim({
        mapId: this.mapId, mode: this.matchMode, teamSize: 4,
        players: [{ id: 'local', pid: this.app.identity.pid, name: this.app.identity.name, cos: this.app.profile.equipped, team: tdm ? 0 : null }],
        botCount: tdm ? 0 : clamp(Math.round(opts.botCount ?? 5), 0, 8), targetKills: this.targetKills, duration: this.duration, startsIn: 2.8,
      });
      this.you = 'local';
      this.roster = new Map([...this.sim.players.values()].map((e) => [e.id, { id: e.id, name: e.name, isBot: e.isBot, cos: e.cos, team: e.team }]));
      this.latestSnap = this.sim.snapshot();
      this.snaps = [this.latestSnap];
    } else {
      this.roster = new Map((opts.roster || []).map((p) => [p.id, { id: p.id, name: p.name, isBot: p.isBot, cos: normalizeEquipped(p.cos), team: p.team === 0 || p.team === 1 ? p.team : null }]));
    }
    this.youInfo = this.roster.get(this.you) || { id: this.you, name: this.app.identity.name, cos: this.app.profile.equipped, team: tdm ? 0 : null };
    this.myTeam = tdm ? (this.youInfo.team === 0 || this.youInfo.team === 1 ? this.youInfo.team : 0) : null;
    const localSim = this.mode === 'offline' ? this.sim.players.get(this.you) : null;
    if (localSim) { this.yaw = localSim.yaw; this.pitch = localSim.pitch; }

    // ---------------- three.js scene
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.map.theme === 'neon' ? 1.22 : this.map.theme === 'snow' ? 1.02 : this.map.theme === 'warehouse' ? 1.08 : 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(BASE_FOV, window.innerWidth / window.innerHeight, 0.08, 900);
    this.camera.rotation.order = 'YXZ';
    this.arena = buildArena(this.mapId, this.renderer);
    this.scene.add(this.arena.root);
    this.scene.background = this.arena.env.fog.color.clone();
    this.scene.fog = new THREE.Fog(this.arena.env.fog.color.clone(), this.arena.env.fog.near, this.arena.env.fog.far);
    this.fx = new FxManager(this.scene, this.camera);

    // First-person view model: a gun rig parented to the camera, hidden in third-person view.
    this.fpView = new FirstPersonView(this.camera, this.scene, this.youInfo.cos?.charm);

    // floating guns on the map pickups
    for (const pv of this.arena.pickupVisuals) {
      const gun = buildGunModel(pv.gun, { scale: 1.5 });
      gun.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
      pv.mount.add(gun);
      pv.gunMesh = gun;
    }

    // ---------------- HUD + modal
    this.hudEl = document.getElementById('hud');
    this.modalEl = document.getElementById('game-modal');
    this.hud = buildHudDom(this.hudEl, this.youInfo.name);
    this.hudEl.classList.remove('hidden');
    this.modalEl.classList.add('hidden');
    this.hudEl.insertAdjacentHTML('beforeend', '<div id="cd-banner"><div class="cd-match">GET READY</div><div class="cd-num">3</div><div class="cd-sub">MATCH STARTS IN</div></div>');
    this.cdEl = document.getElementById('cd-banner');
    this.cdNum = this.cdEl.querySelector('.cd-num');
    this.cdMatch = this.cdEl.querySelector('.cd-match');
    this.cdMatch.textContent = this.map.name.toUpperCase();
    this.hud['hud-match'].textContent = this.map.name.toUpperCase();
    this.hud['hud-goal'].textContent = this.targetKills;
    this.hud['hud-objective-k'].textContent = this.targetKills;
    if (tdm) {
      this.hud['hud-objective'].innerHTML = `FIRST TEAM TO <b id="hud-objective-k">${this.targetKills}</b> KILLS · 4v4`;
      this.hud['hud-objective-k'] = document.getElementById('hud-objective-k');
    } else {
      this.hud['hud-teamscore'].style.display = 'none';
    }
    this.hud['hud-total'].textContent = this.roster.size;
    this.mmBase = buildMinimapBase(this.mapId, 180);
    this.mmCtx = this.hud.minimap.getContext('2d');

    // ---------------- soldiers + tags
    for (const info of this.roster.values()) {
      const isSelf = info.id === this.you;
      const isEnemy = !isSelf && (tdm ? info.team !== this.myTeam : true);
      const model = buildSoldier(info.cos, { enemy: isEnemy });
      model.root.visible = false;
      this.scene.add(model.root);
      const ent = {
        info, model, enemy: isEnemy, ally: !isSelf && !isEnemy, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, ready: false,
        phase: Math.random() * 6, flashUntil: 0, lastShot: -99, recoil: 0, spin: 0, tag: null,
      };
      if (!isSelf) {
        const tag = document.createElement('div');
        if (isEnemy) {
          tag.className = 'enemy-tag';
          tag.innerHTML = `<div class="et-name"><span class="et-dot"></span><span class="et-label">${esc(info.name)}${info.isBot ? '<em>BOT</em>' : ''}</span></div><div class="et-hp"><i></i></div><div class="et-status"></div>`;
          ent.tagBar = tag.querySelector('.et-hp i'); ent.tagLabel = tag.querySelector('.et-label'); ent.tagStatus = tag.querySelector('.et-status');
        } else {
          tag.className = 'ally-tag';
          tag.innerHTML = `<div class="at-name"><span class="at-dot"></span><span>${esc(info.name)}${info.isBot ? '<em>BOT</em>' : ''}</span></div>`;
        }
        this.hud.tags.appendChild(tag);
        ent.tag = tag;
        this.tags.push(ent);
      }
      this.entities.set(info.id, ent);
    }

    // ---------------- listeners
    this._onLock = () => this.onPointerLockChange();
    this._onMouseMove = (e) => this.onMouseMove(e);
    this._onMouseDown = (e) => this.onMouseDown(e);
    this._onMouseUp = (e) => this.onMouseUp(e);
    this._onKeyDown = (e) => this.onKeyDown(e);
    this._onKeyUp = (e) => this.onKeyUp(e);
    this._onContext = (e) => { if (this.active) e.preventDefault(); };
    this._onBlur = () => { this.keys.clear(); this.fire = false; this.adsInput = false; this.altHeld = false; this.altTap = false; };
    this._onResize = () => this.onResize();
    document.addEventListener('pointerlockchange', this._onLock);
    document.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('contextmenu', this._onContext);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('resize', this._onResize);
    this._onCanvasClick = () => { if (this.active && !this.locked && !this.resultsOpen && !this.modalOpen) this.requestLock(); };
    this.canvas.addEventListener('click', this._onCanvasClick);

    // ---------------- go
    this.syncPickups(this.latestSnap ? this.latestSnap.pk : null);
    if (this.mode === 'offline') {
      this.requestLock();
      setTimeout(() => { if (this.active && !this.locked && !this.resultsOpen && !this.modalOpen) this.openPause('Click RESUME to capture your mouse.'); }, 480);
    } else {
      this.showBriefing();
    }
    this.raf = requestAnimationFrame((t) => this.frame(t));
  }

  // ------------------------------------------------------------------ input / pointer lock
  requestLock() {
    try {
      const p = this.canvas.requestPointerLock();
      if (p && typeof p.catch === 'function') p.catch(() => this.onLockFail());
    } catch { this.onLockFail(); }
  }
  onLockFail() {
    if (!this.active || this.resultsOpen) return;
    if (!this.locked) this.openPause('Your browser blocked mouse capture. Click RESUME to try again.');
  }
  onPointerLockChange() {
    if (!this.active) return;
    if (document.pointerLockElement === this.canvas) {
      this.locked = true;
      this.sfx.init();
      if (this.modalOpen) this.closeModal();
      if (this.offlinePaused) this.offlinePaused = false;
    } else {
      this.locked = false; this.fire = false; this.adsInput = false; this.keys.clear(); this.altHeld = false; this.altTap = false;
      if (this.resultsOpen) return;
      if (this.mode === 'offline') this.offlinePaused = true;
      if (!this.modalOpen) this.openPause();
    }
  }
  onMouseMove(e) {
    if (!this.active || !this.locked || this.modalOpen || this.resultsOpen) return;
    const w = this.currentWeaponDef();
    const zoom = this.adsT > 0.55 ? Math.max(1, w.zoom || 1) : 1;
    const scale = this.sensitivity / Math.pow(zoom, 0.48);
    this.yaw = wrapAngle(this.yaw - (e.movementX || 0) * scale);
    this.pitch = clamp(this.pitch - (e.movementY || 0) * scale, -1.42, 1.42);
  }
  onMouseDown(e) {
    if (!this.active || this.resultsOpen || this.modalOpen) return;
    if (!this.locked) return;
    if (e.button === 0) this.fire = true;
    else if (e.button === 2) this.adsInput = true;
    else if (e.button === 1) { this.altHeld = true; this.altTap = true; e.preventDefault(); }
  }
  onMouseUp(e) {
    if (e.button === 0) this.fire = false;
    else if (e.button === 2) this.adsInput = false;
    else if (e.button === 1) this.altHeld = false;
  }
  onKeyDown(e) {
    if (!this.active) return;
    const tag = (e.target && e.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (e.code === 'KeyV' && !e.repeat) { this.toggleView(); return; }
    if (e.code === 'Tab') {
      e.preventDefault();
      if (!this.resultsOpen && !this.modalOpen) { this.scoreboardOpen = true; this.hud.scoreboard.classList.add('show'); this.updateScoreboard(); }
      return;
    }
    if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyR', 'KeyE', 'KeyQ', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
      if (this.locked) e.preventDefault();
      if (e.code === 'KeyQ' && !e.repeat) this.altTap = true;
      this.keys.add(e.code);
    }
  }
  onKeyUp(e) {
    if (e.code === 'Tab') { this.scoreboardOpen = false; this.hud.scoreboard.classList.remove('show'); return; }
    this.keys.delete(e.code);
  }
  buildInput() {
    const zero = { fwd: 0, side: 0, jump: false, fire: false, ads: false, reload: false, use: false, sprint: false, alt: false, yaw: this.yaw, pitch: this.pitch };
    if (!this.locked || this.modalOpen || this.resultsOpen) return zero;
    const k = this.keys;
    const fwd = (k.has('KeyW') ? 1 : 0) - (k.has('KeyS') ? 1 : 0);
    const side = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const alt = this.altTap || k.has('KeyQ') || this.altHeld;
    this.altTap = false;
    return {
      fwd, side, jump: k.has('Space'), fire: this.fire, ads: this.adsInput, alt,
      reload: k.has('KeyR'), use: k.has('KeyE'), sprint: k.has('ShiftLeft') || k.has('ShiftRight'),
      yaw: this.yaw, pitch: this.pitch,
    };
  }
  currentWeaponDef() {
    const latest = this.latestSnap;
    if (!latest) return getWeapon(DEFAULT_WEAPON);
    const me = latest.p.find((p) => p.i === this.you);
    return getWeapon(me ? me.w : DEFAULT_WEAPON);
  }
  isFirstPerson() { return !!(this.app.settings && this.app.settings.firstPerson); }
  toggleView() {
    const next = !this.isFirstPerson();
    this.app.setFirstPerson(next);
    this.hudToast(next ? 'VIEW: FIRST PERSON' : 'VIEW: THIRD PERSON', 1300);
    this.sfx.ui();
  }
  onViewSettingChanged() {
    if (!this.isFirstPerson()) this.fpView.hide();
    const vp = this.modalEl && this.modalEl.querySelector('#btn-pause-view');
    if (vp) vp.textContent = 'VIEW: ' + (this.isFirstPerson() ? '1ST PERSON' : '3RD PERSON');
  }
  onResize() {
    if (!this.active) return;
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  // ------------------------------------------------------------------ snapshots
  onSnapshot(msg) {
    if (!this.active) return;
    if (!this.yawInit) {
      const me = msg.p.find((p) => p.i === this.you);
      if (me) { this.yaw = me.yaw; this.pitch = me.pitch; this.yawInit = true; }
    }
    this.snaps.push(msg);
    if (this.snaps.length > 14) this.snaps.shift();
    this.latestSnap = msg;
    this.lastSnapAt = performance.now();
    this.syncPickups(msg.pk);
  }
  syncPickups(pk) {
    if (!pk) return;
    for (let i = 0; i < this.arena.pickupVisuals.length; i++) {
      const active = pk[i] === 0;
      const pv = this.arena.pickupVisuals[i];
      if (active !== pv.active) {
        this.arena.setPickupActive(i, active);
        if (active) this.fx.ringBurst({ x: pv.x, y: pv.y + 0.15, z: pv.z }, pv.colorHex, 1.7);
      }
    }
  }
  interpPlayer(id, isLocal) {
    const snaps = this.snaps;
    if (!snaps.length) return null;
    if (this.mode === 'offline') {
      const s = snaps[snaps.length - 1];
      return s.p.find((q) => q.i === id) || null;
    }
    const latest = snaps[snaps.length - 1];
    const pl = latest.p.find((q) => q.i === id);
    if (!pl) return null;
    if (isLocal) {
      const dtExt = Math.min(this.extrapMax, Math.max(0, (performance.now() - this.lastSnapAt) / 1000));
      return { ...pl, x: pl.x + pl.vx * dtExt, z: pl.z + pl.vz * dtExt, y: Math.max(0, pl.y + pl.vy * dtExt) };
    }
    if (snaps.length === 1) return pl;
    const targetT = latest.t - this.interpDelay;
    let a = snaps[0], b = latest;
    for (let i = snaps.length - 2; i >= 0; i--) {
      if (snaps[i].t <= targetT) { a = snaps[i]; b = snaps[i + 1]; break; }
    }
    const pa = a.p.find((q) => q.i === id), pb = b.p.find((q) => q.i === id);
    if (!pa || !pb) return pb || pa || null;
    const span = b.t - a.t || 0.033;
    const alpha = clamp((targetT - a.t) / span, 0, 1.3);
    const mix = (x, y) => x + (y - x) * alpha;
    return {
      ...pb,
      x: mix(pa.x, pb.x), y: mix(pa.y, pb.y), z: mix(pa.z, pb.z),
      yaw: lerpAngle(pa.yaw, pb.yaw, alpha), pitch: mix(pa.pitch, pb.pitch),
    };
  }

  // ------------------------------------------------------------------ frame loop
  frame(ts) {
    if (!this.active) return;
    this.raf = requestAnimationFrame((t) => this.frame(t));
    const now = performance.now() / 1000;
    let dt = Math.min(0.05, now - this.lastFrame);
    this.lastFrame = now;
    if (dt <= 0) dt = 0.016;
    this.time += dt;

    if (this.mode === 'offline' && !this.offlinePaused && !this.resultsOpen) {
      this.acc += dt; let steps = 0;
      while (this.acc >= STEP && steps < 3 && this.active && !this.resultsOpen) {
        this.acc -= STEP; steps++;
        this.sim.setInput(this.you, this.buildInput());
        this.sim.step(STEP);
        const evs = this.sim.drainEvents();
        if (evs.length) this.handleEvents(evs);
        const snap = this.sim.snapshot();
        this.latestSnap = snap; this.snaps[0] = snap; this.snaps.length = 1;
        this.syncPickups(snap.pk);
      }
      if (steps === 3) this.acc = 0;
    } else if (this.mode === 'online' && !this.resultsOpen) {
      this.sendAcc += dt;
      // Do not send input until the first snapshot tells us our spawn yaw; otherwise we would
      // overwrite the server-assigned facing (towards map centre) with a blind zero.
      if (this.sendAcc >= this.inputInterval && this.opts.sendInput && this.yawInit) {
        this.sendAcc = 0;
        this.opts.sendInput(this.buildInput());
      }
    }

    const latest = this.latestSnap;
    if (latest) this.updateCountdown(latest.startsIn);
    if (this.resultsOpen) {
      this.renderScene(dt, now);
      this.renderer.render(this.scene, this.camera);
      return;
    }
    this.renderScene(dt, now);
    this.updateHud(latest, dt, now);
    this.renderer.render(this.scene, this.camera);
  }

  updateCountdown(startsIn) {
    const show = startsIn > 0.02 && !this.resultsOpen;
    this.cdEl.classList.toggle('show', show);
    if (show) this.cdNum.textContent = String(Math.max(1, Math.ceil(startsIn)));
    if (this.modalOpen) {
      const mc = this.modalEl.querySelector('#modal-count');
      if (mc) mc.textContent = Math.max(0, startsIn).toFixed(1);
    }
  }

  // ------------------------------------------------------------------ rendering
  renderScene(dt, now) {
    this.arena.update(dt, this.time, this.camera);
    this.fx.update(dt, this.time);
    const local = this.interpPlayer(this.you, true);
    const localRaw = this.latestSnap ? this.latestSnap.p.find((p) => p.i === this.you) : null;
    const wLocal = getWeapon(localRaw ? localRaw.w : DEFAULT_WEAPON);
    const localAlive = !!(local && local.alive);

    for (const [id, ent] of this.entities) {
      const isLocal = id === this.you;
      const st = this.interpPlayer(id, isLocal);
      if (!st) { ent.model.root.visible = false; if (ent.tag) ent.tag.style.display = 'none'; ent.alive = false; continue; }
      if (!ent.ready || Math.hypot(st.x - ent.x, st.z - ent.z) > 8 || Math.abs(st.y - ent.y) > 5) {
        ent.x = st.x; ent.y = st.y; ent.z = st.z; ent.yaw = st.yaw; ent.pitch = st.pitch; ent.ready = true;
      } else {
        const k = 1 - Math.exp(-(isLocal ? 30 : 20) * dt);
        ent.x += (st.x - ent.x) * k; ent.y += (st.y - ent.y) * k; ent.z += (st.z - ent.z) * k;
      }
      const wantYaw = isLocal ? this.yaw : st.yaw;
      const dyaw = wrapAngle(wantYaw - ent.yaw);
      ent.yaw = Math.abs(dyaw) > 2.7 ? wantYaw : ent.yaw + dyaw * Math.min(1, 22 * dt);
      const wantPitch = isLocal ? this.pitch : st.pitch;
      ent.pitch += (wantPitch - ent.pitch) * Math.min(1, 20 * dt);
      const w = getWeapon(st.w);
      if (ent.model.gunId !== st.w) ent.model.setWeapon(st.w);
      ent.alive = !!st.alive; ent.st = st; ent.speed = Math.hypot(st.vx, st.vz);
      this.animateSoldier(ent, st, dt, now, w);
      ent.model.root.position.set(ent.x, ent.y, ent.z);
      ent.model.root.rotation.y = ent.yaw;
      ent.model.gunPivot.rotation.x = ent.pitch;
      // muzzle flash card + spinning minigun barrels
      const gun = ent.model.gun;
      if (gun) {
        const fl = gun.userData.flash;
        if (fl) {
          const ft = ent.flashUntil - this.time;
          if (ft > 0) { fl.material.opacity = Math.min(1, ft / 0.045); fl.scale.setScalar(0.38 + Math.random() * 0.34); }
          else { fl.material.opacity = 0; fl.scale.setScalar(0.001); }
        }
        const sp = gun.userData.spinners;
        if (sp.length) {
          const firing = isLocal ? this.fire : (this.time - ent.lastShot < 0.32);
          ent.spin += dt * (firing ? 30 : 2.5);
          for (const s of sp) s.rotation.z = ent.spin;
        }
      }
      ent.model.root.visible = ent.alive;
    }

    // ---------------- ADS / scope / camera
    const wantAds = this.adsInput && this.locked && !this.modalOpen && localAlive && !this.resultsOpen;
    this.adsT += ((wantAds ? 1 : 0) - this.adsT) * Math.min(1, 13 * dt);
    const scoped = !!wLocal.scope && this.adsT > 0.65 && localAlive;
    this.hud.crosshair.classList.toggle('ch-hidden', scoped || !localAlive || this.resultsOpen);
    this.hud.scope.classList.toggle('active', scoped);
    if (scoped) this.hud['scope-info'].textContent = `ZOOM ${wLocal.zoom.toFixed(1)}× · ${wLocal.name.toUpperCase()}`;
    const fp = this.isFirstPerson();
    const localEnt = this.entities.get(this.you);
    if (localAlive && local && localEnt) {
      const yaw = this.yaw, pitch = this.pitch;
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      // The server fires from this shared aim point; both cameras sit on or follow it.
      const [ax, ay, az] = aimOriginAt(this.map, localEnt.x, localEnt.y, localEnt.z, yaw, pitch, this.adsT);
      const fx = -sy * cp, fy = sp, fz = -cy * cp;
      let cx, cyy, cz;
      if (fp) {
        // First person: the eye sits on the server's aim origin, so the crosshair is true.
        localEnt.model.root.visible = false;
        cx = ax; cyy = ay; cz = az;
      } else {
        localEnt.model.root.visible = !scoped;
        let dist = 3.85 + (1.75 - 3.85) * this.adsT;
        if (scoped) dist = 0.62;
        let wallD = dist + 0.45;
        for (const b of this.map.boxes) {
          const t = rayBox(ax, ay, az, -fx, -fy, -fz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, wallD);
          if (t !== null && t < wallD) wallD = t;
        }
        const camDist = Math.max(0.3, Math.min(dist, wallD - 0.18));
        cx = ax - fx * camDist; cyy = ay - fy * camDist; cz = az - fz * camDist;
      }
      if (cyy < 0.28) cyy = 0.28;
      this.shake = Math.max(0, this.shake - dt * 3.4);
      if (this.shake > 0.01) { const s = this.shake * this.shake * 0.22; cx += (Math.random() - 0.5) * s; cyy += (Math.random() - 0.5) * s; cz += (Math.random() - 0.5) * s; }
      this.camera.position.set(cx, cyy, cz);
      this.camera.rotation.set(pitch, yaw, 0, 'YXZ');
      const targetFov = scoped ? BASE_FOV / Math.max(1.4, wLocal.zoom) : BASE_FOV / (1 + (Math.max(1, wLocal.zoom) - 1) * this.adsT);
      this.fov += (targetFov - this.fov) * Math.min(1, 12 * dt);
      if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
      this.fpView.update(dt, { time: this.time, local: fp ? local : null, weapon: wLocal, scoped, adsT: this.adsT, yaw, pitch, map: this.map, sprint: !this.adsInput && (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')), triggerHeld: this.fire && this.locked });
    } else {
      if (localEnt) localEnt.model.root.visible = false;
      this.fpView.hide();
      const di = this.deathInfo;
      const dx = di ? di.x : (local ? local.x : 0), dy = di ? di.y : (local ? local.y : 0), dz = di ? di.z : (local ? local.z : 0);
      const a = this.time * 0.32 + 1.0, r = 6.4;
      this.camera.position.set(dx + Math.cos(a) * r, Math.max(0.8, dy + 3.4), dz + Math.sin(a) * r);
      this.camera.lookAt(dx, dy + 1.0, dz);
      this.fov += (62 - this.fov) * Math.min(1, 4 * dt);
      if (Math.abs(this.camera.fov - this.fov) > 0.01) { this.camera.fov = this.fov; this.camera.updateProjectionMatrix(); }
      this.hud.scope.classList.remove('active');
    }

    // ---------------- enemy name tags
    const W = window.innerWidth, H = window.innerHeight;
    for (const ent of this.tags) {
      if (!ent.alive || !ent.ready || !ent.st) { ent.tag.style.display = 'none'; continue; }
      const st = ent.st;
      const v = this.tmpV.set(ent.x, ent.y + 2.16, ent.z).project(this.camera);
      if (v.z > 1 || v.z < -1 || Math.abs(v.x) > 1.15 || Math.abs(v.y) > 1.2) { ent.tag.style.display = 'none'; continue; }
      const sx = (v.x * 0.5 + 0.5) * W, sy = (-v.y * 0.5 + 0.5) * H;
      ent.tag.style.display = 'block';
      ent.tag.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
      if (ent.ally) continue; // teammates get a simple blue name tag, no health bar or status
      if (ent._lastHp !== st.hp) { ent._lastHp = st.hp; ent.tagBar.style.width = clamp(st.hp, 0, 100) + '%'; ent.tagBar.style.background = st.hp > 60 ? '#ff5a4d' : st.hp > 30 ? '#ffb347' : '#ff2a2a'; }
      if (ent._lastW !== st.w) { ent._lastW = st.w; const ww = getWeapon(st.w); ent.tagLabel.innerHTML = `${esc(ent.info.name)}${ent.info.isBot ? '<em>BOT</em>' : ''}<small>${esc(ww.name)}</small>`; }
      const statusBits = [];
      if (st.mk > 0) statusBits.push(`MARKED ${st.mk.toFixed(1)}s`);
      if (st.sl) statusBits.push('SLOWED');
      const statusTxt = statusBits.join(' · ');
      if (ent._lastStatus !== statusTxt) {
        ent._lastStatus = statusTxt;
        ent.tagStatus.textContent = statusTxt;
        ent.tagStatus.style.display = statusTxt ? '' : 'none';
        ent.tag.classList.toggle('marked', st.mk > 0);
        ent.tag.classList.toggle('slowed', !!st.sl);
      }
    }
  }

  animateSoldier(ent, st, dt, now, w) {
    const m = ent.model;
    const speed = Math.hypot(st.vx, st.vz);
    const moving = speed > 0.45 && st.alive;
    if (moving && st.gr) {
      ent.phase += dt * (4.2 + speed * 1.35);
      const amp = Math.min(1, speed / 6.2);
      const s = Math.sin(ent.phase), c = Math.cos(ent.phase);
      m.legL.hip.rotation.x = s * 0.62 * amp;
      m.legR.hip.rotation.x = -s * 0.62 * amp;
      m.legL.knee.rotation.x = Math.max(0, -s) * 0.85 * amp + 0.05;
      m.legR.knee.rotation.x = Math.max(0, s) * 0.85 * amp + 0.05;
      m.torso.position.y = 0.96 + Math.abs(c) * 0.032 * amp;
      m.torso.rotation.x = 0.075 * amp;
      m.torso.rotation.z = s * 0.035 * amp;
    } else if (!st.gr) {
      const k = Math.min(1, 10 * dt);
      m.legL.hip.rotation.x += (0.42 - m.legL.hip.rotation.x) * k;
      m.legR.hip.rotation.x += (-0.28 - m.legR.hip.rotation.x) * k;
      m.legL.knee.rotation.x += (0.82 - m.legL.knee.rotation.x) * k;
      m.legR.knee.rotation.x += (0.42 - m.legR.knee.rotation.x) * k;
      m.torso.position.y += (0.96 - m.torso.position.y) * k;
      m.torso.rotation.x += (0.09 - m.torso.rotation.x) * k;
      m.torso.rotation.z += (0 - m.torso.rotation.z) * k;
    } else {
      const k = Math.min(1, 10 * dt);
      m.legL.hip.rotation.x += (0 - m.legL.hip.rotation.x) * k;
      m.legR.hip.rotation.x += (0 - m.legR.hip.rotation.x) * k;
      m.legL.knee.rotation.x += (0.04 - m.legL.knee.rotation.x) * k;
      m.legR.knee.rotation.x += (0.04 - m.legR.knee.rotation.x) * k;
      m.torso.position.y += (0.96 + Math.sin(now * 2 + ent.phase) * 0.012 - m.torso.position.y) * k;
      m.torso.rotation.x += (0 - m.torso.rotation.x) * k;
      m.torso.rotation.z += (0 - m.torso.rotation.z) * k;
    }
    for (const p of m.propellers) p.mesh.rotation.y += dt * (4 + speed * 2.6);
    ent.recoil = (ent.recoil || 0) * Math.exp(-11 * dt);
    m.gunPivot.position.z = -0.27 + ent.recoil * 0.16;
    if (m.gun && m.gun.userData.charmPivot) {
      const ch = m.gun.userData.charmPivot;
      ch.rotation.z = Math.sin(now * 3.1 + ent.phase) * 0.12 - clamp(st.vx * 0.012, -0.28, 0.28);
      ch.rotation.x = Math.sin(now * 2.4 + ent.phase * 0.7) * 0.08 + clamp(st.vy * 0.012, -0.22, 0.22);
    }
  }

  // ------------------------------------------------------------------ HUD updates
  updateHud(latest, dt, now) {
    if (!latest) return;
    const refs = this.hud;
    const local = latest.p.find((p) => p.i === this.you);

    if (local) {
      refs['hud-kills'].textContent = local.k;
      refs['hud-alive'].textContent = latest.p.filter((p) => p.alive).length;
      refs['hud-timer'].textContent = fmtTime(latest.tl);
      refs['hud-timer'].classList.toggle('low', latest.tl <= 30);
      refs['hud-timer-wrap'].classList.toggle('urgent', latest.tl <= 30);
      if (this.matchMode === 'tdm' && refs['hud-teamscore']) {
        const ts = latest.ts || [0, 0];
        const my = this.myTeam, other = 1 - my;
        const key = ts[0] + ':' + ts[1];
        if (this._lastTeamScore !== key) {
          this._lastTeamScore = key;
          refs['hud-teamscore'].innerHTML = `<span class="team-label t${my}">${TEAM_NAMES[my]} ${ts[my]}</span><i>:</i><span class="team-label t${other}">${ts[other]} ${TEAM_NAMES[other]}</span>`;
        }
      }
      const w = getWeapon(local.w);

      // damage + alive transitions
      if (local.alive && this.localWasAlive && local.hp < this.lastHp - 0.5) {
        this.damageFlash = Math.min(1, this.damageFlash + 0.45 + (this.lastHp - local.hp) / 70);
        this.sfx.hurt();
      }
      this.lastHp = local.alive ? local.hp : 0;
      if (local.alive && !this.localWasAlive) {
        this.localWasAlive = true; this.deathInfo = null; this.adsInput = false;
        refs.death.classList.remove('show');
      } else if (!local.alive && this.localWasAlive) {
        this.localWasAlive = false;
        if (!this.deathInfo) this.deathInfo = { killerName: 'the battlefield', weaponName: 'Mystery', self: false, x: local.x, y: local.y, z: local.z, at: performance.now() };
        refs.death.classList.add('show');
      }

      // vitals
      refs['hp-num'].textContent = Math.max(0, Math.round(local.hp));
      refs['hp-fill'].style.width = clamp(local.hp, 0, 100) + '%';
      refs['hp-fill'].classList.toggle('low', local.hp < 35);
      refs['hp-num'].classList.toggle('low', local.hp < 35);
      refs['hud-health'].classList.toggle('down', !local.alive);

      // weapon panel
      refs['wp-name'].textContent = w.name;
      refs['wp-class'].textContent = `${w.cls.toUpperCase()} · ${RARITY[w.rarity].label.toUpperCase()}`;
      refs['wp-class'].style.color = RARITY[w.rarity].color;
      refs['wp-ammo'].textContent = local.am;
      refs['wp-reserve'].textContent = local.rs < 0 ? '/ ∞' : '/ ' + local.rs;
      refs['wp-fill'].style.width = clamp((local.am / w.mag) * 100, 0, 100) + '%';
      refs['wp-fill'].style.background = RARITY[w.rarity].color;
      refs['wp-ammo'].classList.toggle('low', local.am <= Math.max(1, Math.ceil(w.mag * 0.2)));
      // weapon status line (reload > chamber > empty > gun-specific state)
      let status = '', statusColor = '';
      if (local.rl > 0) status = 'RELOADING…';
      else if (local.ch > 0) { status = `CHAMBERING ${local.ch.toFixed(1)}s`; statusColor = '#ffd166'; }
      else if (local.am === 0 && local.rs === 0 && local.w !== DEFAULT_WEAPON) { status = 'EMPTY — BACK TO THE JUNKR-40'; statusColor = '#ff6b5e'; }
      else if (local.am === 0) { status = 'EMPTY — PRESS R'; statusColor = '#ff6b5e'; }
      else if (local.w === DEFAULT_WEAPON) status = 'STANDARD ISSUE · WOBBLY · UNLIMITED RESERVE';
      else if (w.ramp) status = local.rp ? 'OVERDRIVE · 2× RATE · WILD SPREAD' : 'HOLD TRIGGER 1s TO RAMP UP';
      else if (w.steady) status = local.sb ? 'BRACED · ZERO RECOIL' : 'STAND STILL 1s TO BRACE';
      else if (w.preciseShots) status = (local.ms || 0) < w.preciseShots && local.am > 0 ? `ZERO RECOIL · ${w.preciseShots - (local.ms || 0)} SHOTS LEFT` : 'PRECISION SPENT · RELOAD TO RESET';
      else if (w.killRefill) status = 'KILLS REFILL 25% OF THE MAG';
      refs['wp-status'].textContent = status;
      refs['wp-status'].style.color = statusColor;

      // alt-fire badge (only touch the DOM when the text changes)
      const altEl = refs['wp-alt'];
      if (altEl) {
        if (w.alt) {
          const cost = w.altCost ?? 1;
          const ok = local.am >= cost && local.rl <= 0 && !(local.ch > 0);
          const note = local.ch > 0 ? 'CHAMBERING' : local.rl > 0 ? 'RELOADING' : local.am < cost ? 'NEED AMMO' : `${cost} ROUND${cost > 1 ? 'S' : ''}`;
          const sig = `${w.id}|${note}|${ok ? 1 : 0}`;
          if (altEl._sig !== sig) {
            altEl._sig = sig;
            altEl.innerHTML = `<kbd>Q</kbd><b>${esc(w.altName || 'Alt-Fire')}</b><em>${note}</em>`;
            altEl.classList.toggle('off', !ok);
          }
          altEl.style.display = '';
        } else if (altEl.style.display !== 'none') { altEl.style.display = 'none'; altEl._sig = ''; }
      }
      const loading = local.rl > 0;
      refs['reload-ui'].classList.toggle('show', loading);
      if (loading) refs['reload-fill'].style.width = clamp((1 - local.rl / w.reload) * 100, 0, 100) + '%';

      // crosshair gap follows weapon spread, speed and airborne state
      const move = clamp(Math.hypot(local.vx, local.vz) / 8, 0, 1);
      const sprinting = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) && move > 0.35;
      let gap = w.spread * (this.adsT > 0.5 ? 0.45 : 1) * 0.95 + move * 1.6 + (local.gr ? 0 : 3.4);
      if (w.sprintSteady && sprinting) gap = w.spread * (this.adsT > 0.5 ? 0.45 : 1) * 0.95 + (local.gr ? 0 : 3.4);
      if (w.ramp && local.rp) gap *= (w.ramp.spreadMul || 1.9) * 1.05;
      if (w.wobble) gap += 2 + (local.wob || 0) * 3.5;
      if (w.preciseShots && local.am > 0 && (local.ms || 0) < w.preciseShots) gap = Math.min(gap, 5);
      if (w.steady && local.sb) gap = 5;
      refs.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
      refs.crosshair.classList.toggle('ads', this.adsT > 0.5);
      refs.crosshair.classList.toggle('proj', w.kind === 'projectile');

      // death card
      if (!local.alive) {
        const di = this.deathInfo || { killerName: 'the battlefield', weaponName: 'Mystery', self: false, at: performance.now() };
        const rem = Math.max(0, PLAYER.respawn - (performance.now() - di.at) / 1000);
        refs['death-title'].textContent = di.self ? 'SELF-INFLICTED PAPERWORK' : 'YOU GOT PAPERWORK\'D';
        refs['death-sub'].innerHTML = di.self
          ? `You tested <b>${esc(di.weaponName)}</b> at point-blank range. Bold strategy.`
          : `Killed by <b>${esc(di.killerName)}</b> with <b>${esc(di.weaponName)}</b>${di.head ? ' · <span class="hs">HEADSHOT</span>' : ''}`;
        refs['death-timer'].textContent = `REDEPLOYING IN ${rem.toFixed(1)}s`;
      }

      // nearby pickup prompt
      let best = null, bd = 3.1;
      if (local.alive) {
        for (const pv of this.arena.pickupVisuals) {
          if (!pv.active) continue;
          if (Math.abs(local.y - pv.y) > 2.1) continue;
          const d = Math.hypot(local.x - pv.x, local.z - pv.z);
          if (d < bd) { bd = d; best = pv; }
        }
      }
      if (best) {
        const key = best.gun + '|' + local.w;
        if (this.promptKey !== key) {
          this.promptKey = key;
          const nw = getWeapon(best.gun);
          refs.prompt.innerHTML = local.w === DEFAULT_WEAPON
            ? `<span class="auto">AUTO</span> Grab <b>${esc(nw.name)}</b> <em style="color:${RARITY[nw.rarity].color}">${RARITY[nw.rarity].label}</em>`
            : `<kbd>E</kbd> Swap <span class="cur">${esc(w.name)}</span> for <b>${esc(nw.name)}</b> <em style="color:${RARITY[nw.rarity].color}">${RARITY[nw.rarity].label}</em>`;
          refs.prompt.style.borderColor = RARITY[nw.rarity].color;
        }
        refs.prompt.classList.add('show');
      } else { refs.prompt.classList.remove('show'); this.promptKey = ''; }
    }

    // hitmarker
    if (this.hitTimer > 0) {
      this.hitTimer -= dt;
      refs.hitmarker.className = 'show' + (this.hitKill ? ' kill' : '') + (this.hitHead ? ' head' : '');
    } else refs.hitmarker.className = '';
    // streak popup
    if (this.streakTimer > 0) { this.streakTimer -= dt; if (this.streakTimer <= 0) refs.streak.classList.remove('show'); }

    // screen overlays
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.3);
    refs['hud-damage'].style.opacity = clamp(this.damageFlash, 0, 1).toFixed(2);
    const lowHp = local && local.alive && local.hp < 35 ? (0.42 + 0.22 * Math.sin(now * 5.2)).toFixed(2) : '0';
    refs['hud-vignette'].style.opacity = lowHp;

    // killfeed expiry
    if (this.killfeed.some((k) => k.until < now)) {
      this.killfeed = this.killfeed.filter((k) => k.until >= now);
      this.killfeedDirty = true;
    }
    if (this.killfeedDirty) { this.renderKillfeed(); this.killfeedDirty = false; }

    if (this.scoreboardOpen) { this.sbAcc += dt; if (this.sbAcc > 0.25) { this.sbAcc = 0; this.updateScoreboard(); } }
    this.mmAcc += dt;
    if (this.mmAcc > 0.08 || local) { this.mmAcc = 0; this.drawMinimap(latest, local); }
  }

  drawMinimap(latest, local) {
    const ctx = this.mmCtx, S = 180;
    ctx.clearRect(0, 0, S, S);
    ctx.drawImage(this.mmBase, 0, 0);
    const B = this.map.bounds + 2, sc = S / (B * 2);
    const px = (x) => (x + B) * sc, pz = (z) => (z + B) * sc;
    // active pickups
    for (let i = 0; i < latest.pk.length; i++) {
      if (latest.pk[i] !== 0) continue;
      const pk = this.map.pickups[i];
      ctx.fillStyle = '#ffd166'; ctx.globalAlpha = 0.85; ctx.beginPath(); ctx.arc(px(pk.x), pz(pk.z), 1.5, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    // enemies (red) and teammates (blue in TDM)
    const tdm = this.matchMode === 'tdm';
    for (const p of latest.p) {
      if (p.i === this.you || !p.alive) continue;
      const info = this.roster.get(p.i);
      const isAlly = tdm && info && info.team === this.myTeam;
      ctx.fillStyle = isAlly ? '#5cc8ff' : '#ff4b3e'; ctx.strokeStyle = 'rgba(0,0,0,0.65)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(px(p.x), pz(p.z), 2.7, 0, 7); ctx.fill(); ctx.stroke();
      if (p.mk > 0) { ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.arc(px(p.x), pz(p.z), 5.2, 0, 7); ctx.stroke(); }
      if (p.sl) { ctx.strokeStyle = '#8fd3ff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(px(p.x), pz(p.z), 7, 0, 7); ctx.stroke(); }
    }
    // self arrow
    if (local && local.alive) {
      ctx.save();
      ctx.translate(px(local.x), pz(local.z)); ctx.rotate(-this.yaw);
      ctx.fillStyle = '#63e6ff'; ctx.strokeStyle = '#061018'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(0, -6.5); ctx.lineTo(4.4, 5); ctx.lineTo(0, 2.6); ctx.lineTo(-4.4, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();
    }
  }

  // ------------------------------------------------------------------ events
  tracerColorFor(shooterId, w, kind) {
    if (kind === 'rail' || kind === 'chain' || kind === 'flame' || kind === 'proj' || kind === 'flame') return w.tracer || '#ffe2a0';
    const info = this.roster.get(shooterId);
    const tr = getCosmetic(info?.cos?.tracer);
    if (!tr) return w.tracer || '#ffe2a0';
    if (tr.color === 'rainbow') return `hsl(${Math.floor((this.time * 170) % 360)}, 100%, 66%)`;
    return tr.color;
  }
  dustColor() { return this.map.theme === 'desert' ? 0xd9c7a8 : this.map.theme === 'snow' ? 0xf2f9ff : this.map.theme === 'club' ? 0xd9cfc0 : this.map.theme === 'warehouse' ? 0xa8a39a : 0x9fb2d0; }
  nameOf(id) { const info = this.roster.get(id); return info ? info.name : 'Unknown'; }

  handleEvents(evs) { for (const ev of evs) { try { this.handleEvent(ev); } catch (err) { console.warn('Event error', ev.type, err); } } }

  handleEvent(ev) {
    const refs = this.hud;
    const localRaw = this.latestSnap ? this.latestSnap.p.find((p) => p.i === this.you) : null;
    const nowMs = performance.now();
    switch (ev.type) {
      case 'shot': {
        const w = getWeapon(ev.w);
        const ent = this.entities.get(ev.o);
        const color = this.tracerColorFor(ev.o, w, ev.k);
        let from = null;
        if (ev.o === this.you && this.fpView.active) {
          from = this.fpView.muzzleWorld(new THREE.Vector3());
          this.fpView.onShot(w, this.time);
        } else if (ent && ent.ready) from = ent.model.getMuzzleWorld(new THREE.Vector3());
        else from = new THREE.Vector3(ev.from[0], ev.from[1], ev.from[2]);
        const mScale = ev.k === 'rail' ? 1.15 : ev.k === 'flame' ? 0.55 : w.pellets > 1 ? 0.95 : 0.72;
        this.fx.muzzle(from, color, mScale);
        if (ent) { ent.flashUntil = this.time + 0.06; ent.lastShot = this.time; if (ev.o === this.you) ent.recoil = Math.min(1.5, ent.recoil + (w.pellets > 1 ? 0.95 : 0.4)); }
        this.sfx.shot(w, ev.o === this.you);
        if (ev.alt) this.sfx.alt();
        if (ev.nearMiss) for (const nm of ev.nearMiss) { if (nm.id === this.you) { this.sfx.whiz(); this.shake = Math.min(1.6, this.shake + 0.22); } }
        if (ev.k === 'proj' && ev.pj) { for (const pj of ev.pj) this.fx.spawnProjectile(pj); }
        if (ev.k !== 'proj') {
          const dust = this.dustColor();
          for (let i = 0; i < ev.to.length; i++) {
            const to = new THREE.Vector3(ev.to[i][0], ev.to[i][1], ev.to[i][2]);
            if (ev.k === 'flame') { if (i === 0 || Math.random() < 0.45) this.fx.tracer(from, to, color, 'flame'); }
            else this.fx.tracer(from, to, color, ev.k);
            const fewRays = ev.to.length <= 2;
            if (ev.wall && ev.wall[i] && (fewRays || i < 2 || Math.random() < 0.3)) {
              const hp = to.clone(); hp.y = Math.max(0.06, hp.y);
              this.fx.impact(hp, color, dust);
            } else if (fewRays && ev.k !== 'flame') {
              this.fx.impact(to, color, 0xffd9c9);
            }
          }
          if (ev.arcs) for (const a of ev.arcs) this.drawLightning(a, 0x9bffef);
        }
        if (ev.o === this.you && ev.hits && ev.hits.length) {
          let any = false, kill = false, head = false;
          for (const h of ev.hits) { if (h.id === this.you) continue; any = true; if (h.killed) kill = true; if (h.head) head = true; }
          if (any) { this.hitTimer = 0.17; this.hitKill = kill; this.hitHead = head; this.sfx.hit(head); if (kill) this.sfx.kill(); }
        }
        break;
      }
      case 'projEnd': this.fx.endProjectile(ev.id); break;
      case 'explode': {
        const pos = new THREE.Vector3(ev.x, ev.y, ev.z);
        const big = ev.r >= 7;
        const color = ev.w === 'rpg9' ? 0xff5a2a : ev.w === 'at7' ? 0xffc24a : ev.w === 'am9' ? 0x6fe8ff : ev.w === 'mgl6' ? 0xffd166 : ev.w === 'm79b' ? 0xffb347 : 0xffa63a;
        this.fx.explosion(pos, ev.r, color, big);
        this.sfx.explosion(big);
        const ent = this.entities.get(this.you);
        const d = ent && ent.ready ? pos.distanceTo(this.tmpV.set(ent.x, ent.y + 1, ent.z)) : 99;
        this.shake = Math.min(1.6, this.shake + clamp(1 - d / (ev.r * 6.5), 0, 1) * (big ? 1.5 : 0.85));
        if (d < ev.r * 1.15) this.damageFlash = Math.min(1, this.damageFlash + 0.28);
        if (ev.o === this.you && ev.hits && ev.hits.length) {
          let any = false, kill = false;
          for (const h of ev.hits) { if (h.id === this.you) continue; any = true; if (h.killed) kill = true; }
          if (any) { this.hitTimer = 0.2; this.hitKill = kill; this.hitHead = false; this.sfx.hit(false); if (kill) this.sfx.kill(); }
        }
        break;
      }
      case 'kill': {
        const w = getWeapon(ev.w);
        const wname = w.name;
        const kname = ev.killer && ev.killer !== ev.victim ? this.nameOf(ev.killer) : null;
        const vname = this.nameOf(ev.victim);
        let html, cls = '';
        if (ev.self || !kname) {
          html = `<b>${esc(vname)}</b><span class="kf-icon">${esc(wname)}</span><span class="kf-verb">self-destructed</span>`;
        } else {
          html = `<b class="kf-k">${esc(kname)}</b><span class="kf-icon">${esc(wname)}${ev.head ? ' <i class="hs">HEAD</i>' : ''}</span><b class="kf-v">${esc(vname)}</b>`;
        }
        if (ev.killer === this.you && !ev.self) cls = 'mine';
        if (ev.victim === this.you) cls = 'me';
        this.killfeed.push({ html, cls, until: this.time + 6.8 });
        if (this.killfeed.length > 6) this.killfeed.shift();
        this.killfeedDirty = true;
        if (ev.killer === this.you && !ev.self) {
          if (ev.streak >= 2) this.showStreak(ev.streak, wname);
        }
        if (ev.victim === this.you) {
          this.deathInfo = { killerName: kname || vname, weaponName: wname, self: ev.self || !kname, head: !!ev.head, x: ev.x, y: ev.y, z: ev.z, at: nowMs };
          this.adsInput = false; this.adsT = 0;
          this.sfx.death();
          refs.death.classList.add('show');
        }
        break;
      }
      case 'pickup': {
        const w = getWeapon(ev.w);
        this.fx.ringBurst({ x: ev.x, y: ev.y + 0.25, z: ev.z }, RARITY[w.rarity].glow, 2.2);
        if (ev.id === this.you) this.sfx.pickup();
        break;
      }
      case 'pickupSpawn': {
        const w = getWeapon(ev.gun || DEFAULT_WEAPON);
        this.fx.ringBurst({ x: ev.x, y: ev.y + 0.2, z: ev.z }, RARITY[w.rarity].glow, 1.3);
        break;
      }
      case 'reload': if (ev.id === this.you) this.sfx.reload(); break;
      case 'reloaded': if (ev.id === this.you) this.sfx.reloaded(); break;
      case 'pad': {
        const ent = this.entities.get(this.you);
        const close = ent && ent.ready ? Math.hypot(ent.x - ev.x, ent.z - ev.z) < 26 : false;
        if (ev.id === this.you || close) this.sfx.pad();
        this.fx.ringBurst({ x: ev.x, y: ev.y, z: ev.z }, 0xffb347, 2.8);
        break;
      }
      case 'respawn': {
        this.fx.ringBurst({ x: ev.x, y: ev.y + 0.15, z: ev.z }, 0x6fe7ff, 2.4);
        if (ev.id === this.you) { this.deathInfo = null; this.sfx.respawn(); refs.death.classList.remove('show'); this.localWasAlive = true; this.lastHp = PLAYER.maxHp; }
        break;
      }
      case 'revert': if (ev.id === this.you) { this.hudToast('Out of ammo — back to the Junkr-40.'); this.sfx.uiBack(); } break;
      case 'bounce': {
        this.fx.ringBurst(new THREE.Vector3(ev.x, ev.y, ev.z), 0xffd166, 0.75);
        const ent = this.entities.get(this.you);
        if (ent && ent.ready && Math.hypot(ent.x - ev.x, ent.z - ev.z) < 26) this.sfx.bounce();
        break;
      }
      case 'split': {
        for (const pj of ev.pj || []) this.fx.spawnProjectile(pj);
        this.fx.ringBurst(new THREE.Vector3(ev.x, ev.y, ev.z), 0xffd166, 1.8);
        const ent = this.entities.get(this.you);
        if (ent && ent.ready && Math.hypot(ent.x - ev.x, ent.z - ev.z) < 34) this.sfx.split();
        break;
      }
      case 'dash': {
        this.fx.dashPuff({ x: ev.x, y: ev.y, z: ev.z }, new THREE.Vector3(ev.dx, 0, ev.dz));
        const ent = this.entities.get(this.you);
        if (ev.id === this.you) { this.sfx.dash(); this.shake = Math.min(1.6, this.shake + 0.18); }
        else if (ent && ent.ready && Math.hypot(ent.x - ev.x, ent.z - ev.z) < 16) this.sfx.dash();
        break;
      }
      case 'slam': {
        const pos = new THREE.Vector3(ev.x, ev.y + 0.6, ev.z);
        const color = ev.w === 'aa14' ? 0xffb347 : 0xffd166;
        this.fx.shockwave(pos, color, Math.max(2.6, ev.r * 1.15), ev.dx, ev.dz);
        const ent = this.entities.get(this.you);
        const d = ent && ent.ready ? pos.distanceTo(this.tmpV.set(ent.x, ent.y + 1, ent.z)) : 99;
        if (d < 30) this.sfx.slam();
        if (ev.o === this.you) this.shake = Math.min(1.6, this.shake + 0.45);
        if (ev.o === this.you && ev.hits && ev.hits.length) {
          let any = false, kill = false;
          for (const h of ev.hits) { if (h.id === this.you) continue; any = true; if (h.killed) kill = true; }
          if (any) { this.hitTimer = 0.2; this.hitKill = kill; this.hitHead = false; this.sfx.hit(false); if (kill) this.sfx.kill(); }
        }
        break;
      }
      case 'projHit': {
        const pos = new THREE.Vector3(ev.x, ev.y, ev.z);
        this.fx.ringBurst(pos, 0x6fe8ff, 1.6);
        this.fx.impact(pos, 0x9ff2ff, 0xdff8ff);
        if (ev.o === this.you) {
          let any = false, kill = false, head = !!ev.head;
          for (const h of ev.hits || []) { if (h.id === this.you) continue; any = true; if (h.killed) kill = true; if (h.head) head = true; }
          if (any) { this.hitTimer = 0.2; this.hitKill = kill; this.hitHead = head; this.sfx.hit(head); if (kill) this.sfx.kill(); }
        }
        break;
      }
      case 'projFizzle': {
        this.fx.ringBurst(new THREE.Vector3(ev.x, ev.y, ev.z), 0x7fd8ff, 0.7);
        break;
      }
      case 'refill': {
        if (ev.id === this.you) { this.hudToast(`TRAPPER! +${ev.add} rounds refilled`); this.sfx.reloaded(); }
        break;
      }
      case 'altFail': {
        if (ev.id === this.you) {
          if (ev.reason === 'no-lock') this.hudToast('AT-7: no target near your crosshair to lock.');
          else this.hudToast('Alt-fire not ready.');
          this.sfx.error();
        }
        break;
      }
      case 'leave': {
        const ent = this.entities.get(ev.id);
        if (ent) { this.scene.remove(ent.model.root); if (ent.tag) ent.tag.remove(); this.tags = this.tags.filter((t) => t !== ent); this.entities.delete(ev.id); }
        break;
      }
      case 'timeUp': this.hudToast('TIME UP — final scores incoming'); break;
      case 'end': if (this.mode === 'offline') this.finishOffline(ev); break;
      default: break;
    }
  }

  drawLightning(a, color) {
    const p0 = new THREE.Vector3(a[0], a[1], a[2]), p1 = new THREE.Vector3(a[3], a[4], a[5]);
    const segs = 5; let prev = p0.clone();
    for (let i = 1; i <= segs; i++) {
      const t = i / segs;
      const pt = p0.clone().lerp(p1, t);
      if (i < segs) { pt.x += (Math.random() - 0.5) * 0.9; pt.y += (Math.random() - 0.5) * 0.9; pt.z += (Math.random() - 0.5) * 0.9; }
      this.fx.tracer(prev, pt, i % 2 ? color : 0xffffff, 'chain');
      prev = pt;
    }
    this.fx.muzzle(p1, color, 0.8);
  }

  showStreak(streak, weaponName) {
    const refs = this.hud;
    refs.streak.querySelector('.streak-big').textContent = streakTitle(streak);
    refs.streak.querySelector('.streak-sub').textContent = `${streak} kill streak · ${weaponName}`;
    refs.streak.classList.remove('show');
    void refs.streak.offsetWidth;
    refs.streak.classList.add('show');
    this.streakTimer = 2.3;
    this.sfx.streak();
  }
  renderKillfeed() {
    this.hud.killfeed.innerHTML = this.killfeed.map((k) => `<div class="kf ${k.cls}">${k.html}</div>`).join('');
  }
  hudToast(text, dur = 2300) {
    const el = this.hud['hud-toast'];
    if (!el) return;
    el.textContent = text;
    el.classList.add('show');
    clearTimeout(this._hudToastT);
    this._hudToastT = setTimeout(() => el.classList.remove('show'), dur);
  }

  updateScoreboard() {
    const latest = this.latestSnap;
    if (!latest) return;
    const tdm = this.matchMode === 'tdm';
    const teamOf = (p) => {
      const info = this.roster.get(p.i);
      if (info && (info.team === 0 || info.team === 1)) return info.team;
      return p.tm === 0 || p.tm === 1 ? p.tm : 0;
    };
    const row = (p, rank) => {
      const info = this.roster.get(p.i);
      return `<tr class="${p.i === this.you ? 'me' : ''} ${p.alive ? '' : 'out'}">
        <td class="rk">${rank}</td>
        ${tdm ? `<td><span class="team-label t${teamOf(p)}">${TEAM_NAMES[teamOf(p)]}</span></td>` : ''}
        <td class="nm">${esc(info ? info.name : p.i)}${info && info.isBot ? ' <em>BOT</em>' : (p.i === this.you ? ' <em class="you-tag">YOU</em>' : '')}</td>
        <td class="wcol">${esc(getWeapon(p.w).name)}</td>
        <td>${p.k}</td><td>${p.d}</td><td>${p.k}/${this.targetKills}</td><td>×${p.st}</td>
      </tr>`;
    };
    const ts = latest.ts || [0, 0];
    let rows;
    if (tdm) {
      const group = (team) => {
        const list = latest.p.filter((p) => teamOf(p) === team).sort((a, b) => b.k - a.k || a.d - b.d);
        return `<tr class="sb-team-row"><td colspan="8"><span class="team-label t${team}">${TEAM_NAMES[team]} · ${ts[team]} TEAM KILLS</span></td></tr>` + list.map((p, i) => row(p, i + 1)).join('');
      };
      rows = group(0) + group(1);
    } else {
      rows = [...latest.p].sort((a, b) => b.k - a.k || a.d - b.d).map((p, i) => row(p, i + 1)).join('');
    }
    const head = tdm ? `team deathmatch · first team to ${this.targetKills}` : `first to ${this.targetKills}`;
    this.hud.scoreboard.innerHTML = `<div class="sb-card"><div class="sb-head"><span>${tdm ? 'TEAM STANDINGS' : 'FIELD STANDINGS'}</span><em>${esc(this.map.name)} · ${head}</em></div>
      <table><thead><tr><th>#</th>${tdm ? '<th>TEAM</th>' : ''}<th>CALLSIGN</th><th>WEAPON</th><th>KILLS</th><th>DEATHS</th><th>PROGRESS</th><th>STREAK</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="sb-foot">Hold TAB to view · release to close</div></div>`;
  }

  // ------------------------------------------------------------------ end states / modals
  reachedTarget(mine, data) {
    if (data.reason !== 'kills') return false;
    if (this.matchMode === 'tdm') {
      const scores = Array.isArray(data.teamScores) ? data.teamScores : null;
      const my = this.myTeam;
      if (scores && (my === 0 || my === 1)) return (scores[my] || 0) >= this.targetKills;
      return !!mine.winner;
    }
    return mine.kills >= this.targetKills;
  }
  finishOffline(ev) {
    if (this.resultsOpen || this._ending) return;
    this._ending = true;
    const mine = ev.results.find((r) => r.id === this.you) || { kills: 0, winner: false };
    const reached = this.reachedTarget(mine, ev);
    const reward = 25 + mine.kills * 8 + (mine.winner ? 160 : 0) + (reached ? 40 : 0);
    let coins = 0;
    try { coins = this.app.addOfflineCoins ? this.app.addOfflineCoins(reward, { kills: mine.kills, winner: !!mine.winner, reached }) : 0; } catch { coins = 0; }
    this.showResults({ results: ev.results, winnerId: ev.winnerId, winnerTeam: ev.winnerTeam, teamScores: ev.teamScores, reason: ev.reason, reward, coins, mode: 'offline' });
  }
  onEnd(data) {
    if (!this.active) return;
    const results = data.results || [];
    const mine = results.find((r) => r.id === this.you) || { kills: 0, winner: false };
    const reached = this.reachedTarget(mine, data);
    const reward = Number.isFinite(data.reward) && data.reward > 0 ? data.reward : 25 + mine.kills * 8 + (mine.winner ? 160 : 0) + (reached ? 40 : 0);
    let coins = data.coins;
    if (!Number.isFinite(coins)) {
      try { coins = this.app.addOfflineCoins ? this.app.addOfflineCoins(reward, { kills: mine.kills, winner: !!mine.winner, reached }) : 0; } catch { coins = 0; }
    }
    this.showResults({ results, winnerId: data.winnerId, winnerTeam: data.winnerTeam, teamScores: data.teamScores, reason: data.reason, reward, coins, mode: 'online' });
  }
  showResults(data) {
    if (this.resultsOpen) return;
    this.resultsOpen = true; this.modalOpen = true; this.offlinePaused = false;
    this.scoreboardOpen = false; this.hud.scoreboard.classList.remove('show');
    this.fire = false; this.adsInput = false; this.keys.clear();
    this.cdEl.classList.remove('show');
    this.hud.scope.classList.remove('active');
    this.hud.crosshair.classList.add('ch-hidden');
    this.hud.prompt.classList.remove('show');
    this.hud.death.classList.remove('show');
    for (const ent of this.tags) ent.tag.style.display = 'none';
    this.modalEl.innerHTML = resultsHtml({
      results: data.results || [], winnerId: data.winnerId, reason: data.reason, reward: data.reward || 0,
      coins: data.coins ?? 0, mode: data.mode || this.mode, isHost: this.isHost, targetKills: this.targetKills, mapId: this.mapId,
      matchMode: this.matchMode, winnerTeam: data.winnerTeam ?? null, teamScores: data.teamScores,
    });
    this.modalEl.classList.remove('hidden');
    if (document.pointerLockElement === this.canvas) { try { document.exitPointerLock(); } catch { /* ignore */ } }
    const again = this.modalEl.querySelector('#btn-again');
    const rematch = this.modalEl.querySelector('#btn-rematch');
    const menu = this.modalEl.querySelector('#btn-menu');
    if (again) again.addEventListener('click', () => { this.sfx.ui(); this.opts.onPlayAgain?.(); });
    if (rematch) rematch.addEventListener('click', () => { this.sfx.ui(); this.opts.onRematch?.(); });
    if (menu) menu.addEventListener('click', () => { this.sfx.ui(); this.opts.onLeave?.('results'); });
  }

  showBriefing() {
    if (!this.active) return;
    this.modalOpen = true;
    this.modalEl.innerHTML = briefingHtml({
      mapId: this.mapId, mode: this.mode, players: [...this.roster.values()], targetKills: this.targetKills,
      duration: this.duration, startsIn: this.latestSnap ? this.latestSnap.startsIn : (this.opts.startsIn ?? 4), roomName: this.roomName,
      matchMode: this.matchMode,
    });
    this.modalEl.classList.remove('hidden');
    const btn = this.modalEl.querySelector('#btn-deploy');
    if (btn) btn.addEventListener('click', () => {
      this.sfx.init();
      this.closeModal();
      this.requestLock();
      setTimeout(() => { if (this.active && !this.locked && !this.resultsOpen && !this.modalOpen) this.openPause('Click RESUME to capture your mouse.'); }, 650);
    });
  }
  closeModal() {
    this.modalOpen = false;
    this.modalEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
  }
  openPause(message) {
    if (this.resultsOpen || !this.active) return;
    this.modalOpen = true;
    this.fire = false; this.adsInput = false; this.altHeld = false; this.altTap = false; this.keys.clear();
    const text = message || (this.mode === 'offline' ? 'Field exercise frozen. Take a breath, soldier.' : 'Heads up: the match keeps running while this menu is open.');
    this.modalEl.innerHTML = `<div class="modal-card pause-card">
      <div class="eyebrow">${this.mode === 'offline' ? 'OFFLINE FIELD EXERCISE' : 'LIVE DEPLOYMENT'} · PAUSED</div>
      <h2>HOLD THAT THOUGHT</h2>
      <p class="modal-blurb">${esc(text)}</p>
      <div class="controls-grid">
        <span><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> move</span><span><kbd>Mouse</kbd> aim · <kbd>LMB</kbd> fire · <kbd>RMB</kbd> aim</span>
        <span><kbd>Space</kbd> jump · <kbd>Shift</kbd> sprint</span><span><kbd>R</kbd> reload · <kbd>E</kbd> swap weapon</span>
        <span><kbd>Q</kbd> or <kbd>MMB</kbd> alt-fire (each gun has its own trick)</span><span>Shoot the floor with rockets or grenades to jump.</span>
        <span><kbd>V</kbd> switch 1st / 3rd person view</span>
      </div>
      <div class="modal-actions"><button class="btn btn-primary" id="btn-resume">RESUME</button><button class="btn btn-ghost" id="btn-pause-view">VIEW: ${this.isFirstPerson() ? '1ST PERSON' : '3RD PERSON'}</button><button class="btn btn-ghost" id="btn-quit">LEAVE MATCH</button></div>
    </div>`;
    this.modalEl.classList.remove('hidden');
    const resume = this.modalEl.querySelector('#btn-resume');
    const quit = this.modalEl.querySelector('#btn-quit');
    const viewBtn = this.modalEl.querySelector('#btn-pause-view');
    if (viewBtn) viewBtn.addEventListener('click', () => this.toggleView());
    if (resume) resume.addEventListener('click', () => { this.sfx.init(); this.requestLock(); });
    if (quit) quit.addEventListener('click', () => { this.sfx.uiBack(); this.opts.onLeave?.('pause'); });
  }

  // ------------------------------------------------------------------ cleanup
  dispose() {
    if (!this.active) return;
    this.active = false;
    cancelAnimationFrame(this.raf);
    clearTimeout(this._hudToastT);
    document.removeEventListener('pointerlockchange', this._onLock);
    document.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('contextmenu', this._onContext);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('resize', this._onResize);
    this.canvas.removeEventListener('click', this._onCanvasClick);
    if (document.pointerLockElement === this.canvas) { try { document.exitPointerLock(); } catch { /* ignore */ } }
    try { this.fx.dispose(); } catch { /* ignore */ }
    this.scene.remove(this.arena.root);
    for (const ent of this.entities.values()) { this.scene.remove(ent.model.root); if (ent.tag) ent.tag.remove(); }
    this.entities.clear(); this.tags = [];
    this.hudEl.classList.add('hidden');
    this.hudEl.innerHTML = '';
    this.modalEl.classList.add('hidden');
    this.modalEl.innerHTML = '';
  }
}
