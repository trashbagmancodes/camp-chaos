// Shared helpers for procedural 3D models: cached materials, geometries and small charms.
import * as THREE from 'three';

const matCache = new Map();
export function mk(color, opts = {}) {
  const key = [color, opts.rough ?? 0.62, opts.metal ?? 0.2, opts.emissive ?? 0, opts.ei ?? 1, opts.opacity ?? 1, opts.side ?? 0].join('|');
  let m = matCache.get(key);
  if (!m) {
    const params = {
      color: color === undefined ? 0x888888 : color,
      roughness: opts.rough ?? 0.62,
      metalness: opts.metal ?? 0.2,
    };
    if (opts.emissive !== undefined && opts.emissive !== null) {
      params.emissive = opts.emissive;
      params.emissiveIntensity = opts.ei ?? 1;
    }
    if (opts.opacity !== undefined && opts.opacity < 1) { params.transparent = true; params.opacity = opts.opacity; }
    if (opts.side) params.side = opts.side;
    if (opts.map) params.map = opts.map;
    if (opts.depthWrite === false) params.depthWrite = false;
    m = new THREE.MeshStandardMaterial(params);
    matCache.set(key, m);
  }
  return m;
}

const geoCache = new Map();
export const GEO = {
  box: () => {
    if (!geoCache.has('box')) geoCache.set('box', new THREE.BoxGeometry(1, 1, 1));
    return geoCache.get('box');
  },
  cyl: (rTop, rBot, len, seg = 10, open = false) => {
    const k = 'cyl|' + [rTop, rBot, len, seg, open].join('|');
    if (!geoCache.has(k)) geoCache.set(k, new THREE.CylinderGeometry(rTop, rBot, len, seg, 1, open));
    return geoCache.get(k);
  },
  sphere: (seg = 14) => {
    const k = 'sph|' + seg;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.7))));
    return geoCache.get(k);
  },
  torus: (r, tube, radial = 8, tubular = 20, arc = Math.PI * 2) => {
    const k = 'tor|' + [r, tube, radial, tubular, arc].join('|');
    if (!geoCache.has(k)) geoCache.set(k, new THREE.TorusGeometry(r, tube, radial, tubular, arc));
    return geoCache.get(k);
  },
  plane: (w, h) => {
    const k = 'pln|' + w + '|' + h;
    if (!geoCache.has(k)) geoCache.set(k, new THREE.PlaneGeometry(w, h));
    return geoCache.get(k);
  },
  cone: (r, len, seg = 10) => {
    const k = 'cone|' + [r, len, seg].join('|');
    if (!geoCache.has(k)) geoCache.set(k, new THREE.ConeGeometry(r, len, seg));
    return geoCache.get(k);
  },
};

// Box centred at (x,y,z); optional rotation.
export function box(parent, w, h, d, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(GEO.box(), mat);
  m.scale.set(w, h, d);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  parent.add(m);
  return m;
}

// Cylinder along Z (front is -Z). rBack is the radius at +Z, rFront at -Z.
export function cylZ(parent, rBack, rFront, len, mat, x = 0, y = 0, z = 0, o = {}) {
  const geo = GEO.cyl(rBack, rFront, len, o.seg || 10, !!o.open);
  const m = new THREE.Mesh(geo, mat);
  m.rotation.x = Math.PI / 2 + (o.rx || 0);
  if (o.ry) m.rotation.z = o.ry;
  if (o.rz) m.rotation.y = o.rz;
  m.position.set(x, y, z);
  parent.add(m);
  if (o.rx || o.ry || o.rz) m.rotation.order = 'YXZ';
  return m;
}

// Vertical-ish cylinder (default along Y) with optional rotation.
export function cylY(parent, rTop, rBot, len, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(GEO.cyl(rTop, rBot, len, o.seg || 10, !!o.open), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  parent.add(m);
  return m;
}

export function ball(parent, r, mat, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 14) {
  const m = new THREE.Mesh(GEO.sphere(seg), mat);
  m.scale.set(r * sx, r * sy, r * sz);
  m.position.set(x, y, z);
  parent.add(m);
  return m;
}

export function ring(parent, r, tube, mat, x = 0, y = 0, z = 0, o = {}) {
  const m = new THREE.Mesh(GEO.torus(r, tube, 8, 20, o.arc || Math.PI * 2), mat);
  m.position.set(x, y, z);
  if (o.rx) m.rotation.x = o.rx;
  if (o.ry) m.rotation.y = o.ry;
  if (o.rz) m.rotation.z = o.rz;
  parent.add(m);
  return m;
}

export function shadowAll(obj, cast = true, receive = false) {
  obj.traverse((o) => { if (o.isMesh) { o.castShadow = cast; o.receiveShadow = receive; } });
}

// ----------------------------------------------------------------------------- gun charms
export function buildCharm(type) {
  const g = new THREE.Group();
  if (!type || type === 'none' || type === 'charm_none') return g;
  const stringMat = mk(0x1b1d1f, { rough: 0.9, metal: 0 });
  cylY(g, 0.006, 0.006, 0.12, stringMat, 0, -0.06, 0, { seg: 5 });
  const item = new THREE.Group();
  item.position.y = -0.17;
  g.add(item);
  if (type === 'charm_duck') {
    const yellow = mk(0xffd23e, { rough: 0.45, metal: 0.05 });
    const orange = mk(0xff7a1a, { rough: 0.5, metal: 0.05 });
    ball(item, 0.062, yellow, 0, 0, 0, 1.15, 0.85, 0.9);
    ball(item, 0.046, yellow, 0, 0.06, -0.035, 1, 1, 1);
    box(item, 0.03, 0.014, 0.045, orange, 0, 0.058, -0.083);
    ball(item, 0.008, mk(0x111111), 0.022, 0.074, -0.045);
    ball(item, 0.008, mk(0x111111), -0.022, 0.074, -0.045);
    box(item, 0.05, 0.02, 0.06, orange, 0, -0.01, -0.055, { rx: 0.3 });
  } else if (type === 'charm_pizza') {
    const cheese = mk(0xf2b33d, { rough: 0.7, metal: 0 });
    const crust = mk(0xb97a35, { rough: 0.85, metal: 0 });
    const pep = mk(0xc93b2c, { rough: 0.6, metal: 0 });
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.07); shape.lineTo(-0.06, -0.055); shape.lineTo(0.06, -0.055); shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false });
    geo.translate(0, 0, -0.01);
    const slice = new THREE.Mesh(geo, cheese); slice.rotation.x = -0.25; item.add(slice);
    box(item, 0.12, 0.03, 0.03, crust, 0, -0.062, 0.0, { rz: 0.02 });
    for (const [x, y] of [[0.018, 0.02], [-0.022, -0.015], [0.012, -0.035]]) ball(item, 0.014, pep, x, y, 0.014, 1, 1, 0.4);
  } else if (type === 'charm_grenade') {
    const green = mk(0x4f6b3a, { rough: 0.55, metal: 0.35 });
    ball(item, 0.06, green, 0, 0, 0, 0.9, 1.1, 0.9);
    box(item, 0.03, 0.035, 0.03, mk(0x3a3f36, { metal: 0.6 }), 0, 0.075, 0);
    ring(item, 0.026, 0.007, mk(0xc9c2a8, { metal: 0.8, rough: 0.3 }), 0.035, 0.085, 0, { rx: Math.PI / 2 });
    box(item, 0.045, 0.07, 0.008, mk(0xc9c2a8, { metal: 0.8, rough: 0.3 }), -0.055, 0.06, 0, { rz: -0.2 });
    // cross-hatch bands
    box(item, 0.115, 0.012, 0.115, mk(0x2f4024, { metal: 0.3 }), 0, -0.005, 0);
  } else if (type === 'charm_tp') {
    const white = mk(0xf1efe6, { rough: 0.9, metal: 0 });
    cylY(item, 0.055, 0.055, 0.11, white, 0, 0, 0, { seg: 12 });
    cylY(item, 0.028, 0.028, 0.115, mk(0x8a6a45, { rough: 0.9, metal: 0 }), 0, 0, 0, { seg: 8 });
    const sheet = box(item, 0.1, 0.012, 0.09, white, 0.045, -0.06, 0.03, { rz: 0.12, rx: 0.15 });
    sheet.geometry = GEO.plane(1, 1); sheet.material = mk(0xf5f3ec, { rough: 0.95, metal: 0, side: THREE.DoubleSide });
  } else if (type === 'charm_medal') {
    const gold = mk(0xe0b23c, { rough: 0.28, metal: 0.85 });
    const red = mk(0xb3282f, { rough: 0.7, metal: 0.05 });
    box(item, 0.075, 0.075, 0.02, red, 0, 0.065, 0, { rz: 0.2 });
    box(item, 0.075, 0.075, 0.02, mk(0x2f4d8a, { rough: 0.7, metal: 0.05 }), 0.0, 0.065, -0.012, { rz: -0.2 });
    cylZ(item, 0.055, 0.055, 0.022, gold, 0, -0.025, 0, { seg: 16 });
    cylZ(item, 0.036, 0.036, 0.028, mk(0xb98a24, { rough: 0.3, metal: 0.9 }), 0, -0.025, 0, { seg: 16 });
    box(item, 0.016, 0.05, 0.03, gold, 0, -0.028, 0);
    box(item, 0.05, 0.016, 0.03, gold, 0, -0.018, 0);
  }
  return g;
}

export function disposeObject(obj) {
  if (!obj) return;
  obj.traverse((o) => {
    if (o.isMesh) {
      // Only dispose unique geometries, never shared cached primitives.
      if (!o.userData.keepGeometry) o.geometry?.dispose?.();
    }
  });
}
