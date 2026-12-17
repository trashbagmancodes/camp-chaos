// Procedural canvas textures. Everything is generated at runtime, so the single HTML needs no external files.
import * as THREE from 'three';

let ANISO = 4;
export function setTextureAnisotropy(n) { ANISO = Math.min(8, n || 4); }

const cache = new Map();
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}
function make(w, h, draw, { repeat = true, srgb = true } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  draw(ctx, w, h);
  const t = new THREE.CanvasTexture(c);
  if (repeat) { t.wrapS = THREE.RepeatWrapping; t.wrapT = THREE.RepeatWrapping; }
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = ANISO;
  t.needsUpdate = true;
  return t;
}
function cached(key, fn) {
  if (!cache.has(key)) cache.set(key, fn());
  return cache.get(key);
}
function blotches(ctx, w, h, rand, count, colors, rMin, rMax, alpha) {
  for (let i = 0; i < count; i++) {
    const x = rand() * w, y = rand() * h, r = rMin + rand() * (rMax - rMin);
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = alpha * (0.5 + rand() * 0.5);
    for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) {
      if (x + ox + r < 0 || x + ox - r > w || y + oy + r < 0 || y + oy - r > h) continue;
      ctx.beginPath(); ctx.ellipse(x + ox, y + oy, r, r * (0.5 + rand() * 0.6), rand() * 3, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}
function speckles(ctx, w, h, rand, count, colors, sMin, sMax) {
  for (let i = 0; i < count; i++) {
    ctx.fillStyle = colors[Math.floor(rand() * colors.length)];
    ctx.globalAlpha = 0.25 + rand() * 0.65;
    const s = sMin + rand() * (sMax - sMin);
    ctx.fillRect(rand() * w, rand() * h, s, s);
  }
  ctx.globalAlpha = 1;
}
function cracks(ctx, w, h, rand, count, color, alpha = 0.4) {
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    let x = rand() * w, y = rand() * h;
    ctx.globalAlpha = alpha * (0.5 + rand() * 0.5);
    ctx.beginPath(); ctx.moveTo(x, y);
    const n = 3 + Math.floor(rand() * 5);
    for (let j = 0; j < n; j++) { x += (rand() - 0.5) * 36; y += (rand() - 0.5) * 36; ctx.lineTo(x, y); }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

// ----------------------------------------------------------------------------- ground + build materials
export function groundTexture(theme) {
  return cached('ground_' + theme, () => make(512, 512, (ctx, w, h) => {
    const rand = rng(theme === 'desert' ? 11 : theme === 'snow' ? 23 : 37);
    if (theme === 'desert') {
      ctx.fillStyle = '#c79b63'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 90, ['#d8b27c', '#b88954', '#cfa56d', '#a87c4c'], 20, 80, 0.25);
      speckles(ctx, w, h, rand, 700, ['#e3c18e', '#8f6a3f', '#b08255'], 1, 3);
      cracks(ctx, w, h, rand, 7, '#8c6a44', 0.35);
      // wind ripples
      ctx.strokeStyle = '#e0bd88'; ctx.globalAlpha = 0.14;
      for (let i = 0; i < 24; i++) {
        const y = rand() * h; ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + 10, w * 0.6, y - 10, w, y + 4); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (theme === 'snow') {
      ctx.fillStyle = '#e9f2f8'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 70, ['#ffffff', '#d3e3ee', '#c3d8e6', '#f6fbff', '#b9d0e0'], 16, 70, 0.32);
      speckles(ctx, w, h, rand, 380, ['#ffffff', '#bcd3e3', '#9fbcd2'], 1, 2.5);
      // sastrugi wind ridges
      ctx.strokeStyle = '#b3cbd9'; ctx.globalAlpha = 0.22;
      for (let i = 0; i < 20; i++) {
        const x = rand() * w; ctx.lineWidth = 1 + rand() * 2;
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.bezierCurveTo(x + 22, h * 0.3, x - 18, h * 0.6, x + 9, h); ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (theme === 'warehouse') {
      ctx.fillStyle = '#85837c'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 85, ['#77756e', '#95928a', '#6e6c66', '#9d998f', '#7d7b74'], 16, 72, 0.32);
      speckles(ctx, w, h, rand, 950, ['#6a6862', '#a3a098', '#5d5c58', '#8f8c84'], 1, 2.6);
      cracks(ctx, w, h, rand, 9, '#55534e', 0.5);
      // slab expansion joints and worn safety lines
      ctx.strokeStyle = '#5a5852'; ctx.globalAlpha = 0.5; ctx.lineWidth = 3;
      for (const p of [0, 128, 256]) { ctx.beginPath(); ctx.moveTo(0, p); ctx.lineTo(w, p); ctx.stroke(); ctx.beginPath(); ctx.moveTo(p, 0); ctx.lineTo(p, h); ctx.stroke(); }
      ctx.globalAlpha = 0.32; ctx.fillStyle = '#d6a126'; ctx.fillRect(0, 242, w, 9); ctx.fillRect(242, 0, 9, h);
      ctx.globalAlpha = 1;
    } else if (theme === 'club') {
      ctx.fillStyle = '#5d8d48'; ctx.fillRect(0, 0, w, h);
      // mowing stripes
      for (let x = 0; x < w; x += 64) { ctx.fillStyle = (x / 64) % 2 ? '#679a50' : '#558540'; ctx.globalAlpha = 0.55; ctx.fillRect(x, 0, 64, h); }
      ctx.globalAlpha = 1;
      blotches(ctx, w, h, rand, 78, ['#6aa053', '#4d7b3d', '#78a85b', '#466e37', '#5f9349'], 14, 60, 0.28);
      speckles(ctx, w, h, rand, 1200, ['#86b565', '#406a35', '#5c9148', '#9cc477'], 1, 2.4);
      speckles(ctx, w, h, rand, 130, ['#f4f0c8', '#f6d7e2', '#fff6a8'], 1.5, 3);
    } else {
      ctx.fillStyle = '#1b2232'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 80, ['#232c40', '#141a28', '#202a3e', '#18202e'], 14, 60, 0.5);
      speckles(ctx, w, h, rand, 900, ['#3a4761', '#0d111b', '#485575', '#2a3550'], 1, 2.5);
      cracks(ctx, w, h, rand, 10, '#0b0f18', 0.6);
      // wet sheen streaks (cold cyan / warm magenta hints)
      ctx.globalAlpha = 0.12;
      for (let i = 0; i < 10; i++) {
        ctx.fillStyle = i % 2 ? '#4de8ff' : '#ff4fd8';
        ctx.beginPath(); ctx.ellipse(rand() * w, rand() * h, 30 + rand() * 50, 6 + rand() * 12, rand() * 3, 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
  }));
}

function noiseConcrete(key, base, dark, light, lineColor, lineAmt = 0.25) {
  return cached(key, () => make(256, 256, (ctx, w, h) => {
    const rand = rng(base.length * 977 + key.length * 131);
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    blotches(ctx, w, h, rand, 45, [dark, light, base], 12, 48, 0.22);
    speckles(ctx, w, h, rand, 500, [dark, light, base], 1, 2.5);
    cracks(ctx, w, h, rand, 4, dark, 0.4);
    // form-work seams
    ctx.strokeStyle = lineColor; ctx.globalAlpha = lineAmt; ctx.lineWidth = 2;
    for (const y of [0, h / 2]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    for (const x of [0, w / 2]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
    ctx.globalAlpha = 1;
  }));
}

export function materialTexture(mat) {
  switch (mat) {
    case 'concrete': return noiseConcrete('concrete', '#9c968a', '#777267', '#b8b2a5', '#5f5b53', 0.2);
    case 'sandwall': return cached('sandwall', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(51);
      ctx.fillStyle = '#c19a64'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 35, ['#d4b07c', '#a98454', '#c8a370'], 14, 40, 0.25);
      ctx.strokeStyle = '#8b6b45'; ctx.lineWidth = 4; ctx.globalAlpha = 0.45;
      for (let r = 0; r < 4; r++) {
        const y = r * 64 + 64;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        for (let c = 0; c < 3; c++) {
          const x = c * 85 + (r % 2) * 42; ctx.beginPath(); ctx.moveTo(x, y - 64); ctx.lineTo(x, y); ctx.stroke();
        }
      }
      ctx.globalAlpha = 1; speckles(ctx, w, h, rand, 220, ['#e2c391', '#90704a'], 1, 2.5);
    }));
    case 'snowwall': return cached('snowwall', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(61);
      ctx.fillStyle = '#cbdbe7'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 35, ['#eef6fb', '#b3c8d8', '#dbe8f1'], 14, 44, 0.35);
      ctx.strokeStyle = '#8fa9bc'; ctx.lineWidth = 4; ctx.globalAlpha = 0.45;
      for (let r = 0; r < 4; r++) {
        const y = r * 64 + 64;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        for (let c = 0; c < 3; c++) { const x = c * 85 + (r % 2) * 42; ctx.beginPath(); ctx.moveTo(x, y - 64); ctx.lineTo(x, y); ctx.stroke(); }
      }
      ctx.globalAlpha = 1; speckles(ctx, w, h, rand, 220, ['#ffffff', '#9cb9cd'], 1, 2.5);
    }));
    case 'darkwall': return noiseConcrete('darkwall', '#2b3243', '#1b202d', '#3d4760', '#11151f', 0.45);
    case 'metal': return cached('metal', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(73);
      ctx.fillStyle = '#8c949b'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 28, ['#7a838b', '#a0a8ae', '#6c747b'], 18, 60, 0.25);
      ctx.strokeStyle = '#4e565d'; ctx.lineWidth = 3; ctx.globalAlpha = 0.55;
      for (const y of [0, 128, 256]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
      for (const x of [128]) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      ctx.globalAlpha = 0.8; ctx.fillStyle = '#454d54';
      for (let x = 14; x < w; x += 32) for (let y = 10; y < h; y += 64) { ctx.beginPath(); ctx.arc(x, y, 2.4, 0, 7); ctx.fill(); ctx.beginPath(); ctx.arc(x, y + 64, 2.4, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
    }));
    case 'container': return cached('corrugated', () => make(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#b9b9b9'; ctx.fillRect(0, 0, w, h);
      for (let x = 0; x < w; x += 8) {
        const g = ctx.createLinearGradient(x, 0, x + 8, 0);
        g.addColorStop(0, '#8e8e8e'); g.addColorStop(0.45, '#dedede'); g.addColorStop(0.6, '#f2f2f2'); g.addColorStop(1, '#7c7c7c');
        ctx.fillStyle = g; ctx.fillRect(x, 0, 8, h);
      }
      const rand = rng(17);
      blotches(ctx, w, h, rand, 12, ['#6f6f6f', '#8a6a4a', '#d0d0d0'], 6, 22, 0.18);
    }));
    case 'wood': return cached('wood', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(83);
      ctx.fillStyle = '#936b44'; ctx.fillRect(0, 0, w, h);
      for (let r = 0; r < 4; r++) {
        ctx.fillStyle = ['#9c7249', '#8a623e', '#a2784f', '#906743'][r];
        ctx.fillRect(0, r * 64 + 1, w, 62);
        ctx.strokeStyle = '#5d4229'; ctx.lineWidth = 3; ctx.globalAlpha = 0.6;
        ctx.beginPath(); ctx.moveTo(0, r * 64); ctx.lineTo(w, r * 64); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.strokeStyle = '#6d4e31'; ctx.globalAlpha = 0.25; ctx.lineWidth = 1.4;
        for (let j = 0; j < 6; j++) {
          const y = r * 64 + 8 + rand() * 48;
          ctx.beginPath(); ctx.moveTo(0, y); ctx.bezierCurveTo(w * 0.3, y + (rand() - 0.5) * 8, w * 0.7, y + (rand() - 0.5) * 8, w, y); ctx.stroke();
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = '#4a3420'; ctx.beginPath(); ctx.arc(rand() * w, r * 64 + 32, 3, 0, 7); ctx.fill();
      }
    }));
    case 'brick': return cached('brick', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(97);
      ctx.fillStyle = '#3d2a27'; ctx.fillRect(0, 0, w, h);
      const bw = 64, bh = 32;
      for (let r = 0; r < 8; r++) for (let c = -1; c < 5; c++) {
        const x = c * bw + (r % 2) * (bw / 2), y = r * bh;
        const shades = ['#7c3d32', '#8b4838', '#6f342d', '#834136', '#96513d'];
        ctx.fillStyle = shades[Math.floor(rand() * shades.length)];
        ctx.fillRect(x + 2, y + 2, bw - 4, bh - 4);
        ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x + 2, y + bh - 7, bw - 4, 3);
      }
      blotches(ctx, w, h, rand, 14, ['#2a1c1a', '#b07055'], 10, 34, 0.2);
    }));
    case 'ice': return cached('ice', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(107);
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, '#9ed8ee'); g.addColorStop(0.5, '#c8eefb'); g.addColorStop(1, '#7ec2e0');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        ctx.globalAlpha = 0.35 + rand() * 0.4;
        ctx.beginPath(); const x = rand() * w, y = rand() * h; ctx.moveTo(x, y);
        ctx.lineTo(x + (rand() - 0.5) * 120, y + (rand() - 0.5) * 120); ctx.stroke();
      }
      ctx.globalAlpha = 1; speckles(ctx, w, h, rand, 120, ['#ffffff', '#62aacc'], 1, 3);
    }));
    case 'roof': return noiseConcrete('roof', '#68645c', '#4c4943', '#7d7970', '#4a4742', 0.2);
    case 'roof_snow': return cached('roofsnow', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(113); ctx.fillStyle = '#e7f1f8'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 40, ['#ffffff', '#c9dce9', '#d8e8f2'], 14, 50, 0.4);
      speckles(ctx, w, h, rand, 180, ['#a9c4d6', '#ffffff'], 1, 2.5);
    }));
    case 'roof_dark': return noiseConcrete('roofdark', '#262c3b', '#171b27', '#394158', '#0f131d', 0.3);
    case 'sandbag': return cached('sandbag', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(127);
      ctx.fillStyle = '#7d6f50'; ctx.fillRect(0, 0, w, h);
      const rows = 4, cols = 3;
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const x = c * 86 + (r % 2) * 43 - 20, y = r * 64 + 4;
        const g = ctx.createLinearGradient(x, y, x, y + 54);
        g.addColorStop(0, '#b09a70'); g.addColorStop(0.6, '#907a54'); g.addColorStop(1, '#655538');
        ctx.fillStyle = g; ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, 78, 56, 20); else ctx.rect(x, y, 78, 56);
        ctx.fill();
        ctx.strokeStyle = 'rgba(50,38,22,0.55)'; ctx.lineWidth = 3; ctx.stroke();
        ctx.strokeStyle = 'rgba(230,214,180,0.22)'; ctx.lineWidth = 1.4;
        for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.moveTo(x + 8 + rand() * 20, y + 10 + rand() * 30); ctx.lineTo(x + 40 + rand() * 28, y + 10 + rand() * 30); ctx.stroke(); }
      }
    }));
    case 'hazard': return cached('hazard', () => make(128, 128, (ctx, w, h) => {
      ctx.fillStyle = '#e7b21c'; ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#1c1c1c';
      for (let i = -h; i < w + h; i += 32) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + 16, 0); ctx.lineTo(i + 16 + h, h); ctx.lineTo(i + h, h); ctx.closePath(); ctx.fill(); }
    }));
    case 'plaster': return noiseConcrete('plaster', '#d8c6a4', '#b6a383', '#eadbc0', '#9d8a6c', 0.15);
    case 'hedge': return cached('hedge', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(151);
      ctx.fillStyle = '#39683a'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 90, ['#2d5831', '#4b7b43', '#35633a', '#5a8c4a', '#264c2a'], 8, 30, 0.5);
      for (let i = 0; i < 420; i++) {
        const x = rand() * w, y = rand() * h, a = rand() * 6.28, s = 3 + rand() * 5;
        ctx.fillStyle = ['#4f8243', '#639a50', '#3a6d3a', '#2b5630'][Math.floor(rand() * 4)];
        ctx.globalAlpha = 0.55 + rand() * 0.35;
        ctx.beginPath(); ctx.ellipse(x, y, s, s * 0.5, a, 0, 7); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }));
    case 'clubwall': return cached('clubwall', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(163);
      ctx.fillStyle = '#e2d6b9'; ctx.fillRect(0, 0, w, h);
      blotches(ctx, w, h, rand, 40, ['#d2c3a0', '#efe5cb', '#c9b993', '#e9ddc2'], 12, 44, 0.26);
      speckles(ctx, w, h, rand, 260, ['#bfb08e', '#f5ecd6', '#a89774'], 1, 2.2);
      ctx.strokeStyle = '#a59674'; ctx.globalAlpha = 0.5; ctx.lineWidth = 2.5;
      for (let r = 0; r < 4; r++) {
        const y = r * 64 + 64; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
        for (let c = 0; c < 3; c++) { const x = c * 86 + (r % 2) * 43; ctx.beginPath(); ctx.moveTo(x, y - 64); ctx.lineTo(x, y); ctx.stroke(); }
      }
      ctx.globalAlpha = 1;
    }));
    case 'roofclub': return cached('roofclub', () => make(256, 256, (ctx, w, h) => {
      const rand = rng(173);
      ctx.fillStyle = '#4e352c'; ctx.fillRect(0, 0, w, h);
      const tw = 32, th = 20;
      for (let r = 0; r < 13; r++) for (let c = -1; c < 9; c++) {
        const x = c * tw + (r % 2) * (tw / 2), y = r * th;
        ctx.fillStyle = ['#6d4637', '#5b3b30', '#7a4f3c', '#644034', '#70483a'][Math.floor(rand() * 5)];
        ctx.fillRect(x + 1, y + 1, tw - 2, th - 2);
        ctx.fillStyle = 'rgba(0,0,0,0.22)'; ctx.fillRect(x + 1, y + th - 4, tw - 2, 3);
      }
      blotches(ctx, w, h, rand, 12, ['#3b281f', '#8a5c48'], 8, 26, 0.2);
    }));
    default: return noiseConcrete('generic_' + mat, '#8a8a8a', '#6f6f6f', '#a0a0a0', '#555', 0.2);
  }
}

// ----------------------------------------------------------------------------- soldier camo
const patternCache = new Map();
export function soldierTexture(skin) {
  if (!skin || !skin.colors) skin = { id: 'skin_olive', colors: { a: '#5f6d44', b: '#3f4b2e', c: '#7f8a5c', pattern: 'camo' } };
  const key = skin.id;
  if (patternCache.has(key)) return patternCache.get(key);
  const tx = make(128, 128, (ctx, w, h) => {
    const { a, b, c, pattern } = skin.colors;
    const rand = rng(skin.id.length * 7919 + skin.id.charCodeAt(2) * 131);
    ctx.fillStyle = a; ctx.fillRect(0, 0, w, h);
    if (pattern === 'floral') {
      ctx.fillStyle = b; ctx.globalAlpha = 0.55;
      for (let i = 0; i < 16; i++) { ctx.beginPath(); ctx.ellipse(rand() * w, rand() * h, 7 + rand() * 9, 3 + rand() * 3, rand() * 3, 0, 7); ctx.fill(); }
      ctx.globalAlpha = 1;
      for (let i = 0; i < 12; i++) {
        const x = rand() * w, y = rand() * h;
        ctx.fillStyle = c;
        for (let p = 0; p < 5; p++) { const ang = p / 5 * Math.PI * 2; ctx.beginPath(); ctx.ellipse(x + Math.cos(ang) * 5, y + Math.sin(ang) * 5, 4, 2.6, ang, 0, 7); ctx.fill(); }
        ctx.fillStyle = '#f2f0e8'; ctx.beginPath(); ctx.arc(x, y, 2, 0, 7); ctx.fill();
      }
    } else if (pattern === 'gold') {
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, a); g.addColorStop(0.45, c); g.addColorStop(0.55, a); g.addColorStop(1, b);
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = 'rgba(80,52,8,0.35)'; ctx.lineWidth = 2;
      for (let i = 0; i < 8; i++) { const x = (i + 0.5) * 18; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      speckles(ctx, w, h, rand, 70, ['#fff6c8', '#6f5216'], 1, 2.5);
    } else if (pattern === 'urban') {
      ctx.fillStyle = b; ctx.globalAlpha = 0.6;
      for (let i = 0; i < 34; i++) ctx.fillRect(rand() * w, rand() * h, 8 + rand() * 22, 4 + rand() * 10);
      ctx.fillStyle = c; ctx.globalAlpha = 0.45;
      for (let i = 0; i < 26; i++) ctx.fillRect(rand() * w, rand() * h, 5 + rand() * 16, 3 + rand() * 8);
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = 0.85;
      blotches(ctx, w, h, rand, 22, [b, b, c], 7, 19, 0.9);
      blotches(ctx, w, h, rand, 14, [c, b, a], 4, 12, 0.75);
      ctx.globalAlpha = 1;
    }
    speckles(ctx, w, h, rand, 120, ['#00000022', '#ffffff18'], 1, 2);
  });
  patternCache.set(key, tx);
  return tx;
}

// ----------------------------------------------------------------------------- sprites and decals
export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  return cached('radial_' + inner + outer + size, () => make(size, size, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.55)')); g.addColorStop(1, outer);
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
  }, { repeat: false }));
}

export function cloudTexture(seed = 1, dark = false) {
  return cached('cloud_' + seed + (dark ? 'd' : 'l'), () => make(256, 128, (ctx, w, h) => {
    const rand = rng(seed * 991 + 5);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 26; i++) {
      const x = w * 0.15 + rand() * w * 0.7, y = h * 0.45 + (rand() - 0.5) * h * 0.3, r = 14 + rand() * 28;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const col = dark ? '120,130,175' : '255,255,255';
      g.addColorStop(0, `rgba(${col},0.6)`); g.addColorStop(1, `rgba(${col},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill();
    }
  }, { repeat: false }));
}

export function moonTexture() {
  return cached('moon', () => make(128, 128, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, 60);
    g.addColorStop(0, '#fffdf2'); g.addColorStop(0.5, '#e9efff'); g.addColorStop(0.7, '#b9c8ff'); g.addColorStop(1, 'rgba(160,180,255,0)');
    ctx.fillStyle = g; ctx.beginPath(); ctx.arc(w / 2, h / 2, 60, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(140,155,200,0.35)';
    for (const [x, y, r] of [[50, 52, 9], [74, 44, 6], [64, 72, 11], [84, 66, 5], [44, 68, 5]]) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }
  }, { repeat: false }));
}

export function helipadTexture(label = 'H') {
  return cached('helipad_' + label, () => make(512, 512, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(244,232,196,0.85)'; ctx.lineWidth = 14;
    ctx.beginPath(); ctx.arc(w / 2, h / 2, 232, 0, 7); ctx.stroke();
    ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(w / 2, h / 2, 208, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(244,232,196,0.9)';
    ctx.font = 'bold 190px Arial Black, Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(label, w / 2, h / 2 + 8);
    // worn patches
    const rand = rng(771);
    ctx.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 30; i++) { ctx.globalAlpha = 0.25; ctx.beginPath(); ctx.ellipse(rand() * w, rand() * h, 8 + rand() * 30, 4 + rand() * 14, rand() * 3, 0, 7); ctx.fill(); }
    ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
  }, { repeat: false }));
}

export function windowTexture(night = true) {
  return cached('windows_' + night, () => make(128, 256, (ctx, w, h) => {
    const rand = rng(313);
    ctx.fillStyle = night ? '#0e1322' : '#aab2b8'; ctx.fillRect(0, 0, w, h);
    for (let r = 0; r < 16; r++) for (let c = 0; c < 6; c++) {
      const lit = rand() < (night ? 0.34 : 0);
      ctx.fillStyle = lit ? (rand() < 0.3 ? '#ffd27a' : '#ffe9b8') : (night ? '#182035' : '#6d7880');
      ctx.fillRect(c * 21 + 5, r * 16 + 4, 11, 8);
    }
    if (night) {
      ctx.globalAlpha = 0.14; ctx.fillStyle = '#4de8ff'; ctx.fillRect(0, 0, w, 3); ctx.fillStyle = '#ff4fd8'; ctx.fillRect(0, h - 4, w, 3); ctx.globalAlpha = 1;
    }
  }));
}

// ----------------------------------------------------------------------------- signs
export function signTexture(sign) {
  const key = 'sign_' + [sign.text, sign.sub, sign.fg, sign.bg, sign.accent, sign.style].join('|');
  return cached(key, () => make(1024, Math.round(1024 * (sign.h || 1) / (sign.w || 6)), (ctx, w, h) => {
    const { text, sub, fg, bg, accent, style } = sign;
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
    // background texture stripes / grime
    const rand = rng(text.length * 97 + 3);
    if (style === 'neon') {
      // neon inner panel grid
      ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 2;
      for (let x = 0; x < w; x += 48) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); }
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255,255,255,0.08)'); g.addColorStop(1, 'rgba(0,0,0,0.25)');
      ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    } else {
      for (let i = 0; i < 24; i++) {
        ctx.fillStyle = 'rgba(0,0,0,0.05)'; ctx.beginPath(); ctx.ellipse(rand() * w, rand() * h, 6 + rand() * 40, 3 + rand() * 10, rand() * 3, 0, 7); ctx.fill();
      }
    }
    // border + accent bars
    ctx.strokeStyle = accent; ctx.lineWidth = Math.max(5, h * 0.035); ctx.strokeRect(12, 12, w - 24, h - 24);
    ctx.fillStyle = accent; ctx.fillRect(0, 0, w * 0.035, h); ctx.fillRect(w - w * 0.035, 0, w * 0.035, h);

    const hasSub = sub && sub.length > 0;
    const drawFitted = (str, maxW, maxH, weight, family, fill, glowColor) => {
      let size = maxH;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (; size > 10; size -= 2) {
        ctx.font = `${weight} ${size}px ${family}`;
        if (ctx.measureText(str).width <= maxW) break;
      }
      if (glowColor) {
        ctx.shadowColor = glowColor; ctx.shadowBlur = size * 0.42;
        ctx.fillStyle = fill; ctx.fillText(str, w / 2, hasSub ? h * 0.42 : h * 0.52);
        ctx.shadowBlur = size * 0.18; ctx.fillText(str, w / 2, hasSub ? h * 0.42 : h * 0.52);
        ctx.shadowBlur = 0;
      } else {
        ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillText(str, w / 2 + 4, (hasSub ? h * 0.42 : h * 0.52) + 5);
        ctx.fillStyle = fill; ctx.fillText(str, w / 2, hasSub ? h * 0.42 : h * 0.52);
      }
    };
    const family = style === 'neon' ? '"Arial Black", Impact, Arial, sans-serif' : '"Arial Black", Impact, sans-serif';
    drawFitted(text, w * 0.86, h * (hasSub ? 0.48 : 0.62), '900', family, fg, style === 'neon' ? accent : null);
    if (hasSub) {
      let size = h * 0.17;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (; size > 8; size -= 1) { ctx.font = `700 ${size}px "Courier New", monospace`; if (ctx.measureText(sub).width <= w * 0.84) break; }
      ctx.fillStyle = style === 'neon' ? '#f2f6ff' : 'rgba(255,255,255,0.86)';
      if (style !== 'neon') { ctx.shadowColor = 'rgba(0,0,0,0.5)'; ctx.shadowBlur = 3; }
      ctx.fillText(sub, w / 2, h * 0.8);
      ctx.shadowBlur = 0;
    }
    // screw dots
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    for (const [x, y] of [[26, 26], [w - 26, 26], [26, h - 26], [w - 26, h - 26]]) { ctx.beginPath(); ctx.arc(x, y, 5, 0, 7); ctx.fill(); }
  }, { repeat: false }));
}

export function tinyLabel(text, color, sub = '') {
  return make(512, 110, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(8,12,16,0)'); g.addColorStop(0.18, 'rgba(8,12,16,0.82)'); g.addColorStop(0.82, 'rgba(8,12,16,0.82)'); g.addColorStop(1, 'rgba(8,12,16,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = color; ctx.fillRect(w * 0.2, h - 10, w * 0.6, 4);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = '900 46px "Arial Black", Impact, sans-serif';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(text, w / 2, sub ? h * 0.4 : h * 0.48);
    if (sub) { ctx.font = '700 24px "Courier New", monospace'; ctx.fillStyle = color; ctx.fillText(sub, w / 2, h * 0.74); }
  }, { repeat: false });
}
