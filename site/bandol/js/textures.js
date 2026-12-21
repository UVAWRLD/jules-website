import * as THREE from 'three';

// Procedural canvas textures. Each texture covers `metres` x `metres` in world space;
// geometries use world-scaled UVs (see geo.js), so repeat = 1 / metres.

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function canvas(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  return [c, c.getContext('2d')];
}

function tex(c, metres, color = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / metres, 1 / metres);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function noise(ctx, size, amount, alpha = 0.06) {
  for (let i = 0; i < amount; i++) {
    const v = rnd() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * rnd()})`;
    const s = 1 + rnd() * 2.5;
    ctx.fillRect(rnd() * size, rnd() * size, s, s);
  }
}

// Existing: beige "crépi" render.
export function crepi() {
  const [c, x] = canvas(512);
  x.fillStyle = '#d9c4a0'; x.fillRect(0, 0, 512, 512);
  noise(x, 512, 60000, 0.09);
  for (let i = 0; i < 40; i++) { // water stains
    const g = x.createRadialGradient(rnd() * 512, rnd() * 512, 0, rnd() * 512, rnd() * 512, 80);
    g.addColorStop(0, 'rgba(120,100,70,0.05)'); g.addColorStop(1, 'rgba(120,100,70,0)');
    x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  }
  return tex(c, 3);
}

// New: exposed limestone, irregular coursed blocks.
export function stone() {
  const [c, x] = canvas(1024);
  x.fillStyle = '#b9aa8f'; x.fillRect(0, 0, 1024, 1024);
  const tones = ['#d8c9ab', '#cbb994', '#e2d6bd', '#bfa983', '#d2c1a0', '#c6b291', '#ddd0b5'];
  let y = 0;
  while (y < 1024) {
    const h = 46 + rnd() * 50;
    let xx = -rnd() * 60;
    while (xx < 1024) {
      const w = 70 + rnd() * 150;
      x.fillStyle = tones[Math.floor(rnd() * tones.length)];
      const r = 6 + rnd() * 10;
      x.beginPath(); x.roundRect(xx + 3, y + 3, w - 6, h - 6, r); x.fill();
      // subtle face shading
      const g = x.createLinearGradient(0, y, 0, y + h);
      g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.10)');
      x.fillStyle = g; x.beginPath(); x.roundRect(xx + 3, y + 3, w - 6, h - 6, r); x.fill();
      xx += w;
    }
    y += h;
  }
  noise(x, 1024, 90000, 0.1);
  return tex(c, 4.2);
}

// New: light board-formed concrete with tie holes.
export function concrete() {
  const [c, x] = canvas(1024);
  x.fillStyle = '#cfc9bf'; x.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 1024; i += 64) { // boards
    x.fillStyle = `rgba(${rnd() > 0.5 ? 255 : 90},${rnd() > 0.5 ? 255 : 85},80,${0.03 + rnd() * 0.04})`;
    x.fillRect(0, i, 1024, 64);
    x.fillStyle = 'rgba(70,60,50,0.12)'; x.fillRect(0, i, 1024, 1.5);
  }
  x.fillStyle = 'rgba(60,55,50,0.35)';
  for (let yy = 128; yy < 1024; yy += 256) for (let xx = 128; xx < 1024; xx += 256) {
    x.beginPath(); x.arc(xx, yy, 5, 0, Math.PI * 2); x.fill();
  }
  noise(x, 1024, 120000, 0.06);
  return tex(c, 4);
}

// Beige teak decking, planks along u.
export function teak() {
  const [c, x] = canvas(512);
  const plank = 512 / 8;
  for (let i = 0; i < 8; i++) {
    const base = [200 + rnd() * 18, 168 + rnd() * 16, 122 + rnd() * 14].map(Math.round);
    x.fillStyle = `rgb(${base})`; x.fillRect(0, i * plank, 512, plank);
    for (let k = 0; k < 18; k++) { // grain
      x.strokeStyle = `rgba(110,80,50,${0.05 + rnd() * 0.08})`;
      x.lineWidth = 0.6 + rnd();
      x.beginPath();
      const yy = i * plank + rnd() * plank;
      x.moveTo(0, yy);
      for (let xx = 0; xx <= 512; xx += 64) x.lineTo(xx, yy + Math.sin(xx * 0.02 + k) * 1.5);
      x.stroke();
    }
    x.fillStyle = 'rgba(60,40,25,0.55)'; x.fillRect(0, i * plank, 512, 2.5);
    const cut = rnd() * 512; x.fillRect(cut, i * plank, 2, plank);
  }
  return tex(c, 1.15);
}

// Existing terrace: small terracotta tiles.
export function terracottaTiles() {
  const [c, x] = canvas(512);
  x.fillStyle = '#d9cfc2'; x.fillRect(0, 0, 512, 512);
  const n = 8, s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const r = 176 + rnd() * 30, g = 92 + rnd() * 22, b = 58 + rnd() * 16;
    x.fillStyle = `rgb(${r | 0},${g | 0},${b | 0})`; x.fillRect(i * s + 3, j * s + 3, s - 6, s - 6);
  }
  noise(x, 512, 30000, 0.08);
  return tex(c, 2.4);
}

// Roman roof tiles (stripes along slope).
export function roofTiles() {
  const [c, x] = canvas(512);
  for (let i = 0; i < 16; i++) {
    const r = 172 + rnd() * 36, g = 86 + rnd() * 26, b = 52 + rnd() * 18;
    const grad = x.createLinearGradient(i * 32, 0, i * 32 + 32, 0);
    grad.addColorStop(0, `rgb(${r * 0.7 | 0},${g * 0.7 | 0},${b * 0.7 | 0})`);
    grad.addColorStop(0.5, `rgb(${r | 0},${g | 0},${b | 0})`);
    grad.addColorStop(1, `rgb(${r * 0.75 | 0},${g * 0.75 | 0},${b * 0.75 | 0})`);
    x.fillStyle = grad; x.fillRect(i * 32, 0, 32, 512);
  }
  for (let j = 0; j < 512; j += 42) { x.fillStyle = 'rgba(40,20,10,0.12)'; x.fillRect(0, j, 512, 2); }
  noise(x, 512, 30000, 0.1);
  return tex(c, 2.2);
}

// Light oak / beige polished floor.
export function oakFloor() {
  const [c, x] = canvas(512);
  for (let i = 0; i < 6; i++) {
    const v = 214 + rnd() * 16;
    x.fillStyle = `rgb(${v | 0},${(v - 26) | 0},${(v - 62) | 0})`; x.fillRect(0, i * 85.3, 512, 85.3);
    x.fillStyle = 'rgba(80,60,40,0.18)'; x.fillRect(0, i * 85.3, 512, 1.5);
  }
  noise(x, 512, 20000, 0.05);
  return tex(c, 1.6);
}

// Sign: individual letters, transparent background.
export function signTexture(lines, { width = 2048, height = 256, color = '#fff', bg = null, logo = null } = {}) {
  const c = document.createElement('canvas');
  c.width = width; c.height = height;
  const x = c.getContext('2d');
  let cx = width / 2;
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, width, height); x.strokeStyle = 'rgba(255,255,255,.35)'; x.lineWidth = 6; x.strokeRect(10, 10, width - 20, height - 20); }
  if (logo) { // green square mark with a ball arc, left of the text
    const s = height * 0.62, lx = height * 0.19, ly = (height - s) / 2;
    x.fillStyle = logo; x.fillRect(lx, ly, s, s);
    x.strokeStyle = '#fff'; x.lineWidth = s * 0.07;
    x.beginPath(); x.arc(lx + s * 0.5, ly + s * 0.5, s * 0.3, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(lx + s * 0.05, ly + s * 0.5, s * 0.33, -0.9, 0.9); x.stroke();
    x.beginPath(); x.arc(lx + s * 0.95, ly + s * 0.5, s * 0.33, Math.PI - 0.9, Math.PI + 0.9); x.stroke();
    cx = (lx + s + width) / 2;
  }
  x.fillStyle = color;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  lines.forEach(([text, size, y, track]) => {
    x.font = `400 ${size}px Geist, Inter, sans-serif`;
    if ('letterSpacing' in x) x.letterSpacing = `${track}px`;
    x.fillText(text, cx, y);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// Awning fabric: existing = faded green/white stripes, project = sand/ecru.
export function stripeTexture(after) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 8;
  const x = c.getContext('2d');
  const [a, b] = after ? ['#e4dccd', '#cdbfa6'] : ['#f1efe8', '#3f7a55'];
  for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? b : a; x.fillRect(i * 32, 0, 32, 8); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(3, 1);
  return t;
}

// Periodic short-wave spectrum. Bake slopes once, then let the GPU filter
// subpixel ripples through the mip chain as the camera pulls away.
export function waterNormal() {
  const size = 256;
  const [c, x] = canvas(size);
  const img = x.createImageData(size, size);
  const h = new Float32Array(size * size);
  const row = new Float32Array(size);
  for (let band = 0; band < 6; band++) {
    const direction = (rnd() - .5) * 1.45, phase = rnd() * Math.PI * 2;
    const frequency = 5 + 5 * band + 3 * rnd();
    for (let k = 0; k < 5; k++) {
      const angle = direction + (k - 2) * .31;
      const fx = Math.round(frequency * Math.cos(angle));
      const fy = Math.round(frequency * Math.sin(angle));
      const amplitude = 6 / frequency;
      for (let i = 0; i < size; i++) row[i] = amplitude * Math.sin(i * Math.PI * 2 / size + phase + k * 2.4);
      for (let j = 0; j < size; j++) for (let i = 0; i < size; i++)
        h[j * size + i] += row[(fx * i + fy * j) & (size - 1)];
    }
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const dx = h[j * size + ((i + 1) % size)] - h[j * size + ((i - 1 + size) % size)];
    const dy = h[((j + 1) % size) * size + i] - h[((j - 1 + size) % size) * size + i];
    const p = (j * size + i) * 4;
    img.data[p] = 128 - dx * 31; img.data[p + 1] = 128 - dy * 31; img.data[p + 2] = 255; img.data[p + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
