// CAMP CHAOS — shop catalogue. Skins, headgear, gun charms and tracer colours.

export const COSMETIC_RARITY = {
  standard: { label: 'Standard', color: '#a8b0a6' },
  common: { label: 'Common', color: '#b7c2c9' },
  rare: { label: 'Rare', color: '#4ea5ff' },
  epic: { label: 'Epic', color: '#c06bff' },
  legendary: { label: 'Legendary', color: '#ffb23e' },
};

export const SLOTS = [
  { id: 'skin', label: 'Uniforms', desc: 'Camo, cloth and questionable fashion choices.' },
  { id: 'helmet', label: 'Headgear', desc: 'Protection is optional. Style is mandatory.' },
  { id: 'charm', label: 'Gun Charms', desc: 'Dangling morale for the end of your barrel.' },
  { id: 'tracer', label: 'Tracers', desc: 'Coloured rounds so enemies know who shot them.' },
];

const SKINS = [
  { id: 'skin_olive', name: 'Olive Drab', price: 0, rarity: 'standard', desc: 'The finest in "please do not notice me" fashion.',
    colors: { a: '#5f6d44', b: '#3f4b2e', c: '#7f8a5c', pants: '#4a5237', boots: '#2e261d', glove: '#2b2b25', pattern: 'camo' } },
  { id: 'skin_desert', name: 'Desert Tan', price: 0, rarity: 'standard', desc: 'Blends into sand, biscuits and beige office walls.',
    colors: { a: '#b99a6b', b: '#8c7048', c: '#d6bb8c', pants: '#8a7654', boots: '#4b3824', glove: '#5c4a33', pattern: 'camo' } },
  { id: 'skin_urban', name: 'Urban Legend', price: 450, rarity: 'rare', desc: 'Grey on grey. Very serious. Probably classified.',
    colors: { a: '#6d747c', b: '#464c54', c: '#9299a1', pants: '#3d4248', boots: '#1f2226', glove: '#24272b', pattern: 'urban' } },
  { id: 'skin_arctic', name: 'Arctic Analyst', price: 520, rarity: 'rare', desc: 'White camouflage. Excellent in snow. Less so in a salad bar.',
    colors: { a: '#d9e1e6', b: '#aab8c2', c: '#f3f7f9', pants: '#8e9da8', boots: '#4a555e', glove: '#b7c4cc', pattern: 'urban' } },
  { id: 'skin_midnight', name: 'Midnight Ops', price: 700, rarity: 'epic', desc: 'For missions that do not exist, at hours that should not exist.',
    colors: { a: '#262d3b', b: '#141923', c: '#3d4a61', pants: '#1b202b', boots: '#0d1015', glove: '#161a21', pattern: 'urban' } },
  { id: 'skin_toxic', name: 'Toxic Tag', price: 780, rarity: 'epic', desc: 'High-visibility hazard couture. Comes with a warning label.',
    colors: { a: '#5f7d2a', b: '#2c3b1c', c: '#c4e04a', pants: '#333d2a', boots: '#1e1e18', glove: '#2b3022', pattern: 'camo' } },
  { id: 'skin_redtape', name: 'Red Tape', price: 900, rarity: 'epic', desc: 'Crimson, crisp and covered in regulations. Nobody reads the cuffs.',
    colors: { a: '#a33232', b: '#6e1e24', c: '#e4c27a', pants: '#3c3032', boots: '#22191a', glove: '#2b2020', pattern: 'camo' } },
  { id: 'skin_hawaii', name: 'Hawaiian Leave', price: 1050, rarity: 'legendary', desc: 'Approved vacation attire. The war did not get the memo.',
    colors: { a: '#2c9a9a', b: '#1b5f73', c: '#ffd65a', pants: '#c9b58c', boots: '#6b4a2e', glove: '#b58c61', pattern: 'floral' } },
  { id: 'skin_gold', name: 'Gold Standard', price: 1600, rarity: 'legendary', desc: 'Solid gold. Terrible camouflage. Tremendous confidence.',
    colors: { a: '#e0b23c', b: '#8e6a1c', c: '#fff0a8', pants: '#2a2822', boots: '#191713', glove: '#3a352a', pattern: 'gold' } },
];

const HELMETS = [
  { id: 'helmet_standard', name: 'Standard Helmet', price: 0, rarity: 'standard', type: 'standard', desc: 'A helmet. It sits there. It is a helmet.' },
  { id: 'helmet_boonie', name: 'Boonie Hat', price: 300, rarity: 'common', type: 'boonie', desc: 'For the soldier who believes a wide brim stops bullets.',
    color: '#6c6a3f' },
  { id: 'helmet_beret', name: 'Maroon Beret', price: 420, rarity: 'common', type: 'beret', desc: 'Instantly adds one rank and two war stories.',
    color: '#7d2430' },
  { id: 'helmet_bucket', name: 'Tactical Bucket', price: 480, rarity: 'rare', type: 'bucket', desc: 'Mop not included. Protection rating: emotionally supportive.',
    color: '#8e9a3a' },
  { id: 'helmet_tactical', name: 'Riot Visor', price: 560, rarity: 'rare', type: 'tactical', desc: 'A full-face visor with a menacing glow. Eye contact discouraged.',
    color: '#252b31', glow: '#ff8a2b' },
  { id: 'helmet_liberty', name: 'Liberty Hat', price: 950, rarity: 'epic', type: 'cowboy', desc: 'A ten-gallon hat. Roughly eight gallons of pure attitude.',
    color: '#b18a55' },
  { id: 'helmet_propeller', name: 'Propeller Cap', price: 1200, rarity: 'legendary', type: 'propeller', desc: 'The pinnacle of tactical aviation. Spins faster when you sprint.',
    color: '#c43a35', accent: '#ffd23e' },
];

const CHARMS = [
  { id: 'charm_none', name: 'No Charm', price: 0, rarity: 'standard', type: 'none', desc: 'Minimalist. Suspiciously professional.' },
  { id: 'charm_duck', name: 'Rubber Duck', price: 280, rarity: 'common', type: 'duck', desc: 'Issued for morale. Judge, jury and bathtub enthusiast.', color: '#ffd23e' },
  { id: 'charm_pizza', name: 'Pizza Slice', price: 320, rarity: 'common', type: 'pizza', desc: 'A slice that has seen things. Still technically edible.', color: '#f2b33d' },
  { id: 'charm_grenade', name: 'Live Grenade (Allegedly)', price: 400, rarity: 'rare', type: 'grenade', desc: 'Deactivated. Probably. The pin is decorative. We think.', color: '#4f6b3a' },
  { id: 'charm_tp', name: 'Field Toilet Paper', price: 460, rarity: 'rare', type: 'tp', desc: 'The true currency of field operations. Handle with dignity.', color: '#f1efe6' },
  { id: 'charm_medal', name: 'Medal of Mediocrity', price: 700, rarity: 'epic', type: 'medal', desc: 'Awarded for showing up and almost trying. Solid brass-plated apathy.', color: '#e0b23c' },
];

const TRACERS = [
  { id: 'tracer_standard', name: 'Standard Issue', price: 0, rarity: 'standard', desc: 'Warm yellow rounds. Classic. Dependable.', color: '#ffe2a0' },
  { id: 'tracer_crimson', name: 'Crimson Comet', price: 220, rarity: 'common', desc: 'Bright red rounds for the soldier who loves attention.', color: '#ff4d5a' },
  { id: 'tracer_lime', name: 'Toxic Lime', price: 260, rarity: 'common', desc: 'Unmistakably green. Slightly radioactive-looking.', color: '#8dff4a' },
  { id: 'tracer_ice', name: 'Ice Cold', price: 260, rarity: 'common', desc: 'Cool cyan streaks. Very detached. Very professional.', color: '#58e6ff' },
  { id: 'tracer_gold', name: 'Midas Touch', price: 650, rarity: 'epic', desc: 'Every round looks like it costs more than it does.', color: '#ffc233' },
  { id: 'tracer_rainbow', name: 'Taste the Rainbow', price: 950, rarity: 'legendary', desc: 'Rounds cycle through every colour. Subtlety has left the chat.', color: 'rainbow' },
];

for (const group of [SKINS, HELMETS, CHARMS, TRACERS]) {
  for (const item of group) {
    item.slot = group === SKINS ? 'skin' : group === HELMETS ? 'helmet' : group === CHARMS ? 'charm' : 'tracer';
  }
}

export const COSMETICS = [...SKINS, ...HELMETS, ...CHARMS, ...TRACERS];
export const COSMETIC_BY_ID = Object.fromEntries(COSMETICS.map((c) => [c.id, c]));
export const COSMETIC_GROUPS = { skin: SKINS, helmet: HELMETS, charm: CHARMS, tracer: TRACERS };
export const DEFAULT_EQUIPPED = { skin: 'skin_olive', helmet: 'helmet_standard', charm: 'charm_none', tracer: 'tracer_standard' };
export const FREE_ITEMS = COSMETICS.filter((c) => c.price === 0).map((c) => c.id);
export const STARTING_COINS = 650;

export function getCosmetic(id) { return COSMETIC_BY_ID[id] || null; }
export function normalizeEquipped(eq) {
  const out = { ...DEFAULT_EQUIPPED };
  if (eq && typeof eq === 'object') {
    for (const slot of Object.keys(out)) {
      const item = COSMETIC_BY_ID[eq[slot]];
      if (item && item.slot === slot) out[slot] = item.id;
    }
  }
  return out;
}

export function botLook(index) {
  const skins = ['skin_olive', 'skin_desert', 'skin_urban', 'skin_arctic', 'skin_midnight', 'skin_toxic', 'skin_redtape', 'skin_hawaii'];
  const helmets = ['helmet_standard', 'helmet_boonie', 'helmet_beret', 'helmet_bucket', 'helmet_tactical', 'helmet_liberty', 'helmet_propeller'];
  const charms = ['charm_none', 'charm_none', 'charm_duck', 'charm_pizza', 'charm_grenade', 'charm_tp'];
  return {
    skin: skins[index % skins.length],
    helmet: helmets[(index * 3 + 1) % helmets.length],
    charm: charms[(index * 2) % charms.length],
    tracer: 'tracer_crimson',
  };
}
