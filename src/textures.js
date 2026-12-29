import * as THREE from 'three';

const cache = {};

// Simple deterministic PRNG for crisp reproducible procedural textures
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(ix, iy, period, seed) {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = x * 374761393 + y * 668265263 + seed * 1442695041;
  n = (n ^ (n >> 13)) * 1274126177;
  return ((n ^ (n >> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x, y, period, seed) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, period, seed);
  const b = hash2(ix + 1, iy, period, seed);
  const c = hash2(ix, iy + 1, period, seed);
  const d = hash2(ix + 1, iy + 1, period, seed);
  return a * (1 - u) * (1 - v) + b * u * (1 - v) + c * (1 - u) * v + d * u * v;
}

function fbm(u, v, octaves, basePeriod, seed) {
  let val = 0;
  let amp = 0.5;
  let freq = basePeriod;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    val += amp * smoothNoise(u * freq, v * freq, freq, seed + i * 31);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return val / norm;
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function toTex(canvas, isColor = true, repeat = 1) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 8;
  if (repeat !== 1) tex.repeat.set(repeat, repeat);
  if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function clampByte(x) {
  return Math.max(0, Math.min(255, Math.round(x)));
}

// ---------------------------------------------------------------- Marble (Carrara & Verde)
export function getMarbleTextures(variant = 'light') {
  const key = `marble_${variant}`;
  if (cache[key]) return cache[key];

  const size = 512;
  const mapC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);
  const mCtx = mapC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const mImg = mCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  const isLight = variant === 'light';
  const seed = isLight ? 101 : 202;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n1 = fbm(u, v, 5, 4, seed);
      const n2 = fbm(u + 0.37, v + 0.19, 4, 8, seed + 17);
      const vein = Math.abs(Math.sin((u * 3.0 + v * 2.0 + n1 * 3.2) * Math.PI));
      const fine = Math.abs(Math.sin((u * 6.0 - v * 4.0 + n2 * 2.4) * Math.PI));
      const vMask = Math.pow(1 - Math.min(1, vein), 7.0);
      const fMask = Math.pow(1 - Math.min(1, fine), 9.0) * 0.5;
      const crack = Math.min(1, vMask + fMask);

      let r, g, b, rough;
      if (isLight) {
        const base = 224 + (n1 - 0.5) * 24;
        r = base - crack * 62;
        g = base - 6 - crack * 60;
        b = base - 16 - crack * 54;
        rough = 42 + crack * 58 + (n2 - 0.5) * 16;
      } else {
        // Deep emerald-obsidian Verde marble with crisp pale-gold/jade veins
        const base = 26 + (n1 - 0.5) * 18;
        r = base * 0.7 + crack * 112;
        g = base * 1.45 + 14 + crack * 118;
        b = base * 1.05 + 6 + crack * 86;
        rough = 34 + crack * 54 + (n2 - 0.5) * 14;
      }

      const idx = (y * size + x) * 4;
      mImg.data[idx] = clampByte(r);
      mImg.data[idx + 1] = clampByte(g);
      mImg.data[idx + 2] = clampByte(b);
      mImg.data[idx + 3] = 255;

      const bv = clampByte(150 - crack * 95 + (n2 - 0.5) * 20);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      const rv = clampByte(rough);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  cache[key] = {
    map: toTex(mapC, true),
    bumpMap: toTex(bumpC, false),
    roughnessMap: toTex(roughC, false),
  };
  return cache[key];
}

// ---------------------------------------------------------------- Wood (Oak, Ebony, Walnut)
export function getWoodTextures(variant = 'oak') {
  const key = `wood_${variant}`;
  if (cache[key]) return cache[key];

  const size = 512;
  const mapC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const mCtx = mapC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const mImg = mCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);

  const seed = variant === 'oak' ? 311 : variant === 'ebony' ? 419 : 521;
  const pal =
    variant === 'oak'
      ? { r0: 214, g0: 170, b0: 108, dr: -54, dg: -52, db: -44 }
      : variant === 'ebony'
        ? { r0: 44, g0: 36, b0: 34, dr: -22, dg: -20, db: -18 }
        : { r0: 88, g0: 54, b0: 34, dr: -38, dg: -26, db: -18 };

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = fbm(u, v, 4, 4, seed);
      const ring = Math.sin((u * 14.0 + warp * 5.5) * Math.PI) * 0.5 + 0.5;
      const streak = fbm(u * 1.0, v * 0.5, 3, 12, seed + 13);
      const g = Math.min(1, ring * 0.72 + streak * 0.28);

      const idx = (y * size + x) * 4;
      mImg.data[idx] = clampByte(pal.r0 + g * pal.dr);
      mImg.data[idx + 1] = clampByte(pal.g0 + g * pal.dg);
      mImg.data[idx + 2] = clampByte(pal.b0 + g * pal.db);
      mImg.data[idx + 3] = 255;

      const bv = clampByte(120 + (g - 0.5) * 90);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  cache[key] = {
    map: toTex(mapC, true),
    bumpMap: toTex(bumpC, false),
  };
  return cache[key];
}

// ---------------------------------------------------------------- Molten Magma-Cracked Obsidian
export function getMagmaObsidianTextures() {
  if (cache.magma) return cache.magma;

  const size = 512;
  const mapC = makeCanvas(size, size);
  const emC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);
  const mCtx = mapC.getContext('2d');
  const eCtx = emC.getContext('2d');
  const bCtx = bumpC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const mImg = mCtx.createImageData(size, size);
  const eImg = eCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const rImg = rCtx.createImageData(size, size);

  // Tileable Voronoi cells for authentic volcanic magma armor cracks
  const gridN = 8;
  const rand = mulberry32(9001);
  const pts = [];
  for (let gy = 0; gy < gridN; gy++) {
    for (let gx = 0; gx < gridN; gx++) {
      pts.push({ x: gx + 0.12 + rand() * 0.76, y: gy + 0.12 + rand() * 0.76 });
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const py = v * gridN;
    const gy = Math.floor(py);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const warp = (fbm(u, v, 3, 6, 707) - 0.5) * 0.55;
      const px = u * gridN + warp;
      const qy = py + (fbm(u + 0.4, v + 0.2, 3, 6, 733) - 0.5) * 0.55;
      const gx = Math.floor(px);
      const qgy = Math.floor(qy);

      let d1 = 99;
      let d2 = 99;
      for (let oy = -1; oy <= 1; oy++) {
        for (let ox = -1; ox <= 1; ox++) {
          const cx = ((gx + ox) % gridN + gridN) % gridN;
          const cy = ((qgy + oy) % gridN + gridN) % gridN;
          const p = pts[cy * gridN + cx];
          const dx = p.x + Math.floor((gx + ox) / gridN) * gridN - px;
          const dy = p.y + Math.floor((qgy + oy) / gridN) * gridN - qy;
          const dist = Math.hypot(dx, dy);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }
      const edge = d2 - d1;
      const rockN = fbm(u, v, 4, 8, 809);
      const crack = Math.max(0, 1 - edge / 0.11);
      const glow = Math.pow(crack, 2.2);
      const hotCore = Math.pow(crack, 5.2);

      const idx = (y * size + x) * 4;
      // Dark charred obsidian base with ember-tinted fissures
      mImg.data[idx] = clampByte(24 + rockN * 26 + glow * 190);
      mImg.data[idx + 1] = clampByte(22 + rockN * 22 + glow * 72 + hotCore * 140);
      mImg.data[idx + 2] = clampByte(28 + rockN * 24 + hotCore * 55);
      mImg.data[idx + 3] = 255;

      // Blazing magma emissive fissures
      eImg.data[idx] = clampByte(glow * 255);
      eImg.data[idx + 1] = clampByte(glow * 96 + hotCore * 155);
      eImg.data[idx + 2] = clampByte(hotCore * 115);
      eImg.data[idx + 3] = 255;

      const bv = clampByte(195 - crack * 165 + (rockN - 0.5) * 35);
      bImg.data[idx] = bImg.data[idx + 1] = bImg.data[idx + 2] = bv;
      bImg.data[idx + 3] = 255;

      const rv = clampByte(70 + rockN * 42 - glow * 55);
      rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;
    }
  }
  mCtx.putImageData(mImg, 0, 0);
  eCtx.putImageData(eImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  cache.magma = {
    map: toTex(mapC, true),
    emissiveMap: toTex(emC, true),
    bumpMap: toTex(bumpC, false),
    roughnessMap: toTex(roughC, false),
  };
  return cache.magma;
}

// ---------------------------------------------------------------- Arena Floor (Glossy Checkered Marble + Brass Compass)
export function getArenaFloorTextures() {
  if (cache.arenaFloor) return cache.arenaFloor;

  const size = 1024;
  const mapC = makeCanvas(size, size);
  const roughC = makeCanvas(size, size);
  const bumpC = makeCanvas(size, size);
  const ctx = mapC.getContext('2d');
  const rCtx = roughC.getContext('2d');
  const bCtx = bumpC.getContext('2d');

  const tiles = 12;
  const step = size / tiles;
  const lightM = getMarbleTextures('light').map.image;
  const darkM = getMarbleTextures('dark').map.image;

  // Base checkered marble tiles
  for (let ty = 0; ty < tiles; ty++) {
    for (let tx = 0; tx < tiles; tx++) {
      const src = (tx + ty) % 2 === 0 ? darkM : lightM;
      ctx.drawImage(src, tx * step, ty * step, step, step);
      ctx.strokeStyle = 'rgba(20, 18, 16, 0.55)';
      ctx.lineWidth = 2;
      ctx.strokeRect(tx * step, ty * step, step, step);

      rCtx.fillStyle = (tx + ty) % 2 === 0 ? '#2b2b2b' : '#3d3d3d';
      rCtx.fillRect(tx * step, ty * step, step, step);
      bCtx.fillStyle = '#a0a0a0';
      bCtx.fillRect(tx * step, ty * step, step, step);
      bCtx.strokeStyle = '#333333';
      bCtx.lineWidth = 3;
      bCtx.strokeRect(tx * step, ty * step, step, step);
    }
  }

  // Ornate inlaid golden-brass astronomical compass rings
  const cx = size / 2;
  const cy = size / 2;
  ctx.save();
  ctx.translate(cx, cy);

  const brassStroke = (r, w, color = '#d6a442') => {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = w;
    ctx.stroke();

    rCtx.beginPath();
    rCtx.arc(cx, cy, r, 0, Math.PI * 2);
    rCtx.strokeStyle = '#202020';
    rCtx.lineWidth = w;
    rCtx.stroke();
  };

  brassStroke(130, 8, '#e3b859');
  brassStroke(152, 3, '#c89432');
  brassStroke(300, 12, '#d8a644');
  brassStroke(336, 4, '#c89432');
  brassStroke(445, 16, '#d6a242');

  // 8-point compass star rays
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const len = i % 2 === 0 ? 440 : 295;
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(len, 0);
    ctx.lineTo(0, 18);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? 'rgba(218, 168, 66, 0.34)' : 'rgba(186, 134, 48, 0.22)';
    ctx.fill();
    ctx.strokeStyle = '#e6be62';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();
  }

  // Roman numerals around the outer ring
  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.font = 'bold 34px Georgia, serif';
  ctx.fillStyle = '#f2cc70';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 - Math.PI / 2;
    ctx.save();
    ctx.translate(Math.cos(a) * 388, Math.sin(a) * 388);
    ctx.rotate(a + Math.PI / 2);
    ctx.fillText(romans[i], 0, 0);
    ctx.restore();
  }

  // Subtle royal crimson carpet runner along duel axis (-X to +X)
  ctx.fillStyle = 'rgba(128, 18, 22, 0.42)';
  ctx.fillRect(-size * 0.5, -56, size, 112);
  ctx.strokeStyle = 'rgba(232, 186, 86, 0.8)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-size * 0.5, -56);
  ctx.lineTo(size * 0.5, -56);
  ctx.moveTo(-size * 0.5, 56);
  ctx.lineTo(size * 0.5, 56);
  ctx.stroke();
  ctx.restore();

  // Dark edge vignette so floor blends smoothly into parapet
  const vig = ctx.createRadialGradient(cx, cy, size * 0.34, cx, cy, size * 0.52);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(10,8,12,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  cache.arenaFloor = {
    map: toTex(mapC, true),
    roughnessMap: toTex(roughC, false),
    bumpMap: toTex(bumpC, false),
  };
  return cache.arenaFloor;
}

// ---------------------------------------------------------------- Emerald & Ivory Checkered Buckler Shield
export function getCheckerShieldTexture() {
  if (cache.checkerShield) return cache.checkerShield;
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const n = 6;
  const step = size / n;

  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const dark = (x + y) % 2 === 0;
      ctx.fillStyle = dark ? '#1a5c3c' : '#efe3c6';
      ctx.fillRect(x * step, y * step, step, step);
      ctx.strokeStyle = 'rgba(20, 14, 8, 0.25)';
      ctx.lineWidth = 3;
      ctx.strokeRect(x * step, y * step, step, step);
    }
  }

  // Concentric wood & brass ring framing + rivets
  const cx = size / 2;
  const cy = size / 2;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.44, 0, Math.PI * 2);
  ctx.strokeStyle = '#d8a53f';
  ctx.lineWidth = 30;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.14, 0, Math.PI * 2);
  ctx.fillStyle = '#d8a53f';
  ctx.fill();
  ctx.strokeStyle = '#5c3b12';
  ctx.lineWidth = 8;
  ctx.stroke();

  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12;
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * size * 0.44, cy + Math.sin(a) * size * 0.44, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#fff1c2';
    ctx.fill();
  }

  cache.checkerShield = toTex(c, true);
  return cache.checkerShield;
}

// ---------------------------------------------------------------- Roman-Numeral Clock Face
export function getClockFaceTexture() {
  if (cache.clockFace) return cache.clockFace;
  const size = 512;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const grad = ctx.createRadialGradient(cx, cy, 40, cx, cy, size * 0.5);
  grad.addColorStop(0, '#fff7dc');
  grad.addColorStop(0.75, '#f2dcae');
  grad.addColorStop(1, '#c9a66b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#2d1f12';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx, cy, 198, 0, Math.PI * 2);
  ctx.stroke();

  // Minute ticks
  for (let i = 0; i < 60; i++) {
    const a = (i * Math.PI * 2) / 60 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const r0 = isHour ? 198 : 208;
    const r1 = 224;
    ctx.strokeStyle = '#2b1d10';
    ctx.lineWidth = isHour ? 6 : 2.5;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
    ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    ctx.stroke();
  }

  // Roman numerals
  const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillStyle = '#21150c';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 - Math.PI / 2;
    ctx.fillText(romans[i], cx + Math.cos(a) * 160, cy + Math.sin(a) * 160);
  }

  // Central brass hub (live animated 3D clock hands are mounted over the dial in Three.js!)
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fillStyle = '#b98628';
  ctx.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  cache.clockFace = tex;
  return tex;
}

// ---------------------------------------------------------------- Scorched Molten Crater Decal
export function getCraterDecalTexture() {
  if (cache.crater) return cache.crater;
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  ctx.clearRect(0, 0, size, size);
  const bg = ctx.createRadialGradient(cx, cy, 8, cx, cy, size * 0.48);
  bg.addColorStop(0, 'rgba(20, 8, 6, 0.94)');
  bg.addColorStop(0.55, 'rgba(30, 14, 10, 0.65)');
  bg.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  const rand = mulberry32(7711);
  for (let i = 0; i < 12; i++) {
    const baseAngle = (i / 12) * Math.PI * 2 + (rand() - 0.5) * 0.35;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    let r = 8;
    let a = baseAngle;
    while (r < size * 0.44) {
      r += 16 + rand() * 18;
      a += (rand() - 0.5) * 0.36;
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    }
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 110, 28, 0.9)' : 'rgba(255, 195, 86, 0.85)';
    ctx.lineWidth = i % 2 === 0 ? 4 : 2.5;
    ctx.stroke();
  }

  const core = ctx.createRadialGradient(cx, cy, 2, cx, cy, 42);
  core.addColorStop(0, 'rgba(255, 224, 130, 0.9)');
  core.addColorStop(0.5, 'rgba(255, 92, 22, 0.45)');
  core.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  cache.crater = tex;
  return tex;
}

// ---------------------------------------------------------------- Fiery Lava Telegraph Tile Decal
export function getLavaTileTexture() {
  if (cache.lavaTile) return cache.lavaTile;
  const size = 256;
  const c = makeCanvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);

  const rand = mulberry32(4242);
  const gridN = 5;
  const pts = [];
  for (let gy = 0; gy < gridN; gy++) {
    for (let gx = 0; gx < gridN; gx++) {
      pts.push({ x: gx + 0.15 + rand() * 0.7, y: gy + 0.15 + rand() * 0.7 });
    }
  }

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const border = Math.min(u, 1 - u, v, 1 - v);
      const borderGlow = Math.max(0, 1 - border / 0.085);

      const px = u * gridN;
      const py = v * gridN;
      let d1 = 99;
      let d2 = 99;
      for (let i = 0; i < pts.length; i++) {
        const dist = Math.hypot(pts[i].x - px, pts[i].y - py);
        if (dist < d1) {
          d2 = d1;
          d1 = dist;
        } else if (dist < d2) {
          d2 = dist;
        }
      }
      const crack = Math.max(0, 1 - (d2 - d1) / 0.14);
      const hot = Math.max(borderGlow, Math.pow(crack, 1.8));
      const core = Math.pow(hot, 3.0);

      const idx = (y * size + x) * 4;
      img.data[idx] = clampByte(165 + hot * 90);
      img.data[idx + 1] = clampByte(18 + hot * 110 + core * 120);
      img.data[idx + 2] = clampByte(8 + core * 95);
      img.data[idx + 3] = clampByte(115 + hot * 140);
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.lavaTile = tex;
  return tex;
}

// ---------------------------------------------------------------- Royal Crimson Heraldic Banner
export function getBannerTexture() {
  if (cache.banner) return cache.banner;
  const w = 256;
  const h = 512;
  const c = makeCanvas(w, h);
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, '#6e1016');
  g.addColorStop(0.5, '#911820');
  g.addColorStop(1, '#4c0b10');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Double gold embroidered border
  ctx.strokeStyle = '#e5b958';
  ctx.lineWidth = 10;
  ctx.strokeRect(18, 18, w - 36, h - 36);
  ctx.lineWidth = 3;
  ctx.strokeRect(32, 32, w - 64, h - 64);

  // Central diamond crest
  ctx.save();
  ctx.translate(w / 2, h * 0.42);
  ctx.strokeStyle = '#f2cc70';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(0, -86);
  ctx.lineTo(66, 0);
  ctx.lineTo(0, 86);
  ctx.lineTo(-66, 0);
  ctx.closePath();
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(0, 0, 26, 0, Math.PI * 2);
  ctx.fillStyle = '#e5b958';
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  cache.banner = tex;
  return tex;
}
