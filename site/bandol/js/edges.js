// How things meet the ground. Loose surfaces (gravel, soil, old asphalt) thin out into it;
// hard ones get a kerb or a board. Nothing ends as the cut side of a block.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const softened = new Map();
// The same material, breaking up into the soil as `soft` runs from 0 to 1. For the scanned sets of materials.js.
export function soften(mat, dust = .55) {
  if (softened.has(mat)) return softened.get(mat);
  const m = mat.clone(), before = mat.onBeforeCompile, key = mat.customProgramCacheKey();
  m.onBeforeCompile = (sh, r) => {
    before.call(mat, sh, r);
    sh.vertexShader = 'attribute float soft; varying float vSoft;\n' + sh.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vSoft = soft;');
    sh.fragmentShader = `varying float vSoft;
      float eHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float eNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(eHash(i), eHash(i + vec2(1, 0)), f.x), mix(eHash(i + vec2(0, 1)), eHash(i + vec2(1, 1)), f.x), f.y); }
      ` + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
        if (vSoft > 0.) {
          vec2 e = vPbrW.xz; float fine = 1. - smoothstep(.02, .09, length(fwidth(e)));
          float worn = vSoft + (eNoise(e * 2.1) - .5) * .55 + (eNoise(e * 7.3 + 4.) - .5) * .4 * fine + (eNoise(e * 34.) - .5) * .5 * fine;
          if (worn > .66) discard;
          float lumE = dot(diffuseColor.rgb, vec3(.3, .59, .11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.36, .285, .205) * (.55 + 1.6 * lumE), ${dust.toFixed(2)} * smoothstep(.05, .66, worn));
        }`);
  };
  m.customProgramCacheKey = () => `soft|${dust}|${key}`;
  softened.set(mat, m);
  return m;
}

const wave = (s) => .5 + .27 * Math.sin(s * 1.9 + 1.3) + .23 * Math.sin(s * 4.7 + .4);

// Points every 30 cm along a path with their outward normal; corners are taken round.
function walk(path, closed, side) {
  const out = [], n = path.length, last = closed ? n : n - 1;
  const normal = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [side * (b[1] - a[1]) / l, -side * (b[0] - a[0]) / l]; };
  for (let i = 0; i < last; i++) {
    const a = path[i], b = path[(i + 1) % n], N = normal(a, b), len = Math.hypot(b[0] - a[0], b[1] - a[1]), k = Math.ceil(len / .3);
    for (let j = 0; j <= k; j++) out.push([a[0] + (b[0] - a[0]) * j / k, a[1] + (b[1] - a[1]) * j / k, ...N]);
    if (!closed && i === last - 1) continue;
    const c = path[(i + 2) % n], M = normal(b, c), cross = side * (N[0] * M[1] - N[1] * M[0]);
    if (cross > .05) for (const t of [.25, .5, .75]) { const x = N[0] + (M[0] - N[0]) * t, z = N[1] + (M[1] - N[1]) * t, l = Math.hypot(x, z); out.push([b[0], b[1], x / l, z / l]); }
  }
  if (closed) out.push(out[0]);
  return out;
}
const area = (p) => p.reduce((s, a, i) => { const b = p[(i + 1) % p.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0);

/** A bank from `top(x, z)` at the path down into the ground, `reach` metres wide. */
export function bank(path, { top, ground, reach = .45, closed = false, side = 1, cap = false }) {
  const xyz = [], soft = [], idx = [], up = typeof top === 'function' ? top : () => top;
  const steps = [[0, 0, 0], [.3, .16, .22], [.62, .56, .56], [1, 1, 1]], line = walk(path, closed, side);
  let s = 0;
  line.forEach(([x, z, u, v], i) => {
    if (i) s += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]);
    const w = reach * (.72 + .56 * wave(i === line.length - 1 && closed ? 0 : s));
    for (const [k, drop, fade] of steps) {
      const X = x + u * w * k, Z = z + v * w * k, y = up(x, z);
      xyz.push(X, y + (Math.min(y, ground(X, Z)) - .035 - y) * drop, Z); soft.push(fade);
    }
  });
  const r = steps.length;
  for (let i = 0; i < line.length - 1; i++) for (let j = 0; j < r - 1; j++) {
    const a = i * r + j, b = a + r;
    if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1); else idx.push(a, a + 1, b, a + 1, b + 1, b);
  }
  if (cap) {
    const at = xyz.length / 3;
    for (const [x, z] of path) { xyz.push(x, up(x, z), z); soft.push(0); }
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(path.map(([x, z]) => new THREE.Vector2(x, z)), [])) {
      const [p, q, t] = [path[a], path[b], path[c]], facing = (q[1] - p[1]) * (t[0] - p[0]) - (q[0] - p[0]) * (t[1] - p[1]) > 0;
      idx.push(at + a, at + (facing ? b : c), at + (facing ? c : b));
    }
  }
  const g = new THREE.BufferGeometry(), uv = [];
  for (let i = 0; i < xyz.length; i += 3) uv.push(xyz[i], xyz[i + 2]);
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('soft', new THREE.Float32BufferAttribute(soft, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.userData.metric = true;
  return g;
}

/** A flat bed of loose material over `poly`, thinning out all round. */
export const bed = (poly, opts) => bank(area(poly) > 0 ? poly : [...poly].reverse(), { ...opts, closed: true, cap: true, side: 1 });

/** Kerb stones about a metre long, their inner face on the path. Points are [x, top, z]. */
export function kerb(points, put, { width = .1, height = .3, side = 1, closed = false, over: end = 0 } = {}) {
  const n = points.length;
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const [ax, ay, az] = points[i], [bx, by, bz] = points[(i + 1) % n], flat = Math.hypot(bx - ax, bz - az), len = Math.hypot(flat, by - ay);
    // Each run carries on past an outer corner by its own width, so corners are closed.
    const over = closed || i < n - 2 ? width : end, total = len + over, k = Math.max(1, Math.round(total)), step = total / k;
    const ux = (bx - ax) / len, uy = (by - ay) / len, uz = (bz - az) / len, nx = side * (bz - az) / flat, nz = -side * (bx - ax) / flat;
    const geo = new RoundedBoxGeometry(step - .007, height, width, 2, .012);
    for (let j = 0; j < k; j++) {
      const t = (j + .5) * step;
      put(geo.clone(), ax + ux * t + nx * width / 2, ay + uy * t - height / 2, az + uz * t + nz * width / 2, -Math.atan2(uz, ux), Math.asin(uy));
    }
  }
}
