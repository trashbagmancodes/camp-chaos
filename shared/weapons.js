// CAMP CHAOS — weapon catalogue. Used by the server simulation and the client renderer.
// reserve: -1 means infinite. respawn: seconds until the map pickup returns.
// alt: name of the alt-fire routine (Q key). altCost: rounds used per alt-fire.

export const RARITY = {
  starter:   { label: 'Starter',   color: '#9aa39a', glow: 0x9aa39a, order: 0 },
  common:    { label: 'Common',    color: '#b7c2c9', glow: 0xb7c2c9, order: 1 },
  rare:      { label: 'Rare',      color: '#4ea5ff', glow: 0x4ea5ff, order: 2 },
  epic:      { label: 'Epic',      color: '#c06bff', glow: 0xc06bff, order: 3 },
  legendary: { label: 'Legendary', color: '#ffb23e', glow: 0xffb23e, order: 4 },
  insane:    { label: 'Insane',    color: '#ff4a4a', glow: 0xff4a4a, order: 5 },
};

const FALLBACK_RESPAWN = { starter: 12, common: 14, rare: 18, epic: 24, legendary: 30, insane: 45 };

// Each entry gets its respawn timer from its rarity unless it overrides it.
const LIST = [
  // 1 — the starter. Weak, wobbly, infinite reserve.
  {
    id: 'junkr40', name: 'Junkr-40', cls: 'Assault Rifle', rarity: 'starter',
    tagline: 'A worn-out M4 with a rattle. Weak, wobbly, always there.',
    desc: 'The default rifle. Low damage, heavy wobble and a crooked magazine taped in place. It shoots. Most of the time.',
    dmg: 11, rate: 7.6, auto: true, mag: 24, reserve: -1, reload: 2.3, spread: 2.9, adsSpread: 1.5,
    wobble: true, hs: 1.5, range: 62, falloff: [24, 0.55], move: 1.0, zoom: 1.3, pellets: 1, kind: 'hitscan',
    tracer: '#ffd38a', model: { shape: 'ar', body: 0x7d6a4d, accent: 0x3b3d38, metal: 0x56544f },
  },

  // 2 — M716 (HK416): first 3 shots of each magazine have zero recoil.
  {
    id: 'm716', name: 'M716', cls: 'Assault Rifle', rarity: 'rare',
    tagline: 'The first three shots of every mag have zero recoil.',
    desc: 'A crisp modular rifle. The first three rounds out of a fresh magazine fly exactly where you point them.',
    dmg: 22, rate: 9, auto: true, mag: 30, reserve: 90, reload: 2.0, spread: 1.9, adsSpread: 0.55,
    preciseShots: 3, hs: 1.8, range: 80, falloff: [42, 0.8], move: 0.96, zoom: 1.42, pellets: 1, kind: 'hitscan',
    tracer: '#ffcf7a', model: { shape: 'hk416', body: 0x4a4f44, accent: 0x1e2124, metal: 0x2b2f33 },
  },

  // 3 — AK-9 Sabre (AK-74): bullets pierce thin walls.
  {
    id: 'ak9sabre', name: 'AK-9 Sabre', cls: 'Assault Rifle', rarity: 'epic',
    tagline: 'Bullets pierce thin walls.',
    desc: 'A long-barrelled rifle with a heavy round. Thin walls, sandbags and light cover will not stop it.',
    dmg: 25, rate: 8.2, auto: true, mag: 30, reserve: 90, reload: 2.15, spread: 2.0, adsSpread: 0.55,
    pierceThin: 0.72, hs: 1.9, range: 88, falloff: [45, 0.82], move: 0.94, zoom: 1.4, pellets: 1, kind: 'hitscan',
    tracer: '#ffb55e', model: { shape: 'ak74', body: 0x7b4a2a, accent: 0x2a2d2e, metal: 0x3a3a3a },
  },

  // 4 — M4A6 (M4A1): alt-fire is a tight 3 round burst.
  {
    id: 'm4a6', name: 'M4A6', cls: 'Assault Rifle', rarity: 'rare',
    tagline: 'Alt-fire: a tight 3-round burst.',
    desc: 'A steady carbine-length rifle. Hold the trigger for full auto, or tap alt-fire to stitch three rounds into one hole.',
    dmg: 19, rate: 10, auto: true, mag: 30, reserve: 90, reload: 1.9, spread: 1.8, adsSpread: 0.5,
    alt: 'burst3', altName: 'Tight 3-Round Burst', altCost: 3, altRate: 0.055, altSpread: 0.2, altCooldown: 0.45,
    hs: 1.8, range: 82, falloff: [42, 0.82], move: 0.98, zoom: 1.4, pellets: 1, kind: 'hitscan',
    tracer: '#ffe0a0', model: { shape: 'm4a1', body: 0x2f3337, accent: 0x555b61, metal: 0x23262a },
  },

  // 5 — MGL-6 (Milkor MGL): alt-fire splits into 3 mini grenades.
  {
    id: 'mgl6', name: 'MGL-6', cls: 'Grenade Launcher', rarity: 'legendary',
    tagline: 'Alt-fire: one shell splits into 3 mini grenades.',
    desc: 'A six-shot rotary launcher. Its split shell bursts mid-flight into three smaller grenades that scatter across the yard.',
    splashDamage: 82, splashRadius: 4.4, selfKnock: 15, projectile: 'grenade', speed: 34, gravity: 15, fuse: 2.2,
    bounce: 0.32, maxBounces: 1, rate: 1.4, auto: false, mag: 6, reserve: 12, reload: 3.0, spread: 1.3, adsSpread: 0.5,
    alt: 'split', altName: 'Split Shell (3 Mini Grenades)', altCost: 1, altCooldown: 0.7,
    splitCount: 3, splitDamage: 46, splitRadius: 3.1,
    hs: 1, range: 80, move: 0.9, zoom: 1.2, kind: 'projectile', tracer: '#ffc04d', respawn: 30,
    model: { shape: 'mgl', body: 0x3d4632, accent: 0xe0b13a, metal: 0x22261d },
  },

  // 6 — M79B (M79): grenades bounce off walls 3 times.
  {
    id: 'm79b', name: 'M79B', cls: 'Grenade Launcher', rarity: 'common',
    tagline: 'Grenades bounce off walls 3 times.',
    desc: 'A break-action blooper with a bouncy surprise. Count the caroms: wall, floor, wall, then boom.',
    splashDamage: 95, splashRadius: 4.6, selfKnock: 15, projectile: 'grenade', speed: 36, gravity: 16, fuse: 4.2,
    bounce: 0.52, maxBounces: 3, rate: 1.3, auto: false, mag: 1, reserve: 6, reload: 1.9, spread: 1.0, adsSpread: 0.35,
    hs: 1, range: 85, move: 0.95, zoom: 1.25, kind: 'projectile', tracer: '#ffb347', respawn: 18,
    model: { shape: 'm79', body: 0x5e4a30, accent: 0x8d8d86, metal: 0x39352e },
  },

  // 7 — RPG-9 Ironclad (RPG-7): reloads fast, close shots hurt you too.
  {
    id: 'rpg9', name: 'RPG-9 Ironclad', cls: 'Rocket Launcher', rarity: 'epic',
    tagline: 'Reloads fast. Close shots hurt you too.',
    desc: 'A trusty rocket tube with a quick reload. Shoot the floor to rocket-jump, but the blast bites back — keep your distance.',
    splashDamage: 105, splashRadius: 5.4, selfKnock: 17, selfDamage: 0.5, projectile: 'rocket', speed: 38, gravity: 0, fuse: 5.0,
    rate: 0.9, auto: false, mag: 1, reserve: 3, reload: 1.25, spread: 0.8, adsSpread: 0.15,
    hs: 1, range: 100, move: 0.9, zoom: 1.3, kind: 'projectile', tracer: '#ffb347', respawn: 24,
    model: { shape: 'rocket', body: 0x4b4f52, accent: 0xc23b26, metal: 0x232527 },
  },

  // 8 — AT-7 (AT4): alt-fire locks a target and fires seekers.
  {
    id: 'at7', name: 'AT-7', cls: 'Rocket Launcher', rarity: 'legendary',
    tagline: 'Alt-fire locks a target and fires seekers.',
    desc: 'A disposable rocket tube reloaded by the armory fairies. Tap alt-fire while aiming near an enemy to lock on and launch two homing seekers.',
    splashDamage: 105, splashRadius: 4.8, selfKnock: 14, projectile: 'rocket', speed: 44, gravity: 0, fuse: 5.0,
    rate: 0.75, auto: false, mag: 1, reserve: 3, reload: 2.6, spread: 0.8, adsSpread: 0.15,
    alt: 'seeker', altName: 'Lock Target & Fire Seekers (2)', altCost: 1, altCooldown: 0.8,
    seekerCount: 2, seekerDamage: 58, seekerRadius: 3.2, seekerSpeed: 34, seekerHoming: 5.2, seekerRange: 78, seekerCone: 0.3,
    hs: 1, range: 105, move: 0.88, zoom: 1.35, kind: 'projectile', tracer: '#ffb347', respawn: 30,
    model: { shape: 'at4', body: 0x555f3c, accent: 0xd9c23a, metal: 0x262a20 },
  },

  // 9 — G36K Stinger (G36C): fastest reload and quickest gun swap.
  {
    id: 'g36k', name: 'G36K Stinger', cls: 'Carbine', rarity: 'rare',
    tagline: 'Fastest reload and quickest gun swap in the armory.',
    desc: 'A light polymer carbine built for twitchy hands. You can reload it and swap it faster than anything else on the field.',
    dmg: 17, rate: 10.5, auto: true, mag: 30, reserve: 90, reload: 1.05, swap: 0.1, swapOut: 0.16,
    spread: 1.7, adsSpread: 0.5, hs: 1.7, range: 72, falloff: [34, 0.78], move: 1.02, zoom: 1.4, pellets: 1, kind: 'hitscan',
    tracer: '#ffe4a8', model: { shape: 'g36', body: 0x2b2e2c, accent: 0x6f775f, metal: 0x1d1f1f },
  },

  // 10 — AK-9U (AKS-74U): no accuracy loss while you sprint.
  {
    id: 'ak9u', name: 'AK-9U', cls: 'Carbine', rarity: 'common',
    tagline: 'No accuracy loss while you sprint.',
    desc: 'A stubby folding-stock carbine. Run and gun all you like: your first shot stays as tight as if you were standing still.',
    dmg: 16, rate: 9.2, auto: true, mag: 30, reserve: 90, reload: 2.1, spread: 2.1, adsSpread: 0.75,
    sprintSteady: true, hs: 1.7, range: 58, falloff: [26, 0.65], move: 1.06, zoom: 1.32, pellets: 1, kind: 'hitscan',
    tracer: '#ffc27a', respawn: 16, model: { shape: 'aks74u', body: 0x5d3b22, accent: 0x26292b, metal: 0x3c3c3c },
  },

  // 11 — M82A2 Longfire (Barrett M82): shots punch through thin cover.
  {
    id: 'm82a2', name: 'M82A2 Longfire', cls: 'Sniper', rarity: 'legendary',
    tagline: 'Shots punch through thin cover.',
    desc: 'A shoulder-fired anti-materiel rifle. Its heavy round drills straight through thin walls and sandbags to find whoever is hiding behind them.',
    dmg: 88, rate: 0.9, auto: false, mag: 10, reserve: 30, reload: 3.1, spread: 4.6, adsSpread: 0.06,
    pierceThin: 0.9, hs: 2.0, range: 190, move: 0.84, zoom: 3.0, scope: true, pellets: 1, kind: 'hitscan',
    tracer: '#fff2c4', respawn: 32, model: { shape: 'barrett', body: 0x3a3d36, accent: 0x191b1a, metal: 0x242624 },
  },

  // 12 — AM-9 (AWM): alt-fire curves a bullet into the head, slower rechamber.
  {
    id: 'am9', name: 'AM-9', cls: 'Sniper', rarity: 'insane',
    tagline: 'Alt-fire curves a bullet to the head. Rechambering takes longer.',
    desc: 'A bolt-action legend with a party trick. Alt-fire bends a bullet around the aim line and into the target\'s skull, then takes extra time to chamber the next round.',
    dmg: 96, rate: 0.82, auto: false, mag: 5, reserve: 15, reload: 2.9, spread: 4.2, adsSpread: 0.03,
    alt: 'curve', altName: 'Curve Bullet to Head', altCost: 1, altCooldown: 0.25,
    altChamber: 2.1, altSpeed: 72, altHoming: 14, altRange: 170, altDamage: 150, altCone: 0.14,
    hs: 2.0, range: 190, move: 0.88, zoom: 3.4, scope: true, pellets: 1, kind: 'hitscan',
    tracer: '#b9f2ff', respawn: 45, model: { shape: 'sniper', body: 0x3b4a35, accent: 0x1c241c, metal: 0x161b17 },
  },

  // 13 — M14E7 Falcon (M14 EBR): second hit on the same target does bonus damage.
  {
    id: 'm14e7', name: 'M14E7 Falcon', cls: 'DMR', rarity: 'epic',
    tagline: 'Every second hit on the same target deals bonus damage.',
    desc: 'A heavy marksman rifle with a scope. The first shot marks your prey; the next one lands 50% harder. Keep your aim steady.',
    dmg: 42, rate: 4.4, auto: false, mag: 20, reserve: 60, reload: 2.2, spread: 2.2, adsSpread: 0.12,
    falcon: 3.0, falconMul: 1.5, hs: 1.9, range: 135, falloff: [65, 0.85], move: 0.92, zoom: 2.2, scope: true,
    pellets: 1, kind: 'hitscan', tracer: '#ffe9b0', respawn: 24,
    model: { shape: 'm14', body: 0x4d4a3c, accent: 0x2a2b27, metal: 0x222320 },
  },

  // 14 — SVD-2 (Dragunov SVD): marks the enemy you hit for 3 seconds.
  {
    id: 'svd2', name: 'SVD-2', cls: 'DMR', rarity: 'rare',
    tagline: 'Marks the enemy you hit for 3 seconds.',
    desc: 'A long wood-stocked marksman rifle. Anyone you hit is tagged with a bright marker for three seconds, easy to track through a fight.',
    dmg: 38, rate: 3.6, auto: false, mag: 10, reserve: 40, reload: 2.3, spread: 2.4, adsSpread: 0.14,
    mark: 3.0, hs: 1.9, range: 130, falloff: [60, 0.82], move: 0.92, zoom: 2.4, scope: true, pellets: 1, kind: 'hitscan',
    tracer: '#ffd490', respawn: 18, model: { shape: 'svd', body: 0x7a4e2b, accent: 0x2b2b28, metal: 0x34312c },
  },

  // 15 — UZ-9 Wasp (Uzi): rate of fire doubles after holding the trigger 1 second, worse accuracy.
  {
    id: 'uz9', name: 'UZ-9 Wasp', cls: 'SMG', rarity: 'common',
    tagline: 'Hold fire for 1s: rate of fire doubles, accuracy drops.',
    desc: 'A tiny machine pistol with an angry streak. Keep the trigger down for a second and it buzzes at double speed, spraying wider with every round.',
    dmg: 12, rate: 11, auto: true, mag: 32, reserve: 128, reload: 1.5, spread: 2.8, adsSpread: 1.3,
    ramp: { after: 1.0, rateMul: 2, spreadMul: 1.9 }, hs: 1.6, range: 42, falloff: [18, 0.55], move: 1.08, zoom: 1.22,
    pellets: 1, kind: 'hitscan', tracer: '#ffe2a3', respawn: 14,
    model: { shape: 'uzi', body: 0x35383c, accent: 0xf2b632, metal: 0x1c1e21 },
  },

  // 16 — KR-11 (KRISS Vector): alt-fire is a quick dodge dash, costs ammo.
  {
    id: 'kr11', name: 'KR-11', cls: 'SMG', rarity: 'rare',
    tagline: 'Alt-fire: a quick dodge dash. Costs 2 rounds.',
    desc: 'A blocky super-fast SMG. Alt-fire kicks you in the direction you are moving for a quick dodge, paid for with two rounds from the magazine.',
    dmg: 14, rate: 13.5, auto: true, mag: 28, reserve: 112, reload: 1.6, spread: 2.4, adsSpread: 1.0,
    alt: 'dash', altName: 'Dodge Dash', altCost: 2, altCooldown: 0.9, dashPower: 19,
    hs: 1.6, range: 44, falloff: [20, 0.58], move: 1.08, zoom: 1.24, pellets: 1, kind: 'hitscan',
    tracer: '#d6ff7a', respawn: 20, model: { shape: 'vector', body: 0x2e3236, accent: 0xb6c24a, metal: 0x1b1d20 },
  },

  // 17 — M1A3 Trapper (Thompson): kills refill 25% of the magazine.
  {
    id: 'm1a3', name: 'M1A3 Trapper', cls: 'SMG', rarity: 'epic',
    tagline: 'Kills refill 25% of the magazine.',
    desc: 'A classic drum-fed trench sweeper. Every time you drop someone, eight fresh rounds jump straight into the magazine.',
    dmg: 16, rate: 10.5, auto: true, mag: 30, reserve: 120, reload: 2.0, spread: 2.3, adsSpread: 1.0,
    killRefill: 0.25, hs: 1.8, range: 50, falloff: [24, 0.65], move: 1.04, zoom: 1.25, pellets: 1, kind: 'hitscan',
    tracer: '#ffcf8a', respawn: 24, model: { shape: 'thompson', body: 0x6e4a2b, accent: 0x2c2e30, metal: 0x34363a },
  },

  // 18 — M60E6 (M60): near misses slow the enemy down.
  {
    id: 'm60e6', name: 'M60E6', cls: 'LMG', rarity: 'epic',
    tagline: 'Near misses slow the enemy down.',
    desc: 'A belt-fed hog that pins people down. Even rounds that whip past a target shake their nerves and cut their speed.',
    dmg: 15, rate: 12.5, auto: true, mag: 100, reserve: 100, reload: 4.0, spread: 3.6, adsSpread: 1.6,
    nearMissSlow: { width: 0.95, dur: 1.4 }, hs: 1.6, range: 78, falloff: [38, 0.72], move: 0.84, zoom: 1.3,
    pellets: 1, kind: 'hitscan', tracer: '#ff9a3c', respawn: 24,
    model: { shape: 'm60', body: 0x3d4237, accent: 0x9c8c55, metal: 0x232620 },
  },

  // 19 — MG-39 Bulwark (MG42): stand still 1 second to remove recoil.
  {
    id: 'mg39', name: 'MG-39 Bulwark', cls: 'LMG', rarity: 'legendary',
    tagline: 'Stand still for 1 second to remove recoil.',
    desc: 'A screaming high-rate machine gun. Hold your ground for one full second without moving and every round flies dead straight.',
    dmg: 15, rate: 17, auto: true, mag: 75, reserve: 150, reload: 4.4, spread: 4.4, adsSpread: 2.1,
    steady: 1.0, hs: 1.6, range: 82, falloff: [40, 0.75], move: 0.78, zoom: 1.3, pellets: 1, kind: 'hitscan',
    tracer: '#ffd166', respawn: 30, model: { shape: 'mg42', body: 0x34373b, accent: 0x7e6a48, metal: 0x1e2022 },
  },

  // 20 — DB-30k (double barrel): alt-fire fires both barrels, huge knockback if not an instakill.
  {
    id: 'db30k', name: 'DB-30k', cls: 'Shotgun', rarity: 'rare',
    tagline: 'Alt-fire: both barrels. Survivors get thrown across the map.',
    desc: 'A cut-down double-barrel with modern furniture. Alt-fire empties both barrels at once; anyone left standing is launched backwards.',
    dmg: 12, rate: 2.6, auto: false, mag: 2, reserve: 12, reload: 2.0, spread: 7.2, adsSpread: 5.0,
    alt: 'doubleBarrel', altName: 'Both Barrels (Huge Knockback)', altCost: 2, altCooldown: 0.5, altKnock: 17,
    hs: 1.35, range: 24, falloff: [8, 0.16], move: 1.04, zoom: 1.05, pellets: 10, kind: 'hitscan',
    tracer: '#ffcc7a', respawn: 20, model: { shape: 'double', body: 0x2c2e30, accent: 0xc9a25a, metal: 0x1a1c1e },
  },

  // 21 — AA-14 Sledge (AA-12): alt-fire is a knockback slam at point-blank range.
  {
    id: 'aa14', name: 'AA-14 Sledge', cls: 'Shotgun', rarity: 'legendary',
    tagline: 'Alt-fire: a knockback slam at point-blank range.',
    desc: 'A drum-fed automatic shotgun. Tap alt-fire to swing the muzzle like a battering ram: anything close gets hurt and hurled backwards.',
    dmg: 9, rate: 2.4, auto: true, mag: 8, reserve: 32, reload: 2.4, spread: 6.0, adsSpread: 4.0,
    alt: 'slam', altName: 'Knockback Slam (Point-Blank)', altCost: 2, altCooldown: 0.8,
    slamRange: 3.6, slamDamage: 65, slamKnock: 20, slamMinFalloff: 0.35,
    hs: 1.3, range: 26, falloff: [9, 0.2], move: 0.94, zoom: 1.15, pellets: 8, kind: 'hitscan',
    tracer: '#ffb45e', respawn: 30, model: { shape: 'autoShotgun', body: 0x2d3033, accent: 0xa8aeb4, metal: 0x1c1e20 },
  },
];

for (const w of LIST) {
  w.respawn = w.respawn ?? FALLBACK_RESPAWN[w.rarity] ?? 16;
  w.pellets = w.pellets ?? 1;
  if (w.reserve === undefined) w.reserve = 0;
}

export const WEAPONS = LIST;
export const DEFAULT_WEAPON = 'junkr40';
export const WEAPON_BY_ID = Object.fromEntries(LIST.map((w) => [w.id, w]));
export const MAP_WEAPONS = LIST.filter((w) => w.id !== DEFAULT_WEAPON);
export function getWeapon(id) { return WEAPON_BY_ID[id] || WEAPON_BY_ID[DEFAULT_WEAPON]; }
