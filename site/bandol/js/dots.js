import * as THREE from 'three';

// The intro survey: one cloud of dots over everything that stands on the site, trees, hedges, cars, nets
// and instanced props included. Every surface is sampled far more densely than needed, then thinned to one
// dot per cube of space, so the tone is even from the ground to the roofs, however many triangles or
// overlapping layers a model has.
const PHI = .6180339887, A2 = .7548776662, B2 = .5698402910;
const frac = (v) => v - Math.floor(v);

// Occupied cubes, in an open hash table (a Set of numbers is several times slower on a phone).
class Cells {
  constructor(size, bits) { this.size = size; this.mask = (1 << bits) - 1; this.keys = new Int32Array(1 << bits).fill(-1); this.used = 0; }
  take(x, y, z) { // true the first time a cube is entered
    const s = this.size, key = ((Math.floor(x / s) + 1024) & 2047) | ((Math.floor(z / s) + 1024) & 2047) << 11 | ((Math.floor(y / s) + 64) & 255) << 22;
    let i = Math.imul(key, 0x9e3779b1) >>> 7 & this.mask;
    while (this.keys[i] !== -1) { if (this.keys[i] === key) return false; i = i + 1 & this.mask; }
    if (this.used > this.mask * .8) return false;
    this.keys[i] = key; this.used++;
    return true;
  }
}

const clear = (m) => m.transparent && !m.userData.net;
function skipped(o) {
  return !o.visible || o.isPoints || o.userData.figure || o.userData.glass || o.userData.backdrop || o.userData.wire;
}
function meshes(root, omit, out = []) {
  if (skipped(root) || omit.has(root)) return out;
  if (root.isMesh && ![root.material].flat().every(clear)) out.push(root);
  root.children.forEach((c) => meshes(c, omit, out));
  return out;
}

const n3 = new THREE.Vector3(), linear = new THREE.Matrix3();
const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), p = new THREE.Vector3();
const world = new THREE.Matrix4();
const tables = new WeakMap();
function table(g) { // running total of the triangle areas
  if (tables.has(g)) return tables.get(g);
  const at = g.attributes.position, ix = g.index, n = (ix ? ix.count : at.count) / 3 | 0, sum = new Float32Array(n);
  const id = ix ? (k) => ix.getX(k) : (k) => k;
  let total = 0;
  for (let i = 0; i < n; i++) {
    a.fromBufferAttribute(at, id(i * 3)); b.fromBufferAttribute(at, id(i * 3 + 1)).sub(a); c.fromBufferAttribute(at, id(i * 3 + 2)).sub(a);
    sum[i] = total += b.cross(c).length() / 2;
  }
  const t = { at, id, sum, total, n };
  tables.set(g, t);
  return t;
}

/** Dots over `roots`, one per cube of `cell` metres, inside `keep(x, z)`. `cover(x, y, z)` hears of each one. */
export function surveyDots(roots, { cell, keep, cover, omit = [], bits = 19, flat = true, loose = 1.9 }) {
  // Leaves lie many layers deep: at the same spacing a hedge would print far darker than a wall.
  const hard = new Cells(cell, bits), soft = new Cells(cell * loose, bits - 1), out = [], facing = [], skip = new Set(omit.filter(Boolean));
  let k = 0;
  for (const o of roots.flatMap((r) => meshes(r, skip))) {
    // Which way a face looks: the far side of a building is left out and its shaded walls print darker.
    const sided = flat && [o.material].flat().every((m) => m.side === THREE.FrontSide);
    const cells = sided ? hard : soft, per = 2.6 / (cells.size * cells.size);
    const t = table(o.geometry), count = o.isInstancedMesh ? o.count : 1;
    for (let j = 0; j < count; j++) {
      if (o.isInstancedMesh) { o.getMatrixAt(j, world); world.premultiply(o.matrixWorld); } else world.copy(o.matrixWorld);
      const e = world.elements;
      if (o.isInstancedMesh && !keep(e[12], e[14])) continue;
      const wanted = t.total * Math.cbrt(Math.abs(world.determinant())) ** 2 * per;
      let n = Math.floor(wanted); if (frac(k * PHI + .31) < wanted - n) n++;
      const from = frac(k * PHI);
      k++;
      for (let i = 0; i < n; i++) {
        const u = frac(from + (i + .5) / n) * t.total;
        let lo = 0, hi = t.n - 1;
        while (lo < hi) { const mid = lo + hi >> 1; if (t.sum[mid] < u) lo = mid + 1; else hi = mid; }
        a.fromBufferAttribute(t.at, t.id(lo * 3)); b.fromBufferAttribute(t.at, t.id(lo * 3 + 1)).sub(a); c.fromBufferAttribute(t.at, t.id(lo * 3 + 2)).sub(a);
        let r = frac((i + k * 17) * A2), s = frac((i + k * 17) * B2); if (r + s > 1) { r = 1 - r; s = 1 - s; }
        p.copy(a).addScaledVector(b, r).addScaledVector(c, s).applyMatrix4(world);
        if (!keep(p.x, p.z) || !cells.take(p.x, p.y, p.z)) continue;
        out.push(p.x, p.y, p.z); cover?.(p.x, p.y, p.z);
        if (!sided) { facing.push(0, 0, 0); continue; }
        linear.setFromMatrix4(world);
        n3.crossVectors(b.applyMatrix3(linear), c.applyMatrix3(linear)).normalize().multiplyScalar(127 * Math.sign(world.determinant()));
        facing.push(n3.x, n3.y, n3.z);
      }
    }
  }
  return points(out, facing);
}

/** The ground and the sea, on a loose triangular grid, leaving out what the other dots already cover. */
export function groundDots({ step, extent: { minX, minZ, maxX, maxZ }, height, keep, taken }) {
  const out = [], row = step * .866;
  let odd = 0;
  for (let z = minZ + 1; z < maxZ - 1; z += row, odd ^= 1) for (let x = minX + 1 + odd * step / 2; x < maxX - 1; x += step) {
    const px = x + (Math.random() - .5) * step * .75, pz = z + (Math.random() - .5) * step * .75;
    if (!keep(px, pz)) continue;
    const y = height(px, pz);
    if (!taken(px, y, pz)) out.push(px, y, pz);
  }
  return points(out, out.map((_, i) => i % 3 === 1 ? 127 : 0));
}
function points(out, facing) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(facing, 3, true));
  return g;
}
