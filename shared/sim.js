// CAMP CHAOS — authoritative game simulation. Runs on the server for online rooms,
// and inside the browser for offline matches in the single-file build.
import { getMap, BOUNDS, MAP_COUNT } from './maps.js';
import { getWeapon, DEFAULT_WEAPON, RARITY } from './weapons.js';
import { normalizeEquipped, botLook } from './cosmetics.js';

export const PLAYER = {
  radius: 0.4, height: 1.8, eye: 1.58, step: 0.56,
  speed: 7.2, jump: 8.8, gravity: 26, maxHp: 100, respawn: 3.0,
};

const R = PLAYER.radius;
const H = PLAYER.height;
const EYE = PLAYER.eye;
const TICK_CAP = 0.05;

// Team deathmatch is always 4v4. Bots fill every open seat.
export const TDM_TEAM_SIZE = 4;
export const TEAM_NAMES = ['ALPHA', 'BRAVO'];

// Shoulder offset of the centre-screen aim point. It eases from hip to ADS so the eye never snaps.
export const AIM = { hipSide: 0.72, adsSide: 0.55, hipUp: 0.32, adsUp: 0.24, blend: 13, edge: 0.12, bodySide: 0.26 };
export function aimOffsets(adsT) {
  const m = clamp(adsT || 0, 0, 1);
  return { sh: AIM.hipSide + (AIM.adsSide - AIM.hipSide) * m, up: AIM.hipUp + (AIM.adsUp - AIM.hipUp) * m };
}
// World point the centre-screen ray runs through. Server shots and both client cameras use this.
// If the shoulder point sits inside cover right beside the player, it falls back towards the body.
export function aimOriginAt(map, x, y, z, yaw, pitch, adsT = 0) {
  const { sh, up } = aimOffsets(adsT);
  const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
  const y1 = up * cp, z1 = up * sp;
  const ox = x + sh * cy + z1 * sy, oy = y + EYE + y1, oz = z - sh * sy + z1 * cy;
  const e = AIM.edge;
  for (const b of map.boxes) {
    if (ox > b.minX - e && ox < b.maxX + e && oy > b.minY - 0.05 && oy < b.maxY + 0.05 && oz > b.minZ - e && oz < b.maxZ + e) {
      return [x + AIM.bodySide * cy, oy, z - AIM.bodySide * sy];
    }
  }
  return [ox, oy, oz];
}

const BOT_NAMES = [
  'Sgt. Snooze', 'Capt. Obvious', 'Major Munch', 'Lt. Leftfoot', 'Pvt. Pile', 'Cpl. Chaos',
  'Maj. Overshare', 'Sgt. Sidequest', 'Gen. Confusion', 'Lt. Loose Lips', 'Pvt. Parts', 'Cmdr. Naptime',
  'Sgt. Snacks', 'Maj. Misfire', 'Pvt. Doodle', 'Cpl. Clumsy', 'Sgt. Sarcasm', 'Lt. Late',
  'Maj. Mayhem', 'Pvt. Printerjam', 'Col. Condiment', 'Sgt. Shrug',
];

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function wrapAngle(a) {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
function defaultInput() {
  return { fwd: 0, side: 0, jump: false, fire: false, ads: false, reload: false, use: false, sprint: false, alt: false, yaw: 0, pitch: 0 };
}
function freshBotAI() {
  return {
    targetId: null, nextThink: 0, goal: null, hasGoal: false, goalUntil: 0,
    strafeDir: Math.random() < 0.5 ? 1 : -1, nextStrafe: 0,
    errYaw: 0, errPitch: 0, nextErr: 0,
    // Bots are deliberately mediocre: wide aim error, slow tracking, delayed reactions and short bursts.
    skill: 0.085 + Math.random() * 0.075, turn: 3.2 + Math.random() * 1.8,
    reactUntil: 0, holdFireUntil: 0, fireUntil: 0, sawTarget: false,
    lastX: 0, lastZ: 0, stuckCheckAt: 0, stuckCount: 0,
  };
}

// Slab ray test that also reports the exit distance. Returns [tEnter, tExit] or null.
export function rayBoxRange(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ) {
  let tmin = -Infinity, tmax = Infinity;
  const axes = [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < mn || o > mx) return null;
    } else {
      let t1 = (mn - o) / d, t2 = (mx - o) / d;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return [tmin, tmax];
}

// Slab ray test against an axis aligned box. Returns entry distance or null.
export function rayBox(ox, oy, oz, dx, dy, dz, minX, minY, minZ, maxX, maxY, maxZ, maxT = Infinity) {
  let tmin = 0, tmax = maxT;
  const axes = [[ox, dx, minX, maxX], [oy, dy, minY, maxY], [oz, dz, minZ, maxZ]];
  for (const [o, d, mn, mx] of axes) {
    if (Math.abs(d) < 1e-9) {
      if (o < mn || o > mx) return null;
    } else {
      let t1 = (mn - o) / d, t2 = (mx - o) / d;
      if (t1 > t2) { const s = t1; t1 = t2; t2 = s; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return null;
    }
  }
  return tmin;
}

export class GameSim {
  constructor(opts = {}) {
    this.mapId = clamp(Math.round(opts.mapId ?? 0), 0, MAP_COUNT - 1);
    this.map = getMap(this.mapId);
    this.mode = opts.mode === 'tdm' ? 'tdm' : 'ffa';
    this.teamSize = clamp(Math.round(opts.teamSize ?? TDM_TEAM_SIZE), 1, TDM_TEAM_SIZE);
    this.teamKills = [0, 0];
    this.winnerTeam = null;
    this.duration = opts.duration ?? 300;
    this.targetKills = opts.targetKills ?? 25;
    this.timeLeft = this.duration;
    this.startsIn = opts.startsIn ?? 3.2;
    this.now = 0;
    this.ended = false;
    this.endEmitted = false;
    this.endAt = null;
    this.endReason = null;
    this.winnerId = null;
    this.players = new Map();
    this.projectiles = [];
    this.nextProjId = 1;
    this.events = [];
    this.botSeed = Math.floor(Math.random() * 1000);
    this.nextBotNum = 0;
    this.pickups = this.map.pickups.map((p) => ({ ...p, active: true, respawnAt: 0 }));
    for (const p of opts.players || []) {
      this.addPlayer({ ...p, isBot: false });
    }
    if (this.mode === 'tdm') {
      for (let team = 0; team < 2; team++) {
        let seated = 0;
        for (const e of this.players.values()) if (e.team === team) seated++;
        for (let i = seated; i < this.teamSize; i++) this.addBot(team);
      }
    } else {
      const botCount = clamp(Math.round(opts.botCount ?? 0), 0, 12);
      for (let i = 0; i < botCount; i++) this.addBot();
    }
  }

  addPlayer(profile) {
    let id = String(profile.id);
    if (this.players.has(id)) id = `${id}_${Math.floor(Math.random() * 1000)}`;
    let team = null;
    if (this.mode === 'tdm') {
      if (profile.team === 0 || profile.team === 1) team = profile.team;
      else team = this.openTeam();
    }
    const e = {
      id,
      pid: profile.pid ?? null,
      name: String(profile.name || 'Recruit').slice(0, 20),
      isBot: !!profile.isBot,
      team,
      cos: normalizeEquipped(profile.cos),
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0,
      hp: PLAYER.maxHp, alive: true, kills: 0, deaths: 0, hsKills: 0, streak: 0, bestStreak: 0,
      weapon: DEFAULT_WEAPON, ammo: getWeapon(DEFAULT_WEAPON).mag, reserve: Infinity,
      reloadUntil: 0, nextFireAt: 0, burstLeft: 0, burstNextAt: 0, burstTight: false, revertAt: 0, useCooldown: 0,
      pendingReloadAt: 0, chamberUntil: 0, altReadyAt: 0, dashUntil: 0,
      magShots: 0, triggerHold: 0, wobble: 0, stillTime: 0, falconTarget: null, falconAt: -99,
      markedUntil: 0, markedBy: null,
      onGround: true, padCooldown: 0, padLock: null, slowUntil: 0, protectedUntil: 0, adsT: 0,
      respawnAt: 0, lastHitBy: null, lastHitAt: -99,
      input: defaultInput(),
      _prevFire: false, _prevReload: false, _prevUse: false, _prevAlt: false,
      bot: null,
    };
    if (e.isBot) e.bot = freshBotAI();
    this.players.set(e.id, e);
    this.spawnEntity(e, true);
    return e;
  }

  addBot(team = null) {
    const idx = this.nextBotNum++;
    const id = `bot_${idx + 1}`;
    const name = BOT_NAMES[(idx + this.botSeed) % BOT_NAMES.length];
    return this.addPlayer({ id, name, isBot: true, cos: botLook(idx + this.botSeed), team });
  }

  openTeam() {
    let n0 = 0, n1 = 0;
    for (const e of this.players.values()) { if (e.team === 0) n0++; else if (e.team === 1) n1++; }
    return n0 <= n1 ? 0 : 1;
  }

  isEnemy(a, b) {
    if (!a || !b || a.id === b.id) return false;
    if (this.mode !== 'tdm') return true;
    return a.team !== b.team;
  }

  removePlayer(id) {
    this.players.delete(id);
  }

  humanCount() {
    let n = 0;
    for (const p of this.players.values()) if (!p.isBot) n++;
    return n;
  }

  chooseSpawn(e) {
    const pts = this.map.spawnPoints;
    let best = pts[Math.floor(Math.random() * pts.length)];
    let bestScore = -1;
    for (const p of pts) {
      let nearestEnemy = 99, nearestMate = 99;
      for (const o of this.players.values()) {
        if (o === e || !o.alive) continue;
        const d = Math.hypot(o.x - p.x, o.z - p.z) + Math.abs(o.y - p.y) * 2;
        if (this.isEnemy(e, o)) { if (d < nearestEnemy) nearestEnemy = d; }
        else if (d < nearestMate) nearestMate = d;
      }
      // In TDM prefer a spawn that is far from enemies and near the squad.
      const score = this.mode === 'tdm'
        ? Math.min(nearestEnemy, 30) + Math.min(nearestMate, 22) * 0.12 + Math.random() * 4
        : Math.min(nearestEnemy, 30) + Math.random() * 4;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    return best;
  }

  spawnEntity(e, initial = false) {
    const sp = this.chooseSpawn(e);
    e.x = sp.x; e.y = sp.y; e.z = sp.z;
    // Always face the middle of the arena on spawn so nobody starts nose-first into a wall.
    const spawnYaw = (Math.abs(sp.x) + Math.abs(sp.z) > 1) ? Math.atan2(sp.x, sp.z) : (sp.yaw || 0);
    e.yaw = spawnYaw; e.pitch = 0;
    e.vx = e.vy = e.vz = 0;
    e.hp = PLAYER.maxHp; e.alive = true;
    e.weapon = DEFAULT_WEAPON; e.ammo = getWeapon(DEFAULT_WEAPON).mag; e.reserve = Infinity;
    e.reloadUntil = 0; e.nextFireAt = this.now + 0.35; e.burstLeft = 0; e.burstTight = false; e.revertAt = 0; e.useCooldown = 0;
    e.burstNextAt = 0; e.slowUntil = 0; e.padCooldown = 0; e.padLock = null;
    e.pendingReloadAt = 0; e.chamberUntil = 0; e.altReadyAt = 0; e.dashUntil = 0;
    e.magShots = 0; e.triggerHold = 0; e.wobble = 0; e.stillTime = 0; e.falconTarget = null; e.falconAt = -99;
    e.markedUntil = 0; e.markedBy = null;
    e.lastHitBy = null; e.lastHitAt = -99;
    e.onGround = true; e.streak = 0; e.adsT = 0;
    e.protectedUntil = this.now + (initial ? 0.8 : 1.6);
    e._prevFire = false; e._prevReload = false; e._prevUse = false; e._prevAlt = false;
    e.input.fire = false; e.input.jump = false; e.input.use = false; e.input.reload = false; e.input.alt = false;
    e.input.yaw = spawnYaw; e.input.pitch = 0;
    if (e.bot) {
      const ai = e.bot;
      ai.targetId = null; ai.hasGoal = false; ai.goal = null; ai.nextThink = this.now + Math.random() * 0.4;
      ai.errYaw = 0; ai.errPitch = 0; ai.nextErr = 0; ai.stuckCount = 0; ai.lastX = e.x; ai.lastZ = e.z;
      ai.reactUntil = 0; ai.holdFireUntil = 0; ai.fireUntil = 0; ai.sawTarget = false;
    }
  }

  setInput(id, data) {
    const e = this.players.get(id);
    if (!e || e.isBot || !data) return;
    const inp = e.input;
    const num = (v, d, lo, hi) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lo, hi) : d);
    inp.fwd = num(data.fwd, 0, -1, 1);
    inp.side = num(data.side, 0, -1, 1);
    inp.yaw = num(data.yaw, inp.yaw, -1000, 1000);
    inp.pitch = num(data.pitch, inp.pitch, -1.45, 1.45);
    inp.jump = !!data.jump;
    inp.fire = !!data.fire;
    inp.ads = !!data.ads;
    inp.reload = !!data.reload;
    inp.use = !!data.use;
    inp.sprint = !!data.sprint;
    inp.alt = !!data.alt;
  }

  drainEvents() {
    const ev = this.events;
    this.events = [];
    return ev;
  }

  snapshot() {
    const p = [];
    const now = this.now;
    for (const e of this.players.values()) {
      const sw = getWeapon(e.weapon);
      p.push({
        i: e.id, tm: e.team, x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2),
        vx: +e.vx.toFixed(2), vy: +e.vy.toFixed(2), vz: +e.vz.toFixed(2),
        yaw: +e.yaw.toFixed(3), pitch: +e.pitch.toFixed(3),
        hp: Math.round(e.hp), alive: e.alive ? 1 : 0,
        w: e.weapon, am: e.ammo, rs: e.reserve === Infinity ? -1 : e.reserve,
        rl: e.reloadUntil > 0 ? +Math.max(0, e.reloadUntil - now).toFixed(2) : 0,
        k: e.kills, d: e.deaths, st: e.streak, gr: e.onGround ? 1 : 0,
        sl: now < e.slowUntil ? 1 : 0,
        mk: e.markedUntil > now ? +(e.markedUntil - now).toFixed(1) : 0,
        rp: (sw.ramp && e.triggerHold >= sw.ramp.after) ? 1 : 0,
        sb: (sw.steady && e.stillTime >= sw.steady) ? 1 : 0,
        ch: e.chamberUntil > now ? +(e.chamberUntil - now).toFixed(2) : 0,
        ms: e.magShots, fb: e.falconTarget ? 1 : 0, wob: +(e.wobble || 0).toFixed(2),
      });
    }
    return {
      t: +now.toFixed(3),
      md: this.mode,
      ts: [this.teamKills[0], this.teamKills[1]],
      startsIn: +Math.max(0, this.startsIn).toFixed(2),
      tl: +Math.max(0, this.timeLeft).toFixed(2),
      p,
      pk: this.pickups.map((q) => (q.active ? 0 : +Math.max(0, q.respawnAt - now).toFixed(1))),
      done: this.ended,
    };
  }

  // ------------------------------------------------------------------ world queries
  rayWorld(ox, oy, oz, dx, dy, dz, maxDist) {
    let best = maxDist;
    for (const b of this.map.boxes) {
      const t = rayBox(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ, best);
      if (t !== null && t < best) best = t;
    }
    return best;
  }

  hasLOS(from, to) {
    let dx = to.x - from.x, dy = to.y - from.y, dz = to.z - from.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 0.05) return true;
    dx /= d; dy /= d; dz /= d;
    return this.rayWorld(from.x, from.y, from.z, dx, dy, dz, d) >= d - 0.15;
  }

  damageAt(w, dist) {
    let factor = 1;
    if (w.falloff) {
      const [start, minF] = w.falloff;
      if (dist > start) factor = clamp(1 - (1 - minF) * (dist - start) / Math.max(1, w.range - start), minF, 1);
    }
    return w.dmg * factor;
  }

  // ------------------------------------------------------------------ main step
  step(rawDt) {
    const dt = Math.min(TICK_CAP, Math.max(0.001, rawDt || 0.0333));
    if (this.ended) return;
    this.now += dt;

    if (this.startsIn > 0) {
      this.startsIn -= dt;
      if (this.startsIn > 0) return;
      this.startsIn = 0;
    }

    // Timer
    if (this.endAt === null) {
      this.timeLeft = Math.max(0, this.timeLeft - dt);
      if (this.timeLeft <= 0) this.finishByTime();
    }

    // Projectiles first, so kills land the same tick as other events.
    this.updateProjectiles(dt);

    // Pickup respawns
    for (const p of this.pickups) {
      if (!p.active && this.now >= p.respawnAt) {
        p.active = true;
        this.events.push({ type: 'pickupSpawn', idx: p.index, x: p.x, y: p.y, z: p.z, gun: p.gun });
      }
    }

    for (const e of this.players.values()) {
      if (e.isBot) this.updateBot(e, dt);
      this.stepEntity(e, dt);
    }

    if (this.endAt !== null && this.now >= this.endAt) this.emitEnd();
  }

  finishByTime() {
    if (this.endAt !== null) return;
    const list = this.results();
    this.winnerId = list.length ? list[0].id : null;
    if (this.mode === 'tdm') {
      const [a, b] = this.teamKills;
      this.winnerTeam = a === b ? null : (a > b ? 0 : 1);
      const top = this.winnerTeam === null ? null : list.find((r) => r.team === this.winnerTeam);
      this.winnerId = top ? top.id : null;
    }
    this.endReason = 'time';
    this.endAt = this.now + 1.5;
    this.events.push({ type: 'timeUp', winnerId: this.winnerId, winnerTeam: this.winnerTeam });
  }

  results() {
    return [...this.players.values()]
      .map((e) => ({ id: e.id, pid: e.pid, name: e.name, isBot: e.isBot, team: e.team, kills: e.kills, deaths: e.deaths, hsKills: e.hsKills, bestStreak: e.bestStreak }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || a.name.localeCompare(b.name));
  }

  emitEnd() {
    if (this.endEmitted) return;
    this.endEmitted = true;
    this.ended = true;
    const results = this.results();
    if (this.mode === 'tdm') {
      let winnerTeam = this.endReason === 'kills' ? this.winnerTeam : null;
      if (this.endReason !== 'kills') {
        const [a, b] = this.teamKills;
        winnerTeam = a === b ? null : (a > b ? 0 : 1);
      }
      const top = winnerTeam === null ? null : results.find((r) => r.team === winnerTeam);
      const winnerId = top ? top.id : null;
      this.winnerId = winnerId; this.winnerTeam = winnerTeam;
      const rows = results.map((r) => ({ ...r, winner: winnerTeam !== null && r.team === winnerTeam }));
      this.events.push({ type: 'end', results: rows, winnerId, winnerTeam, teamScores: [...this.teamKills], reason: this.endReason || 'time' });
      return;
    }
    let winnerId = this.winnerId;
    if (winnerId === null) winnerId = results.length ? results[0].id : null;
    else {
      // If the match ended on kills, keep that winner. If the clock ran out, use standings.
      if (this.endReason === 'time') winnerId = results.length ? results[0].id : null;
    }
    const top = results.map((r) => ({ ...r, winner: r.id === winnerId }));
    this.events.push({ type: 'end', results: top, winnerId, reason: this.endReason || 'time' });
  }

  stepEntity(e, dt) {
    const now = this.now;
    if (!e.alive) {
      if (now >= e.respawnAt) {
        this.spawnEntity(e, false);
        this.events.push({ type: 'respawn', id: e.id, x: e.x, y: e.y, z: e.z });
      }
      e._prevFire = !!e.input.fire; e._prevReload = !!e.input.reload; e._prevUse = !!e.input.use; e._prevAlt = !!e.input.alt;
      return;
    }

    if (e.padCooldown > 0) e.padCooldown = Math.max(0, e.padCooldown - dt);

    // Finish reload
    if (e.reloadUntil > 0 && now >= e.reloadUntil) {
      e.reloadUntil = 0;
      const w = getWeapon(e.weapon);
      const need = w.mag - e.ammo;
      if (need > 0 && e.reserve > 0) {
        const take = e.reserve === Infinity ? need : Math.min(need, e.reserve);
        e.ammo += take;
        if (e.reserve !== Infinity) e.reserve -= take;
        e.magShots = 0;
        e.triggerHold = 0; e.wobble = 0;
        this.events.push({ type: 'reloaded', id: e.id, am: e.ammo });
      }
    }

    // A chambered alt-shot (AM-9) starts its reload once the chamber is ready.
    if (e.pendingReloadAt > 0 && now >= e.pendingReloadAt) {
      e.pendingReloadAt = 0;
      if (e.reloadUntil <= 0) this.startReload(e);
    }

    // Out of ammo on a picked-up gun: fall back to the Junkr-40.
    if (e.revertAt > 0 && now >= e.revertAt) {
      e.revertAt = 0;
      if (e.weapon !== DEFAULT_WEAPON && e.ammo <= 0 && e.reserve <= 0) {
        e.weapon = DEFAULT_WEAPON;
        const w = getWeapon(DEFAULT_WEAPON);
        e.ammo = w.mag; e.reserve = Infinity; e.reloadUntil = 0; e.burstLeft = 0; e.burstTight = false; e.nextFireAt = now + 0.35;
        e.magShots = 0; e.triggerHold = 0; e.wobble = 0; e.falconTarget = null; e.chamberUntil = 0; e.altReadyAt = 0; e.pendingReloadAt = 0; e.stillTime = 0;
        this.events.push({ type: 'revert', id: e.id });
      }
    }

    // Aim comes straight from the input for humans; bots already wrote it.
    e.yaw = e.input.yaw;
    e.pitch = clamp(e.input.pitch, -1.45, 1.45);
    e.adsT = (e.adsT || 0) + ((e.input.ads ? 1 : 0) - (e.adsT || 0)) * Math.min(1, AIM.blend * dt);

    // Manual reload edge
    if (e.input.reload && !e._prevReload) this.startReload(e);

    const w = getWeapon(e.weapon);

    // ------------------------------------------------ movement
    const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
    const fwdX = -sy, fwdZ = -cy, rightX = cy, rightZ = -sy;
    let wx = fwdX * e.input.fwd + rightX * e.input.side;
    let wz = fwdZ * e.input.fwd + rightZ * e.input.side;
    const wl = Math.hypot(wx, wz);
    if (wl > 1) { wx /= wl; wz /= wl; }

    let maxSpeed = PLAYER.speed * w.move;
    if (e.input.ads) maxSpeed *= 0.68;
    if (e.input.sprint && e.input.fwd > 0.1 && !e.input.ads) maxSpeed *= 1.24;
    if (now < e.slowUntil) maxSpeed *= 0.68;
    if (e.input.fire) maxSpeed *= 0.93;

    if (e.onGround && e.input.jump && now >= e.dashUntil - 0.1) {
      e.vy = PLAYER.jump;
      e.onGround = false;
      e.y += 0.03;
    }

    if (e.onGround) {
      const a = Math.min(1, 11 * dt);
      e.vx += (wx * maxSpeed - e.vx) * a;
      e.vz += (wz * maxSpeed - e.vz) * a;
    } else {
      // Air control keeps rocket-jump momentum while allowing gentle steering.
      e.vx += wx * 15 * dt;
      e.vz += wz * 15 * dt;
      const hs = Math.hypot(e.vx, e.vz);
      const cap = Math.max(22, maxSpeed * 2.5);
      if (hs > cap) { e.vx *= cap / hs; e.vz *= cap / hs; }
    }

    // Horizontal movement + collision
    const stepH = e.onGround ? PLAYER.step : 0.06;
    e.x += e.vx * dt;
    for (const b of this.map.boxes) {
      if (b.maxY <= e.y + stepH || b.minY >= e.y + H) continue;
      if (e.x + R > b.minX && e.x - R < b.maxX && e.z + R > b.minZ && e.z - R < b.maxZ) {
        if (e.vx > 0) e.x = b.minX - R; else if (e.vx < 0) e.x = b.maxX + R;
        e.vx = 0;
      }
    }
    e.x = clamp(e.x, -BOUNDS + R, BOUNDS - R);
    e.z += e.vz * dt;
    for (const b of this.map.boxes) {
      if (b.maxY <= e.y + stepH || b.minY >= e.y + H) continue;
      if (e.x + R > b.minX && e.x - R < b.maxX && e.z + R > b.minZ && e.z - R < b.maxZ) {
        if (e.vz > 0) e.z = b.minZ - R; else if (e.vz < 0) e.z = b.maxZ + R;
        e.vz = 0;
      }
    }
    e.z = clamp(e.z, -BOUNDS + R, BOUNDS - R);

    // Vertical movement + collision
    if (e.onGround) {
      let support = (e.y - 0.62 <= 0) ? 0 : -Infinity;
      const rr = R * 0.72;
      for (const b of this.map.boxes) {
        if (b.maxY <= e.y + PLAYER.step + 0.001 && b.maxY >= e.y - 0.62 && b.maxY > support &&
          e.x + rr > b.minX && e.x - rr < b.maxX && e.z + rr > b.minZ && e.z - rr < b.maxZ) {
          support = b.maxY;
        }
      }
      if (support > -Infinity) {
        e.y = support; e.vy = 0;
      } else {
        e.onGround = false; // walked off an edge
      }
    }
    if (!e.onGround) {
      e.vy -= PLAYER.gravity * dt;
      const ny = e.y + e.vy * dt;
      const rr = R * 0.78;
      if (e.vy > 0) {
        let ceil = Infinity;
        for (const b of this.map.boxes) {
          if (e.y + H <= b.minY + 0.04 && ny + H > b.minY && b.minY < ceil &&
            e.x + rr > b.minX && e.x - rr < b.maxX && e.z + rr > b.minZ && e.z - rr < b.maxZ) {
            ceil = b.minY;
          }
        }
        if (ceil < Infinity) { e.y = ceil - H; e.vy = 0; } else e.y = ny;
      } else {
        let land = (ny <= 0) ? 0 : -Infinity;
        for (const b of this.map.boxes) {
          if (e.y >= b.maxY - 0.05 && ny <= b.maxY && b.maxY > land &&
            e.x + rr > b.minX && e.x - rr < b.maxX && e.z + rr > b.minZ && e.z - rr < b.maxZ) {
            land = b.maxY;
          }
        }
        if (land > -Infinity) { e.y = land; e.vy = 0; e.onGround = true; }
        else e.y = ny;
      }
      if (e.y < 0) { e.y = 0; e.vy = 0; e.onGround = true; }
    }

    // Jump pads (a pad unlocks once the player leaves its trigger area)
    if (e.padLock !== null) {
      const lp = this.map.jumpPads[e.padLock];
      if (lp && Math.hypot(e.x - lp.x, e.z - lp.z) > 2.1) e.padLock = null;
    }
    if (e.padCooldown <= 0 && e.vy <= 1.0) {
      for (const pad of this.map.jumpPads) {
        if (e.padLock === pad.id) continue;
        if (Math.abs(e.y - pad.y) < 0.95 && Math.hypot(e.x - pad.x, e.z - pad.z) < 1.5) {
          e.vx = pad.vx; e.vy = pad.vy; e.vz = pad.vz;
          e.y = Math.max(e.y, pad.y + 0.06);
          e.onGround = false; e.padCooldown = 0.55; e.padLock = pad.id;
          this.events.push({ type: 'pad', id: e.id, pad: pad.id, x: e.x, y: e.y, z: e.z });
          break;
        }
      }
    }

    // Pickups
    if (e.useCooldown > 0) e.useCooldown = Math.max(0, e.useCooldown - dt);
    if (e.useCooldown <= 0) {
      const wantUse = e.input.use && !e._prevUse;
      for (const p of this.pickups) {
        if (!p.active) continue;
        if (Math.hypot(e.x - p.x, e.z - p.z) > 1.55) continue;
        if (Math.abs(e.y - p.y) > 1.65) continue;
        if (e.weapon === p.gun) continue;
        const auto = e.weapon === DEFAULT_WEAPON;
        if (!auto && !wantUse) continue;
        const oldW = getWeapon(e.weapon);
        const nw = getWeapon(p.gun);
        e.weapon = p.gun;
        e.ammo = nw.mag; e.reserve = nw.reserve === -1 ? Infinity : nw.reserve;
        e.reloadUntil = 0; e.burstLeft = 0; e.burstTight = false; e.revertAt = 0;
        e.nextFireAt = now + (nw.swap ?? 0.3);
        e.useCooldown = oldW.swapOut ?? 0.45;
        e.magShots = 0; e.triggerHold = 0; e.wobble = 0; e.falconTarget = null; e.stillTime = 0;
        e.chamberUntil = 0; e.altReadyAt = 0; e.pendingReloadAt = 0;
        p.active = false; p.respawnAt = now + p.respawn;
        this.events.push({ type: 'pickup', id: e.id, w: p.gun, idx: p.index, x: p.x, y: p.y, z: p.z });
        break;
      }
    }

    // Per-weapon timers: MG-39 brace, UZ-9 trigger ramp, Junkr wobble
    if (e.onGround && Math.hypot(e.vx, e.vz) < 0.45) e.stillTime += dt; else e.stillTime = 0;
    if (e.input.fire && e.reloadUntil <= 0) e.triggerHold += dt; else e.triggerHold = 0;
    if (!e.input.fire) e.wobble = Math.max(0, e.wobble - dt * 2.4);

    // Weapon logic
    this.handleShooting(e, dt);

    e._prevFire = !!e.input.fire;
    e._prevReload = !!e.input.reload;
    e._prevUse = !!e.input.use;
    e._prevAlt = !!e.input.alt;
  }

  // ------------------------------------------------------------------ weapons
  startReload(e) {
    const w = getWeapon(e.weapon);
    if (e.reloadUntil > 0) return;
    if (e.ammo >= w.mag) return;
    if (e.reserve <= 0) return;
    e.reloadUntil = this.now + w.reload;
    e.burstLeft = 0; e.burstTight = false;
    e.revertAt = 0; e.pendingReloadAt = 0;
    e.triggerHold = 0; e.wobble = 0;
    this.events.push({ type: 'reload', id: e.id, w: e.weapon, dur: w.reload });
  }

  postShot(e, w) {
    if (e.ammo > 0) return;
    if (e.reserve > 0) {
      this.startReload(e);
    } else if (e.weapon !== DEFAULT_WEAPON) {
      e.revertAt = this.now + 0.45;
    }
  }

  // Degrees of random cone spread for the next shot, after weapon-specific rules.
  spreadDegrees(e, w, opts = {}) {
    const ads = !!e.input.ads;
    let deg = (ads ? w.adsSpread : w.spread) ?? 0;
    if (!ads) {
      const sprinting = e.input.sprint && e.input.fwd > 0.1;
      if (sprinting && !w.sprintSteady) deg *= 1.85;
    }
    // UZ-9 overdrive and Junkr-40 wobble worsen accuracy even while aiming down sights.
    if (w.wobble) deg *= 1 + clamp(e.wobble || 0, 0, 1.25) * 0.85;
    if (w.ramp && e.triggerHold >= w.ramp.after) deg *= w.ramp.spreadMul || 1.8;
    if (w.preciseShots && (e.magShots || 0) <= w.preciseShots) deg = 0; // M716: first 3 of the mag
    if (w.steady && (e.stillTime || 0) >= w.steady) deg = 0;             // MG-39: braced
    if (opts.tight) deg *= w.altSpread ?? 0.22;                          // M4A6 alt burst
    return Math.max(0, deg);
  }

  handleShooting(e, dt) {
    const now = this.now;
    const w = getWeapon(e.weapon);

    // Alt-fire (Q / middle mouse) is edge-triggered.
    if (e.input.alt && !e._prevAlt && w.alt && e.reloadUntil <= 0 && now >= (e.altReadyAt || 0) && e.burstLeft === 0) {
      this.tryAltFire(e, w);
    }

    // Burst queue (M4A6 alt-fire)
    if (e.burstLeft > 0) {
      if (e.reloadUntil > 0) {
        e.burstLeft = 0; e.burstTight = false;
      } else if (now >= e.burstNextAt) {
        if (e.ammo > 0) {
          this.fireOne(e, w, { tight: e.burstTight });
          e.burstLeft--;
          e.burstNextAt = now + (w.altRate || 0.055);
          if (e.ammo <= 0) { e.burstLeft = 0; e.burstTight = false; this.postShot(e, w); }
        } else { e.burstLeft = 0; e.burstTight = false; }
      }
    }

    if (e.reloadUntil > 0) return;
    if (!e.input.fire) return;

    const trigger = w.auto || !e._prevFire;
    if (!trigger || now < e.nextFireAt || e.burstLeft > 0) return;
    if (now - (e.lastShotAt || -99) < 0.02) return; // safety
    if (e.ammo <= 0) { this.startReload(e); return; }

    let rate = w.rate;
    if (w.ramp && e.triggerHold >= w.ramp.after) rate *= w.ramp.rateMul || 2;

    this.fireOne(e, w, {});
    e.nextFireAt += 1 / rate;
    if (e.nextFireAt < now - 0.06) e.nextFireAt = now + 1 / rate;
    if (e.chamberUntil > now) e.nextFireAt = Math.max(e.nextFireAt, e.chamberUntil);
    if (e.ammo <= 0) this.postShot(e, w);
  }

  tryAltFire(e, w) {
    const now = this.now;
    if (now < (e.altReadyAt || 0) || e.ammo < 0) return;
    const cost = w.altCost ?? 1;
    if (e.ammo < cost) return;
    const kind = w.alt;

    if (kind === 'dash') {
      e.ammo = Math.max(0, e.ammo - cost);
      e.altReadyAt = now + (w.altCooldown ?? 0.8);
      const sy = Math.sin(e.yaw), cy = Math.cos(e.yaw);
      let dx = -sy * e.input.fwd + cy * e.input.side;
      let dz = -cy * e.input.fwd - sy * e.input.side;
      if (Math.hypot(dx, dz) < 0.1) { dx = -sy; dz = -cy; }
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const power = w.dashPower || 18;
      e.vx = dx * power; e.vz = dz * power;
      e.vy = Math.max(e.vy, 2.4); e.onGround = false; e.dashUntil = now + 0.22;
      e.nextFireAt = Math.max(e.nextFireAt, now + 0.22);
      e.triggerHold = 0;
      if (e.ammo <= 0) this.postShot(e, w);
      this.events.push({ type: 'dash', id: e.id, x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2), dx: +dx.toFixed(2), dz: +dz.toFixed(2) });
      return;
    }

    if (kind === 'slam') {
      e.ammo = Math.max(0, e.ammo - cost);
      e.altReadyAt = now + (w.altCooldown ?? 0.8);
      e.lastShotAt = now;
      e.nextFireAt = Math.max(e.nextFireAt, now + 0.35);
      const range = w.slamRange || 3.2;
      const [ax, , az] = this.aimVector(e.yaw, 0);
      const hits = [];
      for (const o of this.players.values()) {
        if (!o.alive || !this.isEnemy(e, o)) continue;
        const dx = o.x - e.x, dz = o.z - e.z;
        const d = Math.hypot(dx, dz);
        if (d > range + 0.5) continue;
        if (Math.abs(o.y - e.y) > 2.2) continue;
        const dl = d || 1, nx = dx / dl, nz = dz / dl;
        if (d > 1.3 && (nx * ax + nz * az) < 0.1) continue; // must be in front unless hugging
        if (d > 0.9 && this.rayWorld(e.x, e.y + 1.0, e.z, nx, 0, nz, Math.max(0.1, d - 0.5)) < d - 0.55) continue; // wall in the way
        const fall = clamp(1 - d / (range + 0.5), w.slamMinFalloff ?? 0.35, 1);
        const res = this.applyDamage(o, (w.slamDamage || 60) * fall, e, w.id, false, 'explosion');
        const kn = (w.slamKnock || 18) * (0.55 + 0.45 * fall);
        o.vx = nx * kn; o.vz = nz * kn; o.vy = Math.max(o.vy, 5.6); o.onGround = false;
        o.padCooldown = Math.max(o.padCooldown, 0.2);
        if (res.dmg > 0) hits.push({ id: o.id, dmg: +res.dmg.toFixed(1), head: false, killed: res.killed });
      }
      // Shove the shooter back a little as recoil.
      e.vx -= ax * 3.2; e.vz -= az * 3.2;
      if (e.ammo <= 0) this.postShot(e, w);
      this.events.push({ type: 'slam', o: e.id, x: +e.x.toFixed(2), y: +e.y.toFixed(2), z: +e.z.toFixed(2), dx: +ax.toFixed(2), dz: +az.toFixed(2), r: range, w: w.id, hits });
      return;
    }

    if (kind === 'burst3') {
      e.altReadyAt = now + (w.altCooldown ?? 0.45);
      this.fireOne(e, w, { tight: true, alt: true });
      if (e.ammo > 0) {
        e.burstLeft = 2; e.burstTight = true; e.burstNextAt = now + (w.altRate || 0.055);
        e.nextFireAt = now + 0.42;
      } else {
        e.burstLeft = 0; e.burstTight = false; this.postShot(e, w);
      }
      return;
    }

    if (kind === 'doubleBarrel') {
      e.altReadyAt = now + (w.altCooldown ?? 0.5);
      this.fireOne(e, w, { pelletsMul: 2, knockback: w.altKnock || 16, alt: true, extraAmmo: cost - 1 });
      e.nextFireAt = now + 1 / w.rate + 0.12;
      if (e.ammo <= 0) this.postShot(e, w);
      return;
    }

    if (kind === 'split' || kind === 'seeker' || kind === 'curve') {
      e.altReadyAt = now + (w.altCooldown ?? 0.6);
      this.fireAltProjectile(e, w, kind, cost);
      return;
    }
  }

  pushProjectile(p) {
    this.projectiles.push(p);
    return { id: p.id, kind: p.kind, x: p.x, y: p.y, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, w: p.w, o: p.owner };
  }

  fireAltProjectile(e, w, kind, cost) {
    const now = this.now;
    const [ax, ay, az] = this.aimVector(e.yaw, e.pitch);
    const [box0, boy0, boz0] = this.aimOrigin(e);
    const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw);
    const mx = e.x + ax * 0.62 + cy * 0.24, my = e.y + 1.3 + ay * 0.5, mz = e.z + az * 0.62 - sy * 0.24;
    const spread = (this.spreadDegrees(e, w, {}) * Math.PI) / 180;

    if (kind === 'split') {
      const [ddx, ddy, ddz] = this.aimVector(e.yaw + (Math.random() - 0.5) * spread * 0.5, e.pitch + (Math.random() - 0.5) * spread * 0.4);
      const tx = box0 + ddx * 46, ty = boy0 + ddy * 46, tz = boz0 + ddz * 46;
      let vx = tx - mx, vy = ty - my, vz = tz - mz;
      const dl = Math.hypot(vx, vy, vz) || 1;
      const speed = w.speed || 34;
      vx = vx / dl * speed; vy = vy / dl * speed + 2.2; vz = vz / dl * speed;
      e.ammo = Math.max(0, e.ammo - cost);
      e.lastShotAt = now; e.magShots = (e.magShots || 0) + 1;
      e.nextFireAt = now + 1 / w.rate;
      if (e.ammo <= 0) this.postShot(e, w);
      const p = {
        id: this.nextProjId++, owner: e.id, w: w.id, kind: 'splitter', x: mx, y: my, z: mz, vx, vy, vz,
        born: now, fuse: now + (w.fuse || 2.2), radius: w.splashRadius, speed, splitAt: now + 0.38, bumps: 0,
      };
      const pj = this.pushProjectile(p);
      this.events.push({ type: 'shot', k: 'proj', o: e.id, w: w.id, from: [mx, my, mz], to: [], hits: [], wall: [], pj: [pj], alt: true });
      return;
    }

    if (kind === 'seeker') {
      // Lock the enemy closest to the aim line inside a forward cone with clear line of sight.
      const range = w.seekerRange || 80;
      let best = null, bestScore = Infinity;
      for (const o of this.players.values()) {
        if (!o.alive || !this.isEnemy(e, o)) continue;
        const dx = o.x - box0, dy = (o.y + 1.1) - boy0, dz = o.z - boz0;
        const d = Math.hypot(dx, dy, dz);
        if (d < 1.5 || d > range) continue;
        const dot = (dx * ax + dy * ay + dz * az) / d;
        const ang = Math.acos(clamp(dot, -1, 1));
        const cone = (w.seekerCone || 0.3) + (d < 12 ? 0.25 : 0);
        if (ang > cone) continue;
        if (!this.hasLOS({ x: box0, y: boy0, z: boz0 }, { x: o.x, y: o.y + 1.1, z: o.z })) continue;
        const score = ang + d * 0.0015;
        if (score < bestScore) { bestScore = score; best = o; }
      }
      if (!best) {
        e.altReadyAt = now + 0.25;
        this.events.push({ type: 'altFail', id: e.id, w: w.id, reason: 'no-lock' });
        return;
      }
      e.ammo = Math.max(0, e.ammo - cost);
      e.lastShotAt = now;
      e.nextFireAt = now + 1 / w.rate;
      if (e.ammo <= 0) this.postShot(e, w);
      const count = w.seekerCount || 2;
      const pjs = [];
      const speed = w.seekerSpeed || 34;
      for (let i = 0; i < count; i++) {
        const side = count > 1 ? (i - (count - 1) / 2) : 0;
        // Fan the launch points slightly sideways; homing pulls both seekers onto the locked target.
        const tx = best.x + cy * side * 0.9, ty = best.y + 1.1, tz = best.z - sy * side * 0.9;
        let vx = tx - mx, vy = ty - my, vz = tz - mz;
        const dl = Math.hypot(vx, vy, vz) || 1;
        const p = {
          id: this.nextProjId++, owner: e.id, w: w.id, kind: 'homing', targetId: best.id, homing: w.seekerHoming || 5,
          x: mx, y: my, z: mz, vx: vx / dl * speed, vy: vy / dl * speed, vz: vz / dl * speed,
          born: now, fuse: now + 5, radius: w.seekerRadius || 3.2, dmg: w.seekerDamage || 55, rad: w.seekerRadius || 3.2, speed,
        };
        pjs.push(this.pushProjectile(p));
      }
      this.events.push({ type: 'shot', k: 'proj', o: e.id, w: w.id, from: [mx, my, mz], to: [], hits: [], wall: [], pj: pjs, alt: true, lock: best.id });
      return;
    }

    if (kind === 'curve') {
      // Curving bullet: finds whoever is near the crosshair and bends into their head.
      const range = w.altRange || 160;
      let best = null, bestScore = Infinity;
      for (const o of this.players.values()) {
        if (!o.alive || !this.isEnemy(e, o)) continue;
        const dx = o.x - box0, dy = (o.y + 1.3) - boy0, dz = o.z - boz0;
        const d = Math.hypot(dx, dy, dz);
        if (d < 1.5 || d > range) continue;
        const dot = (dx * ax + dy * ay + dz * az) / d;
        const ang = Math.acos(clamp(dot, -1, 1));
        const cone = (w.altCone || 0.14) + (d < 10 ? 0.2 : 0);
        if (ang > cone) continue;
        if (!this.hasLOS({ x: box0, y: boy0, z: boz0 }, { x: o.x, y: o.y + 1.5, z: o.z })) continue;
        const score = ang + d * 0.001;
        if (score < bestScore) { bestScore = score; best = o; }
      }
      e.ammo = Math.max(0, e.ammo - cost);
      e.lastShotAt = now; e.magShots = (e.magShots || 0) + 1;
      const chamber = w.altChamber || 2.0;
      e.chamberUntil = now + chamber;
      e.nextFireAt = e.chamberUntil;
      e.burstLeft = 0; e.burstTight = false;
      if (e.ammo <= 0) {
        if (e.reserve > 0) e.pendingReloadAt = e.chamberUntil;
        else if (e.weapon !== DEFAULT_WEAPON) e.revertAt = e.chamberUntil + 0.4;
      }
      const speed = w.altSpeed || 95;
      let aimX = best ? best.x : box0 + ax * 60, aimY = best ? best.y + 1.58 : boy0 + ay * 60, aimZ = best ? best.z : boz0 + az * 60;
      // Start slightly off-axis so the curve is visible even at close range.
      if (best) { aimX += cy * 1.1; aimZ += -sy * 1.1; }
      let vx = aimX - mx, vy = aimY - my, vz = aimZ - mz;
      const dl = Math.hypot(vx, vy, vz) || 1;
      const p = {
        id: this.nextProjId++, owner: e.id, w: w.id, kind: 'curve', targetId: best ? best.id : null, homing: w.altHoming || 14,
        x: mx, y: my, z: mz, vx: vx / dl * speed, vy: vy / dl * speed, vz: vz / dl * speed, born: now, fuse: now + 3.2,
        dmg: best ? (w.altDamage || 140) : w.dmg, rad: 0, radius: 0, speed,
      };
      const pj = this.pushProjectile(p);
      this.events.push({ type: 'shot', k: 'proj', o: e.id, w: w.id, from: [mx, my, mz], to: [], hits: [], wall: [], pj: [pj], alt: true, lock: best ? best.id : null });
      return;
    }
  }

  aimVector(yaw, pitch) {
    const cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
    return [-sy * cp, sp, -cy * cp];
  }

  // The camera sits over the right shoulder, so the centre-screen ray runs through a point
  // offset from the head. Server aim and the client camera share the same helper.
  aimOrigin(e) {
    return aimOriginAt(this.map, e.x, e.y, e.z, e.yaw, e.pitch, e.adsT || 0);
  }

  fireOne(e, w, opts = {}) {
    const now = this.now;
    e.lastShotAt = now;
    e.ammo = Math.max(0, e.ammo - 1 - (opts.extraAmmo || 0));
    e.magShots = (e.magShots || 0) + 1;
    const [ax, ay, az] = this.aimVector(e.yaw, e.pitch);
    const [box0, boy0, boz0] = this.aimOrigin(e);
    const spread = (this.spreadDegrees(e, w, opts) * Math.PI) / 180;
    if (w.wobble) e.wobble = Math.min(1.25, (e.wobble || 0) + 0.3);

    if (w.kind === 'projectile') {
      const count = w.count || 1;
      const spawned = [];
      const cy = Math.cos(e.yaw), sy = Math.sin(e.yaw);
      // Launch from the gun, converging on the point under the crosshair 46 m away.
      const mx = e.x + ax * 0.62 + cy * 0.24, my = e.y + 1.3 + ay * 0.5, mz = e.z + az * 0.62 - sy * 0.24;
      for (let i = 0; i < count; i++) {
        let yawOff = (Math.random() * 2 - 1) * spread * 0.5;
        if (count > 1) yawOff += (i - (count - 1) / 2) * 0.13;
        const pitchOff = (Math.random() * 2 - 1) * spread * 0.45;
        const [ddx, ddy, ddz] = this.aimVector(e.yaw + yawOff, e.pitch + pitchOff);
        const tx = box0 + ddx * 46, ty = boy0 + ddy * 46, tz = boz0 + ddz * 46;
        const vx = tx - mx, vy = ty - my, vz = tz - mz;
        const dl = Math.hypot(vx, vy, vz) || 1;
        const p = {
          id: this.nextProjId++, owner: e.id, w: w.id, kind: w.projectile,
          x: mx, y: my, z: mz, vx: vx / dl * w.speed, vy: vy / dl * w.speed + (w.projectile === 'grenade' ? 2.2 : 0), vz: vz / dl * w.speed,
          born: now, fuse: now + (w.fuse || 4), radius: w.splashRadius, speed: w.speed, bumps: 0,
        };
        spawned.push(this.pushProjectile(p));
      }
      this.events.push({
        type: 'shot', k: 'proj', o: e.id, w: w.id, from: [mx, my, mz],
        to: [], hits: [], wall: [], pj: spawned,
      });
      return;
    }

    const ox = box0, oy = boy0, oz = boz0;

    // Cast one hitscan ray. Thin cover can be punched through when w.pierceThin is set.
    const castRay = (yaw, pitch) => {
      const [dx, dy, dz] = this.aimVector(yaw, pitch);
      let wallD = w.range, wallHit = false;
      if (w.pierceThin) {
        const hitsB = [];
        for (const b of this.map.boxes) {
          const rg = rayBoxRange(ox, oy, oz, dx, dy, dz, b.minX, b.minY, b.minZ, b.maxX, b.maxY, b.maxZ);
          if (!rg || rg[1] < 0) continue;
          const t0 = Math.max(0, rg[0]);
          if (t0 > w.range) continue;
          hitsB.push({ t0, t1: rg[1] });
        }
        hitsB.sort((p, q) => p.t0 - q.t0);
        let thinLeft = 2;
        for (const hb of hitsB) {
          if (hb.t0 >= wallD - 0.001) break;
          const thick = Math.max(0, Math.min(hb.t1, w.range) - hb.t0);
          if (thick <= w.pierceThin && thinLeft > 0) { thinLeft--; continue; }
          wallD = hb.t0; wallHit = true; break;
        }
      } else {
        wallD = Math.min(w.range, this.rayWorld(ox, oy, oz, dx, dy, dz, w.range));
        wallHit = wallD < w.range - 0.001;
      }
      const limit = Math.min(w.range, wallD);
      const candidates = [];
      for (const o of this.players.values()) {
        if (!o.alive || !this.isEnemy(e, o)) continue;
        const tdx = o.x - ox, tdy = o.y + 0.9 - oy, tdz = o.z - oz;
        const along = tdx * dx + tdy * dy + tdz * dz;
        if (along < -1 || along > w.range + 1.5) continue;
        const hw = R * 1.12;
        const th = rayBox(ox, oy, oz, dx, dy, dz, o.x - hw, o.y, o.z - hw, o.x + hw, o.y + H + 0.02, o.z + hw, limit + 0.01);
        if (th !== null && th <= limit + 0.01) {
          const hitY = oy + dy * th;
          candidates.push({ o, t: th, y: hitY, head: hitY > o.y + 1.42 });
        }
      }
      candidates.sort((p, q) => p.t - q.t);
      return { dx, dy, dz, wallD, wallHit, candidates };
    };

    const endpoints = [];
    const wallFlags = [];
    const hits = [];
    const nearMisses = [];
    const nearSet = new Set();
    const pellets = (w.pellets || 1) * (opts.pelletsMul || 1);

    for (let p = 0; p < pellets; p++) {
      // Uniform-ish cone spread
      const sr = spread * (pellets > 1 ? 1 : 0.55);
      const yawOff = (Math.random() - 0.5) * 2 * sr + (Math.random() - 0.5) * sr * 0.4;
      const pitchOff = (Math.random() - 0.5) * 2 * sr + (Math.random() - 0.5) * sr * 0.4;
      const r = castRay(e.yaw + yawOff, e.pitch + pitchOff);
      const endDist = Math.min(r.wallD, w.range);
      const ex = ox + r.dx * endDist, ey = oy + r.dy * endDist, ez = oz + r.dz * endDist;

      const target = r.candidates[0];
      if (target) {
        const hx = ox + r.dx * target.t, hy = oy + r.dy * target.t, hz = oz + r.dz * target.t;
        endpoints.push([hx, hy, hz]); wallFlags.push(false);
        let dmg = this.damageAt(w, target.t) * (target.head ? w.hs : 1);
        let falconBonus = false;
        if (w.falcon) {
          if (e.falconTarget === target.o.id && now - e.falconAt <= w.falcon) {
            dmg *= (w.falconMul || 1.5); falconBonus = true; e.falconTarget = null;
          } else {
            e.falconTarget = target.o.id; e.falconAt = now;
          }
        }
        const res = this.applyDamage(target.o, dmg, e, w.id, target.head, 'bullet');
        if (res.dmg > 0) {
          const he = { id: target.o.id, dmg: +res.dmg.toFixed(1), head: target.head, killed: res.killed };
          if (falconBonus) he.bonus = true;
          if (w.mark) { target.o.markedUntil = now + w.mark; target.o.markedBy = e.id; he.mark = true; }
          if (opts.knockback && target.o.alive) {
            const hl = Math.hypot(r.dx, r.dz) || 1;
            target.o.vx += (r.dx / hl) * opts.knockback;
            target.o.vz += (r.dz / hl) * opts.knockback;
            target.o.vy = Math.max(target.o.vy, 5.2);
            target.o.onGround = false; target.o.padCooldown = Math.max(target.o.padCooldown, 0.2);
            he.knock = true;
          }
          hits.push(he);
        }
      } else {
        endpoints.push([ex, ey, ez]);
        wallFlags.push(r.wallHit && r.wallD < w.range - 0.01);
      }

      // Near-miss suppression (M60E6): rounds that whip close without hitting slow the target.
      if (w.nearMissSlow) {
        const maxL = Math.min(w.range, r.wallD);
        for (const o of this.players.values()) {
          if (!o.alive || !this.isEnemy(e, o)) continue;
          if (target && target.o === o && target.t < maxL) continue;
          const t = clamp((o.x - ox) * r.dx + (o.y + 0.9 - oy) * r.dy + (o.z - oz) * r.dz, 0, maxL);
          if (t < 0.6 || t > maxL - 0.25) continue;
          const px = ox + r.dx * t, py = oy + r.dy * t, pz = oz + r.dz * t;
          const lx = Math.max(0, Math.abs(px - o.x) - 0.45);
          const lz = Math.max(0, Math.abs(pz - o.z) - 0.45);
          const ly = py < o.y ? o.y - py : (py > o.y + H ? py - (o.y + H) : 0);
          const d = Math.hypot(lx, ly, lz);
          if (d > 0.02 && d <= w.nearMissSlow.width) {
            o.slowUntil = Math.max(o.slowUntil, now + w.nearMissSlow.dur);
            if (!nearSet.has(o.id)) {
              nearSet.add(o.id);
              nearMisses.push({ id: o.id, x: +px.toFixed(2), y: +py.toFixed(2), z: +pz.toFixed(2) });
            }
          }
        }
      }
    }

    const ev = { type: 'shot', k: 'hitscan', o: e.id, w: w.id, from: [ox, oy, oz], to: endpoints, hits, wall: wallFlags };
    if (opts.alt) ev.alt = true;
    if (nearMisses.length) ev.nearMiss = nearMisses;
    this.events.push(ev);
  }

  // ------------------------------------------------------------------ damage / kills
  applyDamage(target, amount, attacker, wname, head, source) {
    if (!target || !target.alive || amount <= 0) return { dmg: 0, killed: false };
    if (attacker && attacker.id !== target.id && !this.isEnemy(attacker, target)) return { dmg: 0, killed: false };
    if (this.now < target.protectedUntil) return { dmg: 0, killed: false };
    const dealt = Math.min(target.hp, amount);
    target.hp -= amount;
    if (attacker && attacker.id !== target.id) target.lastHitBy = attacker.id;
    target.lastHitAt = this.now;
    if (target.hp <= 0) {
      target.hp = 0;
      this.killEntity(target, attacker, wname, head, source);
      return { dmg: dealt, killed: true };
    }
    return { dmg: dealt, killed: false };
  }

  killEntity(victim, killer, wname, head, source) {
    victim.alive = false;
    victim.deaths++;
    victim.respawnAt = this.now + PLAYER.respawn;
    victim.hp = 0;
    victim.streak = 0;
    victim.reloadUntil = 0; victim.burstLeft = 0; victim.burstTight = false; victim.revertAt = 0; victim.slowUntil = 0;
    victim.markedUntil = 0; victim.markedBy = null; victim.chamberUntil = 0; victim.pendingReloadAt = 0;
    victim.vx *= 0.5; victim.vz *= 0.5;
    let credited = null;
    if (killer && killer.id !== victim.id) {
      credited = killer;
      killer.kills++;
      killer.streak++;
      if (killer.streak > killer.bestStreak) killer.bestStreak = killer.streak;
      if (head) killer.hsKills++;
      // M1A3 Trapper: kills refill 25% of the magazine.
      const kw = getWeapon(wname);
      if (kw.killRefill && killer.alive && killer.weapon === wname) {
        const add = Math.ceil(kw.mag * kw.killRefill);
        const before = killer.ammo;
        killer.reloadUntil = 0; killer.pendingReloadAt = 0;
        killer.ammo = Math.min(kw.mag, killer.ammo + add);
        if (killer.ammo > before) this.events.push({ type: 'refill', id: killer.id, am: killer.ammo, add: killer.ammo - before });
      }
      if (this.mode === 'tdm') {
        this.teamKills[killer.team]++;
        if (this.endAt === null && this.teamKills[killer.team] >= this.targetKills) {
          this.endReason = 'kills'; this.winnerTeam = killer.team; this.winnerId = killer.id; this.endAt = this.now + 2.0;
        }
      } else if (this.endAt === null && killer.kills >= this.targetKills) {
        this.endReason = 'kills';
        this.winnerId = killer.id;
        this.endAt = this.now + 2.0;
      }
    }
    this.events.push({
      type: 'kill', killer: killer ? killer.id : null, victim: victim.id, w: wname || 'mystery',
      head: !!head, self: killer && killer.id === victim.id, source: source || 'bullet',
      streak: credited ? credited.streak : 0, kk: credited ? credited.kills : 0,
      x: +victim.x.toFixed(2), y: +victim.y.toFixed(2), z: +victim.z.toFixed(2),
    });
  }

  // ------------------------------------------------------------------ projectiles
  updateProjectiles(dt) {
    const now = this.now;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      const w = getWeapon(p.w);
      const grav = w.gravity || 0;

      // Splitter shell (MGL-6 alt): bursts into mini grenades mid-flight.
      if (p.kind === 'splitter' && now >= p.splitAt) {
        const count = w.splitCount || 3;
        const speed = Math.hypot(p.vx, p.vy, p.vz) || p.speed || 30;
        const baseA = Math.atan2(p.vx, p.vz);
        const pjs = [];
        for (let c = 0; c < count; c++) {
          const off = (c - (count - 1) / 2) * 0.42 + (Math.random() - 0.5) * 0.1;
          const sp = speed * (0.78 + Math.random() * 0.1);
          const a = baseA + off;
          const child = {
            id: this.nextProjId++, owner: p.owner, w: p.w, kind: 'grenade', child: true,
            x: p.x + Math.sin(a) * 0.1, y: p.y + 0.05, z: p.z + Math.cos(a) * 0.1,
            vx: Math.sin(a) * sp, vy: p.vy * 0.55 + 1.6 + (Math.random() - 0.5) * 2.0, vz: Math.cos(a) * sp,
            born: now, fuse: now + 1.5, radius: w.splitRadius || 3, dmg: w.splitDamage || 45, rad: w.splitRadius || 3,
            speed: sp, bumps: 0,
          };
          pjs.push(this.pushProjectile(child));
        }
        this.projectiles.splice(i, 1);
        this.events.push({ type: 'projEnd', id: p.id });
        this.events.push({ type: 'split', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), o: p.owner, w: p.w, pj: pjs });
        continue;
      }

      // Homing seekers and curving bullets steer toward their target.
      if (p.kind === 'homing' || p.kind === 'curve') {
        let tgt = p.targetId ? this.players.get(p.targetId) : null;
        if (!tgt || !tgt.alive) {
          tgt = null; let bd = p.kind === 'curve' ? 30 : 42;
          for (const o of this.players.values()) {
            if (!o.alive || !this.isEnemy(this.players.get(p.owner), o)) continue;
            const d = Math.hypot(o.x - p.x, o.y + 1 - p.y, o.z - p.z);
            if (d < bd) { bd = d; tgt = o; p.targetId = o.id; }
          }
        }
        if (tgt) {
          const speed = Math.hypot(p.vx, p.vy, p.vz) || p.speed || 30;
          const ty = tgt.y + (p.kind === 'curve' ? 1.56 : 1.1);
          let dx = tgt.x - p.x, dy = ty - p.y, dz = tgt.z - p.z;
          const dl = Math.hypot(dx, dy, dz) || 1;
          dx /= dl; dy /= dl; dz /= dl;
          const rate = p.kind === 'curve' ? (p.homing || 14) : (p.homing || w.homing || 3.4);
          const k = Math.min(1, rate * dt);
          p.vx += (dx * speed - p.vx) * k; p.vy += (dy * speed - p.vy) * k; p.vz += (dz * speed - p.vz) * k;
          const ns = Math.hypot(p.vx, p.vy, p.vz) || 1;
          p.vx = p.vx / ns * speed; p.vy = p.vy / ns * speed; p.vz = p.vz / ns * speed;
        }
      }

      const bouncy = p.kind === 'grenade' || p.kind === 'nuke';
      const isCurve = p.kind === 'curve';
      let killedProj = false;
      const sub = 2;
      for (let s = 0; s < sub && !killedProj; s++) {
        const h = dt / sub;
        const prevX = p.x, prevY = p.y, prevZ = p.z;
        p.vy -= grav * h;
        p.x += p.vx * h; p.y += p.vy * h; p.z += p.vz * h;

        // Out of bounds: perimeter wall
        let side = null;
        if (p.x < -BOUNDS + 0.1) { p.x = -BOUNDS + 0.1; side = 'x-'; }
        else if (p.x > BOUNDS - 0.1) { p.x = BOUNDS - 0.1; side = 'x+'; }
        else if (p.z < -BOUNDS + 0.1) { p.z = -BOUNDS + 0.1; side = 'z-'; }
        else if (p.z > BOUNDS - 0.1) { p.z = BOUNDS - 0.1; side = 'z+'; }

        // Ground
        let hit = null;
        if (p.y <= 0.09 && p.vy <= 0) { p.y = 0.09; hit = { axis: 'y' }; }

        // Blocks
        if (!hit) {
          for (const b of this.map.boxes) {
            if (p.x > b.minX - 0.08 && p.x < b.maxX + 0.08 && p.y > b.minY - 0.08 && p.y < b.maxY + 0.08 && p.z > b.minZ - 0.08 && p.z < b.maxZ + 0.08) {
              hit = { axis: 'box', b };
              break;
            }
          }
        }

        // Entities (not the owner). Swept test along this substep so fast rounds cannot tunnel.
        if (!hit) {
          for (const e of this.players.values()) {
            if (!e.alive || e.id === p.owner) continue;
            if (!this.isEnemy(this.players.get(p.owner), e)) continue;
            const pad = isCurve ? 0.85 : 0.72;
            const dxs = p.x - prevX, dzs = p.z - prevZ;
            const l2 = dxs * dxs + dzs * dzs;
            const tt = l2 > 1e-9 ? clamp(((e.x - prevX) * dxs + (e.z - prevZ) * dzs) / l2, 0, 1) : 0;
            const cx = prevX + dxs * tt, cz = prevZ + dzs * tt, cy = prevY + (p.y - prevY) * tt;
            if (Math.hypot(cx - e.x, cz - e.z) < pad && cy > e.y - 0.25 && cy < e.y + H + 0.3) {
              if (isCurve) {
                const head = p.targetId === e.id || p.y > e.y + 1.25;
                const res = this.applyDamage(e, p.dmg || w.dmg, this.players.get(p.owner) || null, p.w, head, 'bullet');
                this.events.push({
                  type: 'projHit', o: p.owner, w: p.w, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2),
                  hits: res.dmg > 0 ? [{ id: e.id, dmg: +res.dmg.toFixed(1), head, killed: res.killed }] : [], head,
                });
                this.events.push({ type: 'projEnd', id: p.id });
              } else {
                this.explode(p, w);
                this.events.push({ type: 'projEnd', id: p.id });
              }
              killedProj = true;
              break;
            }
          }
        }

        if (killedProj) break;

        if (hit || side) {
          if (isCurve) {
            this.events.push({ type: 'projFizzle', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
            this.events.push({ type: 'projEnd', id: p.id });
            killedProj = true;
            break;
          }
          if (bouncy) {
            const bounce = w.bounce ?? 0.35;
            const maxB = p.child ? 2 : w.maxBounces;
            const prevBumps = p.bumps || 0;
            let impact = 0;
            if (side === 'x+') { impact = Math.abs(p.vx); p.vx = -Math.abs(p.vx) * bounce; p.vz *= 0.8; }
            else if (side === 'x-') { impact = Math.abs(p.vx); p.vx = Math.abs(p.vx) * bounce; p.vz *= 0.8; }
            else if (side === 'z+') { impact = Math.abs(p.vz); p.vz = -Math.abs(p.vz) * bounce; p.vx *= 0.8; }
            else if (side === 'z-') { impact = Math.abs(p.vz); p.vz = Math.abs(p.vz) * bounce; p.vx *= 0.8; }
            if (hit && hit.axis === 'y') {
              impact = Math.abs(p.vy);
              p.vy = Math.abs(p.vy) * bounce;
              p.vx *= 0.7; p.vz *= 0.7;
              if (Math.abs(p.vy) < 1.2) { p.vy = 0; if (Math.hypot(p.vx, p.vz) < 1.2) { p.vx = 0; p.vz = 0; } }
            } else if (hit && hit.axis === 'box') {
              const b = hit.b;
              const penX = Math.min(Math.abs(prevX - b.minX), Math.abs(prevX - b.maxX));
              const penZ = Math.min(Math.abs(prevZ - b.minZ), Math.abs(prevZ - b.maxZ));
              const penTop = Math.abs(prevY - b.maxY);
              if (penTop <= penX && penTop <= penZ) {
                impact = Math.abs(p.vy);
                p.y = b.maxY + 0.09; p.vy = Math.abs(p.vy) * bounce; p.vx *= 0.7; p.vz *= 0.7;
              } else if (penX <= penZ) {
                if (prevX <= b.minX) { impact = Math.abs(p.vx); p.x = b.minX - 0.09; p.vx = -Math.abs(p.vx) * bounce; }
                else { impact = Math.abs(p.vx); p.x = b.maxX + 0.09; p.vx = Math.abs(p.vx) * bounce; }
                p.vz *= 0.8;
              } else {
                if (prevZ <= b.minZ) { impact = Math.abs(p.vz); p.z = b.minZ - 0.09; p.vz = -Math.abs(p.vz) * bounce; }
                else { impact = Math.abs(p.vz); p.z = b.maxZ + 0.09; p.vz = Math.abs(p.vz) * bounce; }
                p.vx *= 0.8;
              }
            }
            if (impact >= 1.3) {
              if (maxB !== undefined && prevBumps >= maxB) {
                // Bounce limit reached: burst on this contact.
                this.explode({ ...p, y: Math.max(0.08, p.y) }, w);
                this.events.push({ type: 'projEnd', id: p.id });
                killedProj = true;
                break;
              }
              p.bumps = prevBumps + 1;
              this.events.push({ type: 'bounce', id: p.id, n: p.bumps, x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
            }
          } else {
            this.explode({ ...p, y: Math.max(0.08, p.y) }, w);
            this.events.push({ type: 'projEnd', id: p.id });
            killedProj = true;
            break;
          }
        }

        if (now >= p.fuse || now - p.born > 9) {
          if (isCurve) {
            this.events.push({ type: 'projFizzle', x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2) });
            this.events.push({ type: 'projEnd', id: p.id });
          } else {
            this.explode({ ...p, y: Math.max(0.08, p.y) }, w);
            this.events.push({ type: 'projEnd', id: p.id });
          }
          killedProj = true;
          break;
        }
      }
      if (killedProj) this.projectiles.splice(i, 1);
    }
  }

  explode(p, w) {
    const now = this.now;
    const radius = p.rad || w.splashRadius || 4;
    const base = p.dmg || w.splashDamage || 50;
    const selfK = w.selfKnock || 10;
    const owner = this.players.get(p.owner) || null;
    const hits = [];
    const x = p.x, y = p.y, z = p.z;

    for (const e of this.players.values()) {
      if (!e.alive) continue;
      const dx = e.x - x, dy = (e.y + 0.95) - y, dz = e.z - z;
      const d = Math.hypot(dx, dy, dz);
      if (d > radius + 1.0) continue;
      const fall = clamp(1 - Math.max(0, d - 0.5) / Math.max(0.1, radius - 0.5), 0, 1);
      const isSelf = e.id === p.owner;
      if (!isSelf && !this.isEnemy(owner, e)) continue;
      const nd = Math.max(d, 0.45);
      let nx = dx / nd, ny = dy / nd, nz = dz / nd;
      if (d < 0.55) ny = 1;
      // Knockback first (rocket jumping!)
      const kn = selfK * (0.34 + 0.66 * fall) * (isSelf ? 1.0 : 0.86);
      e.vx += nx * kn;
      e.vz += nz * kn;
      e.vy += Math.max(0, ny) * kn * 0.58 + kn * 0.62 + (isSelf ? 1.8 : 0);
      const hs = Math.hypot(e.vx, e.vz);
      if (hs > 38) { e.vx *= 38 / hs; e.vz *= 38 / hs; }
      if (e.vy > 32) e.vy = 32;
      e.onGround = false;
      e.padCooldown = Math.max(e.padCooldown, 0.18);

      if (d <= radius + 0.35) {
        let dmg = base * (0.2 + 0.8 * Math.pow(fall, 1.15));
        if (isSelf) dmg *= (w.selfDamage ?? 0.16);
        if (dmg > 0.2) {
          const res = this.applyDamage(e, dmg, owner, p.w, false, 'explosion');
          if (!isSelf && res.dmg > 0) hits.push({ id: e.id, dmg: +res.dmg.toFixed(1), head: false, killed: res.killed });
        }
      }
    }
    this.events.push({ type: 'explode', w: p.w, x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), r: radius, o: p.owner, hits });
  }

  // ------------------------------------------------------------------ bots
  updateBot(b, dt) {
    const ai = b.bot;
    const now = this.now;
    const inp = b.input;
    inp.fwd = 0; inp.side = 0; inp.jump = false; inp.fire = false; inp.ads = false; inp.reload = false; inp.use = false; inp.sprint = false; inp.alt = false;

    if (now >= ai.nextThink) {
      ai.nextThink = now + 0.28 + Math.random() * 0.32;
      let best = null, bestScore = 1e9;
      const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
      for (const o of this.players.values()) {
        if (!o.alive || !this.isEnemy(b, o)) continue;
        const dx = o.x - b.x, dz = o.z - b.z;
        const d = Math.hypot(dx, dz) + Math.abs(o.y - b.y) * 0.5;
        if (d > 52) continue;
        // Bots only notice targets in front of them unless the target is very close or shot them in the last 3 seconds.
        const justShotMe = o.id === b.lastHitBy && now - (b.lastHitAt || -99) < 3;
        if (d > 6 && !justShotMe) {
          const facing = (dx * fx + dz * fz) / (Math.hypot(dx, dz) || 1);
          if (facing < 0.0) continue; // bots do not see targets behind their back
        }
        if (!this.hasLOS({ x: b.x, y: b.y + EYE, z: b.z }, { x: o.x, y: o.y + 1.15, z: o.z })) continue;
        let score = d - (o.hp < 45 ? 7 : 0) + (o.isBot ? 1.5 : 0) - (ai.targetId === o.id ? 6 : 0);
        if (justShotMe) score -= 5;
        if (o.markedUntil > now) score -= 3;
        if (score < bestScore) { bestScore = score; best = o; }
      }
      const newId = best ? best.id : null;
      if (newId !== ai.targetId) {
        // Reaction delay before a bot starts shooting at a newly spotted target.
        if (newId) ai.reactUntil = now + 0.3 + Math.random() * 0.45;
        ai.fireUntil = 0; ai.holdFireUntil = 0;
      }
      ai.targetId = newId;
      if (best && now >= ai.nextErr) {
        ai.errYaw = (Math.random() * 2 - 1) * ai.skill;
        ai.errPitch = (Math.random() * 2 - 1) * ai.skill * 0.6;
        ai.nextErr = now + 0.5 + Math.random() * 0.6;
      }
    }

    const target = ai.targetId ? this.players.get(ai.targetId) : null;
    const visible = !!(target && target.alive && this.hasLOS({ x: b.x, y: b.y + EYE, z: b.z }, { x: target.x, y: target.y + 1.15, z: target.z }));
    // Reacquiring a target after losing sight also triggers the reaction delay.
    if (visible && !ai.sawTarget) {
      ai.reactUntil = now + 0.3 + Math.random() * 0.45;
      ai.fireUntil = 0; ai.holdFireUntil = 0;
    }
    ai.sawTarget = visible;

    if (target && target.alive && visible) {
      const w = getWeapon(b.weapon);
      const dx = target.x - b.x, dz = target.z - b.z;
      const hd = Math.hypot(dx, dz);
      const vy = (target.y + 1.18) - (b.y + EYE);
      const wantYaw = Math.atan2(-dx, -dz) + ai.errYaw;
      const wantPitch = Math.atan2(vy, hd) + ai.errPitch;
      const dyaw = wrapAngle(wantYaw - b.yaw);
      b.yaw += clamp(dyaw, -ai.turn * dt, ai.turn * dt);
      b.pitch = clamp(b.pitch + clamp(wantPitch - b.pitch, -ai.turn * 0.72 * dt, ai.turn * 0.72 * dt), -1.4, 1.4);
      inp.yaw = b.yaw; inp.pitch = b.pitch;

      let prefMin = 6, prefMax = 21;
      if (w.kind === 'projectile') { prefMin = 10; prefMax = 24; }
      if (w.pellets > 1) { prefMin = 3; prefMax = 9; }
      if (w.scope) { prefMin = 16; prefMax = 42; }
      if (w.falcon || w.mark) { prefMin = 11; prefMax = 34; }
      if (w.ramp || w.alt === 'dash') { prefMin = 5; prefMax = 16; }
      if (now >= ai.nextStrafe) { ai.strafeDir = Math.random() < 0.5 ? 1 : -1; ai.nextStrafe = now + 0.6 + Math.random() * 1.3; }
      inp.side = ai.strafeDir;
      if (hd > prefMax) inp.fwd = 1;
      else if (hd < prefMin) inp.fwd = -1;
      else inp.fwd = hd > (prefMin + prefMax) * 0.5 ? 0.4 : -0.2;
      if (w.kind === 'projectile' && hd < 5.0) inp.fwd = -1;

      const angErr = Math.abs(wrapAngle(wantYaw - b.yaw)) + Math.abs(wantPitch - b.pitch);
      const ready = b.reloadUntil <= 0 && now >= b.nextFireAt && b.burstLeft === 0;
      const rangeOk = hd <= w.range * (w.kind === 'hitscan' && w.range > 90 ? 0.9 : 1.0) + 0.5;
      const tooClose = w.kind === 'projectile' && hd < 4.2;
      // Reaction delay, then short bursts with rests in between.
      if (now >= ai.reactUntil && now >= ai.holdFireUntil) {
        if (ai.fireUntil === 0) ai.fireUntil = now + 0.5 + Math.random() * 0.6;
        if (now < ai.fireUntil) {
          if (ready && angErr < (w.pellets > 1 ? 0.32 : 0.13) && rangeOk && !tooClose) inp.fire = true;
        } else {
          ai.fireUntil = 0;
          ai.holdFireUntil = now + 0.3 + Math.random() * 0.45;
        }
      }
      if (b.onGround && Math.random() < 0.15 * dt) inp.jump = true;
      ai.hasGoal = false;
      if (now >= ai.stuckCheckAt) { ai.lastX = b.x; ai.lastZ = b.z; ai.stuckCheckAt = now + 0.5; ai.stuckCount = 0; }
      return;
    }

    // ---- no visible target: roam towards weapons or nav points
    if (!target || !target.alive) ai.targetId = null;

    if (!ai.hasGoal || !ai.goal || now >= ai.goalUntil) this.pickBotGoal(b);

    const goal = ai.goal;
    if (goal) {
      if (goal.pickupIndex >= 0 && !this.pickups[goal.pickupIndex].active) {
        ai.hasGoal = false;
      }
      const dx = goal.x - b.x, dz = goal.z - b.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 1.25) {
        if (goal.pickupIndex >= 0) inp.use = true;
        ai.hasGoal = false;
        ai.goalUntil = Math.min(ai.goalUntil, now + 0.1);
      } else {
        const want = Math.atan2(-dx, -dz);
        let chosen = want;
        const offsets = [0, 0.42, -0.42, 0.85, -0.85, 1.3, -1.3, 1.9, -1.9, 2.6, -2.6];
        for (const off of offsets) {
          const a = want + off;
          const rx = -Math.sin(a), rz = -Math.cos(a);
          const clear1 = this.rayWorld(b.x, b.y + 1.15, b.z, rx, 0, rz, 3.4);
          const clear2 = this.rayWorld(b.x, b.y + 0.55, b.z, rx, 0, rz, 3.4);
          if (clear1 > 3.0 && clear2 > 3.0) { chosen = a; break; }
        }
        const dyaw = wrapAngle(chosen - b.yaw);
        b.yaw += clamp(dyaw, -8.5 * dt, 8.5 * dt);
        b.pitch += (0 - b.pitch) * Math.min(1, 7 * dt);
        inp.yaw = b.yaw; inp.pitch = b.pitch;
        inp.fwd = 1;
        inp.sprint = dist > 9;
        const w = getWeapon(b.weapon);
        if (b.reloadUntil <= 0 && b.ammo < w.mag * 0.45 && b.reserve > 0 && Math.random() < 3 * dt) inp.reload = true;
      }
    }

    // Stuck recovery
    if (now >= ai.stuckCheckAt) {
      const moved = Math.hypot(b.x - ai.lastX, b.z - ai.lastZ);
      if (moved < 0.4) {
        ai.stuckCount++;
        if (b.onGround) inp.jump = true;
        if (ai.stuckCount >= 2) { ai.hasGoal = false; ai.stuckCount = 0; ai.nextStrafe = now + 0.4; }
      } else ai.stuckCount = 0;
      ai.lastX = b.x; ai.lastZ = b.z; ai.stuckCheckAt = now + 0.6;
    }
  }

  pickBotGoal(b) {
    const cur = getWeapon(b.weapon);
    const curOrder = RARITY[cur.rarity].order;
    let best = null, bestScore = -1e9;
    for (const p of this.pickups) {
      if (!p.active || p.y > 0.85 || p.gun === b.weapon) continue;
      const w = getWeapon(p.gun);
      const order = RARITY[w.rarity].order;
      if (curOrder >= 3 && order <= curOrder - 1 && Math.random() < 0.6) continue;
      const d = Math.hypot(p.x - b.x, p.z - b.z);
      const score = -d + order * 5 + Math.random() * 9;
      if (score > bestScore) { bestScore = score; best = p; }
    }
    const now = this.now;
    if (best) {
      b.bot.goal = { x: best.x, z: best.z, pickupIndex: best.index };
      b.bot.goalUntil = now + 11 + Math.random() * 5;
    } else {
      const nav = this.map.navPoints[Math.floor(Math.random() * this.map.navPoints.length)];
      b.bot.goal = { x: nav.x, z: nav.z, pickupIndex: -1 };
      b.bot.goalUntil = now + 7 + Math.random() * 4;
    }
    b.bot.hasGoal = true;
  }
}
