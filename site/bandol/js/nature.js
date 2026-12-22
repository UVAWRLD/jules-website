import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CLUB } from './config.js';
import { TREES } from './trees.js';
import { buildCar } from './cars.js';
import { addSight } from './sight.js';
import { tarmacAt } from './tarmac.js';

// Everything small that stands on the site, read off the aerial: limestone boulders along the shore,
// the hedges and garrigue between the courts, the parked cars, and, close to the club, grass, needles,
// cones and stones under the pines. All instanced, one draw per kind (per tile for the small things).

let s = 97;
const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
const span = (a, b) => a + rnd() * (b - a);
const { smoothstep, clamp, lerp } = THREE.MathUtils;
const SEA = .12;
const hash = (x, z) => { const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), f = smoothstep(x - i, 0, 1), g = smoothstep(z - j, 0, 1);
  return lerp(lerp(hash(i, j), hash(i + 1, j), f), lerp(hash(i, j + 1), hash(i + 1, j + 1), f), g);
}
const paint = (geo, r, g = r, b = r) => {
  const n = geo.attributes.position.count, c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, g, b], i * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return geo;
};
const bare = (geo) => { const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); return g; };

// ---------- the aerial, squared up to world metres at 2 px a metre ----------
function sitePhoto(ortho, drone, { minX, minZ, W, D, DX, DY, DW }) {
  const P = 2, w = Math.round(W * P), h = Math.round(D * P);
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.drawImage(ortho, 0, 0, w, h);
  // aerial pixel = M * (IGN pixel): draw through the inverse
  const kx = ortho.width / W, kz = ortho.height / D, f = DW / drone.width;
  const a = DX[0] * kx, b = DX[1] * kz, c = DX[2], d = DY[0] * kx, e = DY[1] * kz, o = DY[2], det = a * e - b * d;
  g.setTransform(e / det * f * P, -d / det * f * P, -b / det * f * P, a / det * f * P, -(e * c - b * o) / det * P, (d * c - a * o) / det * P);
  g.drawImage(drone, 0, 0);
  const px = g.getImageData(0, 0, w, h).data;
  return (x, z) => {
    const i = clamp(Math.floor((x - minX) * P), 1, w - 2), j = clamp(Math.floor((z - minZ) * P), 1, h - 2);
    let r = 0, gr = 0, bl = 0;
    for (const [u, v] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = ((j + v) * w + i + u) * 4; r += px[k]; gr += px[k + 1]; bl += px[k + 2]; }
    return [r / 1275, gr / 1275, bl / 1275];
  };
}

// ---------- shapes ----------
// Limestone breaks along flat planes: a ball cut by a dozen of them, with a little weathering.
function boulder(detail, cuts) {
  const g = new THREE.IcosahedronGeometry(1, detail), p = g.attributes.position, v = new THREE.Vector3();
  const planes = Array.from({ length: cuts }, () => [new THREE.Vector3(span(-1, 1), span(-.7, 1), span(-1, 1)).normalize(), span(.56, .92)]);
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let r = 1;
    for (const [n, d] of planes) { const k = n.dot(v); if (k > .05) r = Math.min(r, d / k); }
    r *= 1 + .05 * (noise(v.x * 4 + 9, v.z * 4 + v.y * 5) - .5);
    p.setXYZ(i, v.x * r, v.y * r, v.z * r);
    col.fill(.62 + .38 * smoothstep(v.y * r, -.35, .4), i * 3, i * 3 + 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

// A leafy branch end, drawn leaf by leaf: dark behind, sunlit in front. Shared with the club's hedges.
let sheet;
export function leafSheet() {
  if (sheet) return sheet;
  const n = 512, cv = document.createElement('canvas'); cv.width = cv.height = n;
  const g = cv.getContext('2d', { willReadFrequently: true });
  let q = 4177;
  const r = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  g.strokeStyle = '#6f6448'; g.lineCap = 'round';
  const leaves = [];
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4 + r() * .5, len = 104 + 112 * Math.sqrt(r());
    g.lineWidth = 3.4; g.beginPath(); g.moveTo(256, 256); g.lineTo(256 + Math.cos(a) * len, 256 + Math.sin(a) * len); g.stroke();
    for (let k = 0; k < 24; k++) {
      const t = (k + r()) / 24, side = k % 2 ? 1 : -1, b = a + side * (.45 + .6 * r());
      leaves.push([256 + Math.cos(a) * len * t + Math.cos(b) * 9, 256 + Math.sin(a) * len * t + Math.sin(b) * 9, b, r() * .6 + .4 * t]);
    }
  }
  leaves.sort((a, b) => a[3] - b[3]);
  for (const [x, y, a, k] of leaves) {
    const tone = 96 + 150 * k, l = 11 + 7 * r();
    g.save(); g.translate(x, y); g.rotate(a);
    g.fillStyle = `rgb(${tone * .93 | 0},${tone | 0},${tone * .74 | 0})`;
    g.beginPath(); g.moveTo(-l, 0); g.quadraticCurveTo(0, -l * .62, l, 0); g.quadraticCurveTo(0, l * .62, -l, 0); g.fill();
    g.strokeStyle = `rgba(255,255,225,${.12 + .2 * k})`; g.lineWidth = 1; g.beginPath(); g.moveTo(-l, 0); g.lineTo(l, 0); g.stroke();
    g.restore();
  }
  g.fillStyle = '#969f76'; g.fillRect(0, n - 26, 26, 26); // solid corner, for the heart of a bush
  // Clear pixels keep a leaf green, so the mip levels hold their colour at the edges. The pixels go up
  // as data: a canvas multiplies by alpha and gives nearly clear ones back white, a pale line round every leaf.
  const px = new Uint8Array(g.getImageData(0, 0, n, n).data.buffer);
  for (let i = 0; i < px.length; i += 4) if (px[i + 3] < 40) { px[i] = 122; px[i + 1] = 132; px[i + 2] = 96; px[i + 3] = 0; }
  sheet = new THREE.DataTexture(px, n, n, THREE.RGBAFormat);
  sheet.flipY = true; sheet.generateMipmaps = true;
  sheet.magFilter = THREE.LinearFilter; sheet.minFilter = THREE.LinearMipmapLinearFilter;
  sheet.colorSpace = THREE.SRGBColorSpace; sheet.anisotropy = 8; sheet.needsUpdate = true;
  return sheet;
}
export function leafMaterial() {
  const mat = new THREE.MeshStandardMaterial({ map: leafSheet(), vertexColors: true, roughness: .88, alphaTest: .4, side: THREE.DoubleSide, alphaToCoverage: true });
  // Both faces keep the normal of the bush, so it shades as one volume.
  mat.onBeforeCompile = (sh) => {
    addSight(sh);
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n{ float k = seen(vRevealW, 9., 15.); if (k < 1. && grain() > k) discard; }')
      .replace('#include <map_fragment>', `#include <map_fragment>
      { vec2 mx = dFdx(vMapUv) * 512., my = dFdy(vMapUv) * 512.;
        diffuseColor.a *= 1. + .26 * max(0., .5 * log2(max(dot(mx, mx), dot(my, my))) - .8); }`)
      .replace('#include <normal_fragment_begin>', 'float faceDirection = gl_FrontFacing ? 1.0 : -1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;');
  };
  mat.customProgramCacheKey = () => 'leaf-cards';
  mat.userData.clay = { color: [.515, .556, .463], amt: .96, paper: [.66, .662, .652] };
  return mat;
}
// Cards over a bush of radius 1 (or a cypress 6 high) around a small dark heart. Normals point out
// of the bush, shade gathers low and inside.
export function shrub(cards, { size = 1, tall = false } = {}) {
  const pos = [], nor = [], uv = [], col = [], idx = [];
  const c = new THREE.Vector3(), n = new THREE.Vector3(), u = new THREE.Vector3(), v = new THREE.Vector3();
  const H = 6;
  const girth = (t) => Math.min(1, .55 + t * 3) * Math.pow(1 - t, .62) * 1.12;
  const heart = new THREE.IcosahedronGeometry(1, tall ? 2 : 1), hp = heart.attributes.position;
  for (let i = 0; i < hp.count; i++) {
    n.fromBufferAttribute(hp, i);
    const t = n.y * .5 + .5, g = tall ? girth(t) * .72 : .64, f = .2 + .3 * t;
    pos.push(tall ? n.x * g : n.x * g, tall ? t * H * .93 : .34 + n.y * .52, n.z * g);
    nor.push(n.x, n.y, n.z); uv.push(.02, .02); col.push(f, f, f); idx.push(i);
  }
  heart.dispose();
  for (let i = 0; i < cards; i++) {
    const f = (i + .5) / cards, a = i * 2.39996 + span(-.3, .3), lump = span(.7, 1.03);
    let shade;
    if (tall) {
      const g = girth(f) * lump;
      n.set(Math.cos(a), .16, Math.sin(a)).normalize(); c.set(Math.cos(a) * g, .1 + f * H, Math.sin(a) * g);
      u.set(-Math.sin(a), 0, Math.cos(a)); v.set(Math.cos(a) * .22, 1, Math.sin(a) * .22).normalize();
      shade = (.5 + .5 * f + .3 * (lump - .8)) * span(.78, 1.18);
    } else {
      const y = 1 - f * 1.12, h = Math.sqrt(Math.max(0, 1 - y * y));
      n.set(Math.cos(a) * h, Math.max(y, -.1), Math.sin(a) * h).normalize();
      c.set(n.x * lump, .12 + .86 * n.y * lump, n.z * lump);
      u.set(span(-1, 1), span(-1, 1), span(-1, 1)).cross(n).normalize();
      v.crossVectors(n, u).addScaledVector(n, span(-.7, .7)).normalize();
      shade = (.5 + .5 * clamp(c.y, 0, 1) + .5 * (lump - .86)) * span(.8, 1.18);
    }
    const w = span(.36, .56) * size, k = pos.length / 3;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      pos.push(c.x + (u.x * p + v.x * q) * w, c.y + (u.y * p + v.y * q) * w, c.z + (u.z * p + v.z * q) * w);
      nor.push(n.x, n.y * .8 + .3, n.z); uv.push(.5 + p * .44, .5 + q * .44); col.push(shade, shade, shade);
    }
    idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data, k] of [['position', pos, 3], ['normal', nor, 3], ['uv', uv, 2], ['color', col, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, k));
  g.setIndex(idx);
  return g;
}
function tuft(blades, h) {
  const pos = [], col = [], idx = [];
  for (let i = 0; i < blades; i++) {
    const a = i * 2.4 + rnd(), r = .05 * rnd(), l = h * span(.5, 1), out = l * span(.25, .85), w = .007, k = pos.length / 3;
    const x = Math.cos(a), z = Math.sin(a);
    for (const [t, side] of [[0, -1], [0, 1], [.55, -.8], [.55, .8], [1, 0]]) {
      const d = r + out * t * t;
      pos.push(x * d - z * w * side, l * (t - .22 * t * t), z * d + x * w * side);
      const f = .5 + .62 * t; col.push(f, f, f);
    }
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2, k + 2, k + 3, k + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); // lit like the ground they stand in
  g.setIndex(idx);
  return g;
}
// A drift of fallen pine needles, in pairs, as they drop. Colour and cover are separate sheets:
// a near-empty pixel in a canvas loses its hue and the drift would turn red.
function needleDrift() {
  const n = 512, [colour, cover] = [0, 1].map(() => { const c = document.createElement('canvas'); c.width = c.height = n; return c.getContext('2d'); });
  colour.fillStyle = '#7d6950'; colour.fillRect(0, 0, n, n); cover.fillStyle = '#000'; cover.fillRect(0, 0, n, n);
  colour.lineCap = cover.lineCap = 'round';
  for (let i = 0; i < 880; i++) {
    const a = rnd() * 6.283, d = 215 * Math.pow(rnd(), .7), x = 256 + Math.cos(a) * d, y = 256 + Math.sin(a) * d, b = rnd() * 6.283, l = span(18, 34), k = rnd();
    colour.strokeStyle = `rgb(${98 + 66 * k | 0},${82 + 56 * k | 0},${62 + 42 * k | 0})`; cover.strokeStyle = '#fff';
    colour.lineWidth = cover.lineWidth = span(1.8, 2.8);
    for (const q of [-.09, .09]) for (const g of [colour, cover]) { g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(b) * l * .6, y + Math.sin(b) * l * .6, x + Math.cos(b + q + .12) * l, y + Math.sin(b + q + .12) * l); g.stroke(); }
  }
  const map = new THREE.CanvasTexture(colour.canvas), alphaMap = new THREE.CanvasTexture(cover.canvas);
  map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = alphaMap.anisotropy = 8;
  return { map, alphaMap };
}
function cone() {
  const parts = [];
  for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) {
    const t = j / 5, r = .034 * Math.sin((.18 + .74 * t) * Math.PI), a = i * 1.047 + j * .52;
    const g = new THREE.TetrahedronGeometry(.017, 0); g.scale(1, .5, 1.1); g.rotateY(-a); g.translate(Math.cos(a) * r, .012 + .085 * t, Math.sin(a) * r);
    parts.push(paint(bare(g), .7 + .3 * t));
  }
  return mergeGeometries(parts);
}

// Lofted along the length: a section at every row.
function loft(rows, section) {
  const pos = [], idx = [];
  rows.forEach((row) => { const half = section(row); for (const [y, z] of half) pos.push(row[0], y, z); for (const [y, z] of [...half].reverse()) pos.push(row[0], y, -z); });
  const n = pos.length / 3 / rows.length;
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, a + 1, b + 1, b); }
  for (const [o, flip] of [[0, false], [(rows.length - 1) * n, true]]) for (let j = 1; j < n - 1; j++) idx.push(o, flip ? o + j : o + j + 1, flip ? o + j + 1 : o + j);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const vol = (() => { let v = 0; for (let i = 0; i < idx.length; i += 3) { const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]].map((k) => new THREE.Vector3().fromArray(pos, k * 3)); v += a.dot(b.cross(c)); } return v; })();
  if (vol < 0) for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}
// Where the aerial shows a car: world x, z, heading in degrees, kind.
const PARKED = [
  [-106.8, -53.3, 25, 0], [-107.9, -51.3, 25, 1], [-102.4, -51, 25, 0], [-103.1, -48.8, 25, 0], [-108.9, -48.2, 25, 2], [-104.3, -46.6, 25, 1],
  [-110, -46.1, 25, 0], [-105.7, -43.9, 25, 2], [-94.4, -44.3, 25, 0], [-90.3, -42, 25, 1], [-95.3, -41.3, 25, 0], [-91.3, -39.4, 25, 2],
  [-114.2, -39, -66, 0], [-112.4, -38, -66, 1], [-110.6, -36.8, -66, 0], [-106, -34.4, -74, 2], [-103.8, -33.9, -74, 1], [-113.2, -60.4, 24, 1],
  [-75.3, -37.9, -7, 0], [-75.6, -35.3, -7, 1], [-83.9, -59.6, 22, 2], [-78.3, -57.5, 19, 1], [-76.7, -52.3, 17, 1], [-67.3, -53.4, 12, 0],
  [-62.4, -52.5, 11, 0], [-98.4, -67.6, 34, 0], [-52.8, -50.8, 5, 1], [-43.3, -49.9, 3, 0], [-33.3, -49.1, 2, 2], [-27.7, -49.1, 1, 0],
  [-35.7, -44.6, 3, 1], [-39.5, -70.1, 95, 2], [-1.3, -59.3, 100, 0], [5.3, -58.2, 4, 1], [65.9, -70, 92, 0], [57.4, -44, 88, 1], [-83.8, -73, 80, 0],
];

// ---------- boats ----------
function boat(sail) {
  const L = sail ? 4.6 : 2.9, w = sail ? 1.35 : 1.05, parts = [];
  const put = (g, ...c) => parts.push(paint(bare(g), ...c));
  const rows = [[-L, w * .74, -.3, .75], [-L * .5, w, -.4, .72], [L * .2, w * .96, -.4, .8], [L * .65, w * .6, -.35, .95], [L * .97, .06, -.1, 1.12]];
  put(loft(rows, ([, b, y0, y1]) => [[y0, 0], [y0 + .2, b * .7], [y1 - .1, b], [y1, b * .98], [y1 - .03, 0]]), .84, .85, .84);
  const box = (x, y, z, a, h, d, ...c) => { const g = new THREE.BoxGeometry(a, h, d); g.translate(x, y, z); put(g, ...c); };
  const rod = (a, b, r, ...c) => { const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r, r, u.distanceTo(v), 6);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize())); g.translate(...u.add(v).multiplyScalar(.5).toArray()); put(g, ...c); };
  if (sail) {
    box(-.2, .98, 0, 3.4, .42, 1.3, .8, .8, .78); box(-.2, 1.02, 0, 2.6, .16, 1.32, .05, .07, .09); box(-3.1, .8, 0, 2, .1, 1.7, .45, .32, .2);
    rod([.5, .8, 0], [.5, 11.6, 0], .055, .7); rod([.5, 1.9, 0], [-3.6, 1.95, 0], .05, .7);
    rod([.3, 2.06, 0], [-3.4, 2.1, 0], .13, .12, .2, .34); // the mainsail, furled under its cover
    rod([.5, 11.5, 0], [4.4, 1.1, 0], .02, .75); rod([.5, 11.5, 0], [-4.5, .8, 0], .012, .5);
    for (const z of [-1, 1]) { rod([.5, 7.4, 0], [.4, .8, z * 1.2], .01, .5); rod([.5, 7.3, 0], [.5, 7.3, z * .7], .02, .7); }
  } else {
    box(-.5, .72, 0, 3.2, .06, 1.5, .5, .37, .24); box(.5, .98, 0, .9, .5, 1.1, .82, .82, .8); box(.95, 1.32, 0, .06, .36, 1.2, .08, .11, .13);
    box(-1.9, .92, 0, .5, .36, 1.5, .78, .74, .66); box(-2.95, .9, 0, .4, .8, .36, .06); box(-.5, .95, 0, .5, .45, .5, .78, .74, .66);
  }
  return mergeGeometries(parts);
}

// ---------- planting it all ----------
export function buildNature({ plain, ortho, drone, minX, minZ, W, D, heightAt, seaAt, avoid, buildings, DX, DY, DW }) {
  const root = new THREE.Group(), near = new THREE.Group();
  root.name = 'nature'; near.name = 'undergrowth';
  root.add(near);
  const photo = sitePhoto(ortho.image, drone.image, { minX, minZ, W, D, DX, DY, DW });
  const ground = (x, z) => Math.max(heightAt(x, z), SEA + .06);
  const inBounds = (x, z, e = 3) => x > minX + e && z > minZ + e && x < minX + W - e && z < minZ + D - e;
  const houses = buildings.map(({ pts }) => { const xs = pts.map((p) => p[0]), zs = pts.map((p) => p[1]); return { pts, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) }; });
  const built = (x, z, e = .5) => houses.some((h) => {
    if (x < h.x0 - e || x > h.x1 + e || z < h.z0 - e || z > h.z1 + e) return false;
    let hit = false; const p = h.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [ax, az] = p[i], [bx, bz] = p[j], dx = bx - ax, dz = bz - az;
      if ((az > z) !== (bz > z) && x < dx * (z - az) / dz + ax) hit = !hit;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < e) return true;
    }
    return hit;
  });
  // The club's own plot is planted by landscape.js. In club metres.
  const plot = (x, z) => { const u = x - CLUB.x, v = z - CLUB.z; return u > -17 && u < 19 && v > -16 && v < 35.5; };
  const kiosk = (x, z) => Math.abs(x - CLUB.x - 35.4) < 5.2 && Math.abs(z - CLUB.z - 40.6) < 6;
  const crown = (x, z, k) => TREES.some(([a, b, r]) => Math.hypot(a - x, b - z) < r * k);
  const nearSea = (x, z, max) => { for (let r = 1.5; r <= max; r += 1.5) for (let a = 0; a < 6.28; a += .7) if (seaAt(x + Math.cos(a) * r, z + Math.sin(a) * r) >= 0) return r; return Infinity; };

  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), sc = new THREE.Vector3(), c = new THREE.Color();
  // items: [x, y, z, yaw, pitch, roll, sx, sy, sz, r, g, b]
  function plant(parent, geo, mat, items, shadow) {
    if (!items.length) return;
    const im = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach(([x, y, z, yaw, pitch, roll, sx, sy, sz, r, g, b], i) => {
      e.set(pitch, yaw, roll, 'YXZ'); im.setMatrixAt(i, m.compose(p.set(x, y, z), q.setFromEuler(e), sc.set(sx, sy, sz)));
      if (r !== undefined) im.setColorAt(i, c.setRGB(r, g, b));
    });
    im.castShadow = shadow; im.receiveShadow = true;
    im.raycast = () => {};
    parent.add(im);
    return im;
  }

  // Limestone: pale, broken ground within reach of the water.
  const stone = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .97 });
  stone.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `
      { vec3 w = vRevealW * 1.9; vec3 i = floor(w), f = fract(w); f *= f * (3. - 2. * f); float n = 0.;
        for (int k = 0; k < 8; k++) { vec3 o = vec3(k & 1, (k >> 1) & 1, (k >> 2) & 1); vec3 t = mix(1. - f, f, o);
          n += t.x * t.y * t.z * fract(sin(dot(i + o, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
        float g = fract(sin(dot(floor(vRevealW * 46.), vec3(12.99, 78.23, 37.72))) * 43758.5453);
        float tide = smoothstep(.75, .2, vRevealW.y); // darker where the sea wets it
        diffuseColor.rgb *= (.72 + .46 * n) * (.94 + .12 * g) * mix(vec3(1.), vec3(.5, .47, .4), tide); }`);
  };
  stone.customProgramCacheKey = () => 'limestone';
  const rocks = [[], [], [], []];
  for (let z = minZ + 4; z < minZ + D - 4; z += 1.45) for (let x = minX + 4; x < minX + W - 4; x += 1.45) {
    const u = x + span(-.7, .7), v = z + span(-.7, .7), wet = seaAt(u, v);
    if (wet > 2.6 || avoid(u, v) || built(u, v, 1)) continue;
    const [r, g, b] = photo(u, v), l = .3 * r + .59 * g + .11 * b;
    if (wet < 0 && (l < .4 || g > r + .015 || r - b > .24)) continue; // earth, green, shade
    if (wet >= 0 ? rnd() > .3 : nearSea(u, v, 13.5) === Infinity) continue;
    if (wet < 0) { // paths and terraces are even, broken rock is not
      const t = [photo(u + 1, v), photo(u - 1, v), photo(u, v + 1), photo(u, v - 1)].map(([a, d, f]) => .3 * a + .59 * d + .11 * f);
      if (Math.max(...t, l) - Math.min(...t, l) < .065 || rnd() < .1) continue;
    }
    const size = .42 + 1.05 * rnd() ** 2.1, y = wet >= 0 ? SEA - .1 * size : ground(u, v), k = span(.92, 1.12);
    const tone = wet >= 0 ? [.4, .37, .32] : [r * r * k + .03, g * g * k + .025, b * b * k + .02];
    rocks[size > .8 ? Math.floor(rnd() * 2) : 2 + Math.floor(rnd() * 2)].push([u, y + size * .1, v, rnd() * 6.28, span(-.2, .2), span(-.2, .2), size * span(.9, 1.5), size * span(.5, .85), size * span(.8, 1.15), ...tone]);
  }
  rocks.forEach((list, i) => plant(root, boulder(i < 2 ? 2 : 1, 13), stone, list, true)); // big ones carry finer facets

  // Hedges and garrigue: dark green on the aerial, where no pine stands.
  const leaf = leafMaterial(), beds = new Map(), BED = 64;
  let hedges = 0;
  for (let z = minZ + 4; z < minZ + D - 4; z += 1.5) for (let x = minX + 4; x < minX + W - 4; x += 1.5) {
    const u = x + span(-.55, .55), v = z + span(-.55, .55);
    const [r, g, b] = photo(u, v), l = .3 * r + .59 * g + .11 * b;
    if (l > .4 || g < r * 1.02 || g < b * 1.08 || seaAt(u, v) >= 0 || heightAt(u, v) < .7) continue;
    if (plot(u, v) || kiosk(u, v) || avoid(u, v) || built(u, v, .9) || crown(u, v, .95)) continue;
    const w = span(.55, 1.5), h = Math.min(1.45, w * span(.55, 1.25)), k = span(.72, 1.25), dry = rnd() > .7;
    const key = Math.floor(u / BED) + '|' + Math.floor(v / BED);
    (beds.get(key) || beds.set(key, []).get(key)).push([u, ground(u, v) - .1, v, rnd() * 6.28, 0, 0, w, h, w,
      (dry ? .25 : .145) * k, (dry ? .265 : .2) * k, (dry ? .15 : .085) * k]);
    hedges++;
  }
  const shapes = [shrub(30), shrub(30), shrub(30)];
  let bed = 0;
  for (const list of beds.values()) plant(root, shapes[bed++ % 3], leaf, list, true);

  // Parked cars, level with the road under them, in one colour like the houses (Jules). Tones only shade seams and panes.
  const paint1 = plain.clone(); paint1.vertexColors = true; paint1.onBeforeCompile = plain.onBeforeCompile; paint1.customProgramCacheKey = plain.customProgramCacheKey; paint1.side = THREE.FrontSide;
  [0, 1, 2].forEach((kind) => plant(root, buildCar(kind), paint1, PARKED.filter(([x, z, , k]) => k === kind && inBounds(x, z)).map(([x, z, deg]) => {
    const a = -deg * Math.PI / 180, dx = Math.cos(a), dz = -Math.sin(a), at = (u, v) => heightAt(x + dx * u - dz * v, z + dz * u + dx * v);
    return [x, (at(1.3, 0) + at(-1.3, 0)) / 2 + .015, z, a, -Math.atan2(at(0, .75) - at(0, -.75), 1.5), Math.atan2(at(1.3, 0) - at(-1.3, 0), 2.6), 1, 1, 1];
  }), true));

  // Lamps and boats carry their own colours.
  const trim = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .3, metalness: .1 });
  // Street lamps on the club side of the avenue du Capelan.
  {
    const parts = [], rod = (a, b, r) => { const u = new THREE.Vector3(...a), v = new THREE.Vector3(...b), g = new THREE.CylinderGeometry(r * .8, r, u.distanceTo(v), 10);
      g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.clone().sub(u).normalize())); g.translate(...u.add(v).multiplyScalar(.5).toArray()); parts.push(paint(bare(g), .2, .22, .22)); };
    rod([0, 0, 0], [0, .9, 0], .1); rod([0, .9, 0], [0, 6.6, 0], .06); rod([0, 6.55, 0], [0, 7, -.35], .04); rod([0, 7, -.35], [0, 7.1, -1.2], .035);
    const head = new THREE.BoxGeometry(.26, .08, .62); head.translate(0, 7.1, -1.45); parts.push(paint(bare(head), .2, .22, .22));
    const lens = new THREE.BoxGeometry(.2, .02, .5); lens.translate(0, 7.055, -1.45); parts.push(paint(bare(lens), .85, .84, .78));
    const kerb = (x) => CLUB.z - 16.09 - .006 * Math.min(0, x - CLUB.x - 13) ** 2;
    const spots = [[-98, kerb(-98) + .8, -.6], [-74, kerb(-74) + .8, -.35], [-20, -42.6, 0], [9, -46.8, .12], [38, -50.6, .1]];
    plant(root, mergeGeometries(parts), trim, spots.map(([x, z, a]) => [x, ground(x, z), z, a, 0, 0, 1, 1, 1]), true);
  }

  // A few boats at anchor in the bay.
  for (const [sail, spots] of [[true, [[-66, 118, .5], [-116, 150, .8], [96, 158, .3]]], [false, [[-92, 98, 1.1], [-34, 146, .2], [60, 142, -.4]]]])
    plant(root, boat(sail), trim, spots.filter(([x, z]) => inBounds(x, z, 8) && seaAt(x, z) > 7).map(([x, z, a]) => [x, SEA - .12, z, a, 0, 0, 1, 1, 1]), true);

  // ---------- the forest floor, only drawn once the view comes down to it ----------
  const TILE = 26, tiles = new Map();
  const drop = (kind, item) => { const k = kind + '|' + Math.floor(item[0] / TILE) + '|' + Math.floor(item[2] / TILE); (tiles.get(k) || tiles.set(k, []).get(k)).push(item); };
  // paving, decks and gravel of the club, in club metres
  const paved = [[-8.4, -14.5, 16, 21.6], [3.8, 21, 15.6, 28.9], [-.6, 23.7, 6.3, 28.7], [2.4, 29.6, 16.9, 35], [10, 25.2, 60, 29.2], [18.4, -9.4, 21, 25.6]];
  const clear = (x, z, d = 0) => { const u = x - CLUB.x, v = z - CLUB.z; return !paved.some(([a, b, f, g]) => u > a - d && u < f + d && v > b - d && v < g + d) && !kiosk(x, z) && !avoid(x, z) && !built(x, z, .4); };
  const lie = (x, z) => [Math.atan2(ground(x, z + .5) - ground(x, z - .5), 1), -Math.atan2(ground(x + .5, z) - ground(x - .5, z), 1)];
  for (let i = 0; i < 15000; i++) {
    const x = CLUB.x + span(-52, 72), z = CLUB.z + span(-20, 76);
    if (!clear(x, z) || seaAt(x, z) >= 0) continue;
    const [r, g, b] = photo(x, z), l = .3 * r + .59 * g + .11 * b, green = g > r * 1.02 && g > b, earth = r - b > .09;
    if (!green && !earth) continue; // tarmac, rock
    const y = ground(x, z), patch = noise(x * .21, z * .21);
    if (rnd() < smoothstep(patch, .42, .72) * (green ? .95 : .5)) {
      const k = span(.75, 1.2), dry = rnd() > .42, h = span(.6, 1.35);
      drop('tuft' + (i % 2), [x, y - .01, z, rnd() * 6.28, 0, 0, h * 1.15, h, h * 1.15, (dry ? .52 : .27) * k, (dry ? .43 : .34) * k, (dry ? .22 : .12) * k]);
    } else if (rnd() < .2) {
      const w = .035 + .13 * rnd() ** 3, k = span(.8, 1.1), t = lerp(.3, .46, rnd());
      drop('stone', [x, y + w * .15, z, rnd() * 6.28, rnd(), 0, w * 1.3, w * .75, w, t * k, t * .93 * k, t * .8 * k]);
    } else if (green && l < .5 && rnd() < .32) {
      const w = span(.55, 1.15), k = span(.75, 1.1);
      drop('drift', [x, y + .018, z, rnd() * 6.28, ...lie(x, z), w, 1, w, k, k, k]);
    } else if (green && rnd() < .16) drop('cone', [x, y + .02, z, rnd() * 6.28, 1.45, rnd(), 1, 1, 1, span(.2, .3), span(.12, .17), .07]);
  }
  // Needles blown onto the forecourt collect along its pine side.
  for (let i = 0; i < 46; i++) {
    const u = span(4.6, 14.6), v = lerp(28.2, 17, rnd() ** 1.7), w = span(.4, .95);
    if (u < 8.3 && v < 21.3 || tarmacAt(CLUB.x + u, CLUB.z + v) > -.5) continue; // the tarmac is swept
    drop('drift', [CLUB.x + u, ground(CLUB.x, CLUB.z) + .045, CLUB.z + v, rnd() * 6.28, 0, 0, w, 1, w, .9, .9, .9]);
  }
  const grass = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .95, side: THREE.DoubleSide });
  grass.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;'); };
  grass.customProgramCacheKey = () => 'grass-tufts';
  const litter = new THREE.MeshStandardMaterial({ ...needleDrift(), roughness: 1, transparent: true, opacity: .78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const flat = new THREE.PlaneGeometry(1.6, 1.6); flat.rotateX(-Math.PI / 2);
  const kinds = { tuft0: [tuft(15, .24), grass], tuft1: [tuft(11, .34), grass], stone: [boulder(1, 8), stone], drift: [flat, litter], cone: [cone(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .9 })] };
  for (const [key, list] of tiles) { const [geo, mat] = kinds[key.split('|')[0]]; plant(near, geo, mat, list, false); }
  root.userData.near = near;
  root.userData.counts = { rocks: rocks.flat().length, bushes: hedges, small: [...tiles.values()].reduce((a, b) => a + b.length, 0) };
  return root;
}
