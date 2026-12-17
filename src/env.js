// Environment: sky, sun/moon, lighting, ground, scenery props and theme decoration hook-up.
import * as THREE from 'three';
import { mk, box, cylY, ball, ring, GEO } from './model_utils.js';
import { groundTexture, radialTexture, cloudTexture, moonTexture, signTexture, materialTexture } from './textures.js';
import { decorateTheme } from './env_themes.js';

const SUN_DIRS = {
  desert: new THREE.Vector3(-0.62, 0.32, 0.56).normalize(),
  snow: new THREE.Vector3(-0.48, 0.7, 0.42).normalize(),
  neon: new THREE.Vector3(0.38, 0.56, -0.62).normalize(),
  warehouse: new THREE.Vector3(-0.56, 0.5, 0.5).normalize(),
  club: new THREE.Vector3(-0.42, 0.72, 0.5).normalize(),
};

function makeSky(map, theme) {
  const s = map.sky;
  const sunDir = SUN_DIRS[theme].clone();
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTop: { value: new THREE.Color(s.top) }, uMid: { value: new THREE.Color(s.mid) },
      uBottom: { value: new THREE.Color(s.bottom) }, uSunDir: { value: sunDir },
      uSunColor: { value: new THREE.Color(s.sun) }, uStars: { value: theme === 'neon' ? 1.0 : 0.0 }, uTime: { value: 0 },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `
      uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uBottom; uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uStars; uniform float uTime;
      varying vec3 vDir;
      float hash21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 col = mix(uBottom, uMid, smoothstep(-0.08, 0.24, h));
        col = mix(col, uTop, smoothstep(0.14, 0.72, h));
        float sd = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (pow(sd, 900.0) * 2.6 + pow(sd, 24.0) * 0.32 + pow(sd, 3.0) * 0.09);
        if (uStars > 0.0 && h > -0.02) {
          vec2 sph = vec2(atan(d.z, d.x) * 2.2, asin(clamp(d.y, -1.0, 1.0)) * 4.6);
          vec2 g = floor(sph * 26.0); vec2 f = fract(sph * 26.0);
          float rnd = hash21(g);
          if (rnd > 0.94) {
            vec2 sp = vec2(hash21(g + 1.7), hash21(g + 9.1));
            float star = 1.0 - smoothstep(0.0, 0.085, length(f - sp));
            float tw = 0.55 + 0.45 * sin(uTime * 2.2 + rnd * 40.0);
            col += vec3(0.78, 0.88, 1.0) * star * tw * uStars * clamp(h * 3.0 + 0.2, 0.0, 1.0);
          }
          col += vec3(0.07, 0.09, 0.2) * (1.0 - smoothstep(0.0, 0.28, abs(d.y - d.x * 0.24))) * 0.3 * uStars;
        }
        col += (hash21(gl_FragCoord.xy) - 0.5) * 0.012;
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(520, 32, 20), mat);
  mesh.renderOrder = -20; mesh.frustumCulled = false;
  return { mesh, mat, sunDir };
}

function addSkyDressing(root, theme, sunDir, sky) {
  // sun or moon billboard
  const isNight = theme === 'neon';
  const tex = isNight ? moonTexture() : radialTexture('rgba(255,248,225,1)', 'rgba(255,220,150,0)');
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: isNight ? 0.95 : 0.9, depthWrite: false, depthTest: true, fog: false, blending: isNight ? THREE.NormalBlending : THREE.AdditiveBlending }));
  const size = isNight ? 62 : theme === 'desert' ? 78 : 56;
  sp.scale.set(size, size, 1);
  sp.position.copy(sunDir).multiplyScalar(380);
  root.add(sp);
  // clouds
  const seeds = isNight ? [11, 15, 19, 23, 27] : theme === 'desert' ? [3, 7, 9, 13, 17, 21] : [5, 8, 12, 16, 20, 24];
  for (let i = 0; i < seeds.length; i++) {
    const angle = (i / seeds.length) * Math.PI * 2 + 0.6;
    const mat = new THREE.SpriteMaterial({ map: cloudTexture(seeds[i], isNight), transparent: true, opacity: isNight ? 0.32 : theme === 'snow' ? 0.72 : 0.58, depthWrite: false, fog: false, color: isNight ? 0x8d96cc : theme === 'desert' ? 0xffe3c4 : 0xffffff });
    const c = new THREE.Sprite(mat);
    const r = 250 + (i % 3) * 35;
    c.position.set(Math.cos(angle) * r, 70 + (i % 4) * 26, Math.sin(angle) * r);
    c.scale.set(150 + (i % 3) * 35, 52 + (i % 2) * 20, 1);
    root.add(c);
  }
}

function buildTent(color) {
  const g = new THREE.Group();
  const cloth = mk(color, { rough: 0.92, metal: 0.0 });
  const dark = mk(0x33362c, { rough: 0.9, metal: 0.0 });
  const pole = mk(0x77705d, { rough: 0.7, metal: 0.2 });
  for (const sx of [-1, 1]) {
    const panel = box(g, 0.14, 4.9, 7.0, cloth, sx * 1.28, 1.55, 0, { rz: sx * 0.62 });
    panel.castShadow = true;
  }
  box(g, 0.16, 0.16, 7.3, dark, 0, 3.02, 0);
  cylY(g, 0.07, 0.07, 3.3, pole, 0, 1.65, -3.45, { seg: 6 });
  cylY(g, 0.07, 0.07, 3.3, pole, 0, 1.65, 3.45, { seg: 6 });
  // dark triangle ends
  const shape = new THREE.Shape(); shape.moveTo(-2.3, 0); shape.lineTo(2.3, 0); shape.lineTo(0, 3.0); shape.closePath();
  for (const sz of [-3.45, 3.45]) {
    const end = new THREE.Mesh(new THREE.ShapeGeometry(shape), dark);
    end.position.set(0, 0.02, sz); if (sz < 0) end.rotation.y = Math.PI; g.add(end);
  }
  // open flap
  box(g, 1.6, 2.2, 0.05, mk(0x1b1d18, { rough: 0.95 }), 0, 1.2, 3.5);
  box(g, 2.6, 0.06, 0.5, dark, 0, 0.05, 3.7);
  return g;
}

function buildTruck(color) {
  const g = new THREE.Group();
  const bodyM = mk(color, { rough: 0.6, metal: 0.35 });
  const dark = mk(0x1b1d1f, { rough: 0.75, metal: 0.3 });
  const glass = mk(0x7fb6cc, { rough: 0.12, metal: 0.5, emissive: 0x143240, ei: 0.4 });
  box(g, 2.5, 0.55, 7.6, dark, 0, 0.95, 0);
  box(g, 2.4, 1.7, 2.2, bodyM, 0, 2.0, 2.5); // cab
  box(g, 2.25, 0.7, 0.08, glass, 0, 2.42, 3.56, { rx: -0.18 });
  box(g, 0.08, 0.62, 0.9, glass, 1.16, 2.36, 2.7); box(g, 0.08, 0.62, 0.9, glass, -1.16, 2.36, 2.7);
  box(g, 2.55, 1.9, 4.5, mk(0x4c523e, { rough: 0.9, metal: 0.05 }), 0, 2.15, -1.25); // canvas bed
  for (let i = 0; i < 4; i++) box(g, 2.6, 2.0, 0.12, dark, 0, 2.15, -3.4 + i * 1.45);
  box(g, 2.66, 0.18, 4.6, bodyM, 0, 3.12, -1.25);
  box(g, 2.5, 0.28, 0.3, dark, 0, 0.85, 3.95);
  for (const sx of [-1.15, 1.15]) ball(g, 0.17, mk(0xffe8b0, { emissive: 0xffd27a, ei: 1.2 }), sx, 1.35, 3.94, 1, 1, 0.6, 8);
  for (const sx of [-1.25, 1.25]) for (const z of [-2.6, 1.0, 2.9]) {
    const wm = new THREE.Mesh(GEO.cyl(0.56, 0.56, 0.4, 14), dark);
    wm.rotation.z = Math.PI / 2; wm.position.set(sx, 0.56, z); g.add(wm);
    const hub = new THREE.Mesh(GEO.cyl(0.24, 0.24, 0.42, 10), mk(0x555b55, { rough: 0.5, metal: 0.5 }));
    hub.rotation.z = Math.PI / 2; hub.position.set(sx, 0.56, z); g.add(hub);
  }
  return g;
}

function buildHeli(color) {
  const g = new THREE.Group();
  const body = mk(color, { rough: 0.55, metal: 0.4 });
  const dark = mk(0x1b1e1e, { rough: 0.65, metal: 0.35 });
  const glass = mk(0x73b6d2, { rough: 0.1, metal: 0.55, emissive: 0x12303d, ei: 0.5 });
  const f = ball(g, 1.25, body, 0, 2.6, 0.2, 1.0, 0.95, 2.6, 16);
  ball(g, 0.95, body, 0, 2.95, 2.9, 0.95, 0.85, 1.25, 14);
  ball(g, 0.92, glass, 0, 2.93, 2.95, 0.86, 0.74, 0.95, 14);
  // tail boom
  const tail = new THREE.Mesh(GEO.cyl(0.16, 0.46, 5.6, 10), body);
  tail.rotation.x = Math.PI / 2; tail.position.set(0, 3.0, -4.4); g.add(tail);
  box(g, 0.16, 1.7, 1.1, body, 0, 3.4, -7.1, { rx: 0.2 });
  box(g, 2.2, 0.12, 0.8, body, 0, 3.1, -6.7);
  // rotors
  const mast = new THREE.Mesh(GEO.cyl(0.13, 0.13, 1.0, 8), dark); mast.position.set(0, 4.05, 0.2); g.add(mast);
  const rotors = new THREE.Group(); rotors.position.set(0, 4.58, 0.2); g.add(rotors);
  for (let i = 0; i < 4; i++) { const bl = new THREE.Mesh(GEO.box(), dark); bl.scale.set(0.28, 0.05, 6.8); bl.rotation.y = i * Math.PI / 2 + 0.25; bl.position.set(Math.sin(bl.rotation.y) * 3.2, 0, Math.cos(bl.rotation.y) * 3.2); rotors.add(bl); }
  // tail rotor
  for (let i = 0; i < 2; i++) { const bl = new THREE.Mesh(GEO.box(), dark); bl.scale.set(0.08, 1.8, 0.22); bl.rotation.z = i * Math.PI / 2 + 0.4; bl.position.set(0.24, 3.5, -7.25); g.add(bl); }
  // skids
  for (const sx of [-1, 1]) {
    const skid = new THREE.Mesh(GEO.cyl(0.08, 0.08, 4.6, 8), dark); skid.rotation.x = Math.PI / 2; skid.position.set(sx * 1.0, 0.95, 0.1); g.add(skid);
    for (const sz of [-1.4, 1.2]) { const strut = new THREE.Mesh(GEO.cyl(0.06, 0.06, 1.3, 6), dark); strut.position.set(sx * 0.85, 1.55, sz); strut.rotation.z = sx * 0.25; g.add(strut); }
  }
  // side doors / windows
  box(g, 0.06, 0.7, 1.3, glass, 1.2, 2.8, 0.9); box(g, 0.06, 0.7, 1.3, glass, -1.2, 2.8, 0.9);
  box(g, 0.5, 0.35, 1.6, body, 1.1, 3.1, -0.4);
  return { group: g, rotors };
}

function buildWatertower() {
  const g = new THREE.Group();
  const legM = mk(0x6d685c, { rough: 0.6, metal: 0.35 });
  const tankM = mk(0x8a6c4c, { rough: 0.8, metal: 0.15 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.34, 11, 0.34, legM, sx * 2.4, 5.5, sz * 2.4, { rz: -sx * 0.06, rx: sz * 0.06 });
  for (const y of [3.5, 7.5]) {
    box(g, 5.2, 0.2, 0.2, legM, 0, y, 2.4); box(g, 5.2, 0.2, 0.2, legM, 0, y, -2.4);
    box(g, 0.2, 0.2, 5.2, legM, 2.4, y, 0); box(g, 0.2, 0.2, 5.2, legM, -2.4, y, 0);
  }
  cylY(g, 3.2, 3.2, 4.8, tankM, 0, 13.4, 0, { seg: 18 });
  for (const y of [11.6, 13.4, 15.2]) { const band = new THREE.Mesh(GEO.torus(3.22, 0.1, 6, 24), mk(0x3d3429, { metal: 0.5, rough: 0.5 })); band.rotation.x = Math.PI / 2; band.position.y = y; g.add(band); }
  cylY(g, 0.02, 3.6, 2.2, mk(0x6a4a36, { rough: 0.7, metal: 0.2 }), 0, 16.9, 0, { seg: 18 });
  box(g, 2.6, 1.1, 0.12, mk(0xd9c08a, { rough: 0.8 }), 0, 13.3, 3.26);
  return g;
}

function buildGuardtower() {
  const g = new THREE.Group();
  const leg = mk(0x5d5445, { rough: 0.8, metal: 0.15 });
  const deckM = mk(0x7a5c3c, { rough: 0.85, metal: 0.05 });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.28, 6.4, 0.28, leg, sx * 1.5, 3.2, sz * 1.5);
  box(g, 3.8, 0.25, 3.8, deckM, 0, 6.4, 0);
  for (const [x, z, w, d] of [[0, -1.8, 3.8, 0.14], [-1.8, 0, 0.14, 3.8], [1.8, 0, 0.14, 3.8], [0, 1.8, 1.5, 0.14]]) box(g, w, 1.0, d, leg, x, 7.0, z);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(g, 0.16, 2.5, 0.16, leg, sx * 1.7, 8.35, sz * 1.7);
  box(g, 4.4, 0.2, 4.4, mk(0x4b4639, { rough: 0.85 }), 0, 9.7, 0, { rx: 0.06 });
  cylY(g, 0.14, 0.35, 0.3, mk(0x22262a, { metal: 0.6, rough: 0.4 }), 0.9, 6.15, -0.8, { seg: 10 });
  ball(g, 0.2, mk(0xffe6a8, { emissive: 0xffcf7a, ei: 1.4 }), 0.9, 6.0, -0.8, 1, 0.7, 1, 8);
  for (let i = 0; i < 6; i++) box(g, 0.9, 0.08, 0.08, leg, 0, 0.7 + i * 0.95, 2.05, { rz: i % 2 ? 0.1 : -0.1 });
  return g;
}

function buildFuelDepot() {
  const g = new THREE.Group();
  const tankM = mk(0xb9b3a1, { rough: 0.5, metal: 0.45 });
  const stripe = mk(0xd5a12a, { rough: 0.5, metal: 0.3 });
  const dark = mk(0x2a2d30, { rough: 0.6, metal: 0.4 });
  [-2.4, 0, 2.4].forEach((z, i) => {
    const t = new THREE.Mesh(GEO.cyl(1.25, 1.25, 5.8, 18), tankM); t.rotation.z = Math.PI / 2; t.position.set(0, 1.9, z); t.castShadow = true; g.add(t);
    for (const sx of [-2.2, 2.2]) { const b = new THREE.Mesh(GEO.torus(1.27, 0.07, 6, 24), stripe); b.rotation.y = Math.PI / 2; b.position.set(sx, 1.9, z); g.add(b); box(g, 0.5, 1.0, 1.9, dark, sx, 0.5, z); }
    ball(g, 0.86, tankM, -2.92, 1.9, z, 0.45, 1, 1, 14);
  });
  box(g, 0.25, 0.25, 7.5, dark, 2.9, 3.0, 0);
  box(g, 2.4, 2.2, 0.25, dark, 3.2, 1.1, -3.6);
  box(g, 2.5, 0.28, 0.3, stripe, 3.2, 2.28, -3.6);
  return g;
}

function buildCabin(color = '#6e4a33') {
  const g = new THREE.Group();
  const wallM = mk(new THREE.Color(color).getHex(), { rough: 0.85, metal: 0.03 });
  const roofM = mk(0x3e444c, { rough: 0.7, metal: 0.25 });
  const snow = mk(0xeef6fb, { rough: 0.9, metal: 0.0 });
  box(g, 11, 4.2, 8, wallM, 0, 2.1, 0);
  // gable roof (two slabs)
  for (const sx of [-1, 1]) box(g, 6.8, 0.24, 8.8, roofM, sx * 2.9, 5.5, 0, { rz: -sx * 0.52 }).castShadow = true;
  for (const sx of [-1, 1]) box(g, 6.8, 0.16, 8.85, snow, sx * 2.95, 5.68, 0, { rz: -sx * 0.52 });
  box(g, 4.6, 0.24, 8.1, wallM, 0, 4.2, 0);
  // chimney + lit windows + door
  box(g, 0.8, 2.2, 0.8, mk(0x7c4c3d, { rough: 0.85 }), -3.0, 6.4, 1.6);
  for (const [x, z, ry] of [[-3, 4.03, 0], [3, 4.03, 0], [-3, -4.03, 0], [-5.53, 0, -Math.PI / 2], [5.53, 0, Math.PI / 2]]) {
    const w = box(g, 1.5, 1.3, 0.06, mk(0xffd58a, { emissive: 0xffb347, ei: 1.3, rough: 0.4 }), x, 2.6, z); w.rotation.y = ry;
  }
  box(g, 1.4, 2.4, 0.1, mk(0x3a2418, { rough: 0.9 }), 1.4, 1.2, 4.04);
  return g;
}

function buildCrane(height, color) {
  const g = new THREE.Group();
  const m = mk(color, { rough: 0.5, metal: 0.45 });
  const dark = mk(0x23272d, { rough: 0.5, metal: 0.6 });
  const red = mk(0xff3b30, { emissive: 0xff2a1a, ei: 2.0 });
  for (const sz of [-5, 5]) {
    for (const sx of [-4, 4]) box(g, 0.6, height, 0.6, m, sx, height / 2, sz);
    for (let i = 1; i < 5; i++) { const y = i * height / 5; box(g, 9, 0.32, 0.32, m, 0, y, sz, { rz: i % 2 ? 0.5 : -0.5 }); }
    box(g, 9, 0.5, 0.6, dark, 0, height, sz);
  }
  for (const sx of [-4, 4]) box(g, 0.6, 0.5, 10, dark, sx, height, 0);
  // boom
  box(g, 0.9, 1.1, 46, m, 0, height + 0.9, 12);
  box(g, 1.3, 1.5, 6, m, 0, height + 1.2, -8);
  box(g, 0.5, 0.5, 30, dark, 0, height + 0.2, 16);
  // cabin + cables + spreader
  box(g, 3.2, 2.6, 4.2, m, 0, height - 1.4, 4.5);
  box(g, 2.4, 1.0, 0.1, mk(0xffe2a0, { emissive: 0xffc36b, ei: 1.5 }), 0, height - 1.2, 2.38);
  for (const [cx, cz, len] of [[1.2, 26, height - 2], [-1.2, 26, height - 2], [1.2, 16, height - 5], [-1.2, 16, height - 5]]) {
    const cab = new THREE.Mesh(GEO.cyl(0.07, 0.07, len, 6), dark); cab.position.set(cx, height - len / 2 - 1.2, cz); g.add(cab);
  }
  box(g, 5.5, 0.45, 1.1, m, 0, 2.1, 26);
  for (const sx of [-2.7, 2.7]) for (const cz of [25.9, 26.1]) ball(g, 0.17, red, sx, height + 1.8, cz < 26 ? 12 : 34 - 8, 1, 1, 1, 8);
  for (const z of [34, -11]) ball(g, 0.2, red, 0, height + 1.9, z, 1, 1, 1, 8);
  return g;
}

function buildShip() {
  const g = new THREE.Group();
  const hull = mk(0x263142, { rough: 0.55, metal: 0.45 });
  const red = mk(0x7c2c2a, { rough: 0.65, metal: 0.3 });
  const white = mk(0xd7dde2, { rough: 0.5, metal: 0.15 });
  const win = mk(0xffd58a, { emissive: 0xffb347, ei: 1.6 });
  box(g, 10, 5.2, 54, hull, 0, 2.6, 0);
  box(g, 10.2, 1.4, 54.2, red, 0, 0.7, 0);
  // bow wedge
  const bow = new THREE.Mesh(GEO.cyl(0.0, 5.0, 10, 4), hull); bow.rotation.x = -Math.PI / 2; bow.rotation.y = Math.PI / 4; bow.scale.set(1.0, 1.0, 0.6); bow.position.set(0, 2.6, -31); g.add(bow);
  box(g, 10.4, 0.25, 54.4, mk(0x3a4658, { rough: 0.6, metal: 0.35 }), 0, 5.3, 0);
  // bridge
  box(g, 8.5, 8.5, 7.5, white, 0, 9.5, 18);
  box(g, 10.5, 1.0, 9.5, mk(0x3a4658, { rough: 0.6, metal: 0.4 }), 0, 14.2, 18);
  box(g, 9.2, 1.6, 0.15, win, 0, 11.8, 14.22);
  box(g, 0.15, 1.6, 5, win, 4.27, 11.8, 18); box(g, 0.15, 1.6, 5, win, -4.27, 11.8, 18);
  box(g, 1.1, 4.5, 1.1, red, 0, 17, 21); box(g, 1.6, 0.8, 1.6, mk(0x22262c), 0, 19.3, 21);
  ball(g, 0.24, mk(0xff4433, { emissive: 0xff2a1a, ei: 2 }), 0, 19.9, 21, 1, 1, 1, 8);
  // deck containers (shared colors)
  const cols = [0xa6322b, 0x2f5f96, 0x3f7050, 0xd3a12a, 0xcf6a2a];
  let ci = 0;
  for (let row = 0; row < 5; row++) for (let col = 0; col < 2; col++) {
    const h = (row + col) % 3 === 0 ? 3 : 2;
    for (let lv = 0; lv < h; lv++) {
      box(g, 2.45, 2.55, 5.6, mk(cols[ci++ % cols.length], { rough: 0.55, metal: 0.35 }), (col - 0.5) * 2.7, 6.7 + lv * 2.6, -22 + row * 6.2);
    }
  }
  for (let i = 0; i < 6; i++) ball(g, 0.14, mk(0xffd58a, { emissive: 0xffc36b, ei: 1.6 }), i % 2 ? 5 : -5, 6.0, -24 + i * 9, 1, 1, 1, 6);
  return g;
}

function buildOutsideContainerStack(count = 3) {
  const g = new THREE.Group();
  const cols = [0xa6322b, 0x2f5f96, 0x3f7050, 0xd3a12a, 0xcf6a2a, 0x268787];
  const tex = materialTexture('container');
  for (let i = 0; i < count; i++) for (let j = 0; j < (i % 2) + 1; j++) {
    const m = new THREE.MeshStandardMaterial({ map: tex, color: cols[(i * 2 + j) % cols.length], roughness: 0.5, metalness: 0.42 });
    const b = box(g, 6.2, 2.6, 2.6, m, (i - (count - 1) / 2) * 6.5, 1.3 + j * 2.6, (i % 2) * 0.4);
    if (i === 1) b.rotation.y = 0.0;
  }
  return g;
}

function makeLightPost(color, height, theme) {
  const g = new THREE.Group();
  const dark = mk(0x1c2026, { rough: 0.45, metal: 0.65 });
  const c = new THREE.Color(color);
  if (theme === 'neon') {
    cylY(g, 0.09, 0.13, height, dark, 0, height / 2, 0, { seg: 8 });
    box(g, 0.9, 0.09, 0.12, dark, 0.35, height + 0.05, 0);
    const head = new THREE.Mesh(GEO.box(), mk(color, { emissive: color, ei: 2.2, rough: 0.3, metal: 0.2 }));
    head.scale.set(0.6, 0.14, 0.34); head.position.set(0.68, height, 0); g.add(head);
    box(g, 0.72, 0.12, 0.44, dark, 0.68, height + 0.12, 0);
  } else {
    cylY(g, 0.07, 0.09, height * 0.92, dark, 0, height * 0.46, 0, { seg: 8 });
    box(g, 0.42, 0.42, 0.42, dark, 0, height, 0);
    const lamp = new THREE.Mesh(GEO.box(), mk(color, { emissive: color, ei: 1.8, rough: 0.3 }));
    lamp.scale.set(0.3, 0.3, 0.3); lamp.position.set(0, height, 0); g.add(lamp);
  }
  return g;
}

function buildFountain() {
  const g = new THREE.Group();
  const stone = mk(0xe3d6b8, { rough: 0.8, metal: 0.02 });
  const stoneDark = mk(0xc7b692, { rough: 0.85 });
  const water = mk(0x58b9d6, { rough: 0.12, metal: 0.25, emissive: 0x1a5a70, ei: 0.35 });
  const basin = new THREE.Mesh(GEO.cyl(1.55, 1.7, 0.34, 20), stone); basin.position.y = 0.17; g.add(basin);
  const waterDisc = new THREE.Mesh(GEO.cyl(1.42, 1.42, 0.06, 20), water); waterDisc.position.y = 0.35; g.add(waterDisc);
  const rim = new THREE.Mesh(GEO.torus(1.58, 0.14, 8, 24), stoneDark); rim.rotation.x = Math.PI / 2; rim.position.y = 0.35; g.add(rim);
  cylY(g, 0.34, 0.5, 1.0, stone, 0, 0.85, 0, { seg: 12 });
  const bowl = new THREE.Mesh(GEO.cyl(0.82, 0.42, 0.28, 16), stone); bowl.position.y = 1.42; g.add(bowl);
  const topWater = new THREE.Mesh(GEO.cyl(0.68, 0.68, 0.05, 16), water); topWater.position.y = 1.58; g.add(topWater);
  cylY(g, 0.08, 0.12, 0.6, stoneDark, 0, 1.85, 0, { seg: 8 });
  const jetMat = new THREE.MeshBasicMaterial({ color: 0xbfe9f7, transparent: true, opacity: 0.55, depthWrite: false });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ball(g, 0.11, jetMat, Math.cos(a) * 0.62, 1.72 + Math.sin(i * 1.7) * 0.12, Math.sin(a) * 0.62, 1, 1.8, 1, 8);
  }
  ball(g, 0.16, jetMat, 0, 2.2, 0, 1, 1.4, 1, 8);
  return { group: g, jetMat };
}

function buildPatioTable() {
  const g = new THREE.Group();
  const white = mk(0xf1ead8, { rough: 0.55, metal: 0.15 });
  const dark = mk(0x2c3236, { rough: 0.5, metal: 0.55 });
  cylY(g, 0.08, 0.08, 1.3, dark, 0, 0.65, 0, { seg: 8 });
  const top = new THREE.Mesh(GEO.cyl(0.78, 0.78, 0.09, 18), white); top.position.y = 0.86; g.add(top);
  const base = new THREE.Mesh(GEO.cyl(0.42, 0.5, 0.08, 14), dark); base.position.y = 0.04; g.add(base);
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.55, 0.55, 10), mk(0x2f6b4f, { rough: 0.8, metal: 0.02, side: THREE.DoubleSide }));
  canopy.position.y = 2.35; g.add(canopy);
  cylY(g, 0.035, 0.035, 1.2, dark, 0, 1.9, 0, { seg: 6 });
  ball(g, 0.07, mk(0xe1b955, { rough: 0.5, metal: 0.3 }), 0, 2.66, 0, 1, 1, 1, 8);
  for (const a of [0, Math.PI * 0.66, -Math.PI * 0.66]) {
    const cx = Math.cos(a) * 1.05, cz = Math.sin(a) * 1.05;
    const ch = box(g, 0.55, 0.08, 0.55, white, cx, 0.46, cz); ch.rotation.y = -a;
    const bk = box(g, 0.55, 0.55, 0.07, white, Math.cos(a) * 1.28, 0.73, Math.sin(a) * 1.28); bk.rotation.y = -a + Math.PI / 2;
    for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) box(g, 0.05, 0.46, 0.05, dark, cx + lx, 0.23, cz + lz);
  }
  return g;
}

function buildPool() {
  const g = new THREE.Group();
  const deck = mk(0xd9cfb8, { rough: 0.8, metal: 0.02 });
  const waterM = mk(0x3fa9cf, { rough: 0.1, metal: 0.3, emissive: 0x16506a, ei: 0.35 });
  box(g, 22, 0.22, 12, deck, 0, 0.11, 0);
  box(g, 17.5, 0.08, 8, waterM, 0, 0.25, 0);
  const rope = mk(0xf0e9da, { rough: 0.7 });
  for (const z of [-2.6, 0, 2.6]) box(g, 17.2, 0.06, 0.1, rope, 0, 0.3, z);
  const rail = mk(0xc9d1d6, { rough: 0.3, metal: 0.8 });
  for (const sx of [-8.2, 8.2]) for (const sz of [3.7, 4.5]) cylY(g, 0.06, 0.06, 1.1, rail, sx, 0.55, sz, { seg: 6 });
  const ring = new THREE.Mesh(GEO.torus(0.55, 0.16, 8, 18), mk(0xf05a6a, { rough: 0.6 }));
  ring.rotation.x = Math.PI / 2; ring.position.set(4.2, 0.36, 1.2); g.add(ring);
  return g;
}

function buildGolfCart() {
  const g = new THREE.Group();
  const body = mk(0xf2efe4, { rough: 0.5, metal: 0.2 });
  const accent = mk(0x2f7a52, { rough: 0.55, metal: 0.2 });
  const dark = mk(0x1d2226, { rough: 0.7, metal: 0.2 });
  const seat = mk(0xe6dcc3, { rough: 0.85 });
  box(g, 1.3, 0.5, 2.6, body, 0, 0.62, 0);
  box(g, 1.34, 0.12, 2.62, accent, 0, 0.43, 0);
  box(g, 1.25, 0.42, 0.7, body, 0, 0.95, 0.95);
  box(g, 1.1, 0.55, 0.6, seat, 0, 0.98, -0.35);
  box(g, 1.1, 0.55, 0.6, seat, 0, 0.98, -1.05);
  box(g, 1.1, 0.6, 0.12, seat, 0, 1.24, -0.72);
  for (const sx of [-0.62, 0.62]) for (const sz of [0.85, -1.25]) box(g, 0.07, 1.25, 0.07, dark, sx, 1.6, sz);
  box(g, 1.48, 0.1, 2.5, accent, 0, 2.24, -0.2);
  box(g, 1.3, 0.08, 0.08, dark, 0, 1.62, 1.0);
  const hubM = mk(0xcfd5d8, { rough: 0.4, metal: 0.6 });
  for (const sx of [-0.68, 0.68]) for (const sz of [0.85, -0.9]) {
    const wm = new THREE.Mesh(GEO.cyl(0.3, 0.3, 0.22, 12), dark); wm.rotation.z = Math.PI / 2; wm.position.set(sx, 0.3, sz); g.add(wm);
    const hub = new THREE.Mesh(GEO.cyl(0.12, 0.12, 0.24, 10), hubM); hub.rotation.z = Math.PI / 2; hub.position.set(sx, 0.3, sz); g.add(hub);
  }
  for (const sx of [-0.42, 0.42]) ball(g, 0.1, mk(0xffe8a8, { emissive: 0xffd27a, ei: 1.2 }), sx, 1.12, 1.31, 1, 0.8, 0.6, 8);
  const sw = new THREE.Mesh(GEO.torus(0.18, 0.035, 6, 14), dark); sw.position.set(-0.28, 1.3, 0.35); sw.rotation.x = -0.5; g.add(sw);
  return g;
}

function buildClubFlag() {
  const g = new THREE.Group();
  const pole = mk(0xe8e4d8, { rough: 0.45, metal: 0.3 });
  const red = mk(0xe23b36, { rough: 0.75, metal: 0.02, side: THREE.DoubleSide });
  cylY(g, 0.07, 0.09, 5.2, pole, 0, 2.6, 0, { seg: 8 });
  ball(g, 0.12, mk(0xe1b955, { rough: 0.4, metal: 0.5 }), 0, 5.25, 0, 1, 1, 1, 8);
  box(g, 1.5, 0.85, 0.05, red, 0.8, 4.55, 0);
  cylY(g, 0.04, 0.04, 0.3, mk(0xf5f2e8, { rough: 0.8 }), 0, 0.15, 0, { seg: 6 });
  ball(g, 0.1, mk(0xf5f2e8, { rough: 0.8 }), 0.15, 0.3, 0.2, 1, 1, 1, 8);
  return g;
}

export function buildEnvironment({ root, arena, map, dyn, renderer }) {
  const theme = map.theme;
  const env = { updaters: [], fog: { color: new THREE.Color(map.sky.fog), near: map.sky.fogNear, far: map.sky.fogFar } };

  // ---------------- sky
  const sky = makeSky(map, theme);
  root.add(sky.mesh);
  env.skyMat = sky.mat;
  addSkyDressing(root, theme, sky.sunDir, map.sky);
  env.sunDir = sky.sunDir;

  // ---------------- lights
  const hemiColors = theme === 'desert' ? [0xffe0bd, 0x6a5138, 1.15] : theme === 'snow' ? [0xd9ecff, 0x8fa3b8, 1.25] : theme === 'warehouse' ? [0xdfe7f0, 0x4f4c46, 1.12] : theme === 'club' ? [0xfff3d6, 0x6e8a4d, 1.22] : [0x7c8cf0, 0x2a2238, 0.86];
  const hemi = new THREE.HemisphereLight(hemiColors[0], hemiColors[1], hemiColors[2]);
  root.add(hemi);
  const sun = new THREE.DirectionalLight(
    theme === 'desert' ? 0xffd6a2 : theme === 'snow' ? 0xfff5e4 : theme === 'warehouse' ? 0xffe0b8 : theme === 'club' ? 0xfff4d8 : 0xb9caff,
    theme === 'desert' ? 2.9 : theme === 'snow' ? 2.85 : theme === 'warehouse' ? 2.35 : theme === 'club' ? 2.95 : 1.7,
  );
  sun.position.copy(sky.sunDir).multiplyScalar(88);
  sun.target.position.set(0, 0, 0);
  root.add(sun.target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -68; sun.shadow.camera.right = 68;
  sun.shadow.camera.top = 68; sun.shadow.camera.bottom = -68;
  sun.shadow.camera.near = 5; sun.shadow.camera.far = 230;
  sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.04;
  root.add(sun);
  env.sun = sun;

  // ---------------- ground
  const gTex = groundTexture(theme);
  gTex.repeat.set(36, 36);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(280, 280),
    new THREE.MeshStandardMaterial({
      map: gTex, color: theme === 'neon' ? 0xc7d4ff : 0xffffff,
      roughness: theme === 'neon' ? 0.28 : theme === 'warehouse' ? 0.8 : 0.96, metalness: theme === 'neon' ? 0.45 : theme === 'warehouse' ? 0.08 : 0.02,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.02;
  ground.receiveShadow = true;
  root.add(ground);

  // ---------------- props
  for (const p of map.props) {
    if (p.type === 'light') {
      const pl = new THREE.PointLight(p.color, p.intensity || 40, p.distance || 25, 1.8);
      pl.position.set(p.x, p.y, p.z);
      root.add(pl);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), color: p.color, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      glow.scale.setScalar(p.distance ? Math.min(11, p.distance * 0.32) : 7);
      glow.position.set(p.x, p.y, p.z); root.add(glow);
      const post = makeLightPost(p.color, Math.max(2.6, p.y - 0.05), theme);
      post.position.set(p.x, 0, p.z);
      root.add(post);
      continue;
    }
    let obj = null; let extra = null;
    switch (p.type) {
      case 'tent': obj = buildTent(p.color || '#9c8a62'); break;
      case 'truck': obj = buildTruck(p.color || '#8b7b52'); break;
      case 'heli': extra = buildHeli(p.color || '#6f7457'); obj = extra.group; break;
      case 'watertower': obj = buildWatertower(); break;
      case 'guardtower': obj = buildGuardtower(); break;
      case 'fuel': obj = buildFuelDepot(); break;
      case 'cabin': obj = buildCabin(p.color); break;
      case 'crane': obj = buildCrane(p.h || 24, p.color || '#ffb347'); break;
      case 'ship': obj = buildShip(); break;
      case 'containerstack': obj = buildOutsideContainerStack(p.count || 2); break;
      case 'fountain': extra = buildFountain(); obj = extra.group; break;
      case 'patio': obj = buildPatioTable(); break;
      case 'pool': obj = buildPool(); break;
      case 'golfcart': obj = buildGolfCart(); break;
      case 'flag': obj = buildClubFlag(); break;
      case 'radar': {
        obj = new THREE.Group();
        const baseM = mk(0x3a4148, { rough: 0.45, metal: 0.6 });
        const dishM = mk(0xd5dce0, { rough: 0.4, metal: 0.45, side: THREE.DoubleSide });
        cylY(obj, 0.24, 0.34, 1.6, baseM, 0, 0.8, 0, { seg: 10 });
        box(obj, 0.9, 0.6, 0.9, baseM, 0, 1.6, 0);
        const head = new THREE.Group(); head.position.set(0, 2.2, 0); obj.add(head);
        const dish = new THREE.Mesh(new THREE.SphereGeometry(1.45, 22, 10, 0, Math.PI * 2, 0, Math.PI * 0.36), dishM);
        dish.rotation.x = -1.05; dish.position.set(0, 0.35, 0.1); head.add(dish);
        const back = new THREE.Mesh(GEO.sphere(12), baseM); back.scale.set(0.45, 0.45, 0.3); back.position.set(0, 0.32, 0.5); head.add(back);
        for (const [sx, sy] of [[-0.6, 0.9], [0.6, 0.9], [0, 1.35]]) { const strut = new THREE.Mesh(GEO.cyl(0.035, 0.035, 1.5, 6), baseM); strut.position.set(sx * 0.6, 0.55 + sy * 0.3, -0.65); strut.rotation.x = Math.PI / 2 - 0.75; strut.rotation.z = sx * 0.3; head.add(strut); }
        ball(head, 0.14, mk(0xff4433, { emissive: 0xff2a1a, ei: 2.2 }), 0, 0.85, -1.1, 1, 1, 1, 8);
        extra = { head };
        break;
      }
      default: break;
    }
    if (obj) {
      obj.position.set(p.x, p.y || 0, p.z);
      obj.rotation.y = p.rot || 0;
      if (p.scale) obj.scale.setScalar(p.scale);
      obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      root.add(obj);
      if (extra && extra.head) env.updaters.push((dt) => { extra.head.rotation.y += dt * 0.35; });
      if (extra && extra.rotors) env.updaters.push((dt) => { extra.rotors.rotation.y += dt * 0.6; });
      if (extra && extra.jetMat) env.updaters.push((dt, time) => { extra.jetMat.opacity = 0.42 + 0.18 * Math.sin(time * 4.2); });
    }
  }

  // theme-specific structure and particles (also pushes prop updaters)
  decorateTheme({ root, env, arena, map, theme, sky });
  // props lights halo handled; theme lights got added to env
  env.update = (dt, time, camera) => {
    sky.mat.uniforms.uTime.value = time;
    for (const u of env.updaters) u(dt, time, camera);
  };
  env.theme = theme;
  return env;
}
